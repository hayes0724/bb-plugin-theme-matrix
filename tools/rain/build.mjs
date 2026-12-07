// Builds assets/rain.mp4 (dev only; never imported by the package).
//
//   CHROME=<chromium or chrome binary> FFMPEG=<ffmpeg binary> node tools/rain/build.mjs [--samples <dir>]
//
// 1. A headless Chromium draws all 288 frames from the seed (rain.html, layout.js) and saves each as
//    PNG. Frame 288 must equal frame 0, or the loop has a seam.
// 2. ffmpeg encodes them: H.264 High, yuv420p, BT.709 limited range, tagged as such (colr nclx),
//    one thread, no audio, faststart.
// 3. The MP4 is decoded twice: by ffmpeg as a player does (BT.709, limited range), and by the same
//    headless Chromium, each frame seeked at its centre and drawn to a canvas, as a page shows it.
//    Every pixel of every frame must be at or under RAIN_LUMINANCE_CAP in both. Chromium's peak and
//    the first frame that reaches it go in the README's row, since that is what a browser shows;
//    ffmpeg's are recorded beside them.
// 4. The README's asset row and build record are rewritten with what shipped.
// With --samples, the brightest and a typical frame at 1400 and 600 px (cropped as `fit: cover`
// crops them) and a 4 s clip across the loop's seam are written there, as is and brightened.
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, extname, join, normalize, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";
import { RAIN, RAIN_LUMINANCE_CAP } from "./layout.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const CLIP = "assets/rain.mp4";
/**
 * Near-lossless, and no psychovisual sharpening or adaptive quantisation: those add ringing that lifts
 * the brightest pixels (at CRF 18 with x264's defaults the peak rose from L 0.0142 drawn to 0.0168;
 * here it is about 0.0146). The clip stays far under 8 MiB because the frames are mostly empty.
 */
const CRF = 8;
const args = process.argv.slice(2);
const samples = args.includes("--samples") ? args[args.indexOf("--samples") + 1] : null;
/** --keep <dir>: render the frames there and keep them (for tuning the encode). */
const keep = args.includes("--keep") ? args[args.indexOf("--keep") + 1] : null;

function need(name) {
  const value = process.env[name];
  if (!value || !existsSync(value)) throw new Error(`set ${name} to the ${name === "CHROME" ? "Chromium or Chrome" : "ffmpeg"} binary to use`);
  return value;
}
const CHROME = need("CHROME");
const FFMPEG = need("FFMPEG");

