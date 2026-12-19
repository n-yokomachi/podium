# podium

A small platform for giving talks with HTML slides. It keeps a presenter view and an audience view in sync. The slide HTML and the talk script are swapped out for each talk.

The UI labels are in Japanese. This README gives the Japanese label in parentheses where you need to find a control.

## Usage

```sh
node podium.mjs decks/<name>
```

It runs on Node.js alone. Extra packages are needed only for the Even G2 integration.

1. Open the printed URL (`http://127.0.0.1:4173/` by default) in Chrome. This is the presenter view
2. Press the button that opens the audience view (閲覧者の画面を開く). Move the new window to the venue monitor and make it full screen
3. Keep focus on the presenter view and advance with keys or clicks

The audience view and the presenter view sync within the same browser. They do not sync across browsers or devices.

### Presenter view

| Panel | Contents |
|---|---|
| Current slide | Moves exactly like the audience view |
| Next slide | Shows the next state in advance |
| Timer | Elapsed and remaining time. It does not start until you press the start button or `T`. Advancing slides does not start it. It turns yellow with 2 minutes left and red when over time |
| Script | Highlights the current block and keeps the previous block above it |

The screen icon at the top right opens the audience view. It turns green while the audience view is connected and shows a red dot while it is not.

| Click target | Action |
|---|---|
| Left 30% of the current slide | Back |
| Rest of the current slide, and the next slide | Forward |
| Arrows below the slides | Back and forward |
| A script block | Makes that block current. The slide moves to the slide for that section |

| Key | Action |
|---|---|
| `→` `Space` `Enter` `PageDown` | Forward |
| `←` `Backspace` `PageUp` | Back |
| `Home` `End` | First and last |
| `↑` `↓` | Move one script block. Crossing a slide break also moves the slide |
| `T` | Start and pause the timer |

The timer can be reset to 0 only while it is paused. It starts at 0, paused, every time you open the presenter view, and it does not run while the view is closed. The script font size is saved in the browser, so it survives a reload. Reloading the presenter view picks up the position of an open audience view.

## Talk settings

Create a folder under `decks/` for each talk and put a `deck.json` in it. Folders under `decks/` are not tracked in git until the talk is finished. After startup you can change these settings from the settings button at the top right of the presenter view. Saving writes `deck.json` and reloads both views. It does not save if the slide folder has no `index.html` or the script file does not exist.

```json
{
  "title": "Talk title",
  "minutes": 20,
  "slides": "build",
  "notes": "~/path/to/talk-script.md"
}
```

| Key | Meaning |
|---|---|
| `title` | Title shown in the presenter view |
| `minutes` | Time slot in minutes. 0 or omitted hides the remaining time |
| `slides` | Slide folder containing `index.html` |
| `notes` | Talk script in Markdown. Optional |
| `advance` | When speech following advances the script. `early` moves shortly before you finish a block, `done` after you finish it. Defaults to `early` |
| `voice` | Microphone for speech following. `pc` is this computer's microphone, `g2` is the Even G2 microphone. Defaults to `pc` |
| `engine` | Speech recognizer. `chrome` is Chrome's Web Speech API, `mac` is macOS speech recognition. Defaults to `chrome` |
| `lang` | Language to recognize, such as `en-US`. Defaults to `ja-JP` |

`slides` and `notes` can be relative to the folder that holds `deck.json`, absolute, or start with `~/`. Files outside the repository are allowed.

The slide color scheme setting (スライドの配色) switches the slides between dark and light. It is available only when the slides support switching; otherwise it is shown as disabled. Saving switches the slides in the presenter view and the audience view immediately. The scheme is not written to `deck.json`; the slides save it in the browser, so it survives a reload. Changing only the scheme does not reload the views.

### Script

A line containing only `---` is a slide break. The first section maps to the first slide, the second to the second, and so on. The script is read on every request, so after editing it you only need to press the reload button.

Within a section, paragraphs separated by blank lines become blocks. Paragraphs longer than 70 characters are split at sentence boundaries. The presenter view highlights the current block and keeps the previous block above it. Slide breaks are shown as a line with the slide number.

Moving the script position with `↑` `↓` or by clicking a block also moves the slide to the matching slide. If there are more sections than slides, sections past the last slide move only the script.

#### Editing the script and slide breaks on screen

The pencil button at the top right of the script enters edit mode. These operations are available while editing. Changes are written to the script file immediately.

| Operation | Effect |
|---|---|
| Click the "＋" between blocks | Inserts a slide break (a `---` line) there |
| Click a break line | Removes that break |
| Click the text of a block | Edits the text. Saved when focus leaves |
| Drag on the current slide | Adds an area to highlight while the current block is spoken. A block can have several |
| Click a highlight box | Removes that area |

