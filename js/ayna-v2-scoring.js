// Ayna v2 — Scientifically-calibrated, anti-overrate hierarchical 4-pillar scoring engine.
// Uniform penalties rule: numeric scales, weights, power-mean exponents & Failo Gate are 100% identical across all phenotypes.

import { tiersFor, tierOf } from "./scoring.js";
import { scoreProfileAll } from "./profile-scoring.js";

export const V2_TIER_KEYS = [1, 1.5, 2, 3, 4, 5];
export const V2_TIER_SCORES = {
  1: 96,
  1.5: 82,
  2: 68,
  3: 50,
  4: 28,
  5: 8,
};

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const unitGood = (v, bad, good) => (Number.isFinite(v) ? clamp((v - bad) / (good - bad), 0, 1) : null);
const avgUnit = (arr) => {
  const valid = arr.filter((x) => x != null && Number.isFinite(x));
  return valid.length ? valid.reduce((s, x) => s + x, 0) / valid.length : null;
};

export async function loadAynaV2Sheet() {
  const res = await fetch("data/ayna_v2.json");
  if (!res.ok) throw new Error("Не удалось загрузить спецификацию Ayna v2");
  return res.json();
}

export function tierBadgeClass(tier) {
  if (tier === 1.5) return "t1_5";
  const n = Math.round(Number(tier));
  if (!Number.isFinite(n) || n < 1) return "na";
  return `t${Math.min(7, n)}`;
}

export function fmtTierLabel(tier, compact = false) {
  if (tier == null) return "—";
  if (tier === 1.5) return compact ? "T1.5" : "Tier 1.5";
  return compact ? `T${tier}` : `Tier ${tier}`;
}

export function tierToV2Score(tier) {
  return V2_TIER_SCORES[tier] ?? V2_TIER_SCORES[5];
}

// Smooth & discrete mapping onto [96 (T1), 82 (T1.5), 68 (T2), 50 (T3), 28 (T4), 8 (T5)]
// without step cliffs in smooth mode and with tight T1-T1.5 corridor to prevent overrating.
export function mapV2Deviation(d, devSteps, smooth = false) {
  if (!Number.isFinite(d)) return null;
  const [d2, d3, d4] = devSteps;
  const split15 = d2 * 0.45;

  let tier = 5;
  let points = V2_TIER_SCORES[5];

  if (d <= 0) {
    tier = 1;
    points = V2_TIER_SCORES[1];
  } else if (d <= split15) {
    tier = 1.5;
    points = smooth
      ? 96 - (d / Math.max(1e-6, split15)) * (96 - 82)
      : V2_TIER_SCORES[1.5];
  } else if (d <= d2) {
    tier = 2;
    points = smooth
      ? 82 - ((d - split15) / Math.max(1e-6, d2 - split15)) * (82 - 68)
      : V2_TIER_SCORES[2];
  } else if (d <= d3) {
    tier = 3;
    points = smooth
      ? 68 - ((d - d2) / Math.max(1e-6, d3 - d2)) * (68 - 50)
      : V2_TIER_SCORES[3];
  } else if (d <= d4) {
    tier = 4;
    points = smooth
      ? 50 - ((d - d3) / Math.max(1e-6, d4 - d3)) * (50 - 28)
      : V2_TIER_SCORES[4];
  } else {
    tier = 5;
    const tailSpan = Math.max(1e-6, d4 - d3);
    const t = clamp((d - d4) / tailSpan, 0, 1);
    points = smooth ? 28 - t * (28 - 8) : V2_TIER_SCORES[5];
  }

  return { tier, maxTier: 5, points, score100: clamp(points, 0, 100) };
}

export function mapV2Band(val, lo, hi, devSteps, smooth = false) {
  if (!Number.isFinite(val)) return null;
  const d = val < lo ? lo - val : val > hi ? val - hi : 0;
  const res = mapV2Deviation(d, devSteps, smooth);
  return res ? { ...res, rawVal: val } : null;
}

export function mapV2Lower(val, edges4, smooth = false) {
  const [e1, e2, e3, e4] = edges4;
  return mapV2Band(val, -Infinity, e1, [Math.max(1e-6, e2 - e1), Math.max(1e-6, e3 - e1), Math.max(1e-6, e4 - e1)], smooth);
}

export function mapV2Higher(val, edges4, smooth = false) {
  const [e1, e2, e3, e4] = edges4;
  return mapV2Band(val, e1, Infinity, [Math.max(1e-6, e1 - e2), Math.max(1e-6, e1 - e3), Math.max(1e-6, e1 - e4)], smooth);
}

function powerMean(entries, p = -0.25, floorVal = 5) {
  let wSum = 0;
  for (const e of entries) wSum += e.weight;
  if (wSum <= 0) return null;
  let acc = 0;
  for (const e of entries) {
    const x = Math.max(floorVal, e.val);
    acc += (e.weight / wSum) * Math.pow(x, p);
  }
  return Math.pow(acc, 1 / p);
}

export function fmtV2Val(code, rawVal, unit) {
  if (rawVal == null || !Number.isFinite(rawVal)) return null;
  if (unit === "percent") return `${rawVal.toFixed(1)}%`;
  if (unit === "deg") return `${rawVal.toFixed(1)}°`;
  if (unit === "ratio") return `${rawVal.toFixed(2)}×`;
  if (unit === "score") return `${Math.round(rawVal)} / 100`;
  return rawVal.toFixed(1);
}

