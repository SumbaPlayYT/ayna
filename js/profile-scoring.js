// Ayna — Side Profile scoring engine from data/profile_harmony_clean.json.
// Follows Rizza's 27-metric model (European male & female norms, mid_tier_positive_factor = 0.93)
// and also provides a smooth interpolation mode without jumps at tier boundaries.

export async function loadProfileSheet() {
  const res = await fetch("data/profile_harmony_clean.json");
  if (!res.ok) throw new Error("Не удалось загрузить таблицу профиля");
  return res.json();
}

export const profileDigitsForUnit = (unit) => (unit === "ratio" ? 2 : 1);
export const roundProfile = (v, unit) => Number(v.toFixed(profileDigitsForUnit(unit)));

export function activeTierStrings(metric, gender = "male") {
  return gender === "female" && metric.female_tiers ? metric.female_tiers : metric.male_tiers;
}

/**
 * Parses one Rizza tier spec (e.g. "112-123", "-6--2 ; 31-35", "<97 ; >138", "0.6+", "14 ; 24-28").
 * @returns {Array<{min: number, max: number}>}
 */
export function parseTierSpec(spec) {
  if (!spec || typeof spec !== "string") return [];
  const out = [];
  for (const rawPart of spec.split(";")) {
    const s = rawPart.trim();
    if (!s) continue;
    let m;
    if ((m = s.match(/^<=\s*(-?\d+(?:\.\d+)?)$/))) {
      out.push({ min: -Infinity, max: Number(m[1]) });
    } else if ((m = s.match(/^<\s*(-?\d+(?:\.\d+)?)$/))) {
      out.push({ min: -Infinity, max: Number(m[1]) });
    } else if ((m = s.match(/^>=\s*(-?\d+(?:\.\d+)?)$/))) {
      out.push({ min: Number(m[1]), max: Infinity });
    } else if ((m = s.match(/^>\s*(-?\d+(?:\.\d+)?)$/))) {
      out.push({ min: Number(m[1]), max: Infinity });
    } else if ((m = s.match(/^(-?\d+(?:\.\d+)?)\+$/))) {
      out.push({ min: Number(m[1]), max: Infinity });
    } else if ((m = s.match(/^(-?\d+(?:\.\d+)?)\s*-\s*(-?\d+(?:\.\d+)?)$/))) {
      const a = Number(m[1]), b = Number(m[2]);
      out.push({ min: Math.min(a, b), max: Math.max(a, b) });
    } else if ((m = s.match(/^(-?\d+(?:\.\d+)?)$/))) {
      const v = Number(m[1]);
      out.push({ min: v, max: v });
    }
  }
  return out;
}

export function effectiveTierScore(metric, tierIndex, factor = 0.93) {
  const raw = metric.scores[tierIndex];
  if (tierIndex > 0 && tierIndex < metric.scores.length - 1 && raw > 0) {
    return Number((raw * factor).toFixed(2));
  }
  return raw;
}

function numericTierOf(v, metric, gender) {
  const specs = activeTierStrings(metric, gender).map(parseTierSpec);
  for (let i = 0; i < specs.length; i++) {
    for (const iv of specs[i]) {
      if (v >= iv.min && v <= iv.max) return i + 1;
    }
  }
  // Assign values falling inside tiny rounding gaps (e.g. 135.5° or 14.5°) to the nearest tier edge.
  let bestTier = specs.length, bestDist = Infinity;
  for (let i = 0; i < specs.length; i++) {
    for (const iv of specs[i]) {
      if (!Number.isFinite(iv.min) && !Number.isFinite(iv.max)) continue;
      const d = v < iv.min ? iv.min - v : v > iv.max ? v - iv.max : 0;
      if (d < bestDist) { bestDist = d; bestTier = i + 1; }
    }
  }
  return bestTier;
}

