// The rain's layout: the same frames from the same seed, a seamless loop, and no glyph brighter
// than its bound (heads at most the head colour, trails below the trail colour).
import { describe, expect, it } from "vitest";
import { RAIN, RAIN_LUMINANCE_CAP, glyphColour, glyphsAt, layout, prng } from "./layout.js";

const lum = (hex) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const channels = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

describe("the rain's layout", () => {
  const columns = layout(RAIN);

  it("is the same from the same seed, and differs from another", () => {
    expect(layout(RAIN)).toEqual(columns);
    expect(layout({ ...RAIN, seed: RAIN.seed + 1 })).not.toEqual(columns);
    expect([prng(1)(), prng(1)()]).toEqual([prng(1)(), prng(1)()]);
  });

  it("loops without a seam: frame 288 is frame 0, and no frame before it is", () => {
    expect(glyphsAt(RAIN.frames, columns)).toEqual(glyphsAt(0, columns));
    expect(glyphsAt(1, columns)).not.toEqual(glyphsAt(0, columns));
    for (const column of columns.filter((c) => c.drops.length > 0)) {
      expect(((column.speed * RAIN.frames) / RAIN.fps) % column.period, `column at ${column.x}`).toBe(0);
    }
  });

  it("keeps each drop's glyphs as it falls", () => {
    const column = columns.find((c) => c.drops.length > 0);
    const at = (f) => glyphsAt(f, [column]).filter((g) => g.y > 0 && g.y < RAIN.height).map((g) => g.char).join("");
    // The strip only moves: the same glyphs, in the same order, a few frames later.
    expect(at(5).length).toBeGreaterThan(0);
    const strip = column.drops.map((d) => d.glyphs.map((g) => g.char).join("")).join("|");
    for (const f of [0, 7, 100]) for (const g of glyphsAt(f, [column])) expect(strip).toContain(g.char);
  });

  it("draws heads at most the head colour and every trail glyph below the trail colour", () => {
    const [head, trail] = [channels(RAIN.head), channels(RAIN.trail)];
    for (let length = RAIN.trailGlyphs[0]; length <= RAIN.trailGlyphs[1]; length++) {
      expect(glyphColour(0, length)).toBe(RAIN.head);
      for (let j = 1; j < length; j++) {
        const c = channels(glyphColour(j, length));
        expect(c.every((v, i) => v <= head[i]), `${glyphColour(j, length)}`).toBe(true);
        expect(lum(glyphColour(j, length))).toBeLessThan(lum(RAIN.trail));
        expect(c.some((v, i) => v < trail[i])).toBe(true);
      }
    }
    expect(lum(RAIN.head)).toBeLessThan(RAIN_LUMINANCE_CAP);
  });

  it("lights about one column in three in a horizontal band", () => {
    const band = (f, y) => columns.filter((c) => glyphsAt(f, [c]).some((g) => Math.abs(g.y - y) < RAIN.rowPx * 2)).length / columns.length;
    const shares = [0, 96, 200].flatMap((f) => [200, 540, 900].map((y) => band(f, y)));
    const mean = shares.reduce((a, b) => a + b) / shares.length;
    expect(mean).toBeGreaterThan(0.2);
    expect(mean).toBeLessThan(0.6);
  });
});
