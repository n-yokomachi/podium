#!/usr/bin/env node
// 登壇の設定（deck.json）を読んで、発表者の画面と閲覧者の画面を配るローカルサーバー。
// 使い方: node podium.mjs <deck.jsonのあるフォルダ> [--port 4173]
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import { spawn, execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

// ターミナルとHTTPのエラーの言語。環境変数LC_ALLかLANGがjaで始まれば日本語にする
const ja = /^ja/i.test(process.env.LC_ALL || process.env.LANG || "");
const MESSAGES = {
  usage: ["使い方: node podium.mjs <deck.jsonのあるフォルダ> [--port 4173]", "Usage: node podium.mjs <folder with deck.json> [--port 4173]"],
  npm: ["npm installを実行してください", "Run npm install"],
  titleRequired: ["題名を入れてください", "Enter a title"],
  noIndex: ["スライドのフォルダにindex.htmlがありません", "The slides folder has no index.html"],
  noNotes: ["台本のファイルがありません", "Script file not found"],
  presenter: ["発表者の画面", "Presenter view"],
  audience: ["閲覧者の画面", "Audience view"],
  g2: ["Even G2の画面", "Even G2 screen"],
};
// langは画面の言語（ja、en）。画面から届いたときはそれに合わせ、無いときはターミナルの言語にする
const msg = (key, lang) => MESSAGES[key][(lang ? lang === "ja" : ja) ? 0 : 1];

const args = process.argv.slice(2);
const portAt = args.indexOf("--port");
const port = portAt >= 0 ? Number(args.splice(portAt, 2)[1]) : 4173;
if (args.length !== 1) {
  console.error(msg("usage"));
  process.exit(1);
}

const deckDir = path.resolve(args[0]);
const appDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "app");
const ADAPTER = '<script src="/app/deck.js"></script>';
const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".md": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif",
  ".webp": "image/webp", ".woff2": "font/woff2", ".woff": "font/woff", ".ttf": "font/ttf", ".mp4": "video/mp4",
};

// deck.jsonの中の場所は、deck.jsonのあるフォルダから見た相対の場所か、絶対の場所か、~で始まる場所で書く
function locate(p) {
  if (p.startsWith("~/")) p = path.join(os.homedir(), p.slice(2));
  return path.resolve(deckDir, p);
}
const deckFile = path.join(deckDir, "deck.json");
const highlightsFile = path.join(deckDir, "highlights.json");
// 発表の途中で台本や設定を直しても読み込み直せるように、要求のたびに読む
function raw() {
  const c = JSON.parse(fs.readFileSync(deckFile, "utf8"));
  // advanceは聞き取りで台本を送るタイミング。earlyは言い終わる少し前、doneは言い終わった後
  // voiceは聞き取りに使うマイク。pcはこのPCのマイク、g2はEven G2のマイク。langは聞き取る言語（BCP 47の形）
  return {
    title: c.title || path.basename(deckDir), minutes: c.minutes || 0, slides: c.slides || "", notes: c.notes || "",
    advance: c.advance === "done" ? "done" : "early", voice: c.voice === "g2" ? "g2" : "pc",
    engine: c.engine === "mac" ? "mac" : "chrome", lang: language(c.lang),
  };
}
function language(v) { return /^[a-z]{2,3}-[A-Z]{2}$/.test(String(v)) ? v : "ja-JP"; }
function config() {
  const c = raw();
  return { ...c, slides: locate(c.slides), notes: c.notes ? locate(c.notes) : null };
}
// 設定の画面から届いた値を検査してdeck.jsonに書く。問題があれば、画面の言語（body.uiLang）でその説明を返す
function saveConfig(body) {
  const c = {
    title: String(body.title || "").trim(),
    minutes: Math.max(0, Math.round(Number(body.minutes) || 0)),
    slides: String(body.slides || "").trim(),
    notes: String(body.notes || "").trim(),
    advance: body.advance === "done" ? "done" : "early",
    voice: body.voice === "g2" ? "g2" : "pc",
    engine: body.engine === "mac" ? "mac" : "chrome",
    // 設定の画面に言語の欄は無いので、deck.jsonに書いてある値を残す
    lang: raw().lang,
  };
  if (c.lang === "ja-JP") delete c.lang;
  if (!c.title) return msg("titleRequired", body.uiLang);
  if (!c.slides || !fs.existsSync(path.join(locate(c.slides), "index.html"))) return msg("noIndex", body.uiLang);
  if (c.notes && !(fs.existsSync(locate(c.notes)) && fs.statSync(locate(c.notes)).isFile())) return msg("noNotes", body.uiLang);
  if (!c.notes) delete c.notes;
  fs.writeFileSync(deckFile, JSON.stringify(c, null, 2) + "\n");
  return null;
}

