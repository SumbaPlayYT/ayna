// Ayna — Scoring engine for Misc/Features, Angularity, Dimorphism, Archetypes & Overall 4-pillar score.
// Uniform penalty rule: numeric point scales & deductions are identical across all ethnicities.

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export async function loadMiscSheet() {
  const res = await fetch("data/misc_features.json");
  if (!res.ok) throw new Error("Не удалось загрузить таблицу Misc");
  return res.json();
}

export async function loadPillarsSheet() {
  const res = await fetch("data/pillars_ang_dimo.json");
  if (!res.ok) throw new Error("Не удалось загрузить таблицу Angularity / Dimorphism");
  return res.json();
}

// ---------- Shared tier mappers (no duplicated loops) ----------
// Lower-is-better: thresholds length = nTiers - 1 (upper edge of T1..T_{n-1}).
function mapLowerBetter(val, edges, scores, smooth = false) {
  if (!Number.isFinite(val)) return null;
  const maxTier = scores.length;
  let tier = maxTier;
  for (let i = 0; i < edges.length; i++) {
    if (val <= edges[i]) { tier = i + 1; break; }
  }
  let points = scores[tier - 1];
  if (smooth) {
    if (val <= edges[0]) points = scores[0];
    else {
      let matched = false;
      for (let i = 1; i < edges.length; i++) {
        if (val <= edges[i]) {
          const t = (val - edges[i - 1]) / Math.max(1e-6, edges[i] - edges[i - 1]);
          points = scores[i - 1] + t * (scores[i] - scores[i - 1]);
          matched = true;
          break;
        }
      }
      if (!matched) {
        const lastEdge = edges[edges.length - 1];
        const span = Math.max(1e-6, lastEdge - (edges[edges.length - 2] ?? 0));
        const t = clamp((val - lastEdge) / span, 0, 1);
        points = scores[edges.length - 1] + t * (scores[maxTier - 1] - scores[edges.length - 1]);
      }
    }
  }
  return { tier, maxTier, points, rawVal: val };
}

// Higher-is-better: edges = lower edge of T1..T_{n-1}, descending.
function mapHigherBetter(val, edges, scores, smooth = false) {
  if (!Number.isFinite(val)) return null;
  const maxTier = scores.length;
  let tier = maxTier;
  for (let i = 0; i < edges.length; i++) {
    if (val >= edges[i]) { tier = i + 1; break; }
  }
  let points = scores[tier - 1];
  if (smooth) {
    if (val >= edges[0]) points = scores[0];
    else {
      let matched = false;
      for (let i = 1; i < edges.length; i++) {
        if (val >= edges[i]) {
          const t = (edges[i - 1] - val) / Math.max(1e-6, edges[i - 1] - edges[i]);
          points = scores[i - 1] + t * (scores[i] - scores[i - 1]);
          matched = true;
          break;
        }
      }
      if (!matched) {
        const lastEdge = edges[edges.length - 1];
        const span = Math.max(1e-6, (edges[edges.length - 2] ?? lastEdge * 1.5) - lastEdge);
        const t = clamp((lastEdge - val) / span, 0, 1);
        points = scores[edges.length - 1] + t * (scores[maxTier - 1] - scores[edges.length - 1]);
      }
    }
  }
  return { tier, maxTier, points, rawVal: val };
}

// Distance from target range [lo, hi]: 0 inside ideal, mapped by deviation steps.
function mapBand(val, lo, hi, devEdges, scores, smooth = false) {
  if (!Number.isFinite(val)) return null;
  const d = val < lo ? lo - val : val > hi ? val - hi : 0;
  const res = mapLowerBetter(d, devEdges, scores, smooth);
  return { ...res, rawVal: val };
}

// Linear interpolation score in [0..1] from [bad, good] (directional helper for composites).
function unitGood(v, bad, good) {
  if (!Number.isFinite(v)) return null;
  return clamp((v - bad) / (good - bad), 0, 1);
}

// Helper: combine multiple optional 0..1 components by average
function avgUnit(arr) {
  const valid = arr.filter((x) => x != null && Number.isFinite(x));
  return valid.length ? valid.reduce((s, x) => s + x, 0) / valid.length : null;
}

