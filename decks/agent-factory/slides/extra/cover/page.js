// PDFの1ページ目の表紙を置き換える。左に題名と登壇者、右に副題の文を並べた四角い輪を出す。
// 輪は奥ほど小さく、奥の輪が一定の速さで手前へ来る。手前を過ぎた輪は薄くなって消え、一番奥から薄く出てくる。
// トンネルは上下と右の端へ向けて消し、左は題名の後ろの覆いで消す
(function () {
  var css = [
    ".cv{position:absolute;inset:0;overflow:hidden;background:var(--pd-bg,#0b0e13);color:var(--pd-text,#e5e7eb);font-family:'Hiragino Sans','Noto Sans JP',sans-serif}",
    ".cv-tunnel{position:absolute;inset:0;width:100%;height:100%;" +
      "-webkit-mask-image:linear-gradient(to bottom,transparent,#000 16%,#000 84%,transparent),linear-gradient(to left,transparent,#000 14%);-webkit-mask-composite:source-in;" +
      "mask-image:linear-gradient(to bottom,transparent,#000 16%,#000 84%,transparent),linear-gradient(to left,transparent,#000 14%);mask-composite:intersect}",
    ".cv-tunnel text{font-family:Menlo,'SF Mono',ui-monospace,monospace;font-weight:500}",
    ".cv-a{fill:var(--pd-accent,#5eead4)}",
    ".cv-b{fill:var(--pd-muted,#9aa3af);fill-opacity:.8}",
    // 中心の「...」は、奥の自己紹介へ進み始めたら消して、表紙へ戻ったら出す。奥へ進む間に自己紹介の手前で大きくならないようにする
    ".cv-dots{transition:opacity .4s ease}",
    ".frame:not(.target) .cv-dots{opacity:0}",
    ".cv-plate{position:absolute;left:0;top:0;bottom:0;width:763px;background:linear-gradient(90deg,var(--pd-bg,#0b0e13) 84%,transparent)}",
    ".cv-ttl{position:absolute;left:86px;top:222px;margin:0;font-size:42px;font-weight:700;line-height:1.32;letter-spacing:.01em}",
    ".cv-who{position:absolute;left:86px;top:521px;font:400 19px/1.6 Menlo,'SF Mono',ui-monospace,monospace;color:var(--pd-muted,#9aa3af)}",
    ".cv-who strong{color:var(--pd-text,#e5e7eb);font-weight:500}"
  ].join("");

  var html = "<style>" + css + "</style>" +
    '<div class="cv">' +
      '<svg class="cv-tunnel" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true"></svg>' +
      '<div class="cv-plate"></div>' +
      '<h1 class="cv-ttl">自己改善する<br>エージェントファクトリーを<br>Claude Agent SDK on<br>Bedrock AgentCoreで作る</h1>' +
      '<div class="cv-who"><strong>Naoki Yokomachi</strong><br>JAWS-UG AI Builders Day 2026 · 2026/12/19</div>' +
    "</div>";

  // 輪の大きさと速さ。座標はトンネルのSVGの1600×900の中で、輪は奥ほどK倍ずつ小さい。
  // SVGはページ（1440×810）に0.9倍で入るので、トンネルの中心はページの(1054.8, 405)になる。layout.jsonの自己紹介の枠をここに合わせている
  var NS = "http://www.w3.org/2000/svg";
  var CX = 1172, CY = 450, W = 412, H = 372, K = 0.8, N = 14;
  var NEAR = -2.2;   // 手前へ抜けていく輪の深さ。ここで消えて一番奥へ戻る
  var SPEED = 0.32;  // 1秒に進む輪の数
  var FONT = 30, PHRASE = "agents inside a factory of";

  // 輪は4つの辺に分けて、辺ごとに単語の切れ目で文を区切る。文字は辺の外側に立つので角で文字がぶつからない
  function build(svg) {
    var x0 = CX - W, y0 = CY - H, x1 = CX + W, y1 = CY + H;
    var sides = [[x0, y0, x1, y0], [x1, y0, x1, y1], [x1, y1, x0, y1], [x0, y1, x0, y0]];
    var defs = document.createElementNS(NS, "defs");
    sides.forEach(function (e, n) {
      var p = document.createElementNS(NS, "path");
      p.setAttribute("id", "cv-side" + n);
      p.setAttribute("d", "M" + e[0] + "," + e[1] + " L" + e[2] + "," + e[3]);
      defs.appendChild(p);
    });
    svg.appendChild(defs);
    // 辺の長さに収まるだけ単語を並べる。等幅の書体なので1文字の幅は0.6文字分の高さである
    var words = PHRASE.split(" "), next = 0, chunks = sides.map(function (e) {
      var room = Math.floor(Math.hypot(e[2] - e[0], e[3] - e[1]) / (FONT * 0.6)), line = "";
      while ((line ? line.length + 1 : 0) + words[next % words.length].length <= room) {
        line += (line ? " " : "") + words[next % words.length]; next++;
      }
      return line;
    });
    var rings = [];
    for (var i = 0; i < N; i++) {
      var g = document.createElementNS(NS, "g");
      g.setAttribute("class", i % 2 ? "cv-b" : "cv-a");
      sides.forEach(function (e, n) {
        var t = document.createElementNS(NS, "text"), tp = document.createElementNS(NS, "textPath");
        t.setAttribute("font-size", FONT);
        // 字間を広げて辺の端から端までそろえる
        t.setAttribute("textLength", Math.hypot(e[2] - e[0], e[3] - e[1]).toFixed(1));
        t.setAttribute("lengthAdjust", "spacing");
        tp.setAttribute("href", "#cv-side" + n);
        tp.textContent = chunks[n];
        t.appendChild(tp); g.appendChild(t);
      });
      svg.appendChild(g);
      rings.push(g);
    }
    var dots = document.createElementNS(NS, "text");
    dots.setAttribute("x", CX); dots.setAttribute("y", CY + 6); dots.setAttribute("text-anchor", "middle");
    dots.setAttribute("font-size", "22"); dots.setAttribute("class", "cv-a cv-dots"); dots.textContent = "...";
    svg.appendChild(dots);
    return rings;
  }

  function clamp(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  // pは進んだ輪の数。深さは0が基準の大きさ、負は手前、正は奥
  function draw(rings, p) {
    var far = N + NEAR;
    rings.forEach(function (g, i) {
      var depth = ((i - p) % N + N) % N + NEAR, s = Math.pow(K, depth);
      // 奥で生まれるときと手前で抜けるときに薄くする。奥の輪は細かい文字がつぶれないように少し暗くする
      var alpha = clamp((far - depth) / 1.5) * clamp((depth - NEAR) / 1.2) * (depth > 6 ? Math.max(0.35, 1 - (depth - 6) * 0.12) : 1);
      g.setAttribute("transform", "translate(" + CX + " " + CY + ") scale(" + s.toFixed(5) + ") translate(" + (-CX) + " " + (-CY) + ")");
      g.setAttribute("opacity", alpha.toFixed(3));
    });
  }

  // ページはエンジンが後から作るので、見つかるまで待ってから輪を作る。
  // 自己紹介の枠はトンネルの奥にあり、カメラが奥へ進む間も輪を手前へ迫らせる。
  // そのため表紙が今のページかどうかではなく、画面に映っているかどうかで動かす
  var still = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var svg = null, rings = null, p = 0, last = null;
  function shown() {
    var r = svg.getBoundingClientRect();
    return r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight;
  }
  function tick(now) {
    if (!rings) {
      svg = document.querySelector(".cv-tunnel");
      if (svg) { rings = build(svg); draw(rings, 0); }
    } else if (!still && shown()) {
      if (last !== null) p += Math.min(0.05, (now - last) / 1000) * SPEED;
      draw(rings, p);
      last = now;
    } else last = null;
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);

  PAGES.push({ pdf: 1, chapter: 0, live: true, html: html });
})();
