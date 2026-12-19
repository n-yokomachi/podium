#!/usr/bin/env node
// Even G2の画面をEven Hubのパッケージにするためのフォルダ（g2pack/）を作る。
// 使い方: node tools/g2pack.mjs --host https://<PCのホスト名>:<ポート> --id <パッケージのID> [--version 0.1.0]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
// ターミナルの言語。環境変数LC_ALLかLANGがjaで始まれば日本語にする
const ja = /^ja/i.test(process.env.LC_ALL || process.env.LANG || "");
const msg = (jaText, enText) => (ja ? jaText : enText);
function arg(name, fallback) {
  const i = process.argv.indexOf("--" + name);
  return i > 0 ? process.argv[i + 1] : fallback;
}
function stop(message) { console.error(message); process.exit(1); }

const host = arg("host"), id = arg("id"), version = arg("version", "0.1.0");
if (!host || !id) stop(msg("使い方: node tools/g2pack.mjs --host https://<PCのホスト名>:<ポート> --id <パッケージのID> [--version 0.1.0]", "Usage: node tools/g2pack.mjs --host https://<PC hostname>:<port> --id <package ID> [--version 0.1.0]"));
// Even Hubの許可リストには、スキームを含むオリジンをそのまま書く
if (new URL(host).origin !== host) stop(msg("--hostにはhttps://で始まるオリジンだけを書いてください（末尾の/やパスは付けない）", "--host must be an origin starting with https:// (no trailing / or path)"));
const keyFile = path.join(root, ".g2key");
if (!fs.existsSync(keyFile)) stop(msg("キーがありません。先にnode podium.mjsで1度起動してください", "The key file is missing. Run node podium.mjs once first"));
const sdk = path.join(root, "node_modules/@evenrealities/even_hub_sdk");
if (!fs.existsSync(sdk)) stop(msg("npm installを実行してください", "Run npm install"));

const out = path.join(root, "g2pack"), app = path.join(out, "app");
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(app, { recursive: true });

const at = { base: host + "/g2", key: "?k=" + fs.readFileSync(keyFile, "utf8").trim() };
const html = fs.readFileSync(path.join(root, "app/g2.html"), "utf8");
const mark = '<script type="module">';
if (!html.includes(mark)) stop(msg("app/g2.htmlにスクリプトの位置が見つかりません", "Could not find the script position in app/g2.html"));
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

console.log(msg(`g2pack/ を作りました（接続先: ${host}）`, `Created g2pack/ (target: ${host})`));
console.log(msg("次のコマンドでパッケージにします: ", "Package it with: ") + "npx @evenrealities/evenhub-cli pack g2pack/app.json g2pack/app -o podium.ehpk");
