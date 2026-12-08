// Ayna — measurement engine.
// MediaPipe Face Landmarker points (pixels) → editable BASE points (state.P) → level the face by
// the pupil line → DERIVED points (midpoints, lines, jaw apex) → the ratios from
// data/frontal_harmony_clean.json. Every metric declares labelled parts so the UI can show,
// and let the user drag, exactly the points that metric uses.
//
// Landmark indices strictly follow the anatomical MediaPipe 478 map from the project
// specification (09 Техническая спецификация CV и искажения камеры.md), without tuning
// indices to boost any reference face.

// ---------- MediaPipe indices (478-point model with iris) ----------
// "A" = image left (subject's right), "B" = image right.
const IDX = {
  pupilA: 468, pupilB: 473,
  outerA: 33, innerA: 133, topA: 159, botA: 145, mcaA: 173,
  outerB: 263, innerB: 362, topB: 386, botB: 374, mcaB: 398,
  browHeadA: 107, browPeakA: 105,
  browHeadB: 336, browPeakB: 334,
  glabella: 9, midBrow: 8, nasion: 168, noseTip: 1, subnasale: 2,
  // Outer nostril wing rims (alare).
  alarA: 64, alarB: 294,
  mouthA: 61, mouthB: 291, lipTop: 0, lipInUp: 13, lipInLo: 14, lipBot: 17,
  menton: 152,
  // Bizygomatic width (zygion) — lateralmost contour at cheekbone level.
  zygA: 234, zygB: 454,
  // Soft-tissue gonial angle (172/397) and chin corners for bigonial width & jaw frontal angle.
  gonA: 172, gonB: 397, chinCornerA: 149, chinCornerB: 378,
  // Bitemporal width at the lateral forehead hairline boundary.
  templeA: 54, templeB: 284,
};
const CHIN_PAIRS = [[149, 378], [176, 400]];

// Russian names for every editable point (hover label on the handle).
export const POINT_RU = {
  pupilA: "Зрачок", pupilB: "Зрачок",
  outerA: "Внешний уголок глаза", outerB: "Внешний уголок глаза",
  innerA: "Внутренний уголок глаза", innerB: "Внутренний уголок глаза",
  topA: "Верхнее веко", topB: "Верхнее веко", botA: "Нижнее веко", botB: "Нижнее веко",
  mcaA: "Верх слёзного мясца", mcaB: "Верх слёзного мясца",
  browHeadA: "Начало брови", browHeadB: "Начало брови", browPeakA: "Пик брови", browPeakB: "Пик брови",
  browMedA: "Нижний край начала брови", browMedB: "Нижний край начала брови",
  glabella: "Глабелла (межбровье)", midBrow: "Нижняя граница межбровья (FWHR)",
  nasion: "Переносица", subnasale: "Основание носа", noseTip: "Кончик носа",
  alarA: "Крыло носа", alarB: "Крыло носа",
  mouthA: "Уголок рта", mouthB: "Уголок рта",
  lipTop: "Верх верхней губы", lipInUp: "Низ верхней губы", lipInLo: "Верх нижней губы", lipBot: "Низ нижней губы", stomion: "Смыкание губ",
  menton: "Низ подбородка", chinA: "Край подбородка", chinB: "Край подбородка",
  gonA: "Угол челюсти (гонион)", gonB: "Угол челюсти (гонион)",
  chinCornerA: "Угол подбородка", chinCornerB: "Угол подбородка",
  neckA: "Край шеи", neckB: "Край шеи",
  zygA: "Скула", zygB: "Скула", templeA: "Висок", templeB: "Висок", trichion: "Линия волос",
};

// Derived points and the base points they come from (for "which handles to show").
export const DEPS = {
  pupilMid: ["pupilA", "pupilB"], zygLine: ["zygA", "zygB"], browMidLine: ["browMedA", "browMedB"],
  alarMid: ["alarA", "alarB"], stomion: ["lipInUp", "lipInLo"],
  jawApex: ["gonA", "chinCornerA", "gonB", "chinCornerB"],
};

