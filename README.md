# podium

[日本語](README.ja.md)

A tool for giving talks with HTML slides. It shows a presenter view with the next slide, a timer, and your script, and keeps it in sync with the audience view.

- Works with any HTML slides that have an `index.html`
- Follows your speech and advances the script and slides (experimental)
- Shows the script on Even G2 smart glasses (experimental)
- Includes `pdf2deck`, which turns a PDF into slides with a moving camera

The UI is available in English and Japanese. It follows the browser language, and you can change it in settings.

[![Introducing podium, a voice-driven presentation tool](docs/images/podium-video.png)](https://youtu.be/bGOSAh6w94E)

## Usage

Requires Node.js. No packages are needed except for Even G2.

```sh
node podium.mjs decks/<name>
```

1. Open the printed URL (`http://127.0.0.1:4173/` by default) in Chrome. This is the presenter view
2. Click the screen icon at the top right to open the audience view. Move it to the venue display and make it full screen
3. Keep focus on the presenter view and advance with the keys below or by clicking the slides

The two views sync within the same browser only.

| Key | Action |
|---|---|
| `→` `Space` `Enter` `PageDown` | Forward |
| `←` `Backspace` `PageUp` | Back |
| `Home` `End` | First and last slide |
| `↑` `↓` | Previous and next script block |
| `T` | Start and pause the timer |

## Talk settings

Create a folder under `decks/` with a `deck.json`. You can also edit these from the settings button in the presenter view.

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
| `minutes` | Time slot in minutes. Omit to hide the remaining time |
| `slides` | Folder containing the slides' `index.html` |
| `notes` | Script in Markdown. Optional |
| `voice` | Microphone for speech following: `pc` or `g2`. Default `pc` |
| `engine` | Speech recognizer: `chrome` (Web Speech API) or `mac` (macOS 26+, on-device). Default `chrome` |
| `lang` | Recognition language. Default `ja-JP` |

Paths are relative to `deck.json`, absolute, or start with `~/`.

## Script

A line containing only `---` separates slides: the first section goes with the first slide, and so on. Paragraphs separated by blank lines become blocks that you step through with `↑` `↓`. The pencil button lets you edit text and slide breaks on screen, and drag on the slide to mark areas to highlight while a block is spoken.

The microphone button starts speech following. The script advances as you read it, and the slide advances when you reach a break.

## Slides

The server injects `app/deck.js` into your slides. Without anything else, slides are driven by a `#number` hash. To sync with animation, define `window.podiumDeck`:

```js
window.podiumDeck = {
  count: 25,                    // number of steps
  index: function () {},        // current position (0-based)
  go: function (n, animate) {}, // move to step n
  onchange: null,               // set by app/deck.js; call it when the position changes
  onnotes: function (m) {},     // optional: called with the current script block
  themes: ['dark', 'light'],    // optional: supported color schemes
  theme: function (name) {},    // required with themes: set the scheme, or return it when called without arguments
};
```

## More

- [Even G2](docs/even-g2.md): showing the script on the glasses and packaging the glasses app
- [pdf2deck](docs/pdf2deck.md): building slides from a PDF, layout settings, and HTML pages