function send(res, status, type, body) {
  res.writeHead(status, { "Content-Type": type, "Cache-Control": "no-store" });
  res.end(body);
}
function sendFile(res, root, rel, inject) {
  const file = path.resolve(root, "." + path.posix.normalize("/" + rel));
  if (file !== root && !file.startsWith(root + path.sep)) return send(res, 403, "text/plain", "forbidden");
  fs.readFile(file, (err, data) => {
    if (err) return send(res, 404, "text/plain; charset=utf-8", "not found: " + rel);
    const type = TYPES[path.extname(file).toLowerCase()] || "application/octet-stream";
    if (inject && type.startsWith("text/html")) {
      // スライドのHTMLに、発表者の画面と同期するためのスクリプトを差し込む
      const html = data.toString("utf8");
      const at = html.lastIndexOf("</body>");
      data = at >= 0 ? html.slice(0, at) + ADAPTER + html.slice(at) : html + ADAPTER;
    }
    send(res, 200, type, data);
  });
}

// ---- Even G2との連携 ----
// メガネの画面はEven Appの中のWebViewで動くので、スマートフォンからこのサーバーへつなぐ。
// スマートフォンに見せるのは/g2/の下だけにして、起動のたびに作るキーを付けたURLでだけ受け付ける
// メガネの画面のURLに付けるキー。Even Hubのパッケージに埋め込めるように、起動し直しても変えない
const keyFile = path.join(path.dirname(appDir), ".g2key");
if (!fs.existsSync(keyFile)) fs.writeFileSync(keyFile, crypto.randomBytes(8).toString("hex"), { mode: 0o600 });
const g2Key = fs.readFileSync(keyFile, "utf8").trim();
const sdkFile = path.join(path.dirname(appDir), "node_modules/@evenrealities/even_hub_sdk/dist/index.js");
// stateはメガネに出す文とマイクのオンとオフ。glassesはメガネの画面への接続、feedsは発表者の画面への接続
const g2 = { state: JSON.stringify({ text: "", mic: false }), glasses: new Set(), feeds: new Set() };
function stream(req, res, set, first) {
  res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store" });
  res.write(first);
  set.add(res);
  req.on("close", () => { set.delete(res); tellFeeds(); });
  tellFeeds();
}
// 発表者の画面に、メガネの画面がつながっている数を知らせる
function tellFeeds() { g2.feeds.forEach((r) => r.write(`event: glasses\ndata: ${g2.glasses.size}\n\n`)); }
function body(req, done) {
  const chunks = [];
  req.on("data", (chunk) => chunks.push(chunk));
  req.on("end", () => done(Buffer.concat(chunks)));
}
// ---- macOSの音声認識 ----
// 設定の音声認識がmacOSのときは、tools/hearに音を流して、返ってきた文を発表者の画面へ渡す
const hearSource = path.join(path.dirname(appDir), "tools/hear.swift"), hearFile = path.join(path.dirname(appDir), "tools/hear");
let hearing = null;
function hearStart() {
  if (hearing) return;
  // 実行ファイルが無いか元のファイルより古ければビルドする
  if (!fs.existsSync(hearFile) || fs.statSync(hearFile).mtimeMs < fs.statSync(hearSource).mtimeMs) {
    execFileSync("swiftc", ["-O", hearSource, "-o", hearFile], { stdio: ["ignore", "ignore", "inherit"] });
  }
  const child = hearing = spawn(hearFile, [raw().lang], { stdio: ["pipe", "pipe", "inherit"] });
  let rest = "";
  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (text) => {
    const lines = (rest + text).split("\n");
    rest = lines.pop();
    lines.forEach((line) => g2.feeds.forEach((r) => r.write(`event: heard\ndata: ${line}\n\n`)));
  });
  child.stdin.on("error", () => {});
  child.on("exit", () => { if (hearing === child) hearing = null; });
}
function hearStop() {
  if (hearing) hearing.stdin.end();
  hearing = null;
}
process.on("exit", () => { if (hearing) hearing.kill(); });

