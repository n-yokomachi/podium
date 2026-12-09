fetch("/config").then(function (r) { return r.json(); }).then(function (config) {
  var $ = function (id) { return document.getElementById(id); };
  // 保存する値は登壇ごとに分ける
  var PREFIX = "podium." + config.id + ".";
  var channel = new BroadcastChannel("podium");

  // 画面を読み込み直しても続きから再開できるように保存する。保存できない環境では保存なしで動く
  function load(key, fallback) {
    try { var v = JSON.parse(localStorage.getItem(PREFIX + key)); return v == null ? fallback : v; } catch (e) { return fallback; }
  }
  function save(key, value) {
    try { localStorage.setItem(PREFIX + key, JSON.stringify(value)); } catch (e) { /* 保存なしで続ける */ }
  }

  // ---- タイマー ----
  var timer = (function () {
    // base: 止まっている間に数え終えたミリ秒。since: 動き始めた時刻（止まっている間はnull）
    var s = load("timer", { base: 0, since: null });
    function elapsed() { return s.base + (s.since ? Date.now() - s.since : 0); }
    function fmt(ms) {
      var sec = Math.floor(Math.abs(ms) / 1000), m = Math.floor(sec / 60);
      return String(m).padStart(2, "0") + ":" + String(sec % 60).padStart(2, "0");
    }
    function draw() {
      var e = elapsed();
      $("elapsed").textContent = fmt(e);
      $("timer").classList.toggle("running", !!s.since);
      $("toggle-icon").setAttribute("href", s.since ? "#i-pause" : "#i-play");
      // 発表の途中で誤って0に戻さないように、動いている間は戻せない
      $("reset").disabled = !!s.since || !e;
      var box = $("remain-box");
      if (config.minutes > 0) {
        var left = config.minutes * 60000 - e;
        $("remain").textContent = (left < 0 ? "+" : "") + fmt(left);
        box.classList.toggle("over", left < 0);
        box.classList.toggle("warn", left >= 0 && left < 120000);
      } else {
        $("remain").textContent = "--:--";
        box.classList.remove("over", "warn");
      }
      var now = new Date();
      $("clock").textContent = String(now.getHours()).padStart(2, "0") + ":" + String(now.getMinutes()).padStart(2, "0");
    }
    function toggle() {
      if (s.since) { s.base = elapsed(); s.since = null; } else s.since = Date.now();
      save("timer", s); draw();
    }
    setInterval(draw, 250);
    return {
      toggle: toggle,
      // 最初にスライドを進めたときに自動で始める。一時停止した後は自動で再開しない
      startOnce: function () { if (!s.since && !s.base) toggle(); },
      reset: function () { s.base = 0; s.since = null; save("timer", s); draw(); },
    };
  })();
  $("toggle").addEventListener("click", timer.toggle);
  $("reset").addEventListener("click", timer.reset);

  // ---- 設定 ----
  // 題名、持ち時間、スライドのフォルダ、台本のファイルをdeck.jsonに保存する
  var form = $("settings-form");
  $("gear").addEventListener("click", function () {
    ["title", "minutes", "slides", "notes"].forEach(function (k) { form.elements[k].value = config[k]; });
    $("settings-error").textContent = "";
    $("settings").showModal();
  });
  $("settings-cancel").addEventListener("click", function () { $("settings").close(); });
  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var body = {};
    ["title", "minutes", "slides", "notes"].forEach(function (k) { body[k] = form.elements[k].value; });
    fetch("/config", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
      .then(function (r) { return r.json(); })
      .then(function (r) {
        if (r.error) { $("settings-error").textContent = r.error; return; }
        // スライドと台本が差し替わるので、閲覧者の画面も発表者の画面も読み込み直す
        channel.postMessage({ type: "reload" });
        location.reload();
      });
  });

  // ---- スライドの位置 ----
  var cur = 0, count = null, lastPong = 0;
  // 台本の節は既定でスライドと同じ番号になる。shiftは台本がスライドより先にある分のずれ。
  // blocksは節をさらに分けた単位で、blockが今のブロック、first[節]がその節の最初のブロックである
  // scrolledは台本の表示を最後に送ったブロック
  var blocks = [], first = [], block = 0, shift = 0, follower = null, scrolled = -1;

  function sendGo(animate) { channel.postMessage({ type: "go", n: cur, count: count, animate: animate }); }
  function goto(n, animate) {
    n = Math.max(0, count ? Math.min(count - 1, n) : n);
    if (n === cur) return;
    if (n > cur) timer.startOnce();
    cur = n;
    sendGo(animate);
    render();
  }
  function render() {
    $("position").textContent = cur + 1 + (count ? " / " + count : "");
    $("last").hidden = !(count && cur >= count - 1);
    $("prev").disabled = cur === 0;
    $("forward").disabled = !!count && cur >= count - 1;
    renderNotes();
  }

  // 読み込みの直後だけ、すでに開いている閲覧者の画面の位置を引き継ぐ
  var adopt = true;
  setTimeout(function () { if (adopt) { adopt = false; sendGo(false); } }, 1500);
  channel.onmessage = function (e) {
    var m = e.data;
    if (m.count) count = m.count;
    if (m.role === "audience") {
      lastPong = Date.now();
      showLink();
      // 閲覧者の画面で直接進めたときと、発表者の画面を読み込み直したときは、閲覧者の画面の位置に合わせる
      if ((m.type === "at" || (m.type === "ready" && adopt)) && m.n !== cur) {
        if (m.n > cur) timer.startOnce();
        cur = m.n;
      }
      adopt = false;
    }
    // 閲覧者の画面の位置を引き継ぐ前に、発表者の画面の位置で上書きしない
    if (m.type !== "pong" && !adopt) sendGo(m.type === "at");
    render();
  };
  channel.postMessage({ type: "hello" });

  function showLink() { $("open").classList.toggle("on", Date.now() - lastPong < 5000); }
  setInterval(function () {
    channel.postMessage({ type: "ping" });
    showLink();
  }, 1500);
  $("open").addEventListener("click", function () {
    window.open("/deck/", "podium-audience", "width=1280,height=720");
  });

  // ---- 台本 ----
  // 節（---で分けた単位）はスライドに対応する。節を段落と文で分けたブロックを、読む位置の単位にする
  function split(text) {
    var out = [];
    text.split(/\n\s*\n/).forEach(function (para) {
      para = para.trim();
      if (!para) return;
      if (para.length <= 70) { out.push(para); return; }
      // 長い段落は文で分ける。短い文は前の文につなげる
      var start = out.length;
      (para.match(/[^。！？]+[。！？]*\s*/g) || [para]).forEach(function (sentence) {
        sentence = sentence.trim();
        if (!sentence) return;
        if (out.length > start && sentence.length < 12) out[out.length - 1] += sentence; else out.push(sentence);
      });
    });
    return out.length ? out : [""];
  }
  function wantSection() { return Math.max(0, Math.min(first.length - 1, cur + shift)); }
  function renderNotes() {
    if (!blocks.length) return;
    var s = wantSection();
    if (blocks[block].section !== s) block = first[s];
    $("section").textContent = s + 1 + " / " + first.length;
    var box = $("notes"), els = box.children;
    Array.prototype.forEach.call(els, function (el, i) {
      el.classList.toggle("cur", i === block);
      el.classList.toggle("prev", i === block - 1);
    });
    // 直前のブロックは話し終わる途中なので、画面に残す。直前のブロックが長いときは今のブロックが隠れない所まで送る
    // 送るのはブロックが変わったときだけにする。手でスクロールした位置を、同じブロックにいる間は動かさない
    if (block !== scrolled) {
      scrolled = block;
      var top = function (i) { return els[i].offsetTop - box.offsetTop; };
      var to = block ? Math.max(top(block - 1), top(block) - box.clientHeight * 0.45) : 0;
      box.scrollTo({ top: to - 8, behavior: "smooth" });
    }
    // 手で動かしたブロックに、話した内容の照合の位置を合わせる
    if (follower.block() !== block) follower.seek(block);
    paint();
  }
  // 聞き取りがオンの間、話し終えた所までの文字の色を変える。色を付けるのは読んでいるブロックとその直前だけにする
  function paint() {
    var p = listening && blocks.length ? follower.progress() : { block: -2, chars: 0 };
    Array.prototype.forEach.call($("notes").children, function (el, i) {
      var n = i === p.block ? p.chars : i === p.block - 1 ? blocks[i].text.length : 0;
      if (+el.dataset.said === n) return;
      el.dataset.said = n;
      el.firstChild.textContent = blocks[i].text.slice(0, n);
      el.lastChild.textContent = blocks[i].text.slice(n);
    });
  }
  // ブロックbを今の位置にする。syncのときは、そのブロックの節に対応するスライドへ移る。
  // スライドが節より少なくて移れない分だけがずれとして残る
  function setBlock(b, sync) {
    if (!blocks.length) return;
    block = Math.max(0, Math.min(blocks.length - 1, b));
    var s = blocks[block].section;
    if (sync) {
      var target = count ? Math.min(count - 1, s) : s;
      shift = s - target;
      goto(target, true);
    } else shift = s - cur;
    renderNotes();
  }
  function loadNotes() {
    fetch("/notes").then(function (r) { return r.ok ? r.text() : ""; }).then(function (text) {
      var sections = text.split(/^---[ \t]*$/m).map(function (s) { return s.trim(); });
      if (sections.length === 1 && !sections[0]) sections = [];
      blocks = []; first = []; block = 0; scrolled = -1;
      sections.forEach(function (s, i) {
        first.push(blocks.length);
        split(s).forEach(function (t) { blocks.push({ text: t, section: i }); });
      });
      follower = createFollower(blocks.map(function (b) { return b.text; }));
      var box = $("notes");
      box.textContent = "";
      $("section").textContent = "";
      blocks.forEach(function (b, i) {
        var el = document.createElement("div");
        el.className = first[b.section] === i ? "note head" : "note";
        el.dataset.slide = b.section + 1;
        el.dataset.said = 0;
        var said = document.createElement("span");
        said.className = "said";
        el.appendChild(said);
        el.appendChild(document.createTextNode(b.text));
        // ブロックのクリックで、そのブロックを今の位置にする
        el.addEventListener("click", function () { setBlock(i, true); });
        box.appendChild(el);
      });
      renderNotes();
    });
  }
  var size = load("notesSize", 22);
  function setSize(px) {
    size = Math.max(14, Math.min(48, px));
    document.documentElement.style.setProperty("--notes-size", size + "px");
    save("notesSize", size);
  }
  setSize(size);
  $("smaller").addEventListener("click", function () { setSize(size - 2); });
  $("larger").addEventListener("click", function () { setSize(size + 2); });
  $("reload").addEventListener("click", loadNotes);

  // ---- 話した内容に合わせて台本とスライドを進める（試験的な機能） ----
  // 台本の切り替えは台本の節だけを進める。スライドの切り替えはスライドを進め、台本もそれに付いて進む。
  // どちらかがオンの間だけ聞き取る
  var Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  var auto = { notes: false, slides: false }, listening = false, recognition = null;
  function setAuto(kind, on) {
    auto[kind] = on;
    $("mic").setAttribute("aria-pressed", String(auto.notes));
    $("mic-slides").setAttribute("aria-pressed", String(auto.slides));
    var want = auto.notes || auto.slides;
    if (want === listening) return;
    listening = want;
    if (want) recognition.start(); else recognition.stop();
    paint();
  }
  // 聞き取りでブロックbへ進む。節が変わり、スライドの切り替えがオンなら、変わった節の数だけスライドも進める
  function follow(b) {
    var d = blocks[b].section - blocks[block].section;
    if (auto.slides && d > 0) goto(count ? Math.min(count - 1, cur + d) : cur + d, true);
    setBlock(b);
  }
  if (!Recognition) $("mic").disabled = $("mic-slides").disabled = true;
  else {
    recognition = new Recognition();
    recognition.lang = "ja-JP";
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.onresult = function (e) {
      // 止めた後に遅れて届いた結果では進めない
      if (!listening) return;
      // 直近の聞き取りだけを使う。確定した文と途中の文をつなげる
      var text = "";
      for (var i = Math.max(0, e.results.length - 2); i < e.results.length; i++) text += e.results[i][0].transcript;
      if (!blocks.length) return;
      var at = follower.hear(text);
      if (at > block) follow(at); else paint();
    };
    // 無音が続くと認識が終わるので、オンの間は始め直す
    recognition.onend = function () { if (listening) recognition.start(); };
    recognition.onerror = function (e) {
      if (e.error === "not-allowed" || e.error === "service-not-allowed" || e.error === "audio-capture") {
        setAuto("notes", false);
        setAuto("slides", false);
      }
    };
    $("mic").addEventListener("click", function () { setAuto("notes", !auto.notes); });
    $("mic-slides").addEventListener("click", function () { setAuto("slides", !auto.slides); });
  }

  // ---- 操作 ----
  $("prev").addEventListener("click", function () { goto(cur - 1, true); });
  $("forward").addEventListener("click", function () { goto(cur + 1, true); });
  // スライドのクリックは閲覧者の画面と同じにする。左3割で戻り、それ以外で進む
  $("stage").addEventListener("click", function (e) {
    var r = this.getBoundingClientRect();
    goto(cur + (e.clientX - r.left < r.width * 0.3 ? -1 : 1), true);
  });
  $("upnext").addEventListener("click", function () { goto(cur + 1, true); });
  document.addEventListener("keydown", function (e) {
    if (e.metaKey || e.ctrlKey || e.altKey || e.target.tagName === "INPUT" || $("settings").open) return;
    switch (e.key) {
      case "ArrowRight": case "PageDown": case " ": case "Enter": goto(cur + 1, true); break;
      case "ArrowLeft": case "PageUp": case "Backspace": goto(cur - 1, true); break;
      case "Home": goto(0, false); break;
      case "End": if (count) goto(count - 1, false); break;
      case "ArrowDown": setBlock(block + 1, true); break;
      case "ArrowUp": setBlock(block - 1, true); break;
      case "t": case "T": timer.toggle(); break;
      default: return;
    }
    e.preventDefault();
  });
  // ボタンにフォーカスが残るとSpaceでボタンが押されるので、押した後にフォーカスを外す
  document.addEventListener("click", function (e) {
    var b = e.target.closest("button");
    if (b) b.blur();
  });

  $("title").textContent = config.title;
  document.title = config.title + " - 発表者の画面";
  loadNotes();
  render();
});