Adding or removing a break moves to the slide that matches the current block's section. Entering edit mode stops speech following.

Blocks with highlight areas get a dot to the left of the script. During the talk, while that block is being spoken, each area on the slide is outlined with a thin white line and a soft glow outside it. Areas are stored in `highlights.json` in the talk folder. Keys are block numbers counted from the start of the script (1-based), and values are lists of `[left, top, width, height]` as fractions of the slide width and height. When an edit in the presenter view changes the number of blocks, later block numbers shift automatically. If you add or remove blocks by editing the script file directly, the numbers drift and you need to set the areas again on screen.

#### Advancing the script and slides from speech

podium can listen to what you say and advance automatically. This feature is experimental. Start listening with the microphone button at the top right of the script. Script blocks advance as you speak, and the slide advances when the script crosses a break.

- By default it moves to the next block when you are about to finish the current one: when the remaining part is 25% of the block length, clamped to 5–12 characters
- If you set the advance timing setting (聞き取りで台本を送るタイミング) to after finishing (言い終わった後), it moves when 2 characters or fewer remain
- The slide advances when you are about to finish the block just before a break
- It never moves backward, and it moves at most 4 blocks ahead at once
- Within the current and next block, it advances when the last 14 characters of the recognized text match. To jump further than the next block, the last 24 characters must match at least 70%, and two consecutive results must point to the same place. Saying a phrase that appears many times in the script does not jump ahead
- Blocks shorter than 6 characters cannot be matched, so they are skipped together when you start speaking the following block
- Moving blocks by hand moves the matching position to that block too
- While listening, the text you have already spoken changes color
- The speech recognizer is chosen in settings. Chrome uses Chrome's Web Speech API. Chrome sends audio to Google's servers for recognition, so it needs a network connection
- macOS uses macOS speech recognition (SpeechAnalyzer) and stays on the computer. It needs macOS 26 or later and the Xcode command line tools. The first time you start listening it builds `tools/hear.swift` and downloads the recognition model if it is missing
- The microphone is chosen in settings. Besides the computer's microphone, you can use the Even G2 microphone
- It finds where the end of the recognized text falls in the upcoming script by matching character bigrams. The tuning values are at the top of `app/follow.js`

#### Following the script on Even G2

If you set the microphone setting (聞き取りに使うマイク) to Even G2, the script is shown on the Even G2 smart glasses and their microphone is used for listening. You can step away from the computer and the script and slides still advance as you read from the glasses. This feature is experimental.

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

- The connection check button (接続を確認する) in settings turns listening on for 6 seconds. It shows the round trip to the glasses page, the connection to the glasses, the glasses' microphone audio, and the recognition result. What you say during the check does not move the script. When the microphone setting is this computer (このPC), it checks only the speech recognizer
- The glasses show the same timer as the presenter view at the top right. The glasses count the seconds. The computer sends the elapsed time whenever you operate the timer and every minute while it runs
- The glasses show the previous block, the current block, and the following blocks from top to bottom. The current block starts with "■". Following blocks are shown as far as they fit. Text that does not fit is cut off so that no scroll bar appears. The number of lines is `G2_LINES` in `app/presenter.js`
- Scrolling on the temple moves only the blocks shown on the glasses. The block you are viewing starts with "□". The script position and the slide do not move. Tapping, or the talk moving on to the next block, returns to the current block
- Double-tapping the temple asks whether to exit the glasses page
- The key in the URL is created on first startup and saved in `.g2key`. To change the key, delete this file and restart
- Requests from other devices on the network are accepted only under `/g2/` and only with this key. While the microphone setting is this computer, all requests from outside the computer are refused
- Any device that knows the key can read the script. Traffic is unencrypted HTTP, so do not use this on untrusted networks

##### Opening it without scanning a QR code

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

### Slides

Any HTML with an `index.html` entry point works as slides. The server injects the sync script (`app/deck.js`) when it serves the HTML, so the slides do not need to load it.

If the slides provide `window.podiumDeck`, they sync with animation.

```js
window.podiumDeck = {
  count: 25,                    // number of steps
  index: function () {},        // returns the current position (0-based)
  go: function (n, animate) {}, // moves to step n
  onchange: null,               // call when the position changes. Set by app/deck.js
  onnotes: function (m) {},     // called when the script position changes. Optional
  themes: ['dark', 'light'],    // supported color schemes. Optional
  theme: function (name) {},    // switches the scheme; returns the current one when called without arguments. Required if themes is set
};
```

With `themes`, the color scheme can be chosen in the presenter view settings. The chosen scheme is passed via `theme(name)` to both the slides in the presenter view and the audience view.

