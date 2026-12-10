// Video export: plays every measurement on the face, one after another, with its value and tier,
// and records it in the browser (MediaRecorder). No server, the photo never leaves the device.
//
// The caller supplies `steps`: an async iterator of frames. Each frame is
//   { image: CanvasImageSource (the photo with the metric's lines), section, name, value, tier, tierBg, tierFg, index, count }
// plus optional `intro` / `outro` cards.

const OUT_W = 1080, OUT_H = 1920;
const PHOTO_H = 1380;          // photo area at the top, caption card below
const FPS = 30;

export function pickVideoMime() {
  const cands = [
    ["video/mp4;codecs=avc1.42E01F", "mp4"],
    ["video/mp4", "mp4"],
    ["video/webm;codecs=vp9", "webm"],
    ["video/webm;codecs=vp8", "webm"],
    ["video/webm", "webm"],
  ];
  if (typeof MediaRecorder === "undefined") return null;
  for (const [m, ext] of cands) if (MediaRecorder.isTypeSupported?.(m)) return { mime: m, ext };
  return null;
}

const ease = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : 1 - Math.pow(1 - t, 3));

function wrapLines(c, text, maxW, maxLines) {
  const words = String(text || "").split(/\s+/).filter(Boolean);
  const out = [];
  let cur = "";
  for (const w of words) {
    const t = cur ? `${cur} ${w}` : w;
    if (c.measureText(t).width <= maxW || !cur) cur = t;
    else { out.push(cur); cur = w; }
  }
  if (cur) out.push(cur);
  if (out.length > maxLines) {
    const keep = out.slice(0, maxLines);
    let last = keep[maxLines - 1];
    while (last.length > 1 && c.measureText(`${last}…`).width > maxW) last = last.slice(0, -1);
    keep[maxLines - 1] = `${last}…`;
    return keep;
  }
  return out;
}

// Fit an image (cover) into the photo area, with a slow push-in.
function drawPhoto(c, img, zoomK, alpha = 1) {
  if (!img) return;
  const iw = img.width, ih = img.height;
  const s = Math.max(OUT_W / iw, PHOTO_H / ih) * zoomK;
  const dw = iw * s, dh = ih * s;
  c.save();
  c.globalAlpha = alpha;
  c.beginPath(); c.rect(0, 0, OUT_W, PHOTO_H); c.clip();
  c.drawImage(img, (OUT_W - dw) / 2, (PHOTO_H - dh) / 2, dw, dh);
  c.restore();
}

const FONT = `"Inter", "Segoe UI", system-ui, -apple-system, sans-serif`;

function drawCaption(c, f, appear) {
  const y0 = PHOTO_H;
  // background
  const g = c.createLinearGradient(0, y0 - 160, 0, OUT_H);
  g.addColorStop(0, "rgba(9,9,11,0)");
  g.addColorStop(0.28, "rgba(9,9,11,.92)");
  g.addColorStop(1, "#09090b");
  c.fillStyle = g;
  c.fillRect(0, y0 - 160, OUT_W, OUT_H - y0 + 160);

  const a = ease(appear);
  const dy = (1 - a) * 40;
  c.save();
  c.globalAlpha = a;
  c.translate(0, dy);

  // section + counter
  c.font = `600 34px ${FONT}`;
  c.fillStyle = "rgba(255,255,255,.55)";
  c.textBaseline = "alphabetic";
  c.fillText(String(f.section || "").toUpperCase(), 64, y0 + 64);
  if (f.count) {
    const t = `${f.index} / ${f.count}`;
    c.textAlign = "right";
    c.fillText(t, OUT_W - 64, y0 + 64);
    c.textAlign = "left";
    // progress line
    c.fillStyle = "rgba(255,255,255,.12)";
    c.fillRect(64, y0 + 86, OUT_W - 128, 6);
    c.fillStyle = "rgba(255,255,255,.85)";
    c.fillRect(64, y0 + 86, (OUT_W - 128) * (f.index / f.count), 6);
  }

  // metric name
  c.font = `700 58px ${FONT}`;
  c.fillStyle = "#fff";
  const nameLines = wrapLines(c, f.name, OUT_W - 128, 2);
  nameLines.forEach((ln, i) => c.fillText(ln, 64, y0 + 170 + i * 68));
  const yAfter = y0 + 170 + (nameLines.length - 1) * 68;

  // value
  c.font = `500 36px ${FONT}`;
  c.fillStyle = "rgba(255,255,255,.75)";
  const valLines = wrapLines(c, f.value, OUT_W - 128, 2);
  valLines.forEach((ln, i) => c.fillText(ln, 64, yAfter + 62 + i * 46));

  // tier: plain text in Times New Roman, appears slightly later
  const tb = ease((appear - 0.35) / 0.65);
  if (f.tier && tb > 0) {
    c.save();
    c.globalAlpha = a * tb;
    c.font = `400 96px "Times New Roman", Times, serif`;
    c.fillStyle = "#fff";
    c.textAlign = "left";
    c.textBaseline = "alphabetic";
    c.fillText(f.tier, 64, OUT_H - 80);
    c.restore();
  }
  c.restore();
}