const px = (l, W, H) => ({ x: l.x * W, y: l.y * H });
const avgPt = (pts) => ({ x: pts.reduce((s, p) => s + p.x, 0) / pts.length, y: pts.reduce((s, p) => s + p.y, 0) / pts.length });

export function extractPoints(landmarks, W, H, hairline) {
  const L = (i) => px(landmarks[i], W, H);
  const P = {};
  for (const [k, i] of Object.entries(IDX)) P[k] = L(i);
  // Closed mouth: the inner lip edges (13/14) are ~1px apart — one "lips meet" handle instead of two
  // handles stacked on each other. Open mouth: both edges stay separately editable.
  if (dist(L(13), L(14)) < 0.04 * dist(L(61), L(291))) {
    P.stomion = avgPt([L(13), L(14)]);
    delete P.lipInUp; delete P.lipInLo;
  }
  // Medial eyebrow lower border (for Brow Setness / EBS).
  P.browMedA = avgPt([L(55), L(65)]);
  P.browMedB = avgPt([L(285), L(295)]);
  const [c1, c2] = CHIN_PAIRS.map(([a, b]) => [L(a), L(b)]);
  P.chinA = avgPt([c1[0], c2[0]]);
  P.chinB = avgPt([c1[1], c2[1]]);
  // Neck points initialized only when enough neck below menton is visible in frame.
  const faceH = L(152).y - L(9).y;
  if (H - L(152).y >= 0.08 * faceH) {
    const neckY = Math.min(H - 6, L(152).y + 0.14 * faceH);
    const gonW = Math.abs(L(397).x - L(172).x);
    const cx = (L(172).x + L(397).x) / 2;
    P.neckA = { x: cx - 0.45 * gonW, y: neckY };
    P.neckB = { x: cx + 0.45 * gonW, y: neckY };
  }
  if (hairline) P.trichion = hairline;
  else {
    const g = L(9), f = L(10);
    P.trichion = { x: f.x + (f.x - g.x) * 0.6, y: f.y + (f.y - g.y) * 0.6 };
  }
  return P;
}

// ---------- geometry ----------
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const deg = (r) => (r * 180) / Math.PI;
function angleAt(v, a, b) {
  const v1 = { x: a.x - v.x, y: a.y - v.y }, v2 = { x: b.x - v.x, y: b.y - v.y };
  const c = (v1.x * v2.x + v1.y * v2.y) / (Math.hypot(v1.x, v1.y) * Math.hypot(v2.x, v2.y));
  return deg(Math.acos(Math.max(-1, Math.min(1, c))));
}
// Tilt of a line from an inner point to an outer point; positive = outer end higher.
const tilt = (inner, outer) => deg(Math.atan2(inner.y - outer.y, Math.abs(outer.x - inner.x)));
function intersect(p1, p2, p3, p4) {
  const d = (p1.x - p2.x) * (p3.y - p4.y) - (p1.y - p2.y) * (p3.x - p4.x);
  if (Math.abs(d) < 1e-9) return mid(p2, p4);
  const t = ((p1.x - p3.x) * (p3.y - p4.y) - (p1.y - p3.y) * (p3.x - p4.x)) / d;
  return { x: p1.x + t * (p2.x - p1.x), y: p1.y + t * (p2.y - p1.y) };
}

