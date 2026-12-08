// Ayna — scoring from data/frontal_harmony_clean.json.
// Two modes: "tiers" (exactly the sheet: tier → 100/70/45/20/0) and "smooth" (same points,
// but without jumps at tier edges).

export async function loadSheet() {
  const res = await fetch("data/frontal_harmony_clean.json");
  if (!res.ok) throw new Error("Не удалось загрузить таблицу соотношений");
  return res.json();
}

// Digits shown in the report, consistent per unit (ratio -> 2 decimals, percent/deg -> 1).
// The tier is taken from the SHOWN value, so "46.9% · идеал 43.7–46.9%" can never come out
// as Tier 2 because the hidden value was 46.94.
export const digitsForUnit = (unit) => (unit === "ratio" ? 2 : 1);
export const digitsFor = (v, unit) => (unit ? digitsForUnit(unit) : Math.abs(v) >= 10 ? 1 : 2);
export const roundShown = (v, unit) => Number(v.toFixed(digitsForUnit(unit)));

export function tiersFor(r, norm = "asian") {
  if (norm !== "european" || !r.eu_tier1) return r.tiers;
  const t = { 1: { min: r.eu_tier1.min, max: r.eu_tier1.max } };
  for (let i = 2; i <= 6; i++) {
    const dLow = r.tiers[1].min - r.tiers[i].min;
    const dHigh = r.tiers[i].max - r.tiers[1].max;
    t[i] = {
      min: r.tier_mode === "one_sided_diff" ? 0 : roundShown(r.eu_tier1.min - dLow, r.unit),
      max: roundShown(r.eu_tier1.max + dHigh, r.unit),
    };
  }
  t[7] = r.tier_mode === "one_sided_diff" ? { gt: t[6].max } : { lt: t[6].min, gt: t[6].max };
  return t;
}

export function tierOf(x, r, norm = "asian") {
  const tiers = tiersFor(r, norm);
  for (let i = 1; i <= 6; i++) {
    const t = tiers[i];
    if (t && x >= t.min && x <= t.max) return i;
  }
  return 7;
}

// Smooth score: 100 inside Tier 1. Outside it the score falls linearly through the sheet's own
// tier points placed at the CENTRE of each tier band (T2 centre = 70, T3 = 45, T4 = 20, T5 = 0),
// using the band edges on the side the value is on. So a value in the middle of Tier 2 gets
// exactly the Tier 2 points, and nothing jumps at a tier edge.
export function smoothScore(x, r, pts, norm = "asian") {
  if (!Number.isFinite(x)) return 0;
  const t = tiersFor(r, norm);
  if (x >= t[1].min && x <= t[1].max) return 100;
  const high = x > t[1].max;
  const edge = (i) => (high ? t[i].max : t[i].min);
  const d = (e) => Math.abs(e - edge(1)); // distance from the Tier 1 edge, on this side
  const knots = [[0, 100]];
  for (let i = 2; i <= 5; i++) {
    const inner = d(edge(i - 1)), outer = d(edge(i));
    if (outer > inner) knots.push([(inner + outer) / 2, pts[i]]);
  }
  const dx = Math.abs(x - edge(1));
  for (let k = 1; k < knots.length; k++) {
    const [x0, y0] = knots[k - 1], [x1, y1] = knots[k];
    if (dx <= x1) return y0 + ((y1 - y0) * (dx - x0)) / (x1 - x0);
  }
  return 0;
}

// Group-preserving weights (MIR 45%, RWHI 40%, LIR 15%): each group averages its measured
// metrics first, then group averages combine by group_weights (renormalized only across groups
// that have >= 1 measured metric). Thus missing metrics in one group never shift another group's share.
export function scoreAll(values, sheet, mode, norm = "asian") {
  const pts = sheet.scoring_model.tier_points;
  const gw = sheet.scoring_model.group_weights;
  const size = {};
  for (const r of sheet.ratios) size[r.group] = (size[r.group] || 0) + 1;
  const perMetric = {}, groups = {};
  for (const r of sheet.ratios) {
    const raw = values[r.code];
    if (raw == null) { perMetric[r.code] = null; continue; }
    const v = roundShown(raw, r.unit);
    const tier = tierOf(v, r, norm);
    const score = mode === "smooth" ? smoothScore(v, r, pts, norm) : pts[tier];
    perMetric[r.code] = { value: v, raw, tier, score, weight: 0 };
    (groups[r.group] ||= []).push(score);
  }
  const groupScores = {};
  for (const [g, arr] of Object.entries(groups)) {
    groupScores[g] = { avg: arr.reduce((a, b) => a + b, 0) / arr.length, n: arr.length, of: size[g] };
  }
  const activeGW = Object.keys(groupScores).reduce((s, g) => s + gw[g], 0);
  const total = activeGW
    ? Object.entries(groupScores).reduce((s, [g, gs]) => s + (gw[g] / activeGW) * gs.avg, 0)
    : 0;
  for (const r of sheet.ratios) {
    const entry = perMetric[r.code];
    if (entry) entry.weight = (gw[r.group] / activeGW) / groupScores[r.group].n;
  }
  return { perMetric, groupScores, total };
}

export function fmtRange(t, unit) {
  const u = unit === "percent" || unit === "pct_diff" ? "%" : unit === "deg" ? "°" : "";
  if (t.min === 0 && unit !== "percent" && unit !== "ratio") return `< ${t.max}${u}`;
  return `${t.min}–${t.max}${u}`;
}

export function fmtVal(v, unit) {
  const u = unit === "percent" || unit === "pct_diff" ? "%" : unit === "deg" ? "°" : "";
  return `${v.toFixed(digitsForUnit(unit))}${u}`;
}

export function rangePercent(x, r, norm = "asian") {
  if (!Number.isFinite(x)) return 50;
  const t = tiersFor(r, norm);
  const clamp = (v) => Math.max(2, Math.min(98, v));
  if (r.tier_mode === "one_sided_diff") {
    if (x <= t[1].max) {
      const span = t[1].max || 1;
      return clamp(4 + (Math.max(0, x) / span) * 28);
    }
    const hi = t[6].max + Math.max(t[6].max - t[5].max, t[1].max * 0.5);
    return clamp(32 + ((x - t[1].max) / Math.max(1e-6, hi - t[1].max)) * 66);
  }
  if (x >= t[1].min && x <= t[1].max) {
    if (t[1].max === t[1].min) return 50;
    return 35 + ((x - t[1].min) / (t[1].max - t[1].min)) * 30;
  }
  if (x < t[1].min) {
    const step = Math.max(t[5].min - t[6].min, (t[1].max - t[1].min) * 0.25);
    const lo = t[6].min - step;
    return clamp(2 + ((x - lo) / Math.max(1e-6, t[1].min - lo)) * 33);
  }
  const step = Math.max(t[6].max - t[5].max, (t[1].max - t[1].min) * 0.25);
  const hi = t[6].max + step;
  return clamp(65 + ((x - t[1].max) / Math.max(1e-6, hi - t[1].max)) * 33);
}