function run(bin, argv) {
  const result = spawnSync(bin, argv, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  if (result.status !== 0) throw new Error(`${bin} ${argv.join(" ")}\n${result.stderr}`);
  return result;
}

/** Serves assets/fonts/, tools/rain/ and the clip only, for the page, its font and the scan. */
function serve() {
  const types = { ".html": "text/html", ".js": "text/javascript", ".ttf": "font/ttf", ".mp4": "video/mp4" };
  const server = createServer((request, response) => {
    const path = normalize(decodeURIComponent(new URL(request.url, "http://x").pathname)).replace(/^\/+/, "");
    const allowed = (path === normalize(CLIP) || [`assets${sep}fonts${sep}`, `tools${sep}rain${sep}`].some((prefix) => path.startsWith(prefix))) && !relative(root, join(root, path)).startsWith("..");
    if (!allowed || !existsSync(join(root, path))) return void response.writeHead(404).end();
    const type = types[extname(path)] ?? "application/octet-stream";
    // A video seeks with ranged requests.
    const size = statSync(join(root, path)).size;
    const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range ?? "");
    if (range) {
      const start = Number(range[1]);
      const end = range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
      response.writeHead(206, { "content-type": type, "accept-ranges": "bytes", "content-range": `bytes ${start}-${end}/${size}`, "content-length": end - start + 1 });
      return void createReadStream(join(root, path), { start, end }).pipe(response);
    }
    response.writeHead(200, { "content-type": type, "accept-ranges": "bytes", "content-length": size });
    createReadStream(join(root, path)).pipe(response);
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

async function renderFrames(dir) {
  const server = await serve();
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(`http://127.0.0.1:${server.address().port}/tools/rain/rain.html`);
    await page.waitForFunction(() => window.ready !== undefined, { timeout: 30_000 });
    if ((await page.evaluate(() => window.ready)) !== true) throw new Error("JetBrains Mono did not load");
    const version = await browser.version();
    const png = (f) => page.evaluate((frame) => window.drawFrame(frame), f);
    let first = null;
    for (let f = 0; f < RAIN.frames; f++) {
      const url = await png(f);
      if (f === 0) first = url;
      writeFileSync(join(dir, `frame-${String(f).padStart(3, "0")}.png`), Buffer.from(url.split(",")[1], "base64"));
    }
    if ((await png(RAIN.frames)) !== first) throw new Error(`frame ${RAIN.frames} differs from frame 0: the loop has a seam`);
    return version;
  } finally {
    await browser.close();
    server.close();
  }
}

const ENCODE = [
  "-hide_banner", "-loglevel", "error", "-y",
  "-framerate", String(RAIN.fps), "-i", "<frames>/frame-%03d.png",
  "-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p",
  "-c:v", "libx264", "-profile:v", "high", "-preset", "slow", "-crf", String(CRF), "-x264-params", "psy-rd=0.0:aq-mode=0", "-g", String(RAIN.fps * 2), "-threads", "1",
  "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv",
  "-an", "-map_metadata", "-1", "-fflags", "+bitexact", "-flags:v", "+bitexact", "-movflags", "+faststart",
  "<out>",
];

const lut = Array.from({ length: 256 }, (_, c) => {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
});

/** Decodes the clip as a player does (BT.709, limited range) and measures each frame's brightest pixel. */
function decodeMaxima(file) {
  const frameBytes = RAIN.width * RAIN.height * 3;
  return new Promise((resolve, reject) => {
    const child = spawn(FFMPEG, ["-hide_banner", "-loglevel", "error", "-i", file, "-vf", "scale=in_color_matrix=bt709:in_range=tv,format=rgb24", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]);
    const maxima = [];
    let pending = Buffer.alloc(0);
    child.stdout.on("data", (chunk) => {
      pending = Buffer.concat([pending, chunk]);
      while (pending.length >= frameBytes) {
        const frame = pending.subarray(0, frameBytes);
        let max = 0;
        let at = 0;
        for (let p = 0; p < frameBytes; p += 3) {
          const l = 0.2126 * lut[frame[p]] + 0.7152 * lut[frame[p + 1]] + 0.0722 * lut[frame[p + 2]];
          if (l > max) { max = l; at = p / 3; }
        }
        maxima.push({ max, x: at % RAIN.width, y: Math.floor(at / RAIN.width) });
        pending = pending.subarray(frameBytes);
      }
    });
    let errors = "";
    child.stderr.on("data", (chunk) => (errors += chunk));
    child.on("close", (code) => (code === 0 ? resolve(maxima) : reject(new Error(`decode failed: ${errors}`))));
  });
}

/**
 * In the browser: frames `from` to `to` (exclusive) of the clip, each seeked at its centre on a
 * video of its own and drawn to a canvas at the clip's size, as { max, x, y }: the brightest pixel
 * in WCAG relative luminance and where it first is.
 */
async function pageMaxima({ src, fps, from, to }) {
  const lut = Array.from({ length: 256 }, (_, c) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  const video = document.createElement("video");
  const once = (name) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`no ${name} event within 10 s`)), 10_000);
    video.addEventListener(name, () => { clearTimeout(timer); resolve(); }, { once: true });
  });
  video.muted = true;
  video.preload = "auto";
  const loaded = once("loadeddata");
  video.src = src;
  await loaded;
  const canvas = document.createElement("canvas");
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  const out = [];
  for (let f = from; f < to; f++) {
    const seeked = once("seeked");
    video.currentTime = (f + 0.5) / fps;
    await seeked;
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    let max = -1;
    let at = 0;
    for (let p = 0; p < data.length; p += 4) {
      const l = 0.2126 * lut[data[p]] + 0.7152 * lut[data[p + 1]] + 0.0722 * lut[data[p + 2]];
      if (l > max) { max = l; at = p / 4; }
    }
    out.push({ max, x: at % canvas.width, y: Math.floor(at / canvas.width) });
  }
  video.removeAttribute("src");
  video.load();
  return { width: canvas.width, height: canvas.height, maxima: out };
}