// =====================================================================
// 1. HARMONY v2 (Frontal 41 + 5 v2 ratios + Profile 27 + 2 Ear ratios)
// =====================================================================
function scoreFrontalRatioV2(rawVal, r, norm, smooth) {
  if (rawVal == null || !Number.isFinite(rawVal)) return null;
  const t = tiersFor(r, norm);
  const t1 = t[1];
  const high = rawVal > t1.max;
  const d = rawVal < t1.min ? t1.min - rawVal : rawVal > t1.max ? rawVal - t1.max : 0;

  if (d === 0) return { value: rawVal, raw: rawVal, tier: 1, score: V2_TIER_SCORES[1] };

  const edge = (i) => (high ? t[i]?.max : t[i]?.min);
  const e1 = high ? t1.max : t1.min;
  const d2 = edge(2) != null ? Math.abs(edge(2) - e1) : 0;
  const d3 = edge(3) != null ? Math.abs(edge(3) - e1) : 0;
  const d4 = edge(4) != null ? Math.abs(edge(4) - e1) : 0;

  if (d2 > 1e-6 && d3 > d2 && d4 > d3) {
    const m = mapV2Deviation(d, [d2, d3, d4], smooth);
    return { value: rawVal, raw: rawVal, tier: m.tier, score: m.points };
  }
  const origTier = tierOf(rawVal, r, norm);
  const mappedTier = origTier >= 5 ? 5 : origTier;
  return { value: rawVal, raw: rawVal, tier: mappedTier, score: V2_TIER_SCORES[mappedTier] };
}

function autoHarmonySuppVal(code, { cv, pv, gender, norm }) {
  const v2cv = cv?.v2 || {};
  const isF = gender === "female";
  switch (code) {
    case "H_BROW_LEN": return { rawVal: v2cv.browLengthRatio, kind: "band", band: [0.90, 0.95], dev: [0.04, 0.09, 0.14] };
    case "H_IRIS_PFL": return { rawVal: v2cv.irisToPfl, kind: "band", band: [2.85, 3.25], dev: [0.20, 0.40, 0.65] };
    case "H_DORSUM_W": return { rawVal: v2cv.dorsumWidthPct, kind: "band", band: isF ? [25, 32] : [30, 36], dev: isF ? [4, 9, 15] : [5, 11, 18] };
    case "H_RADIX_W": return { rawVal: v2cv.radixWidthPct, kind: "band", band: norm === "asian" ? [38, 50] : [35, 46], dev: [6, 13, 21] };
    case "H_CRANIAL_W": return { rawVal: v2cv.cranialWidthRatio, kind: "band", band: [1.00, 1.07], dev: [0.05, 0.10, 0.16] };
    case "H_EAR_H": return { rawVal: pv?.EAR_HEIGHT ?? null, kind: "lower", edges: [4, 8, 13, 20] };
    case "H_EAR_INC": return { rawVal: pv?.EAR_INCLINATION ?? null, kind: "band", band: [-14, -6], dev: [6, 12, 18] };
    default: return null;
  }
}

function evalHarmonySuppItem(it, ctx, { mode, manualTiers }) {
  const smooth = mode === "smooth";
  const spec = autoHarmonySuppVal(it.code, ctx);
  const rawVal = spec?.rawVal ?? null;
  const override = manualTiers[it.code];
  const hasManual = override != null && V2_TIER_SCORES[override] != null;

  let res = null;
  if (rawVal != null && Number.isFinite(rawVal)) {
    if (spec.kind === "band") res = mapV2Band(rawVal, spec.band[0], spec.band[1], spec.dev, smooth);
    else res = mapV2Lower(rawVal, spec.edges, smooth);
  }
  if (hasManual) {
    const pts = V2_TIER_SCORES[override];
    return {
      code: it.code, value: rawVal, tier: override, score: pts, score100: pts,
      manual: true, valText: fmtV2Val(it.code, rawVal, it.unit),
    };
  }
  if (!res) return null;
  return {
    code: it.code, value: rawVal, tier: res.tier, score: res.points, score100: res.score100,
    manual: false, valText: fmtV2Val(it.code, rawVal, it.unit),
  };
}

