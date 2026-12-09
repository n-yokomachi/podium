fetch("/config").then(function (r) { return r.json(); }).then(function (config) {
  var $ = function (id) { return document.getElementById(id); };
  // 保存する値は登壇ごとに分ける
  var PREFIX = "podium." + config.title + ".";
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
    var s = load("timer", { base: 0, since: null, minutes: null });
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
      if (s.minutes > 0) {
        var left = s.minutes * 60000 - e;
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
      minutes: function (v) {
        if (v === undefined) return s.minutes;
        s.minutes = v; save("timer", s); draw();
      },
    };
  })();
  $("toggle").addEventListener("click", timer.toggle);
  $("reset").addEventListener("click", timer.reset);
  $("minutes").addEventListener("input", function () { timer.minutes(Number(this.value) || 0); });
  // 画面で変えた持ち時間が保存されていればそれを使い、無ければ設定の値を使う
  if (timer.minutes() == null) timer.minutes(config.minutes);
  $("minutes").value = timer.minutes() || "";

  // ---- スライドの位置 ----
  var cur = 0, count = null, lastPong = 0;
  // 台本の節は既定でスライドと同じ番号になる。shiftは台本だけを動かした分のずれ
  var notes = [], shift = 0, follower = null;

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
  function section() { return Math.max(0, Math.min(notes.length - 1, cur + shift)); }
  function renderNotes() {
    if (!notes.length) return;
    var at = section();
    $("section").textContent = at + 1 + " / " + notes.length;
    var box = $("notes");
    Array.prototype.forEach.call(box.children, function (el, i) { el.classList.toggle("cur", i === at); });
    var el = box.children[at];
    box.scrollTo({ top: el.offsetTop - box.offsetTop - 8, behavior: "smooth" });
    // 手で動かした節に、話した内容の照合の位置を合わせる
    if (follower.section() !== at) follower.seek(at);
  }
  function setSection(at) {
    shift = Math.max(0, Math.min(notes.length - 1, at)) - cur;
    renderNotes();
  }
  function loadNotes() {
    fetch("/notes").then(function (r) { return r.ok ? r.text() : ""; }).then(function (text) {
      notes = text.split(/^---[ \t]*$/m).map(function (s) { return s.trim(); });
      if (notes.length === 1 && !notes[0]) notes = [];
      follower = createFollower(notes);
      var box = $("notes");
      box.textContent = "";
      $("section").textContent = "";
      notes.forEach(function (s, i) {
        var el = document.createElement("div");
        el.className = "note";
        el.textContent = s;
        // 節のクリックで、その節を今のスライドの台本にする
        el.addEventListener("click", function () { setSection(i); });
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
    if (!want) $("heard").textContent = "";
    if (want) recognition.start(); else recognition.stop();
  }
  // 聞き取りで台本がd節進んだ。スライドの切り替えがオンならスライドを進め、最後のスライドで進めない分は台本だけを進める
  function advance(d) {
    if (auto.slides) {
      var target = count ? Math.min(count - 1, cur + d) : cur + d;
      d -= target - cur;
      goto(target, true);
    }
    if (d > 0) setSection(section() + d);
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
      $("heard").textContent = text;
      if (!notes.length) return;
      var at = follower.hear(text);
      if (at > section()) advance(at - section());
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
    if (e.metaKey || e.ctrlKey || e.altKey || e.target.tagName === "INPUT") return;
    switch (e.key) {
      case "ArrowRight": case "PageDown": case " ": case "Enter": goto(cur + 1, true); break;
      case "ArrowLeft": case "PageUp": case "Backspace": goto(cur - 1, true); break;
      case "Home": goto(0, false); break;
      case "End": if (count) goto(count - 1, false); break;
      case "ArrowDown": setSection(section() + 1); break;
      case "ArrowUp": setSection(section() - 1); break;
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
