// 自作のプレゼンツールを紹介する2枚。どちらもキャンバス全体を見せたまま、画面に重ねて出す。
// 1枚目は左に名前と特徴を出し、右にキャンバス全体を見せる。2枚目はメガネ越しの見え方にして、レンズに今の台本を出す。
// 2枚目はレンズの奥に最初のスライドを見せて、台本の話した所までを明るくする。
// 要素の出方と消え方はフェードだけにする。
(function () {
  var BASE = "extra/intro/";
  var css = [
    ".pi{position:absolute;inset:0;color:var(--pd-text,#e5e7eb);font-family:'Hiragino Sans','Noto Sans JP',sans-serif}",
    ".pi *{box-sizing:border-box}",
    ".pi>*{opacity:0;transition:opacity .5s ease}",
    ".pi.on>*{opacity:1}",
    ".pi.out>*{opacity:0;transition:opacity .3s ease}",
    // 先へ進むときは、メガネの枠とレンズの外の覆いをカメラが次のスライドへ寄り終わってから消す。レンズ越しに寄って見える
    ".pi.out.ahead>.pi-shade,.pi.out.ahead>.pi-glass{transition:opacity .25s ease .85s}",
    ".pi.still>*{transition:none}",
    // 1枚目
    ".pi-sheet{position:absolute;left:0;top:0;bottom:0;width:720px;padding:0 60px 0 81px;display:flex;flex-direction:column;justify-content:center;background:var(--pd-bg,#0b0e13);border-right:1px solid var(--pd-line,#2a3140);box-shadow:-50vw 0 0 var(--pd-bg,#0b0e13)}",
    ".pi-name{margin:0 0 56px;font:700 120px/1 'Helvetica Neue',Helvetica,sans-serif;letter-spacing:-3px}",
    ".pi-row{padding:26px 0;border-top:1px solid var(--pd-line,#2a3140);font-weight:700;font-size:30px}",
    ".pi-row:last-child{border-bottom:1px solid var(--pd-line,#2a3140)}",
    // キャンバスの上で、カメラが見る場所を示す枠がスライドを順に巡る
    ".pi-cam{position:absolute;left:0;top:0;border:2px solid var(--pd-accent,#5eead4)}",
    ".pi-cam.move{transition:opacity .5s ease,transform 1s cubic-bezier(.6,0,.3,1),width 1s cubic-bezier(.6,0,.3,1),height 1s cubic-bezier(.6,0,.3,1)}",
    // 2枚目
    // レンズの外はキャンバスを隠す。枠の画像は外側が透明なので、隠さないと隣のスライドが見える。16:9より横長の画面の余白も隠す
    ".pi-shade{position:absolute;inset:0;background:radial-gradient(ellipse 500px 410px at 740px 385px,transparent 93%,var(--pd-bg,#0b0e13) 100%);box-shadow:0 0 0 100vmax var(--pd-bg,#0b0e13)}",
    ".pi-hud{position:absolute;left:372px;top:420px;width:656px;height:230px;font:25px/32px Menlo,'Hiragino Sans',monospace;color:#3cff6e;overflow:hidden}",
    ".pi-hud div{margin-bottom:16px}",
    ".pi-hud .said{color:#f2fff5}",
    ".pi-hud .rest{opacity:.72}",
    ".pi-caret{display:inline-block;width:.5em;height:1.05em;margin:0 2px;vertical-align:-.15em;background:currentColor;animation:pi-blink 1s steps(1) infinite}",
    "@keyframes pi-blink{50%{opacity:0}}",
    ".pi-glass{position:absolute;left:0;top:0;width:1440px;height:810px;transform-origin:665px 420px;transform:translate(35px,0) scale(1.16);filter:brightness(1.7)}",
    // 明るい配色では文字を濃い色にする
    "html[data-theme=light] .pi-glass{filter:none}",
    "html[data-theme=light] .pi-hud{color:#0f766e}",
    "html[data-theme=light] .pi-hud .said{color:#12201d}"
  ].join("\n");

  var title = "<style>" + css + "</style>" +
    '<div class="pi"><div class="pi-sheet">' +
      '<div class="pi-name">podium</div>' +
      '<div class="pi-row">音声認識でスライドを自動進行</div>' +
      '<div class="pi-row">スマートグラスEven G2と連携</div>' +
    '</div><div class="pi-cam"></div></div>';
  var glasses = '<div class="pi">' +
      '<div class="pi-shade"></div><div class="pi-hud"></div>' +
      '<img class="pi-glass" src="' + BASE + 'g2_frame.png" alt="">' +
    "</div>";

  // 台本の位置が届かないとき（スライドだけを開いたとき）にレンズへ出す文
  var DEMO = { part: 0, said: 0,
    text: "今私のこのスマートグラスの方に台本が表示されていまして、私はこの台本をしゃべるだけで、音声認識して自動でスライドを送ってくれるものになっています。",
    next: "ただ、使うのが今回初めてなので、なんかつまづくところなどあったらすみません。" };
  var tour = 0;
  function esc(s) { return s.replace(/[&<>]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]; }); }
  function reset(root, animate) {
    root.classList.toggle("still", !animate);
    root.classList.remove("on", "out", "ahead");
    void root.offsetWidth;
    root.classList.add("on");
  }
  function leave(page, tools, ahead) {
    var root = page.querySelector(".pi");
    root.classList.remove("still");
    root.classList.toggle("ahead", !!ahead);
    root.classList.add("out");
  }

  PAGES.push({
    chapter: 0, live: true, whole: true, html: title,
    // 左の半分に文字を出すので、キャンバス全体を右の半分に収める
    cam: function (tools) {
      var b = tools.whole(), k = b.k * 0.5;
      return { x: b.x - 360 / k, y: b.y, a: 0, k: k };
    },
    enter: function (page, animate, tools) {
      var root = page.querySelector(".pi"), box = root.querySelector(".pi-cam"), cam = this.cam(tools), n = 0;
      var list = tools.frames().filter(function (f) { return f.s >= 0.5; });
      reset(root, animate);
      clearInterval(tour);
      function place() {
        var f = list[n++ % list.length], w = 1440 * f.s * cam.k, h = 810 * f.s * cam.k;
        box.style.width = w + "px"; box.style.height = h + "px";
        box.style.transform = "translate(" + (720 + (f.x - cam.x) * cam.k - w / 2) + "px," + (405 + (f.y - cam.y) * cam.k - h / 2) + "px) rotate(" + f.a + "deg)";
      }
      box.classList.remove("move");
      place();
      void box.offsetWidth;
      box.classList.add("move");
      tour = setInterval(place, 1900);
    },
    leave: function (page, tools, ahead) { clearInterval(tour); leave(page, tools, ahead); }
  });

  // スライドをレンズの上側に収めるカメラの位置。カメラをスライドの下へずらすと、スライドは画面の上へ寄る
  function through(tools, n) {
    var f = tools.frames().filter(function (g) { return g.s >= 0.8; })[n], k = 0.42 / f.s, d = 175 / k, a = f.a * Math.PI / 180;
    return { x: f.x - Math.sin(a) * d, y: f.y + Math.cos(a) * d, a: f.a, k: k };
  }
  function hud(root, m) {
    var out = '<div>■ <span class="said">' + esc(m.text.slice(0, m.said)) + '</span><i class="pi-caret"></i><span class="rest">' + esc(m.text.slice(m.said)) + "</span></div>";
    if (m.next) out += '<div class="rest">' + esc(m.next) + "</div>";
    root.querySelector(".pi-hud").innerHTML = out;
  }
  PAGES.push({
    chapter: 0, live: true, whole: true, html: glasses,
    // レンズの奥に最初のスライドを見せる
    cam: function (tools) { return through(tools, 0); },
    enter: function (page, animate) {
      var root = page.querySelector(".pi");
      reset(root, animate);
      hud(root, DEMO);
    },
    notes: function (page, m) { hud(page.querySelector(".pi"), m); },
    leave: leave
  });
})();
