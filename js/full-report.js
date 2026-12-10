// Ayna — interactive detailed self-contained HTML report builder across all 4 pillars and every metric.
// Can be invoked via #export-html on the Overall tab or from the console on a live state object.

import { METRICS, POINT_RU, computeAll, partGeometry, isAngular } from "./metrics.js";
import { loadSheet, scoreAll, tiersFor, rangePercent, fmtRange, fmtVal } from "./scoring.js";
import { PROFILE_METRICS, computeProfileAll, profilePartGeometry } from "./profile-metrics.js";
import { loadProfileSheet, scoreProfileAll, fmtProfileIdeal, fmtProfileVal, profileRangePercent } from "./profile-scoring.js";
import { computeMiscCV } from "./misc-cv.js";
import {
  loadMiscSheet, loadPillarsSheet, scoreMiscAll, scoreAngularityAll, scoreDimorphismAll,
  classifyArchetype, scoreOverall,
} from "./pillars-scoring.js";
import {
  loadAynaV2Sheet, tierBadgeClass, fmtTierLabel, scoreHarmonyV2, scorePillarV2, scoreOverallV2,
} from "./ayna-v2-scoring.js";

const GROUP_RU = { MIR: "Главные", RWHI: "Высокая важность", LIR: "Дополнительные" };
const GROUP_SUB = { MIR: "45% балла", RWHI: "40% балла", LIR: "15% балла" };
const P_GROUP_RU = { jaw: "Челюсть и шея", nose: "Нос и губы", brow: "Лоб, глаза и профиль" };
const P_GROUP_SUB = { jaw: "64.6 / 180", nose: "59.0 / 180", brow: "56.4 / 180" };
const MISC_GROUP_RU = {
  symmetry: "Симметрия", eyes: "Зона глаз", nose: "Нос", mouth: "Область рта",
  ears: "Уши", skin: "Кожа", hair: "Волосы", other: "Прочее и контраст",
};
const ANG_GROUP_RU = { lower_third: "Нижняя треть", midface: "Средняя треть и виски" };
const DIM_GROUP_RU = { bone: "Костный каркас", eyes: "Глаза и брови", soft: "Пропорции и мягкие ткани" };
const COLORS = { A: "#ffffff", B: "#7dd3fc", C: "#fcd34d", D: "#86efac", "∠": "#fda4af", "∠1": "#fda4af", "∠2": "#c4b5fd" };
const isSideKey = (k) => /[AB]$/.test(k) && k in POINT_RU;

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;",
}[c]));
const safeJson = (obj) => JSON.stringify(obj).replace(/<\//g, "<\\/");
const r1 = (n) => Math.round(n * 10) / 10;

function safePhotoUrl(img) {
  if (!img || typeof img.toDataURL !== "function") return "";
  try { return img.toDataURL("image/jpeg", 0.88); } catch { return ""; }
}

function profilePartText(p, v) {
  if (typeof v === "object" && v != null) {
    const bits = [];
    if (v.ulMm != null) bits.push(`В. губа ${v.ulMm >= 0 ? "+" : ""}${v.ulMm.toFixed(1)} мм`);
    if (v.llMm != null) bits.push(`Н. губа ${v.llMm >= 0 ? "+" : ""}${v.llMm.toFixed(1)} мм`);
    if (!bits.length && v.estMm != null) bits.push(`~${v.estMm >= 0 ? "+" : ""}${v.estMm.toFixed(1)} мм`);
    return bits.join(" · ") || v.label || "—";
  }
  if (!Number.isFinite(v)) return "—";
  return ["angle", "fh_angle", "vert_angle", "oriented_angle"].includes(p.kind)
    ? `${v.toFixed(1)}°`
    : `${v.toFixed(0)} px`;
}

function newStageData(photo, meta = {}) {
  return {
    photo,
    title: meta.title || "",
    val: meta.val || "",
    ideal: meta.ideal || "",
    tierText: meta.tierText || "—",
    tierClass: meta.tierClass || "na",
    legend: [],
    lines: [],
    dots: [],
    circles: [],
    arcs: [],
    pills: [],
  };
}

function pushLine(ov, p, q, c, d = false) {
  if (!p || !q || !Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(q.x) || !Number.isFinite(q.y)) return;
  ov.lines.push({ x1: r1(p.x), y1: r1(p.y), x2: r1(q.x), y2: r1(q.y), c, ...(d ? { d: 1 } : {}) });
}
function pushDot(ov, p, c) {
  if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return;
  ov.dots.push({ x: r1(p.x), y: r1(p.y), c });
}
function pushCircle(ov, p, rad, c) {
  if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(rad)) return;
  ov.circles.push({ x: r1(p.x), y: r1(p.y), r: r1(rad), c });
}
function pushPill(ov, t, x, y, c) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  ov.pills.push({ t: String(t), x: r1(x), y: r1(y), c });
}
function pushArc(ov, v, a, b, rad, c) {
  if (!v || !a || !b || !Number.isFinite(rad)) return;
  const a1 = Math.atan2(a.y - v.y, a.x - v.x);
  const a2 = Math.atan2(b.y - v.y, b.x - v.x);
  let start = a1, end = a2;
  if (((end - start + 2 * Math.PI) % (2 * Math.PI)) > Math.PI) [start, end] = [end, start];
  const x1 = v.x + rad * Math.cos(start), y1 = v.y + rad * Math.sin(start);
  const x2 = v.x + rad * Math.cos(end), y2 = v.y + rad * Math.sin(end);
  const midA = start + (((end - start + 2 * Math.PI) % (2 * Math.PI)) / 2);
  ov.arcs.push({ x1: r1(x1), y1: r1(y1), x2: r1(x2), y2: r1(y2), r: r1(rad), c });
  return midA;
}

function buildFrontalOverlay(m, r, s, fRes, fW, norm, mode) {
  if (!fRes?.Q?.zygA || !fRes?.Q?.zygB) return null;
  const ideal = fmtRange(tiersFor(r, norm)[1], r.unit);
  const ov = newStageData("frontal", {
    title: m.ru,
    val: s ? fmtVal(s.value, r.unit) : "—",
    ideal: `идеал ${ideal}`,
    tierText: s ? (mode === "smooth" ? `${s.score.toFixed(0)} б.` : `Tier ${s.tier}`) : "—",
    tierClass: s ? `t${s.tier}` : "na",
  });
  const k = Math.max(0.85, (fW || 700) / 420);
  const { Q, unrot } = fRes;
  const faceW = Math.abs(Q.zygB.x - Q.zygA.x) || 200;
  const vals = fRes.partVals?.[m.code] || [];
  const sideSeen = {}, sharedRulers = [];

  m.parts.forEach((part, pi) => {
    const color = COLORS[part.label] || "#ffffff";
    const v = vals[pi];
    if (Number.isFinite(v)) {
      ov.legend.push({
        label: part.label,
        ru: part.ru,
        val: isAngular(part) ? `${v.toFixed(1)}°` : `${v.toFixed(0)} px`,
        c: color,
      });
    }
    const sk = part.kind === "v" ? [part.a, part.b].find(isSideKey) : null;
    let offset = 0, lblSgn = null;
    if (part.kind === "v" && !sk && Q[part.a] && Q[part.b]) {
      const y1 = Math.min(Q[part.a].y, Q[part.b].y), y2 = Math.max(Q[part.a].y, Q[part.b].y);
      offset = [0, 0.08, -0.08, 0.16, -0.16, 0.24].map((f) => f * faceW).find((o) =>
        !sharedRulers.some((rl) => Math.abs(rl.o - o) < 0.04 * faceW && rl.y1 < y2 - 2 * k && y1 < rl.y2 - 2 * k)) ?? 0;
      sharedRulers.push({ o: offset, y1, y2 });
    } else if (sk) {
      const side = sk.slice(-1), out = side === "A" ? -1 : 1;
      if (sideSeen[side]) offset = out * 9 * k;
      lblSgn = sideSeen[side] ? out : -out;
      sideSeen[side] = true;
    }
    const g = partGeometry(part, Q, unrot, offset);
    if (!g) return;
    const sgn = pi % 2 === 0 ? -1 : 1;
    if (part.kind === "tilt") {
      const a = Q[part.a], b = Q[part.b];
      pushLine(ov, unrot(a), unrot({ x: b.x, y: a.y }), "rgba(255,255,255,.55)", true);
      pushLine(ov, g.p, g.q, color);
      pushDot(ov, g.p, color); pushDot(ov, g.q, color);
      const out = b.x > a.x ? 1 : -1;
      const lp = unrot({ x: b.x + out * 30 * k, y: b.y - 6 * k });
      if (Number.isFinite(v)) pushPill(ov, `${part.label} ${v.toFixed(1)}°`, lp.x, lp.y, color);
    } else if (g.type === "line" || g.type === "vline") {
      pushLine(ov, g.p, g.q, color);
      if (g.type === "vline") {
        const len = Math.hypot(g.q.x - g.p.x, g.q.y - g.p.y) || 1;
        const nx = -(g.q.y - g.p.y) / len, ny = (g.q.x - g.p.x) / len, t = 6 * k;
        for (const p of [g.p, g.q]) pushLine(ov, { x: p.x - nx * t, y: p.y - ny * t }, { x: p.x + nx * t, y: p.y + ny * t }, color);
        for (const [key, end] of [[part.a, g.p], [part.b, g.q]]) {
          const real = unrot(Q[key]);
          if (Math.hypot(real.x - end.x, real.y - end.y) > 6 * k) {
            pushLine(ov, end, real, color, true);
            pushDot(ov, real, color);
          }
        }
        pushPill(ov, part.label, (g.p.x + g.q.x) / 2 + (lblSgn ?? sgn) * 14 * k, (g.p.y + g.q.y) / 2, color);
      } else {
        pushDot(ov, g.p, color); pushDot(ov, g.q, color);
        const side = isSideKey(part.a) && isSideKey(part.b) ? part.a.slice(-1) : null;
        const leftEnd = g.p.x <= g.q.x ? g.p : g.q, rightEnd = g.p.x <= g.q.x ? g.q : g.p;
        const goLeft = side ? side === "A" : pi % 2 === 0;
        const e = goLeft ? leftEnd : rightEnd;
        pushPill(ov, part.label, e.x + (goLeft ? -1 : 1) * 15 * k, e.y, color);
      }
    } else if (g.type === "angle") {
      pushLine(ov, g.v, g.a, color); pushLine(ov, g.v, g.b, color);
      pushDot(ov, g.v, color); pushDot(ov, g.a, color); pushDot(ov, g.b, color);
      const rad = 26 * k;
      const midA = pushArc(ov, g.v, g.a, g.b, rad, color);
      if (Number.isFinite(midA) && Number.isFinite(v)) {
        pushPill(ov, `${part.label} ${v.toFixed(1)}°`, g.v.x + Math.cos(midA) * (rad + 22 * k), g.v.y + Math.sin(midA) * (rad + 22 * k), color);
      }
    }
  });
  return ov;
}

function buildProfileOverlay(m, r, s, pRes, pW, gender, mode) {
  if (!pRes?.Q?.fhPorion || !pRes?.Q?.fhOrbitale || m.na) return null;
  const ideal = fmtProfileIdeal(r, gender);
  const ov = newStageData("profile", {
    title: r.ru,
    val: s ? fmtProfileVal(s, r) : "—",
    ideal: `идеал ${ideal}`,
    tierText: s ? (mode === "smooth" ? `${s.score100.toFixed(0)}%` : `Tier ${s.tier}`) : "—",
    tierClass: s ? `t${s.tier}` : "na",
  });
  const k = Math.max(0.85, (pW || 700) / 420);
  const { Q, unrot, dir } = pRes;
  const vals = pRes.partVals?.[m.code] || [];
  const hY = Q.fhPorion.y;
  const span = Math.max((pW || 700) * 0.35, Math.abs((Q.pronasale?.x || Q.fhPorion.x) - Q.fhPorion.x) * 1.15);
  pushLine(ov, unrot({ x: Q.fhPorion.x - dir * 30 * k, y: hY }), unrot({ x: Q.fhPorion.x + dir * span, y: hY }), "rgba(125,211,252,.45)", true);

  m.parts.forEach((part, pi) => {
    const color = COLORS[part.label] || "#ffffff";
    const v = vals[pi];
    if (v != null) {
      ov.legend.push({ label: part.label, ru: part.ru, val: profilePartText(part, v), c: color });
    }
    const g = profilePartGeometry(part, Q, unrot, dir);
    if (!g) return;
    if (g.type === "line") {
      pushLine(ov, g.p, g.q, color);
      pushDot(ov, g.p, color); pushDot(ov, g.q, color);
      if (g.leaderFrom && g.leaderTo) { pushLine(ov, g.leaderFrom, g.leaderTo, color, true); pushDot(ov, g.leaderFrom, color); }
      pushPill(ov, part.label, (g.p.x + g.q.x) / 2 + (pi % 2 === 0 ? -14 : 14) * k, (g.p.y + g.q.y) / 2, color);
    } else if (g.type === "proj") {
      if (g.refFrom && g.refTo) pushLine(ov, g.refFrom, g.refTo, "rgba(255,255,255,.55)", true);
      pushLine(ov, g.p, g.q, color);
      pushDot(ov, g.p, color); pushDot(ov, g.q, color);
      pushPill(ov, part.label, (g.p.x + g.q.x) / 2 + (pi % 2 === 0 ? -12 : 12) * k, (g.p.y + g.q.y) / 2, color);
    } else if (g.type === "dashed") {
      pushLine(ov, g.p, g.q, "rgba(255,255,255,.55)", true);
    } else if (g.type === "angle") {
      pushLine(ov, g.v, g.a, g.dashedA ? "rgba(255,255,255,.65)" : color, !!g.dashedA);
      pushLine(ov, g.v, g.b, color);
      const rad = 26 * k;
      const midA = pushArc(ov, g.v, g.a, g.b, rad, color);
      if (Number.isFinite(midA) && Number.isFinite(v)) {
        pushPill(ov, `${part.label} ${Number(v).toFixed(1)}°`, g.v.x + Math.cos(midA) * (rad + 22 * k), g.v.y + Math.sin(midA) * (rad + 22 * k), color);
      }
    } else if (g.type === "lip_line") {
      pushLine(ov, g.p, g.q, color);
      pushDot(ov, g.p, color); pushDot(ov, g.q, color);
      for (const d of (g.drops || [])) {
        pushLine(ov, d.lip, d.foot, "#fcd34d");
        pushDot(ov, d.lip, "#fcd34d"); pushDot(ov, d.foot, "#fcd34d");
      }
      pushPill(ov, part.label, (g.p.x + g.q.x) / 2 - dir * 18 * k, (g.p.y + g.q.y) / 2, color);
    }
  });
  return ov;
}