// Level the face: rotate all points so the pupil line is horizontal, then add derived points.
export function levelFrame(P) {
  const c = mid(P.pupilA, P.pupilB);
  const ang = Math.atan2(P.pupilB.y - P.pupilA.y, P.pupilB.x - P.pupilA.x);
  const mk = (a) => { const cos = Math.cos(a), sin = Math.sin(a); return (p) => ({ x: c.x + (p.x - c.x) * cos - (p.y - c.y) * sin, y: c.y + (p.x - c.x) * sin + (p.y - c.y) * cos }); };
  const rot = mk(-ang), unrot = mk(ang);
  const Q = {};
  for (const [k, p] of Object.entries(P)) Q[k] = rot(p);
  Q.pupilMid = mid(Q.pupilA, Q.pupilB);
  Q.zygLine = { x: c.x, y: (Q.zygA.y + Q.zygB.y) / 2 };
  Q.browMidLine = { x: c.x, y: (Q.browMedA.y + Q.browMedB.y) / 2 };
  Q.alarMid = mid(Q.alarA, Q.alarB);
  if (P.stomion) { Q.lipInUp = { ...Q.stomion }; Q.lipInLo = { ...Q.stomion }; }
  else Q.stomion = mid(Q.lipInUp, Q.lipInLo);
  Q.jawApex = intersect(Q.gonA, Q.chinCornerA, Q.gonB, Q.chinCornerB);
  return { Q, unrot, rot, rollRad: ang, rollDeg: deg(ang) };
}

// ---------- parts ----------
// seg: distance; W(seg): horizontal width only; vert: vertical distance; svert: signed top→bottom
// vertical distance (returns <= 0 if inverted); tiltP: slope in degrees; angP: angle at a vertex.
const seg = (label, ru, a, b) => ({ kind: "seg", label, ru, a, b });
const W = (p) => ({ ...p, horizontal: true });
const vert = (label, ru, a, b) => ({ kind: "v", label, ru, a, b });
const svert = (label, ru, topKey, botKey) => ({ kind: "v", signed: true, label, ru, a: topKey, b: botKey });
const tiltP = (label, ru, inner, outer) => ({ kind: "tilt", label, ru, a: inner, b: outer });
const angP = (label, ru, v, a, b) => ({ kind: "ang", label, ru, v, a, b });

export function partValue(part, Q) {
  switch (part.kind) {
    case "seg": return part.horizontal ? Math.abs(Q[part.b].x - Q[part.a].x) : dist(Q[part.a], Q[part.b]);
    case "v": return part.signed ? Q[part.b].y - Q[part.a].y : Math.abs(Q[part.b].y - Q[part.a].y);
    case "tilt": return tilt(Q[part.a], Q[part.b]);
    case "ang": return angleAt(Q[part.v], Q[part.a], Q[part.b]);
  }
  return NaN;
}
export const isAngular = (part) => part.kind === "tilt" || part.kind === "ang";

// Base point keys a metric depends on (derived points expanded). These get handles.
// With a closed mouth the inner lip edges are not base points; they follow the stomion handle.
export function editableKeys(m, P) {
  const keys = new Set();
  const add = (k) => {
    if (P && !(k in P) && (k === "lipInUp" || k === "lipInLo")) return keys.add("stomion");
    if (k === "stomion" && P && "stomion" in P) return keys.add(k);
    (DEPS[k] || [k]).forEach((x) => keys.add(x));
  };
  for (const p of m.parts || []) [p.a, p.b, p.v].filter(Boolean).forEach(add);
  return [...keys];
}

const avg = (a, b) => (a + b) / 2;
const ZYG = () => W(seg("C", "ширина скул", "zygA", "zygB"));