export function scoreHarmonyV2({
  fv = null, pv = null, frontSheet = null, profileSheet = null, v2Sheet,
  cv = null, norm = "asian", gender = "male", mode = "tiers",
  profileManualTiers = {}, v2ManualTiers = {}, earPlaced = false,
}) {
  const smooth = mode === "smooth";
  const suppCfg = v2Sheet?.harmony_supplement || { frontal_budget: 0.10, profile_budget: 0.06, frontal_items: [], profile_items: [] };

  // --- Frontal Harmony v2 ---
  let frontV2 = null;
  if (fv && frontSheet) {
    const gw = frontSheet.scoring_model.group_weights;
    const size = {};
    for (const r of frontSheet.ratios) size[r.group] = (size[r.group] || 0) + 1;
    const perMetric = {}, groups = {};
    for (const r of frontSheet.ratios) {
      const raw = fv[r.code];
      if (raw == null) { perMetric[r.code] = null; continue; }
      const entry = scoreFrontalRatioV2(raw, r, norm, smooth);
      perMetric[r.code] = { ...entry, weight: 0 };
      (groups[r.group] ||= []).push(entry.score);
    }
    const groupScores = {};
    for (const [g, arr] of Object.entries(groups)) {
      groupScores[g] = { avg: arr.reduce((a, b) => a + b, 0) / arr.length, n: arr.length, of: size[g] };
    }
    const activeGW = Object.keys(groupScores).reduce((s, g) => s + gw[g], 0);
    const baseTotal = activeGW
      ? Object.entries(groupScores).reduce((s, [g, gs]) => s + (gw[g] / activeGW) * gs.avg, 0)
      : 0;
    for (const r of frontSheet.ratios) {
      if (perMetric[r.code]) perMetric[r.code].weight = activeGW ? (gw[r.group] / activeGW) / groups[r.group].length : 0;
    }

    // 5 new Ayna v2 frontal ratios (10% budget of Frontal v2)
    let suppNum = 0, suppDen = 0, suppCount = 0;
    const suppScores = {};
    for (const it of suppCfg.frontal_items || []) {
      const e = evalHarmonySuppItem(it, { cv, pv: null, gender, norm }, { mode, manualTiers: v2ManualTiers });
      suppScores[it.code] = e;
      if (e) {
        suppNum += it.weight * e.score100;
        suppDen += it.weight;
        suppCount += 1;
      }
    }
    const suppTotalWeight = (suppCfg.frontal_items || []).reduce((s, it) => s + it.weight, 0) || 1;
    if (suppDen > 0) {
      groupScores.V2_SUPP = {
        avg: suppNum / suppDen,
        n: suppCount,
        of: (suppCfg.frontal_items || []).length,
      };
    }
    const suppBudget = suppDen > 0 ? suppCfg.frontal_budget : 0;
    const baseBudget = activeGW > 0 ? (1 - suppBudget) : 0;
    const total = (baseBudget + suppBudget) > 0
      ? (baseBudget * baseTotal + suppBudget * (suppDen > 0 ? suppNum / suppDen : 0)) / (baseBudget + suppBudget)
      : 0;

    const ratedCount = Object.values(perMetric).filter(Boolean).length + suppCount;
    const totalCount = frontSheet.ratios.length + (suppCfg.frontal_items || []).length;
    const covBase = activeGW / (gw.MIR + gw.RWHI + gw.LIR);
    const covSupp = suppDen / suppTotalWeight;
    const coverage = 0.90 * covBase + 0.10 * covSupp;

    frontV2 = {
      perMetric,
      suppScores,
      groupScores,
      baseTotal,
      total,
      score10: total / 10,
      coverage,
      ratedCount,
      totalCount,
    };
  }

  // --- Side Profile Harmony v2 ---
  let profileV2 = null;
  if (pv && profileSheet) {
    const rawProf = scoreProfileAll(pv, profileSheet, mode, gender, profileManualTiers);
    const perMetric = {};
    const groupAcc = {};
    const size = {};
    for (const m of profileSheet.metrics) size[m.group] = (size[m.group] || 0) + 1;

    let earnedSum = 0, maxSum = 0;
    for (const m of profileSheet.metrics) {
      const s = rawProf.perMetric[m.code];
      if (!s) { perMetric[m.code] = null; continue; }
      let v2Tier = s.tier >= 5 ? 5 : s.tier;
      let score100 = V2_TIER_SCORES[v2Tier];
      if (!s.manual && s.tier === 2 && s.score100 >= 84) {
        v2Tier = 1.5;
        score100 = smooth ? 82 + ((s.score100 - 84) / 16) * 14 : V2_TIER_SCORES[1.5];
      } else if (smooth && !s.manual) {
        const u = clamp(s.score100 / 100, 0, 1);
        score100 = u >= 0.85 ? 82 + ((u - 0.85) / 0.15) * 14
          : u >= 0.65 ? 68 + ((u - 0.65) / 0.20) * 14
          : u >= 0.45 ? 50 + ((u - 0.45) / 0.20) * 18
          : u >= 0.20 ? 28 + ((u - 0.20) / 0.25) * 22
          : 8 + (u / 0.20) * 20;
      }
      const points = (score100 / 100) * s.maxPoints;
      const entry = { ...s, tier: v2Tier, maxTier: 5, points, score100 };
      perMetric[m.code] = entry;
      earnedSum += points;
      maxSum += s.maxPoints;
      const ga = (groupAcc[m.group] ||= { earned: 0, max: 0, n: 0 });
      ga.earned += points;
      ga.max += s.maxPoints;
      ga.n += 1;
    }

    const groupScores = {};
    for (const [g, ga] of Object.entries(groupAcc)) {
      groupScores[g] = {
        avg: ga.max > 0 ? clamp((ga.earned / ga.max) * 100, 0, 100) : 0,
        earned: ga.earned,
        max: ga.max,
        n: ga.n,
        of: size[g] || ga.n,
      };
    }
    const baseTotal = maxSum > 0 ? clamp((earnedSum / maxSum) * 100, 0, 100) : 0;

    // 2 Ear ratios (6% budget of Profile v2, active when ear points were placed or rated manually)
    let suppNum = 0, suppDen = 0, suppCount = 0;
    const suppScores = {};
    for (const it of suppCfg.profile_items || []) {
      const isManual = v2ManualTiers[it.code] != null;
      const allowAuto = earPlaced || isManual;
      const e = allowAuto ? evalHarmonySuppItem(it, { cv, pv, gender, norm }, { mode, manualTiers: v2ManualTiers }) : null;
      suppScores[it.code] = e;
      if (e) {
        suppNum += it.weight * e.score100;
        suppDen += it.weight;
        suppCount += 1;
      }
    }
    if (suppDen > 0) {
      groupScores.V2_EAR = {
        avg: suppNum / suppDen,
        n: suppCount,
        of: (suppCfg.profile_items || []).length,
      };
    }
    const suppBudget = suppDen > 0 ? suppCfg.profile_budget : 0;
    const baseBudget = maxSum > 0 ? (1 - suppBudget) : 0;
    const total = (baseBudget + suppBudget) > 0
      ? (baseBudget * baseTotal + suppBudget * (suppDen > 0 ? suppNum / suppDen : 0)) / (baseBudget + suppBudget)
      : 0;

    const ratedBase = Object.values(perMetric).filter(Boolean).length;
    const totalBase = profileSheet.metrics.filter((m) => m.code !== "NBSA_SNA").length;
    const covBase = totalBase > 0 ? clamp(ratedBase / totalBase, 0, 1) : 0;
    const suppTotalW = (suppCfg.profile_items || []).reduce((s, it) => s + it.weight, 0) || 1;
    const coverage = 0.94 * covBase + 0.06 * (suppDen / suppTotalW);

    profileV2 = {
      perMetric,
      suppScores,
      groupScores,
      baseTotal,
      earnedSum,
      maxSum,
      total,
      score10: total / 10,
      coverage,
      ratedCount: ratedBase + suppCount,
      totalCount: totalBase + (suppCfg.profile_items || []).length,
    };
  }

  const split = v2Sheet?.overall_config?.harmony_split || { front: 0.6, profile: 0.4 };
  const f10 = frontV2?.score10 ?? null;
  const p10 = profileV2?.score10 ?? null;
  const harmony10 = f10 != null && p10 != null
    ? split.front * f10 + split.profile * p10
    : (f10 ?? p10 ?? null);
  const coverage = split.front * (frontV2?.coverage ?? 0) + split.profile * (profileV2?.coverage ?? 0);

  return {
    frontV2,
    profileV2,
    harmony10,
    score10: harmony10,
    total: harmony10 != null ? harmony10 * 10 : 0,
    coverage,
  };
}