// =====================================================================
// 1. MISC / FEATURES SCORER (47 Rizza items, uniform penalties)
// =====================================================================
function autoMiscMetric(item, cv, { norm = "asian", gender = "male", mode = "tiers" }) {
  if (!cv) return null;
  const smooth = mode === "smooth";
  const s = item.scores;
  const { symmetry, geom, pixel, contrast } = cv;

  switch (item.id) {
    case 201: return mapLowerBetter(symmetry.eyes, [1.5, 2.4, 3.5, 5.0, 7.2], s, smooth);
    case 202: return mapLowerBetter(symmetry.jaw, [2.2, 3.5, 5.0, 7.0, 9.5], s, smooth);
    case 203: return mapLowerBetter(symmetry.ears, [2.0, 3.2, 4.8, 6.8, 9.5], s, smooth);
    case 204: return mapLowerBetter(symmetry.nose, [1.6, 2.6, 3.8, 5.5, 7.8], s, smooth);
    case 205: return mapLowerBetter(symmetry.brows, [1.8, 2.8, 4.2, 6.0, 8.5], s, smooth);
    case 206: return mapLowerBetter(symmetry.mouth, [1.6, 2.6, 3.8, 5.5, 7.8], s, smooth);
    case 207: return mapLowerBetter(pixel.undereyeDeltaL, [3.0, 6.0, 10.0, 14.5, 20.0, 27.0], s, smooth);
    case 211: return mapLowerBetter(geom.scleralShow, [0.5, 4.0, 8.5, 14.0, 21.0, 29.0], s, smooth);
    case 236: return mapHigherBetter(geom.ptosisMrd1, [0.64, 0.54, 0.44, 0.34, 0.24], s, smooth);
    case 213: {
      if (!pixel.sclera) return null;
      // Composite sclera clarity index (0..100): high L*, low a* (redness), low b* (yellowing)
      const qL = unitGood(pixel.sclera.L, 52, 84);
      const qA = unitGood(pixel.sclera.a, 14, 1);
      const qB = unitGood(pixel.sclera.b, 16, 2);
      const idx = avgUnit([qL, qA, qB]) * 100;
      return mapHigherBetter(idx, [82, 70, 58, 45, 30], s, smooth);
    }
    case 214: {
      if (norm === "asian") {
        // Uniform scores array, evaluated strictly by limbal ring clarity & sclera contrast (no iris color penalty!)
        return mapHigherBetter(pixel.limbalContrast, [22, 16, 11, 7, 3.5], s, smooth);
      }
      // European Rizza criteria: brighter iris + clear limbal ring
      if (pixel.irisL == null) return null;
      const euroIdx = pixel.irisL * 0.65 + (pixel.limbalContrast ?? 12) * 0.85;
      return mapHigherBetter(euroIdx, [48, 39, 31, 23, 16], s, smooth);
    }
    case 216: {
      // Alar width relative to intercanthal distance (NAW)
      const band = norm === "asian" ? [0.95, 1.18] : [0.88, 1.05];
      return mapBand(geom.nawRatio, band[0], band[1], [0.00, 0.06, 0.13, 0.22, 0.34], s, smooth);
    }
    case 223: {
      return mapBand(geom.lipFullnessPct, 21, 31, [0.0, 3.0, 6.5, 10.5, 15.0], s, smooth);
    }
    case 247: {
      // 4-point facial contrast (looksmax.org 2215184 / 2471004 / 753433 + Russell)
      const g = unitGood(contrast.globalHairSkin, 8, 42);
      const b = unitGood(contrast.localBrowSkin, 6, 30);
      const o = unitGood(contrast.orbitalLimbal, 4, 24);
      // Gender-aware lip contrast: higher target for female; moderate healthy contrast for male
      const lipTgt = gender === "female"
        ? unitGood(contrast.lipDeltaA, 2, 14)
        : (contrast.lipDeltaA != null ? 1 - clamp(Math.abs(contrast.lipDeltaA - 6.5) / 10, 0, 1) : null);
      const lawBonus = contrast.lawsOrderOk ? 1 : 0.72;
      const base = avgUnit([g, b, b, o, lipTgt]); // brow emphasized for local upper-face framing
      if (base == null) return null;
      const idx = base * lawBonus * 100;
      return mapHigherBetter(idx, [78, 62, 46, 28], s, smooth);
    }
    default:
      return null;
  }
}

function fmtMiscVal(id, rawVal) {
  if (rawVal == null || !Number.isFinite(rawVal)) return null;
  if (id >= 201 && id <= 206) return `откл. ${rawVal.toFixed(1)}%`;
  if (id === 207) return `тень ${rawVal >= 0 ? "+" : ""}${Math.round(rawVal)}%`;
  if (id === 211) return `${rawVal.toFixed(1)}%`;
  if (id === 213 || id === 247) return `${rawVal.toFixed(0)} / 100`;
  if (id === 214) return `контраст ${Math.round(rawVal)}%`;
  if (id === 216) return `${rawVal.toFixed(2)}× (к глазам)`;
  if (id === 223) return `${rawVal.toFixed(1)}%`;
  if (id === 236) return `открыт. ${Math.round(rawVal * 100)}%`;
  return rawVal.toFixed(1);
}

