// 話した内容から台本の節を追う。試験的な機能である。
// 台本を1本の文字の列にして、聞き取った文の末尾が今の位置より先のどこに当たるかを2文字の並びの一致で探す。
(function (root) {
  var TAIL = 14;      // 照合に使う、聞き取った文の末尾の文字数
  var NEAR = 400;     // 今の位置からこの文字数までを近くとして扱う
  var ENOUGH = 0.55;  // 一致とみなす2文字の並びの割合
  var FAR_COST = 0.1; // 近くより先での一致から割合を差し引く。同じ言い回しで遠くへ飛ばないようにする
  var MAX_SKIP = 2;   // 一度に進める節の数の上限

  function normalize(text) {
    return text.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  }
  function bigrams(s) {
    var list = [];
    for (var i = 0; i < s.length - 1; i++) list.push(s.slice(i, i + 2));
    return list;
  }

  function createFollower(sections) {
    var starts = [], all = "";
    sections.forEach(function (s) { starts.push(all.length); all += normalize(s); });
    var pos = 0;
    function sectionAt(p) {
      var at = 0;
      for (var i = 0; i < starts.length; i++) if (starts[i] <= p) at = i;
      return at;
    }
    return {
      // 手で節を動かしたときに、照合の位置をその節の初めに合わせる
      seek: function (section) { pos = starts[section] || 0; },
      section: function () { return sectionAt(pos); },
      // 聞き取った文を渡す。今いる節の番号を返す
      hear: function (text) {
        var tail = normalize(text).slice(-TAIL);
        if (tail.length < 6) return sectionAt(pos);
        var want = bigrams(tail), from = sectionAt(pos);
        var limit = from + MAX_SKIP + 1 < starts.length ? starts[from + MAX_SKIP + 1] : all.length;
        // 長い節の途中を聞き逃しても次の節の初めで追いつけるように、MAX_SKIP先の節の終わりまで探す
        var best = 0, bestAt = -1;
        for (var i = Math.max(0, pos - TAIL); i + tail.length <= limit; i++) {
          var win = all.slice(i, i + tail.length + 4), hit = 0;
          for (var k = 0; k < want.length; k++) if (win.indexOf(want[k]) >= 0) hit++;
          var score = hit / want.length - (i > pos + NEAR ? FAR_COST : 0);
          if (score > best) { best = score; bestAt = i + tail.length; }
        }
        if (best >= ENOUGH && bestAt > pos) pos = bestAt;
        return sectionAt(pos);
      },
    };
  }

  root.createFollower = createFollower;
})(typeof window !== "undefined" ? window : globalThis);
