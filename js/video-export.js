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

function roundRect(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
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

  // tier badge (pops in slightly later)
  const tb = ease((appear - 0.35) / 0.65);
  if (f.tier && tb > 0) {
    c.font = `800 64px ${FONT}`;
    const tw = c.measureText(f.tier).width + 72;
    const th = 104;
    const bx = 64, by = OUT_H - 64 - th;
    const sc = 0.85 + 0.15 * tb;
    c.save();
    c.globalAlpha = a * tb;
    c.translate(bx + tw / 2, by + th / 2);
    c.scale(sc, sc);
    roundRect(c, -tw / 2, -th / 2, tw, th, 26);
    c.fillStyle = f.tierBg || "#3f3f46";
    c.fill();
    c.fillStyle = f.tierFg || "#fff";
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText(f.tier, 0, 4);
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

/**
 * Record the video.
 * @param {object} o
 * @param {() => AsyncIterable<object>} o.frames  async generator of metric frames (see top)
 * @param {object} [o.intro]  card { kicker, title, lines, image }
 * @param {() => object} [o.outro]  card factory, called after all frames
 * @param {number} [o.perMetric]  seconds per metric
 * @param {(done:number,total:number)=>void} [o.onProgress]
 * @param {{cancelled:boolean}} [o.signal]
 * @returns {Promise<{blob: Blob, ext: string} | null>}
 */
export async function recordMeasurementsVideo({ frames, intro, outro, perMetric = 1.7, onProgress, signal }) {
  const fmt = pickVideoMime();
  if (!fmt) throw new Error("Браузер не поддерживает запись видео. Открой сайт в Chrome, Edge или Safari 17+.");
  const out = document.createElement("canvas");
  out.width = OUT_W; out.height = OUT_H;
  const c = out.getContext("2d");
  c.fillStyle = "#09090b"; c.fillRect(0, 0, OUT_W, OUT_H);

  const stream = out.captureStream(FPS);
  const rec = new MediaRecorder(stream, { mimeType: fmt.mime, videoBitsPerSecond: 8_000_000 });
  const chunks = [];
  rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
  const stopped = new Promise((res) => { rec.onstop = res; });
  rec.start(500);

  // Play `dur` seconds, calling paint(t in [0,1], elapsed sec) every frame.
  const play = (dur, paint) => new Promise((res) => {
    const t0 = performance.now();
    const tick = () => {
      const el = (performance.now() - t0) / 1000;
      paint(Math.min(1, el / dur), el);
      if (el >= dur || signal?.cancelled) return res();
      // setTimeout keeps going if the tab loses focus for a moment; rAF would pause.
      setTimeout(tick, 1000 / FPS);
    };
    tick();
  });

  try {
    if (intro) await play(2.0, (t) => drawCard(c, intro, t / 0.35));

    // Copy of the previous frame's photo, for the cross-fade.
    const prev = document.createElement("canvas");
    let hasPrev = false;
    for await (const f of frames()) {
      if (signal?.cancelled) break;
      const cur = document.createElement("canvas");
      cur.width = f.image.width; cur.height = f.image.height;
      cur.getContext("2d").drawImage(f.image, 0, 0);
      const base = f.base || null;
      await play(perMetric, (t, el) => {
        const zk = 1.0 + 0.035 * t;
        c.fillStyle = "#09090b"; c.fillRect(0, 0, OUT_W, OUT_H);
        if (hasPrev) drawPhoto(c, prev, 1.035, 1);
        else if (base) drawPhoto(c, base, zk, 1);
        const fade = ease(el / 0.45);
        drawPhoto(c, cur, zk, fade);
        drawCaption(c, f, el / 0.55);
      });
      prev.width = cur.width; prev.height = cur.height;
      prev.getContext("2d").drawImage(cur, 0, 0);
      hasPrev = true;
      onProgress?.(f.index, f.count, f.section);
    }

    if (!signal?.cancelled && outro) {
      const card = outro();
      if (card) await play(3.0, (t) => drawCard(c, card, t / 0.3));
    }
  } finally {
    // one more frame so the last image is flushed
    await new Promise((r) => setTimeout(r, 150));
    rec.stop();
    stream.getTracks().forEach((tr) => tr.stop());
  }
  await stopped;
  if (signal?.cancelled) return null;
  return { blob: new Blob(chunks, { type: fmt.mime.split(";")[0] }), ext: fmt.ext };
}
