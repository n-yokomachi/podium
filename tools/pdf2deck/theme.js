// スライドの配色をダークとライトで切り替える。ダークは元のPDFの色のままにする。ライトはCSSで色を上書きする。
// PDFの色はpdftocairoが書いたSVGの属性（fill、stroke、stop-color）に入っているので属性セレクターで役割ごとに色を変える。
// 写真やイラストなどの画像はSVGの中の画像なので変わらない。
// 選んだ配色はlocalStorageに保存する。<html>にdata-themeを付けて差し込んだページが使えるCSS変数（--pd-*）を定義する。
(function () {
  var KEY = 'pdf2deck.theme', THEMES = ['dark', 'light'];
  var root = document.documentElement;

  // pdftocairoが書く色の値とライトのときの色の表。値はPDFのデザインの色を百分率で書いたものである。
  // textは文字（グリフを並べたg）、shapeは図形（pathとrect）、boxはuseで描く図形（吹き出しなどの塗り）、lineは線である。
  // 書いていない種類は元の色のままにする。吹き出しの中の黒い文字のようにライトでも読める組み合わせは変えない
  var COLORS = [
    // 背景
    ['rgb(4.309082%, 5.488586%, 7.449341%)', { shape: '#dfe7e4', box: '#dfe7e4' }],
    // パネル
    ['rgb(8.628845%, 10.5896%, 14.118958%)', { box: '#eef3f1' }],
    ['rgb(9.01947%, 10.978699%, 14.509583%)', { box: '#eef3f1' }],
    // パネル2
    ['rgb(10.198975%, 12.159729%, 16.468811%)', { box: '#f7faf9' }],
    ['rgb(10.198975%, 11.759949%, 16.468811%)', { box: '#f7faf9' }],
    // 水色を薄く混ぜたパネル
    ['rgb(7.058716%, 14.118958%, 12.159729%)', { box: '#d3e9e4' }],
    // 線
    ['rgb(16.468811%, 19.219971%, 25.099182%)', { shape: '#c1ccc9', box: '#c1ccc9', line: '#b5c2be' }],
    ['rgb(16.468811%, 19.60907%, 25.878906%)', { box: '#c9d3d0', line: '#b5c2be' }],
    ['rgb(22.349548%, 26.269531%, 35.289001%)', { line: '#a3b0ac' }],
    // 文字
    ['rgb(89.7995%, 90.589905%, 92.158508%)', { text: '#12201d', line: '#52635f' }],
    ['rgb(100%, 100%, 100%)', { text: '#12201d' }],
    // 弱い文字
    ['rgb(60.389709%, 63.919067%, 68.629456%)', { text: '#52635f' }],
    ['rgb(54.508972%, 58.428955%, 65.489197%)', { text: '#52635f' }],
    // さらに弱い文字
    ['rgb(41.958618%, 44.709778%, 50.19989%)', { text: '#64746f', shape: '#8d9a96', box: '#8d9a96', line: '#8d9a96' }],
    // アクセント（水色）。文字と線は濃くする。吹き出しなどの塗りは黒い文字が読める明るさにする
    ['rgb(36.859131%, 91.758728%, 83.139038%)', { text: '#0f766e', shape: '#0d9488', box: '#2dd4bf', line: '#0d9488' }],
    ['rgb(22.349548%, 87.449646%, 71.369934%)', { text: '#047857', line: '#059669' }],
    ['rgb(22.749329%, 74.899292%, 71.369934%)', { line: '#0d9488' }],
    ['rgb(36.079407%, 88.238525%, 90.19928%)', { text: '#0e7490', line: '#0891b2' }],
    // 黄、橙、紫、桃、赤
    ['rgb(98.429871%, 74.899292%, 14.118958%)', { text: '#a16207', line: '#d97706' }],
    ['rgb(98.429871%, 57.249451%, 23.529053%)', { text: '#c2410c', line: '#ea580c' }],
    ['rgb(65.489197%, 54.508972%, 98.039246%)', { text: '#6d28d9', shape: '#7c3aed', line: '#7c3aed' }],
    ['rgb(88.62915%, 66.268921%, 94.509888%)', { text: '#a21caf', shape: '#c026d3', line: '#c026d3' }],
    ['rgb(100%, 34.118652%, 34.118652%)', { shape: '#e5484d', box: '#e5484d', line: '#e5484d' }]
  ];
  // 種類ごとのセレクターと上書きする属性。useで描く図形はpdftocairoがidに「source」を含む要素の中に書く。
  // boxの規則はshapeより詳細度が高いのでuseで描く図形にはboxの色が付く
  var KINDS = [
    ['text', ['g[fill="@"]'], 'fill'],
    ['shape', ['path[fill="@"]', 'rect[fill="@"]'], 'fill'],
    ['shape', ['[stop-color="@"]'], 'stop-color'],
    ['box', ['[id*="source"] path[fill="@"]', '[id*="source"] rect[fill="@"]'], 'fill'],
    ['line', ['[stroke="@"]'], 'stroke']
  ];
  // useの中の図形には<html>の属性を条件にしたセレクターが当たらない。そのため規則は配色によらず書いて
  // 色はCSS変数で渡す。変数はuseの中にも継承される。変数が無いダークのときは元の色になる
  function svgRules() {
    var out = '';
    KINDS.forEach(function (k) {
      COLORS.forEach(function (c, i) {
        if (c[1][k[0]]) out += k[1].map(function (s) { return s.replace('@', c[0]); }).join(', ') + ' { ' + k[2] + ': var(--pd-' + k[0] + i + ', ' + c[0] + '); }\n';
      });
    });
    return out;
  }
  // ライトの色の変数をselectorの要素に定義する規則
  function lightVars(selector) {
    var out = '';
    COLORS.forEach(function (c, i) {
      Object.keys(c[1]).forEach(function (kind) { out += '--pd-' + kind + i + ': ' + c[1][kind] + '; '; });
    });
    return selector + ' { ' + out + '}\n';
  }

  var L = 'html[data-theme="light"] ';
  var css =
    // 差し込んだページが使う色
    ':root { --pd-bg: #0b0e13; --pd-panel: #161b24; --pd-line: #2a3140; --pd-text: #e5e7eb; --pd-muted: #9aa3af; --pd-accent: #5eead4; }\n' +
    ':root[data-theme="light"] { --pd-bg: #dfe7e4; --pd-panel: #eef3f1; --pd-line: #c1ccc9; --pd-text: #12201d; --pd-muted: #52635f; --pd-accent: #0f766e; }\n' +
    // エンジン自身の色（index.htmlのCSS）
    L + ', ' + L + 'body { background: var(--pd-bg); }\n' +
    L + '.route { stroke: #a3b0ac; }\n' +
    L + '.prog-line { stroke: #0d9488; filter: none; }\n' +
    L + '.prog-dot { fill: #5fb3a7; }\n' +
    L + '.cursor { fill: #0d9488; }\n' +
    L + '.ripple, ' + L + '.tl-ring { stroke: #0d9488; }\n' +
    L + '.tl-prog { filter: none; }\n' +
    // 登壇の履歴（timeline.js）
    L + '.tl-base { fill: #c1ccc9; }\n' +
    L + '.tl-prog { fill: #0d9488; filter: none; }\n' +
    L + '.tl-stem { stroke: #a3b0ac; }\n' +
    L + '.tl-up { stroke: #0d9488; }\n' +
    L + '.tl-dot { fill: #a3b0ac; }\n' +
    L + '.tl-dot[data-s="past"] { fill: #5fb3a7; }\n' +
    L + '.tl-dot[data-s="active"] { fill: #0d9488; }\n' +
    L + '.tl-label { --tl-gray: #52635f; }\n' +
    L + '.tl-label[data-s="active"] g[fill] { fill: #0f766e; }\n' +
    L + '.tl-date[data-s="active"] { filter: none; }\n' +
    // 移動中の画像をライトで描き直す前の枠は画像を隠してページをそのまま見せる
    L + '.frame.pd-wait .thumb { visibility: hidden; }\n' +
    L + '#viewport.flying .frame.pd-wait:not(.live) .page.on { visibility: visible; }\n' +
    lightVars(':root[data-theme="light"]') + svgRules();
  var style = document.createElement('style');
  style.textContent = css;
  document.head.appendChild(style);

  // ---- 移動中の画像 ----
  // カメラが移動している間は軽いthumbs/pNN.jpgを出す。この画像はPDFから作ったダークの配色なので
  // ライトのときはページのSVGにライトの規則を入れて画像にして同じ大きさのJPEGに置き換える。作るのはライトにしたときに1回だけである
  var light = {}, queued = false, TW = 1280, TH = 720;
  var IMG = /thumbs\/p(\d+)\.jpg$/;
  function pageOf(pdf) {
    return PAGES.filter(function (p) { return p.pdf === pdf && p.svg && !p.timeline && !p.html; })[0];
  }
  function render(pdf, done) {
    var page = pageOf(pdf);
    if (!page) return done(null);
    var svg = page.svg.replace(/<svg\b[^>]*>/, function (tag) {
      return tag.replace(/ width="[^"]*"/, ' width="' + TW + '"').replace(/ height="[^"]*"/, ' height="' + TH + '"') +
        '<style>' + lightVars('svg') + svgRules() + invertRules('', inverted[pdf] || []) + '</style>';
    });
    var url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })), img = new Image();
    img.onload = function () {
      var c = document.createElement('canvas');
      c.width = TW; c.height = TH;
      c.getContext('2d').drawImage(img, 0, 0, TW, TH);
      URL.revokeObjectURL(url);
      c.toBlob(function (b) { done(b && URL.createObjectURL(b)); }, 'image/jpeg', 0.88);
    };
    img.onerror = function () { URL.revokeObjectURL(url); done(null); };
    img.src = url;
  }
  // 透明な背景に明るい線と文字で描いた図の画像（構成図など）はライトの背景では見えなくなる。
  // スライドの4割以上の大きさで不透明な部分が3割に満たないマスクつきの画像をこの図とみなす。ライトのときはこの図の明るさを反転する。
  // 人物のイラストのように不透明な部分が多い画像は変えない
  var inverted = {}, invertStyle = document.createElement('style');
  document.head.appendChild(invertStyle);
  function invertRules(scope, ids) {
    return ids.map(function (id) { return scope + '[mask="url(#' + id + ')"] { filter: invert(1) hue-rotate(180deg); }\n'; }).join('');
  }
  function imageOf(svg, id) {
    var m = new RegExp('<image id="' + id + '"[^>]* width="([\\d.]+)" height="([\\d.]+)"[^>]*href="(data:[^"]*)"').exec(svg);
    return m && { w: +m[1], h: +m[2], src: m[3] };
  }
  function findDiagrams(svg, done) {
    var re = /<g mask="url\(#([^)]*)\)">\s*<use xlink:href="#([^"]*)" transform="matrix\(([^)]*)\)"/g, m, todo = [], found = [];
    while ((m = re.exec(svg))) {
      var mask = new RegExp('<mask id="' + m[1] + '">[\\s\\S]*?<use xlink:href="#([^"]*)"').exec(svg);
      var color = imageOf(svg, m[2]), alpha = mask && imageOf(svg, mask[1]), t = m[3].split(',').map(Number);
      if (color && alpha && color.w * t[0] * color.h * t[3] >= 0.4 * 1440 * 810) todo.push({ id: m[1], src: alpha.src });
    }
    (function next() {
      if (!todo.length) return done(found);
      var it = todo.shift(), img = new Image();
      img.onload = function () {
        var c = document.createElement('canvas'), g = c.getContext('2d'), sum = 0;
        c.width = 64; c.height = 36;
        g.drawImage(img, 0, 0, 64, 36);
        var px = g.getImageData(0, 0, 64, 36).data;
        for (var i = 0; i < px.length; i += 4) sum += px[i];
        if (sum / (px.length / 4) / 255 < 0.3) found.push(it.id);
        next();
      };
      img.onerror = next;
      img.src = it.src;
    })();
  }
  // 反転する図を先にすべてのページで探す。次に今の画像から順に移動中の画像を作る。1枚ずつ間を空けてカメラの移動を止めないようにする
  function prepare() {
    if (queued) return;
    queued = true;
    var todo = [], pages = PAGES.filter(function (p) { return p.svg; }), left = pages.length;
    function want(pdf) { if (todo.indexOf(pdf) < 0 && !(pdf in light)) todo.push(pdf); }
    thumbs().forEach(function (img) { want(+IMG.exec(img.dataset.dark || img.getAttribute('src'))[1]); });
    PAGES.forEach(function (p) { if (p.svg && !p.timeline && !p.html && !p.whole) want(p.pdf); });
    pages.forEach(function (p) {
      findDiagrams(p.svg, function (ids) {
        inverted[p.pdf] = (inverted[p.pdf] || []).concat(ids);
        invertStyle.textContent += invertRules('html[data-theme="light"] ', ids);
        if (!--left) next();
      });
    });
    if (!pages.length) next();
    function next() {
      if (!todo.length) return;
      var pdf = todo.shift();
      render(pdf, function (url) {
        light[pdf] = url;
        thumbs().forEach(swap);
        setTimeout(next, 30);
      });
    }
  }
  function thumbs() {
    return Array.prototype.filter.call(document.querySelectorAll('img.thumb'), function (img) {
      return IMG.test(img.dataset.dark || img.getAttribute('src'));
    });
  }
  // 画像の参照を今の配色に合わせる。index.htmlがダークの画像を入れ直したときも呼ばれる
  function swap(img) {
    var src = img.getAttribute('src'), m = IMG.exec(src);
    if (m) img.dataset.dark = src;
    var dark = img.dataset.dark, pdf = +IMG.exec(dark)[1], url = light[pdf];
    var isLight = theme() === 'light';
    img.parentNode.classList.toggle('pd-wait', isLight && !url);
    var want = isLight && url ? url : dark;
    if (src !== want) img.setAttribute('src', want);
  }
  new MutationObserver(function (list) {
    list.forEach(function (r) { if (r.target.classList.contains('thumb') && IMG.test(r.target.getAttribute('src'))) swap(r.target); });
  }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['src'] });

  // ---- 切り替え ----
  function theme(name) {
    if (!arguments.length) return root.dataset.theme;
    if (THEMES.indexOf(name) < 0) return root.dataset.theme;
    root.dataset.theme = name;
    try { localStorage.setItem(KEY, name); } catch (e) { /* 保存なしで続ける */ }
    if (name === 'light') prepare();
    thumbs().forEach(swap);
    return name;
  }
  var saved = null;
  try { saved = localStorage.getItem(KEY); } catch (e) { /* 読めないときは既定のダークにする */ }
  root.dataset.theme = THEMES.indexOf(saved) >= 0 ? saved : 'dark';
  if (root.dataset.theme === 'light') prepare();
  thumbs().forEach(swap);

  if (window.podiumDeck) {
    window.podiumDeck.themes = THEMES.slice();
    window.podiumDeck.theme = theme;
  }
})();
