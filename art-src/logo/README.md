# Logo and favicon candidates

Made 2026-11-28 with GPT Image 2.5 (`gpt-image-2.5-flare`) through the Figma MCP's `generate_image`, in the Figma
file "puzzlecafe — logo" (https://www.figma.com/design/JlWq9e5tY9OooEfcXhcx3y, the second account). References came
from Mobbin: puzzle hubs give every game its own icon on a tinted tile, so the site's mark is not another grid.
Every file is the model's native 1024×1024 PNG, kept as returned: no retouching.

## Round 2: a puzzle, crafted (frames 3:2–3:7, left to right)

The user, after round 1: "something crafty or artsy not a doll kind of thing, it can be a puzzle". One jigsaw piece
in six crafts, each one bold shape on a plain ground so it still reads at 16 px; colours from the front page (the
Today dot's orange, the hero sky, ink on the page's cream, the Games dot's yellow).

| File | Craft | Colours | Figma |
|---|---|---|---|
| `round2/1-paper.png` | cut paper (Matisse cut-outs) | tomato orange on muted sky blue | 3:2 |
| `round2/2-linocut.png` | linocut block print | warm black ink on cream | 3:3 |
| `round2/3-riso.png` | risograph, two pieces interlocked | orange and blue (plum overlap) on off-white | 3:4 |
| `round2/4-gouache.png` | gouache painting | butter yellow on sage green | 3:5 |
| `round2/5-stitch.png` | satin-stitch embroidery | tomato red on oatmeal linen | 3:6 |
| `round2/6-cup.png` | cut paper; a cup-shaped piece (puzzle + café) | cream on terracotta | 3:7 |

Prompt: the subject and craft as in the table, then the same ending for all six: "Square 1:1 image. One subject,
centred, filling about 80% of the frame, with a bold simple silhouette that stays readable when the image is shrunk
very small. Plain uniform background with no scenery and no other objects. No text, letters, numbers or watermark.
No border or frame." The cup asked for the knob as the handle; the model put it under the cup.

## Round 1: cute characters (frames 1:2–1:7), not taken

The `ip-as-logo` method (the stickynotes icon's): `round1/A1–A2` coffee cup on sage, `B1–B2` jigsaw piece on sky
blue, `C1–C2` sleepy cat on butter yellow, each from the lower left (1) and lower right (2). Turned down: "not a doll
kind of thing".

## Status

Picked 2026-11-29: `round2/1-paper.png`. Cut with Pillow (Lanczos) from the 1024 into `public/favicon.ico`
(16/32/48) and `public/icons/icon-180.png` (Apple, full bleed), `icon-192.png` and `icon-512.png`; `index.html`
links the favicon, and the manifest keeps its paths.