// ---------- metric definitions ----------
export const METRICS = [
  // ---- 10 most important ----
  { code: "ESR", ru: "Расстояние между глазами",
    parts: [seg("A", "между центрами зрачков", "pupilA", "pupilB"), W(seg("B", "ширина скул", "zygA", "zygB"))],
    formulaText: "A ÷ B × 100", formula: ([a, b]) => (a / b) * 100 },
  { code: "MFR", ru: "Пропорция средней зоны",
    parts: [seg("A", "между центрами зрачков", "pupilA", "pupilB"), vert("B", "от зрачков до верхней губы", "pupilMid", "lipTop")],
    formulaText: "A ÷ B", formula: ([a, b]) => a / b },
  { code: "FWHR", ru: "Ширина к высоте лица",
    parts: [W(seg("A", "ширина скул", "zygA", "zygB")), vert("B", "от середины бровей до верхней губы", "midBrow", "lipTop")],
    formulaText: "A ÷ B", formula: ([a, b]) => a / b },
  { code: "TFWHR", ru: "Полная высота к ширине",
    parts: [vert("A", "от линии волос до подбородка", "trichion", "menton"), W(seg("B", "ширина скул", "zygA", "zygB"))],
    formulaText: "A ÷ B", formula: ([a, b]) => a / b },
  { code: "BIGONIAL W", ru: "Ширина челюсти",
    parts: [W(seg("A", "между углами челюсти", "gonA", "gonB")), W(seg("B", "ширина скул", "zygA", "zygB"))],
    formulaText: "A ÷ B × 100", formula: ([a, b]) => (a / b) * 100 },
  { code: "UPPER THIRD", ru: "Верхняя треть",
    parts: [vert("A", "линия волос → глабелла", "trichion", "glabella"), vert("B", "вся высота лица", "trichion", "menton")],
    formulaText: "A ÷ B × 100", formula: ([a, b]) => (a / b) * 100 },
  { code: "MIDDLE THIRD", ru: "Средняя треть",
    parts: [vert("A", "глабелла → основание носа", "glabella", "subnasale"), vert("B", "вся высота лица", "trichion", "menton")],
    formulaText: "A ÷ B × 100", formula: ([a, b]) => (a / b) * 100 },
  { code: "LOWER THIRD", ru: "Нижняя треть",
    parts: [vert("A", "основание носа → подбородок", "subnasale", "menton"), vert("B", "вся высота лица", "trichion", "menton")],
    formulaText: "A ÷ B × 100", formula: ([a, b]) => (a / b) * 100 },
  { code: "CTPR", ru: "Подбородок к фильтруму",
    parts: [vert("A", "низ нижней губы → подбородок", "lipBot", "menton"), vert("B", "основание носа → верхняя губа", "subnasale", "lipTop")],
    formulaText: "A ÷ B", formula: ([a, b]) => a / b },
  { code: "JFA", ru: "Угол челюсти анфас",
    parts: [angP("∠", "между линиями нижнего края челюсти", "jawApex", "gonA", "gonB")],
    formulaText: "угол ∠", formula: ([a]) => a },

  // ---- 21 high importance ----
  { code: "CANTHAL TILT", ru: "Наклон глаз",
    parts: [tiltP("A", "наклон глаза слева", "innerA", "outerA"), tiltP("B", "наклон глаза справа", "innerB", "outerB")],
    formulaText: "среднее A и B", formula: ([a, b]) => avg(a, b) },
  { code: "BROW TILT", ru: "Наклон бровей",
    parts: [tiltP("A", "наклон брови слева", "browHeadA", "browPeakA"), tiltP("B", "наклон брови справа", "browHeadB", "browPeakB")],
    formulaText: "среднее A и B", formula: ([a, b]) => avg(a, b) },
  { code: "EYE FRAME", ru: "Рамка глаза",
    parts: [tiltP("A", "глаз слева", "innerA", "outerA"), tiltP("B", "глаз справа", "innerB", "outerB"),
      tiltP("C", "бровь слева", "browHeadA", "browPeakA"), tiltP("D", "бровь справа", "browHeadB", "browPeakB")],
    formulaText: "среднее ( |C − A|, |D − B| )", formula: ([a, b, c, d]) => avg(Math.abs(c - a), Math.abs(d - b)) },
  { code: "BROW SETNESS", ru: "Посадка бровей",
    parts: [
      svert("A", "линия зрачков → смыкание губ", "pupilMid", "stomion"),
      svert("B", "нижний край бровей → смыкание губ", "browMidLine", "stomion"),
    ],
    formulaText: "A ÷ B × 100", formula: ([a, b]) => (a > 0 && b > 0 ? (a / b) * 100 : NaN) },
  { code: "ZYGO SETNESS", ru: "Высота скул",
    parts: [svert("A", "верхняя губа → линия скул", "zygLine", "lipTop"), svert("B", "верхняя губа → линия зрачков", "pupilMid", "lipTop")],
    formulaText: "A ÷ B × 100", formula: ([a, b]) => (a > 0 && b > 0 ? (a / b) * 100 : NaN) },
  { code: "PFL : BIZYGO", ru: "Длина глаза к ширине лица",
    parts: [seg("A", "длина глаза слева", "innerA", "outerA"), seg("B", "длина глаза справа", "innerB", "outerB"), ZYG()],
    formulaText: "среднее A, B ÷ C × 100", formula: ([a, b, c]) => (avg(a, b) / c) * 100 },
  { code: "EAR", ru: "Форма глаза",
    parts: [seg("A", "длина глаза слева", "innerA", "outerA"), vert("B", "высота глаза слева", "topA", "botA"),
      seg("C", "длина глаза справа", "innerB", "outerB"), vert("D", "высота глаза справа", "topB", "botB")],
    formulaText: "среднее (A ÷ B, C ÷ D)", formula: ([a, b, c, d]) => avg(a / b, c / d) },
  { code: "ICD (CONJUNCTIVA)", ru: "Межглазье к глазу",
    parts: [seg("A", "между внутренними уголками", "innerA", "innerB"), seg("B", "длина глаза слева", "innerA", "outerA"), seg("C", "длина глаза справа", "innerB", "outerB")],
    formulaText: "A ÷ среднее B, C", formula: ([a, b, c]) => a / avg(b, c) },
  { code: "LTP", ru: "Губы в нижней трети",
    parts: [vert("A", "основание носа → смыкание губ", "subnasale", "stomion"), vert("B", "основание носа → подбородок", "subnasale", "menton")],
    formulaText: "A ÷ B × 100", formula: ([a, b]) => (a / b) * 100 },
  { code: "BIALAR : BIZYGO", ru: "Ширина носа к лицу",
    parts: [W(seg("A", "ширина крыльев носа", "alarA", "alarB")), W(seg("B", "ширина скул", "zygA", "zygB"))],
    formulaText: "A ÷ B × 100", formula: ([a, b]) => (a / b) * 100 },
  { code: "MTNR", ru: "Рот к носу",
    parts: [seg("A", "ширина рта", "mouthA", "mouthB"), W(seg("B", "ширина носа", "alarA", "alarB"))],
    formulaText: "A ÷ B", formula: ([a, b]) => a / b },
  { code: "NHWR", ru: "Высота носа к ширине",
    parts: [vert("A", "переносица → основание носа", "nasion", "subnasale"), W(seg("B", "ширина носа", "alarA", "alarB"))],
    formulaText: "A ÷ B", formula: ([a, b]) => a / b },
  { code: "OCD", ru: "Внешние уголки к лицу",
    parts: [seg("A", "между внешними уголками глаз", "outerA", "outerB"), W(seg("B", "ширина скул", "zygA", "zygB"))],
    formulaText: "A ÷ B × 100", formula: ([a, b]) => (a / b) * 100 },
  { code: "JWHR", ru: "Челюсть к нижней трети",
    parts: [W(seg("A", "между углами челюсти", "gonA", "gonB")), vert("B", "основание носа → подбородок", "subnasale", "menton")],
    formulaText: "A ÷ B", formula: ([a, b]) => a / b },
  { code: "NECK WIDTH", ru: "Ширина шеи", naMsg: "Шея не в кадре",
    parts: [W(seg("A", "ширина шеи", "neckA", "neckB")), W(seg("B", "между углами челюсти", "gonA", "gonB"))],
    formulaText: "A ÷ B × 100", formula: ([a, b]) => (b > 0 ? (a / b) * 100 : NaN) },
  { code: "FFR", ru: "Нижняя часть лица",
    parts: [vert("A", "переносица → подбородок", "nasion", "menton"), vert("B", "линия волос → подбородок", "trichion", "menton")],
    formulaText: "A ÷ B × 100", formula: ([a, b]) => (a / b) * 100 },
  { code: "IAA", ru: "Угол средней зоны",
    parts: [angP("∠", "у крыльев носа к внешним уголкам глаз", "alarMid", "outerA", "outerB")],
    formulaText: "угол ∠", formula: ([a]) => a },
  { code: "IAA : JFA", ru: "Совпадение IAA и JFA",
    parts: [angP("∠1", "угол средней зоны (IAA)", "alarMid", "outerA", "outerB"), angP("∠2", "угол челюсти (JFA)", "jawApex", "gonA", "gonB")],
    formulaText: "| ∠1 − ∠2 |", formula: ([a, b]) => Math.abs(a - b) },
  { code: "EME ANGLE", ru: "Угол глаз — рот — глаз",
    parts: [angP("∠", "от центра рта к зрачкам", "stomion", "pupilA", "pupilB")],
    formulaText: "угол ∠", formula: ([a]) => a },
  { code: "LL : UL", ru: "Нижняя губа к верхней",
    parts: [vert("A", "высота нижней губы", "lipInLo", "lipBot"), vert("B", "высота верхней губы", "lipTop", "lipInUp")],
    formulaText: "A ÷ B", formula: ([a, b]) => a / b },
  { code: "BITEMPORAL W", ru: "Ширина висков",
    parts: [W(seg("A", "между висками", "templeA", "templeB")), W(seg("B", "ширина скул", "zygA", "zygB"))],
    formulaText: "A ÷ B × 100", formula: ([a, b]) => (a / b) * 100 },

  // ---- 10 less important ----
  { code: "NTA", ru: "Угол кончика носа",
    parts: [
      angP("∠1", "угол носа слева (крыло → начало брови и внешний уголок)", "alarA", "browHeadA", "outerA"),
      angP("∠2", "угол носа справа (крыло → начало брови и внешний уголок)", "alarB", "browHeadB", "outerB"),
    ],
    formulaText: "среднее ∠1 и ∠2", formula: ([a, b]) => avg(a, b) },
  { code: "ICD : BIZYGO", ru: "Межглазье к лицу",
    parts: [seg("A", "между внутренними уголками", "innerA", "innerB"), W(seg("B", "ширина скул", "zygA", "zygB"))],
    formulaText: "A ÷ B × 100", formula: ([a, b]) => (a / b) * 100 },
  { code: "MW : CW", ru: "Рот к подбородку",
    parts: [seg("A", "ширина рта", "mouthA", "mouthB"), W(seg("B", "ширина подбородка", "chinA", "chinB"))],
    formulaText: "A ÷ B", formula: ([a, b]) => a / b },
  { code: "MW : BIGONIAL W", ru: "Рот к челюсти",
    parts: [seg("A", "ширина рта", "mouthA", "mouthB"), W(seg("B", "между углами челюсти", "gonA", "gonB"))],
    formulaText: "A ÷ B × 100", formula: ([a, b]) => (a / b) * 100 },
  { code: "MW : IPD", ru: "Рот к межзрачковому",
    parts: [seg("A", "ширина рта", "mouthA", "mouthB"), seg("B", "между центрами зрачков", "pupilA", "pupilB")],
    formulaText: "A ÷ B", formula: ([a, b]) => a / b },
  { code: "MAR", ru: "Форма рта",
    parts: [seg("A", "ширина рта", "mouthA", "mouthB"), vert("B", "высота обеих губ", "lipTop", "lipBot")],
    formulaText: "A ÷ B", formula: ([a, b]) => a / b },
  { code: "BITW : BIGW", ru: "Виски против челюсти",
    parts: [W(seg("A", "между висками", "templeA", "templeB")), W(seg("B", "между углами челюсти", "gonA", "gonB")), ZYG()],
    formulaText: "| A − B | ÷ C × 100", formula: ([a, b, c]) => (Math.abs(a - b) / c) * 100 },
  { code: "MCA", ru: "Внутренний уголок глаза",
    parts: [tiltP("A", "внутренний уголок слева", "innerA", "mcaA"), tiltP("B", "внутренний уголок справа", "innerB", "mcaB")],
    formulaText: "среднее A и B", formula: ([a, b]) => avg(a, b) },
  { code: "BROW SPACING", ru: "Расстояние между бровями",
    parts: [seg("A", "между центрами зрачков", "pupilA", "pupilB"), W(seg("B", "между началами бровей", "browHeadA", "browHeadB"))],
    formulaText: "A ÷ B", formula: ([a, b]) => (b > 0 ? a / b : NaN) },
  { code: "FHWHR", ru: "Пропорция лба",
    parts: [W(seg("A", "между висками", "templeA", "templeB")), vert("B", "линия волос → глабелла", "trichion", "glabella")],
    formulaText: "A ÷ B", formula: ([a, b]) => a / b },
];
for (const m of METRICS) m.editable = m.na ? [] : editableKeys(m);

