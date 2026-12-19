# Even G2

[日本語](even-g2.ja.md)

If you set "Microphone for listening" in settings to Even G2, the script is shown on the Even G2 smart glasses and their microphone is used for listening. You can step away from the computer and the script and slides still advance as you read from the glasses. This feature is experimental.

```
Even G2 ──Bluetooth── Even App (smartphone) ──Wi-Fi── podium (computer) ── Chrome
```

The glasses UI is a page served by the podium server and running in a WebView inside the Even App. The page shows the script sent from the computer on the glasses and sends the glasses' microphone audio back. On the computer, the presenter view passes that audio to Chrome's speech recognition, so following works the same as with the computer's microphone.

Setup:

1. Run `npm install` in the podium folder. This installs the Even Hub SDK (`@evenrealities/even_hub_sdk`) and the library that measures text width on the glasses (`@evenrealities/pretext`)
2. Connect the computer and the smartphone to the same network. Wi-Fi networks that block device-to-device traffic will not work; in that case connect the computer to the smartphone's tethering
3. Start with `node podium.mjs decks/<name>` and set the microphone setting to Even G2
4. Turn the Even G2 page URL printed at startup into a QR code. `npx @evenrealities/evenhub-cli qr --url "<URL>"` does this
5. Scan the QR code in the Even App. The script appears on the glasses and the dot on the presenter view's microphone button turns green
6. Press the microphone button in the presenter view. The glasses' microphone turns on and listening starts

- The "Check connection" button in settings turns listening on for 6 seconds. It shows the round trip to the glasses page, the connection to the glasses, the glasses' microphone audio, and the recognition result. What you say during the check does not move the script. When the microphone is set to "This PC", it checks only the speech recognizer
- The glasses show the same timer as the presenter view at the top right. The glasses count the seconds. The computer sends the elapsed time whenever you operate the timer and every minute while it runs
- The glasses show the previous block, the current block, and the following blocks from top to bottom. The current block starts with "■". Following blocks are shown as far as they fit. Text that does not fit is cut off so that no scroll bar appears. The number of lines is `G2_LINES` in `app/presenter.js`
- Scrolling on the temple moves only the blocks shown on the glasses. The block you are viewing starts with "□". The script position and the slide do not move. Tapping, or the talk moving on to the next block, returns to the current block
- Double-tapping the temple asks whether to exit the glasses page
- The key in the URL is created on first startup and saved in `.g2key`. To change the key, delete this file and restart
- Requests from other devices on the network are accepted only under `/g2/` and only with this key. While the microphone setting is this computer, all requests from outside the computer are refused
- Any device that knows the key can read the script. Traffic is unencrypted HTTP, so do not use this on untrusted networks

## Opening it without scanning a QR code

If you package the glasses page for Even Hub and install it on your account, you can open it from the list in the Even App. The packaged page connects to the computer from elsewhere, so the computer needs a fixed HTTPS hostname. With Tailscale:

1. Install Tailscale on the computer and the smartphone. Enable HTTPS certificates in the tailnet settings
2. Expose podium on the tailnet with `tailscale serve --bg --https=8443 http://127.0.0.1:4173`
3. Run `node tools/g2pack.mjs --host https://<computer hostname>:8443 --id <package id>`. The package contents are written to `g2pack/`
4. Package it with `npx @evenrealities/evenhub-cli pack g2pack/app.json g2pack/app -o podium.ehpk`
5. Log in with `npx @evenrealities/evenhub-cli login` and create the app with `create`. Distribute it to yourself with `promote <version> --to beta` and `testers add <email>`

- From then on, start with `tools/start-g2.sh decks/<name>`. It connects Tailscale, exposes podium on the tailnet, and starts the server. While the server runs, macOS `caffeinate` keeps the display and the Mac from sleeping
- The package contains the computer's hostname and the key. `g2pack/` and `.ehpk` files are not tracked in git
- After changing `app/g2.html`, bump `--version`, redo from step 3, and `upload`
- On this route the computer and the smartphone do not need to be on the same Wi-Fi. Both need internet access
- Requests relayed by a proxy on the computer (requests with `X-Forwarded-For`) are treated as coming from outside, so requests from the tailnet are also accepted only under `/g2/` with the key