function smoothNumericPoints(v, metric, gender, factor) {
  const specs = activeTierStrings(metric, gender).map(parseTierSpec);
  const t1 = specs[0][0];
  if (!t1) return metric.scores[0];
  if (v >= t1.min && v <= t1.max) return metric.scores[0];

  const isOneSidedHigh = t1.max === Infinity;
  const high = isOneSidedHigh ? false : v > t1.max;
  const edge1 = isOneSidedHigh ? t1.min : high ? t1.max : t1.min;

  const knots = [[0, metric.scores[0]]];
  let prevOuter = 0, lastSpan = Math.abs((t1.max === Infinity ? t1.min * 0.1 : t1.max - t1.min)) || 1;
  for (let i = 1; i < specs.length; i++) {
    const sideIvs = specs[i].filter((iv) => {
      if (isOneSidedHigh) return iv.max <= t1.min + 1e-9;
      return high ? iv.min >= t1.max - 1e-9 : iv.max <= t1.min + 1e-9;
    });
    const iv = sideIvs[0];
    if (!iv) continue;
    const pts = effectiveTierScore(metric, i, factor);
    if (Number.isFinite(iv.min) && Number.isFinite(iv.max)) {
      const mid = (iv.min + iv.max) / 2;
      const d = Math.abs(mid - edge1);
      lastSpan = Math.max(1e-6, Math.abs(iv.max - iv.min));
      prevOuter = Math.max(prevOuter, Math.abs((high ? iv.max : iv.min) - edge1));
      if (d > knots[knots.length - 1][0]) knots.push([d, pts]);
    } else {
      const bound = Number.isFinite(iv.min) && high ? iv.min : Number.isFinite(iv.max) && !high ? iv.max : edge1;
      const d = Math.max(knots[knots.length - 1][0] + lastSpan * 0.5, Math.abs(bound - edge1) + lastSpan * 0.5);
      knots.push([d, pts]);
    }
  }
  const dx = Math.abs(v - edge1);
  for (let k = 1; k < knots.length; k++) {
    const [x0, y0] = knots[k - 1], [x1, y1] = knots[k];
    if (dx <= x1) return y0 + ((y1 - y0) * (dx - x0)) / Math.max(1e-6, x1 - x0);
  }
  return knots[knots.length - 1][1];
}

export const MANUAL_TIER_CODES = new Set([
  "ORBITAL_VECTOR", "E_LINE", "H_LINE", "S_LINE", "BURSTONE", "RECESSION_FH", "GONION_MOUTH",
]);

export const QUAL_TIER_LABELS = {
  ORBITAL_VECTOR: ["Положительный", "Слегка положит.", "Нейтральный", "Слегка отриц.", "Отрицательный"],
  E_LINE: ["UL −4, LL −2 / ~50%", "Отклонение >25%", "Касается / выступает"],
  H_LINE: ["Н. губа касается", "Слегка позади", "Пересекает / далеко"],
  S_LINE: ["Обе на линии", "Одна позади", "Выступает / далеко"],
  BURSTONE: ["LL:UL ~63%", "На равной дист.", "Впереди / позади"],
  RECESSION_FH: ["На надбровье+", "Чуть не достаёт", "Умерен. рецессия", "Сильная рецессия"],
  GONION_MOUTH: ["Ниже губ", "На уровне губ", "Чуть выше губ", "Сильно выше"],
};

function qualitativeSummary(metric, tier) {
  const arr = QUAL_TIER_LABELS[metric.code];
  if (arr && arr[tier - 1]) return arr[tier - 1];
  return metric.male_tiers[tier - 1] || "";
}

export function scoreProfileMetric(rawVal, metric, mode = "tiers", gender = "male", factor = 0.93, manualTier = null) {
  if (rawVal == null) return null;
  const maxPoints = metric.scores[0];
  const maxTier = metric.scores.length;

  if (typeof rawVal === "object") {
    const hasManual = Number.isInteger(manualTier) && manualTier >= 1 && manualTier <= maxTier;
    const tier = hasManual ? manualTier : Math.max(1, Math.min(maxTier, rawVal.tier || maxTier));
    const points = effectiveTierScore(metric, tier - 1, factor);
    const score100 = Math.max(0, (points / maxPoints) * 100);
    return {
      value: rawVal,
      raw: rawVal,
      tier,
      maxTier,
      points,
      maxPoints,
      score100,
      manual: hasManual,
      label: hasManual ? qualitativeSummary(metric, tier) : (rawVal.label || qualitativeSummary(metric, tier)),
    };
  }

  const v = roundProfile(rawVal, metric.unit);
  const tier = numericTierOf(v, metric, gender);
  const points = mode === "smooth"
    ? smoothNumericPoints(v, metric, gender, factor)
    : effectiveTierScore(metric, tier - 1, factor);
  const score100 = Math.max(0, Math.min(100, (points / maxPoints) * 100));
  return {
    value: v,
    raw: rawVal,
    tier,
    maxTier,
    points,
    maxPoints,
    score100,
    label: null,
  };
}

