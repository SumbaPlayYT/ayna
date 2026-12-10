// Video export: every measurement appears on the face, one after another, with a plain line of text
// "ABBR: score Tier N". Generated in the browser (WebCodecs, MediaRecorder as a fallback);
// the photo never leaves the device.
//
// The caller supplies `frames`: an async iterator of
//   { image: CanvasImageSource (the photo with the metric's lines), name, score, tier, index, count }
// plus optional `intro` / `outro` cards.

// Output size follows the photo's proportions (set per video), so the photo fills the frame:
// no bars, no crop. Width 1080 (or height 1920 for very tall photos), even numbers for H.264.
let OUT_W = 1080, OUT_H = 1920;
function setOutputSize(img) {
  const iw = img?.width || 1080, ih = img?.height || 1920;
  let w = 1080, h = Math.round((1080 * ih) / iw);
  if (h > 1920) { h = 1920; w = Math.round((1920 * iw) / ih); }
  OUT_W = Math.max(2, w - (w % 2));
  OUT_H = Math.max(2, h - (h % 2));
}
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

// The photo scaled to the frame. Photos with other proportions than the first one (e.g. profile vs
// frontal in "whole analysis") are scaled to cover the frame, centred.
function composeFrame(img) {
  const iw = img.width, ih = img.height;
  const s = Math.max(OUT_W / iw, OUT_H / ih);
  const dw = iw * s, dh = ih * s;
  const cv = document.createElement("canvas");
  cv.width = OUT_W; cv.height = OUT_H;
  cv.getContext("2d").drawImage(img, (OUT_W - dw) / 2, (OUT_H - dh) / 2, dw, dh);
  return { canvas: cv, rect: { x: 0, y: 0, w: OUT_W, h: OUT_H } };
}

// Captions look like short-form face-analysis edits: condensed bold caps (Bebas Neue), white,
// centred at the top, "ESR: 45.3 T1". Bebas Neue comes from Google Fonts (linked in index.html).
const CAP_FONT = `"Bebas Neue", "Oswald", Impact, "Arial Narrow", sans-serif`;

/** Make sure the caption font is loaded before drawing on a canvas (canvas never waits for fonts). */
export async function ensureVideoFont() {
  try {
    if (!document.querySelector('link[href*="Bebas+Neue"]')) {
      const l = document.createElement("link");
      l.rel = "stylesheet";
      l.href = "https://fonts.googleapis.com/css2?family=Bebas+Neue&display=swap";
      document.head.appendChild(l);
    }
    await Promise.race([document.fonts.load('400 64px "Bebas Neue"'), new Promise((r) => setTimeout(r, 4000))]);
  } catch {}
}

const capPx = (k = 1) => Math.round(OUT_W * 0.058 * k);
const shortTier = (t) => String(t || "").replace(/^Tier\s*/i, "T");

function capStyle(c, px) {
  c.font = `400 ${px}px ${CAP_FONT}`;
  c.fillStyle = "#fff";
  c.textAlign = "center";
  c.textBaseline = "alphabetic";
  c.shadowColor = "rgba(0,0,0,.75)";
  c.shadowBlur = Math.round(px * 0.18);
  c.shadowOffsetX = 0;
  c.shadowOffsetY = Math.max(1, Math.round(px * 0.04));
}

// One line at the top centre: "ABBR: score T1". Wraps to a second line if very long.
function drawCaption(c, f) {
  const px = capPx();
  const line = [`${f.name}:`, f.score, shortTier(f.tier)].filter(Boolean).join(" ").toUpperCase();
  c.save();
  capStyle(c, px);
  const lines = wrapLines(c, line, OUT_W * 0.86, 2);
  const top = Math.round(OUT_H * 0.11);
  lines.forEach((ln, i) => c.fillText(ln, OUT_W / 2, top + i * px * 1.02));
  c.restore();
}

/**
 * A text stack over a photo, as in the intro and the final score: `lines` = [{ text, k }] where k
 * scales the size. Only the first `upto` lines are shown, so lines can appear one by one.
 * at: "top" (score) or "middle" (title).
 */