export function scoreMiscAll(cv, sheet, { norm = "asian", gender = "male", mode = "tiers", manualTiers = {} } = {}) {
  const perMetric = {};
  const catAcc = {};
  for (const c of sheet.categories) catAcc[c.key] = { ru: c.ru, earned: 0, max: 0, n: 0, of: 0 };

  let earnedSum = 0, maxSum = 0, autoCount = 0, manualRatedCount = 0, manualTotalCount = 0;

  for (const item of sheet.items) {
    const ca = catAcc[item.category];
    if (ca) ca.of += 1;
    if (item.measure_mode === "manual") manualTotalCount += 1;

    const maxTier = item.scores.length;
    const maxPoints = item.scores[0];
    const override = manualTiers[item.id];
    const hasOverride = Number.isInteger(override) && override >= 1 && override <= maxTier;

    let entry = null;
    if (item.measure_mode === "manual") {
      if (hasOverride) {
        const points = item.scores[override - 1];
        entry = {
          tier: override, maxTier, points, maxPoints,
          score100: clamp((points / maxPoints) * 100, 0, 100),
          manual: true, rawVal: null, valText: null,
        };
        manualRatedCount += 1;
      }
    } else if (hasOverride) {
      const autoRes = autoMiscMetric(item, cv, { norm, gender, mode });
      const points = item.scores[override - 1];
      entry = {
        tier: override, maxTier, points, maxPoints,
        score100: clamp((points / maxPoints) * 100, 0, 100),
        manual: true, rawVal: autoRes?.rawVal ?? null, valText: fmtMiscVal(item.id, autoRes?.rawVal),
      };
      autoCount += 1;
    } else {
      const autoRes = autoMiscMetric(item, cv, { norm, gender, mode });
      if (autoRes) {
        entry = {
          tier: autoRes.tier, maxTier, points: autoRes.points, maxPoints,
          score100: clamp((autoRes.points / maxPoints) * 100, 0, 100),
          manual: false, rawVal: autoRes.rawVal, valText: fmtMiscVal(item.id, autoRes.rawVal),
        };
        autoCount += 1;
      }
    }

    perMetric[item.code] = entry;
    if (!entry) continue;

    earnedSum += entry.points;
    maxSum += maxPoints;
    if (ca) {
      ca.earned += entry.points;
      ca.max += maxPoints;
      ca.n += 1;
    }
  }

  const groupScores = {};
  for (const [k, ca] of Object.entries(catAcc)) {
    if (ca.n > 0) {
      groupScores[k] = {
        avg: clamp((ca.earned / ca.max) * 100, 0, 100),
        earned: ca.earned, max: ca.max, n: ca.n, of: ca.of,
      };
    }
  }

  const rawScore10 = maxSum > 0 ? (earnedSum / maxSum) * 10 : 0;
  const score10 = clamp(rawScore10, 0, 10);
  return {
    perMetric,
    groupScores,
    earnedSum,
    maxSum,
    rawScore10,
    score10,
    total: score10 * 10,
    autoCount,
    manualRatedCount,
    manualTotalCount,
    ratedCount: autoCount + manualRatedCount,
  };
}

// Helper: resolve metric key across real computed names and legacy shorthands
function pickVal(obj, ...keys) {
  if (!obj) return null;
  for (const k of keys) {
    if (obj[k] != null && Number.isFinite(obj[k])) return obj[k];
  }
  return null;
}

// =====================================================================
// 2. ANGULARITY SCORER (10 Rizza items, max 165)
// =====================================================================
function autoAngularityMetric(item, cv, frontalValues, profileValues, { mode = "tiers" }) {
  const smooth = mode === "smooth";
  const s = item.scores;
  const fv = frontalValues || {};
  const pv = profileValues || {};
  const a2 = cv?.angularity2d || {};
  const bigonial = pickVal(fv, "BIGONIAL W", "BIGONIAL");
  const ctpr = pickVal(fv, "CTPR", "CHIN_PHILTRUM");
  const gonial = pickVal(pv, "GONIAL");
  const maxProj = pickVal(pv, "MAXILLA_PROJ");
  const convG = pickVal(pv, "CONVEXITY_G", "FACIAL_CONVEXITY");
  const ramusMand = pickVal(pv, "RAMUS_MAND", "RAMUS_MANDIBLE");
  const cma = pickVal(pv, "SUBMENTAL", "CMA");

  switch (item.id) {
    case 301: { // Mandible visibility (front)
      const qBig = bigonial != null ? unitGood(bigonial, 74, 90) : null;
      const qGrad = a2.jawEdgeContrast != null ? unitGood(a2.jawEdgeContrast, 0.9, 4.2) : null;
      const u = avgUnit([qBig, qGrad, qGrad]);
      return u != null ? mapHigherBetter(u * 100, [82, 69, 56, 44, 32, 20], s, smooth) : null;
    }
    case 303: { // Gonion sharpness
      const qJfa = fv.JFA != null ? 1 - clamp(Math.abs(fv.JFA - 89) / 14, 0, 1) : null;
      const qGa = gonial != null ? 1 - clamp(Math.abs(gonial - 118) / 18, 0, 1) : null;
      const qGrad = a2.jawEdgeContrast != null ? unitGood(a2.jawEdgeContrast, 0.9, 4.2) : null;
      const u = avgUnit([qJfa, qGa, qGrad]);
      return u != null ? mapHigherBetter(u * 100, [82, 69, 56, 44, 32, 20], s, smooth) : null;
    }
    case 304: { // Facial depth (from profile if present)
      if (maxProj == null && convG == null) return null;
      const qMax = maxProj != null ? 1 - clamp(Math.abs(maxProj - 0.92) / 0.35, 0, 1) : null;
      const qConv = convG != null ? 1 - clamp(Math.abs(convG - 169) / 12, 0, 1) : null;
      const u = avgUnit([qMax, qConv]);
      return u != null ? mapHigherBetter(u * 100, [84, 71, 58, 45, 33, 20], s, smooth) : null;
    }
    case 305: { // Mandible & ramus (from profile if present)
      if (ramusMand == null) return null;
      const qRam = unitGood(ramusMand, 0.42, 0.72);
      const qJfa = fv.JFA != null ? 1 - clamp(Math.abs(fv.JFA - 89) / 14, 0, 1) : null;
      const u = avgUnit([qRam, qRam, qJfa]);
      return u != null ? mapHigherBetter(u * 100, [82, 68, 55, 42, 30, 18], s, smooth) : null;
    }
    case 308: { // Chin angularity
      if (ctpr == null && fv.JFA == null) return null;
      const qCp = ctpr != null ? 1 - clamp(Math.abs(ctpr - 2.3) / 0.85, 0, 1) : null;
      const qJfa = fv.JFA != null ? 1 - clamp(Math.abs(fv.JFA - 89) / 15, 0, 1) : null;
      const u = avgUnit([qCp, qJfa]);
      return u != null ? mapHigherBetter(u * 100, [83, 70, 57, 45, 33, 20], s, smooth) : null;
    }
    case 309: { // Lower/midface fat (CJR + PAR + profile CMA)
      const qCjr = a2.cjr != null ? unitGood(a2.cjr, 1.04, 1.24) : null;
      const qCma = cma != null ? unitGood(cma, 132, 102) : null;
      const qPar = a2.parCompactness != null ? unitGood(a2.parCompactness, 1.18, 1.38) : null;
      const u = avgUnit([qCjr, qPar, qCma]);
      return u != null ? mapHigherBetter(u * 100, [82, 68, 55, 43, 30, 18], s, smooth) : null;
    }
    default:
      return null;
  }
}

