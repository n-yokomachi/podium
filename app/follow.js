// 話した内容から台本のブロックを追う。試験的な機能である。
// 台本を1本の文字の列にして、聞き取った文の末尾が今の位置より先のどこに当たるかを2文字の並びの一致で探す。
// 今のブロックと次のブロックの中は短い末尾で進め、それより先へは長い末尾が2回続けて同じ所に当たったときだけ進める。
// 今のブロックを言い終わりそうになった時点で、次のブロックを返す。
(function (root) {
  var TAIL = 14;      // 照合に使う、聞き取った文の末尾の文字数
  var ENOUGH = 0.55;  // 一致とみなす2文字の並びの割合
  // 次のブロックより先へ進むときの条件。台本に何度も出る言い回しを1つ言っただけでは進まないように、
  // 長い末尾で高い割合の一致を求め、続けて届いた2回の結果が同じ所を指したときだけ進む
  var FAR_TAIL = 24;
  var FAR_ENOUGH = 0.7;
  var FAR_AGREE = 40; // 2回の結果が同じ所とみなす文字数。途中の結果は話した分だけ伸びる
  var SLACK = 2;      // 聞き取りの抜けを許すために、照合の窓を末尾の文字数より広げる文字数
  var MAX_SKIP = 4;   // 一度に進めるブロックの数の上限
  // ブロックの残りがこの文字数になったら、言い終わりそうとみなす。ブロックの長さの25%を5〜12文字の範囲に収める
  function leadOf(len) { return Math.max(0, Math.min(len - 1, Math.max(5, Math.min(12, Math.round(len * 0.25))))); }

  function normalize(text) {
    return text.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  }
  function bigrams(s) {
    var list = [];
    for (var i = 0; i < s.length - 1; i++) list.push(s.slice(i, i + 2));
    return list;
  }

  var DONE = 2;       // 言い終わった後に進む設定で、ブロックの残りがこの文字数になったら言い終わったとみなす

  // earlyがtrueなら言い終わりそうになった時点で、falseなら言い終わった時点で次のブロックを返す
  function createFollower(blocks, early) {
    var starts = [], ends = [], leads = [], all = "";
    blocks.forEach(function (s) {
      var t = normalize(s);
      starts.push(all.length);
      all += t;
      ends.push(all.length);
      leads.push(early ? leadOf(t.length) : Math.max(0, Math.min(t.length - 1, DONE)));
    });
    // pendingは次のブロックより先で一致した位置。次の結果も同じ所を指すまで進めない
    var pos = 0, pending = -1;
    // 文の末尾tailが、台本のlo文字目からhi文字目までのどこに当たるかを探す。一致の割合と、当たった所の終わりの位置を返す
    function search(tail, lo, hi) {
      var want = bigrams(tail), best = 0, bestAt = -1;
      for (var i = lo; i + tail.length <= hi; i++) {
        var win = all.slice(i, i + tail.length + SLACK), hit = 0;
        for (var k = 0; k < want.length; k++) if (win.indexOf(want[k]) >= 0) hit++;
        // 一致する窓のうち最も手前のものが選ばれるので、余裕の分を進めた所が話し終えた位置になる
        if (hit / want.length > best) { best = hit / want.length; bestAt = Math.min(hi, i + tail.length + SLACK); }
      }
      return { score: best, at: bestAt };
    }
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
    // ブロックの元の文で、照合用の文字でn文字目までに当たる長さを返す。記号と空白は照合用の文字に数えない
    function rawLength(text, n) {
      var count = 0, at = 0;
      for (var ch of text) {
        if (count >= n) break;
        count += normalize(ch).length;
        at += ch.length;
      }
      return at;
    }
    return {
      // 話し終えた位置。読んでいるブロックの番号と、そのブロックの元の文での文字数を返す
      progress: function () {
        var b = reading(pos);
        return { block: b, chars: rawLength(blocks[b], pos - starts[b]) };
      },
      // 手でブロックを動かしたときに、照合の位置をそのブロックの初めに合わせる
      seek: function (block) { pos = starts[block] || 0; pending = -1; },
      block: shown,
      // 聞き取った文を渡す。今のブロックとして見せるブロックの番号を返す
      hear: function (text) {
        var heard = normalize(text), tail = heard.slice(-TAIL);
        if (tail.length < 6) return shown();
        var from = reading(pos);
        // 今のブロックと次のブロックの中を先に探す
        var next = from + 2 < starts.length ? starts[from + 2] : all.length;
        // 探し始める所は、すでに話し終えた所に当たっても位置が進まない所にする
        var near = search(tail, Math.max(0, pos - TAIL - SLACK), next);
        // 近くに当たる所があれば、位置が進まなくても先は探さない。話しているのは近くである
        if (near.score >= ENOUGH) {
          // 次のブロックの終わりに当たっても、その次のブロックまでは進めない
          var cap = from + 1 < ends.length ? ends[from + 1] - leads[from + 1] - 1 : all.length;
          if (Math.min(near.at, cap) > pos) pos = Math.min(near.at, cap);
          pending = -1;
          return shown();
        }
        // 途中を聞き逃しても追いつけるように、MAX_SKIP先のブロックの終わりまで探す
        var limit = from + MAX_SKIP + 1 < starts.length ? starts[from + MAX_SKIP + 1] : all.length;
        var far = heard.length >= FAR_TAIL && next < limit ? search(heard.slice(-FAR_TAIL), next, limit) : { score: 0, at: -1 };
        if (far.score < FAR_ENOUGH) { pending = -1; return shown(); }
        if (pending >= 0 && far.at >= pending && far.at - pending <= FAR_AGREE) { pos = far.at; pending = -1; }
        else pending = far.at;
        return shown();
      },
    };
  }

  root.createFollower = createFollower;
})(typeof window !== "undefined" ? window : globalThis);
