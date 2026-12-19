# Laying out slides on the canvas

[日本語](slide-layout-guide.ja.md)

This guide is for agents that rearrange PDF slides on the canvas with `tools/pdf2deck`. The settings themselves are described in [pdf2deck.md](pdf2deck.md). This guide covers what is possible, how to decide on a layout, and mistakes that were pointed out in the past.

## What you can do

The slide contents do not change. What you can change is the placement on the canvas and the motion between slides.

| What | Setting | Suited relationship |
|---|---|---|
| Set position, size, and rotation | `x` `y` `s` `a` in `frames` | Order of the story, main and supporting, same level |
| Place a slide inside or beside another slide, in that slide's coordinates | `in` in `frames` | A slide that details part of another slide |
| Hide until the camera zooms in | `fade` in `frames` | A small frame placed next to text on the parent slide |
| Group several pages into one frame and swap the content while keeping the top indicator | `stack` | Consecutive steps that share a progress indicator |
| Show boxes on the arrived slide one at a time, dimming the outside | `focus` | A diagram with several boxes to look at in the order you talk |
| Outline the area the current script block talks about with a thin line and an outer glow, only during that block | Script editing in the presenter view | A diagram you talk about for a long time, where the topic moves from block to block |
| Reveal elements in steps | `reveal` | Showing what to look at, then its explanation |
| Move boxes from the source slide to boxes on the destination slide | `ghosts` | The same element appears on two slides |
| Keep dots flowing along arrows in a diagram | `flow` | Diagrams of loops or flows |
| Keep dots or frames pulsing, or a cursor blinking | `dots` `breathe` `cursor` | Thinking, a place to look at, a terminal screen |
| Before the talk starts, repeatedly circle over the canvas while zoomed out | `idle` | While the title slide is up before the talk. Stops when the timer starts or you start speaking |
| Show the whole canvas when moving to the last page | `finale` | The closing page |
| Return a slightly different page to the original page's frame | `same` | The same page appears again |
| Show the whole canvas and lay a page over it | `whole` | Closing page, looking back over everything |
| Join related slides with lines | `lines` | Showing relationships in the overview |
| Insert a page written in HTML | `--insert` | Scenes that move with the script |
| Replace a PDF page with a page written in HTML | `--replace` | An animated cover |
| Slide sideways, then zoom in | `pan` in `frames` | Entering a small frame placed deep inside the cover |

Two motions happen without settings. A page that shares most elements with the previous page adds elements within the same frame. A page with the same content as an earlier page gets no frame and returns to the original frame.

## Process

1. **Look at every page at a size where you can read it.** Do not decide the layout from small thumbnails. Read not only the headings but also the box names and colors in the diagrams
2. **Read the script.** The connecting words between slides describe their relationships. Sentences at the start of a section, like "so" or "to deal with that", show which slide it continues
3. **Write down relationships between slides, one pair at a time.** They are usually one of these
   - The same element appears on both (same box names)
   - One details part of the other
   - Both look at the same subject from different angles
   - They are consecutive steps sharing a progress indicator
   - A page with the same content appears again
   - They are only in time order, with no other relationship
4. **Decide what position and motion should convey for each relationship.** Do not add motion where there is no relationship to convey
5. **Write the plan in prose and have another agent review it before implementing.** Give the reviewer the plan, slide images, and the script. Ask them to check against the slides and script rather than trusting the plan's explanation. Pass any requests from the presenter in their original words
6. **Implement and check on screen.** How to check is described below

## Placement principles

- **Give position, size, and rotation meaning.** A layout that only lines slides up in order looks monotonous even with the camera moving
- **Use shapes only when they fit the content.** Use a circle for slides that describe a loop. Do not make a non-looping group into a circle. Do not apply one shape to everything
- **The top of a slide does not have to point up.** Rotation can change what an axis means. Rotating a frame whose progress indicator runs left to right by 90 degrees and placing it beside a diagram whose layers go bottom to top aligns the dots with the layers. Rotate only where it means something
- **Size expresses weight and depth.** Make the central diagram large. Making a supplement small means the camera zooms in deep to reach it
- **Do not lay a detail slide over its parent diagram.** The parent usually has no free space. Place it below or beside the parent, and use `focus` to outline the matching box on arrival
- **You can put a small frame next to the parent's text.** Place a small detail slide next to the terminal output line it explains. With `fade`, it stays unobtrusive while you look at the parent
- **Avoid back-and-forth motion.** Pulling back from a small frame and immediately zooming into another small frame causes motion sickness. Place slides viewed in a row near each other at similar sizes
- **Keep the overall aspect ratio close to 16:9.** If the canvas is tall, slides become small when the whole canvas is shown

