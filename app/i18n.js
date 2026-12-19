// 発表者の画面の文言。画面の言語は、ブラウザに保存した選択（auto、ja、en）を使う。autoのときはブラウザの言語で決める
(function () {
  var TEXT = {
    ja: {
      page: "発表者の画面",
      settings: "設定",
      openAudience: "閲覧者の画面を開く",
      fTitle: "題名",
      fMinutes: "持ち時間（分）",
      fSlides: "スライドのフォルダ",
      fNotes: "台本のファイル",
      fAdvance: "聞き取りで台本を送るタイミング",
      advEarly: "言い終わる少し前",
      advDone: "言い終わった後",
      fVoice: "聞き取りに使うマイク",
      voicePc: "このPC",
      fEngine: "音声認識",
      fTheme: "スライドの配色",
      themeDark: "ダーク",
      themeLight: "ライト",
      themeUnsupported: "このスライドは配色の切り替えに対応していません",
      fLang: "言語",
      langAuto: "自動",
      checkRun: "接続を確認する",
      cancel: "キャンセル",
      save: "保存",
      marksHint: "ドラッグで強調する場所を加える",
      prev: "戻る（←）",
      prevLabel: "戻る",
      forward: "進む（→ / Space）",
      forwardLabel: "進む",
      elapsed: "経過",
      remain: "残り",
      toggle: "タイマーの開始と一時停止（T）",
      toggleLabel: "タイマーの開始と一時停止",
      reset: "タイマーを0に戻す",
      clock: "今の時刻",
      upnext: "次のスライド",
      mic: "話した内容を聞き取って台本とスライドを進める（試験的な機能）",
      micLabel: "話した内容を聞き取って台本とスライドを進める",
      edit: "台本とスライドの切れ目を編集する",
      smaller: "文字を小さくする",
      larger: "文字を大きくする",
      reload: "台本を読み込み直す",
      anchorRemove: "スライドの切れ目を外す",
      anchorAdd: "ここをスライドの切れ目にする",
      markRemove: "この場所を外す",
      checking: "確認しています",
      speak: "何か話してください",
      cGlassesScreen: "メガネの画面",
      cOk: "つながっています（往復{ms}ミリ秒）",
      cNoReply: "応答がありません",
      cGlasses: "メガネ",
      cConnected: "つながっています",
      cDisconnected: "つながっていません",
      cMic: "メガネのマイク",
      cAudioOk: "音が届いています",
      cAudioNg: "音が届いていません",
      cRecognition: "音声認識",
      cHeard: "聞き取れました「{text}」",
      cError: "エラーになりました（{error}）",
      cNothing: "聞き取れませんでした",
    },
    en: {
      page: "Presenter view",
      settings: "Settings",
      openAudience: "Open the audience view",
      fTitle: "Title",
      fMinutes: "Time limit (minutes)",
      fSlides: "Slides folder",
      fNotes: "Script file",
      fAdvance: "When to advance the script while listening",
      advEarly: "Shortly before the line ends",
      advDone: "After the line ends",
      fVoice: "Microphone for listening",
      voicePc: "This PC",
      fEngine: "Speech recognition",
      fTheme: "Slide colors",
      themeDark: "Dark",
      themeLight: "Light",
      themeUnsupported: "These slides do not support color themes",
      fLang: "Language",
      langAuto: "Auto",
      checkRun: "Check connection",
      cancel: "Cancel",
      save: "Save",
      marksHint: "Drag to add a highlight",
      prev: "Back (←)",
      prevLabel: "Back",
      forward: "Next (→ / Space)",
      forwardLabel: "Next",
      elapsed: "Elapsed",
      remain: "Remaining",
      toggle: "Start or pause the timer (T)",
      toggleLabel: "Start or pause the timer",
      reset: "Reset the timer to 0",
      clock: "Current time",
      upnext: "Next slide",
      mic: "Listen to your speech and advance the script and slides (experimental)",
      micLabel: "Listen to your speech and advance the script and slides",
      edit: "Edit the script and slide breaks",
      smaller: "Make text smaller",
      larger: "Make text larger",
      reload: "Reload the script",
      anchorRemove: "Remove this slide break",
      anchorAdd: "Make this a slide break",
      markRemove: "Remove this highlight",
      checking: "Checking",
      speak: "Say something",
      cGlassesScreen: "Glasses screen",
      cOk: "Connected (round trip {ms} ms)",
      cNoReply: "No response",
      cGlasses: "Glasses",
      cConnected: "Connected",
      cDisconnected: "Not connected",
      cMic: "Glasses microphone",
      cAudioOk: "Receiving audio",
      cAudioNg: "No audio",
      cRecognition: "Speech recognition",
      cHeard: "Heard \"{text}\"",
      cError: "Error ({error})",
      cNothing: "Nothing heard",
    },
  };
  var KEY = "podium.lang";

  function choice() {
    try { var v = localStorage.getItem(KEY); return v === "ja" || v === "en" ? v : "auto"; } catch (e) { return "auto"; }
  }
  function resolve() {
    var c = choice();
    if (c !== "auto") return c;
    return /^ja/i.test(navigator.language || "") ? "ja" : "en";
  }
  var lang = resolve(), listeners = [];

  function t(key, params) {
    var s = TEXT[lang][key];
    if (s == null) return key;
    return params ? s.replace(/\{(\w+)\}/g, function (m, k) { return params[k]; }) : s;
  }
  // data-i18nは文字、data-i18n-titleとdata-i18n-labelはtitleとaria-labelの文言を入れる
  function apply() {
    document.documentElement.lang = lang;
    Array.prototype.forEach.call(document.querySelectorAll("[data-i18n]"), function (el) { el.textContent = t(el.dataset.i18n); });
    Array.prototype.forEach.call(document.querySelectorAll("[data-i18n-title]"), function (el) { el.title = t(el.dataset.i18nTitle); });
    Array.prototype.forEach.call(document.querySelectorAll("[data-i18n-label]"), function (el) { el.setAttribute("aria-label", t(el.dataset.i18nLabel)); });
    listeners.forEach(function (f) { f(); });
  }
  function set(c) {
    try { if (c === "auto") localStorage.removeItem(KEY); else localStorage.setItem(KEY, c); } catch (e) { /* 保存なしで続ける */ }
    lang = resolve();
    apply();
  }

  window.i18n = { t: t, set: set, choice: choice, lang: function () { return lang; }, onchange: function (f) { listeners.push(f); } };
  apply();
})();