export function scoreProfileAll(values, sheet, mode = "tiers", gender = "male", manualTiers = {}) {
  const factor = sheet.scoring_model.mid_tier_positive_factor ?? 0.93;
  const size = {};
  for (const m of sheet.metrics) size[m.group] = (size[m.group] || 0) + 1;

  const perMetric = {};
  const groupAcc = {};
  let earnedSum = 0;
  let maxSum = 0;

  for (const m of sheet.metrics) {
    const raw = values[m.code];
    const override = MANUAL_TIER_CODES.has(m.code) ? manualTiers[m.code] : null;
    const entry = scoreProfileMetric(raw, m, mode, gender, factor, override);
    perMetric[m.code] = entry;
    if (!entry) continue;
    earnedSum += entry.points;
    maxSum += entry.maxPoints;
    const ga = (groupAcc[m.group] ||= { earned: 0, max: 0, n: 0 });
    ga.earned += entry.points;
    ga.max += entry.maxPoints;
    ga.n += 1;
  }

  const groupScores = {};
  for (const [g, ga] of Object.entries(groupAcc)) {
    groupScores[g] = {
      avg: ga.max > 0 ? Math.max(0, Math.min(100, (ga.earned / ga.max) * 100)) : 0,
      earned: ga.earned,
      max: ga.max,
      n: ga.n,
      of: size[g] || ga.n,
    };
  }
  const total = maxSum > 0 ? Math.max(0, Math.min(100, (earnedSum / maxSum) * 100)) : 0;
  return { perMetric, groupScores, total, earnedSum, maxSum };
}

export function fmtProfileIdeal(metric, gender = "male") {
  const t1 = activeTierStrings(metric, gender)[0] || "";
  if (metric.unit === "deg") return `${t1.replace("-", "–")}°`;
  if (metric.unit === "ratio") {
    if (t1.endsWith("+")) return `≥ ${t1.slice(0, -1)}`;
    return t1.replace("-", "–");
  }
  if (metric.code === "ORBITAL_VECTOR") return "Положительный";
  if (metric.code === "RECESSION_FH") return "На уровне надбровья+";
  if (metric.code === "GONION_MOUTH") return "Ниже линии губ";
  if (metric.code === "E_LINE") return "UL≈−4, LL≈−2 (~50%)";
  if (metric.code === "H_LINE") return "Н. губа на линии";
  if (metric.code === "S_LINE") return "Обе на линии";
  if (metric.code === "BURSTONE") return "LL:UL ≈ 63%";
  return t1;
}

export function fmtProfileVal(entry, metric) {
  if (!entry) return "—";
  if (typeof entry.value === "number") {
    const u = metric.unit === "deg" ? "°" : "";
    return `${entry.value.toFixed(profileDigitsForUnit(metric.unit))}${u}`;
  }
  const v = entry.value;
  if (metric.code === "E_LINE" || metric.code === "BURSTONE") {
    return v.ratio != null ? `${(v.ratio * 100).toFixed(0)}%` : v.label;
  }
  return v.label || "—";
}

export function profileBarClass(metric) {
  return metric.tier_mode === "two_sided" ? "range-bar" : "range-bar onesided";
}

export function profileRangePercent(entry, metric, gender = "male") {
  if (!entry) return 50;
  const clamp = (x) => Math.max(2, Math.min(98, x));
  if (typeof entry.value !== "number" || metric.tier_mode === "qualitative" || metric.tier_mode === "lip_line") {
    const maxT = Math.max(2, entry.maxTier);
    const frac = (entry.tier - 1) / (maxT - 1);
    return clamp(12 + frac * 78);
  }
  const v = entry.value;
  const specs = activeTierStrings(metric, gender).map(parseTierSpec);
  const t1 = specs[0][0];
  if (!t1) return 50;

  if (metric.tier_mode === "one_sided_high") {
    const lastFinite = specs.map((arr) => arr[0]).reverse().find((iv) => iv && Number.isFinite(iv.min) && Number.isFinite(iv.max));
    const minBound = lastFinite ? lastFinite.min : t1.min * 0.5;
    if (v >= t1.min) {
      const span = Math.max(0.15, t1.min * 0.2);
      return clamp(24 - Math.min(1, (v - t1.min) / span) * 18);
    }
    return clamp(24 + ((t1.min - v) / Math.max(1e-6, t1.min - minBound * 0.85)) * 70);
  }

  if (v >= t1.min && v <= t1.max) {
    if (t1.max === t1.min) return 50;
    return 35 + ((v - t1.min) / (t1.max - t1.min)) * 30;
  }
  if (v < t1.min) {
    const outer = specs.map((arr) => arr.find((iv) => Number.isFinite(iv.min) && iv.max <= t1.min + 1e-9)).filter(Boolean);
    const minEdge = outer.length ? Math.min(...outer.map((iv) => iv.min)) : t1.min - 10;
    const step = Math.max(1, (t1.min - minEdge) * 0.2);
    return clamp(2 + ((v - (minEdge - step)) / Math.max(1e-6, t1.min - (minEdge - step))) * 33);
  }
  const outer = specs.map((arr) => arr.find((iv) => Number.isFinite(iv.max) && iv.min >= t1.max - 1e-9)).filter(Boolean);
  const maxEdge = outer.length ? Math.max(...outer.map((iv) => iv.max)) : t1.max + 10;
  const step = Math.max(1, (maxEdge - t1.max) * 0.2);
  return clamp(65 + ((v - t1.max) / Math.max(1e-6, (maxEdge + step) - t1.max)) * 33);
}