## Past mistakes

| Mistake | Cause | Fix |
|---|---|---|
| "It just focuses on scattered slides in order" | Slides were placed on a grid per chapter and tilted | Write down the relationships first, then decide the layout |
| Unexplained gray blobs visible while moving | Large text and lines meant for the overview were visible when zoomed in | Make them visible only while zoomed out. `lines` already works this way |
| "Too many circles" | Even non-looping chapters were laid out in circles or fans | Use shapes only where they fit the content |
| Looks like slides were just put on a circle | The tilt was kept small to stay readable | If you rotate, rotate far enough for the meaning to come across |
| Moved sideways despite a progress indicator | "Consecutive steps" were expressed by moving position | Group with `stack` and swap content while keeping the axis |
| A slide read as "the inside of a box" actually detailed the whole diagram | The relationship was decided from headings and small images | Read the elements in the diagram and confirm what both share |
| A slide read as a supplement was a premise for a later slide | The script was not read | Read the first sentence of the next section |
| "Flying animations are lame" | To make motion feel big, elements flew in, bounced, scaled in, or shook the screen | Use fades where content appears or is replaced. Get the sense of scale from camera movement and placement |
| "Don't fade everything" / "It was better before the fix" | "Fade by default" was applied to every motion on screen, removing growing progress lines, the pulsing current step, cursor blinks, and typing | Fade only how content appears and is replaced. Keep motion that shows progress or state. Before removing a motion, check what it conveys |
| Only transitions move; nothing moves while a slide is shown | Only the moment of switching slides was considered | Add motion that continues while shown. Show loops and flows in a diagram with dots flowing along arrows. Do not add background motion unrelated to the content |
| "Just showing things is pointless" | All elements appeared at the same time in the same way | Stage them in the order you want them seen. Match the reading order, such as red box, arrow, then explanation |
| Elements that move the whole time draw the eye | The current step's circle kept pulsing; the camera kept rotating during the overview | Emphasize once on arrival. Do not add repeating motion |
| "Looks AI-made" | Inserted pages had big glowing logos, rows of rounded tags, and obvious feature names | Use the same style as the other slides. Write labels that tell viewers something new |
| With fades, only a speech bubble's tail seemed to float | Each element faded separately. While the body faded, the unchanged tail stayed solid | When the page changes, fade the new page in as a single layer, background included, over the previous one. Do not animate elements one by one |
| The progress indicator was redrawn without progress | Moving to a page without progress dots redrew the line and cleared the top indicator | Keep the previous indicator on pages without dots. Extend the line only when moving to a new dot |
| No review before showing | It was shown to the presenter right after implementing | After changing motion, have another agent run it on screen before showing the presenter. Ask them to inspect adversarially |
| The review pushed toward removing motion | The reviewer was given the maker's interpretation: "flag every motion other than fades" | Give the reviewer only the target and how to run it. Do not pass the maker's interpretation, claims, or a list of accepted motions. Leave the criteria to the reviewer |

## Getting box coordinates

Boxes for `focus`, `reveal`, and `ghosts` are `[x, y, width, height]` within the slide. A slide is 1440×810. `thumbs/pNN.jpg` is 1280×720, so multiply positions on the image by 1.125. Draw the rectangle on the image and check it by eye. Coordinates chosen from numbers alone drift.

## Checking

- Use the overview (`O` key) to see whether the layout is as intended
- Capture screens in the middle of moves that express relationships. The screen after arrival does not show the motion or rotation along the way
- For `stack` steps, look both during and after the switch
- Step through from start to end, and also step backward
- Step from the presenter view too, and check that the next-slide preview does not break
- Check the browser console for errors

## Mapping to the script

Slide steps map one-to-one to script sections from the start. Pages grouped into one frame and pages that return to an earlier frame each count as one step. Each inserted page is one step. Changing the layout does not change the number of steps. When you change grouping ranges or insertions, recount that the number of script sections still matches.
