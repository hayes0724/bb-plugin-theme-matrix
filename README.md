# Matrix

An always-dark BB palette with phosphor-green text on near-black. BB's light
and dark modes look the same. Requires BB
0.51 or later.

First install selects Matrix. Colours work on their own. Install GenUI Next
(<https://github.com/hayes0724/bb-plugin-genui-next>) for animated code rain
behind every thread and JetBrains Mono for text, code and the terminal.
Matrix Plain uses the same colours and keeps your current background and
other GenUI Next settings. If you switch from Matrix to Matrix Plain, the
rain, fonts and chat look Matrix set stay. Only the first install selects
Matrix; updating, reloading or reinstalling it never changes your theme.

| Palette | Preset |
| --- | --- |
| `matrix` | `presets/matrix.json`: the code rain behind New thread and every thread at full opacity, glass 0.5, JetBrains Mono for text, code and the terminal, surface tool chips, the drive loader |
| `matrix-plain` | None. GenUI Next carries the current look into your personal settings. |

## Colours

The palette is this package's own: phosphor-green ink on near-black green
surfaces, the same in BB's light and dark modes.

| Variable | Value | Contrast on canvas / card / secondary / muted |
| --- | --- | --- |
| `--canvas`, `--background` | `#030b06` | |
| `--sidebar` | `#051009` | |
| `--card`, `--popover` | `#07170d` | |
| `--secondary` | `#0b2214` | |
| `--muted`, `--accent` | `#0d2617` | |
| `--ink` | `#8fd1a4` | 11.21 / 10.40 / 9.44 / 9.05 |
| `--muted-foreground` | `#7ad096` | 10.71 / 9.93 / 9.01 / 8.64 |
| `--readback-foreground` | `#6db986` | 8.47 / 7.85 / 7.13 / 6.84 |
| `--subtle-foreground` | `#59a472` | 6.62 / 6.13 / 5.57 / 5.34 |
| `--primary`, `--ring` | `#2dff82` | text `#021007` on it: 14.58 |

Ink stays under 12:1, so it doesn't glare on a dark screen. Muted, readback
and subtle text are bright enough that where BB dims them (muted at 40%
opacity, subtle at 75%), they stay at least as legible as under BB's own
dark palette (2.48:1 and 4.09:1 there; here 2.54 and 4.14).

Status, diff and terminal colours (contrast on the canvas):

| Variables | Colour | Contrast |
| --- | --- | --- |
| `--warning`, `--warning-text` | `#ffb347` | 11.18 |
| `--destructive`, `--destructive-text`, `--diff-removed` | `#ff5a6e` | 6.58 |
| `--success`, `--success-foreground`, `--diff-added` | `#4fe38a` | 12.03 |
| `--attention` | `#e6d45a` | 13.21 |
| `--pr-merged` | `#b48cff` | 7.72 |
| `--timeline-accent` | `#2dff82` | 14.93 |
| `--destructive-foreground`, `--attention-foreground` | `#030b06` (on the fill) | 6.58, 13.21 |
| `--ansi-0` to `--ansi-7`: black, red, green, yellow, blue, magenta, cyan, white | `#16301f`, `#ff5a6e`, `#3ee07a`, `#e6d45a`, `#5ab0ff`, `#d08cff`, `#4fe3d0`, `#b8e8c6` | 6.58 to 14.60 (black is not used as text) |
| `--ansi-8` to `--ansi-15`: the bright eight | `#2a4d36`, `#ff7a8a`, `#6dffa3`, `#f2e57a`, `#7fc2ff`, `#e0a8ff`, `#7af0e0`, `#e2fbe9` | 7.97 to 18.22 |
| `--ansi-bg-fg-*` | text on a coloured cell `#030b06`, on a black one `#8fd1a4` | 5.34 or more |

Because it is always dark, BB's light mode also gets BB's dark recipe for
borders, pills and shadows, and `color-scheme: dark`, so scrollbars and
native controls are dark too. `matrix.test.ts` checks every pair above in
both blocks of both palettes.

## The rain

`assets/rain.mp4` is this package's own: columns of JetBrains Mono digits,
capitals and a few symbols, some mirrored, drifting down over the canvas
colour. It is 12 s at 24 fps and loops without a seam: each column's drops
repeat every 36 or 48 rows and scroll exactly that far in 12 s, so frame
288 is frame 0 again. A drop's glyphs never change as it falls.

It stays legible behind text by staying dark. Every pixel is at or under
luminance 0.0170, where the subtlest text still reads at 4.6:1. Heads are at
most `#082511` and trails below `#062412`, and the palette's vivid green is
kept for controls. In a thread the reading column sits over it with GenUI
Next's glass.

To make it again, with a Chromium or Chrome binary and an ffmpeg binary:

```
npm install
CHROME=/path/to/chrome FFMPEG=/path/to/ffmpeg node tools/rain/build.mjs
```

The frames come out the same from the same seed and browser build. The
encode is byte-exact only with the same ffmpeg build, which the record
below names. The build decodes what it encoded twice, with ffmpeg as a
player does (BT.709, limited range) and in the same Chromium as a page
shows it, and fails if any pixel in either is over the cap. Then it
rewrites the clip's row in the table below, which gives the brightest pixel
as the browser shows it, and this record:

<!-- rain-build:start -->
- Generator: `tools/rain/` at commit 3eca497; seed 20261207.
- Layout: 1920×1080, 24 fps, 288 frames. Glyphs 18 px on 24 px rows, columns 32 px apart, 20% of them empty. Speeds 3, 4 rows a second; trails 6–10 glyphs.
- Colours: the background #030b06; heads #082511; trails from 92% of the way to #062412, fading toward the tail.
- Glyphs: digits `0123456789`, capitals `ABCDEFHKLMNPRTXZ`, symbols `+-=*<>:;/|`, in shares 0.7, 0.22 and 0.08; 25% of capitals and symbols mirrored.
- Drawn by HeadlessChrome/148.0.7778.97; encoded by ffmpeg version 7.0.2-static https://johnvansickle.com/ffmpeg/, with:

  ```
  ffmpeg -hide_banner -loglevel error -y -framerate 24 -i frames/frame-%03d.png -vf scale=out_color_matrix=bt709:out_range=tv,format=yuv420p -c:v libx264 -profile:v high -preset slow -crf 8 -x264-params psy-rd=0.0:aq-mode=0 -g 48 -threads 1 -colorspace bt709 -color_primaries bt709 -color_trc bt709 -color_range tv -an -map_metadata -1 -fflags +bitexact -flags:v +bitexact -movflags +faststart assets/rain.mp4
  ```

- Played in the same Chromium, each frame seeked at its centre and drawn to a canvas: the brightest pixel is L 0.0153, first in frame 0. The table gives this one, as a browser shows it.
- Decoded by ffmpeg as BT.709 limited range: the brightest pixel is L 0.0146, first in frame 241.
- Both are within the cap the table states.
<!-- rain-build:end -->

## If it isn't selected

The first install selects Matrix unless something gets there first: the
theme or its settings changed while it installed, it was turned off or
removed during the install, or selecting it failed. Then the current
selection is kept. Its section under Settings → Plugins says what happened,
and you can choose either palette in Settings → Appearance at any time.

## Checks

`npm install`, then `npx vitest run`: the GenUI Next template's author checks
(`template.test.ts`) and this theme's own (`matrix.test.ts`: contrast, the
rain's container and colour tags, no remote assets, each file's bytes and
SHA-256 against the table below). `npx tsc` type-checks the package.