function drawCard(c, card, appear) {
  c.fillStyle = "#09090b";
  c.fillRect(0, 0, OUT_W, OUT_H);
  if (card.image) drawPhoto(c, card.image, 1.02, 0.35);
  const g = c.createLinearGradient(0, 0, 0, OUT_H);
  g.addColorStop(0, "rgba(9,9,11,.2)");
  g.addColorStop(0.55, "rgba(9,9,11,.85)");
  g.addColorStop(1, "#09090b");
  c.fillStyle = g; c.fillRect(0, 0, OUT_W, OUT_H);
  const a = ease(appear);
  c.save();
  c.globalAlpha = a;
  c.translate(0, (1 - a) * 30);
  c.textAlign = "center";
  let y = 1080;
  if (card.kicker) {
    c.font = `600 38px ${FONT}`; c.fillStyle = "rgba(255,255,255,.6)";
    c.fillText(card.kicker.toUpperCase(), OUT_W / 2, y); y += 130;
  }
  if (card.big) {
    c.font = `800 190px ${FONT}`; c.fillStyle = "#fff";
    c.fillText(card.big, OUT_W / 2, y + 60); y += 160;
  }
  if (card.title) {
    c.font = `700 64px ${FONT}`; c.fillStyle = "#fff";
    for (const ln of wrapLines(c, card.title, OUT_W - 140, 2)) { c.fillText(ln, OUT_W / 2, y); y += 76; }
  }
  if (card.lines) {
    c.font = `500 38px ${FONT}`; c.fillStyle = "rgba(255,255,255,.75)";
    y += 20;
    for (const t of card.lines) { for (const ln of wrapLines(c, t, OUT_W - 140, 2)) { c.fillText(ln, OUT_W / 2, y); y += 54; } }
  }
  c.restore();
}

// Transitions between measurements (seconds).
export const VIDEO_TIMING = { fade: 0.18, caption: 0.25, intro: 1.4, outro: 2.4 };

// MP4 container writer, loaded from the same CDN as MediaPipe only when a video is generated.
const MUXER_URL = "https://cdn.jsdelivr.net/npm/mp4-muxer@5/+esm";
const AVC_CODECS = ["avc1.640028", "avc1.4d0028", "avc1.420028"];

/** True when the browser can generate the video faster than real time (WebCodecs). */
export function canGenerateFast() {
  return typeof VideoEncoder !== "undefined" && typeof VideoFrame !== "undefined";
}

export function canMakeVideo() {
  return canGenerateFast() || !!pickVideoMime();
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Fast path: every frame is encoded as soon as it is painted, no waiting for the clock.
async function makeEncoderSink(cv) {
  if (!canGenerateFast()) return null;
  let codec = null;
  for (const c of AVC_CODECS) {
    try {
      const s = await VideoEncoder.isConfigSupported({ codec: c, width: OUT_W, height: OUT_H, bitrate: 8_000_000, framerate: FPS });
      if (s?.supported) { codec = c; break; }
    } catch {}
  }
  if (!codec) return null;
  let mod;
  try { mod = await import(MUXER_URL); } catch (e) { console.warn("mp4 muxer unavailable, falling back to recording", e); return null; }
  const target = new mod.ArrayBufferTarget();
  const muxer = new mod.Muxer({ target, video: { codec: "avc", width: OUT_W, height: OUT_H }, fastStart: "in-memory" });
  let err = null;
  const enc = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (e) => { err = e; },
  });
  enc.configure({ codec, width: OUT_W, height: OUT_H, bitrate: 8_000_000, framerate: FPS, avc: { format: "avc" } });
  let n = 0;
  return {
    kind: "fast",
    async frame() {
      if (err) throw err;
      const vf = new VideoFrame(cv, { timestamp: Math.round((n * 1e6) / FPS), duration: Math.round(1e6 / FPS) });
      enc.encode(vf, { keyFrame: n % (FPS * 2) === 0 });
      vf.close();
      n++;
      while (enc.encodeQueueSize > 6) await sleep(4);
      if (n % 10 === 0) await sleep(0); // let the progress bar repaint
    },
    async finish(cancelled) {
      try { await enc.flush(); } catch (e) { if (!cancelled) throw e; }
      enc.close();
      if (err && !cancelled) throw err;
      if (cancelled) return null;
      muxer.finalize();
      return { blob: new Blob([target.buffer], { type: "video/mp4" }), ext: "mp4" };
    },
  };
}