function buildV2SuppOverlay(it, s, kind, fP, pRes, cv, fW, fH, pW, gender, mode) {
  const tierText = !s ? "—" : mode === "smooth" ? `${s.score100.toFixed(0)}%` : fmtTierLabel(s.tier);
  const tierClass = s ? tierBadgeClass(s.tier) : "na";
  const valText = s?.valText || "Не оценено";

  if (kind === "profile") {
    if (!pRes?.Q?.earTop || !pRes?.Q?.earBot) return null;
    const { Q, unrot, dir } = pRes;
    const ov = newStageData("profile", {
      title: it.ru, val: valText, ideal: `Идеал: ${it.ideal_text}`, tierText, tierClass,
    });
    const k = Math.max(0.85, (pW || 700) / 420);
    if (it.code === "H_EAR_H") {
      const spanX = Math.max(80 * k, Math.abs(Q.glabella.x - Q.earTop.x) * 1.15);
      pushLine(ov, unrot({ x: Q.earTop.x - dir * 18 * k, y: Q.glabella.y }), unrot({ x: Q.earTop.x + dir * spanX, y: Q.glabella.y }), "#7dd3fc", true);
      pushLine(ov, unrot({ x: Q.earBot.x - dir * 18 * k, y: Q.subnasale.y }), unrot({ x: Q.earBot.x + dir * spanX, y: Q.subnasale.y }), "#fcd34d", true);
      pushLine(ov, unrot(Q.earTop), unrot(Q.earBot), "#86efac");
      pushDot(ov, unrot(Q.earTop), "#86efac"); pushDot(ov, unrot(Q.earBot), "#86efac");
      ov.legend.push({ label: "A", ru: "Верх и мочка уха к уровням лица", val: valText, c: "#86efac" });
    } else {
      const vRef = { x: Q.earBot.x, y: Q.earTop.y };
      pushLine(ov, unrot(Q.earBot), unrot(vRef), "rgba(255,255,255,.65)", true);
      pushLine(ov, unrot(Q.earBot), unrot(Q.earTop), "#fda4af");
      pushArc(ov, unrot(Q.earBot), unrot(vRef), unrot(Q.earTop), 26 * k, "#fda4af");
      ov.legend.push({ label: "A", ru: "Наклон оси уха к вертикали", val: valText, c: "#fda4af" });
    }
    return ov;
  }

  if (!fP) return null;
  const ov = newStageData("frontal", {
    title: it.ru, val: valText, ideal: `Идеал: ${it.ideal_text}`, tierText, tierClass,
  });
  const k = Math.max(0.85, (fW || 700) / 420);
  const vg = cv?.v2?.guides || {};
  if (it.code === "H_BROW_LEN") {
    if (vg.browTailImgA && vg.browTailImgB) {
      pushLine(ov, vg.browTailImgA, vg.browTailImgB, "#86efac");
      pushDot(ov, vg.browTailImgA, "#86efac"); pushDot(ov, vg.browTailImgB, "#86efac");
    }
    pushLine(ov, fP.zygA, fP.zygB, "#7dd3fc");
    ov.legend.push({ label: "A", ru: "Охват бровей / скулы", val: valText, c: "#86efac" });
  } else if (it.code === "H_IRIS_PFL") {
    pushLine(ov, fP.innerA, fP.outerA, "#7dd3fc"); pushLine(ov, fP.innerB, fP.outerB, "#7dd3fc");
    if (vg.rIrisA) pushCircle(ov, fP.pupilA, vg.rIrisA, "#fcd34d");
    if (vg.rIrisB) pushCircle(ov, fP.pupilB, vg.rIrisB, "#fcd34d");
    ov.legend.push({ label: "A", ru: "Длина глаза / диаметр радужки", val: valText, c: "#fcd34d" });
  } else if (it.code === "H_DORSUM_W") {
    if (vg.dorsumImgA && vg.dorsumImgB) pushLine(ov, vg.dorsumImgA, vg.dorsumImgB, "#86efac");
    pushLine(ov, fP.innerA, fP.innerB, "#7dd3fc");
    ov.legend.push({ label: "A", ru: "Ширина спинки / межглазье", val: valText, c: "#86efac" });
  } else if (it.code === "H_RADIX_W") {
    if (vg.radixImgA && vg.radixImgB) pushLine(ov, vg.radixImgA, vg.radixImgB, "#fda4af");
    pushLine(ov, fP.innerA, fP.innerB, "#7dd3fc");
    ov.legend.push({ label: "A", ru: "Ширина корня носа / межглазье", val: valText, c: "#fda4af" });
  } else if (it.code === "H_CRANIAL_W") {
    if (vg.cranImgA && vg.cranImgB) pushLine(ov, vg.cranImgA, vg.cranImgB, "#c4b5fd");
    pushLine(ov, fP.zygA, fP.zygB, "#7dd3fc");
    ov.legend.push({ label: "A", ru: "Ширина свода / скулы", val: valText, c: "#c4b5fd" });
  }
  return ov;
}

function buildPillarOverlay(viewKind, it, s, fP, cv, fW, fH, overlaysMap, norm, gender, mode) {
  const isAsian = norm === "asian";
  const idealRaw = viewKind === "misc"
    ? (isAsian ? (it.asian_ideal || it.ideal) : (it.euro_ideal || it.ideal))
    : viewKind === "angularity" ? (gender === "female" && it.female_ideal ? it.female_ideal : (it.male_ideal || it.ideal))
    : (gender === "female" ? (it.female_ideal || it.ideal) : (it.male_ideal || it.ideal));
  const tierText = !s ? "—" : mode === "smooth" ? `${s.score100.toFixed(0)}%` : fmtTierLabel(s.tier);
  const tierClass = s ? tierBadgeClass(s.tier) : "na";
  const valText = s ? (s.valText || (s.maxPoints === 96 ? `${s.score100.toFixed(0)} / 96` : `${s.points >= 0 ? "+" : ""}${s.points.toFixed(1)} б.`)) : "Не оценено";

  // Reuse exact frontal or profile ratio lines when a pillar item maps cleanly onto one
  const cloneFrom = (refKey, noteLabel) => {
    const src = overlaysMap[refKey];
    if (!src) return null;
    return {
      ...src,
      title: it.ru,
      val: valText,
      ideal: idealRaw ? `Идеал: ${idealRaw}` : src.ideal,
      tierText,
      tierClass,
      legend: src.legend.length ? src.legend : [{ label: "A", ru: noteLabel, val: valText, c: "#7dd3fc" }],
    };
  };

  if (viewKind === "angularity") {
    if ((it.id === 303 || it.code === "A2_GONION_SHARP") && overlaysMap["P:GONIAL"]) return cloneFrom("P:GONIAL", "Гониальный угол");
    if ((it.id === 303 || it.code === "A2_GONION_SHARP") && overlaysMap["F:JFA"]) return cloneFrom("F:JFA", "Угол нижней челюсти");
    if (it.id === 304 && overlaysMap["P:CONVEXITY_G"]) return cloneFrom("P:CONVEXITY_G", "Выпуклость профиля");
    if (it.id === 304 && overlaysMap["P:MAXILLA_PROJ"]) return cloneFrom("P:MAXILLA_PROJ", "Проекция максиллы");
    if ((it.id === 305 || it.code === "A2_MANDIBLE_PROFILE") && overlaysMap["P:RAMUS_MAND"]) return cloneFrom("P:RAMUS_MAND", "Рамус / тело челюсти");
    if ((it.id === 308 || it.code === "A2_CHIN_ANG") && overlaysMap["F:CTPR"]) return cloneFrom("F:CTPR", "Подбородок / фильтрум");
    if ((it.id === 309 || it.code === "A2_FAT_DIST") && overlaysMap["P:SUBMENTAL"]) return cloneFrom("P:SUBMENTAL", "Шейно-подбородочный угол");
  }
  if (viewKind === "dimorphism") {
    if ((it.id === 401 || it.id === 503 || it.code === "D2_JAW_ZYG") && overlaysMap["F:BIGONIAL W"]) return cloneFrom("F:BIGONIAL W", "Ширина челюсти к скулам");
    if ((it.id === 402 || it.id === 502) && overlaysMap["P:NASOFRONTAL"]) return cloneFrom("P:NASOFRONTAL", "Носолобный угол");
    if (it.id === 403 && overlaysMap["F:FWHR"]) return cloneFrom("F:FWHR", "FWHR");
    if (it.id === 504 && overlaysMap["F:TFWHR"]) return cloneFrom("F:TFWHR", "Полное FWHR");
    if (it.id === 404 && overlaysMap["F:ESR"]) return cloneFrom("F:ESR", "Межглазье");
    if (it.id === 406 && overlaysMap["F:MFR"]) return cloneFrom("F:MFR", "Пропорция средней трети");
    if ((it.id === 407 || it.code === "D2_RAMUS") && overlaysMap["P:RAMUS_MAND"]) return cloneFrom("P:RAMUS_MAND", "Длина ветви и угол челюсти");
    if (it.id === 407 && overlaysMap["P:GONIAL"]) return cloneFrom("P:GONIAL", "Гониальный угол");
    if ((it.id === 408 || it.code === "D2_BROW_COMPLEX") && overlaysMap["F:BROW SETNESS"]) return cloneFrom("F:BROW SETNESS", "Посадка бровей");
    if (it.code === "D2_FRONTAL_BONE" && overlaysMap["F:BITEMPORAL W"]) return cloneFrom("F:BITEMPORAL W", "Ширина висков");
    if (it.code === "D2_DORSUM_BASE" && overlaysMap["P:NASOLABIAL"]) return cloneFrom("P:NASOLABIAL", "Наклон основания носа");
    if ((it.id === 409 || it.code === "D2_EYE_DIM") && overlaysMap["F:EAR"]) return cloneFrom("F:EAR", "Открытость глаз");
    if (it.id === 411 && overlaysMap["F:CTPR"]) return cloneFrom("F:CTPR", "Подбородок");
    if ((it.id === 413 || it.id === 507) && overlaysMap["F:CANTHAL TILT"]) return cloneFrom("F:CANTHAL TILT", "Кантальный наклон");
    if (it.id === 415 && overlaysMap["F:BROW TILT"]) return cloneFrom("F:BROW TILT", "Линия и наклон бровей");
    if (it.id === 505 && overlaysMap["F:BIGONIAL W"]) return cloneFrom("F:BIGONIAL W", "Сила нижней трети");
  }
  if (viewKind === "misc") {
    if (it.code === "S_EYE_CT" && overlaysMap["F:CANTHAL TILT"]) return cloneFrom("F:CANTHAL TILT", "Симметрия наклона глаз");
    if (it.code === "S_EYE_BT" && overlaysMap["F:BROW TILT"]) return cloneFrom("F:BROW TILT", "Симметрия бровей");
    if (it.code === "S_EYE_MCA" && overlaysMap["F:MCA"]) return cloneFrom("F:MCA", "Симметрия внутреннего уголка");
    if (it.code === "S_EYE_EAR" && overlaysMap["F:EAR"]) return cloneFrom("F:EAR", "Симметрия открытости глаз");
    if (it.code === "M2_EARS" && overlaysMap["VP:H_EAR_H"]) return cloneFrom("VP:H_EAR_H", "Положение и наклон ушей");
  }

  if (!fP) return null;
  const ov = newStageData("frontal", {
    title: it.ru,
    val: valText,
    ideal: idealRaw ? `Идеал: ${idealRaw}` : "",
    tierText,
    tierClass,
  });
  const k = Math.max(0.85, (fW || 700) / 420);
  const midX = (fP.pupilA.x + fP.pupilB.x) / 2;
  const drawMidline = () => pushLine(ov, { x: midX, y: Math.max(10, (fP.trichion?.y ?? fP.glabella.y - 60) - 8) }, { x: midX, y: Math.min((fH || 900) - 10, fP.menton.y + 10) }, "rgba(125,211,252,.55)", true);

  if (viewKind === "misc") {
    if (it.id === 201) {
      drawMidline();
      pushLine(ov, fP.pupilA, fP.pupilB, "#7dd3fc");
      pushLine(ov, fP.innerA, fP.outerA, "#86efac"); pushLine(ov, fP.innerB, fP.outerB, "#86efac");
      ov.legend.push({ label: "A", ru: "Зрачки и ось глаз", val: valText, c: "#7dd3fc" });
    } else if (it.id === 202) {
      drawMidline();
      pushLine(ov, fP.gonA, fP.gonB, "#fcd34d");
      pushLine(ov, fP.gonA, fP.chinCornerA, "#ffffff"); pushLine(ov, fP.gonB, fP.chinCornerB, "#ffffff");
      ov.legend.push({ label: "A", ru: "Углы челюсти к центру", val: valText, c: "#fcd34d" });
    } else if (it.id === 203) {
      drawMidline();
      pushLine(ov, fP.zygA, fP.zygB, "#7dd3fc");
      ov.legend.push({ label: "A", ru: "Боковая симметрия лица", val: valText, c: "#7dd3fc" });
    } else if (it.id === 204 || it.id === 216) {
      if (it.id === 204) drawMidline();
      pushLine(ov, fP.alarA, fP.alarB, "#fcd34d");
      pushLine(ov, fP.innerA, fP.innerB, "#7dd3fc");
      pushDot(ov, fP.noseTip, "#ffffff");
      ov.legend.push({ label: "A", ru: "Крылья носа", val: valText, c: "#fcd34d" });
      ov.legend.push({ label: "B", ru: "Внутренние уголки глаз", val: "", c: "#7dd3fc" });
    } else if (it.code === "M2_SYM_DORSUM") {
      drawMidline();
      const vg = cv?.v2?.guides;
      if (vg?.radixImgA && vg?.radixImgB) pushLine(ov, vg.radixImgA, vg.radixImgB, "#fcd34d");
      if (vg?.dorsumImgA && vg?.dorsumImgB) pushLine(ov, vg.dorsumImgA, vg.dorsumImgB, "#86efac");
      pushDot(ov, fP.nasion, "#ffffff"); pushDot(ov, fP.noseTip, "#ffffff");
      ov.legend.push({ label: "A", ru: "Центровка спинки носа", val: valText, c: "#86efac" });
    } else if (it.id === 205) {
      drawMidline();
      pushLine(ov, fP.browHeadA, fP.browPeakA, "#fda4af"); pushLine(ov, fP.browHeadB, fP.browPeakB, "#fda4af");
      ov.legend.push({ label: "A", ru: "Симметрия бровей", val: valText, c: "#fda4af" });
    } else if (it.id === 206 || it.id === 223 || it.id === 414 || it.id === 511 || it.code === "M2_LIPS") {
      if (it.id === 206) drawMidline();
      pushLine(ov, fP.mouthA, fP.mouthB, "#fda4af");
      pushLine(ov, fP.lipTop, fP.lipBot, "#86efac");
      ov.legend.push({ label: "A", ru: "Ширина и объём губ", val: valText, c: "#fda4af" });
    } else if (it.id === 207 || it.code === "M2_PERIORBITAL") {
      const g = cv?.guides;
      pushLine(ov, fP.botA, { x: fP.pupilA.x, y: fP.botA.y + 18 * k }, "#fcd34d");
      pushLine(ov, fP.botB, { x: fP.pupilB.x, y: fP.botB.y + 18 * k }, "#fcd34d");
      if (g?.cheekLCtr) pushCircle(ov, g.cheekLCtr, 12 * k, "#86efac");
      if (g?.cheekRCtr) pushCircle(ov, g.cheekRCtr, 12 * k, "#86efac");
      ov.legend.push({ label: "A", ru: "Подглазная тень к щеке", val: valText, c: "#86efac" });
    } else if (it.id === 211 || it.id === 213 || it.id === 214 || it.id === 236 || it.code === "M2_LID_EXPOSURE" || it.code === "M2_SCLERA_LIMBAL") {
      pushLine(ov, fP.topA, fP.botA, "#86efac"); pushLine(ov, fP.topB, fP.botB, "#86efac");
      pushLine(ov, fP.innerA, fP.outerA, "#7dd3fc"); pushLine(ov, fP.innerB, fP.outerB, "#7dd3fc");
      pushCircle(ov, fP.pupilA, 10 * k, "#fcd34d"); pushCircle(ov, fP.pupilB, 10 * k, "#fcd34d");
      ov.legend.push({ label: "A", ru: "Радужка и веки", val: valText, c: "#fcd34d" });
    } else {
      drawMidline();
      pushLine(ov, fP.alarA, fP.alarB, "#fcd34d");
      pushLine(ov, fP.mouthA, fP.mouthB, "#fda4af");
      const g = cv?.guides;
      for (const pt of [g?.cheekLCtr, g?.cheekRCtr, g?.fCenter, g?.lipCenter].filter(Boolean)) pushCircle(ov, pt, 12 * k, "#86efac");
      ov.legend.push({ label: "A", ru: it.ru, val: valText, c: "#86efac" });
    }
  } else if (viewKind === "angularity") {
    pushLine(ov, fP.zygA, fP.zygB, "#7dd3fc");
    pushLine(ov, fP.gonA, fP.gonB, "#fcd34d");
    pushLine(ov, fP.gonA, fP.chinCornerA, "#ffffff"); pushLine(ov, fP.chinCornerA, fP.menton, "#ffffff");
    pushLine(ov, fP.gonB, fP.chinCornerB, "#ffffff"); pushLine(ov, fP.chinCornerB, fP.menton, "#ffffff");
    pushDot(ov, fP.zygA, "#7dd3fc"); pushDot(ov, fP.zygB, "#7dd3fc");
    pushDot(ov, fP.gonA, "#fcd34d"); pushDot(ov, fP.gonB, "#fcd34d");
    pushDot(ov, fP.menton, "#ffffff");
    ov.legend.push({ label: "A", ru: "Скулы и контур нижней челюсти", val: valText, c: "#fcd34d" });
  } else {
    if (it.code === "D2_FACIAL_IDX") {
      const pMid = { x: (fP.pupilA.x + fP.pupilB.x) / 2, y: (fP.pupilA.y + fP.pupilB.y) / 2 };
      pushLine(ov, pMid, fP.menton, "#86efac");
      pushLine(ov, fP.zygA, fP.zygB, "#7dd3fc");
      ov.legend.push({ label: "A", ru: "Зрачки→подбородок / скулы", val: valText, c: "#86efac" });
    } else if (it.code === "D2_NECK_ZYG") {
      pushLine(ov, fP.zygA, fP.zygB, "#7dd3fc");
      if (fP.neckA && fP.neckB) pushLine(ov, fP.neckA, fP.neckB, "#86efac");
      ov.legend.push({ label: "A", ru: "Ширина шеи к скулам", val: valText, c: "#86efac" });
    } else {
      pushLine(ov, fP.templeA, fP.templeB, "#c4b5fd");
      pushLine(ov, fP.zygA, fP.zygB, "#7dd3fc");
      pushLine(ov, fP.gonA, fP.gonB, "#fcd34d");
      pushLine(ov, fP.innerA, fP.outerA, "#86efac"); pushLine(ov, fP.innerB, fP.outerB, "#86efac");
      pushLine(ov, fP.browMedA, fP.browPeakA, "#fda4af"); pushLine(ov, fP.browMedB, fP.browPeakB, "#fda4af");
      if (fP.neckA && fP.neckB) pushLine(ov, fP.neckA, fP.neckB, "#ffffff");
      ov.legend.push({ label: "A", ru: it.ru, val: valText, c: "#fcd34d" });
    }
  }
  return ov;
}