/** Plays the clip in the headless Chromium and measures each frame's brightest pixel. */
async function browserMaxima() {
  const server = await serve();
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true });
  try {
    const page = await browser.newPage();
    const base = `http://127.0.0.1:${server.address().port}`;
    await page.goto(`${base}/tools/rain/rain.html`);
    const maxima = [];
    // 48 frames a call, so no single call nears the protocol's timeout.
    for (let from = 0; from < RAIN.frames; from += 48) {
      const batch = await page.evaluate(pageMaxima, { src: `${base}/${CLIP}`, fps: RAIN.fps, from, to: Math.min(from + 48, RAIN.frames) });
      if (batch.width !== RAIN.width || batch.height !== RAIN.height) throw new Error(`the browser decoded ${batch.width}×${batch.height}, not ${RAIN.width}×${RAIN.height}`);
      maxima.push(...batch.maxima);
    }
    return maxima;
  } finally {
    await browser.close();
    server.close();
  }
}

/** The peak, the first frame that reaches it, and a frame of median brightness. */
function summarise(maxima) {
  const peak = Math.max(...maxima.map((m) => m.max));
  const sorted = maxima.map((m, f) => [m.max, f]).sort((a, b) => a[0] - b[0]);
  return { peak, peakFrame: maxima.findIndex((m) => m.max === peak), typical: sorted[Math.floor(sorted.length / 2)][1] };
}

function writeSamples(dir, clip, brightest, typical) {
  mkdirSync(dir, { recursive: true });
  const bright = "lutrgb=r=val*8:g=val*8:b=val*8";
  for (const [name, frame] of [["brightest", brightest], ["typical", typical]]) {
    for (const width of [1400, 600]) {
      // fit: cover into width×900: scale to 1600×900, crop the middle.
      const crop = `scale=in_color_matrix=bt709:in_range=tv:w=1600:h=900,crop=${width}:900`;
      for (const [suffix, extra] of [["", ""], ["-x8", `,${bright}`]]) {
        run(FFMPEG, ["-hide_banner", "-loglevel", "error", "-y", "-i", clip, "-vf", `select=eq(n\\,${frame}),${crop}${extra}`, "-frames:v", "1", "-update", "1", join(dir, `${name}-frame-${frame}-${width}${suffix}.png`)]);
      }
    }
  }
  // Frames 240–287 then 0–47: the seam is at 2 s.
  for (const [suffix, extra] of [["", ""], ["-x8", `,${bright}`]]) {
    run(FFMPEG, ["-hide_banner", "-loglevel", "error", "-y", "-stream_loop", "1", "-i", clip, "-vf", `trim=start_frame=240:end_frame=336,setpts=PTS-STARTPTS${extra}`, "-c:v", "libx264", "-crf", "12", "-pix_fmt", "yuv420p", "-an", join(dir, `seam-240-to-47${suffix}.mp4`)]);
  }
}

function sh(command) {
  return spawnSync("git", command, { cwd: root, encoding: "utf8" }).stdout.trim();
}