function serveG2(req, res, p, local) {
  if (p === "/g2/") return sendFile(res, appDir, "g2.html");
  if (p === "/g2/sdk.js") {
    if (!fs.existsSync(sdkFile)) return send(res, 404, "text/plain; charset=utf-8", msg("npm"));
    return send(res, 200, TYPES[".js"], fs.readFileSync(sdkFile));
  }
  if (p === "/g2/state" && req.method === "GET") return stream(req, res, g2.glasses, `data: ${g2.state}\n\n`);
  if (p === "/g2/audio" && req.method === "POST") {
    // メガネのマイクの音（16kHz、16ビット、モノラルのPCM）を発表者の画面へ渡す
    return body(req, (pcm) => {
      if (hearing) hearing.stdin.write(pcm);
      const data = `data: ${pcm.toString("base64")}\n\n`;
      g2.feeds.forEach((r) => r.write(data));
      send(res, 204, "text/plain", "");
    });
  }
  if (p === "/g2/move" && req.method === "POST") {
    // メガネのスクロールとタップを発表者の画面へ渡す。-1は前のブロック、1は次のブロック、0は今のブロックへ戻る
    return body(req, (text) => {
      const step = Math.sign(Number(text.toString("utf8"))) || 0;
      g2.feeds.forEach((r) => r.write(`event: move\ndata: ${step}\n\n`));
      send(res, 204, "text/plain", "");
    });
  }
  if (p === "/g2/pong" && req.method === "POST") {
    // 接続の確認への、メガネの画面からの応答を発表者の画面へ渡す
    return body(req, (json) => {
      let data;
      try { data = JSON.stringify(JSON.parse(json.toString("utf8"))); } catch (e) { return send(res, 400, "text/plain", ""); }
      g2.feeds.forEach((r) => r.write(`event: pong\ndata: ${data}\n\n`));
      send(res, 204, "text/plain", "");
    });
  }
  // ここから下は発表者の画面だけが使う
  if (!local) return send(res, 403, "text/plain", "forbidden");
  if (p === "/g2/feed") return stream(req, res, g2.feeds, "");
  if (p === "/g2/pretext.js") {
    // メガネの文字の幅を測るライブラリ。発表者の画面が、メガネの画面に収まる行数を求めるのに使う
    const file = path.join(path.dirname(sdkFile), "../../pretext/dist/font_measure.js");
    if (!fs.existsSync(file)) return send(res, 404, "text/plain; charset=utf-8", msg("npm"));
    return send(res, 200, TYPES[".js"], fs.readFileSync(file));
  }
  if (p === "/g2/state" && req.method === "POST") {
    if (req.headers.origin !== `http://${req.headers.host}`) return send(res, 403, "text/plain", "forbidden");
    return body(req, (json) => {
      try { g2.state = JSON.stringify(JSON.parse(json.toString("utf8"))); } catch (e) { return send(res, 400, "text/plain", ""); }
      g2.glasses.forEach((r) => r.write(`data: ${g2.state}\n\n`));
      send(res, 204, "text/plain", "");
    });
  }
  send(res, 404, "text/plain", "not found");
}