function collectHighlights({
  frontScores, profileScores, miscScores, angScores, dimoScores,
  sheet, profileSheet, miscSheet, angItems, dimoItems, norm, gender,
}) {
  const positives = [];
  const drags = [];

  if (frontScores && sheet) {
    for (const r of sheet.ratios) {
      const s = frontScores.perMetric[r.code];
      const m = METRICS.find((x) => x.code === r.code);
      if (!s || !m) continue;
      const pct = s.score;
      const item = {
        ovKey: `F:${r.code}`,
        pillar: "Анфас",
        name: m.ru,
        detail: `${fmtVal(s.value, r.unit)} (идеал ${fmtRange(tiersFor(r, norm)[1], r.unit)})`,
        tier: s.tier,
        maxTier: 7,
        pct,
        priority: (100 - pct) * (s.weight || 0.02) * 10,
        gainPriority: pct * (s.weight || 0.02) * 10,
      };
      if (s.tier <= 2 && pct >= 70) positives.push(item);
      if (s.tier >= 4 || pct < 45) drags.push(item);
    }
  }

  if (profileScores && profileSheet) {
    for (const r of profileSheet.metrics) {
      const s = profileScores.perMetric[r.code];
      if (!s) continue;
      const maxPts = Math.max(1, s.maxPoints || r.scores[0] || 10);
      const item = {
        ovKey: `P:${r.code}`,
        pillar: "Профиль",
        name: r.ru,
        detail: `${fmtProfileVal(s, r)} (идеал ${fmtProfileIdeal(r, gender)})`,
        tier: s.tier,
        maxTier: s.maxTier || r.scores.length,
        pct: s.score100,
        priority: maxPts - s.points,
        gainPriority: Math.max(0, s.points),
      };
      if (s.tier <= 2 && s.score100 >= 70) positives.push(item);
      if (s.tier >= 4 || s.points < maxPts * 0.45) drags.push(item);
    }
  }

  const pushPillarItems = (pillarName, prefix, items, scObj) => {
    if (!scObj || !items?.length) return;
    for (const it of items) {
      const s = scObj.perMetric[it.code];
      if (!s) continue;
      const maxPts = Math.max(1, s.maxPoints || it.scores[0] || 1);
      const valBit = s.valText ? `${s.valText} · ` : "";
      const ptsBit = `${s.points >= 0 ? "+" : ""}${s.points.toFixed(1)} / ${maxPts} б.`;
      const item = {
        ovKey: `${prefix}:${it.id}`,
        pillar: pillarName,
        name: it.ru,
        detail: `${valBit}${ptsBit}${s.manual ? " (вручную)" : ""}`,
        tier: s.tier,
        maxTier: s.maxTier || it.scores.length,
        pct: s.score100,
        priority: maxPts - s.points,
        gainPriority: Math.max(0, s.points),
      };
      if (s.tier <= 2 && s.points > 0) positives.push(item);
      if (s.tier >= 4 || s.points < 0) drags.push(item);
    }
  };

  pushPillarItems("Misc", "M", miscSheet?.items, miscScores);
  pushPillarItems("Angularity", "A", angItems, angScores);
  pushPillarItems("Dimorphism", "D", dimoItems, dimoScores);

  positives.sort((a, b) => b.gainPriority - a.gainPriority || a.tier - b.tier);
  drags.sort((a, b) => b.priority - a.priority || b.tier - a.tier);
  return { topPositives: positives.slice(0, 8), topDrags: drags.slice(0, 8) };
}

function renderPillarSection({
  id, keyPrefix, title, subtitle, items, sc, groupNames, norm, gender, mode, viewKind,
  overlays, fP, cv, fW, fH, extraTopHtml = "",
}) {
  if (!sc || !items?.length) return "";
  const isAsian = norm === "asian";
  const groupBars = Object.keys(groupNames).map((g) => {
    const gs = sc.groupScores[g];
    if (!gs) return "";
    return `<div class="sub"><div class="sub-top"><span>${esc(groupNames[g])} · <small>${gs.n}/${gs.of}</small></span><b>${gs.avg.toFixed(0)} / 100</b></div><div class="bar"><i style="width:${gs.avg.toFixed(1)}%"></i></div></div>`;
  }).join("");

  const rowsHtml = Object.keys(groupNames).map((g) => {
    const gItems = items.filter((it) => it.category === g);
    if (!gItems.length) return "";
    const gs = sc.groupScores[g];
    const rows = gItems.map((it) => {
      const s = sc.perMetric[it.code];
      const ovKey = `${keyPrefix}:${it.id}`;
      const ovObj = buildPillarOverlay(viewKind, it, s, fP, cv, fW, fH, overlays, norm, gender, mode);
      if (ovObj) overlays[ovKey] = ovObj;
      const canClick = !!overlays[ovKey];
      const ideal = viewKind === "misc"
        ? (isAsian ? it.asian_ideal : it.euro_ideal)
        : viewKind === "angularity" ? it.ideal
        : (gender === "female" ? it.female_ideal : it.male_ideal);
      const worst = viewKind === "misc" ? (isAsian ? it.asian_worst : it.euro_worst) : "";
      const note = (viewKind === "angularity" || viewKind === "dimorphism") && isAsian && it.asian_note
        ? `<div class="note-blue">Ориентир Азия / ЦА: ${esc(it.asian_note)}</div>` : "";
      if (!s) {
        return `<div class="row na${canClick ? " clickable" : ""}"${canClick ? ` data-ov-key="${esc(ovKey)}"` : ""}>
          <div>
            <b>${esc(it.ru)}</b>
            <div class="code">#${it.id} · не оценено (${it.measure_mode === "manual" ? "ручной тир" : "нет данных"})</div>
            ${ideal ? `<div class="parts">Идеал (T1): ${esc(ideal)}</div>` : ""}
            ${note}
          </div>
          <div class="val"><small>макс +${it.scores[0]}</small></div>
          <span class="tier na">—</span>
        </div>`;
      }
      const pos = Math.max(2, Math.min(98, 100 - s.score100)).toFixed(1);
      const badge = mode === "smooth" ? `${s.score100.toFixed(0)}%` : `Tier ${s.tier}`;
      const ptsTxt = `${s.points >= 0 ? "+" : ""}${s.points.toFixed(1)} б.`;
      return `<div class="row${canClick ? " clickable" : ""}"${canClick ? ` data-ov-key="${esc(ovKey)}"` : ""}>
        <div>
          <b>${esc(it.ru)}</b>
          <div class="code">#${it.id} · ${s.manual ? "вручную" : "авто"} · макс +${s.maxPoints}</div>
          ${ideal ? `<div class="parts">Идеал: ${esc(ideal)}${worst ? ` · Минус: ${esc(worst)}` : ""}</div>` : ""}
          ${note}
        </div>
        <div class="rwrap"><div class="rbar onesided"><i style="left:${pos}%"></i></div></div>
        <div class="val"><b>${s.valText ? esc(s.valText) : ptsTxt}</b><small>${s.valText ? ptsTxt : `из +${s.maxPoints}`}</small></div>
        <span class="tier t${Math.min(7, s.tier)}">${esc(badge)}</span>
      </div>`;
    }).join("");
    return `<div class="ghead"><h3>${esc(groupNames[g])}</h3><span>${gs ? `${gs.n}/${gs.of} · ${gs.avg.toFixed(0)}/100` : `0/${gItems.length}`}</span></div>${rows}`;
  }).join("");

  return `<section class="card" id="${id}">
    <div class="sec-head">
      <div>
        <h2>${esc(title)}</h2>
        <div class="meta">${esc(subtitle)} · Оценено ${sc.ratedCount} из ${items.length} (${sc.autoCount} авто + ${sc.manualRatedCount} вручную) · Сумма ${sc.earnedSum.toFixed(1)} / ${sc.maxSum.toFixed(0)}</div>
      </div>
      <div class="sec-badge"><b>${sc.total.toFixed(1)}</b><span>/ 100 (${sc.score10.toFixed(2)} / 10)</span></div>
    </div>
    ${extraTopHtml}
    <div class="subs" style="margin:14px 0 6px">${groupBars}</div>
    ${rowsHtml}
  </section>`;
}

