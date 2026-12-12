// スライドのHTMLに差し込むスクリプト。発表者の画面の指示でスライドを動かし、今の位置を知らせる。
// スライドがwindow.podiumDeck（count、index()、go(n, animate)、onchange、onnotes、themes、theme(name)）を用意していればそれを使う。
// 無ければ「#番号」のハッシュで動かす。
(function () {
  if (!("BroadcastChannel" in window)) return;
  // audience: 閲覧者の画面。preview: 発表者の画面の中の今のスライド。next: 次のスライド
  var role = new URLSearchParams(location.search).get("podium") || "audience";
  var channel = new BroadcastChannel("podium");
  var deck = window.podiumDeck;

  function index() {
    if (deck) return deck.index();
    var m = location.hash.match(/\d+/);
    return m ? Number(m[0]) - 1 : 0;
  }
  // 発表者の画面の指示で動いた位置。その移動は知らせ返さない
  var commanded = -1;
  function go(n, animate) {
    commanded = n;
    if (deck) {
      if (deck.index() !== n) deck.go(n, animate);
    } else if (index() !== n) location.hash = "#" + (n + 1);
  }
  // themesは配色の切り替えに対応しているスライドだけが持つ。発表者の画面は設定の表示に使う
  function tell(type) {
    var themed = !!(deck && deck.themes);
    channel.postMessage({ type: type, role: role, n: index(), count: deck ? deck.count : null,
      themes: themed ? deck.themes : null, theme: themed ? deck.theme() : null });
  }

  channel.onmessage = function (e) {
    var m = e.data;
    if (m.type === "go") {
      if (role !== "next") go(m.n, m.animate);
      else go(m.count ? Math.min(m.n + 1, m.count - 1) : m.n + 1, false);
    } else if (m.type === "hello") tell("ready");
    // 設定でスライドが差し替わったときに読み込み直す
    else if (m.type === "reload") location.reload();
    // 台本の位置。次のスライドの表示は今の台本と対応しないので渡さない
    else if (m.type === "notes" && role !== "next" && deck && deck.onnotes) deck.onnotes(m);
    else if (m.type === "ping" && role === "audience") tell("pong");
    // 設定で選んだ配色。発表者の画面の中のスライドにも閲覧者の画面にも反映する
    else if (m.type === "theme" && deck && deck.themes) deck.theme(m.theme);
  };
  // 閲覧者の画面で直接スライドを進めたときも、発表者の画面が追従できるように知らせる
  if (role === "audience") {
    var changed = function () {
      if (index() === commanded) return;
      commanded = -1;
      tell("at");
    };
    if (deck) deck.onchange = changed;
    else window.addEventListener("hashchange", changed);
  }
  tell("ready");
})();