const frames = keep ?? mkdtempSync(join(tmpdir(), "rain-frames-"));
mkdirSync(frames, { recursive: true });
try {
  const chrome = await renderFrames(frames);
  const out = join(root, CLIP);
  run(FFMPEG, ENCODE.map((a) => a.replace("<frames>", frames).replace("<out>", out)));
  const decoded = { ffmpeg: await decodeMaxima(out), browser: await browserMaxima() };
  for (const [by, maxima] of Object.entries(decoded)) {
    if (maxima.length !== RAIN.frames) throw new Error(`${by} decoded ${maxima.length} frames, not ${RAIN.frames}`);
    const over = maxima.map((m, f) => ({ ...m, f })).filter((m) => m.max > RAIN_LUMINANCE_CAP);
    if (over.length > 0) throw new Error(`${by}: over the cap L ${RAIN_LUMINANCE_CAP}: ${over.map((m) => `frame ${m.f} at ${m.x},${m.y} (L ${m.max.toFixed(4)})`).join("; ")}`);
  }
  const { peak, peakFrame, typical } = summarise(decoded.browser);
  const decodedByFfmpeg = summarise(decoded.ffmpeg);
  const bytes = readFileSync(out);
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  if (bytes.length > 8 * 1024 * 1024) throw new Error(`${CLIP} is ${bytes.length} bytes, over 8 MiB`);
  const ffmpegVersion = run(FFMPEG, ["-hide_banner", "-version"]).stdout.split("\n")[0].replace(/\s+Copyright.*$/, "");
  const generator = sh(["log", "-1", "--format=%h", "--", "tools/rain"]) || "uncommitted";
  const dirty = sh(["status", "--porcelain", "--", "tools/rain"]) !== "";

  const cap = RAIN_LUMINANCE_CAP.toFixed(4);
  const row = `| \`${CLIP}\` | Code rain, ${RAIN.width}×${RAIN.height}, ${RAIN.fps} fps, ${RAIN.frames} frames, ${RAIN.frames / RAIN.fps} s, H.264 High, BT.709 limited range, no audio; cap L ${cap}, peak L ${peak.toFixed(4)} first at frame ${peakFrame}; ${bytes.length} bytes, SHA-256 \`${sha256}\` | CC0-1.0 | Original work, generated by \`tools/rain/\` (see "The rain") |`;
  const record = [
    "<!-- rain-build:start -->",
    `- Generator: \`tools/rain/\` at ${generator === "uncommitted" ? "a commit not yet made" : `commit ${generator}`}${dirty ? ", with uncommitted changes" : ""}; seed ${RAIN.seed}.`,
    `- Layout: ${RAIN.width}×${RAIN.height}, ${RAIN.fps} fps, ${RAIN.frames} frames. Glyphs ${RAIN.glyphPx} px on ${RAIN.rowPx} px rows, columns ${RAIN.pitchPx} px apart, ${Math.round(RAIN.emptyShare * 100)}% of them empty. Speeds ${RAIN.speeds.join(", ")} rows a second; trails ${RAIN.trailGlyphs.join("–")} glyphs.`,
    `- Colours: the background ${RAIN.background}; heads ${RAIN.head}; trails from ${Math.round(RAIN.trailStart * 100)}% of the way to ${RAIN.trail}, fading toward the tail.`,
    `- Glyphs: digits \`${RAIN.digits}\`, capitals \`${RAIN.capitals}\`, symbols \`${RAIN.symbols}\`, in shares ${RAIN.mix.digits}, ${RAIN.mix.capitals} and ${RAIN.mix.symbols}; ${Math.round(RAIN.mirroredShare * 100)}% of capitals and symbols mirrored.`,
    `- Drawn by ${chrome}; encoded by ${ffmpegVersion}, with:`,
    "",
    "  ```",
    `  ffmpeg ${ENCODE.join(" ").replace("<frames>", "frames").replace("<out>", CLIP)}`,
    "  ```",
    "",
    `- Played in the same Chromium, each frame seeked at its centre and drawn to a canvas: the brightest pixel is L ${peak.toFixed(4)}, first in frame ${peakFrame}. The table gives this one, as a browser shows it.`,
    `- Decoded by ffmpeg as BT.709 limited range: the brightest pixel is L ${decodedByFfmpeg.peak.toFixed(4)}, first in frame ${decodedByFfmpeg.peakFrame}.`,
    "- Both are within the cap the table states.",
    "<!-- rain-build:end -->",
  ].join("\n");
  let readme = readFileSync(join(root, "README.md"), "utf8");
  const rowAt = readme.split("\n").findIndex((line) => line.startsWith(`| \`${CLIP}\` |`));
  if (rowAt < 0) throw new Error(`README.md has no row for ${CLIP}`);
  readme = readme.split("\n").map((line, i) => (i === rowAt ? row : line)).join("\n");
  readme = readme.replace(/<!-- rain-build:start -->[\s\S]*<!-- rain-build:end -->/, record);
  writeFileSync(join(root, "README.md"), readme);
  if (samples !== null) writeSamples(samples, out, peakFrame, typical);
  console.log(JSON.stringify({ bytes: bytes.length, sha256, peak, peakFrame, typical, ffmpeg: decodedByFfmpeg, generator, dirty }));
} finally {
  if (keep === null) rmSync(frames, { recursive: true, force: true });
}