export function scoreAngularityAll(cv, frontalValues, profileValues, sheet, { mode = "tiers", manualTiers = {} } = {}) {
  const ang = sheet.angularity;
  const perMetric = {};
  const catAcc = {
    lower_third: { earned: 0, max: 0, n: 0, of: 0 },
    midface: { earned: 0, max: 0, n: 0, of: 0 },
  };
  let earnedSum = 0, maxSum = 0, autoCount = 0, manualRatedCount = 0, manualTotalCount = 0;

  for (const item of ang.items) {
    const ca = catAcc[item.category];
    if (ca) ca.of += 1;
    const autoCandidate = item.measure_mode !== "manual" ? autoAngularityMetric(item, cv, frontalValues, profileValues, { mode }) : null;
    const isActuallyManual = item.measure_mode === "manual" || !autoCandidate;
    if (isActuallyManual) manualTotalCount += 1;

    const maxTier = item.scores.length;
    const maxPoints = item.scores[0];
    const override = manualTiers[item.id];
    const hasOverride = Number.isInteger(override) && override >= 1 && override <= maxTier;

    let entry = null;
    if (hasOverride) {
      const points = item.scores[override - 1];
      entry = {
        tier: override, maxTier, points, maxPoints,
        score100: clamp((points / maxPoints) * 100, 0, 100),
        manual: true, rawVal: autoCandidate?.rawVal ?? null,
        valText: autoCandidate?.rawVal != null ? `${autoCandidate.rawVal.toFixed(0)} / 100` : null,
      };
      if (isActuallyManual) manualRatedCount += 1;
      else autoCount += 1;
    } else if (autoCandidate) {
      entry = {
        tier: autoCandidate.tier, maxTier, points: autoCandidate.points, maxPoints,
        score100: clamp((autoCandidate.points / maxPoints) * 100, 0, 100),
        manual: false, rawVal: autoCandidate.rawVal,
        valText: `${autoCandidate.rawVal.toFixed(0)} / 100`,
      };
      autoCount += 1;
    }

    perMetric[item.code] = entry;
    if (!entry) continue;

    earnedSum += entry.points;
    maxSum += maxPoints;
    if (ca) {
      ca.earned += entry.points;
      ca.max += maxPoints;
      ca.n += 1;
    }
  }

  const groupScores = {};
  for (const [k, ca] of Object.entries(catAcc)) {
    if (ca.n > 0) groupScores[k] = { avg: (ca.earned / ca.max) * 100, earned: ca.earned, max: ca.max, n: ca.n, of: ca.of };
  }
  const score10 = maxSum > 0 ? clamp((earnedSum / maxSum) * 10, 0, 10) : 0;
  return {
    perMetric, groupScores, earnedSum, maxSum, score10, total: score10 * 10,
    autoCount, manualRatedCount, manualTotalCount, ratedCount: autoCount + manualRatedCount,
  };
}