With `onnotes`, you can build slides that react to the script. `m` contains the following values. It is not delivered to the next-slide preview.

| Value | Meaning |
|---|---|
| `part` | Index of the current block within its section (0-based) |
| `boxes` | Highlight areas for the current block, as `[left, top, width, height]` fractions of the slide width and height |
| `marked` | Whether any block in the current section has highlight areas |
| `started` | Whether the timer has ever run. Goes back to `false` when the timer is reset to 0 |
| `text` | Text of the current block |
| `said` | Number of characters of the current block already spoken. 0 while listening is off |
| `prev` `next` | Text of the previous and next block |

Slides without it are driven by a `#number` hash (1-based). In that case the number of steps is unknown, so the presenter view does not show the slide count.

## Building slides from a PDF

`tools/pdf2deck` turns a PDF exported from Canva into HTML slides with a moving camera. The slides sit on one large canvas, and the camera pans, rotates, and zooms to show them. It needs poppler's `pdftocairo` and `pdftoppm`.

```sh
python3 tools/pdf2deck/build.py <PDF> decks/<name>/build --timeline 2,3,4 --layout decks/<name>/layout.json
```

| Option | Meaning |
|---|---|
| `--layout` | JSON with placement and motion settings. Without it, slides are laid out left to right |
| `--timeline` | Pages of a talk history. They are rebuilt into a full-width timeline. Omit if there are none |
| `--chapters` | First page numbers of chapters. When moving across chapters, the camera pulls back until the whole canvas is visible. Without it, the whole deck is one chapter |
| `--title` | HTML title. Defaults to the PDF file name |
| `--insert` | `page:folder`. Inserts an HTML page after that PDF page. Can be repeated |
| `--replace` | `page:folder`. Replaces that PDF page with an HTML page. If `pdf` in `page.js` has the same page number, the `layout.json` settings for that page number apply as is |

A page that shares most of its elements with the previous page becomes a continuation in the same frame, with elements being added. A page with the same content as an earlier page gets no frame of its own; the camera returns to the original frame.

### Placement and motion settings

The position, size, and rotation of slides express how they relate to each other. The thinking behind placement and past mistakes are in `docs/slide-layout-guide.md` (Japanese). Slides not in the settings are laid out left to right below the configured ones.

```json
{
  "frames": {
    "1":  { "x": 0, "y": 0 },
    "2":  { "in": 1, "x": 600, "y": 220, "s": 0.08, "fade": true },
    "5":  { "x": 2400, "y": 0, "s": 1.6 },
    "8":  { "in": 5, "x": 1600, "y": 320, "s": 0.3, "a": -90 }
  },
  "stack": [[8, 11]],
  "whole": [14],
  "lines": [[1, 5]],
  "same": { "7": 1 },
  "focus": { "6": [[45, 335, 350, 457], [420, 360, 308, 420, "#a78bfa"]] },
  "reveal": { "9": ["red", "arrow", [1043, 200, 340, 545], [1050, 278, 326, 162]] },
  "ghosts": [{ "src": 5, "dst": 6, "pairs": [[[357, 325, 251, 119], [45, 335, 350, 457]]] }],
  "flow": { "5": [{ "from": [266, 384], "to": [349, 384], "dur": 4, "at": [0, 0.2] }] },
  "dots": { "3": [[620, 575, 75, 25]] },
  "breathe": { "9": [[1058, 625, 314, 104]] },
  "cursor": { "1": [[270, 444, 11, 20]] },
  "finale": 14,
  "profile": { "split": [210, 440] }
}
```

