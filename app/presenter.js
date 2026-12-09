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

  // ---- スライドの位置 ----
  var cur = 0, count = null, lastPong = 0;
  // 台本の節は既定でスライドと同じ番号になる。shiftは台本だけを動かした分のずれ
  var notes = [], shift = 0;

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
    renderNotes();
  }

  channel.onmessage = function (e) {
    var m = e.data;
    if (m.count) count = m.count;
    if (m.role === "audience") {
      lastPong = Date.now();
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
  // 読み込みの直後だけ、すでに開いている閲覧者の画面の位置を引き継ぐ
  var adopt = true;
  setTimeout(function () { if (adopt) { adopt = false; sendGo(false); } }, 1500);
  channel.postMessage({ type: "hello" });

  setInterval(function () {
    channel.postMessage({ type: "ping" });
    var on = Date.now() - lastPong < 5000;
    $("link").textContent = on ? "閲覧者の画面とつながっています" : "閲覧者の画面は開いていません";
    $("link").classList.toggle("on", on);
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
  }
  function loadNotes() {
    fetch("/notes").then(function (r) { return r.ok ? r.text() : ""; }).then(function (text) {
      notes = text.split(/^---[ \t]*$/m).map(function (s) { return s.trim(); });
      if (notes.length === 1 && !notes[0]) notes = [];
      var box = $("notes");
      box.textContent = "";
      if (!notes.length) {
        var empty = document.createElement("div");
        empty.className = "empty";
        empty.textContent = "台本はありません";
        box.appendChild(empty);
        $("section").textContent = "";
        return;
      }
      notes.forEach(function (s, i) {
        var el = document.createElement("div");
        el.className = "note";
        el.textContent = s;
        // 節のクリックで、その節を今のスライドの台本にする
        el.addEventListener("click", function () { shift = i - cur; renderNotes(); });
        box.appendChild(el);
      });
      renderNotes();
    });
  }
  function nudge(d) {
    var at = Math.max(0, Math.min(notes.length - 1, section() + d));
    shift = at - cur;
    renderNotes();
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
      $("toggle").textContent = s.since ? "一時停止" : e ? "再開" : "開始";
      var box = $("remain-box");
      if (s.minutes > 0) {
        var left = s.minutes * 60000 - e;
        $("remain").textContent = (left < 0 ? "+" : "") + fmt(left);
        box.classList.toggle("over", left < 0);
        box.classList.toggle("warn", left >= 0 && left < 120000);
        box.querySelector(".caption").textContent = left < 0 ? "超過" : "残り";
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

  // ---- 操作 ----
  document.addEventListener("keydown", function (e) {
    if (e.metaKey || e.ctrlKey || e.altKey || e.target.tagName === "INPUT") return;
    switch (e.key) {
      case "ArrowRight": case "PageDown": case " ": case "Enter": goto(cur + 1, true); break;
      case "ArrowLeft": case "PageUp": case "Backspace": goto(cur - 1, true); break;
      case "Home": goto(0, false); break;
      case "End": if (count) goto(count - 1, false); break;
      case "ArrowDown": nudge(1); break;
      case "ArrowUp": nudge(-1); break;
      case "t": case "T": timer.toggle(); break;
      default: return;
    }
    e.preventDefault();
  });
  // ボタンにフォーカスが残るとSpaceでボタンが押されるので、押した後にフォーカスを外す
  document.addEventListener("click", function (e) { if (e.target.tagName === "BUTTON") e.target.blur(); });

  $("title").textContent = config.title;
  document.title = config.title + " - 発表者の画面";
  // 画面で変えた持ち時間が保存されていればそれを使い、無ければ設定の値を使う
  if (timer.minutes() == null) timer.minutes(config.minutes);
  $("minutes").value = timer.minutes() || "";
  loadNotes();
  render();
});