http.createServer((req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    const p = decodeURIComponent(url.pathname);
    // このPCのプロキシ（tailscale serveなど）が中継した要求は、PCの外からの要求として扱う
    const local = ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.socket.remoteAddress) && !req.headers["x-forwarded-for"];
    if (p.startsWith("/g2/")) {
      // Even Hubのパッケージにしたメガネの画面は、別のオリジンから台本を受けて音を送る
      if (!local) res.setHeader("Access-Control-Allow-Origin", "*");
      if (!local && !(raw().voice === "g2" && url.searchParams.get("k") === g2Key)) return send(res, 403, "text/plain", "forbidden");
      return serveG2(req, res, p, local);
    }
    // このPCの外からは、Even G2との連携のほかを受け付けない
    if (!local) return send(res, 403, "text/plain", "forbidden");
    if (p.startsWith("/hear/") && req.method === "POST") {
      if (req.headers.origin !== `http://${req.headers.host}`) return send(res, 403, "text/plain", "forbidden");
      // /hear/onと/hear/offで認識を始めて止める。/hear/audioはこのPCのマイクの音（16kHz、16ビット、モノラルのPCM）
      return body(req, (pcm) => {
        if (p === "/hear/on") hearStart();
        else if (p === "/hear/off") hearStop();
        else if (p === "/hear/audio" && hearing) hearing.stdin.write(pcm);
        send(res, 204, "text/plain", "");
      });
    }
    if (p === "/config" && req.method === "POST") {
      // ほかのサイトのページからの書き込みを受け付けない
      if (req.headers.origin !== `http://${req.headers.host}`) return send(res, 403, "text/plain", "forbidden");
      let data = "";
      req.setEncoding("utf8");
      req.on("data", (chunk) => { data += chunk; });
      req.on("end", () => {
        let error;
        try { error = saveConfig(JSON.parse(data)); } catch (e) { error = String(e.message || e); }
        send(res, error ? 400 : 200, TYPES[".json"], JSON.stringify({ error }));
      });
      return;
    }
    const c = config();
    if (p === "/notes" && req.method === "POST") {
      // 発表者の画面で直した台本をファイルに書く
      if (req.headers.origin !== `http://${req.headers.host}`) return send(res, 403, "text/plain", "forbidden");
      if (!c.notes) return send(res, 404, "text/plain", "");
      let data = "";
      req.setEncoding("utf8");
      req.on("data", (chunk) => { data += chunk; });
      req.on("end", () => {
        try {
          fs.writeFileSync(c.notes, String(JSON.parse(data).text));
          send(res, 200, "text/plain", "");
        } catch (e) {
          send(res, 500, "text/plain; charset=utf-8", String(e.message || e));
        }
      });
      return;
    }
    // 台本のブロックごとに強調する場所。発表者の画面で決めた内容を登壇のフォルダに書く
    if (p === "/highlights" && req.method === "POST") {
      if (req.headers.origin !== `http://${req.headers.host}`) return send(res, 403, "text/plain", "forbidden");
      let data = "";
      req.setEncoding("utf8");
      req.on("data", (chunk) => { data += chunk; });
      req.on("end", () => {
        try {
          fs.writeFileSync(highlightsFile, JSON.stringify(JSON.parse(data), null, 1) + "\n");
          send(res, 200, "text/plain", "");
        } catch (e) {
          send(res, 500, "text/plain; charset=utf-8", String(e.message || e));
        }
      });
      return;
    }
    if (p === "/highlights") return send(res, 200, TYPES[".json"], fs.existsSync(highlightsFile) ? fs.readFileSync(highlightsFile) : "{}");
    if (p === "/") return sendFile(res, appDir, "presenter.html");
    if (p.startsWith("/app/")) return sendFile(res, appDir, p.slice(5));
    if (p === "/config") return send(res, 200, TYPES[".json"], JSON.stringify({ id: path.basename(deckDir), ...raw() }));
    if (p === "/notes") {
      if (!c.notes) return send(res, 404, "text/plain", "");
      return send(res, 200, TYPES[".md"], fs.readFileSync(c.notes));
    }
    // スライドの中の相対の場所が合うように、末尾のスラッシュをそろえる
    if (p === "/deck") { res.writeHead(302, { Location: "/deck/" + url.search }); return res.end(); }
    if (p === "/deck/") return sendFile(res, c.slides, "index.html", true);
    if (p.startsWith("/deck/")) return sendFile(res, c.slides, p.slice(6), true);
    send(res, 404, "text/plain", "not found");
  } catch (e) {
    send(res, 500, "text/plain; charset=utf-8", String(e.message || e));
  }
}).listen(port, () => {
  const c = config();
  console.log(`${c.title}`);
  console.log(`${msg("presenter")}: http://127.0.0.1:${port}/`);
  console.log(`${msg("audience")}: http://127.0.0.1:${port}/deck/`);
  const lan = Object.values(os.networkInterfaces()).flat().find((i) => i.family === "IPv4" && !i.internal);
  if (lan) console.log(`${msg("g2")}: http://${lan.address}:${port}/g2/?k=${g2Key}`);
});
