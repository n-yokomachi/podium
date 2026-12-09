// 登壇の履歴のページ。横幅いっぱいの時間軸を等間隔の点で描き、進むたびに線を伸ばして項目を出す。
// 今いる項目の画像は点の真上に出す。文字と画像はPDFの要素で、build.pyがpages/に書き出したものを使う。
var TIMELINE = (function () {
  var NS = 'http://www.w3.org/2000/svg';
  var XA = 170, XB = 1270, AY = 520;   // 時間軸の左端・右端・高さ
  var CARD_Y = 86, CARD_H = 292;       // 画像の上端と高さ
  var SEG = 0.42;                       // 項目1つ分を進む秒数

  function make(tag, attrs, parent) {
    var e = document.createElementNS(NS, tag);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    parent.appendChild(e);
    return e;
  }
  function list(root, sel) { return Array.prototype.slice.call(root.querySelectorAll(sel)); }
  function place(x, y, k) { return 'translate(' + x + 'px,' + y + 'px) scale(' + k + ')'; }

  // 画像を横に並べ、点の真上を中心にして画面の中に収める
  function layoutCards(g, x) {
    var cards = list(g, '.tl-card').map(function (c, n) {
      var pos = make('g', {}, g);
      g.insertBefore(pos, c);
      pos.appendChild(c);
      c.style.setProperty('--n', n);
      var b = c.getBBox();
      return { pos: pos, b: b, s: CARD_H / b.height, w: b.width * CARD_H / b.height };
    });
    var order = cards.slice().sort(function (p, q) { return p.b.y - q.b.y; });
    var gap = 24, total = order.reduce(function (t, c) { return t + c.w; }, 0) + gap * (order.length - 1);
    var left = Math.max(60, Math.min(1380 - total, x - total / 2));
    order.forEach(function (c) {
      c.pos.setAttribute('transform', 'translate(' + (left - c.b.x * c.s) + ',' + (CARD_Y - c.b.y * c.s) + ') scale(' + c.s + ')');
      left += c.w + gap;
    });
  }

  function init(page, cfg) {
    var tl = page.querySelector('.tl');
    var n = cfg.count;
    var xs = [];
    for (var i = 0; i < n; i++) xs.push(XA + (XB - XA) * i / (n - 1));
    tl.style.setProperty('--tl-gray', tl.querySelector('.tl-label g[fill]').getAttribute('fill'));

    var axis = make('g', { class: 'tl-axis' }, tl);
    tl.insertBefore(axis, tl.firstChild);
    var base = make('rect', { class: 'tl-base', x: XA, y: AY - 2, width: XB - XA, height: 4, rx: 2 }, axis);
    var prog = make('rect', { class: 'tl-prog', x: XA, y: AY - 2, width: XB - XA, height: 4, rx: 2 }, axis);
    base.style.transformOrigin = prog.style.transformOrigin = XA + 'px ' + AY + 'px';
    var ring = make('circle', { class: 'tl-ring', cy: AY, r: 12 }, axis);
    var stems = [], dots = [];
    // 文字は軸の下に2段で入れる。奇数番目を下の段にして隣と重ならないようにする
    xs.forEach(function (x, i) {
      stems.push(make('line', { class: 'tl-stem', x1: x, x2: x, y1: AY + 18, y2: AY + (i % 2 ? 122 : 36) }, axis));
      var d = make('circle', { class: 'tl-dot', cx: x, cy: AY, r: 11 }, axis);
      d.style.transformOrigin = x + 'px ' + AY + 'px';
      d.style.setProperty('--i', i);
      dots.push(d);
    });

    var labels = list(tl, '.tl-label').map(function (el) {
      var i = +el.getAttribute('data-i'), isDate = el.classList.contains('tl-date');
      var b = el.getBBox(), y0 = +el.getAttribute('data-base');
      var by = AY + (i % 2 ? 86 : 0) + (isDate ? 66 : 96);
      function at(k) { return place(xs[i] - k * (b.x + b.width / 2), by - k * y0, k); }
      return { el: el, i: i, rest: at(isDate ? 1.35 : 1), active: at(isDate ? 1.9 : 1.12) };
    });

    var imgs = list(tl, '.tl-img').map(function (g) {
      var i = +g.getAttribute('data-i');
      layoutCards(g, xs[i]);
      // 点から画像へ伸びる線
      var up = make('line', { class: 'tl-up', x1: xs[i], x2: xs[i], y1: AY - 20, y2: CARD_Y + CARD_H + 14 }, g);
      up.style.transformOrigin = xs[i] + 'px ' + (AY - 20) + 'px';
      return { el: g, i: i };
    });

    page._tl = { tl: tl, xs: xs, prog: prog, ring: ring, dots: dots, stems: stems, labels: labels, imgs: imgs, stops: cfg.stops, step: -1 };
    apply(page, -1, false);
  }

  function setState(el, name, delay) {
    el.style.setProperty('--d', delay.toFixed(3) + 's');
    el.setAttribute('data-s', name);
  }

  // step番目の状態にする。-1は何も出ていない状態である。animateがtrueで先へ進むときは
  // 線を伸ばし、通った項目を順に出す。着いた項目を強調する時刻（秒）を返す
  function apply(page, step, animate) {
    var s = page._tl, a = step < 0 ? -1 : s.stops[step];
    var forward = animate && step > s.step;
    var opening = forward && s.step < 0;            // 軸を引く所から始める
    var from = s.step >= 0 ? s.stops[s.step] : 0;
    var base = opening ? 1.0 : 0;
    var travel = forward ? SEG * (a - from) : 0;
    function at(i) {
      if (!forward || (i <= from && !opening)) return 0;
      if (i >= a) return base + travel;
      return base + travel * (s.xs[i] - s.xs[from]) / (s.xs[a] - s.xs[from]);
    }

    s.tl.classList.toggle('tl-still', !forward);
    s.tl.classList.remove('tl-opening');
    void s.tl.getBoundingClientRect();
    if (opening) s.tl.classList.add('tl-opening');
    s.tl.classList.toggle('tl-blank', a < 0);

    s.prog.style.transition = forward ? 'transform ' + travel + 's linear ' + base + 's' : 'none';
    s.prog.style.transform = 'scaleX(' + (a < 0 ? 0 : (s.xs[a] - XA) / (XB - XA)) + ')';
    function stateOf(i) { return i < a ? 'past' : i === a ? 'active' : 'future'; }
    s.dots.forEach(function (d, i) { setState(d, stateOf(i), at(i)); });
    s.stems.forEach(function (d, i) { setState(d, i <= a ? 'on' : 'off', at(i)); });
    s.labels.forEach(function (l) {
      setState(l.el, stateOf(l.i), at(l.i));
      l.el.style.transform = l.i === a ? l.active : l.rest;
    });
    s.imgs.forEach(function (g) { setState(g.el, stateOf(g.i), g.i === a ? at(a) + 0.15 : 0); });
    s.ring.classList.remove('go');
    if (a >= 0) {
      s.ring.setAttribute('cx', s.xs[a]);
      s.ring.style.transformOrigin = s.xs[a] + 'px ' + AY + 'px';
      void s.ring.getBoundingClientRect();
      s.ring.style.animationDelay = at(a) + 's';
      s.ring.classList.add('go');
    }
    s.step = step;
    if (!forward) { void s.tl.getBoundingClientRect(); s.tl.classList.remove('tl-still'); }
    return forward ? base + travel : -1;
  }

  return { init: init, apply: apply };
})();
