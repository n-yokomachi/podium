#!/usr/bin/env node
// 登壇の設定（deck.json）を読んで、発表者の画面と閲覧者の画面を配るローカルサーバー。
// 使い方: node podium.mjs <deck.jsonのあるフォルダ> [--port 4173]
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
const portAt = args.indexOf("--port");
const port = portAt >= 0 ? Number(args.splice(portAt, 2)[1]) : 4173;
if (args.length !== 1) {
  console.error("使い方: node podium.mjs <deck.jsonのあるフォルダ> [--port 4173]");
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
// 発表の途中で台本や設定を直しても読み込み直せるように、要求のたびに読む
function raw() {
  const c = JSON.parse(fs.readFileSync(deckFile, "utf8"));
  // advanceは聞き取りで台本を送るタイミング。earlyは言い終わる少し前、doneは言い終わった後
  return { title: c.title || path.basename(deckDir), minutes: c.minutes || 0, slides: c.slides || "", notes: c.notes || "", advance: c.advance === "done" ? "done" : "early" };
}
function config() {
  const c = raw();
  return { ...c, slides: locate(c.slides), notes: c.notes ? locate(c.notes) : null };
}
// 設定の画面から届いた値を検査してdeck.jsonに書く。問題があれば、その説明を返す
function saveConfig(body) {
  const c = {
    title: String(body.title || "").trim(),
    minutes: Math.max(0, Math.round(Number(body.minutes) || 0)),
    slides: String(body.slides || "").trim(),
    notes: String(body.notes || "").trim(),
    advance: body.advance === "done" ? "done" : "early",
  };
  if (!c.title) return "題名を入れてください";
  if (!c.slides || !fs.existsSync(path.join(locate(c.slides), "index.html"))) return "スライドのフォルダにindex.htmlがありません";
  if (c.notes && !(fs.existsSync(locate(c.notes)) && fs.statSync(locate(c.notes)).isFile())) return "台本のファイルがありません";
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

http.createServer((req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    const p = decodeURIComponent(url.pathname);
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
}).listen(port, "127.0.0.1", () => {
  const c = config();
  console.log(`${c.title}`);
  console.log(`発表者の画面: http://127.0.0.1:${port}/`);
  console.log(`閲覧者の画面: http://127.0.0.1:${port}/deck/`);
});
