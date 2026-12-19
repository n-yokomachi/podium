# pdf2deck

[日本語](pdf2deck.ja.md)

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

## Placement and motion settings

The position, size, and rotation of slides express how they relate to each other. The thinking behind placement and past mistakes are in `slide-layout-guide.md`. Slides not in the settings are laid out left to right below the configured ones.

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

## Color schemes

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

## Inserting pages written in HTML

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
