#!/bin/sh
# Even G2と連携する条件でpodiumを起動する。Tailscaleをつないでpodiumをtailnetに出してからサーバーを起動する。
# サーバーが動いている間はMacをスリープさせない。
# 使い方: tools/start-g2.sh decks/<名前> [ポート]
set -e
# ターミナルの言語。環境変数LC_ALLかLANGがjaで始まれば日本語にする
case "${LC_ALL:-$LANG}" in ja*) ja=1 ;; *) ja= ;; esac
[ -n "$1" ] || { if [ -n "$ja" ]; then echo "使い方: tools/start-g2.sh decks/<名前> [ポート]" >&2; else echo "Usage: tools/start-g2.sh decks/<name> [port]" >&2; fi; exit 1; }
port="${2:-4173}"
ts="$(command -v tailscale || echo /Applications/Tailscale.app/Contents/MacOS/Tailscale)"
"$ts" up
"$ts" serve --bg --https=8443 "http://127.0.0.1:$port" >/dev/null
if [ -n "$ja" ]; then label="tailnetでの場所"; else label="Tailnet URL"; fi
echo "$label: https://$("$ts" status --json | sed -n 's/.*"DNSName": "\(.*\)\.",/\1/p' | head -1):8443"
cd "$(dirname "$0")/.."
# 登壇の途中でMacがスリープしないように、サーバーが動いている間は画面と本体のスリープを止める
if command -v caffeinate >/dev/null; then exec caffeinate -dimsu node podium.mjs "$1" --port "$port"; fi
exec node podium.mjs "$1" --port "$port"
