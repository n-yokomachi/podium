fetch("/config").then(function (r) { return r.json(); }).then(function (config) {
  var $ = function (id) { return document.getElementById(id); };
  var t = window.i18n.t;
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
    // 画面を開くたびに0から始める。閉じている間は進めない
    var s = { base: 0, since: null };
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
      draw();
      tellDeck();
      tellGlasses();
    }
    setInterval(draw, 250);
    // メガネは受け取った時間から秒を自分で数える。ずれないように動いている間は1分ごとに送り直す
    setInterval(function () { if (s.since) tellGlasses(); }, 60000);
    return {
      toggle: toggle,
      reset: function () { s.base = 0; s.since = null; draw(); tellDeck(); tellGlasses(); },
      // 一度でも動かしたか。スライドは発表が始まったかどうかの判断に使う
      started: function () { return !!s.since || s.base > 0; },
      // メガネに送る形。minutesは持ち時間（分）で、0なら残りを出さない
      state: function () { return { elapsed: elapsed(), running: !!s.since, minutes: config.minutes > 0 ? config.minutes : 0 }; },
    };
  })();
  $("toggle").addEventListener("click", timer.toggle);
  $("reset").addEventListener("click", timer.reset);

  // ---- 設定 ----
  // 題名、持ち時間、スライドのフォルダ、台本のファイルをdeck.jsonに保存する
  var form = $("settings-form"), FIELDS = ["title", "minutes", "slides", "notes", "advance", "voice", "engine"];
  // スライドの配色はdeck.jsonに書かずに、スライドがブラウザに保存する。スライドが対応しているときだけ選べる
  var themes = null, theme = null;
  function themeChoice() { return themes ? form.elements.theme.value : theme; }
  $("gear").addEventListener("click", function () {
    FIELDS.forEach(function (k) { form.elements[k].value = config[k]; });
    $("theme").disabled = !themes;
    $("theme").title = themes ? "" : t("themeUnsupported");
    form.elements.theme.value = theme || "";
    form.elements.lang.value = window.i18n.choice();
    $("settings-error").textContent = "";
    $("check").textContent = "";
    $("settings").showModal();
  });
  // 言語は選んだ時点でその場で切り替える。deck.jsonには書かない
  Array.prototype.forEach.call(form.elements.lang, function (el) {
    el.addEventListener("change", function () { window.i18n.set(el.value); });
  });
  window.i18n.onchange(function () {
    document.title = config.title + " - " + t("page");
    $("theme").title = themes ? "" : t("themeUnsupported");
    $("check").textContent = "";
    Array.prototype.forEach.call($("notes").querySelectorAll(".anchor"), function (a) { a.title = anchorTitle(a.parentNode.classList.contains("head")); });
    Array.prototype.forEach.call($("marks").children, function (m) { m.title = t("markRemove"); });
    tellGlasses();
  });
  $("settings-cancel").addEventListener("click", function () { $("settings").close(); });
  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var body = { uiLang: window.i18n.lang() };
    FIELDS.forEach(function (k) { body[k] = form.elements[k].value; });
    // 配色は発表者の画面の中のスライドと閲覧者の画面へ知らせて、その場で切り替える。配色だけを変えたときは読み込み直さない
    if (themeChoice() !== theme) { theme = themeChoice(); channel.postMessage({ type: "theme", theme: theme }); }
    if (FIELDS.every(function (k) { return String(body[k]) === String(config[k]); })) { $("settings").close(); return; }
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
  // sourceは台本のファイルの中身、sepsは切れ目の行の場所
  var blocks = [], first = [], block = 0, shift = 0, follower = null, scrolled = -1, source = "", seps = [];

  function sendGo(animate) { channel.postMessage({ type: "go", n: cur, count: count, animate: animate }); }
  function goto(n, animate) {
    n = Math.max(0, count ? Math.min(count - 1, n) : n);
    if (n === cur) return;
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
    if ("themes" in m) { themes = m.themes; theme = m.theme; }
    // 読み込み直したスライドに台本の位置を知らせ直す
    if (m.type === "ready") toldDeck = "";
    if (m.role === "audience") {
      lastPong = Date.now();
      showLink();
      // 閲覧者の画面で直接進めたときと、発表者の画面を読み込み直したときは、閲覧者の画面の位置に合わせる
      if ((m.type === "at" || (m.type === "ready" && adopt)) && m.n !== cur) {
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
  // 節（---で分けた単位）はスライドに対応する。節を段落と文で分けたブロックを、読む位置の単位にする。
  // 画面から台本を直せるように、ブロックと切れ目がファイルのどこにあるか（at、end、seps）を持つ
  function parse(text) {
    var out = { blocks: [], first: [], seps: [] };
    if (!text.trim()) return out;
    var ranges = [], from = 0, re = /^---[ \t]*$/gm, m;
    while ((m = re.exec(text))) {
      ranges.push([from, m.index]);
      out.seps.push([m.index, m.index + m[0].length]);
      from = m.index + m[0].length;
    }
    ranges.push([from, text.length]);
    ranges.forEach(function (r, section) {
      out.first.push(out.blocks.length);
      var body = text.slice(r[0], r[1]), paras = /[^\n]*\S[^\n]*(?:\n[^\n]*\S[^\n]*)*/g, p;
      while ((p = paras.exec(body))) {
        var para = p[0].trim(), at = r[0] + p.index + (p[0].length - p[0].trimStart().length);
        if (para.length <= 70) { out.blocks.push({ text: para, section: section, at: at, end: at + para.length }); continue; }
        // 長い段落は文で分ける。短い文は前の文につなげる
        var start = out.blocks.length, sentences = /[^。！？]+[。！？]*\s*/g, q;
        while ((q = sentences.exec(para))) {
          var sentence = q[0].trim();
          if (!sentence) continue;
          var sAt = at + q.index + (q[0].length - q[0].trimStart().length), last = out.blocks[out.blocks.length - 1];
          if (out.blocks.length > start && sentence.length < 12) {
            last.end = sAt + sentence.length;
            last.text = text.slice(last.at, last.end);
          } else out.blocks.push({ text: sentence, section: section, at: sAt, end: sAt + sentence.length });
        }
      }
      if (out.blocks.length === out.first[section]) out.blocks.push({ text: "", section: section, at: r[1], end: r[1] });
    });
    return out;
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
    renderMarks();
    // 送るのはブロックが変わったときだけにする。手でスクロールした位置を、同じブロックにいる間は動かさない
    if (block !== scrolled) {
      scrolled = block;
      // 直前のブロックは話し終わる途中なので、画面に残す。直前のブロックが長いときは今のブロックが隠れない所まで送る
      var top = function (i) { return els[i].offsetTop - box.offsetTop; };
      var to = block ? Math.max(top(block - 1), top(block) - box.clientHeight * 0.45) : 0;
      box.scrollTo({ top: to - 8, behavior: "smooth" });
    }
    // 手で動かしたブロックに、話した内容の照合の位置を合わせる
    if (follower.block() !== block) follower.seek(block);
    paint();
    tellGlasses();
  }
  // 聞き取りがオンの間、話し終えた所までの文字の色を変える。色を付けるのは読んでいるブロックとその直前だけにする
  function paint() {
    var p = listening && blocks.length ? follower.progress() : { block: -2, chars: 0 };
    Array.prototype.forEach.call($("notes").children, function (el, i) {
      var n = i === p.block ? p.chars : i === p.block - 1 ? blocks[i].text.length : 0;
      if (+el.dataset.said === n) return;
      el.dataset.said = n;
      el._said.textContent = blocks[i].text.slice(0, n);
      el._rest.textContent = blocks[i].text.slice(n);
    });
    if (blocks.length) tellDeck(p.block === block ? p.chars : 0);
  }
  // スライドに今の台本の位置を知らせる。スライドは台本に合わせた動きに使える。
  // partは節の中で何番目のブロックか、saidは今のブロックの話し終えた文字数
  var toldDeck = "", saidNow = 0;
  function tellDeck(said) {
    if (!blocks.length) return;
    // タイマーの操作で呼ぶときは、話し終えた文字数を前のままにする
    if (said == null) said = saidNow;
    saidNow = said;
    var b = blocks[block];
    // boxesは今のブロックで強調する場所、markedは今の節に強調する場所を決めたブロックがあるか
    var m = { type: "notes", part: block - first[b.section], text: b.text, said: said, started: timer.started(),
      prev: block ? blocks[block - 1].text : "", next: block + 1 < blocks.length ? blocks[block + 1].text : "",
      boxes: marks[block + 1] || [], marked: blocks.some(function (x, i) { return x.section === b.section && marks[i + 1]; }) };
    var key = JSON.stringify(m);
    if (key === toldDeck) return;
    toldDeck = key;
    channel.postMessage(m);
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
  function anchorTitle(head) { return t(head ? "anchorRemove" : "anchorAdd"); }
  // keepは台本を直した後の読み込みで、今のブロックの番号とスクロールの位置を保つ
  function loadNotes(keep) {
    fetch("/notes").then(function (r) { return r.ok ? r.text() : ""; }).then(function (text) {
      var parsed = parse(text), at = keep === true ? block : -1;
      // 文を直してブロックの数が変わったら、直したブロックより後ろの強調する場所の番号をずらす
      if (at >= 0 && blocks.length && parsed.blocks.length !== blocks.length) shiftMarks(at, parsed.blocks.length - blocks.length);
      source = text; blocks = parsed.blocks; first = parsed.first; seps = parsed.seps;
      block = 0; scrolled = -1;
      follower = createFollower(blocks.map(function (b) { return b.text; }), config.advance === "early");
      var box = $("notes"), y = box.scrollTop;
      box.textContent = "";
      $("section").textContent = "";
      blocks.forEach(function (b, i) {
        var head = first[b.section] === i;
        var el = document.createElement("div");
        el.className = head ? "note head" : "note";
        el.dataset.said = 0;
        if (i) {
          // ブロックの間の切れ目。編集の間はクリックで切れ目を入れたり外したりする
          var anchor = document.createElement("button");
          anchor.type = "button";
          anchor.className = "anchor";
          anchor.dataset.slide = b.section + 1;
          anchor.title = anchorTitle(head);
          anchor.addEventListener("click", function (e) { e.stopPropagation(); toggleAnchor(i); });
          el.appendChild(anchor);
        }
        var body = document.createElement("span");
        body.className = "text";
        el._said = document.createElement("span");
        el._said.className = "said";
        el._rest = document.createElement("span");
        el._rest.textContent = b.text;
        body.appendChild(el._said);
        body.appendChild(el._rest);
        el.appendChild(body);
        // ブロックのクリックで、そのブロックを今の位置にする。編集の間は文を直せる
        el.addEventListener("click", function () { if (i !== block || !editing) setBlock(i, true); });
        body.addEventListener("focus", function () { body.textContent = b.text; });
        body.addEventListener("blur", function () {
          var edited = body.textContent.trim();
          if (edited !== b.text) write(source.slice(0, b.at) + edited + source.slice(b.end), i);
        });
        box.appendChild(el);
      });
      setEditing(editing);
      if (at >= 0 && blocks.length) {
        // 直した所のスライドが見えるように、今のブロックの節のスライドへ移る
        scrolled = Math.min(blocks.length - 1, at);
        setBlock(scrolled, true);
        box.scrollTop = y;
      } else renderNotes();
    });
  }

  // ---- 台本の編集 ----
  // 編集の間は、ブロックの文を直せる。ブロックの間をクリックすると、スライドの切れ目（---の行）を入れたり外したりできる
  var editing = false;
  function setEditing(on) {
    editing = on;
    $("edit").setAttribute("aria-pressed", String(on));
    $("notes").classList.toggle("editing", on);
    Array.prototype.forEach.call($("notes").querySelectorAll(".text"), function (el) {
      if (on) el.setAttribute("contenteditable", "plaintext-only"); else el.removeAttribute("contenteditable");
    });
    $("marks").hidden = !on;
  }

  // ---- 台本のブロックに合わせた強調 ----
  // 編集の間、今のスライドの上をドラッグして今のブロックで強調する場所を決める。箱をクリックすると外す。
  // 箱はスライドの幅と高さに対する割合（[左, 上, 幅, 高さ]）で持ち、台本の先頭から数えたブロックの番号（1始まり）ごとに書く
  var marks = {};
  fetch("/highlights").then(function (r) { return r.ok ? r.json() : {}; }).then(function (m) {
    marks = m || {};
    if (blocks.length) { renderMarks(); paint(); }
  });
  function saveMarks() {
    fetch("/highlights", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(marks) });
    renderMarks();
    paint();
  }
  function shiftMarks(after, delta) {
    var moved = {};
    Object.keys(marks).forEach(function (k) { moved[+k > after + 1 ? +k + delta : k] = marks[k]; });
    marks = moved;
    saveMarks();
  }
  function place(el, b) {
    el.style.left = b[0] * 100 + "%"; el.style.top = b[1] * 100 + "%";
    el.style.width = b[2] * 100 + "%"; el.style.height = b[3] * 100 + "%";
  }
  function renderMarks() {
    var layer = $("marks");
    layer.textContent = "";
    (marks[block + 1] || []).forEach(function (b, n) {
      var el = document.createElement("button");
      el.type = "button";
      el.className = "mark";
      el.title = t("markRemove");
      place(el, b);
      el.addEventListener("pointerdown", function (e) { e.stopPropagation(); });
      el.addEventListener("click", function (e) {
        e.stopPropagation();
        marks[block + 1].splice(n, 1);
        if (!marks[block + 1].length) delete marks[block + 1];
        saveMarks();
      });
      layer.appendChild(el);
    });
    Array.prototype.forEach.call($("notes").children, function (el, i) { el.classList.toggle("marked", !!marks[i + 1]); });
  }
  (function () {
    var layer = $("marks"), from = null, draft = null;
    function point(e) {
      var r = layer.getBoundingClientRect();
      return [Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), Math.max(0, Math.min(1, (e.clientY - r.top) / r.height))];
    }
    function box(e) {
      var p = point(e);
      return [Math.min(from[0], p[0]), Math.min(from[1], p[1]), Math.abs(p[0] - from[0]), Math.abs(p[1] - from[1])]
        .map(function (v) { return Math.round(v * 10000) / 10000; });
    }
    layer.addEventListener("pointerdown", function (e) {
      if (!blocks.length) return;
      from = point(e);
      draft = document.createElement("div");
      draft.className = "draft";
      layer.appendChild(draft);
      layer.setPointerCapture(e.pointerId);
    });
    layer.addEventListener("pointermove", function (e) { if (from) place(draft, box(e)); });
    layer.addEventListener("pointerup", function (e) {
      if (!from) return;
      var b = box(e);
      from = null;
      // 小さすぎる箱はクリックとして捨てる
      if (b[2] > 0.01 && b[3] > 0.01) (marks[block + 1] = marks[block + 1] || []).push(b);
      saveMarks();
    });
    // スライドの枠のクリックでスライドが進まないようにする
    layer.addEventListener("click", function (e) { e.stopPropagation(); });
  })();
  // 直した台本をファイルに書いて読み込み直す。atは今の位置にするブロック
  function write(text, at) {
    fetch("/notes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: text }) })
      .then(function (r) { if (r.ok) { block = at; loadNotes(true); } });
  }
  function toggleAnchor(i) {
    var b = blocks[i];
    if (first[b.section] === i) {
      var sep = seps[b.section - 1];
      write(source.slice(0, sep[0]).replace(/\s+$/, "") + "\n\n" + source.slice(sep[1]).replace(/^\s+/, ""), i);
    } else write(source.slice(0, b.at).replace(/\s+$/, "") + "\n\n---\n\n" + source.slice(b.at), i);
  }
  $("edit").addEventListener("click", function () {
    // 編集の間に話した内容で台本が動かないように、聞き取りを止める
    if (!editing) setListening(false);
    setEditing(!editing);
  });
  var size = load("notesSize", 22);
  function setSize(px) {
    size = Math.max(14, Math.min(48, px));
    document.documentElement.style.setProperty("--notes-size", size + "px");
    save("notesSize", size);
  }
  setSize(size);
  $("smaller").addEventListener("click", function () { setSize(size - 2); });
  $("larger").addEventListener("click", function () { setSize(size + 2); });
  $("reload").addEventListener("click", function () { loadNotes(); });

  // ---- 話した内容に合わせて台本とスライドを進める（試験的な機能） ----
  // マイクのボタンで聞き取りを始めると台本が進む。台本が切れ目を越えたときにスライドも進む
  var Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  var listening = false, recognition = null;
  function setListening(on) {
    if (on === listening) return;
    listening = on;
    $("mic").setAttribute("aria-pressed", String(on));
    if (useMac) {
      // 音声認識がmacOSのときは、サーバーが音を認識へ流す。このPCのマイクを使うときだけ、音をここからサーバーへ送る
      fetch("/hear/" + (on ? "on" : "off"), { method: "POST" });
      if (!useG2) { if (on) micOpen(); else micClose(); }
    } else if (on) { if (useG2) g2Open(); hear(); } else { recognition.stop(); g2Close(); }
    paint();
    tellGlasses();
  }
  function hear() { if (g2) recognition.start(g2.track); else recognition.start(); }
  // このPCのマイクの音を16kHz、16ビット、モノラルのPCMにして、順にサーバーへ送る
  var mic = null;
  function micOpen() {
    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
      if (!listening) return stream.getTracks().forEach(function (t) { t.stop(); });
      var ctx = new AudioContext({ sampleRate: 16000 }), node = ctx.createScriptProcessor(2048, 1, 1), queue = Promise.resolve();
      node.onaudioprocess = function (e) {
        var data = e.inputBuffer.getChannelData(0), pcm = new Int16Array(data.length);
        for (var i = 0; i < data.length; i++) pcm[i] = Math.max(-1, Math.min(1, data[i])) * 32767;
        if (check) check.bytes += pcm.byteLength;
        queue = queue.then(function () { return fetch("/hear/audio", { method: "POST", body: pcm }); }).catch(function () {});
      };
      ctx.createMediaStreamSource(stream).connect(node);
      node.connect(ctx.destination);
      mic = { ctx: ctx, stream: stream };
    }, function () { setListening(false); });
  }
  function micClose() {
    if (!mic) return;
    mic.stream.getTracks().forEach(function (t) { t.stop(); });
    mic.ctx.close();
    mic = null;
  }

  // ---- Even G2との連携 ----
  // 聞き取りに使うマイクがEven G2のときは、今のブロックから先の台本をメガネに出す。
  // 聞き取りの間は、メガネのマイクの音をサーバーから受け取って、このPCのマイクの代わりに認識へ渡す
  // メガネの画面からはみ出すとスクロールのバーが出るので、収まる行数だけを出す。画面は576×288で、1行の高さは27である
  // 1行目はタイマーに使うので、台本は残りの8行に収める
  var G2_LINES = 8, G2_WIDTH = 568;
  // 行数はメガネのフォントの幅で測る。ライブラリを読み込めないときは、1行を全角26文字として見積もる
  var lines = function (text) {
    return text.split("\n").reduce(function (n, row) { return n + Math.max(1, Math.ceil(row.length / 26)); }, 0);
  };
  if (config.voice === "g2") import("/g2/pretext.js").then(function (m) {
    lines = function (text) { return m.measureTextWrap(text, G2_WIDTH).lineCount; };
    told = "";
    tellGlasses();
  }, function () {});
  var G2_MARK = "■ "; // 今のブロックの頭に付ける印。メガネの文字は色や太さを変えられない
  var G2_PEEK = "□ "; // メガネのスクロールで見ているブロックの頭に付ける印
  // peekはメガネのスクロールで見ているブロックが今のブロックからいくつ離れているか。台本の位置とスライドは動かさない
  var peek = 0, peekFrom = 0;
  var useG2 = config.voice === "g2", useMac = config.engine === "mac", g2 = null, told = "";
  $("mic").querySelector(".dot").hidden = !useG2;
  // pingは接続の確認のときだけ渡す。メガネの画面が同じ値を返してくる
  function tellGlasses(ping) {
    if (!useG2) return;
    // 台本が別のブロックへ移ったら、見ている位置を今のブロックへ戻す
    if (block !== peekFrom) peek = 0;
    var at = block + peek;
    function line(i) { return (i === block ? G2_MARK : i === at ? G2_PEEK : "") + blocks[i].text; }
    var text = blocks.length ? line(at) : "";
    // 直前のブロックは、次のブロックの分の2行を残して出す。収まらないときは終わりの側だけを出す
    if (at > 0) {
      var prev = line(at - 1), cut = 0;
      while (cut < prev.length && lines((cut ? "…" : "") + prev.slice(cut) + "\n\n" + text) > G2_LINES - 2) cut++;
      if (cut < prev.length) text = (cut ? "…" : "") + prev.slice(cut) + "\n\n" + text;
    }
    // 先のブロックを収まる分だけ出す。最後のブロックは収まる所で切る
    for (var i = at + 1; i < blocks.length; i++) {
      var next = line(i);
      while (next && lines(text + "\n\n" + next) > G2_LINES) next = next.slice(0, -1);
      if (next) text += "\n\n" + next;
      if (next !== line(i)) break;
    }
    var state = { text: text, mic: listening, timer: timer.state(), lang: window.i18n.lang() };
    if (ping) state.ping = ping;
    state = JSON.stringify(state);
    if (state === told) return;
    told = state;
    fetch("/g2/state", { method: "POST", body: state });
  }
  // メガネの画面とつながっているかを、マイクのボタンの点で示す
  // サーバーからの知らせを受ける。メガネの接続と音とスクロール、macOSの音声認識の結果が届く
  if (useG2 || useMac) {
    var feed = new EventSource("/g2/feed"), playAt = 0, said = "";
    // macOSの音声認識は、話している途中の文を伸ばしながら届け、区切りで確定する。確定した文の後ろに途中の文をつなげて照合する
    feed.addEventListener("heard", function (e) {
      var r = JSON.parse(e.data);
      heard((said + r.text).slice(-200));
      if (r.final) said = r.text;
    });
    // サーバーはつないだメガネに最後に受け取った状態を渡す。タイマーの経過が古いので今の値を送り直す
    feed.addEventListener("glasses", function (e) { $("mic").classList.toggle("on", +e.data > 0); tellGlasses(); });
    // メガネのスクロールで、メガネに出すブロックだけを前後に動かす。タップ（0）で今のブロックへ戻す
    feed.addEventListener("move", function (e) {
      if (block !== peekFrom) peek = 0;
      peekFrom = block;
      peek = +e.data ? Math.max(-block, Math.min(blocks.length - 1 - block, peek + +e.data)) : 0;
      tellGlasses();
    });
    // 届いた音（16kHz、16ビット、モノラルのPCM）を、途切れないように続けて並べて認識へ流す。スピーカーには出さない
    feed.addEventListener("pong", function (e) {
      var pong = JSON.parse(e.data);
      if (!check || pong.ping !== check.ping) return;
      check.pong = pong;
      check.ms = Math.round(performance.now() - check.sent);
    });
    feed.onmessage = function (e) {
      if (check) check.bytes += e.data.length;
      if (!g2) return;
      var bytes = Uint8Array.from(atob(e.data), function (c) { return c.charCodeAt(0); });
      var pcm = new Int16Array(bytes.buffer, 0, bytes.length >> 1);
      if (!pcm.length) return;
      var buffer = g2.ctx.createBuffer(1, pcm.length, 16000), data = buffer.getChannelData(0);
      for (var i = 0; i < pcm.length; i++) data[i] = pcm[i] / 32768;
      var node = g2.ctx.createBufferSource();
      node.buffer = buffer;
      node.connect(g2.out);
      playAt = Math.max(playAt, g2.ctx.currentTime + 0.05);
      node.start(playAt);
      playAt += buffer.duration;
    };
  }
  function g2Open() {
    var ctx = new AudioContext(), out = ctx.createMediaStreamDestination();
    playAt = 0;
    g2 = { ctx: ctx, out: out, track: out.stream.getAudioTracks()[0] };
  }
  function g2Close() {
    if (!g2) return;
    g2.ctx.close();
    g2 = null;
  }
  // 聞き取りでブロックbへ進む。節が変わったら、変わった節の数だけスライドも進める
  function follow(b) {
    var d = blocks[b].section - blocks[block].section;
    if (d > 0) goto(count ? Math.min(count - 1, cur + d) : cur + d, true);
    setBlock(b);
  }
  // 聞き取った文で台本を進める
  function heard(text) {
    // 止めた後に遅れて届いた結果では進めない
    if (!listening) return;
    // 接続の確認の間は、聞き取れた文を残すだけで台本を動かさない
    if (check) { check.text = text; return; }
    if (!blocks.length) return;
    var at = follower.hear(text);
    if (at > block) follow(at); else paint();
  }
  if (useMac) $("mic").addEventListener("click", function () { setListening(!listening); });
  else if (!Recognition) $("mic").disabled = true;
  else {
    recognition = new Recognition();
    recognition.lang = config.lang;
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.onresult = function (e) {
      // 直近の聞き取りだけを使う。確定した文と途中の文をつなげる
      var text = "";
      for (var i = Math.max(0, e.results.length - 2); i < e.results.length; i++) text += e.results[i][0].transcript;
      heard(text);
    };
    // 無音が続くと認識が終わるので、オンの間は始め直す
    recognition.onend = function () { if (listening) hear(); };
    recognition.onerror = function (e) {
      if (check) check.error = e.error;
      if (e.error === "not-allowed" || e.error === "service-not-allowed" || e.error === "audio-capture") setListening(false);
    };
    $("mic").addEventListener("click", function () { setListening(!listening); });
  }

  // ---- 接続の確認 ----
  // 設定の「接続を確認する」で、6秒だけ聞き取りをオンにして、メガネとの往復、メガネのマイクの音、音声認識を確認する
  var CHECK_MS = 6000, check = null;
  function showCheck(rows) {
    $("check").textContent = "";
    rows.forEach(function (row) {
      var dt = document.createElement("dt"), dd = document.createElement("dd");
      dt.textContent = row[0];
      dd.textContent = row[1];
      if (row.length > 2) dd.className = row[2] ? "ok" : "ng";
      $("check").append(dt, dd);
    });
  }
  $("check-run").addEventListener("click", function () {
    if (check) return;
    var was = listening;
    check = { ping: String(Date.now()), sent: performance.now(), pong: null, ms: 0, bytes: 0, text: "", error: "" };
    showCheck([[t("checking"), t("speak")]]);
    tellGlasses(check.ping);
    var can = useMac || !!recognition;
    if (can && !was) setListening(true);
    setTimeout(function () {
      var c = check, rows = [];
      check = null;
      if (can && !was) setListening(false);
      if (useG2) {
        rows.push([t("cGlassesScreen"), c.pong ? t("cOk", { ms: c.ms }) : t("cNoReply"), !!c.pong]);
        rows.push([t("cGlasses"), c.pong && c.pong.glasses ? t("cConnected") : t("cDisconnected"), !!(c.pong && c.pong.glasses)]);
        rows.push([t("cMic"), c.bytes ? t("cAudioOk") : t("cAudioNg"), c.bytes > 0]);
      }
      rows.push([t("cRecognition"), c.text ? t("cHeard", { text: c.text }) : c.error ? t("cError", { error: c.error }) : t("cNothing"), !!c.text]);
      showCheck(rows);
    }, CHECK_MS);
  });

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
    if (e.metaKey || e.ctrlKey || e.altKey || e.target.tagName === "INPUT" || e.target.isContentEditable || $("settings").open) return;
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
  document.title = config.title + " - " + t("page");
  loadNotes();
  render();
});
