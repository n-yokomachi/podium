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
// 発表の途中で台本や設定を直しても読み込み直せるように、要求のたびに読む
function config() {
  const c = JSON.parse(fs.readFileSync(path.join(deckDir, "deck.json"), "utf8"));
  return { title: c.title || path.basename(deckDir), minutes: c.minutes || 0, slides: locate(c.slides), notes: c.notes ? locate(c.notes) : null };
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
    const c = config();
    if (p === "/") return sendFile(res, appDir, "presenter.html");
    if (p.startsWith("/app/")) return sendFile(res, appDir, p.slice(5));
    if (p === "/config") return send(res, 200, TYPES[".json"], JSON.stringify({ title: c.title, minutes: c.minutes, notes: !!c.notes }));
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