export const SELFIE_SENSITIVE = new Set(["BIALAR : BIZYGO", "MTNR", "NHWR", "NTA"]);
export const UNRELIABLE_KEYS = new Set(["trichion", "gonA", "gonB", "templeA", "templeB", "chinA", "chinB", "chinCornerA", "chinCornerB", "neckA", "neckB", "mcaA", "mcaB"]);

export function computeAll(P) {
  const { Q, unrot, rollDeg } = levelFrame(P);
  const values = {}, partVals = {};
  const jawDiverges = Q.jawApex.y <= Math.max(Q.gonA.y, Q.gonB.y);
  for (const m of METRICS) {
    if (m.na) { values[m.code] = null; continue; }
    if (m.parts.some((p) => [p.a, p.b, p.v].filter(Boolean).some((k) => !(k in Q)))) {
      values[m.code] = null; continue;
    }
    if (jawDiverges && m.parts.some((p) => p.v === "jawApex" || p.a === "jawApex" || p.b === "jawApex")) {
      values[m.code] = null; continue;
    }
    const vals = m.parts.map((p) => partValue(p, Q));
    partVals[m.code] = vals;
    const v = m.formula(vals);
    values[m.code] = Number.isFinite(v) ? v : null;
  }
  const dA = Math.abs(Q.noseTip.x - Q.zygA.x), dB = Math.abs(Q.noseTip.x - Q.zygB.x);
  const yaw = (dA - dB) / (dA + dB);
  const mouthOpen = Math.abs(Q.lipInLo.y - Q.lipInUp.y) / dist(Q.mouthA, Q.mouthB);
  return { values, partVals, Q, unrot, rollDeg, yaw, mouthOpen };
}

// Image-space geometry of a part, for drawing. Side-specific vertical parts (keys ending in A/B)
// sit at their own point; shared ones at the face midline plus an offset so they don't overlap.
const sideKey = (k) => /[AB]$/.test(k) && k in POINT_RU;
export function partGeometry(part, Q, unrot, offset = 0) {
  if (part.kind === "seg" || part.kind === "tilt") {
    if (part.horizontal) {
      const y = (Q[part.a].y + Q[part.b].y) / 2;
      return { type: "line", p: unrot({ x: Q[part.a].x, y }), q: unrot({ x: Q[part.b].x, y }) };
    }
    return { type: "line", p: unrot(Q[part.a]), q: unrot(Q[part.b]) };
  }
  if (part.kind === "v") {
    const sk = sideKey(part.a) ? part.a : sideKey(part.b) ? part.b : null;
    const x = (sk ? Q[sk].x : Q.pupilMid.x) + offset;
    return { type: "vline", p: unrot({ x, y: Q[part.a].y }), q: unrot({ x, y: Q[part.b].y }), side: !!sk };
  }
  if (part.kind === "ang") return { type: "angle", v: unrot(Q[part.v]), a: unrot(Q[part.a]), b: unrot(Q[part.b]) };
  return null;
}