// Fallback: record the canvas in real time with MediaRecorder.
function makeRecorderSink(cv) {
  const fmt = pickVideoMime();
  if (!fmt) return null;
  const stream = cv.captureStream(FPS);
  const rec = new MediaRecorder(stream, { mimeType: fmt.mime, videoBitsPerSecond: 8_000_000 });
  const chunks = [];
  rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
  const stopped = new Promise((res) => { rec.onstop = res; });
  rec.start(500);
  const t0 = performance.now();
  let n = 0;
  return {
    kind: "record",
    async frame() {
      n++;
      const wait = t0 + (n * 1000) / FPS - performance.now();
      await sleep(Math.max(0, wait));
    },
    async finish(cancelled) {
      await sleep(150);
      rec.stop();
      stream.getTracks().forEach((tr) => tr.stop());
      await stopped;
      if (cancelled) return null;
      return { blob: new Blob(chunks, { type: fmt.mime.split(";")[0] }), ext: fmt.ext };
    },
  };
}

/**
 * Make the video: generated frame by frame when the browser supports it (fast), otherwise recorded.
 * @param {object} o
 * @param {() => AsyncIterable<object>} o.frames  async generator of metric frames (see top)
 * @param {object} [o.intro]  card { kicker, title, lines, image }
 * @param {() => object} [o.outro]  card factory, called after all frames
 * @param {number} [o.perMetric]  seconds per metric
 * @param {(kind:"fast"|"record")=>void} [o.onStart]
 * @param {()=>void} [o.onProgress]  called after each metric
 * @param {{cancelled:boolean}} [o.signal]
 * @returns {Promise<{blob: Blob, ext: string} | null>}
 */
export async function recordMeasurementsVideo({ frames, intro, outro, perMetric = 1.2, onStart, onProgress, signal }) {
  const out = document.createElement("canvas");
  out.width = OUT_W; out.height = OUT_H;
  const c = out.getContext("2d");
  c.fillStyle = "#09090b"; c.fillRect(0, 0, OUT_W, OUT_H);

  const sink = (await makeEncoderSink(out)) || makeRecorderSink(out);
  if (!sink) throw new Error("Браузер не умеет создавать видео. Открой сайт в Chrome, Edge или Safari 17+.");
  onStart?.(sink.kind);

  // Paint `dur` seconds frame by frame: paint(t in [0,1], elapsed sec).
  const play = async (dur, paint) => {
    const n = Math.max(1, Math.round(dur * FPS));
    for (let i = 0; i < n; i++) {
      if (signal?.cancelled) return;
      const el = i / FPS;
      paint(Math.min(1, el / dur), el);
      await sink.frame();
    }
  };

  const T = VIDEO_TIMING;
  let ok = false;
  try {
    if (intro) await play(T.intro, (t, el) => drawCard(c, intro, el / 0.3));

    // Copy of the previous frame's photo, for the cross-fade.
    const prev = document.createElement("canvas");
    let hasPrev = false;
    for await (const f of frames()) {
      if (signal?.cancelled) break;
      const cur = document.createElement("canvas");
      cur.width = f.image.width; cur.height = f.image.height;
      cur.getContext("2d").drawImage(f.image, 0, 0);
      await play(perMetric, (t, el) => {
        const zk = 1.0 + 0.03 * t;
        c.fillStyle = "#09090b"; c.fillRect(0, 0, OUT_W, OUT_H);
        if (hasPrev) drawPhoto(c, prev, 1.03, 1);
        drawPhoto(c, cur, zk, ease(el / T.fade));
        drawCaption(c, f, el / T.caption);
      });
      prev.width = cur.width; prev.height = cur.height;
      prev.getContext("2d").drawImage(cur, 0, 0);
      hasPrev = true;
      onProgress?.();
    }

    if (!signal?.cancelled && outro) {
      const card = outro();
      if (card) await play(T.outro, (t, el) => drawCard(c, card, el / 0.3));
    }
    ok = !signal?.cancelled;
  } finally {
    var result = await sink.finish(!ok);
  }
  return result;
}