// =====================================================================
// 2. ORTHOGONAL PILLARS v2 (Dimorphism, Angularity, Health/Misc)
// =====================================================================
function autoPillarV2Item(item, { cv, fv, pv, norm, gender, mode, earPlaced }) {
  const smooth = mode === "smooth";
  const isF = gender === "female";
  const f = fv || {};
  const p = pv || {};
  const v2 = cv?.v2 || {};
  const a2 = cv?.angularity2d || {};
  const px = cv?.pixel || {};
  const geom = cv?.geom || {};
  const con = cv?.contrast || {};
  const sym = cv?.symmetry || {};

  switch (item.code) {
    // ---- Dimorphism v2 ----
    case "D2_JAW_ZYG": {
      const big = f["BIGONIAL W"];
      if (big == null) return null;
      const band = isF ? [76, 82] : (norm === "asian" ? [86, 94] : [91, 96]);
      return mapV2Band(big, band[0], band[1], isF ? [4, 8, 13] : [5, 10, 16], smooth);
    }
    case "D2_FACIAL_IDX": {
      if (v2.lowerFaceIndex == null) return null;
      return mapV2Band(v2.lowerFaceIndex, isF ? 0.73 : 0.89, isF ? 0.79 : 0.96, [0.04, 0.08, 0.13], smooth);
    }
    case "D2_RAMUS": {
      if (p.RAMUS_MAND == null && p.GONIAL == null) return null;
      const qR = p.RAMUS_MAND != null
        ? (isF ? 1 - clamp(Math.abs(p.RAMUS_MAND - 0.59) / 0.14, 0, 1) : unitGood(p.RAMUS_MAND, 0.42, 0.68))
        : null;
      const qG = p.GONIAL != null
        ? 1 - clamp(Math.abs(p.GONIAL - (isF ? 127 : 116)) / 18, 0, 1)
        : null;
      const u = avgUnit([qR, qG]);
      return u != null ? mapV2Higher(u * 100, [86, 72, 54, 32], smooth) : null;
    }
    case "D2_BROW_COMPLEX": {
      if (f["BROW SETNESS"] == null && f["BROW TILT"] == null && p.BROWRIDGE == null) return null;
      const qSet = f["BROW SETNESS"] != null
        ? (isF ? 1 - clamp(Math.abs(f["BROW SETNESS"] - 84.5) / 10, 0, 1) : unitGood(f["BROW SETNESS"], 82, 93))
        : null;
      const qTilt = f["BROW TILT"] != null
        ? 1 - clamp(Math.abs(f["BROW TILT"] - (isF ? 13 : 6)) / 10, 0, 1)
        : null;
      const qSlope = p.BROWRIDGE != null
        ? 1 - clamp(Math.abs(p.BROWRIDGE - (isF ? 12 : 21)) / 11, 0, 1)
        : null;
      const u = avgUnit([qSet, qTilt, qSlope]);
      return u != null ? mapV2Higher(u * 100, [86, 72, 54, 32], smooth) : null;
    }
    case "D2_NECK_ZYG": {
      if (v2.neckToBizygoPct == null) return null;
      return isF
        ? mapV2Lower(v2.neckToBizygoPct, [62, 68, 74, 80], smooth)
        : mapV2Higher(v2.neckToBizygoPct, [89, 83, 76, 69], smooth);
    }
    case "D2_FRONTAL_BONE": {
      const bit = f["BITEMPORAL W"];
      if (bit == null) return null;
      return mapV2Band(bit, isF ? 82 : 85, isF ? 90 : 93, [4, 8, 13], smooth);
    }
    case "D2_RADIX": {
      const hasNfa = p.NASOFRONTAL != null;
      const hasRadH = v2.radixHeightToPupil != null;
      if (!hasNfa && !hasRadH) return null;
      const qH = hasRadH
        ? (isF ? 1 - clamp(Math.abs(v2.radixHeightToPupil - 0.01) / 0.14, 0, 1) : unitGood(v2.radixHeightToPupil, -0.04, 0.12))
        : null;
      const nfaIdeal = isF ? 131 : (norm === "asian" ? 125 : 116);
      const qA = hasNfa ? 1 - clamp(Math.abs(p.NASOFRONTAL - nfaIdeal) / 18, 0, 1) : null;
      const u = avgUnit([qH, qA]);
      return u != null ? mapV2Higher(u * 100, [86, 72, 54, 32], smooth) : null;
    }
    case "D2_DORSUM_BASE": {
      if (p.NASOLABIAL == null && p.NASAL_TIP == null) return null;
      const qNla = p.NASOLABIAL != null
        ? 1 - clamp(Math.abs(p.NASOLABIAL - (isF ? 101 : 93)) / 18, 0, 1)
        : null;
      const qTip = p.NASAL_TIP != null
        ? 1 - clamp(Math.abs(p.NASAL_TIP - (isF ? 76 : 70)) / 16, 0, 1)
        : null;
      const u = avgUnit([qNla, qTip]);
      return u != null ? mapV2Higher(u * 100, [86, 72, 54, 32], smooth) : null;
    }
    case "D2_EYE_DIM": {
      if (f.EAR == null && f["CANTHAL TILT"] == null) return null;
      const qEar = f.EAR != null ? 1 - clamp(Math.abs(f.EAR - (isF ? 2.75 : 3.0)) / 0.9, 0, 1) : null;
      const qPct = f["CANTHAL TILT"] != null ? 1 - clamp(Math.abs(f["CANTHAL TILT"] - (isF ? 7 : 4.2)) / 6, 0, 1) : null;
      const u = avgUnit([qEar, qPct]);
      return u != null ? mapV2Higher(u * 100, [86, 72, 54, 32], smooth) : null;
    }

    // ---- Angularity v2 ----
    case "A2_MANDIBLE_FRONT": {
      const qBig = f["BIGONIAL W"] != null ? unitGood(f["BIGONIAL W"], isF ? 70 : 75, isF ? 82 : 91) : null;
      const qGrad = a2.jawEdgeContrast != null ? unitGood(a2.jawEdgeContrast, 0.9, 4.2) : null;
      const u = avgUnit([qBig, qGrad, qGrad]);
      return u != null ? mapV2Higher(u * 100, [85, 70, 52, 32], smooth) : null;
    }
    case "A2_MANDIBLE_PROFILE": {
      if (p.RAMUS_MAND == null) return null;
      const qRam = unitGood(p.RAMUS_MAND, 0.42, 0.72);
      const qMax = p.MAXILLA_PROJ != null ? unitGood(p.MAXILLA_PROJ, 0.45, 1.05) : null;
      const u = avgUnit([qRam, qRam, qMax]);
      return u != null ? mapV2Higher(u * 100, [85, 70, 52, 32], smooth) : null;
    }
    case "A2_GONION_SHARP": {
      const qJfa = f.JFA != null ? 1 - clamp(Math.abs(f.JFA - 89) / 14, 0, 1) : null;
      const qGa = p.GONIAL != null ? 1 - clamp(Math.abs(p.GONIAL - 118) / 18, 0, 1) : null;
      const qGrad = a2.jawEdgeContrast != null ? unitGood(a2.jawEdgeContrast, 0.9, 4.2) : null;
      const u = avgUnit([qJfa, qGa, qGrad]);
      return u != null ? mapV2Higher(u * 100, [85, 70, 52, 32], smooth) : null;
    }
    case "A2_CHIN_ANG": {
      if (f.CTPR == null && f.JFA == null) return null;
      const qCp = f.CTPR != null ? 1 - clamp(Math.abs(f.CTPR - (isF ? 2.1 : 2.3)) / 0.85, 0, 1) : null;
      const qJfa = f.JFA != null ? 1 - clamp(Math.abs(f.JFA - 89) / 15, 0, 1) : null;
      const u = avgUnit([qCp, qJfa]);
      return u != null ? mapV2Higher(u * 100, [85, 70, 52, 32], smooth) : null;
    }
    case "A2_FAT_DIST": {
      const qCjr = a2.cjr != null ? unitGood(a2.cjr, 1.04, 1.24) : null;
      const qCma = p.SUBMENTAL != null ? unitGood(p.SUBMENTAL, 132, 102) : null;
      const qPar = a2.parCompactness != null ? unitGood(a2.parCompactness, 1.18, 1.38) : null;
      const u = avgUnit([qCjr, qPar, qCma]);
      return u != null ? mapV2Higher(u * 100, [85, 70, 52, 32], smooth) : null;
    }

    // ---- Health, Soft-Tissue & Framing (Features v2) ----
    case "M2_SKIN_TONE": {
      if (px.skinStdDeltaE == null) return null;
      return mapV2Lower(px.skinStdDeltaE, [2.4, 3.6, 5.2, 7.2], smooth);
    }
    case "M2_LID_EXPOSURE": {
      if (geom.ptosisMrd1 == null && geom.scleralShow == null) return null;
      const qPt = geom.ptosisMrd1 != null ? unitGood(geom.ptosisMrd1, 0.34, 0.72) : null;
      const qSc = geom.scleralShow != null ? unitGood(geom.scleralShow, 20, 0.5) : null;
      const u = avgUnit([qPt, qSc]);
      return u != null ? mapV2Higher(u * 100, [88, 74, 54, 30], smooth) : null;
    }
    case "M2_PERIORBITAL": {
      if (px.undereyeDeltaL == null) return null;
      return mapV2Lower(px.undereyeDeltaL, [5.0, 9.0, 14.0, 21.0], smooth);
    }
    case "M2_SCLERA_LIMBAL": {
      if (!px.sclera && px.limbalContrast == null) return null;
      const qL = px.sclera ? unitGood(px.sclera.L, 52, 84) : null;
      const qA = px.sclera ? unitGood(px.sclera.a, 14, 1) : null;
      const qB = px.sclera ? unitGood(px.sclera.b, 16, 2) : null;
      const qSc = avgUnit([qL, qA, qB]);
      const qLim = px.limbalContrast != null ? unitGood(px.limbalContrast, 4, 23) : null;
      const u = avgUnit([qSc, qLim]);
      return u != null ? mapV2Higher(u * 100, [86, 72, 54, 32], smooth) : null;
    }
    case "M2_CONTRAST": {
      const g = unitGood(con.globalHairSkin, 8, 42);
      const b = unitGood(con.localBrowSkin, 6, 30);
      const o = unitGood(con.orbitalLimbal, 4, 24);
      const lipTgt = isF
        ? unitGood(con.lipDeltaA, 2, 14)
        : (con.lipDeltaA != null ? 1 - clamp(Math.abs(con.lipDeltaA - 6.5) / 10, 0, 1) : null);
      const base = avgUnit([g, b, b, o, lipTgt]);
      if (base == null) return null;
      const idx = base * (con.lawsOrderOk ? 1 : 0.72) * 100;
      return mapV2Higher(idx, [78, 62, 46, 28], smooth);
    }
    case "M2_LIPS": {
      if (geom.lipFullnessPct == null) return null;
      return mapV2Band(geom.lipFullnessPct, isF ? 27 : 21, isF ? 35 : 30, [3.5, 7.5, 12.0], smooth);
    }
    case "M2_EARS": {
      if (!earPlaced || p.EAR_HEIGHT == null) return null;
      const mH = mapV2Lower(p.EAR_HEIGHT, [4, 8, 13, 20], true);
      const mI = p.EAR_INCLINATION != null ? mapV2Band(p.EAR_INCLINATION, -14, -6, [6, 12, 18], true) : null;
      const avg100 = avgUnit([mH ? mH.score100 / 100 : null, mI ? mI.score100 / 100 : null]) * 100;
      return mapV2Higher(avg100, [88, 72, 52, 30], smooth);
    }
    case "M2_SYM_GLOBAL": {
      const vals = Object.values(sym).filter((x) => x != null && Number.isFinite(x));
      if (!vals.length) return null;
      const avgSym = vals.reduce((s, x) => s + x, 0) / vals.length;
      return mapV2Lower(avgSym, [1.8, 2.8, 4.2, 6.0], smooth);
    }
    case "S_EYE_CT": return mapV2Lower(v2.eyeMicroSym?.ctDiff, [0.8, 1.6, 2.6, 4.0], smooth);
    case "S_EYE_BT": return mapV2Lower(v2.eyeMicroSym?.btDiff, [1.0, 2.0, 3.2, 5.0], smooth);
    case "S_EYE_MCA": return mapV2Lower(v2.eyeMicroSym?.mcaDiff, [2.0, 4.0, 6.5, 10.0], smooth);
    case "S_EYE_EAR": return mapV2Lower(v2.eyeMicroSym?.earDiff, [0.12, 0.22, 0.36, 0.55], smooth);
    case "M2_SYM_DORSUM": return mapV2Lower(v2.eyeMicroSym?.dorsumSymPct, [1.5, 2.4, 3.6, 5.2], smooth);
    default:
      return null;
  }
}

