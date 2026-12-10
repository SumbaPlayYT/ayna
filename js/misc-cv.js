// Ayna — browser Computer Vision helpers for Misc, Angularity, Dimorphism, Coloring & Archetype axes.
// Operates 100% locally on the <canvas> pixel buffer + MediaPipe 478 landmarks.

import { levelFrame } from "./metrics.js";

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

// ---------- Color math (sRGB -> CIE L*a*b*, D65) ----------
export function rgbToLab(r, g, b) {
  const lin = (c) => {
    const u = c / 255;
    return u <= 0.04045 ? u / 12.92 : Math.pow((u + 0.055) / 1.055, 2.4);
  };
  const R = lin(r), G = lin(g), B = lin(b);
  const X = (0.4124564 * R + 0.3575761 * G + 0.1804375 * B) / 0.95047;
  const Y = 0.2126729 * R + 0.7151522 * G + 0.0721750 * B;
  const Z = (0.0193339 * R + 0.1191920 * G + 0.9503041 * B) / 1.08883;
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const fx = f(X), fy = f(Y), fz = f(Z);
  return {
    L: 116 * fy - 16,
    a: 500 * (fx - fy),
    b: 200 * (fy - fz),
  };
}

export const deltaE = (c1, c2) => Math.hypot(c1.L - c2.L, c1.a - c2.a, c1.b - c2.b);

export const itaAngle = (L, b) => (Math.atan2(L - 50, Math.abs(b) < 1e-3 ? 1e-3 : b) * 180) / Math.PI;

export function itaPhototypeRu(ita) {
  if (ita > 55) return "Очень светлый тон";
  if (ita > 41) return "Светлый тон";
  if (ita > 28) return "Средний тон";
  if (ita > 10) return "Тёплый / оливковый тон";
  if (ita > -30) return "Смуглый тон";
  return "Тёмный тон";
}

function rgbToHex(r, g, b) {
  const h = (n) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, "0");
  return `#${h(r)}${h(g)}${h(b)}`;
}

