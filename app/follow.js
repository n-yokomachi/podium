// 話した内容から台本のブロックを追う。試験的な機能である。
// 台本を1本の文字の列にして、聞き取った文の末尾が今の位置より先のどこに当たるかを2文字の並びの一致で探す。
// 今のブロックを言い終わりそうになった時点で、次のブロックを返す。
(function (root) {
  var TAIL = 14;      // 照合に使う、聞き取った文の末尾の文字数
  var NEAR = 400;     // 今の位置からこの文字数までを近くとして扱う
  var ENOUGH = 0.55;  // 一致とみなす2文字の並びの割合
  var FAR_COST = 0.1; // 近くより先での一致から割合を差し引く。同じ言い回しで遠くへ飛ばないようにする
  var MAX_SKIP = 4;   // 一度に進めるブロックの数の上限
  // ブロックの残りがこの文字数になったら、言い終わりそうとみなす。ブロックの長さの35%を6〜16文字の範囲に収める
  function leadOf(len) { return Math.max(0, Math.min(len - 1, Math.max(6, Math.min(16, Math.round(len * 0.35))))); }

  function normalize(text) {
    return text.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  }
  function bigrams(s) {
    var list = [];
    for (var i = 0; i < s.length - 1; i++) list.push(s.slice(i, i + 2));
    return list;
  }

  function createFollower(blocks) {
    var starts = [], ends = [], leads = [], all = "";
    blocks.forEach(function (s) {
      var t = normalize(s);
      starts.push(all.length);
      all += t;
      ends.push(all.length);
      leads.push(leadOf(t.length));
    });
    var pos = 0;
    // 位置pを含むブロック
    function reading(p) {
      var at = 0;
      for (var i = 0; i < starts.length; i++) if (starts[i] <= p) at = i;
      return at;
    }
    // 画面で今のブロックとして見せるブロック。読んでいるブロックを言い終わりそうなら次を返す
    function shown() {
      var b = reading(pos);
      while (b < blocks.length - 1 && pos >= ends[b] - leads[b]) b++;
      return b;
    }
    return {
      // 手でブロックを動かしたときに、照合の位置をそのブロックの初めに合わせる
      seek: function (block) { pos = starts[block] || 0; },
      block: shown,
      // 聞き取った文を渡す。今のブロックとして見せるブロックの番号を返す
      hear: function (text) {
        var tail = normalize(text).slice(-TAIL);
        if (tail.length < 6) return shown();
        var want = bigrams(tail), from = reading(pos);
        // 途中を聞き逃しても追いつけるように、MAX_SKIP先のブロックの終わりまで探す
        var limit = from + MAX_SKIP + 1 < starts.length ? starts[from + MAX_SKIP + 1] : all.length;
        var best = 0, bestAt = -1;
        for (var i = Math.max(0, pos - TAIL); i + tail.length <= limit; i++) {
          var win = all.slice(i, i + tail.length + 4), hit = 0;
          for (var k = 0; k < want.length; k++) if (win.indexOf(want[k]) >= 0) hit++;
          var score = hit / want.length - (i > pos + NEAR ? FAR_COST : 0);
          if (score > best) { best = score; bestAt = i + tail.length; }
        }
        if (best >= ENOUGH && bestAt > pos) pos = bestAt;
        return shown();
      },
    };
  }

  root.createFollower = createFollower;
})(typeof window !== "undefined" ? window : globalThis);
