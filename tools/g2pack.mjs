#!/usr/bin/env node
// Even G2の画面をEven Hubのパッケージにするためのフォルダ（g2pack/）を作る。
// 使い方: node tools/g2pack.mjs --host https://<PCのホスト名>:<ポート> --id <パッケージのID> [--version 0.1.0]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
function arg(name, fallback) {
  const i = process.argv.indexOf("--" + name);
  return i > 0 ? process.argv[i + 1] : fallback;
}
function stop(message) { console.error(message); process.exit(1); }

const host = arg("host"), id = arg("id"), version = arg("version", "0.1.0");
if (!host || !id) stop("使い方: node tools/g2pack.mjs --host https://<PCのホスト名>:<ポート> --id <パッケージのID> [--version 0.1.0]");
// Even Hubの許可リストには、スキームを含むオリジンをそのまま書く
if (new URL(host).origin !== host) stop("--hostにはhttps://で始まるオリジンだけを書いてください（末尾の/やパスは付けない）");
const keyFile = path.join(root, ".g2key");
if (!fs.existsSync(keyFile)) stop("キーがありません。先にnode podium.mjsで1度起動してください");
const sdk = path.join(root, "node_modules/@evenrealities/even_hub_sdk");
if (!fs.existsSync(sdk)) stop("npm installを実行してください");

const out = path.join(root, "g2pack"), app = path.join(out, "app");
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(app, { recursive: true });

const at = { base: host + "/g2", key: "?k=" + fs.readFileSync(keyFile, "utf8").trim() };
const html = fs.readFileSync(path.join(root, "app/g2.html"), "utf8");
const mark = '<script type="module">';
if (!html.includes(mark)) stop("app/g2.htmlにスクリプトの位置が見つかりません");
fs.writeFileSync(path.join(app, "index.html"), html.replace(mark, `<script>window.PODIUM = ${JSON.stringify(at)};</script>\n${mark}`));
fs.copyFileSync(path.join(sdk, "dist/index.js"), path.join(app, "sdk.js"));

fs.writeFileSync(path.join(out, "app.json"), JSON.stringify({
  package_id: id,
  edition: "202601",
  name: "podium",
  version,
  min_app_version: "2.2.10",
  min_sdk_version: JSON.parse(fs.readFileSync(path.join(sdk, "package.json"), "utf8")).version,
  entrypoint: "index.html",
  permissions: [
    { name: "network", desc: "Receive the talk script from your PC and send microphone audio to it.", whitelist: [host] },
    { name: "g2-microphone", desc: "Follow the talk script by listening to what you say." },
  ],
  supported_languages: ["ja", "en"],
}, null, 2) + "\n");

console.log(`g2pack/ を作りました（接続先: ${host}）`);
console.log("次のコマンドでパッケージにします: npx @evenrealities/evenhub-cli pack g2pack/app.json g2pack/app -o podium.ehpk");