`contract/` and `shared/` are copied from GenUI Next; don't edit them.
`VENDORED.json` records their hashes, and the checks fail if they change.

## Assets

Every file under `assets/` is listed here with its licence and source. The
fonts are unmodified from the upstream release zip, renamed without the
brackets in their names.

| File | What | Licence | Source |
| --- | --- | --- | --- |
| `assets/rain.mp4` | Code rain, 1920×1080, 24 fps, 288 frames, 12 s, H.264 High, BT.709 limited range, no audio; cap L 0.0170, peak L 0.0153 first at frame 0; 1080896 bytes, SHA-256 `afae7751a13867f8d0cac546dc1df24ed24aed6e5a53bafd93990c275c1eaabe` | CC0-1.0 | Original work, generated by `tools/rain/` (see "The rain") |
| `assets/fonts/JetBrainsMono-Variable.ttf` | JetBrains Mono variable TrueType, upright, weights 100–800; 303144 bytes, SHA-256 `662a196d58f1183bf2d77428b6d5283fe3f45161ab021bea4036bc98e5cac016` | OFL-1.1 (`licenses/OFL-JetBrainsMono.txt`) | JetBrains Mono 2.304 release, `fonts/variable/JetBrainsMono[wght].ttf` in <https://github.com/JetBrains/JetBrainsMono/releases/download/v2.304/JetBrainsMono-2.304.zip> (zip SHA-256 `6f6376c6ed2960ea8a963cd7387ec9d76e3f629125bc33d1fdcd7eb7012f7bbf`) |
| `assets/fonts/JetBrainsMono-Variable-Italic.ttf` | JetBrains Mono variable TrueType, italic, weights 100–800; 308888 bytes, SHA-256 `f115aaa12113718c02ce72864fe6823b87241bc23d3e44cf1220155f861063f2` | OFL-1.1 (`licenses/OFL-JetBrainsMono.txt`) | JetBrains Mono 2.304 release, `fonts/variable/JetBrainsMono-Italic[wght].ttf` in the same zip |

The fonts' licence text is `licenses/OFL-JetBrainsMono.txt`, which is
`OFL.txt` from the JetBrains Mono 2.304 zip (OFL-1.1).