// =====================================================================
// 3. DIMORPHISM SCORER (Supports "rizza" 15 items & "weighted" 11 items)
// =====================================================================
function autoDimorphismMetric(item, cv, fv, pv, { gender = "male", mode = "tiers" }) {
  const smooth = mode === "smooth";
  const s = item.scores;
  const f = fv || {};
  const p = pv || {};
  const isF = gender === "female";

  const bigonial = pickVal(f, "BIGONIAL W", "BIGONIAL");
  const browSetness = pickVal(f, "BROW SETNESS", "BROW_SETNESS");
  const browTilt = pickVal(f, "BROW TILT", "BROW_TILT");
  const neckWidth = pickVal(f, "NECK WIDTH", "NECK_WIDTH");
  const thirdLow = pickVal(f, "LOWER THIRD", "THIRD_LOW");
  const thirdMid = pickVal(f, "MIDDLE THIRD", "THIRD_MID");
  const ctpr = pickVal(f, "CTPR", "CHIN_PHILTRUM");
  const canthal = pickVal(f, "CANTHAL TILT", "CANTHAL");
  const bitemporal = pickVal(f, "BITEMPORAL W", "BITEMPORAL");

  const nfa = pickVal(p, "NASOFRONTAL", "NFA");
  const browSlope = pickVal(p, "BROWRIDGE", "BROW_SLOPE");
  const gonial = pickVal(p, "GONIAL");
  const ramusMand = pickVal(p, "RAMUS_MAND", "RAMUS_MANDIBLE");

  switch (item.id) {
    // --- Rizza 15 items (#401–#415) ---
    case 401: return bigonial != null ? mapBand(bigonial, isF ? 82 : 87, isF ? 88 : 93, [0, 2.5, 5.5, 9.0], s, smooth) : null;
    case 402: return nfa != null ? mapBand(nfa, isF ? 123 : 102, isF ? 137 : 121, [0, 5, 11, 18], s, smooth) : null;
    case 403: return browSlope != null ? mapBand(browSlope, isF ? 8 : 17, isF ? 17 : 26, [0, 3, 7, 11], s, smooth) : null;
    case 404: {
      if (browSetness == null && browTilt == null) return null;
      const qSet = browSetness != null ? (isF ? unitGood(browSetness, 96, 84) : unitGood(browSetness, 82, 95)) : null;
      const qTilt = browTilt != null ? (isF ? 1 - clamp(Math.abs(browTilt - 15) / 10, 0, 1) : 1 - clamp(Math.abs(browTilt - 7) / 9, 0, 1)) : null;
      const u = avgUnit([qSet, qTilt]);
      return u != null ? mapHigherBetter(u * 100, [82, 67, 52, 35], s, smooth) : null;
    }
    case 405: return neckWidth != null ? mapBand(neckWidth, isF ? 75 : 90, isF ? 84 : 102, [0, 5, 11, 18], s, smooth) : null;
    case 406: {
      if (thirdLow == null || thirdMid == null) return null;
      const u = isF ? 1 - clamp(Math.abs(thirdMid - 34.5) / 5, 0, 1) : unitGood(thirdLow, 29, 36);
      return mapHigherBetter(u * 100, [82, 66, 50, 32], s, smooth);
    }
    case 407: return f.TFWHR != null ? mapBand(f.TFWHR, isF ? 1.28 : 1.33, isF ? 1.33 : 1.39, [0, 0.04, 0.08, 0.13], s, smooth) : null;
    case 408: return gonial != null ? mapBand(gonial, isF ? 123 : 110, isF ? 131 : 118, [0, 4, 9, 15], s, smooth) : null;
    case 409: return f.EAR != null ? mapBand(f.EAR, isF ? 2.5 : 3.0, isF ? 3.2 : 3.7, [0, 0.25, 0.55, 0.9], s, smooth) : null;
    case 410: {
      if (ctpr == null && f.JFA == null) return null;
      const qCp = ctpr != null ? (isF ? 1 - clamp(Math.abs(ctpr - 2.15) / 0.8, 0, 1) : unitGood(ctpr, 1.7, 2.5)) : null;
      const qJfa = f.JFA != null ? (isF ? unitGood(f.JFA, 84, 96) : 1 - clamp(Math.abs(f.JFA - 88) / 12, 0, 1)) : null;
      const u = avgUnit([qCp, qJfa]);
      return u != null ? mapHigherBetter(u * 100, [82, 67, 52, 34], s, smooth) : null;
    }
    case 411: return ramusMand != null ? mapBand(ramusMand, isF ? 0.54 : 0.62, isF ? 0.66 : 0.80, [0, 0.06, 0.13, 0.21], s, smooth) : null;
    case 412: return canthal != null ? mapBand(canthal, isF ? 6.5 : 3.0, isF ? 9.5 : 6.0, [0, 2.0, 4.5, 7.5], s, smooth) : null;
    case 414: {
      const lp = cv?.geom?.lipFullnessPct;
      if (lp == null) return null;
      return mapBand(lp, isF ? 27 : 20, isF ? 35 : 26, [0, 3.0, 6.5, 10.5], s, smooth);
    }

    // --- Weighted dimorphism items (#501–#511) ---
    case 502: return nfa != null ? mapBand(nfa, isF ? 120 : 106, isF ? 137 : 126, [0, 6, 13, 21], s, smooth) : null;
    case 503: {
      if (ctpr == null && f.JFA == null) return null;
      const u = avgUnit([
        ctpr != null ? (isF ? 1 - clamp(Math.abs(ctpr - 2.15) / 0.8, 0, 1) : unitGood(ctpr, 1.7, 2.55)) : null,
        f.JFA != null ? (isF ? unitGood(f.JFA, 84, 96) : 1 - clamp(Math.abs(f.JFA - 89) / 13, 0, 1)) : null,
      ]);
      return u != null ? mapHigherBetter(u * 100, [82, 66, 50, 34], s, smooth) : null;
    }
    case 504: { // Buccal fat proxy
      const cjr = cv?.angularity2d?.cjr;
      if (cjr == null) return null;
      const u = isF ? 1 - clamp(Math.abs(cjr - 1.09) / 0.15, 0, 1) : unitGood(cjr, 1.03, 1.24);
      return mapHigherBetter(u * 100, [80, 65, 50, 34], s, smooth);
    }
    case 505: return ramusMand != null ? mapBand(ramusMand, isF ? 0.54 : 0.62, isF ? 0.66 : 0.80, [0, 0.06, 0.13, 0.21], s, smooth) : null;
    case 506: return bigonial != null ? mapBand(bigonial, isF ? 82 : 86, isF ? 88 : 93, [0, 2.5, 5.5, 9.0], s, smooth) : null;
    case 507: return bitemporal != null ? mapBand(bitemporal, isF ? 80 : 84, isF ? 92 : 93, [0, 3, 6.5, 11], s, smooth) : null;
    case 510: {
      const fwhr = f.FWHR;
      const cjr = cv?.angularity2d?.cjr;
      if (fwhr == null && cjr == null) return null;
      const u = avgUnit([
        fwhr != null ? (isF ? 1 - clamp(Math.abs(fwhr - 1.92) / 0.25, 0, 1) : unitGood(fwhr, 1.75, 2.04)) : null,
        cjr != null ? (isF ? unitGood(cjr, 1.02, 1.15) : unitGood(cjr, 1.05, 1.24)) : null,
      ]);
      return u != null ? mapHigherBetter(u * 100, [82, 66, 50, 34], s, smooth) : null;
    }
    case 511: {
      const lp = cv?.geom?.lipFullnessPct;
      if (lp == null) return null;
      return mapBand(lp, isF ? 27 : 20, isF ? 35 : 26, [0, 3.0, 6.5, 10.5], s, smooth);
    }
    default:
      return null;
  }
}