| Key | Meaning |
|---|---|
| `frames` | Keyed by PDF page number. Talk history frames use the first page number plus `b`. `x` and `y` are the frame center, `s` the scale, `a` the rotation in degrees. One slide is 1440×810. With `in`, coordinates are inside that page's frame (top left is 0,0), and scale and rotation are relative to it. Frames with `fade` stay hidden until the camera zooms in. When moving forward into a frame with `pan`, the camera first slides sideways at the current scale to center the frame, then zooms in without stopping |
| `stack` | Pairs of first and last page numbers. The range becomes one frame. The progress indicator at the top stays and only the content below is swapped. Moving to a new step draws a line from the previous step's dot to the current one, and the current step's circle pulses while shown. Pages without progress dots keep the indicator of the page before them |
| `whole` | Pages that get no frame; the whole canvas is shown and the page is laid over it |
| `lines` | Pairs of pages joined by a line. Lines are visible only while the camera is zoomed out |
| `same` | Treats the key page as the same content as the value page. No frame is made and the camera returns to the value page's frame. Use it for pages that differ only slightly |
| `focus` | On arriving at the key page, shows boxes one at a time. Outside the box is dimmed and the box is outlined. Boxes are `[x, y, width, height]` in slide coordinates. An optional fifth item sets the outline color, either one color or a `[dark, light]` pair |
| `reveal` | Reveals elements of the key page in steps, given as an ordered array. `"red"` draws in the red boxes. `"arrow"` draws red arrows growing from the box side. `[x, y, width, height]` fades in elements whose centers fall in that range. `{"box": range, "gap": seconds}` changes the delay before the next step. `{"box": range, "how": "type"}` types the text one character at a time. `{"box": range, "red": true}` also reveals red boxes in the range. When ranges overlap, the smaller range claims elements first. Steps apply only when moving forward; going back or opening without animation shows everything. Cannot be used on the first page of a multi-page frame |
| `ghosts` | When moving to the `dst` page, boxes from the `src` page move to boxes on the `dst` page. `pairs` lists source and destination box pairs |
| `flow` | While the key page is shown, dots keep flowing along arrows in a diagram. Each arrow is given by its endpoints (`from` and `to`), and dots flow from `from` to `to`. `dur` is the seconds per cycle and `at` is the part of the cycle (0 to 1) when the dot moves. Offsetting `at` makes several arrows flow in turn |
| `dots` | While the key page is shown, dots in the range (such as "・・・") blink from left to right |
| `breathe` | While the key page is shown, a frame the size of the range slowly pulses. Red boxes pulse without being listed |
| `cursor` | Adds a blinking terminal cursor at `[x, y, width, height]` on the key page |
| `finale` | Number of the last page. When moving to it, the camera pulls back to the whole canvas before zooming in |
| `profile` | Layout of an about-me page separate from the talk history. Two heights in `split` make the part above the first a heading, the part between them the left column, and the part below the second the right column, using the full screen width |

When the page changes within the same frame, the new page fades in as a single layer, background included, over the previous page. Elements do not fly in, bounce, scale in, or shake the screen. Motion that shows progress or state is used: lines growing, the current step's circle pulsing, a cursor blinking, dots flowing along arrows.

### Color schemes

Generated slides can switch between dark and light. The logic lives in `tools/pdf2deck/theme.js`. Dark uses the PDF colors as is. Light overrides SVG color attributes (`fill`, `stroke`, `stop-color`) with CSS. A table at the top of that file maps each role (text, shapes, callout fills, lines) to its light color. Colors not in the table and raster images such as photos and illustrations are left unchanged. Large diagram images drawn with light lines and text on a transparent background are color-inverted only in light mode. These are images covering at least 40% of the slide with less than 30% opaque pixels.

The chosen scheme is saved in the browser's `localStorage`. If it cannot be read, the slides use dark. `podiumDeck.themes` is `['dark', 'light']`. `podiumDeck.theme('light')` switches the scheme and `podiumDeck.theme()` returns the current one.

The `thumbs/pNN.jpg` images shown while the camera moves are dark. In light mode, each page's SVG is re-rendered with the light rules into a JPEG of the same size, which replaces the thumbnail. This happens only once, the first time light mode is selected, one image at a time with pauses between them. Frames whose image is not ready yet show the live page while the camera moves.

Inserted pages that should follow the scheme can use `data-theme` on `<html>` (`dark` or `light`) and these CSS variables.

| Variable | Meaning |
|---|---|
| `--pd-bg` | Background |
| `--pd-panel` | Panel |
| `--pd-line` | Line |
| `--pd-text` | Text |
| `--pd-muted` | Muted text |
| `--pd-accent` | Accent |

### Inserting pages written in HTML

Folders passed to `--insert` and `--replace` are copied to `extra/<folder name>/` in the output. The folder's `page.js` defines the page. Load images and other files from that location.

```js
PAGES.push({
  chapter: 0,                    // chapter to place it in (0-based)
  live: true,
  whole: false,                  // true: no slide frame; the whole canvas is shown and the HTML is laid over the screen
  html: '<div>...</div>',        // HTML placed in the 1440×810 frame
  cam: function (tools) {},                  // for whole pages, returns the camera position {x, y, a, k}. Defaults to showing the whole canvas
  enter: function (page, animate, tools) {}, // called on arriving at this page
  notes: function (page, m, tools) {},       // called when the script position changes. m is the same as in onnotes
  leave: function (page) {},                 // called on leaving this page
});
```

`page` is the page element. `animate` is `true` when you arrive by moving forward, and `false` when going back or in the next-slide preview. `tools` controls the camera. `fly(position, done)` moves to a `{x, y, a, k}` position. `whole()` returns the position that shows the whole canvas, and `frames()` returns each slide's position. `cam(position)` replaces the camera position instantly. `dim(bool)` dims the slides. An inserted page maps to one section of the script.
