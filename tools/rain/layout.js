// The rain, as data: where every glyph is at frame f, and its colour. The page (rain.html) draws
// exactly this, and the tests check it, so a frame depends only on the seed, the parameters and f.
//
// Each column carries a strip of drops that repeats every `period` rows and scrolls down at
// `speed` rows a second. The period is the distance it scrolls in the clip's 12 s, so frame 288
// is frame 0 again and the loop is seamless. A drop's glyphs never change: they travel with it.

/** Every pixel of every frame is at or under this luminance (WCAG relative luminance). */
export const RAIN_LUMINANCE_CAP = 0.017;

export const RAIN = {
  width: 1920,
  height: 1080,
  fps: 24,
  frames: 288,
  seed: 20261207,
  /** The palette's canvas, so the clip's empty space is the page's own colour. */
  background: "#030b06",
  /** A drop's lowest glyph: at most this colour (L 0.0142). */
  head: "#082511",
  /** The trail: strictly below this colour (L 0.0134), fading toward the tail. */
  trail: "#062412",
  trailStart: 0.92,
  glyphPx: 18,
  rowPx: 24,
  pitchPx: 32,
  /**
   * Rows a second (each speed equally often). A column's strip repeats every speed × 12 rows, so a
   * slower column (2 rows a second, a 24-row strip) would show the same drop twice on screen.
   */
  speeds: [3, 4],
  /** Columns with no drops at all, so the lit columns read as separate streams. */
  emptyShare: 0.2,
  trailGlyphs: [6, 10],
  digits: "0123456789",
  capitals: "ABCDEFHKLMNPRTXZ",
  symbols: "+-=*<>:;/|",
  mix: { digits: 0.7, capitals: 0.22, symbols: 0.08 },
  /** Of capitals and symbols, the share drawn mirrored. */
  mirroredShare: 0.25,
};

/** mulberry32: a small seeded PRNG, the same numbers on every machine. */
export function prng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = (random, items) => items[Math.floor(random() * items.length)];

function glyph(random, p) {
  const roll = random();
  if (roll < p.mix.digits) return { char: pick(random, p.digits), mirrored: false };
  const set = roll < p.mix.digits + p.mix.capitals ? p.capitals : p.symbols;
  return { char: pick(random, set), mirrored: random() < p.mirroredShare };
}

/**
 * The columns: x (the glyph's centre), speed (rows a second), period (rows), and drops, each with
 * its head's row within the period and its glyphs, head first.
 */
export function layout(p = RAIN) {
  const random = prng(p.seed);
  const seconds = p.frames / p.fps;
  const columns = [];
  for (let c = 0; c * p.pitchPx < p.width; c++) {
    const x = c * p.pitchPx + p.pitchPx / 2;
    if (random() < p.emptyShare) {
      columns.push({ x, speed: 0, period: 1, drops: [] });
      continue;
    }
    const speed = pick(random, p.speeds);
    const period = speed * seconds;
    const drops = [];
    // One drop per 24 rows of period, spread so the gaps differ: never two in step.
    const count = Math.max(1, Math.round(period / 24));
    const slot = period / count;
    for (let d = 0; d < count; d++) {
      const length = p.trailGlyphs[0] + Math.floor(random() * (p.trailGlyphs[1] - p.trailGlyphs[0] + 1));
      const head = d * slot + random() * (slot - length);
      drops.push({ head, glyphs: Array.from({ length }, () => glyph(random, p)) });
    }
    columns.push({ x, speed, period, drops });
  }
  return columns;
}

const channels = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const toHex = (rgb) => `#${rgb.map((v) => v.toString(16).padStart(2, "0")).join("")}`;

/**
 * Glyph j of a drop of `length` (0 is the head): the head colour, then the trail fading from
 * `trailStart` of the way to the trail colour toward the background. Each channel is rounded down,
 * so no glyph is brighter than its bound.
 */
export function glyphColour(j, length, p = RAIN) {
  if (j === 0) return p.head;
  const [bg, to] = [channels(p.background), channels(p.trail)];
  const share = p.trailStart * (1 - (j - 1) / length);
  return toHex(bg.map((b, i) => Math.floor(b + share * (to[i] - b))));
}

/** Every glyph on screen at frame f: { x, y (its row's centre, px), char, mirrored, colour }. */
export function glyphsAt(f, columns, p = RAIN) {
  const out = [];
  const rows = p.height / p.rowPx;
  for (const column of columns) {
    const shift = (column.speed * f) / p.fps;
    for (const drop of column.drops) {
      const head = (((drop.head + shift) % column.period) + column.period) % column.period;
      // The strip repeats every period rows: draw each copy that reaches the screen.
      for (let copy = head - column.period * Math.ceil((rows + drop.glyphs.length) / column.period); copy < rows + drop.glyphs.length + column.period; copy += column.period) {
        drop.glyphs.forEach((g, j) => {
          const row = copy - j;
          const y = row * p.rowPx + p.rowPx / 2;
          if (y < -p.rowPx || y > p.height + p.rowPx) return;
          out.push({ x: column.x, y, char: g.char, mirrored: g.mirrored, colour: glyphColour(j, drop.glyphs.length, p) });
        });
      }
    }
  }
  return out;
}