function fmtDimVal(id, rawVal, pv) {
  if (rawVal == null || !Number.isFinite(rawVal)) return null;
  if (id === 401 || id === 405 || id === 414 || id === 506 || id === 507 || id === 511) return `${rawVal.toFixed(1)}%`;
  if ((id === 402 || id === 403 || id === 408 || id === 412 || id === 502) && (pv || id === 412)) return `${rawVal.toFixed(1)}°`;
  if (id === 407 || id === 409 || id === 411 || id === 505) return rawVal.toFixed(2);
  return `${rawVal.toFixed(0)} / 100`;
}

export function scoreDimorphismAll(cv, frontalValues, profileValues, sheet, { gender = "male", variant = "rizza", mode = "tiers", manualTiers = {} } = {}) {
  const isWeighted = variant === "weighted";
  const cfg = isWeighted ? sheet.dimorphism_weighted : sheet.dimorphism_rizza;
  const perMetric = {};
  const catAcc = {
    bone: { earned: 0, max: 0, minSum: 0, n: 0, of: 0 },
    eyes: { earned: 0, max: 0, minSum: 0, n: 0, of: 0 },
    soft: { earned: 0, max: 0, minSum: 0, n: 0, of: 0 },
  };
  let earnedSum = 0, maxSum = 0, minSum = 0, autoCount = 0, manualRatedCount = 0, manualTotalCount = 0;

  for (const item of cfg.items) {
    const ca = catAcc[item.category];
    if (ca) ca.of += 1;
    const autoCandidate = item.measure_mode !== "manual"
      ? autoDimorphismMetric(item, cv, frontalValues, profileValues, { gender, mode })
      : null;
    const isActuallyManual = item.measure_mode === "manual" || !autoCandidate;
    if (isActuallyManual) manualTotalCount += 1;

    const maxTier = item.scores.length;
    const maxPoints = item.scores[0];
    const minPoints = item.scores[maxTier - 1];
    const override = manualTiers[item.id];
    const hasOverride = Number.isInteger(override) && override >= 1 && override <= maxTier;

    let entry = null;
    if (hasOverride) {
      const points = item.scores[override - 1];
      entry = {
        tier: override, maxTier, points, maxPoints, minPoints,
        score100: clamp(((points - (isWeighted ? minPoints : 0)) / (maxPoints - (isWeighted ? minPoints : 0))) * 100, 0, 100),
        manual: true, rawVal: autoCandidate?.rawVal ?? null,
        valText: fmtDimVal(item.id, autoCandidate?.rawVal, profileValues),
      };
      if (isActuallyManual) manualRatedCount += 1;
      else autoCount += 1;
    } else if (autoCandidate) {
      entry = {
        tier: autoCandidate.tier, maxTier, points: autoCandidate.points, maxPoints, minPoints,
        score100: clamp(((autoCandidate.points - (isWeighted ? minPoints : 0)) / (maxPoints - (isWeighted ? minPoints : 0))) * 100, 0, 100),
        manual: false, rawVal: autoCandidate.rawVal,
        valText: fmtDimVal(item.id, autoCandidate.rawVal, profileValues),
      };
      autoCount += 1;
    }

    perMetric[item.code] = entry;
    if (!entry) continue;

    earnedSum += entry.points;
    maxSum += maxPoints;
    minSum += minPoints;
    if (ca) {
      ca.earned += entry.points;
      ca.max += maxPoints;
      ca.minSum += minPoints;
      ca.n += 1;
    }
  }

  const norm10 = (earned, max, min) => {
    if (isWeighted) {
      const denom = max - min;
      return denom > 0 ? clamp(((earned - min) / denom) * 10, 0, 10) : 0;
    }
    return max > 0 ? clamp((earned / max) * 10, 0, 10) : 0;
  };

  const groupScores = {};
  for (const [k, ca] of Object.entries(catAcc)) {
    if (ca.n > 0) groupScores[k] = { avg: norm10(ca.earned, ca.max, ca.minSum) * 10, earned: ca.earned, max: ca.max, n: ca.n, of: ca.of };
  }

  const score10 = norm10(earnedSum, maxSum, minSum);
  const ogreWarning = gender === "male" && score10 >= 8.8;
  return {
    perMetric, groupScores, earnedSum, maxSum, minSum, score10, total: score10 * 10,
    autoCount, manualRatedCount, manualTotalCount, ratedCount: autoCount + manualRatedCount,
    ogreWarning,
  };
}