function collectHighlightsV2({
  frontV2, profileV2, featV2, angV2, dimoV2, sheet, profileSheet, v2Sheet, norm, gender,
}) {
  const positives = [];
  const drags = [];

  if (frontV2 && sheet) {
    for (const r of sheet.ratios) {
      const s = frontV2.perMetric[r.code];
      const m = METRICS.find((x) => x.code === r.code);
      if (!s || !m) continue;
      const pct = s.score;
      const item = {
        ovKey: `F:${r.code}`, pillar: "Анфас", name: m.ru,
        detail: `${fmtVal(s.value, r.unit)} (идеал ${fmtRange(tiersFor(r, norm)[1], r.unit)})`,
        tier: s.tier, maxTier: 5,
        priority: (100 - pct) * (s.weight || 0.02) * 10,
        gainPriority: pct * (s.weight || 0.02) * 10,
      };
      if (s.tier <= 1.5) positives.push(item);
      if (s.tier >= 4) drags.push(item);
    }
    for (const it of (v2Sheet?.harmony_supplement?.frontal_items || [])) {
      const s = frontV2.suppScores?.[it.code];
      if (!s) continue;
      const item = {
        ovKey: `VF:${it.code}`, pillar: "Анфас (v2)", name: it.ru,
        detail: `${s.valText ? `${s.valText} · ` : ""}${s.score100.toFixed(0)} / 96`,
        tier: s.tier, maxTier: 5,
        priority: (100 - s.score100) * it.weight * 0.4,
        gainPriority: s.score100 * it.weight * 0.4,
      };
      if (s.tier <= 1.5) positives.push(item);
      if (s.tier >= 4) drags.push(item);
    }
  }

  if (profileV2 && profileSheet) {
    for (const r of profileSheet.metrics) {
      const s = profileV2.perMetric[r.code];
      if (!s) continue;
      const item = {
        ovKey: `P:${r.code}`, pillar: "Профиль", name: r.ru,
        detail: `${fmtProfileVal(s, r)} (идеал ${fmtProfileIdeal(r, gender)})`,
        tier: s.tier, maxTier: 5,
        priority: (100 - s.score100) * (s.maxPoints / 10),
        gainPriority: s.score100 * (s.maxPoints / 10),
      };
      if (s.tier <= 1.5) positives.push(item);
      if (s.tier >= 4) drags.push(item);
    }
  }

  const pushV2Pillar = (pillarName, prefix, key, scObj) => {
    const pCfg = v2Sheet?.pillars?.[key];
    if (!pCfg || !scObj) return;
    const zMap = Object.fromEntries(pCfg.zones.map((z) => [z.key, z.budget]));
    for (const it of pCfg.items) {
      const s = scObj.perMetric[it.code];
      if (!s) continue;
      const w = (zMap[it.zone] || 0.2) * it.weight;
      const item = {
        ovKey: `${prefix}:${it.code}`, pillar: pillarName, name: it.ru,
        detail: `${s.valText ? `${s.valText} · ` : ""}${s.score100.toFixed(0)} / 96${s.manual ? " (вручную)" : ""}`,
        tier: s.tier, maxTier: 5,
        priority: (100 - s.score100) * w * 10,
        gainPriority: s.score100 * w * 10,
      };
      if (s.tier <= 1.5) positives.push(item);
      if (s.tier >= 4) drags.push(item);
    }
  };

  pushV2Pillar("Здоровье и обрамление", "M", "features", featV2);
  pushV2Pillar("Рельеф и сухость", "A", "angularity", angV2);
  pushV2Pillar("Диморфизм", "D", "dimorphism", dimoV2);

  positives.sort((a, b) => b.gainPriority - a.gainPriority || a.tier - b.tier);
  drags.sort((a, b) => b.priority - a.priority || b.tier - a.tier);
  return { topPositives: positives.slice(0, 8), topDrags: drags.slice(0, 8) };
}

function renderV2PillarSection({
  id, keyPrefix, title, subtitle, pillarKey, v2Sheet, sc, norm, gender, mode,
  overlays, fP, cv, fW, fH, extraTopHtml = "",
}) {
  const pCfg = v2Sheet?.pillars?.[pillarKey];
  if (!sc || !pCfg) return "";
  const isAsian = norm === "asian";
  const isF = gender === "female";

  const zoneBars = pCfg.zones.map((z) => {
    const zs = sc.zoneScores[z.key];
    if (!zs) return "";
    return `<div class="sub"><div class="sub-top"><span>${esc(z.ru)} · <small>бюджет ${Math.round(z.budget * 100)}% · ${zs.n}/${zs.of}</small></span><b>${zs.avg.toFixed(0)} / 100</b></div><div class="bar"><i style="width:${zs.avg.toFixed(1)}%"></i></div></div>`;
  }).join("");

  const rowsHtml = pCfg.zones.map((z) => {
    const zItems = pCfg.items.filter((it) => it.zone === z.key && (!it.male_only || !isF));
    if (!zItems.length) return "";
    const zs = sc.zoneScores[z.key];
    const rows = zItems.map((it) => {
      const s = sc.perMetric[it.code];
      const ovKey = `${keyPrefix}:${it.code}`;
      const viewKind = pillarKey === "features" ? "misc" : pillarKey;
      const ovObj = buildPillarOverlay(viewKind, it, s, fP, cv, fW, fH, overlays, norm, gender, mode);
      if (ovObj) overlays[ovKey] = ovObj;
      const canClick = !!overlays[ovKey];
      const ideal = isF && it.female_ideal ? it.female_ideal : (it.male_ideal || it.ideal || "");
      const note = isAsian && it.asian_note ? `<div class="note-blue">Ориентир Азия / ЦА: ${esc(it.asian_note)}</div>` : "";
      if (!s) {
        return `<div class="row na${canClick ? " clickable" : ""}"${canClick ? ` data-ov-key="${esc(ovKey)}"` : ""}>
          <div>
            <b>${esc(it.ru)}</b>
            <div class="code">${Math.round(it.weight * 100)}% зоны · не оценено</div>
            ${ideal ? `<div class="parts">Оптимум: ${esc(ideal)}</div>` : ""}
            ${note}
          </div>
          <div class="val"><small>T1 = 96</small></div>
          <span class="tier na">—</span>
        </div>`;
      }
      const pos = Math.max(2, Math.min(98, 100 - s.score100)).toFixed(1);
      const badge = mode === "smooth" ? `${s.score100.toFixed(0)}%` : fmtTierLabel(s.tier);
      const ptsTxt = `${s.score100.toFixed(0)} / 96`;
      return `<div class="row${canClick ? " clickable" : ""}"${canClick ? ` data-ov-key="${esc(ovKey)}"` : ""}>
        <div>
          <b>${esc(it.ru)}</b>
          <div class="code">${Math.round(it.weight * 100)}% зоны · ${s.manual ? "вручную" : "авто"}</div>
          ${ideal ? `<div class="parts">Оптимум: ${esc(ideal)}</div>` : ""}
          ${note}
        </div>
        <div class="rwrap"><div class="rbar onesided"><i style="left:${pos}%"></i></div></div>
        <div class="val"><b>${s.valText ? esc(s.valText) : ptsTxt}</b><small>${s.valText ? ptsTxt : ""}</small></div>
        <span class="tier ${tierBadgeClass(s.tier)}">${esc(badge)}</span>
      </div>`;
    }).join("");
    return `<div class="ghead"><h3>${esc(z.ru)} <span class="zbudget">Бюджет ${Math.round(z.budget * 100)}%</span></h3><span>${zs ? `${zs.n}/${zs.of} · ${zs.avg.toFixed(0)}/100` : `0/${zItems.length}`}</span></div>${rows}`;
  }).join("");

  return `<section class="card" id="${id}">
    <div class="sec-head">
      <div>
        <h2>${esc(title)}</h2>
        <div class="meta">${esc(subtitle)} · Оценено ${sc.ratedCount} из ${sc.applicableCount} · Покрытие ${Math.round(sc.coverage * 100)}%</div>
      </div>
      <div class="sec-badge"><b>${sc.total.toFixed(1)}</b><span>/ 100 (${sc.score10.toFixed(2)} / 10)</span></div>
    </div>
    ${extraTopHtml}
    <div class="subs" style="margin:14px 0 6px">${zoneBars}</div>
    ${rowsHtml}
  </section>`;
}