function drawStack(c, photo, lines, upto, at = "top", dim = 0.18) {
  if (photo) c.drawImage(photo, 0, 0);
  else { c.fillStyle = "#09090b"; c.fillRect(0, 0, OUT_W, OUT_H); }
  if (dim) { c.fillStyle = `rgba(0,0,0,${dim})`; c.fillRect(0, 0, OUT_W, OUT_H); }
  const rows = lines.map((l) => ({ ...l, px: capPx(l.k || 1) }));
  // Each row moves down by its own height (baseline = top of row + its size), so a bigger row
  // never runs into the one above it.
  const total = rows.reduce((a, r) => a + r.px * 1.02, 0);
  let y = at === "top" ? Math.round(OUT_H * 0.11 - rows[0].px) : Math.round(OUT_H * 0.62 - total / 2);
  c.save();
  rows.forEach((r, i) => {
    y += r.px * 1.02;
    if (i < upto) {
      capStyle(c, r.px);
      c.fillText(String(r.text).toUpperCase(), OUT_W / 2, y);
    }
  });
  c.restore();
}

// Hard cuts only. Intro / outro lines appear one by one every `step` seconds, then hold.
export const VIDEO_TIMING = { introStep: 0.6, introHold: 1.0, outroStep: 0.45, outroHold: 2.5 };

// MP4 container writer, loaded from the same CDN as MediaPipe only when a video is generated.
const MUXER_URL = "https://cdn.jsdelivr.net/npm/mp4-muxer@5/+esm";
// Baseline first: it has no B-frames, so chunks come out in presentation order. Firefox encodes
// Main/High with B-frames and hands chunks out of order, which an MP4 needs as decode-time data.
const AVC_CODECS = ["avc1.42002a", "avc1.420028", "avc1.4d0028", "avc1.640028"];

/** True when the browser can generate the video faster than real time (WebCodecs). */
export function canGenerateFast() {
  return typeof VideoEncoder !== "undefined" && typeof VideoFrame !== "undefined";
}

