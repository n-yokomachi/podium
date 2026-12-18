#!/bin/sh
# Even G2と連携する条件でpodiumを起動する。Tailscaleをつないでpodiumをtailnetに出してからサーバーを起動する。
# サーバーが動いている間はMacをスリープさせない。
# 使い方: tools/start-g2.sh decks/<名前> [ポート]
set -e
[ -n "$1" ] || { echo "使い方: tools/start-g2.sh decks/<名前> [ポート]" >&2; exit 1; }
port="${2:-4173}"
ts="$(command -v tailscale || echo /Applications/Tailscale.app/Contents/MacOS/Tailscale)"
"$ts" up
"$ts" serve --bg --https=8443 "http://127.0.0.1:$port" >/dev/null
echo "tailnetでの場所: https://$("$ts" status --json | sed -n 's/.*"DNSName": "\(.*\)\.",/\1/p' | head -1):8443"
cd "$(dirname "$0")/.."
# 登壇の途中でMacがスリープしないように、サーバーが動いている間は画面と本体のスリープを止める
if command -v caffeinate >/dev/null; then exec caffeinate -dimsu node podium.mjs "$1" --port "$port"; fi
exec node podium.mjs "$1" --port "$port"