export function scorePillarV2(pillarKey, {
  cv = null, fv = null, pv = null, v2Sheet, norm = "asian", gender = "male",
  mode = "tiers", v2ManualTiers = {}, earPlaced = false,
} = {}) {
  const cfg = v2Sheet?.pillars?.[pillarKey];
  if (!cfg) return null;

  const zoneAcc = {};
  for (const z of cfg.zones) {
    zoneAcc[z.key] = {
      key: z.key, ru: z.ru, budget: z.budget, desc: z.desc,
      wSum: 0, wsSum: 0, totalW: 0, n: 0, of: 0,
    };
  }

  const perMetric = {};
  let autoCount = 0, manualRatedCount = 0, manualTotalCount = 0, applicableCount = 0;

  for (const item of cfg.items) {
    if (item.male_only && gender === "female") {
      perMetric[item.code] = null;
      continue;
    }
    applicableCount += 1;
    const za = zoneAcc[item.zone];
    if (za) {
      za.of += 1;
      za.totalW += item.weight;
    }

    const autoCandidate = item.measure_mode !== "manual"
      ? autoPillarV2Item(item, { cv, fv, pv, norm, gender, mode, earPlaced })
      : null;
    const isActuallyManual = item.measure_mode === "manual" || !autoCandidate;
    if (isActuallyManual) manualTotalCount += 1;

    const override = v2ManualTiers[item.code];
    const hasOverride = override != null && V2_TIER_SCORES[override] != null;

    let entry = null;
    if (hasOverride) {
      const score100 = V2_TIER_SCORES[override];
      entry = {
        code: item.code,
        tier: override,
        maxTier: 5,
        points: score100,
        maxPoints: 96,
        score100,
        manual: true,
        rawVal: autoCandidate?.rawVal ?? null,
        valText: fmtV2Val(item.code, autoCandidate?.rawVal, item.unit),
      };
      if (isActuallyManual) manualRatedCount += 1;
      else autoCount += 1;
    } else if (autoCandidate) {
      entry = {
        code: item.code,
        tier: autoCandidate.tier,
        maxTier: 5,
        points: autoCandidate.points,
        maxPoints: 96,
        score100: autoCandidate.score100,
        manual: false,
        rawVal: autoCandidate.rawVal,
        valText: fmtV2Val(item.code, autoCandidate.rawVal, item.unit),
      };
      autoCount += 1;
    }

    perMetric[item.code] = entry;
    if (!entry || !za) continue;

    za.wSum += item.weight;
    za.wsSum += item.weight * entry.score100;
    za.n += 1;
  }

  const zoneScores = {};
  const activeZones = [];
  let coverage = 0;
  for (const z of cfg.zones) {
    const za = zoneAcc[z.key];
    const zCov = za.totalW > 0 ? clamp(za.wSum / za.totalW, 0, 1) : 0;
    coverage += z.budget * zCov;
    if (za.wSum > 0) {
      const avg = clamp(za.wsSum / za.wSum, 0, 100);
      zoneScores[z.key] = {
        avg, n: za.n, of: za.of, budget: z.budget, coverage: zCov, ru: z.ru,
      };
      activeZones.push({ weight: z.budget, val: avg });
    }
  }

  const pZone = v2Sheet?.overall_config?.zone_power_p ?? -0.25;
  const total = activeZones.length ? clamp(powerMean(activeZones, pZone, 5), 0, 100) : 0;
  const score10 = total / 10;

  return {
    pillarKey,
    perMetric,
    zoneScores,
    groupScores: zoneScores,
    total,
    rawScore10: score10,
    score10,
    coverage,
    autoCount,
    manualRatedCount,
    manualTotalCount,
    ratedCount: autoCount + manualRatedCount,
    applicableCount,
  };
}

