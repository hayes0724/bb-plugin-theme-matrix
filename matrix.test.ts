// Matrix's own checks, beside the template's author checks: every text colour stays legible on
// every surface in both BB modes of both palettes, the palette is the same in both modes, no preset
// loads anything remotely, every listed asset is the file the README's table describes (bytes and
// SHA-256), and the rain is the clip the README describes: its container, size, colour tags,
// duration, frame count and brightness cap.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const read = (rel: string) => readFileSync(join(here, rel));
const manifest = JSON.parse(read("package.json").toString("utf8"));
const readme = read("README.md").toString("utf8");
const presetFiles = readdirSync(join(here, "presets")).filter((name) => name.endsWith(".json"));

/** The custom properties of each block (`:root, .light` and `.dark`) of a palette's CSS. */
export function blocks(css: string): Map<string, Map<string, string>> {
  const out = new Map<string, Map<string, string>>();
  const text = css.replace(/\/\*[\s\S]*?\*\//g, "");
  for (const [, selector, body] of text.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
    const vars = new Map<string, string>();
    for (const [, name, value] of body!.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) vars.set(name!, value!.trim());
    out.set(selector!.replace(/\s+/g, " ").trim(), vars);
  }
  return out;
}

const channel = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

/** WCAG 2 relative luminance of a `#rrggbb` colour. */
export function luminance(hex: string): number {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!match) throw new Error(`${hex} is not a #rrggbb colour`);
  const [r, g, b] = match.slice(1).map((part) => channel(parseInt(part, 16) / 255));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

/** WCAG 2 contrast ratio of two `#rrggbb` colours. */
export function contrast(a: string, b: string): number {
  const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (light! + 0.05) / (dark! + 0.05);
}

/** Every `url` key anywhere in a JSON value. */
function urls(value: unknown, path = "$"): string[] {
  if (Array.isArray(value)) return value.flatMap((item, index) => urls(item, `${path}[${index}]`));
  if (value && typeof value === "object")
    return Object.entries(value).flatMap(([key, item]) => [...(key === "url" ? [`${path}.${key}`] : []), ...urls(item, `${path}.${key}`)]);
  return [];
}

/** README asset rows that record a size and digest: file → { bytes, sha256 }. */
export function digestRows(text: string): Map<string, { bytes: number; sha256: string }> {
  const rows = new Map<string, { bytes: number; sha256: string }>();
  for (const line of text.split("\n")) {
    const match = /^\| `(assets\/[^`]+)` \| [^|]*?(\d+) bytes, SHA-256 `([0-9a-f]{64})`[^|]*\|/.exec(line);
    if (match) rows.set(match[1]!, { bytes: Number(match[2]), sha256: match[3]! });
  }
  return rows;
}

const SURFACES_UNDER_TEXT = ["--canvas", "--card", "--secondary", "--muted"] as const;
const TEXT_ROLES = ["--ink", "--muted-foreground", "--subtle-foreground", "--readback-foreground"] as const;
/** BB's status and diff colours drawn as text, legible on the canvas. */
const STATUS_TEXT = ["--warning-text", "--destructive-text", "--success-foreground", "--diff-added", "--diff-removed", "--pr-merged"] as const;
/** BB's status fills (icons, dots, badges): at least 3:1 on the canvas. */
const STATUS_FILLS = ["--warning", "--destructive", "--success", "--attention", "--timeline-accent"] as const;
/** Text on a status fill: [foreground, fill]. */
const ON_FILLS = [["--destructive-foreground", "--destructive"], ["--attention-foreground", "--attention"]] as const;
/** The terminal's colours held legible as text on the canvas (not black, 0 and 8). */
const ANSI_TEXT = [1, 2, 3, 4, 5, 6, 7, 9, 10, 11, 12, 13, 14, 15] as const;
/**
 * BB's tokens whose light value assumes a light canvas (its mixes of ink into canvas, its
 * shadows): every block sets each, so BB's light recipe never reaches the dark palette.
 */
const SURFACES = ["--accent", "--secondary", "--muted", "--border", "--border-hairline", "--border-seam", "--input", "--sidebar", "--sidebar-accent", "--sidebar-border", "--sidebar-search-match", "--state-hover", "--state-active", "--pill-surface", "--pill-surface-selected", "--pill-surface-selected-border", "--pill-shadow", "--shadow-color", "--shadow-opacity", "--shadow-2xs", "--shadow-xs", "--shadow-sm", "--shadow", "--shadow-md", "--shadow-lg", "--shadow-xl", "--shadow-2xl", "--shadow-lift", "--surface-selected", "--surface-attention", "--surface-destructive", "--surface-destructive-border"] as const;

/**
 * Text BB dims, and the same text's ratio under BB's own dark palette (oklch(78% 0 0) muted,
 * oklch(68% 0 0) subtle on oklch(19.5% 0 0)): a dimmed role holds at least that (parity), since no
 * palette brings dimmed text to 4.5:1.
 */
const DIMMED = [
  { role: "--muted-foreground", alpha: 0.4, bb: 2.48, where: "Provisioned thread" },
  { role: "--subtle-foreground", alpha: 0.75, bb: 4.09, where: "Recent" },
] as const;

/** `#rrggbb` at `alpha` over `under`, as `#rrggbb`. */
function over(hex: string, alpha: number, under: string): string {
  const rgb = (h: string) => [1, 3, 5].map((at) => parseInt(h.slice(at, at + 2), 16));
  const [top, bottom] = [rgb(hex), rgb(under)];
  return `#${top.map((value, c) => Math.round(alpha * value + (1 - alpha) * bottom[c]!).toString(16).padStart(2, "0")).join("")}`;
}

/** Each block's `color-scheme` (a plain property, not a custom one). */
function colorSchemes(css: string): Map<string, string | null> {
  const out = new Map<string, string | null>();
  const text = css.replace(/\/\*[\s\S]*?\*\//g, "");
  for (const [, selector, body] of text.matchAll(/([^{}]+)\{([^}]*)\}/g)) out.set(selector!.replace(/\s+/g, " ").trim(), /(?:^|[;\s])color-scheme\s*:\s*([^;]+);/.exec(body!)?.[1]!.trim() ?? null);
  return out;
}

describe("Matrix palettes", () => {
  for (const theme of manifest.bb.themes as { id: string; css: string }[]) {
    const css = read(theme.css).toString("utf8");
    const found = blocks(css);

    it(`${theme.id} is always dark: BB light and BB dark get the same colours`, () => {
      expect([...found.keys()]).toEqual([":root, .light", ".dark"]);
      expect(found.get(":root, .light")).toEqual(found.get(".dark"));
      expect(found.get(".dark")!.get("--canvas")).toBe("#030b06");
    });

    for (const [selector, vars] of found) {
      const hex = (name: string) => {
        const value = vars.get(name);
        expect(value, `${name} is set in the block`).toMatch(/^#[0-9a-f]{6}$/i);
        return value!;
      };

      it(`${theme.id} ${selector}: every text colour is explicit and over 4.5:1 on every surface it sits on`, () => {
        for (const surface of SURFACES_UNDER_TEXT) {
          for (const role of TEXT_ROLES) expect(contrast(hex(role), hex(surface)), `${role} on ${surface}`).toBeGreaterThanOrEqual(4.5);
        }
        expect(contrast(hex("--ink"), hex("--canvas")), "ink is not glaring").toBeLessThan(12);
        expect(contrast(hex("--primary-foreground"), hex("--primary")), "text on primary").toBeGreaterThanOrEqual(4.5);
      });

      it(`${theme.id} ${selector}: status, diff and terminal colours are legible on the canvas`, () => {
        const canvas = hex("--canvas");
        for (const role of STATUS_TEXT) expect(contrast(hex(role), canvas), `${role} on ${canvas}`).toBeGreaterThanOrEqual(4.5);
        for (const role of STATUS_FILLS) expect(contrast(hex(role), canvas), `${role} on ${canvas}`).toBeGreaterThanOrEqual(3);
        for (const [foreground, fill] of ON_FILLS) expect(contrast(hex(foreground), hex(fill)), `${foreground} on ${fill}`).toBeGreaterThanOrEqual(4.5);
        // A colour as text on the canvas: all but black (0, 8), which a program asks for knowingly.
        for (const n of ANSI_TEXT) expect(contrast(hex(`--ansi-${n}`), canvas), `--ansi-${n} on ${canvas}`).toBeGreaterThanOrEqual(4.5);
        // A colour as a cell's background: BB draws that cell's text in --ansi-bg-fg-N, black included.
        for (let n = 0; n < 16; n++) expect(contrast(hex(`--ansi-bg-fg-${n}`), hex(`--ansi-${n}`)), `--ansi-bg-fg-${n} on --ansi-${n}`).toBeGreaterThanOrEqual(4.5);
      });

      it(`${theme.id} ${selector}: text BB dims is as legible as under BB's own dark palette`, () => {
        const canvas = hex("--canvas");
        for (const { role, alpha, bb, where } of DIMMED) {
          const ratio = contrast(over(hex(role), alpha, canvas), canvas);
          expect(Math.round(ratio * 100) / 100, `${role} at ${alpha} (${where}) on ${canvas}`).toBeGreaterThanOrEqual(bb);
        }
      });

      it(`${theme.id} ${selector}: native controls and scrollbars are dark (color-scheme)`, () => {
        expect(colorSchemes(css).get(selector)).toBe("dark");
      });

      it(`${theme.id} ${selector}: quieter roles stay quieter than ink, in BB's order`, () => {
        const ratio = (role: string) => contrast(hex(role), hex("--canvas"));
        expect(ratio("--ink")).toBeGreaterThan(ratio("--muted-foreground"));
        expect(ratio("--muted-foreground")).toBeGreaterThan(ratio("--readback-foreground"));
        expect(ratio("--readback-foreground")).toBeGreaterThan(ratio("--subtle-foreground"));
      });

      it(`${theme.id} ${selector}: BB's dark surfaces and shadows, not its light recipe`, () => {
        expect(SURFACES.filter((name) => !vars.has(name)), "surface tokens the block leaves to BB").toEqual([]);
      });
    }
  }

  it("Matrix Plain has exactly Matrix's colours", () => {
    const [matrix, plain] = ["matrix", "matrix-plain"].map((id) => {
      const theme = (manifest.bb.themes as { id: string; css: string }[]).find((entry) => entry.id === id)!;
      return blocks(read(theme.css).toString("utf8"));
    });
    expect(plain).toEqual(matrix);
  });
});

describe("Matrix preset and assets", () => {
  it("first install selects a palette that has a preset", () => {
    expect(manifest.genuiNext.firstInstall).toBe("matrix");
    expect(presetFiles).toContain(`${manifest.genuiNext.firstInstall}.json`);
  });

  for (const name of presetFiles) {
    it(`presets/${name} loads nothing by URL`, () => {
      expect(urls(JSON.parse(read(join("presets", name)).toString("utf8")))).toEqual([]);
    });
  }

  it("lists a size and SHA-256 for every file a preset names", () => {
    const rows = digestRows(readme);
    const files = presetFiles.flatMap((name) => {
      const preset = JSON.parse(read(join("presets", name)).toString("utf8"));
      const fonts = ((preset.fonts ?? []) as { files?: { file?: string }[] }[]).flatMap((family) => (family.files ?? []).map((entry) => entry.file!));
      return [...(preset.clip?.file ? [preset.clip.file as string] : []), ...fonts].map((file) => file.replace(/^\.\//, ""));
    });
    expect(files).toContain("assets/rain.mp4");
    for (const file of files) expect(rows.has(file), `${file} has a digest row`).toBe(true);
  });

  it("ships only images, video and fonts under assets/, as the catalog validator requires; the fonts' licence text is in licenses/", () => {
    const walk = (dir: string): string[] =>
      readdirSync(join(here, dir), { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? walk(join(dir, entry.name)) : [join(dir, entry.name)]));
    expect(walk("assets").filter((file) => !/\.(?:svg|png|jpe?g|webp|webm|mp4|woff2?|ttf|otf)$/.test(file))).toEqual([]);
    const text = "licenses/OFL-JetBrainsMono.txt";
    expect(read(text).toString("utf8"), text).toContain("SIL OPEN FONT LICENSE Version 1.1");
    expect(readme, `the README names ${text}`).toContain(`\`${text}\``);
    expect(read("NOTICE").toString("utf8"), `NOTICE names ${text}`).toContain(text);
  });

  for (const [file, row] of digestRows(readme)) {
    it(`${file} is the file the README describes`, () => {
      const bytes = read(file);
      expect(bytes.length).toBe(row.bytes);
      expect(createHash("sha256").update(bytes).digest("hex")).toBe(row.sha256);
      if (file.endsWith(".ttf")) expect(bytes.subarray(0, 4).toString("hex"), "TrueType").toBe("00010000");
    });
  }
});

// ---- The rain's MP4 ------------------------------------------------------------------------------

type Box = { type: string; start: number; end: number; body: number };
const CONTAINERS = new Set(["moov", "trak", "mdia", "minf", "stbl", "edts", "dinf", "udta"]);

/** The boxes in `bytes[from, to)`, descending into containers, stsd and the avc1 sample entry. */
export function boxes(bytes: Buffer, from = 0, to = bytes.length): Box[] {
  const out: Box[] = [];
  for (let at = from; at + 8 <= to; ) {
    let size = bytes.readUInt32BE(at);
    const type = bytes.toString("latin1", at + 4, at + 8);
    let body = at + 8;
    if (size === 1) { size = Number(bytes.readBigUInt64BE(at + 8)); body = at + 16; }
    if (size === 0) size = to - at;
    if (size < 8 || at + size > to) throw new Error(`a ${type} box at ${at} runs past its parent`);
    const box = { type, start: at, end: at + size, body };
    out.push(box);
    if (CONTAINERS.has(type)) out.push(...boxes(bytes, body, box.end));
    // stsd: version/flags and an entry count, then the sample entries.
    if (type === "stsd") out.push(...boxes(bytes, body + 8, box.end));
    // A visual sample entry's 78 bytes of fields, then its own boxes (avcC, colr, pasp…).
    if (type === "avc1") out.push(...boxes(bytes, body + 78, box.end));
    at += size;
  }
  return out;
}

describe("the rain", () => {
  const clip = read("assets/rain.mp4");
  const all = boxes(clip);
  const one = (type: string) => {
    const found = all.filter((box) => box.type === type);
    expect(found.map((box) => box.type), `exactly one ${type}`).toEqual([type]);
    return found[0]!;
  };

  it("is an MP4 whose index comes before its data (faststart)", () => {
    const ftyp = all[0]!;
    expect(ftyp.type).toBe("ftyp");
    expect(["isom", "mp42", "mp41"]).toContain(clip.toString("latin1", ftyp.body, ftyp.body + 4));
    expect(one("moov").start).toBeLessThan(one("mdat").start);
  });

  it("has one video track and no audio", () => {
    const handlers = all.filter((box) => box.type === "hdlr").map((box) => clip.toString("latin1", box.body + 8, box.body + 12));
    expect(handlers).toEqual(["vide"]);
  });

  it("is 1920×1080 H.264 in the track header and the sample entry", () => {
    const tkhd = one("tkhd");
    const version = clip[tkhd.body]!;
    const sizeAt = tkhd.body + (version === 1 ? 88 : 76);
    expect([clip.readUInt32BE(sizeAt) / 65536, clip.readUInt32BE(sizeAt + 4) / 65536]).toEqual([1920, 1080]);
    const avc1 = one("avc1");
    expect([clip.readUInt16BE(avc1.body + 24), clip.readUInt16BE(avc1.body + 26)]).toEqual([1920, 1080]);
    one("avcC");
  });

  it("is tagged BT.709, limited range (colr nclx: primaries 1, transfer 1, matrix 1, full range 0)", () => {
    const colr = one("colr");
    expect(clip.toString("latin1", colr.body, colr.body + 4)).toBe("nclx");
    expect([clip.readUInt16BE(colr.body + 4), clip.readUInt16BE(colr.body + 6), clip.readUInt16BE(colr.body + 8), clip[colr.body + 10]! >> 7]).toEqual([1, 1, 1, 0]);
  });

  it("is 12 s of 288 frames at 24 fps", () => {
    const mdhd = one("mdhd");
    const v1 = clip[mdhd.body] === 1;
    const timescale = clip.readUInt32BE(mdhd.body + (v1 ? 20 : 12));
    const duration = v1 ? Number(clip.readBigUInt64BE(mdhd.body + 24)) : clip.readUInt32BE(mdhd.body + 16);
    expect(duration / timescale).toBe(12);
    const stsz = one("stsz");
    expect(clip.readUInt32BE(stsz.body + 8), "frames").toBe(288);
  });

  it("the README states its brightness: one cap, at most L 0.0184, and the peak under it", () => {
    const row = readme.split("\n").find((line) => line.startsWith("| `assets/rain.mp4` |"))!;
    const facts = /cap L (\d\.\d+), peak L (\d\.\d+) first at frame (\d+)/.exec(row);
    expect(facts, "cap L <n>, peak L <n> first at frame <i>").not.toBeNull();
    const [cap, peak, frame] = [Number(facts![1]), Number(facts![2]), Number(facts![3])];
    // 0.0184: the most the subtlest text tolerates at 4.5:1 on the backdrop.
    expect(cap).toBeLessThanOrEqual(0.0184);
    const subtle = blocks(read("themes/matrix.css").toString("utf8")).get(".dark")!.get("--subtle-foreground")!;
    expect((luminance(subtle) + 0.05) / (cap + 0.05), "subtle text over a backdrop at the cap").toBeGreaterThanOrEqual(4.5);
    expect(peak).toBeLessThanOrEqual(cap);
    expect(frame).toBeLessThan(288);
    expect(row).toMatch(/1920×1080, 24 fps, 288 frames/);
  });

  it("the README gives the cap and the peak once, in that row only, so a reader can't pick up another figure", () => {
    expect([...readme.matchAll(/\bcap L \d/g)].length, "\"cap L <n>\" in the README").toBe(1);
    expect([...readme.matchAll(/\bpeak L \d+(?:\.\d+)? first at frame \d/g)].length, "\"peak L <n> first at frame <i>\" in the README").toBe(1);
  });
});

// The listing: bb.description is what BB's marketplace shows (and the catalog entry must equal it). It is
// plain text with no links, so it names what the package needs and every licensed asset in words; the full
// credits, with links, are in the README and NOTICE.
describe("the listing", () => {
  const listing: string = manifest.bb.description;
  it("names the BB it needs, as engines.bb says", () => {
    const bb = /^>=(\d+\.\d+(?:\.\d+)?)$/.exec(manifest.engines.bb)?.[1];
    expect(bb, "engines.bb is a >= range").toBeDefined();
    expect(listing).toContain(`Requires BB ${bb} or later.`);
  });
  it("names each licensed asset: the rain under CC0 1.0 and the font under the SIL OFL 1.1", () => {
    for (const words of ["The original code rain is released under CC0 1.0.", "JetBrains Mono uses the SIL Open Font License 1.1."]) expect(listing).toContain(words);
  });
});