export async function buildFullReportHtml(state) {
  if (!state) throw new Error("Не передано состояние window.__ayna");

  const norm = state.norm || "asian";
  const gender = state.gender || "male";
  const mode = state.mode || "tiers";
  const dimoVariant = state.dimoVariant || "rizza";
  const overallFormula = state.overallFormula || "rizza";
  const useV2 = (state.scoringSystem || "v2") === "v2";

  const [sheet, profileSheet, miscSheet, pillarsSheet, v2Sheet] = await Promise.all([
    state.sheet ? Promise.resolve(state.sheet) : loadSheet(),
    state.profileSheet ? Promise.resolve(state.profileSheet) : loadProfileSheet(),
    state.miscSheet ? Promise.resolve(state.miscSheet) : loadMiscSheet(),
    state.pillarsSheet ? Promise.resolve(state.pillarsSheet) : loadPillarsSheet(),
    state.v2Sheet ? Promise.resolve(state.v2Sheet) : loadAynaV2Sheet(),
  ]);

  const fSess = state.sessions?.frontal;
  const pSess = state.sessions?.profile;

  const fImg = state.view === "frontal" ? state.image : (fSess?.image || (state.view !== "profile" ? state.image : null));
  const fP = state.view === "frontal" ? state.P : (fSess?.P || null);
  const fW = fImg?.width || fSess?.W || (state.view === "frontal" ? state.W : 0) || 700;
  const fH = fImg?.height || fSess?.H || (state.view === "frontal" ? state.H : 0) || 900;
  const fLandmarks = state.view === "frontal" ? state.landmarks : (fSess?.landmarks || null);
  const fPose = state.view === "frontal" ? state.pose : (fSess?.pose || null);
  const fRes = fP ? computeAll(fP) : (state.view === "frontal" ? state.result : fSess?.result || null);

  const pImg = state.view === "profile" ? state.image : (pSess?.image || null);
  const pP = state.view === "profile" ? state.P : (pSess?.P || null);
  const pW = pImg?.width || pSess?.W || (state.view === "profile" ? state.W : 0) || 700;
  const pH = pImg?.height || pSess?.H || (state.view === "profile" ? state.H : 0) || 900;
  const pAlign = state.profileAlign || pSess?.profileAlign || "fh";
  const pTilt = state.profileTiltDeg ?? pSess?.profileTiltDeg ?? 0;
  const pRes = pP ? computeProfileAll(pP, { mode: pAlign, tiltDeg: pTilt }) : (state.view === "profile" ? state.result : pSess?.result || null);

  const fv = fRes?.values || null;
  const pv = pRes?.values || null;
  const cv = state.miscCV || (fImg && fLandmarks && fP ? computeMiscCV(fImg, fLandmarks, fP, fRes, fPose) : null);

  const earOk = !!(
    pSess?.profileGuide?.placed?.has("earTop") || pSess?.profileGuide?.placed?.has("earBot")
    || pSess?.touched?.has("earTop") || pSess?.touched?.has("earBot")
    || (state.view === "profile" && (state.profileGuide?.placed?.has("earTop") || state.profileGuide?.placed?.has("earBot") || state.touched?.has("earTop") || state.touched?.has("earBot")))
  );
  const manualOv = state.overallManual || {};
  const v2ManualTiers = state.v2ManualTiers || {};

  // Classic v1 scores
  const frontScoresV1 = fv ? scoreAll(fv, sheet, mode, norm) : (fSess?.scores && !fSess.scores.suppScores ? fSess.scores : null);
  const profileScoresV1 = pv ? scoreProfileAll(pv, profileSheet, mode, gender, state.profileManualTiers || {}) : null;
  const miscScoresV1 = scoreMiscAll(cv, miscSheet, { norm, gender, mode, manualTiers: state.miscManualTiers || {} });
  const angScoresV1 = scoreAngularityAll(cv, fv, pv, pillarsSheet, { mode, manualTiers: state.angManualTiers || {} });
  const dimoScoresV1 = scoreDimorphismAll(cv, fv, pv, pillarsSheet, { gender, variant: dimoVariant, mode, manualTiers: state.dimoManualTiers || {} });
  const altVariant = dimoVariant === "weighted" ? "rizza" : "weighted";
  const dimoAltScores = scoreDimorphismAll(cv, fv, pv, pillarsSheet, { gender, variant: altVariant, mode, manualTiers: state.dimoManualTiers || {} });

  const f10V1 = frontScoresV1 ? frontScoresV1.total / 10 : null;
  const p10V1 = profileScoresV1 ? profileScoresV1.total / 10 : null;
  const autoPillarsV1 = {
    harmony: (f10V1 != null && p10V1 != null) ? 0.6 * f10V1 + 0.4 * p10V1 : (f10V1 ?? p10V1 ?? null),
    features: miscScoresV1.ratedCount > 0 ? miscScoresV1.score10 : null,
    angularity: angScoresV1.ratedCount > 0 ? angScoresV1.score10 : null,
    dimorphism: dimoScoresV1.ratedCount > 0 ? dimoScoresV1.score10 : null,
  };
  const ovArgsV1 = {
    front10: manualOv.harmony != null ? manualOv.harmony : f10V1,
    profile10: manualOv.harmony != null ? null : p10V1,
    features10: manualOv.features ?? autoPillarsV1.features,
    angularity10: manualOv.angularity ?? autoPillarsV1.angularity,
    dimorphism10: manualOv.dimorphism ?? autoPillarsV1.dimorphism,
    gender,
    weightsConfig: pillarsSheet.overall_config,
  };
  const ovRizza = scoreOverall({ ...ovArgsV1, formula: "rizza" });
  const ovPower = scoreOverall({ ...ovArgsV1, formula: "power" });
  const ovV1 = overallFormula === "power" ? ovPower : ovRizza;

  // Ayna v2 hierarchical scores
  const harmonyV2 = scoreHarmonyV2({
    fv, pv, frontSheet: sheet, profileSheet, v2Sheet, cv, norm, gender, mode,
    profileManualTiers: state.profileManualTiers || {}, v2ManualTiers, earPlaced: earOk,
  });
  const featV2 = scorePillarV2("features", { cv, fv, pv, v2Sheet, norm, gender, mode, v2ManualTiers, earPlaced: earOk });
  const angV2 = scorePillarV2("angularity", { cv, fv, pv, v2Sheet, norm, gender, mode, v2ManualTiers, earPlaced: earOk });
  const dimoV2 = scorePillarV2("dimorphism", { cv, fv, pv, v2Sheet, norm, gender, mode, v2ManualTiers, earPlaced: earOk });
  const ovV2 = scoreOverallV2({
    harmonyV2, dimoV2, angV2, featV2, v2Sheet, gender, manualOverrides: manualOv, hasProfile: !!pv,
  });

  const frontScores = useV2 ? harmonyV2.frontV2 : frontScoresV1;
  const profileScores = useV2 ? harmonyV2.profileV2 : profileScoresV1;
  const miscScores = useV2 ? featV2 : miscScoresV1;
  const angScores = useV2 ? angV2 : angScoresV1;
  const dimoScores = useV2 ? dimoV2 : dimoScoresV1;
  const ov = useV2 ? ovV2 : ovV1;
  const autoPillars = useV2 ? ovV2.autoScores : autoPillarsV1;
  const front10 = frontScores ? frontScores.total / 10 : null;
  const profile10 = profileScores ? profileScores.total / 10 : null;

  const arch = classifyArchetype({
    frontalValues: fv,
    profileValues: pv,
    cv,
    dimoScore10: manualOv.dimorphism ?? autoPillars.dimorphism,
    angScore10: manualOv.angularity ?? autoPillars.angularity,
    gender,
    norm,
  });

  const angItems = pillarsSheet.angularity?.items || [];
  const dimoCfg = dimoVariant === "weighted" ? pillarsSheet.dimorphism_weighted : pillarsSheet.dimorphism_rizza;
  const dimoItems = dimoCfg?.items || [];

  const overlays = {};

  // Build Frontal HTML & Overlays FIRST so pillars can reuse exact lines
  let frontalHtml = "";
  if (frontScores && fRes) {
    const fGroupsMeta = useV2
      ? { MIR: "Главные", RWHI: "Высокая важность", LIR: "Дополнительные", V2_SUPP: "Доп. пропорции (Ayna v2)" }
      : GROUP_RU;
    const fSubsMeta = useV2
      ? { MIR: "40.5% балла", RWHI: "36% балла", LIR: "13.5% балла", V2_SUPP: "10% балла" }
      : GROUP_SUB;
    const fBars = Object.keys(fGroupsMeta).map((g) => {
      const gs = frontScores.groupScores[g];
      if (!gs) return "";
      return `<div class="sub"><div class="sub-top"><span>${esc(fGroupsMeta[g])} · <small>${esc(fSubsMeta[g])} · ${gs.n}/${gs.of}</small></span><b>${gs.avg.toFixed(0)} / 100</b></div><div class="bar"><i style="width:${gs.avg.toFixed(1)}%"></i></div></div>`;
    }).join("");
    let fGroups = Object.keys(GROUP_RU).map((g) => {
      const gs = frontScores.groupScores[g];
      const rows = sheet.ratios.filter((r) => r.group === g).map((r) => {
        const m = METRICS.find((x) => x.code === r.code);
        const s = frontScores.perMetric[r.code];
        const ideal = fmtRange(tiersFor(r, norm)[1], r.unit);
        const ovKey = `F:${r.code}`;
        const ovObj = m ? buildFrontalOverlay(m, r, s, fRes, fW, norm, mode) : null;
        if (ovObj) overlays[ovKey] = ovObj;
        const canClick = !!overlays[ovKey];
        if (!s) {
          return `<div class="row na${canClick ? " clickable" : ""}"${canClick ? ` data-ov-key="${esc(ovKey)}"` : ""}><div><b>${esc(m?.ru || r.code)}</b><div class="code">${esc(r.code)}</div></div><div class="val"><small>${esc(m?.na || m?.naMsg || "нет данных")}</small></div><span class="tier na">—</span></div>`;
        }
        const pos = rangePercent(s.value, r, norm).toFixed(1);
        const barCls = r.tier_mode === "one_sided_diff" ? "rbar onesided" : "rbar";
        const badge = mode === "smooth" ? `${s.score.toFixed(0)} б.` : fmtTierLabel(s.tier);
        const pVals = (fRes.partVals[r.code] || []).map((v, idx) => {
          const pt = m.parts[idx];
          if (!pt || !Number.isFinite(v)) return "";
          return `${esc(pt.label)} ${esc(pt.ru)}: ${isAngular(pt) ? `${v.toFixed(1)}°` : `${v.toFixed(0)} px`}`;
        }).filter(Boolean).join(" · ");
        return `<div class="row${canClick ? " clickable" : ""}"${canClick ? ` data-ov-key="${esc(ovKey)}"` : ""}>
          <div>
            <b>${esc(m.ru)}</b>
            <div class="code">${esc(r.code)} · вес ${(s.weight * 100).toFixed(1)}% · ${esc(m.formulaText)}</div>
            ${pVals ? `<div class="parts">${pVals}</div>` : ""}
          </div>
          <div class="rwrap"><div class="${barCls}"><i style="left:${pos}%"></i></div></div>
          <div class="val"><b>${esc(fmtVal(s.value, r.unit))}</b><small>идеал ${esc(ideal)}</small></div>
          <span class="tier ${tierBadgeClass(s.tier)}">${esc(badge)}</span>
        </div>`;
      }).join("");
      return `<div class="ghead"><h3>${esc(fGroupsMeta[g])}</h3><span>${esc(fSubsMeta[g])}${gs ? ` · ${gs.avg.toFixed(0)}/100` : ""}</span></div>${rows}`;
    }).join("");

    if (useV2) {
      const suppItems = v2Sheet.harmony_supplement?.frontal_items || [];
      const suppRows = suppItems.map((it) => {
        const s = frontScores.suppScores?.[it.code];
        const ovKey = `VF:${it.code}`;
        const ovObj = buildV2SuppOverlay(it, s, "frontal", fP, pRes, cv, fW, fH, pW, gender, mode);
        if (ovObj) overlays[ovKey] = ovObj;
        const canClick = !!overlays[ovKey];
        if (!s) {
          return `<div class="row na${canClick ? " clickable" : ""}"${canClick ? ` data-ov-key="${esc(ovKey)}"` : ""}><div><b>${esc(it.ru)}</b><div class="code">${esc(it.code)} · не оценено</div></div><div class="val"><small>${esc(it.ideal_text)}</small></div><span class="tier na">—</span></div>`;
        }
        const pos = Math.max(2, Math.min(98, 100 - s.score100)).toFixed(1);
        const badge = mode === "smooth" ? `${s.score100.toFixed(0)} б.` : fmtTierLabel(s.tier);
        return `<div class="row${canClick ? " clickable" : ""}"${canClick ? ` data-ov-key="${esc(ovKey)}"` : ""}>
          <div><b>${esc(it.ru)}</b><div class="code">${esc(it.code)} · ${s.manual ? "вручную" : "авто v2"}</div><div class="parts">${esc(it.t1)}</div></div>
          <div class="rwrap"><div class="rbar onesided"><i style="left:${pos}%"></i></div></div>
          <div class="val"><b>${esc(s.valText || `${s.score100.toFixed(0)} / 96`)}</b><small>идеал ${esc(it.ideal_text)}</small></div>
          <span class="tier ${tierBadgeClass(s.tier)}">${esc(badge)}</span>
        </div>`;
      }).join("");
      const sgs = frontScores.groupScores?.V2_SUPP;
      fGroups += `<div class="ghead"><h3>Доп. пропорции (Ayna v2)</h3><span>10% балла${sgs ? ` · ${sgs.avg.toFixed(0)}/100` : ""}</span></div>${suppRows}`;
    }

    const fCount = frontScores.ratedCount ?? Object.values(frontScores.perMetric).filter(Boolean).length;
    const fOf = frontScores.totalCount ?? sheet.ratios.length;
    frontalHtml = `<section class="card" id="sec-frontal">
      <div class="sec-head">
        <div><h2>1. Гармония анфас (${fCount} из ${fOf})</h2><div class="meta">Норма: ${norm === "european" ? "Европа" : "Азия / ЦА"} · Режим: ${mode === "smooth" ? "Плавный балл" : "По тирам таблицы"}</div></div>
        <div class="sec-badge"><b>${frontScores.total.toFixed(1)}</b><span>/ 100 (${(frontScores.total / 10).toFixed(2)} / 10)</span></div>
      </div>
      <div class="subs" style="margin:14px 0 6px">${fBars}</div>
      ${fGroups}
    </section>`;
  }

  // Build Profile HTML & Overlays
  let profileHtml = "";
  if (profileScores && pRes) {
    const pGroupsMeta = useV2
      ? { jaw: "Челюсть и шея", nose: "Нос и губы", brow: "Лоб, глаза и профиль", V2_EAR: "Посадка и ось уха (Ayna v2)" }
      : P_GROUP_RU;
    const pSubsMeta = useV2
      ? { jaw: "33.7%", nose: "30.8%", brow: "29.5%", V2_EAR: "6%" }
      : P_GROUP_SUB;
    const pBars = Object.keys(pGroupsMeta).map((g) => {
      const gs = profileScores.groupScores[g];
      if (!gs) return "";
      return `<div class="sub"><div class="sub-top"><span>${esc(pGroupsMeta[g])} · <small>${gs.n}/${gs.of}</small></span><b>${gs.avg.toFixed(0)} / 100</b></div><div class="bar"><i style="width:${gs.avg.toFixed(1)}%"></i></div></div>`;
    }).join("");
    let pGroups = Object.keys(P_GROUP_RU).map((g) => {
      const gs = profileScores.groupScores[g];
      const rows = profileSheet.metrics.filter((r) => r.group === g).map((r) => {
        const m = PROFILE_METRICS.find((x) => x.code === r.code);
        const s = profileScores.perMetric[r.code];
        const ideal = fmtProfileIdeal(r, gender);
        const ovKey = `P:${r.code}`;
        const ovObj = m ? buildProfileOverlay(m, r, s, pRes, pW, gender, mode) : null;
        if (ovObj) overlays[ovKey] = ovObj;
        const canClick = !!overlays[ovKey];
        if (!s) {
          return `<div class="row na${canClick ? " clickable" : ""}"${canClick ? ` data-ov-key="${esc(ovKey)}"` : ""}><div><b>${esc(r.ru)}</b><div class="code">${esc(r.name)}</div></div><div class="val"><small>${esc(m?.na || "нет данных")}</small></div><span class="tier na">—</span></div>`;
        }
        const pos = profileRangePercent(s, r, gender).toFixed(1);
        const barCls = r.tier_mode === "two_sided" ? "rbar" : "rbar onesided";
        const badge = mode === "smooth" ? `${s.score100.toFixed(0)}%` : fmtTierLabel(s.tier);
        const pVals = (pRes.partVals[r.code] || []).map((v, idx) => {
          const pt = m.parts[idx];
          return `${esc(pt.label)} ${esc(pt.ru)}: ${esc(profilePartText(pt, v))}`;
        }).join(" · ");
        const aNote = norm === "asian" && r.asian_note ? `<div class="note-blue">Азиатский ориентир: ${esc(r.asian_note)}</div>` : "";
        return `<div class="row${canClick ? " clickable" : ""}"${canClick ? ` data-ov-key="${esc(ovKey)}"` : ""}>
          <div>
            <b>${esc(r.ru)}</b>
            <div class="code">${esc(r.name)} · ${esc(m.formulaText)} · ${s.points.toFixed(1)} / ${s.maxPoints} б.${s.manual ? " (вручную)" : ""}</div>
            ${pVals ? `<div class="parts">${pVals}</div>` : ""}
            ${aNote}
          </div>
          <div class="rwrap"><div class="${barCls}"><i style="left:${pos}%"></i></div></div>
          <div class="val"><b>${esc(fmtProfileVal(s, r))}</b><small>идеал ${esc(ideal)}</small></div>
          <span class="tier ${tierBadgeClass(s.tier)}">${esc(badge)}</span>
        </div>`;
      }).join("");
      return `<div class="ghead"><h3>${esc(pGroupsMeta[g])}</h3><span>${esc(pSubsMeta[g])}${gs ? ` · ${gs.avg.toFixed(0)}/100` : ""}</span></div>${rows}`;
    }).join("");

    if (useV2) {
      const earItems = v2Sheet.harmony_supplement?.profile_items || [];
      const earRows = earItems.map((it) => {
        const s = profileScores.suppScores?.[it.code];
        const ovKey = `VP:${it.code}`;
        const ovObj = buildV2SuppOverlay(it, s, "profile", fP, pRes, cv, fW, fH, pW, gender, mode);
        if (ovObj) overlays[ovKey] = ovObj;
        const canClick = !!overlays[ovKey];
        if (!s) {
          return `<div class="row na${canClick ? " clickable" : ""}"${canClick ? ` data-ov-key="${esc(ovKey)}"` : ""}><div><b>${esc(it.ru)}</b><div class="code">${esc(it.code)} · не размечено</div></div><div class="val"><small>${esc(it.ideal_text)}</small></div><span class="tier na">—</span></div>`;
        }
        const pos = Math.max(2, Math.min(98, 100 - s.score100)).toFixed(1);
        const badge = mode === "smooth" ? `${s.score100.toFixed(0)}%` : fmtTierLabel(s.tier);
        return `<div class="row${canClick ? " clickable" : ""}"${canClick ? ` data-ov-key="${esc(ovKey)}"` : ""}>
          <div><b>${esc(it.ru)}</b><div class="code">${esc(it.code)} · ухо (Ayna v2)</div><div class="parts">${esc(it.t1)}</div></div>
          <div class="rwrap"><div class="rbar onesided"><i style="left:${pos}%"></i></div></div>
          <div class="val"><b>${esc(s.valText || `${s.score100.toFixed(0)} / 96`)}</b><small>идеал ${esc(it.ideal_text)}</small></div>
          <span class="tier ${tierBadgeClass(s.tier)}">${esc(badge)}</span>
        </div>`;
      }).join("");
      const egs = profileScores.groupScores?.V2_EAR;
      pGroups += `<div class="ghead"><h3>Посадка и ось уха (Ayna v2)</h3><span>6% профиля${egs ? ` · ${egs.avg.toFixed(0)}/100` : ""}</span></div>${earRows}`;
    }

    const pCount = profileScores.ratedCount ?? Object.values(profileScores.perMetric).filter(Boolean).length;
    const pOf = profileScores.totalCount ?? profileSheet.metrics.length;
    const pDeg = Number.isFinite(pRes.appliedDeg) ? pRes.appliedDeg : 0;
    profileHtml = `<section class="card" id="sec-profile">
      <div class="sec-head">
        <div><h2>2. Боковой профиль (${pCount} из ${pOf})</h2><div class="meta">Европейские нормы (${gender === "female" ? "жен." : "муж."}) · Выравнивание ${pAlign === "fh" ? "FH" : "NHP"} (${pDeg >= 0 ? "+" : ""}${pDeg.toFixed(1)}°)</div></div>
        <div class="sec-badge"><b>${profileScores.total.toFixed(1)}</b><span>/ 100 (${(profileScores.total / 10).toFixed(2)} / 10)</span></div>
      </div>
      <div class="subs" style="margin:14px 0 6px">${pBars}</div>
      ${pGroups}
    </section>`;
  }

  const miscHtml = useV2
    ? renderV2PillarSection({
        id: "sec-misc", keyPrefix: "M",
        title: "3. Здоровье, мягкие ткани и обрамление (Ayna v2)",
        subtitle: `${norm === "asian" ? "Азия / ЦА (единые штрафы)" : "Европа"} · ${gender === "female" ? "жен." : "муж."}`,
        pillarKey: "features", v2Sheet, sc: miscScores, norm, gender, mode, overlays, fP, cv, fW, fH,
      })
    : renderPillarSection({
        id: "sec-misc", keyPrefix: "M",
        title: "3. Misc / Черты и палитра",
        subtitle: `${norm === "asian" ? "Азия / ЦА (единые штрафы)" : "Европа"} · ${gender === "female" ? "жен." : "муж."}`,
        items: miscSheet.items, sc: miscScores, groupNames: MISC_GROUP_RU,
        norm, gender, mode, viewKind: "misc", overlays, fP, cv, fW, fH,
      });

  const angHtml = useV2
    ? renderV2PillarSection({
        id: "sec-angularity", keyPrefix: "A",
        title: "4. Рельеф и лицевая сухость (Ayna v2)",
        subtitle: `${norm === "asian" ? "Азия / ЦА (единые штрафы)" : "Европа"} · ${gender === "female" ? "жен." : "муж."}`,
        pillarKey: "angularity", v2Sheet, sc: angScores, norm, gender, mode, overlays, fP, cv, fW, fH,
      })
    : renderPillarSection({
        id: "sec-angularity", keyPrefix: "A",
        title: "4. Angularity / Рельеф",
        subtitle: `${norm === "asian" ? "Азия / ЦА (единые штрафы)" : "Европа"}`,
        items: angItems, sc: angScores, groupNames: ANG_GROUP_RU,
        norm, gender, mode, viewKind: "angularity", overlays, fP, cv, fW, fH,
      });

  const dimoAltNote = `<div class="w ok" style="background:#f8fafc;color:#3f3f46;border:1px solid #e4e4e7">Альтернативная модель диморфизма (${altVariant === "weighted" ? "Взвешенная · 11" : "Классика · 15"}): <b>${dimoAltScores.score10.toFixed(2)} / 10</b> (${dimoAltScores.total.toFixed(1)} / 100, оценено ${dimoAltScores.ratedCount}).</div>`;
  const dimoHtml = useV2
    ? renderV2PillarSection({
        id: "sec-dimorphism", keyPrefix: "D",
        title: "5. Половой диморфизм (Ayna v2)",
        subtitle: `${gender === "female" ? "жен." : "муж."} · ${norm === "asian" ? "Азия / ЦА (единые штрафы)" : "Европа"} · 5 ортогональных зон`,
        pillarKey: "dimorphism", v2Sheet, sc: dimoScores, norm, gender, mode, overlays, fP, cv, fW, fH,
      })
    : renderPillarSection({
        id: "sec-dimorphism", keyPrefix: "D",
        title: `5. Dimorphism (${dimoVariant === "weighted" ? "Взвешенная · 11" : "Классика · 15"})`,
        subtitle: `${gender === "female" ? "жен." : "муж."} · ${norm === "asian" ? "Азия / ЦА (единые штрафы)" : "Европа"}`,
        items: dimoItems, sc: dimoScores, groupNames: DIM_GROUP_RU,
        norm, gender, mode, viewKind: "dimorphism", overlays, fP, cv, fW, fH,
        extraTopHtml: `<div class="warns" style="margin-top:10px">${dimoAltNote}</div>`,
      });

  const { topPositives, topDrags } = useV2
    ? collectHighlightsV2({ frontV2: frontScores, profileV2: profileScores, featV2, angV2, dimoV2, sheet, profileSheet, v2Sheet, norm, gender })
    : collectHighlights({
        frontScores, profileScores, miscScores, angScores, dimoScores,
        sheet, profileSheet, miscSheet, angItems, dimoItems, norm, gender,
      });

  const now = new Date();
  const dateStr = now.toISOString().slice(0, 10);
  const stamp = now.toLocaleString("ru-RU");
  const fPhoto = safePhotoUrl(fImg);
  const pPhoto = safePhotoUrl(pImg);
  const photosPayload = {
    frontal: fPhoto ? { src: fPhoto, w: fW, h: fH } : null,
    profile: pPhoto ? { src: pPhoto, w: pW, h: pH } : null,
  };
  const hasAnyPhoto = !!(fPhoto || pPhoto);
  const initPhoto = photosPayload.frontal || photosPayload.profile || null;

  const pNames = useV2
    ? { harmony: "Harmony (Пропорции)", dimorphism: "Dimorphism (Диморфизм)", angularity: "Angularity (Рельеф и сухость)", features: "Health & Framing (Здоровье)" }
    : { harmony: "Harmony (Гармония)", features: "Misc / Features (Черты)", angularity: "Angularity (Рельеф)", dimorphism: "Dimorphism (Диморфизм)" };
  const pSubLine = useV2 ? {
    harmony: front10 != null && profile10 != null
      ? `60% Анфас (${front10.toFixed(2)}) + 40% Профиль (${profile10.toFixed(2)}) · покрытие ${Math.round(harmonyV2.coverage * 100)}%`
      : front10 != null ? `Только Анфас (${front10.toFixed(2)})` : profile10 != null ? `Только Профиль (${profile10.toFixed(2)})` : "Нет фото",
    features: `${featV2.ratedCount} из ${featV2.applicableCount} замерено (покрытие ${Math.round(featV2.coverage * 100)}%)`,
    angularity: `${angV2.ratedCount} из ${angV2.applicableCount} замерено (покрытие ${Math.round(angV2.coverage * 100)}%)`,
    dimorphism: `5 зон · ${dimoV2.ratedCount} из ${dimoV2.applicableCount} замерено (покрытие ${Math.round(dimoV2.coverage * 100)}%)`,
  } : {
    harmony: front10 != null && profile10 != null
      ? `60% Анфас (${front10.toFixed(2)}) + 40% Профиль (${profile10.toFixed(2)})`
      : front10 != null ? `Только Анфас (${front10.toFixed(2)})` : profile10 != null ? `Только Профиль (${profile10.toFixed(2)})` : "Нет фото",
    features: `${miscScores.ratedCount} из 47 замерено (${miscScores.autoCount} авто + ${miscScores.manualRatedCount} вручную)`,
    angularity: `${angScores.ratedCount} из 10 замерено (${angScores.autoCount} авто + ${angScores.manualRatedCount} вручную)`,
    dimorphism: `${dimoVariant === "weighted" ? "Взвешенная · 11" : "Классика · 15"} · оценено ${dimoScores.ratedCount}`,
  };

  const ovBarsHtml = Object.entries(ov.weights).map(([k, w]) => {
    const val = ov.rawScores[k];
    const pct = val != null ? (val / 10) * 100 : 0;
    const isMan = manualOv[k] != null;
    return `<div class="sub"><div class="sub-top"><span>${esc(pNames[k])} · <small>${(w * 100).toFixed(0)}%${isMan ? " · свой балл" : ""}</small></span><b>${val != null ? `${val.toFixed(2)} / 10` : "—"}</b></div><div class="bar"><i style="width:${pct.toFixed(1)}%"></i></div></div>`;
  }).join("");

  const ovRowsHtml = Object.entries(ov.weights).map(([k, w]) => {
    const val = ov.rawScores[k];
    const contrib = ov.contributions[k];
    const imp = ov.impacts[k];
    const autoV = autoPillars[k];
    const manTag = manualOv[k] != null ? ` · задано вручную (авто ${autoV != null ? autoV.toFixed(2) : "—"})` : "";
    return `<div class="row">
      <div>
        <b>${esc(pNames[k])}</b>
        <div class="code">${esc(pSubLine[k])}${esc(manTag)}</div>
        <div class="parts">Вес ${(w * 100).toFixed(0)}% · вклад в итог ${contrib != null ? contrib.toFixed(2) : "—"}</div>
      </div>
      <div class="rwrap"><div class="rbar onesided"><i style="left:${val != null ? (100 - val * 10).toFixed(1) : 50}%"></i></div></div>
      <div class="val"><b>${val != null ? val.toFixed(2) : "—"}</b><small>${imp != null ? `+${imp.toFixed(2)} до потолка` : ""}</small></div>
      <span class="tier ${val >= 7 ? "t1" : val >= 5 ? "t3" : val != null ? "t4" : "na"}">${val != null ? `${(val * 10).toFixed(0)}%` : "—"}</span>
    </div>`;
  }).join("");

  const v2BadgesHtml = useV2 ? `
    <div class="ov-badges">
      <span class="conf-pill${ovV2.isPreliminary ? " prelim" : ""}">${ovV2.isPreliminary ? `Уверенность: ${ovV2.confidencePct}% · Предварительная оценка` : `Уверенность: ${ovV2.confidencePct}% · Полный расчёт`}</span>
      ${ovV2.pslBand ? `<span class="psl-pill">${esc(ovV2.pslBand.label)} · ${esc(ovV2.pslBand.psl)} PSL · ${esc(ovV2.pslBand.rarity)}</span>` : ""}
    </div>
    ${ovV2.activeFailos.length
      ? `<div class="failo-box"><b>Ограничитель критических провалов (−${Math.round(ovV2.failoPenalty * 100)}% к итогу):</b> ${ovV2.activeFailos.map((r) => `${esc(r.ru)} (−${Math.round(r.penalty * 100)}%)`).join(" · ")}</div>`
      : `<div class="failo-box clean"><b>Ограничитель провалов: 0%</b> — критических стоп-факторов среди оценённых пунктов не отмечено.</div>`}
  ` : "";

  const formulaCompHtml = useV2 ? `<div class="formula-grid">
    <div class="fbox on">
      <div class="ftitle">Ayna v2 (Научная анти-оверрейт)</div>
      <div class="fval">${ovV2.total10.toFixed(2)} / 10</div>
      <div class="fsub">База ${ovV2.base10.toFixed(2)} · шкала тиров 96/82/68/50/28/8 · фиксированные бюджеты зон</div>
    </div>
    <div class="fbox">
      <div class="ftitle">Классика v1 (Сравнение)</div>
      <div class="fval">${ovV1.total10.toFixed(2)} / 10</div>
      <div class="fsub">${overallFormula === "power" ? "Power Mean (v1)" : `Базовое среднее ${ovRizza.weightedScore.toFixed(2)} · штраф −${ovRizza.imbalancePenalty.toFixed(2)}`}</div>
    </div>
  </div>` : `<div class="formula-grid">
    <div class="fbox${overallFormula === "rizza" ? " on" : ""}">
      <div class="ftitle">Классика v1 (штраф за разброс)</div>
      <div class="fval">${ovRizza.total10.toFixed(2)} / 10</div>
      <div class="fsub">Базовое среднее ${ovRizza.weightedScore.toFixed(2)} · отклонение ${ovRizza.weightedDeviation.toFixed(2)}${ovRizza.imbalancePenalty > 0 ? ` · штраф −${ovRizza.imbalancePenalty.toFixed(2)}` : " · без штрафа"}</div>
    </div>
    <div class="fbox${overallFormula === "power" ? " on" : ""}">
      <div class="ftitle">Power Mean (v1)</div>
      <div class="fval">${ovPower.total10.toFixed(2)} / 10</div>
      <div class="fsub">Сравнение с Ayna v2: <b>${ovV2.total10.toFixed(2)} / 10</b></div>
    </div>
  </div>`;

  const renderHighlightItems = (arr, emptyMsg) => arr.length
    ? arr.map((it) => {
      const canClick = !!overlays[it.ovKey];
      return `<div class="hl-item${canClick ? " clickable" : ""}"${canClick ? ` data-ov-key="${esc(it.ovKey)}"` : ""}>
        <div>
          <b>${esc(it.name)}</b>
          <div class="code">${esc(it.pillar)} · ${esc(it.detail)}</div>
        </div>
        <span class="tier ${tierBadgeClass(it.tier)}">${fmtTierLabel(it.tier)}/${it.maxTier}</span>
      </div>`;
    }).join("")
    : `<div class="meta">${esc(emptyMsg)}</div>`;

  const highlightsHtml = `<section class="card" id="sec-highlights">
    <div class="sec-head">
      <div><h2>Сильные стороны и зоны роста</h2><div class="meta">Нажми на любой пункт — слева откроются линии замера на фото</div></div>
    </div>
    <div class="hl-cols">
      <div class="hl-box"><h3>Главные плюсы (${topPositives.length})</h3>${renderHighlightItems(topPositives, "Пока нет выделенных сильных метрик.")}</div>
      <div class="hl-box"><h3>Что тянет оценку вниз (${topDrags.length})</h3>${renderHighlightItems(topDrags, "Явных провалов среди оценённых метрик не найдено.")}</div>
    </div>
  </section>`;

  const col = cv?.coloring;
  const con = cv?.contrast;
  const ax = arch.axes;
  const fmtCon = (v) => v != null ? `${v >= 0 ? "+" : ""}${Math.round(v)}%` : "—";
  const swatchesHtml = col?.swatches?.map((sw) =>
    `<div class="swatch"><i style="background:${esc(sw.hex)}"></i><span>${esc(sw.ru)}</span><small>ярк. ${sw.L.toFixed(0)}%</small></div>`
  ).join("") || "";
  const axisRow = (lbl, val) =>
    `<div class="axis-row"><div class="axis-top"><span>${lbl}</span><b>${val}%</b></div><div class="bar"><i style="width:${val}%"></i></div></div>`;

  const insightHtml = `<section class="card" id="sec-insight">
    <div class="sec-head">
      <div><h2>Колоринг, контраст и архетип</h2><div class="meta">Справочный профиль без штрафа к числовому баллу</div></div>
      ${col ? `<span class="pill-tag">${esc(col.phototypeRu)} · ${esc(col.contrastLevelRu)}</span>` : ""}
    </div>
    ${swatchesHtml ? `<div class="swatches">${swatchesHtml}</div>` : ""}
    <div class="in-cols">
      <div class="in-box">
        <h4>Контраст черт</h4>
        ${con ? `
          <div class="in-kv"><span>Волосы ↔ кожа</span><b>${fmtCon(con.globalHairSkin)}</b></div>
          <div class="in-kv"><span>Брови ↔ кожа</span><b>${fmtCon(con.localBrowSkin)}</b></div>
          <div class="in-kv"><span>Контур глаза ↔ белок</span><b>${fmtCon(con.orbitalLimbal)}</b></div>
          <div class="in-kv"><span>Оттенок губ к коже</span><b>${con.lipDeltaA != null ? `${con.lipDeltaA >= 0 ? "+" : ""}${Math.round(con.lipDeltaA)}` : "—"}</b></div>
          <div class="in-kv"><span>Баланс оттенков</span><b>${con.lawsOrderOk ? "Гармоничный" : "Смещён"}</b></div>
        ` : `<div class="meta">Фото анфас не загружено — замер палитры недоступен.</div>`}
      </div>
      <div class="in-box">
        <h4>Архетип лица (${norm === "asian" ? "Азия / ЦА" : "Европа"})</h4>
        <div class="arch-badge">${esc(arch.title)}</div>
        <p class="arch-desc">${esc(arch.desc)}</p>
        ${axisRow("Открытость взгляда", ax.trust)}
        ${axisRow("Диморфизм", ax.dimorphism)}
        ${axisRow("Выразительность черт", ax.visualWeight)}
        ${axisRow("Чёткость костей", ax.boneVsSoft)}
      </div>
    </div>
  </section>`;

  const dash = (326.7 * (1 - ov.total100 / 100)).toFixed(2);
  const tocLinks = [
    ["#sec-overall", "Итог"],
    ["#sec-highlights", "Плюсы и минусы"],
    ["#sec-insight", "Колоринг и архетип"],
    frontScores ? ["#sec-frontal", `Анфас (${frontScores.total.toFixed(1)})`] : null,
    profileScores ? ["#sec-profile", `Профиль (${profileScores.total.toFixed(1)})`] : null,
    ["#sec-misc", `${useV2 ? "Здоровье и обрамление" : "Misc"} (${miscScores.total.toFixed(1)})`],
    ["#sec-angularity", `${useV2 ? "Рельеф и сухость" : "Angularity"} (${angScores.total.toFixed(1)})`],
    ["#sec-dimorphism", `${useV2 ? "Диморфизм" : "Dimorphism"} (${dimoScores.total.toFixed(1)})`],
  ].filter(Boolean).map(([href, label]) => `<a href="${href}">${esc(label)}</a>`).join("");

  const gateWarns = [
    ...(cv?.gate?.warnings || []),
    dimoScores.ogreWarning ? "Высокий диморфизм (≥8.8/10): лучший баланс обычно даёт сочетание сильного каркаса с чистой кожей и ухоженными волосами." : "",
  ].filter(Boolean);

  const stageSidebarHtml = hasAnyPhoto ? `
    <aside class="sticky-stage">
      <div class="card stage-card">
        <div class="stage-ctl">
          <div class="toggle" id="st-photo-toggle"${fPhoto && pPhoto ? "" : " hidden"}>
            <button type="button" class="on" data-st-photo="frontal">Анфас</button>
            <button type="button" data-st-photo="profile">Профиль</button>
          </div>
          <div class="toggle" id="st-lines-toggle">
            <button type="button" class="on" data-st-lines="1">Линии</button>
            <button type="button" data-st-lines="0">Фото</button>
          </div>
        </div>
        <div class="stage-box-bg">
          <div class="stage-wrap" id="st-wrap">
            <img id="v-img" src="${initPhoto ? initPhoto.src : ""}" alt="Фото анализа">
            <svg id="v-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${initPhoto ? initPhoto.w : 700} ${initPhoto ? initPhoto.h : 900}" preserveAspectRatio="xMidYMid meet"></svg>
          </div>
        </div>
        <div class="mbar">
          <button type="button" class="mbar-btn" id="st-prev" aria-label="Предыдущая метрика">‹</button>
          <div class="mbar-txt"><b id="st-title">Выбери любую метрику</b><span id="st-sub">Нажми на строку справа или листай ‹ ›</span></div>
          <span class="tier na" id="st-tier">—</span>
          <button type="button" class="mbar-btn" id="st-next" aria-label="Следующая метрика">›</button>
        </div>
        <div class="legend" id="st-legend"></div>
      </div>
    </aside>` : "";

  const inlineScript = `
(() => {
  const photos = JSON.parse(document.getElementById("ayna-photos").textContent);
  const overlays = JSON.parse(document.getElementById("ayna-overlays").textContent);
  const keys = Object.keys(overlays);
  if (!keys.length) return;

  const img = document.getElementById("v-img");
  const svg = document.getElementById("v-svg");
  const titleEl = document.getElementById("st-title");
  const subEl = document.getElementById("st-sub");
  const tierEl = document.getElementById("st-tier");
  const legEl = document.getElementById("st-legend");
  const mobJump = document.getElementById("mob-jump");
  let activeKey = keys[0];
  let showLines = true;
  let currentPhoto = null;

  const escSvg = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\\"": "&quot;", "'": "&#39;" }[c]));

  function setPhotoTab(kind) {
    if (!photos[kind]) return;
    currentPhoto = kind;
    img.src = photos[kind].src;
    svg.setAttribute("viewBox", "0 0 " + photos[kind].w + " " + photos[kind].h);
    document.querySelectorAll("#st-photo-toggle button").forEach((b) => b.classList.toggle("on", b.dataset.stPhoto === kind));
  }

  function renderOverlay(key) {
    const ov = overlays[key];
    if (!ov) return;
    if (ov.photo !== currentPhoto && photos[ov.photo]) setPhotoTab(ov.photo);
    const ph = photos[currentPhoto];
    const W = ph ? ph.w : 700, H = ph ? ph.h : 900;
    const k = Math.max(0.85, W / 420);

    titleEl.textContent = ov.title;
    subEl.textContent = [ov.val, ov.ideal].filter(Boolean).join(" · ");
    tierEl.textContent = ov.tierText || "—";
    tierEl.className = "tier " + (ov.tierClass || "na");

    if (ov.legend && ov.legend.length) {
      legEl.hidden = false;
      legEl.innerHTML = ov.legend.map((l) =>
        '<div class="lg-row"><span class="sw" style="background:' + escSvg(l.c) + '"></span><b>' + escSvg(l.label) + '</b> ' + escSvg(l.ru) + '<span class="lg-v">' + escSvg(l.val || "") + '</span></div>'
      ).join("");
    } else {
      legEl.hidden = true;
      legEl.innerHTML = "";
    }

    document.querySelectorAll("[data-ov-key]").forEach((el) => el.classList.toggle("active", el.dataset.ovKey === key));

    if (!showLines) { svg.innerHTML = ""; return; }

    const out = [];
    out.push('<rect x="0" y="0" width="' + W + '" height="' + H + '" fill="rgba(10,10,14,.18)"/>');
    for (const l of (ov.lines || [])) {
      const dash = l.d ? ' stroke-dasharray="' + (4 * k).toFixed(1) + ' ' + (4 * k).toFixed(1) + '"' : "";
      out.push('<line x1="' + l.x1 + '" y1="' + l.y1 + '" x2="' + l.x2 + '" y2="' + l.y2 + '" stroke="' + escSvg(l.c) + '" stroke-width="' + (1.6 * k).toFixed(2) + '" stroke-linecap="round"' + dash + '/>');
    }
    for (const a of (ov.arcs || [])) {
      out.push('<path d="M ' + a.x1 + ' ' + a.y1 + ' A ' + a.r + ' ' + a.r + ' 0 0 1 ' + a.x2 + ' ' + a.y2 + '" fill="none" stroke="' + escSvg(a.c) + '" stroke-width="' + (1.4 * k).toFixed(2) + '"/>');
    }
    for (const c of (ov.circles || [])) {
      out.push('<circle cx="' + c.x + '" cy="' + c.y + '" r="' + c.r + '" fill="none" stroke="' + escSvg(c.c) + '" stroke-width="' + (1.4 * k).toFixed(2) + '"/>');
    }
    for (const d of (ov.dots || [])) {
      out.push('<circle cx="' + d.x + '" cy="' + d.y + '" r="' + (2.7 * k).toFixed(2) + '" fill="' + escSvg(d.c) + '" stroke="rgba(10,10,14,.85)" stroke-width="' + (1 * k).toFixed(2) + '"/>');
    }
    for (const p of (ov.pills || [])) {
      const fs = 11 * k;
      const pw = Math.max(18 * k, (p.t.length * 6.5 + 10) * k), phh = 16 * k;
      out.push('<rect x="' + (p.x - pw / 2).toFixed(1) + '" y="' + (p.y - phh / 2).toFixed(1) + '" width="' + pw.toFixed(1) + '" height="' + phh.toFixed(1) + '" rx="' + (8 * k).toFixed(1) + '" fill="rgba(17,17,21,.78)"/>');
      out.push('<text x="' + p.x + '" y="' + p.y + '" fill="' + escSvg(p.c) + '" font-size="' + fs.toFixed(1) + '" font-weight="600" font-family="-apple-system,Segoe UI,sans-serif" text-anchor="middle" dominant-baseline="central">' + escSvg(p.t) + '</text>');
    }
    svg.innerHTML = out.join("");
  }

  function selectKey(key, scrollRow) {
    if (!overlays[key]) return;
    activeKey = key;
    renderOverlay(key);
    if (scrollRow) {
      const row = document.querySelector('.row[data-ov-key="' + key + '"]');
      if (row) row.scrollIntoView({ behavior: "smooth", block: "center" });
    }
    if (mobJump && window.innerWidth <= 980) mobJump.hidden = false;
  }

  document.addEventListener("click", (e) => {
    const row = e.target.closest("[data-ov-key]");
    if (row) { selectKey(row.dataset.ovKey, false); return; }
    const pBtn = e.target.closest("[data-st-photo]");
    if (pBtn) {
      const kind = pBtn.dataset.stPhoto;
      const match = keys.find((k) => overlays[k].photo === kind);
      if (match) selectKey(match, false); else setPhotoTab(kind);
      return;
    }
    const lBtn = e.target.closest("[data-st-lines]");
    if (lBtn) {
      showLines = lBtn.dataset.stLines === "1";
      document.querySelectorAll("#st-lines-toggle button").forEach((b) => b.classList.toggle("on", (b.dataset.stLines === "1") === showLines));
      renderOverlay(activeKey);
    }
  });

  document.getElementById("st-prev").addEventListener("click", () => {
    const idx = keys.indexOf(activeKey);
    selectKey(keys[(idx - 1 + keys.length) % keys.length], true);
  });
  document.getElementById("st-next").addEventListener("click", () => {
    const idx = keys.indexOf(activeKey);
    selectKey(keys[(idx + 1) % keys.length], true);
  });
  document.addEventListener("keydown", (e) => {
    if (e.target.closest("input, textarea")) return;
    if (e.key === "ArrowLeft") { const idx = keys.indexOf(activeKey); selectKey(keys[(idx - 1 + keys.length) % keys.length], true); }
    if (e.key === "ArrowRight") { const idx = keys.indexOf(activeKey); selectKey(keys[(idx + 1) % keys.length], true); }
  });
  if (mobJump) mobJump.addEventListener("click", () => {
    document.querySelector(".sticky-stage")?.scrollIntoView({ behavior: "smooth", block: "start" });
  });

  setPhotoTab(photos.frontal ? "frontal" : "profile");
  selectKey(activeKey, false);
})();
`;

  return `<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Интерактивный отчёт анализа лица (${esc(dateStr)})</title>
  <style>
    :root{--ink:#18181b;--muted:#71717a;--soft:#a1a1aa;--line:#e4e4e7;--t1:#15803d;--t2:#4d7c0f;--t3:#a16207;--t4:#c2410c;--t5:#b91c1c}
    *{box-sizing:border-box} html{scroll-behavior:smooth}
    body{margin:0;padding:24px 16px 72px;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;color:var(--ink);background:#f6f8fc;line-height:1.45}
    .wrap{max-width:1280px;margin:0 auto;display:grid;gap:20px}
    .layout{display:grid;grid-template-columns:${hasAnyPhoto ? "minmax(300px,380px) 1fr" : "1fr"};gap:22px;align-items:start}
    .sticky-stage{position:sticky;top:16px;z-index:20}
    .main-col{display:grid;gap:20px;min-width:0}
    .card{background:#fff;border:1px solid var(--line);border-radius:20px;padding:22px;box-shadow:0 6px 24px -12px rgba(24,24,27,.10)}
    .stage-card{padding:14px;display:grid;gap:10px}
    .stage-ctl{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap}
    .toggle{display:inline-flex;background:#f4f4f5;border-radius:999px;padding:3px}
    .toggle button{border:0;background:transparent;padding:5px 11px;border-radius:999px;font-size:12.5px;color:var(--muted);cursor:pointer;font-family:inherit}
    .toggle button.on{background:#fff;color:var(--ink);box-shadow:0 1px 3px rgba(0,0,0,.08);font-weight:500}
    .stage-box-bg{background:#18181b;border-radius:14px;overflow:hidden;display:flex;justify-content:center}
    .stage-wrap{position:relative;display:inline-block;max-width:100%;line-height:0}
    .stage-wrap img{display:block;max-width:100%;max-height:56vh;width:auto;height:auto}
    .stage-wrap svg{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
    .mbar{display:grid;grid-template-columns:auto 1fr auto auto;align-items:center;gap:8px;padding:2px}
    .mbar-btn{width:32px;height:32px;border-radius:50%;border:1px solid var(--line);background:#fff;font-size:19px;line-height:1;color:var(--ink);cursor:pointer;display:grid;place-items:center;padding-bottom:2px}
    .mbar-btn:hover{background:#f4f4f5}
    .mbar-txt{min-width:0;display:grid;line-height:1.25}
    .mbar-txt b{font-size:13.5px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .mbar-txt span{font-size:12px;color:var(--muted)}
    .legend{display:grid;gap:5px;padding:11px 13px;border-radius:12px;background:#18181b;color:#e4e4e7;font-size:12.5px}
    .lg-row{display:flex;align-items:center;gap:7px}
    .lg-row b{color:#fff;min-width:16px}
    .lg-row .sw{width:12px;height:3px;border-radius:2px;flex:none}
    .lg-row .lg-v{margin-left:auto;color:#a1a1aa;font-variant-numeric:tabular-nums}
    .head{display:flex;justify-content:space-between;align-items:flex-end;gap:16px;flex-wrap:wrap}
    .head h1{margin:0;font-size:26px;font-weight:600;letter-spacing:-.02em}
    .meta{color:var(--muted);font-size:13px;margin-top:4px}
    .toc{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}
    .toc a{text-decoration:none;font-size:12.5px;padding:5px 12px;border-radius:999px;background:#f4f4f5;color:var(--ink);border:1px solid var(--line)}
    .toc a:hover{background:#18181b;color:#fff;border-color:#18181b}
    .score-box{display:grid;grid-template-columns:auto 1fr;gap:24px;align-items:center}
    .ring{position:relative;width:140px;height:140px}
    .ring svg{width:100%;height:100%;transform:rotate(-90deg)}
    .ring .v{position:absolute;inset:0;display:grid;place-items:center;text-align:center}
    .ring .num{font-size:36px;font-weight:700;line-height:1}
    .ring .of{font-size:11px;color:var(--soft)}
    .subs{display:grid;gap:10px}
    .sub-top{display:flex;justify-content:space-between;font-size:13px;margin-bottom:4px}
    .sub-top small{color:var(--soft)}
    .bar{height:6px;border-radius:99px;background:#f4f4f5;overflow:hidden}
    .bar i{display:block;height:100%;background:var(--ink);border-radius:99px}
    .formula-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:16px}
    .fbox{padding:12px 14px;border-radius:14px;background:#fafafa;border:1px solid var(--line)}
    .fbox.on{background:#f8fafc;border-color:#18181b}
    .ftitle{font-size:12px;color:var(--muted)}
    .fval{font-size:20px;font-weight:700;margin:2px 0}
    .fsub{font-size:12px;color:var(--muted)}
    .warns{display:grid;gap:6px;margin-top:14px}
    .w{font-size:13px;padding:9px 12px;border-radius:10px;background:#fff7ed;color:#9a3412}
    .w.ok{background:#f0fdf4;color:#166534}
    .sec-head{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;flex-wrap:wrap;padding-bottom:10px;border-bottom:1px solid var(--line)}
    .sec-head h2{margin:0;font-size:20px;font-weight:600}
    .sec-badge{text-align:right;white-space:nowrap}
    .sec-badge b{font-size:24px;font-weight:700}
    .sec-badge span{display:block;font-size:12px;color:var(--muted)}
    .ghead{padding:18px 0 8px;display:flex;justify-content:space-between;align-items:baseline;border-bottom:1px solid var(--line)}
    .ghead h3{margin:0;font-size:16px}
    .ghead span{font-size:12.5px;color:var(--soft)}
    .row{display:grid;grid-template-columns:minmax(190px,1.35fr) minmax(100px,1fr) auto auto;gap:14px;align-items:center;padding:11px 10px;margin:0 -10px;border-bottom:1px solid #f4f4f5;border-radius:12px;transition:background .12s}
    .row.na{grid-template-columns:1fr auto auto;opacity:.7}
    .clickable{cursor:pointer}
    .clickable:hover{background:#f8fafc}
    .clickable.active{background:#eff6ff;box-shadow:inset 3px 0 0 #18181b}
    .code,.parts{font-size:12px;color:var(--muted)}
    .parts{margin-top:2px;color:#52525b}
    .note-blue{font-size:12px;color:#0369a1;margin-top:2px}
    .rwrap{padding:4px 0}
    .rbar{position:relative;width:100%;height:7px;border-radius:999px;background:linear-gradient(90deg,rgba(217,139,139,.35) 0%,#d98b8b 8%,#d7a675 22%,#7fa88e 35%,#5f9a88 50%,#7fa88e 65%,#d7a675 78%,#d98b8b 92%,rgba(217,139,139,.35) 100%)}
    .rbar.onesided{background:linear-gradient(90deg,rgba(95,154,136,.5) 0%,#5f9a88 6%,#7fa88e 32%,#d7a675 64%,#d98b8b 92%,rgba(217,139,139,.35) 100%)}
    .rbar i{position:absolute;top:50%;transform:translate(-50%,-50%);width:14px;height:8px;border-radius:999px;background:#fff;border:1.5px solid #3f3f46}
    .val{text-align:right;font-variant-numeric:tabular-nums}
    .val small{display:block;font-size:12px;color:var(--muted)}
    .tier{min-width:72px;text-align:center;font-size:12px;font-weight:600;padding:4px 10px;border-radius:999px;color:#fff}
    .tier.t1{background:var(--t1)}.tier.t1_5{background:#1e824c}.tier.t2{background:var(--t2)}.tier.t3{background:var(--t3)}.tier.t4{background:var(--t4)}.tier.t5,.tier.t6,.tier.t7{background:var(--t5)}.tier.na{background:#f4f4f5;color:var(--muted);border:1px dashed #d4d4d8}
    .ov-badges{display:flex;gap:8px;flex-wrap:wrap;margin-top:14px}
    .conf-pill,.psl-pill{display:inline-flex;align-items:center;padding:5px 11px;border-radius:999px;font-size:12px;font-weight:600}
    .conf-pill{background:#f0fdf4;color:#166534;border:1px solid #bbf7d0}
    .conf-pill.prelim{background:#fff7ed;color:#9a3412;border:1px solid #fed7aa}
    .psl-pill{background:#f4f4f5;color:var(--ink);border:1px solid var(--line)}
    .failo-box{margin-top:10px;padding:11px 14px;border-radius:12px;background:#fef2f2;border:1px solid #fecaca;color:#991b1b;font-size:12.5px}
    .failo-box.clean{background:#f0fdf4;border-color:#bbf7d0;color:#166534}
    .zbudget{font-size:11px;font-weight:600;padding:2px 8px;border-radius:999px;background:#f4f4f5;color:#52525b;margin-left:6px}
    .hl-cols,.in-cols{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-top:14px}
    .hl-box,.in-box{padding:14px 16px;border-radius:14px;background:#fafafa;border:1px solid var(--line);display:grid;gap:6px;align-content:start}
    .hl-box h3,.in-box h4{margin:0 0 4px;font-size:14px}
    .hl-item{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:8px;margin:0 -8px;border-radius:10px;border-top:1px solid #ececef}
    .hl-item:first-of-type{border-top:0}
    .swatches{display:flex;gap:10px;flex-wrap:wrap;margin-top:14px}
    .swatch{display:flex;align-items:center;gap:8px;padding:6px 12px 6px 8px;border-radius:999px;background:#f8fafc;border:1px solid var(--line);font-size:12.5px}
    .swatch i{width:16px;height:16px;border-radius:50%;border:1px solid rgba(24,24,27,.15)}
    .swatch small{color:var(--muted)}
    .pill-tag{display:inline-flex;padding:5px 12px;border-radius:999px;background:#f4f4f5;border:1px solid var(--line);font-size:12.5px;font-weight:500}
    .in-kv{display:flex;justify-content:space-between;font-size:12.5px;color:var(--muted)}
    .in-kv b{color:var(--ink)}
    .arch-badge{display:inline-block;padding:5px 12px;border-radius:999px;background:var(--ink);color:#fff;font-size:12.5px;font-weight:600;width:fit-content}
    .arch-desc{margin:2px 0 6px;font-size:12.5px;color:var(--muted)}
    .axis-row{display:grid;gap:4px;font-size:12px}
    .axis-top{display:flex;justify-content:space-between;color:var(--muted)}
    .axis-top b{color:var(--ink)}
    .mob-jump{position:fixed;right:16px;bottom:16px;z-index:40;padding:10px 16px;border-radius:999px;border:0;background:#18181b;color:#fff;font-size:13px;font-weight:600;box-shadow:0 8px 24px rgba(0,0,0,.22);cursor:pointer;display:none}
    @media(max-width:980px){.layout{grid-template-columns:1fr}.sticky-stage{position:static}.mob-jump{display:inline-flex}}
    @media(max-width:680px){.score-box,.formula-grid,.hl-cols,.in-cols{grid-template-columns:1fr}.row{grid-template-columns:1fr auto auto}.rwrap{grid-column:1/-1;order:4}}
    @media print{body{background:#fff;padding:0}.layout{grid-template-columns:1fr}.sticky-stage{position:static}.card{box-shadow:none;break-inside:avoid-page}.toc,.stage-ctl,.mbar-btn,.mob-jump{display:none!important}}
  </style>
</head>
<body>
  <div class="wrap">
    <header class="card head">
      <div style="width:100%">
        <div style="display:flex;justify-content:space-between;align-items:flex-end;gap:16px;flex-wrap:wrap">
          <div>
            <h1>Интерактивный отчёт анализа лица · Ayna</h1>
            <div class="meta">${esc(stamp)} · Норма: ${norm === "asian" ? "Азия / ЦА (единые штрафы)" : "Европа"} · ${gender === "female" ? "жен." : "муж."} · Нажми на любую метрику, чтобы увидеть линии на фото</div>
          </div>
          <div class="meta">Все пиллары и каждая метрика</div>
        </div>
        <nav class="toc" aria-label="Оглавление">${tocLinks}</nav>
      </div>
    </header>

    <div class="layout">
      ${stageSidebarHtml}
      <div class="main-col">
        <section class="card" id="sec-overall">
          <div class="score-box">
            <div class="ring">
              <svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="52" stroke="#f4f4f5" stroke-width="8" fill="none"/><circle cx="60" cy="60" r="52" stroke="#18181b" stroke-width="8" fill="none" stroke-linecap="round" stroke-dasharray="326.7" stroke-dashoffset="${dash}"/></svg>
              <div class="v"><div><div class="num">${ov.total10.toFixed(2)}</div><div class="of">${useV2 ? "Ayna v2 · 10" : "из 10"}</div></div></div>
            </div>
            <div class="subs">${ovBarsHtml}</div>
          </div>
          ${v2BadgesHtml}
          ${formulaCompHtml}
          ${gateWarns.length ? `<div class="warns">${gateWarns.map((w) => `<div class="w">${esc(w)}</div>`).join("")}</div>` : `<div class="warns"><div class="w ok">Сводный отчёт сформирован с учётом всех размеченных точек и ручных оценок; неразмеченные ручные пункты честно исключены из знаменателя.</div></div>`}
          <div class="ghead" style="margin-top:16px"><h3>Разбивка по 4 пилларам</h3><span>${useV2 ? "Модель: Ayna v2 (единые штрафы)" : `Активная формула: ${overallFormula === "power" ? "Power Mean" : "Классика v1"}`}</span></div>
          ${ovRowsHtml}
        </section>

        ${highlightsHtml}
        ${insightHtml}
        ${frontalHtml}
        ${profileHtml}
        ${miscHtml}
        ${angHtml}
        ${dimoHtml}
      </div>
    </div>
  </div>
  ${hasAnyPhoto ? `<button type="button" class="mob-jump" id="mob-jump" hidden>↑ Показать линии</button>` : ""}
  <script type="application/json" id="ayna-photos">${safeJson(photosPayload)}</script>
  <script type="application/json" id="ayna-overlays">${safeJson(overlays)}</script>
  ${hasAnyPhoto ? `<script>${inlineScript}</script>` : ""}
</body>
</html>`;
}

export async function downloadFullReport(state) {
  const html = await buildFullReportHtml(state);
  const dateStr = new Date().toISOString().slice(0, 10);
  const norm = state?.norm || "asian";
  const filename = `ayna-full-report-${norm}-${dateStr}.html`;
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return { filename, size: html.length };
}