// =====================================================================
// 4. ARCHETYPE CLASSIFIER (Informational profile layer — 0 penalty)
// =====================================================================
export function classifyArchetype({ frontalValues, profileValues, cv, dimoScore10, angScore10, gender = "male", norm = "asian" } = {}) {
  const fv = frontalValues || {};
  const pv = profileValues || {};
  const con = cv?.contrast || {};

  const fvBrowSet = pickVal(fv, "BROW SETNESS", "BROW_SETNESS");
  const fvCanthal = pickVal(fv, "CANTHAL TILT", "CANTHAL");
  const pvNfa = pickVal(pv, "NASOFRONTAL", "NFA");

  // Axis 1: Trust (0 = Low-Trust / Hunter, 100 = High-Trust / Approachable)
  const trustParts = [
    fv.EAR != null ? unitGood(fv.EAR, 3.8, 2.3) : null, // rounder eyes = higher trust
    fvBrowSet != null ? unitGood(fvBrowSet, 96, 83) : null, // higher brows = higher trust
    fvCanthal != null ? (1 - clamp(Math.abs(fvCanthal - 4) / 7, 0, 1)) : null,
    pvNfa != null ? unitGood(pvNfa, 110, 138) : null,
  ];
  const trust = Math.round((avgUnit(trustParts) ?? 0.5) * 100);

  // Axis 2: Dimorphism (0..100)
  const dimorphism = Math.round((dimoScore10 != null ? dimoScore10 / 10 : 0.55) * 100);

  // Axis 3: Visual Weight (0 = soft delicacy, 100 = bold high-contrast)
  const vwParts = [
    con.meanContrast != null ? unitGood(con.meanContrast, 14, 44) : null,
    cv?.geom?.lipFullnessPct != null ? unitGood(cv.geom.lipFullnessPct, 18, 33) : null,
    fv.BROW_THICKNESS != null ? unitGood(fv.BROW_THICKNESS, 18, 34) : null,
  ];
  const visualWeight = Math.round((avgUnit(vwParts) ?? 0.5) * 100);

  // Axis 4: Bone structure (100) vs soft tissue (0)
  const boneVsSoft = Math.round((angScore10 != null ? angScore10 / 10 : 0.55) * 100);

  let title = "", en = "", desc = "";

  if (gender === "female") {
    if (trust >= 58 && visualWeight < 52) {
      title = "Деликатный / Мягкая классика";
      en = "Soft Classic";
      desc = "Высокая гармония, открытый спокойный взгляд, минимум тяжёлых линий — выигрывает от чистого натурального стиля.";
    } else if (trust >= 58) {
      title = "Юный / Кукольный";
      en = "Youthful / Doll";
      desc = "Неотения и открытый взгляд — акцент на свежести кожи, выразительных глазах и мягких переходах.";
    } else if (visualWeight >= 56 && boneVsSoft >= 55) {
      title = "Контрастный / Высокая мода";
      en = "High-Contrast / Siren";
      desc = "Приподнятый разрез глаз, высокий контраст и выраженные скулы — яркий выразительный типаж.";
    } else {
      title = "Чёткий / Модельный";
      en = "Sharp / Modelesque";
      desc = "Чёткий угол челюсти и вытянутая линия глаз с собранной нижней третью.";
    }
  } else {
    if (dimorphism >= 78 && trust < 48) {
      title = "Выраженно-маскулинный";
      en = "High-Dimorphism";
      desc = "Сильный костный каркас нижней трети и жёсткий взгляд — важно сохранять здоровье кожи и волос, чтобы избежать избыточной грубости.";
    } else if (dimorphism >= 60 && boneVsSoft >= 58) {
      title = "Maesthetic (Баланс кости и свежести)";
      en = "Maesthetic";
      desc = "Оптимальный баланс: выраженные скулы и челюсть сочетаются с ухоженностью, чистой кожей и молодостью.";
    } else if (trust >= 56 && visualWeight < 55) {
      title = "Мягкий гармоничный (Prettyboy)";
      en = "Youthful / Prettyboy";
      desc = "Ставка на ровную кожу, гармонию пропорций и аккуратную причёску; густая борода и жёсткий контраст здесь обычно мешают.";
    } else if (trust < 48 && visualWeight >= 55) {
      title = "Контрастный Prettyboy";
      en = "High-Contrast Prettyboy";
      desc = "Контраст черт: мягкая основа лица в сочетании с холодным глубоким взглядом и чёткими бровями.";
    } else {
      title = "Классический / Сбалансированный";
      en = "Classic / Balanced";
      desc = "Сбалансированный профиль без резкого перекоса в экстремальную маскулинность или мягкость.";
    }
  }

  return { title, en, desc, axes: { trust, dimorphism, visualWeight, boneVsSoft } };
}