export function canMakeVideo() {
  return canGenerateFast() || !!pickVideoMime();
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const BT709 = { primaries: "bt709", transfer: "bt709", matrix: "bt709", fullRange: false };

// RGBA (sRGB) -> planar I420 with BT.709 coefficients, limited range (Y 16..235, UV 16..240).
function rgbaToI420Bt709(src, dst, w, h) {
  const ySize = w * h, cw = w >> 1, ch = h >> 1;
  const uOff = ySize, vOff = ySize + cw * ch;
  for (let i = 0, p = 0; i < ySize; i++, p += 4) {
    dst[i] = Math.round(16 + (46.559 * src[p] + 156.629 * src[p + 1] + 15.812 * src[p + 2]) / 255);
  }
  for (let y = 0; y < ch; y++) {
    for (let x = 0; x < cw; x++) {
      const p0 = ((2 * y) * w + 2 * x) * 4, p1 = p0 + w * 4;
      const r = (src[p0] + src[p0 + 4] + src[p1] + src[p1 + 4]) * 0.25;
      const g = (src[p0 + 1] + src[p0 + 5] + src[p1 + 1] + src[p1 + 5]) * 0.25;
      const b = (src[p0 + 2] + src[p0 + 6] + src[p1 + 2] + src[p1 + 6]) * 0.25;
      const k = y * cw + x;
      dst[uOff + k] = Math.round(128 + (-25.664 * r - 86.336 * g + 112 * b) / 255);
      dst[vOff + k] = Math.round(128 + (112 * r - 101.73 * g - 10.27 * b) / 255);
    }
  }
}

// Split an H.264 Annex B byte stream (00 00 01 / 00 00 00 01 start codes) into NAL units.
function splitAnnexB(u8) {
  const nals = [];
  const n = u8.length;
  let i = 0, start = -1;
  while (i < n) {
    if (i + 2 < n && u8[i] === 0 && u8[i + 1] === 0 && u8[i + 2] === 1) {
      if (start >= 0) {
        let end = i;
        while (end > start && u8[end - 1] === 0) end--;
        if (end > start) nals.push(u8.subarray(start, end));
      }
      i += 3;
      start = i;
    } else i++;
  }
  if (start >= 0 && start < n) nals.push(u8.subarray(start, n));
  return nals;
}

// AVCDecoderConfigurationRecord (the MP4 "avcC" box payload) from one SPS and one PPS.
function buildAvcC(sps, pps) {
  const high = [100, 110, 122, 144].includes(sps[1]);
  const out = new Uint8Array(11 + sps.length + pps.length + (high ? 4 : 0));
  let o = 0;
  out[o++] = 1; out[o++] = sps[1]; out[o++] = sps[2]; out[o++] = sps[3];
  out[o++] = 0xff;                // 4-byte NAL lengths
  out[o++] = 0xe1;                // one SPS
  out[o++] = sps.length >> 8; out[o++] = sps.length & 255; out.set(sps, o); o += sps.length;
  out[o++] = 1;                   // one PPS
  out[o++] = pps.length >> 8; out[o++] = pps.length & 255; out.set(pps, o); o += pps.length;
  if (high) { out[o++] = 0xfd; out[o++] = 0xf8; out[o++] = 0xf8; out[o++] = 0; } // 4:2:0, 8-bit, no SPS ext
  return out;
}

const avcCodecString = (avcC) => "avc1." + [avcC[1], avcC[2], avcC[3]].map((b) => b.toString(16).padStart(2, "0")).join("");

// Fast path: every frame is encoded as soon as it is painted, no waiting for the clock.
async function makeEncoderSink(cv) {
  if (!canGenerateFast()) return null;
  let codec = null;
  for (const c of AVC_CODECS) {
    try {
      const s = await VideoEncoder.isConfigSupported({ codec: c, width: OUT_W, height: OUT_H, bitrate: 8_000_000, framerate: FPS, avc: { format: "annexb" } });
      if (s?.supported) { codec = c; break; }
    } catch {}
  }
  if (!codec) return null;
  let mod;
  try { mod = await import(MUXER_URL); } catch (e) { console.warn("mp4 muxer unavailable, falling back to recording", e); return null; }
  const target = new mod.ArrayBufferTarget();
  // "offset": Firefox may start the first chunk at 1/30 s instead of 0.
  const muxer = new mod.Muxer({ target, video: { codec: "avc", width: OUT_W, height: OUT_H }, fastStart: "in-memory", firstTimestampBehavior: "offset" });
  let err = null;
  // The encoder gives a raw Annex B stream and we build the MP4 decoder config (avcC) from its
  // SPS/PPS ourselves: Firefox never fills meta.decoderConfig, which the muxer needs.
  let avcC = null, cfgSent = false;
  const enc = new VideoEncoder({
    output: (chunk) => {
      try {
        const raw = new Uint8Array(chunk.byteLength);
        chunk.copyTo(raw);
        const nals = splitAnnexB(raw);
        if (!avcC) {
          const sps = nals.find((u) => (u[0] & 31) === 7), pps = nals.find((u) => (u[0] & 31) === 8);
          if (!sps || !pps) throw new Error("Кодировщик не выдал параметры H.264 (SPS/PPS).");
          avcC = buildAvcC(sps, pps);
        }
        // Parameter sets live in avcC; access unit delimiters are not needed in MP4 samples.
        const body = nals.filter((u) => { const t = u[0] & 31; return t !== 7 && t !== 8 && t !== 9; });
        const data = new Uint8Array(body.reduce((a, u) => a + 4 + u.length, 0));
        let o = 0;
        for (const u of body) {
          data[o] = u.length >>> 24; data[o + 1] = (u.length >>> 16) & 255; data[o + 2] = (u.length >>> 8) & 255; data[o + 3] = u.length & 255;
          data.set(u, o + 4); o += 4 + u.length;
        }
        const meta = cfgSent ? undefined : {
          decoderConfig: { codec: avcCodecString(avcC), codedWidth: OUT_W, codedHeight: OUT_H, description: avcC, colorSpace: BT709 },
        };
        cfgSent = true;
        muxer.addVideoChunkRaw(data, chunk.type, chunk.timestamp, chunk.duration ?? Math.round(1e6 / FPS), meta);
      } catch (e) { err = e; }
    },
    error: (e) => { err = e; },
  });
  enc.configure({ codec, width: OUT_W, height: OUT_H, bitrate: 8_000_000, framerate: FPS, avc: { format: "annexb" } });
  let n = 0;
  const cx = cv.getContext("2d");
  const yuv = new Uint8Array(OUT_W * OUT_H * 3 / 2);
  return {
    kind: "fast",
    async frame(changed = true) {
      if (err) throw err;
      // Our own RGB -> YUV (BT.709, TV range), tagged as such. A canvas frame would be tagged with the
      // sRGB transfer, which many players (Windows, QuickTime, Telegram) show with shifted colours.
      // A still frame (nothing moved since the last one) reuses the last conversion.
      if (changed || n === 0) rgbaToI420Bt709(cx.getImageData(0, 0, OUT_W, OUT_H).data, yuv, OUT_W, OUT_H);
      const vf = new VideoFrame(yuv, {
        format: "I420", codedWidth: OUT_W, codedHeight: OUT_H,
        timestamp: Math.round((n * 1e6) / FPS), duration: Math.round(1e6 / FPS),
        colorSpace: BT709,
      });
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
export async function recordMeasurementsVideo({ frames, intro, outro, perMetric = 0.5, onStart, onProgress, signal }) {
  await ensureVideoFont();
  // The first measurement decides the frame size (the photo's own proportions).
  const it = frames()[Symbol.asyncIterator]();
  const first = await it.next();
  if (first.done) return null;
  setOutputSize(first.value.image || intro?.image);

  const out = document.createElement("canvas");
  out.width = OUT_W; out.height = OUT_H;
  const c = out.getContext("2d", { willReadFrequently: true }); // CPU canvas: fast pixel reads for the YUV conversion
  c.fillStyle = "#09090b"; c.fillRect(0, 0, OUT_W, OUT_H);

  const sink = (await makeEncoderSink(out)) || makeRecorderSink(out);
  if (!sink) throw new Error("Браузер не умеет создавать видео. Открой сайт в Chrome, Edge или Safari 17+.");
  onStart?.(sink.kind);

  // Hold one still picture for `dur` seconds: painted once, then the sink repeats it.
  const hold = async (dur, paint) => {
    const n = Math.max(1, Math.round(dur * FPS));
    for (let i = 0; i < n; i++) {
      if (signal?.cancelled) return;
      if (i === 0) paint();
      await sink.frame(i === 0);
    }
  };

  const T = VIDEO_TIMING;
  let ok = false;
  try {
    // The first measurement's picture is copied now, before the intro, so nothing can change it.
    let pending = { f: first.value, cur: composeFrame(first.value.image) };
    if (intro?.lines?.length) {
      const bg = intro.image ? composeFrame(intro.image).canvas : null;
      for (let k = 1; k <= intro.lines.length; k++) {
        const last = k === intro.lines.length;
        await hold(last ? T.introStep + T.introHold : T.introStep, () => drawStack(c, bg, intro.lines, k, "middle", 0.25));
      }
    }

    while (pending && !signal?.cancelled) {
      const { f, cur } = pending;
      await hold(perMetric, () => {
        c.drawImage(cur.canvas, 0, 0);
        drawCaption(c, f);
      });
      onProgress?.();
      const nx = await it.next();
      pending = nx.done ? null : { f: nx.value, cur: composeFrame(nx.value.image) };
    }

    if (!signal?.cancelled && outro) {
      const card = outro();
      if (card?.lines?.length) {
        const bg = card.image ? composeFrame(card.image).canvas : null;
        for (let k = 1; k <= card.lines.length; k++) {
          const last = k === card.lines.length;
          await hold(last ? T.outroStep + T.outroHold : T.outroStep, () => drawStack(c, bg, card.lines, k, "top", 0.25));
        }
      }
    }
    ok = !signal?.cancelled;
  } finally {
    var result = await sink.finish(!ok);
    if (!ok) await it.return?.();
  }
  return result;
}