function median(arr) {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function mad(arr, med) {
  if (!arr.length) return 0;
  const m = med ?? median(arr);
  return median(arr.map((x) => Math.abs(x - m)));
}

function std(arr) {
  if (arr.length < 2) return 0;
  const m = arr.reduce((s, x) => s + x, 0) / arr.length;
  return Math.sqrt(arr.reduce((s, x) => s + (x - m) ** 2, 0) / arr.length);
}

// ---------- Pixel sampling helpers ----------
function sampleDisc(data, W, H, cx, cy, rad, filterFn = null) {
  if (!Number.isFinite(cx) || !Number.isFinite(cy) || rad < 1) return null;
  const x0 = Math.max(0, Math.floor(cx - rad)), x1 = Math.min(W - 1, Math.ceil(cx + rad));
  const y0 = Math.max(0, Math.floor(cy - rad)), y1 = Math.min(H - 1, Math.ceil(cy + rad));
  if (x1 < x0 || y1 < y0) return null;
  const rs = [], gs = [], bs = [], labs = [];
  const step = Math.max(1, Math.floor(rad / 6));
  const r2 = rad * rad;
  for (let y = y0; y <= y1; y += step) {
    for (let x = x0; x <= x1; x += step) {
      if ((x - cx) ** 2 + (y - cy) ** 2 > r2) continue;
      const i = (y * W + x) * 4;
      const r = data[i], g = data[i + 1], b = data[i + 2];
      const lab = rgbToLab(r, g, b);
      if (filterFn && !filterFn({ r, g, b, ...lab, x, y })) continue;
      rs.push(r); gs.push(g); bs.push(b); labs.push(lab);
    }
  }
  if (labs.length < 3) return null;
  const rm = median(rs), gm = median(gs), bm = median(bs);
  const labMed = rgbToLab(rm, gm, bm);
  return {
    r: rm, g: gm, b_rgb: bm,
    hex: rgbToHex(rm, gm, bm),
    ...labMed,
    madL: mad(labs.map((c) => c.L), labMed.L),
    stdDeltaE: std(labs.map((c) => deltaE(c, labMed))),
    n: labs.length,
    samples: labs,
  };
}

// ---------- Geometric helpers ----------
function irisRadiusPx(landmarks, idxStart, cx, cy, W, H) {
  const rs = [];
  for (let i = idxStart; i < idxStart + 4; i++) {
    const p = landmarks?.[i];
    if (p) rs.push(Math.hypot(p.x * W - cx, p.y * H - cy));
  }
  return rs.length ? median(rs) : null;
}

function sobelAt(data, W, H, x, y) {
  const xi = clamp(Math.round(x), 1, W - 2), yi = clamp(Math.round(y), 1, H - 2);
  const lumAt = (px, py) => {
    const i = (py * W + px) * 4;
    return 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
  };
  const gx =
    -lumAt(xi - 1, yi - 1) + lumAt(xi + 1, yi - 1)
    - 2 * lumAt(xi - 1, yi) + 2 * lumAt(xi + 1, yi)
    - lumAt(xi - 1, yi + 1) + lumAt(xi + 1, yi + 1);
  const gy =
    -lumAt(xi - 1, yi - 1) - 2 * lumAt(xi, yi - 1) - lumAt(xi + 1, yi - 1)
    + lumAt(xi - 1, yi + 1) + 2 * lumAt(xi, yi + 1) + lumAt(xi + 1, yi + 1);
  return Math.hypot(gx, gy) / 4;
}

function lineGradientMean(data, W, H, a, b, nSteps = 14) {
  if (!a || !b) return null;
  const dx = b.x - a.x, dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len, ny = dx / len;
  let sum = 0, cnt = 0;
  for (let i = 1; i < nSteps; i++) {
    const t = i / nSteps;
    const bx = a.x + dx * t, by = a.y + dy * t;
    let best = -1;
    for (const off of [-2.5, -1, 0, 1, 2.5]) {
      const x = bx + nx * off, y = by + ny * off;
      if (x >= 2 && y >= 2 && x <= W - 3 && y <= H - 3) {
        best = Math.max(best, sobelAt(data, W, H, x, y));
      }
    }
    if (best >= 0) {
      sum += best;
      cnt++;
    }
  }
  return cnt ? sum / cnt : null;
}

function polyStats(pts) {
  const n = pts.length;
  if (n < 3) return { perim: 0, area: 0, compactness: 0 };
  let perim = 0, area2 = 0;
  for (let i = 0; i < n; i++) {
    const p = pts[i], q = pts[(i + 1) % n];
    perim += dist(p, q);
    area2 += p.x * q.y - q.x * p.y;
  }
  const area = Math.abs(area2) / 2;
  const compactness = area > 1 ? (perim * perim) / (4 * Math.PI * area) : 0;
  return { perim, area, compactness };
}

// ---------- Main Misc / Angularity / Coloring CV extraction ----------
export function computeMiscCV(canvas, landmarks, P, frontalResult, pose = null) {
  if (!canvas || !landmarks || !P) return null;
  const W = canvas.width, H = canvas.height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const img = ctx.getImageData(0, 0, W, H).data;

  const lf = frontalResult?.rot ? frontalResult : levelFrame(P);
  const { Q, rot, unrot } = lf;
  const ipd = dist(Q.pupilA, Q.pupilB) || 1;
  const bizygo = Math.abs(Q.zygB.x - Q.zygA.x) || ipd * 2.1;
  const midX = (Q.pupilA.x + Q.pupilB.x) / 2;

  // 1. 6-zone symmetry (% of IPD average mirror residual)
  const mirrorErr = (pairKeys, midKeys = []) => {
    const errs = [];
    for (const [ka, kb] of pairKeys) {
      const a = Q[ka], b = Q[kb];
      if (!a || !b) continue;
      const mx = 2 * midX - b.x;
      errs.push(Math.hypot(a.x - mx, a.y - b.y) / ipd);
    }
    for (const km of midKeys) {
      const m = Q[km];
      if (!m) continue;
      errs.push(Math.abs(m.x - midX) / ipd);
    }
    return errs.length ? (errs.reduce((s, x) => s + x, 0) / errs.length) * 100 : null;
  };

  const symmetry = {
    eyes: mirrorErr([["pupilA", "pupilB"], ["innerA", "innerB"], ["outerA", "outerB"], ["topA", "topB"], ["botA", "botB"]]),
    jaw: mirrorErr([["gonA", "gonB"], ["chinCornerA", "chinCornerB"], ["chinA", "chinB"]], ["menton"]),
    ears: mirrorErr([["zygA", "zygB"]]), // proxy: lateral zygion/preauricular contour
    nose: mirrorErr([["alarA", "alarB"]], ["noseTip", "subnasale"]),
    brows: mirrorErr([["browHeadA", "browHeadB"], ["browPeakA", "browPeakB"], ["browMedA", "browMedB"]]),
    mouth: mirrorErr([["mouthA", "mouthB"]], ["stomion", "lipTop", "lipBot"]),
  };

  // 2. Geometric eye, nose, mouth, and 2D angularity metrics
  const rIrisA = irisRadiusPx(landmarks, 469, P.pupilA.x, P.pupilA.y, W, H) || ipd * 0.085;
  const rIrisB = irisRadiusPx(landmarks, 474, P.pupilB.x, P.pupilB.y, W, H) || ipd * 0.085;
  const irisDiamA = 2 * rIrisA, irisDiamB = 2 * rIrisB;

  const scleralShowA = (Q.botA.y - (Q.pupilA.y + rIrisA)) / irisDiamA;
  const scleralShowB = (Q.botB.y - (Q.pupilB.y + rIrisB)) / irisDiamB;
  const scleralShow = ((scleralShowA + scleralShowB) / 2) * 100; // % iris diameter (>0 means visible lower sclera)

  // MRD1 proxy: distance from pupil center to upper eyelid relative to iris radius (smaller = more ptosis/hooding over pupil)
  const mrd1A = (Q.pupilA.y - Q.topA.y) / rIrisA;
  const mrd1B = (Q.pupilB.y - Q.topB.y) / rIrisB;
  const ptosisMrd1 = (mrd1A + mrd1B) / 2; // ~0.55-0.85 normal; <0.45 noticeable ptosis

  const icd = dist(Q.innerA, Q.innerB) || ipd * 0.55;
  const nawRatio = dist(Q.alarA, Q.alarB) / icd;
  const lowerThird = Math.abs(Q.menton.y - Q.subnasale.y) || ipd * 1.1;
  const lipFullnessPct = (Math.abs(Q.lipBot.y - Q.lipTop.y) / lowerThird) * 100;

  // Angularity 2D proxies (Coetzee CJR, PAR, Sobel mandible contrast)
  const mouthYJawLeft = landmarks[215] && landmarks[172]
    ? mid({ x: landmarks[215].x * W, y: landmarks[215].y * H }, { x: landmarks[58]?.x * W ?? P.gonA.x, y: landmarks[58]?.y * H ?? P.gonA.y })
    : P.gonA;
  const mouthYJawRight = landmarks[435] && landmarks[397]
    ? mid({ x: landmarks[435].x * W, y: landmarks[435].y * H }, { x: landmarks[288]?.x * W ?? P.gonB.x, y: landmarks[288]?.y * H ?? P.gonB.y })
    : P.gonB;
  const lowerCheekW = dist(mouthYJawLeft, mouthYJawRight) || bizygo * 0.85;
  const cjr = bizygo / lowerCheekW;
  const poly = polyStats([Q.zygA, Q.gonA, Q.chinCornerA, Q.menton, Q.chinCornerB, Q.gonB, Q.zygB]);
  const parCompactness = poly.compactness;

  // 3. CIE L*a*b* pixel sampling
  const lmPx = (idx) => landmarks[idx] ? { x: landmarks[idx].x * W, y: landmarks[idx].y * H } : null;
  const cheekRad = Math.max(6, ipd * 0.14);
  const cheekLCtr = lmPx(118) || { x: P.zygA.x + (P.alarA.x - P.zygA.x) * 0.45, y: P.noseTip.y };
  const cheekRCtr = lmPx(347) || { x: P.zygB.x + (P.alarB.x - P.zygB.x) * 0.45, y: P.noseTip.y };
  const cheekL = sampleDisc(img, W, H, cheekLCtr.x, cheekLCtr.y, cheekRad);
  const cheekR = sampleDisc(img, W, H, cheekRCtr.x, cheekRCtr.y, cheekRad);

  const fCenter = P.trichion
    ? { x: (P.glabella.x + P.trichion.x) / 2, y: P.glabella.y + (P.trichion.y - P.glabella.y) * 0.45 }
    : { x: P.glabella.x, y: Math.max(8, P.glabella.y - ipd * 0.32) };
  const forehead = sampleDisc(img, W, H, fCenter.x, fCenter.y, cheekRad * 0.9);

  const skinPatches = [cheekL, cheekR, forehead].filter(Boolean);
  const skinL = skinPatches.length ? median(skinPatches.map((p) => p.L)) : 65;
  const skinA = skinPatches.length ? median(skinPatches.map((p) => p.a)) : 12;
  const skinB = skinPatches.length ? median(skinPatches.map((p) => p.b)) : 16;
  const skinR = skinPatches.length ? median(skinPatches.map((p) => p.r)) : 190;
  const skinG = skinPatches.length ? median(skinPatches.map((p) => p.g)) : 160;
  const skinBl = skinPatches.length ? median(skinPatches.map((p) => p.b_rgb)) : 140;
  const skinPatch = {
    L: skinL, a: skinA, b: skinB,
    r: skinR, g: skinG, b_rgb: skinBl,
    hex: rgbToHex(skinR, skinG, skinBl),
  };

  // Under-eye strips vs same-side cheek
  const ueRad = Math.max(4, ipd * 0.065);
  const undereyeL = sampleDisc(img, W, H, P.pupilA.x, P.botA.y + ueRad * 1.45, ueRad);
  const undereyeR = sampleDisc(img, W, H, P.pupilB.x, P.botB.y + ueRad * 1.45, ueRad);
  const ueDeltas = [];
  if (undereyeL && cheekL) ueDeltas.push(cheekL.L - undereyeL.L);
  if (undereyeR && cheekR) ueDeltas.push(cheekR.L - undereyeR.L);
  const undereyeDeltaL = ueDeltas.length ? median(ueDeltas) : null;

  // Sclera, iris, limbal ring
  const sampleScleraEye = (inner, outer, pupil, rIris) => {
    const p1 = { x: pupil.x + (inner.x - pupil.x) * 0.62, y: pupil.y + (inner.y - pupil.y) * 0.35 };
    const p2 = { x: pupil.x + (outer.x - pupil.x) * 0.58, y: pupil.y + (outer.y - pupil.y) * 0.35 };
    const rad = Math.max(3, rIris * 0.35);
    const s1 = sampleDisc(img, W, H, p1.x, p1.y, rad, (c) => c.L > 42);
    const s2 = sampleDisc(img, W, H, p2.x, p2.y, rad, (c) => c.L > 42);
    return [s1, s2].filter(Boolean);
  };
  const scleraSamples = [
    ...sampleScleraEye(P.innerA, P.outerA, P.pupilA, rIrisA),
    ...sampleScleraEye(P.innerB, P.outerB, P.pupilB, rIrisB),
  ];
  const sclera = scleraSamples.length ? {
    L: median(scleraSamples.map((s) => s.L)),
    a: median(scleraSamples.map((s) => s.a)),
    b: median(scleraSamples.map((s) => s.b)),
  } : null;

  const irisL_A = sampleDisc(img, W, H, P.pupilA.x, P.pupilA.y, rIrisA * 0.78, (c) => Math.hypot(c.x - P.pupilA.x, c.y - P.pupilA.y) >= rIrisA * 0.32);
  const irisL_B = sampleDisc(img, W, H, P.pupilB.x, P.pupilB.y, rIrisB * 0.78, (c) => Math.hypot(c.x - P.pupilB.x, c.y - P.pupilB.y) >= rIrisB * 0.32);
  const irisArr = [irisL_A, irisL_B].filter(Boolean);
  const irisPatch = irisArr.length ? {
    L: median(irisArr.map((p) => p.L)),
    a: median(irisArr.map((p) => p.a)),
    b: median(irisArr.map((p) => p.b)),
    hex: irisArr[0].hex,
  } : null;

  const limbalA = sampleDisc(img, W, H, P.pupilA.x, P.pupilA.y, rIrisA * 1.02, (c) => {
    const d = Math.hypot(c.x - P.pupilA.x, c.y - P.pupilA.y);
    return d >= rIrisA * 0.72 && d <= rIrisA * 1.02;
  });
  const limbalB = sampleDisc(img, W, H, P.pupilB.x, P.pupilB.y, rIrisB * 1.02, (c) => {
    const d = Math.hypot(c.x - P.pupilB.x, c.y - P.pupilB.y);
    return d >= rIrisB * 0.72 && d <= rIrisB * 1.02;
  });
  const limbalArr = [limbalA, limbalB].filter(Boolean);
  const limbalL = limbalArr.length ? median(limbalArr.map((p) => p.L)) : null;
  const limbalContrast = sclera && limbalL != null ? sclera.L - limbalL : null;

  // Eyebrows & Hair & Lips
  const browMidA = mid(P.browMedA, P.browPeakA);
  const browMidB = mid(P.browMedB, P.browPeakB);
  const browRad = Math.max(3, ipd * 0.055);
  const browPA = sampleDisc(img, W, H, browMidA.x, browMidA.y, browRad);
  const browPB = sampleDisc(img, W, H, browMidB.x, browMidB.y, browRad);
  const browArr = [browPA, browPB].filter(Boolean);
  const browPatch = browArr.length ? {
    L: median(browArr.map((p) => p.L)),
    a: median(browArr.map((p) => p.a)),
    b: median(browArr.map((p) => p.b)),
    hex: browArr[0].hex,
  } : null;

  let hairPatch = null;
  if (P.trichion) {
    const hY = P.trichion.y - Math.max(8, ipd * 0.16);
    if (hY >= 4 && hY < H - 4) {
      hairPatch = sampleDisc(img, W, H, P.trichion.x, hY, Math.max(5, ipd * 0.1));
    }
  }

  const lipCenter = P.stomion || mid(P.lipTop, P.lipBot);
  const lipSampleY = P.lipBot ? lipCenter.y + (P.lipBot.y - lipCenter.y) * 0.45 : lipCenter.y;
  const lipPatch = sampleDisc(img, W, H, lipCenter.x, lipSampleY, Math.max(3, ipd * 0.065));

  // Skin homogeneity & jaw gradient
  const cheekDeltaEs = [cheekL?.stdDeltaE, cheekR?.stdDeltaE].filter((x) => x != null);
  const skinStdDeltaE = cheekDeltaEs.length ? median(cheekDeltaEs) : null;
  const cheekMadL = cheekL && cheekR ? (cheekL.madL + cheekR.madL) / 2 : (cheekL?.madL ?? cheekR?.madL ?? 4);

  const gL = lineGradientMean(img, W, H, P.gonA, P.chinCornerA, 12);
  const gR = lineGradientMean(img, W, H, P.gonB, P.chinCornerB, 12);
  const jawGradRaw = gL != null && gR != null ? (gL + gR) / 2 : (gL ?? gR);
  const jawEdgeContrast = jawGradRaw != null ? jawGradRaw / (cheekMadL + 4) : null;

  // Facial Contrast metrics (Russell + looksmax.org 2215184 / 2471004 / 753433)
  const hairRef = hairPatch || browPatch;
  const globalHairSkin = hairRef ? skinL - hairRef.L : null;
  const localBrowSkin = browPatch ? skinL - browPatch.L : null;
  const lipDeltaA = lipPatch ? lipPatch.a - skinA : null;
  const lipDeltaL = lipPatch ? skinL - lipPatch.L : null;
  const lawsOrderOk =
    (hairRef && irisPatch ? hairRef.L <= irisPatch.L + 4 : true)
    && (irisPatch ? irisPatch.L <= skinL + 3 : true);

  // Lighting & Pose Gate
  const leftRightDeltaL = cheekL && cheekR ? Math.abs(cheekL.L - cheekR.L) : 0;
  const yawDeg = pose ? Math.abs(pose.yaw) : Math.abs(frontalResult?.yaw || 0) * 90;
  const highlightClip = skinL > 92;
  const scleraRedCast = sclera ? sclera.a > 12 : false;

  const warnings = [];
  if (yawDeg > 5) warnings.push(`Голова повёрнута (~${yawDeg.toFixed(0)}°) — симметрия и ширина крыльев носа замеряются с искажением.`);
  if (leftRightDeltaL > 10) warnings.push(`Боковой свет (разница яркости щёк ${Math.round(leftRightDeltaL)}%) — цветовой контраст, тон кожи и контур челюсти лучше проверить вручную.`);
  if (highlightClip) warnings.push("Кожа на фото пересвечена — цвет и текстура могут выглядеть светлее нормы.");
  if (!hairPatch) warnings.push("Линия волос близко к верхнему краю кадра — цвет волос взят приближённо по бровям.");
  const lightingOk = leftRightDeltaL <= 10 && !highlightClip && yawDeg <= 6;

  // Coloring profile card
  const itaDeg = itaAngle(skinL, skinB);
  const contrastParts = [globalHairSkin, localBrowSkin, limbalContrast].filter((x) => x != null);
  const meanContrast = contrastParts.length ? contrastParts.reduce((s, x) => s + x, 0) / contrastParts.length : 25;
  const contrastLevelRu = meanContrast >= 36 ? "Высокий контраст" : meanContrast >= 22 ? "Средний контраст" : "Низкий / мягкий контраст";

  const swatches = [
    { key: "skin", ru: "Кожа", hex: skinPatch.hex, L: skinL, a: skinA, b: skinB },
    hairRef ? { key: "hair", ru: hairPatch ? "Волосы" : "Брови (зам.)", hex: hairRef.hex, L: hairRef.L, a: hairRef.a, b: hairRef.b } : null,
    browPatch ? { key: "brow", ru: "Брови", hex: browPatch.hex, L: browPatch.L, a: browPatch.a, b: browPatch.b } : null,
    irisPatch ? { key: "iris", ru: "Радужка", hex: irisPatch.hex, L: irisPatch.L, a: irisPatch.a, b: irisPatch.b } : null,
    lipPatch ? { key: "lip", ru: "Губы", hex: lipPatch.hex, L: lipPatch.L, a: lipPatch.a, b: lipPatch.b } : null,
  ].filter(Boolean);

  // 6. Ayna v2 extended 2D metrics & eye micro-symmetry
  const tiltDeg = (inner, outer) => (inner && outer)
    ? (Math.atan2(inner.y - outer.y, Math.abs(outer.x - inner.x)) * 180) / Math.PI
    : null;
  const rotLm = (idx) => {
    const p = lmPx(idx);
    return p ? rot(p) : null;
  };
  const q70 = rotLm(70), q46 = rotLm(46), q300 = rotLm(300), q276 = rotLm(276);
  const browTailA = q70 && q46 ? (q70.x <= q46.x ? q70 : q46) : (q70 || q46 || Q.browPeakA);
  const browTailB = q300 && q276 ? (q300.x >= q276.x ? q300 : q276) : (q300 || q276 || Q.browPeakB);
  const eaw = browTailA && browTailB ? Math.abs(browTailB.x - browTailA.x) : null;
  const browLengthRatio = eaw != null ? eaw / bizygo : null;

  const pflA = dist(Q.innerA, Q.outerA);
  const pflB = dist(Q.innerB, Q.outerB);
  const irisToPfl = (pflA > 0 && pflB > 0 && irisDiamA > 0 && irisDiamB > 0)
    ? ((pflA / irisDiamA) + (pflB / irisDiamB)) / 2
    : null;

  const radixA = rotLm(193), radixB = rotLm(417);
  const radixWidthPct = radixA && radixB ? (Math.abs(radixB.x - radixA.x) / icd) * 100 : null;
  const dorsumA = rotLm(196), dorsumB = rotLm(419);
  const dorsumWidthPct = dorsumA && dorsumB ? (Math.abs(dorsumB.x - dorsumA.x) / icd) * 100 : null;

  const q162 = rotLm(162), q389 = rotLm(389), q127 = rotLm(127), q356 = rotLm(356);
  const span1 = q162 && q389 ? Math.abs(q389.x - q162.x) : 0;
  const span2 = q127 && q356 ? Math.abs(q356.x - q127.x) : 0;
  const upperOvalW = Math.max(span1, span2);
  const cranialW = upperOvalW > 0 ? upperOvalW * 1.045 : null;
  const cranialWidthRatio = cranialW != null ? cranialW / bizygo : null;
  const cranY = q162 && q389 ? (q162.y + q389.y) / 2 : Q.templeA.y;
  const cranCenterX = q162 && q389 ? (q162.x + q389.x) / 2 : midX;

  const neckToBizygoPct = Q.neckA && Q.neckB ? (Math.abs(Q.neckB.x - Q.neckA.x) / bizygo) * 100 : null;
  const lowerFaceIndex = Q.menton && Q.pupilMid ? Math.abs(Q.menton.y - Q.pupilMid.y) / bizygo : null;
  const radixHeightToPupil = Q.nasion && Q.pupilMid ? (Q.pupilMid.y - Q.nasion.y) / ipd : null;

  const ctA = tiltDeg(Q.innerA, Q.outerA), ctB = tiltDeg(Q.innerB, Q.outerB);
  const btA = tiltDeg(Q.browHeadA, Q.browPeakA), btB = tiltDeg(Q.browHeadB, Q.browPeakB);
  const mcaA = tiltDeg(Q.innerA, Q.mcaA), mcaB = tiltDeg(Q.innerB, Q.mcaB);
  const earA = pflA / Math.max(1, Math.abs(Q.botA.y - Q.topA.y));
  const earB = pflB / Math.max(1, Math.abs(Q.botB.y - Q.topB.y));
  const qBridgeMid = rotLm(197);
  const dorsumSymErrs = [];
  if (radixA && radixB) {
    const mx = 2 * midX - radixB.x;
    dorsumSymErrs.push(Math.hypot(radixA.x - mx, radixA.y - radixB.y) / ipd);
  }
  if (dorsumA && dorsumB) {
    const mx = 2 * midX - dorsumB.x;
    dorsumSymErrs.push(Math.hypot(dorsumA.x - mx, dorsumA.y - dorsumB.y) / ipd);
  }
  for (const pt of [Q.nasion, qBridgeMid, Q.noseTip].filter(Boolean)) {
    dorsumSymErrs.push(Math.abs(pt.x - midX) / ipd);
  }
  const dorsumSymPct = dorsumSymErrs.length
    ? (dorsumSymErrs.reduce((s, x) => s + x, 0) / dorsumSymErrs.length) * 100
    : null;

  const eyeMicroSym = {
    ctDiff: ctA != null && ctB != null ? Math.abs(ctA - ctB) : null,
    btDiff: btA != null && btB != null ? Math.abs(btA - btB) : null,
    mcaDiff: mcaA != null && mcaB != null ? Math.abs(mcaA - mcaB) : null,
    earDiff: Math.abs(earA - earB),
    dorsumSymPct,
  };

  return {
    symmetry,
    geom: { scleralShow, ptosisMrd1, nawRatio, lipFullnessPct },
    pixel: {
      skinL, skinA, skinB, skinStdDeltaE,
      undereyeDeltaL, sclera, limbalContrast,
      irisL: irisPatch?.L ?? null,
      scleraRedCast,
    },
    contrast: {
      globalHairSkin,
      localBrowSkin,
      orbitalLimbal: limbalContrast,
      lipDeltaA,
      lipDeltaL,
      lawsOrderOk,
      meanContrast,
    },
    angularity2d: {
      cjr,
      parCompactness,
      jawEdgeContrast,
    },
    v2: {
      browLengthRatio,
      irisToPfl,
      radixWidthPct,
      dorsumWidthPct,
      cranialWidthRatio,
      neckToBizygoPct,
      lowerFaceIndex,
      radixHeightToPupil,
      eyeMicroSym,
      guides: {
        browTailImgA: browTailA ? unrot(browTailA) : P.browPeakA,
        browTailImgB: browTailB ? unrot(browTailB) : P.browPeakB,
        rIrisA,
        rIrisB,
        radixImgA: radixA ? unrot(radixA) : null,
        radixImgB: radixB ? unrot(radixB) : null,
        dorsumImgA: dorsumA ? unrot(dorsumA) : null,
        dorsumImgB: dorsumB ? unrot(dorsumB) : null,
        cranImgA: cranialW ? unrot({ x: cranCenterX - cranialW / 2, y: cranY }) : P.templeA,
        cranImgB: cranialW ? unrot({ x: cranCenterX + cranialW / 2, y: cranY }) : P.templeB,
      },
    },
    coloring: {
      swatches,
      itaDeg,
      phototypeRu: itaPhototypeRu(itaDeg),
      contrastLevelRu,
    },
    gate: { yawDeg, leftRightDeltaL, highlightClip, lightingOk, warnings },
    guides: { cheekLCtr, cheekRCtr, fCenter, lipCenter },
  };
}