// =====================================================================
// 5. OVERALL 4-PILLAR COMBINER (Rizza + FaceIQ monotonic Power Mean)
// =====================================================================
export function scoreOverall({
  front10 = null, profile10 = null,
  features10 = null, angularity10 = null, dimorphism10 = null,
  gender = "male", formula = "rizza", weightsConfig = null,
} = {}) {
  const cfg = weightsConfig || {
    harmony_split: { front: 0.6, profile: 0.4 },
    weights: {
      male: { harmony: 0.32, features: 0.26, angularity: 0.22, dimorphism: 0.20 },
      female: { harmony: 0.32, features: 0.26, angularity: 0.19, dimorphism: 0.23 },
    },
    imbalance_threshold: 0.5,
    imbalance_factor: 0.5,
    power_mean_p: -0.5,
  };

  const harmony10 = front10 != null && profile10 != null
    ? cfg.harmony_split.front * front10 + cfg.harmony_split.profile * profile10
    : (front10 ?? profile10 ?? null);

  const wMap = cfg.weights[gender] || cfg.weights.male;
  const rawScores = { harmony: harmony10, features: features10, angularity: angularity10, dimorphism: dimorphism10 };
  const activeKeys = Object.keys(wMap).filter((k) => rawScores[k] != null && Number.isFinite(rawScores[k]));
  const activeWeightSum = activeKeys.reduce((s, k) => s + wMap[k], 0);

  if (!activeWeightSum) {
    return {
      harmony10, rawScores, weights: wMap, activeKeys,
      total10: 0, total100: 0, weightedScore: 0, weightedDeviation: 0, imbalancePenalty: 0,
      contributions: {}, impacts: {},
    };
  }

  const evalTotal = (scoresObj) => {
    const normW = {};
    for (const k of activeKeys) normW[k] = wMap[k] / activeWeightSum;

    if (formula === "power") {
      const p = cfg.power_mean_p ?? -0.5;
      let acc = 0;
      for (const k of activeKeys) {
        const x = Math.max(0.25, scoresObj[k]);
        acc += normW[k] * Math.pow(x, p);
      }
      const pm = Math.pow(acc, 1 / p);
      return { total10: clamp(pm, 0, 10), weightedScore: pm, weightedDeviation: 0, imbalancePenalty: 0 };
    }

    // Exact Rizza updateOverallScore formula
    let weightedScore = 0;
    for (const k of activeKeys) weightedScore += normW[k] * scoresObj[k];
    let weightedDeviation = 0;
    for (const k of activeKeys) weightedDeviation += normW[k] * Math.abs(scoresObj[k] - weightedScore);
    const thr = cfg.imbalance_threshold ?? 0.5;
    const fac = cfg.imbalance_factor ?? 0.5;
    const imbalancePenalty = weightedDeviation >= thr ? weightedDeviation * fac : 0;
    const total10 = clamp(weightedScore - imbalancePenalty, 0, 10);
    return { total10, weightedScore, weightedDeviation, imbalancePenalty };
  };

  const res = evalTotal(rawScores);
  const contributions = {};
  const impacts = {};
  for (const k of Object.keys(wMap)) {
    const s = rawScores[k];
    if (s == null) { contributions[k] = null; impacts[k] = null; continue; }
    contributions[k] = (wMap[k] / activeWeightSum) * s;
    const perfect = { ...rawScores, [k]: 10 };
    impacts[k] = Math.max(0, evalTotal(perfect).total10 - res.total10);
  }

  return {
    harmony10,
    rawScores,
    weights: wMap,
    activeKeys,
    total10: res.total10,
    total100: res.total10 * 10,
    weightedScore: res.weightedScore,
    weightedDeviation: res.weightedDeviation,
    imbalancePenalty: res.imbalancePenalty,
    contributions,
    impacts,
  };
}