// =====================================================================
// 3. OVERALL v2 (Weighted Power Mean p=-0.5 + Failo Gate + Confidence + PSL)
// =====================================================================
export function scoreOverallV2({
  harmonyV2 = null, dimoV2 = null, angV2 = null, featV2 = null,
  v2Sheet, gender = "male", manualOverrides = {}, hasProfile = false,
}) {
  const cfg = v2Sheet?.overall_config || {
    weights: {
      male: { harmony: 0.34, dimorphism: 0.20, angularity: 0.22, features: 0.24 },
      female: { harmony: 0.33, dimorphism: 0.24, angularity: 0.16, features: 0.27 },
    },
    pillar_power_p: -0.5,
    confidence_preliminary_threshold: 75,
    male_dimorphism_plateau: { start100: 88, skin_threshold: 72, max_harmony_trim: 0.04 },
    failo_gate: { max_penalty: 0.18, rules: [] },
    psl_bands: [],
  };

  const wMap = cfg.weights[gender] || cfg.weights.male;
  const autoScores = {
    harmony: harmonyV2?.harmony10 ?? null,
    dimorphism: dimoV2 && dimoV2.ratedCount > 0 ? dimoV2.score10 : null,
    angularity: angV2 && angV2.ratedCount > 0 ? angV2.score10 : null,
    features: featV2 && featV2.ratedCount > 0 ? featV2.score10 : null,
  };
  const rawScores = {
    harmony: manualOverrides.harmony ?? autoScores.harmony,
    dimorphism: manualOverrides.dimorphism ?? autoScores.dimorphism,
    angularity: manualOverrides.angularity ?? autoScores.angularity,
    features: manualOverrides.features ?? autoScores.features,
  };

  // Male non-linear dimorphism plateau (Note 24 §4.2): extreme dimorphism >8.8 with weak skin gets slight harmony trim.
  const plat = cfg.male_dimorphism_plateau || { start100: 88, skin_threshold: 72, max_harmony_trim: 0.04 };
  const skin100 = featV2?.zoneScores?.misc_skin?.avg ?? 80;
  const dimoVal100 = (rawScores.dimorphism ?? 0) * 10;
  let plateauFactor = 1;
  let ogreWarning = false;
  if (gender === "male" && dimoVal100 > plat.start100) {
    ogreWarning = true;
    if (skin100 < plat.skin_threshold) {
      const exc = clamp((dimoVal100 - plat.start100) / 8, 0, 1);
      plateauFactor = 1 - (plat.max_harmony_trim ?? 0.04) * exc;
    }
  }

  const activeKeys = Object.keys(wMap).filter((k) => rawScores[k] != null && Number.isFinite(rawScores[k]));
  const activeWeightSum = activeKeys.reduce((s, k) => s + wMap[k], 0);
  const p = cfg.pillar_power_p ?? -0.5;

  const evalPowerBase = (scoresObj) => {
    if (!activeWeightSum) return 0;
    const entries = activeKeys.map((k) => ({
      weight: wMap[k] / activeWeightSum,
      val: scoresObj[k],
    }));
    return clamp(powerMean(entries, p, 0.5), 0, 10);
  };

  // Failo Gate (multiplicative cap at 18%)
  const fm = featV2?.perMetric || {};
  const dm = dimoV2?.perMetric || {};
  const am = angV2?.perMetric || {};
  const prof10 = harmonyV2?.profileV2?.score10 ?? null;
  const activeFailos = [];

  const ruleMap = Object.fromEntries((cfg.failo_gate?.rules || []).map((r) => [r.code, r]));
  const triggerFailo = (code) => {
    const r = ruleMap[code];
    if (r) activeFailos.push(r);
  };

  if (fm.M2_STRABISMUS?.tier === 5) triggerFailo("FG_STRABISMUS");
  if ((prof10 != null && prof10 < 4.0) || dm.D2_CHIN?.tier === 5 || dm.D2_RAMUS?.tier === 5) triggerFailo("FG_RECESSION");
  if (fm.M2_SKIN_CLARITY?.tier === 5) triggerFailo("FG_ACNE");
  if (fm.M2_HAIRLINE?.tier === 5) triggerFailo("FG_BALDING");
  if (am.A2_FAT_DIST?.tier === 5 || am.A2_BUCCAL?.tier === 5) triggerFailo("FG_ADIPOSITY");
  if (fm.M2_LID_EXPOSURE?.tier === 5 && fm.M2_PERIORBITAL?.tier === 5) triggerFailo("FG_EYE_FATIGUE");

  const maxFailo = cfg.failo_gate?.max_penalty ?? 0.18;
  const failoPenaltyRaw = activeFailos.reduce((s, r) => s + r.penalty, 0);
  const failoPenalty = Math.min(maxFailo, failoPenaltyRaw);

  const base10 = evalPowerBase(rawScores);
  const total10 = clamp(base10 * plateauFactor * (1 - failoPenalty), 0, 10);

  const contributions = {};
  const impacts = {};
  for (const k of Object.keys(wMap)) {
    const s = rawScores[k];
    if (s == null) { contributions[k] = null; impacts[k] = null; continue; }
    contributions[k] = activeWeightSum > 0 ? (wMap[k] / activeWeightSum) * s : 0;
    const raised = evalPowerBase({ ...rawScores, [k]: 9.6 }) * plateauFactor * (1 - failoPenalty);
    impacts[k] = Math.max(0, raised - total10);
  }

  // Confidence % (weighted coverage across the 4 pillars)
  const covMap = {
    harmony: manualOverrides.harmony != null ? 1 : (harmonyV2?.coverage ?? 0),
    dimorphism: manualOverrides.dimorphism != null ? 1 : (dimoV2?.coverage ?? 0),
    angularity: manualOverrides.angularity != null ? 1 : (angV2?.coverage ?? 0),
    features: manualOverrides.features != null ? 1 : (featV2?.coverage ?? 0),
  };
  const confidencePct = Math.round(
    Object.entries(wMap).reduce((s, [k, w]) => s + w * clamp(covMap[k] ?? 0, 0, 1), 0) * 100
  );
  const prelimThr = cfg.confidence_preliminary_threshold ?? 75;
  const isPreliminary = confidencePct < prelimThr || (!hasProfile && manualOverrides.harmony == null);

  const bands = cfg.psl_bands || [];
  const band = bands.find((b) => total10 >= b.min && total10 <= b.max) || bands[bands.length - 1] || null;
  const pslBand = band ? {
    psl: band.psl,
    rarity: band.rarity,
    label: gender === "female" ? band.female_label : band.male_label,
  } : null;

  return {
    harmony10: rawScores.harmony,
    autoScores,
    rawScores,
    weights: wMap,
    activeKeys,
    base10,
    plateauFactor,
    ogreWarning,
    activeFailos,
    failoPenalty,
    total10,
    total100: total10 * 10,
    confidencePct,
    isPreliminary,
    covMap,
    pslBand,
    contributions,
    impacts,
  };
}
