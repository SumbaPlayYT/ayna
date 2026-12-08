// Ayna — side profile measurement engine (20 anatomical landmarks, Frankfort-aligned).
// Computes 26 2D-measurable profile metrics (from Rizza's 27-metric side profile model;
// #24 NBSA - SNA requires a lateral cephalometric X-ray and stays explicitly N/A).

export const PROFILE_POINTS = [
  { key: "porion",     ru: "Порион (козелок)",         hint: "Верхний край козелка / слухового прохода — база горизонтали Франкфурта", rx: 0.360, ry: 0.495 },
  { key: "orbitale",   ru: "Орбитале (нижний край)",   hint: "Самая нижняя точка подглазничного края прямо под зрачком",             rx: 0.648, ry: 0.495 },
  { key: "cornea",     ru: "Роговица глаза",           hint: "Самая выступающая передняя точка поверхности глаза",                    rx: 0.640, ry: 0.455 },
  { key: "latCanthus", ru: "Внешний уголок глаза",     hint: "Наружный угол глазной щели",                                            rx: 0.605, ry: 0.458 },
  { key: "trichion",   ru: "Линия роста волос",        hint: "Верхняя граница лба в профиль",                                         rx: 0.638, ry: 0.215 },
  { key: "glabella",   ru: "Глабелла (надбровье)",     hint: "Наиболее выступающая точка между бровями",                              rx: 0.692, ry: 0.375 },
  { key: "nasion",     ru: "Назион (переносица)",      hint: "Самая глубокая вогнутая точка переносицы",                              rx: 0.680, ry: 0.435 },
  { key: "pronasale",  ru: "Кончик носа",              hint: "Самая выступающая передняя точка кончика носа",                         rx: 0.788, ry: 0.568 },
  { key: "columella",  ru: "Колумелла (перелом)",      hint: "Точка изгиба перегородки носа сразу под кончиком",                      rx: 0.770, ry: 0.588 },
  { key: "subnasale",  ru: "Субназале (основание)",    hint: "Угол перехода основания носа в верхнюю губу",                           rx: 0.715, ry: 0.602 },
  { key: "alarCrease", ru: "Основание крыла носа",     hint: "Задняя складка крыла носа (subalare) на щеке",                          rx: 0.692, ry: 0.586 },
  { key: "upperLip",   ru: "Верхняя губа",             hint: "Самая передняя точка красной каймы верхней губы",                       rx: 0.728, ry: 0.648 },
  { key: "stomion",    ru: "Смыкание губ",             hint: "Точка смыкания верхней и нижней губы в профиль",                        rx: 0.710, ry: 0.668 },
  { key: "lowerLip",   ru: "Нижняя губа",              hint: "Самая передняя точка красной каймы нижней губы",                        rx: 0.722, ry: 0.688 },
  { key: "sublabiale", ru: "Подгубная впадина",        hint: "Самая глубокая вогнутая точка над подбородком",                         rx: 0.692, ry: 0.728 },
  { key: "pogonion",   ru: "Погонион (перед подб.)",   hint: "Самая передняя выступающая точка подбородка",                           rx: 0.714, ry: 0.768 },
  { key: "menton",     ru: "Ментон (низ подбородка)",  hint: "Самая нижняя точка контура подбородка",                                 rx: 0.678, ry: 0.808 },
  { key: "gonion",     ru: "Гонион (угол челюсти)",    hint: "Костный угол нижней челюсти под ухом",                                  rx: 0.402, ry: 0.702 },
  { key: "cervical",   ru: "Шейно-подбородочный угол", hint: "Точка перехода нижней поверхности подбородка в шею",                    rx: 0.525, ry: 0.798 },
  { key: "neckFront",  ru: "Передняя линия шеи",       hint: "Точка ниже по переднему контуру шеи",                                   rx: 0.510, ry: 0.905 },
];

export const PROFILE_POINT_RU = Object.fromEntries(PROFILE_POINTS.map((p) => [p.key, p.ru]));

export const PROFILE_CONTOUR = [
  "trichion", "glabella", "nasion", "pronasale", "columella", "subnasale",
  "upperLip", "stomion", "lowerLip", "sublabiale", "pogonion", "menton",
  "cervical", "neckFront",
];

/**
 * Generates clean initial landmark coordinates scaled to fit an arbitrary canvas size.
 * @param {number} W
 * @param {number} H
 * @param {"right"|"left"} facing
 */
export function defaultProfilePoints(W, H, facing = "right") {
  const s = Math.min(W, H);
  const ox = (W - s) / 2;
  const oy = (H - s) / 2;
  const out = {};
  for (const pt of PROFILE_POINTS) {
    const rx = facing === "left" ? 1 - pt.rx : pt.rx;
    out[pt.key] = { x: ox + rx * s, y: oy + pt.ry * s };
  }
  return out;
}

/**
 * Mirrors all landmarks horizontally across the image center when switching profile facing.
 */
export function flipProfilePoints(P, W) {
  return Object.fromEntries(
    Object.entries(P).map(([k, p]) => [k, { x: W - p.x, y: p.y }]),
  );
}

const dist = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/** Unoriented interior angle (0..180 deg) at vertex v formed by arms v->a and v->b. */
function angleAt(a, v, b) {
  const ux = a.x - v.x, uy = a.y - v.y;
  const vx = b.x - v.x, vy = b.y - v.y;
  const lu = Math.hypot(ux, uy), lv = Math.hypot(vx, vy);
  if (lu < 1e-6 || lv < 1e-6) return 0;
  const c = Math.max(-1, Math.min(1, (ux * vx + uy * vy) / (lu * lv)));
  return (Math.acos(c) * 180) / Math.PI;
}

/**
 * Oriented facial convexity angle facing dir (+1 right, -1 left):
 * < 180° when the vertex v protrudes forward relative to a--b (typical),
 * > 180° when v sits behind the a--b chord (concave profile).
 */
function orientedAngle(a, v, b, dir) {
  const ux = v.x - a.x, uy = v.y - a.y;
  const vx = b.x - v.x, vy = b.y - v.y;
  const cross = (ux * vy - uy * vx) * dir;
  const interior = angleAt(a, v, b);
  return cross >= 0 ? interior : 360 - interior;
}

/**
 * Intersection of two infinite lines (p1-p2) and (p3-p4). Falls back to p2 if near-parallel.
 */
function lineIntersection(p1, p2, p3, p4) {
  const a1 = p2.y - p1.y, b1 = p1.x - p2.x, c1 = a1 * p1.x + b1 * p1.y;
  const a2 = p4.y - p3.y, b2 = p3.x - p4.x, c2 = a2 * p3.x + b2 * p3.y;
  const det = a1 * b2 - a2 * b1;
  if (Math.abs(det) < 1e-6) return { x: p2.x, y: p2.y };
  return { x: (b2 * c1 - b1 * c2) / det, y: (a1 * c2 - a2 * c1) / det };
}

/**
 * Signed perpendicular distance from pt to directed top-to-bottom line (a -> b).
 * Positive when pt lies anterior (forward, in `dir`) of the line; negative when posterior (behind).
 */
function signedDistAnterior(pt, a, b, dir) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const L = Math.hypot(dx, dy);
  if (L < 1e-6) return 0;
  // Let's guarantee orientation regardless of whether a or b is higher:
  // Top-to-bottom vector (top -> bot) has top_to_bot.y >= 0.
  const top = a.y <= b.y ? a : b;
  const bot = a.y <= b.y ? b : a;
  const vx = bot.x - top.x, vy = bot.y - top.y;
  // Normal pointing in +dir horizontally has nx = dir * vy / L, ny = -dir * vx / L.
  return ((pt.x - top.x) * (dir * vy) + (pt.y - top.y) * (-dir * vx)) / L;
}

/** Closest point on line a--b to pt (for drawing perpendicular lip drops). */
export function footOnLine(pt, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const L2 = dx * dx + dy * dy;
  if (L2 < 1e-6) return { x: a.x, y: a.y };
  const t = ((pt.x - a.x) * dx + (pt.y - a.y) * dy) / L2;
  return { x: a.x + t * dx, y: a.y + t * dy };
}

/**
 * Levels all points around `porion` so Frankfort Horizontal (`porion -> orbitale`) is horizontal.
 */
export function levelProfileFrame(P) {
  const dir = P.pronasale.x >= P.porion.x ? 1 : -1;
  const dx = P.orbitale.x - P.porion.x;
  const dy = P.orbitale.y - P.porion.y;
  const frankfortAngle = dir === 1 ? Math.atan2(dy, dx) : Math.atan2(-dy, -dx);
  const c = Math.cos(-frankfortAngle), s = Math.sin(-frankfortAngle);
  const O = P.porion;
  const Q = {};
  for (const [k, p] of Object.entries(P)) {
    const px = p.x - O.x, py = p.y - O.y;
    Q[k] = { x: O.x + px * c - py * s, y: O.y + px * s + py * c };
  }
  Q.sMid = mid(Q.columella, Q.subnasale);
  const unrot = (q) => {
    const px = q.x - O.x, py = q.y - O.y;
    return { x: O.x + px * c + py * s, y: O.y - px * s + py * c };
  };
  const faceH = Math.max(1e-6, dist(Q.nasion, Q.menton));
  return { Q, unrot, dir, rollDeg: (frankfortAngle * 180) / Math.PI, faceH };
}

export const PROFILE_METRICS = [
  {
    code: "GONIAL", id: 1, ru: "Гониальный угол",
    formulaText: "Угол порион → гонион → ментон",
    parts: [{ kind: "angle", a: "porion", v: "gonion", b: "menton", label: "∠", ru: "Гониальный угол" }],
  },
  {
    code: "NASOFRONTAL", id: 2, ru: "Носолобный угол",
    formulaText: "Угол глабелла → назион → кончик носа",
    parts: [{ kind: "angle", a: "glabella", v: "nasion", b: "pronasale", label: "∠", ru: "Носолобный угол" }],
  },
  {
    code: "MPA", id: 3, ru: "Наклон нижней челюсти",
    formulaText: "Угол линии гонион–ментон к горизонтали Франкфурта",
    frankfortRef: true,
    parts: [{ kind: "fh_angle", a: "gonion", b: "menton", label: "∠", ru: "К горизонтали Франкфурта" }],
  },
  {
    code: "SUBMENTAL", id: 4, ru: "Шейно-подбородочный угол",
    formulaText: "Угол ментон → шейная точка → перед шеи",
    parts: [{ kind: "angle", a: "menton", v: "cervical", b: "neckFront", label: "∠", ru: "Шейно-подбородочный угол" }],
  },
  {
    code: "CONVEXITY_G", id: 5, ru: "Выпуклость лица (глабелла)",
    formulaText: "Угол глабелла → субназале → погонион",
    parts: [{ kind: "oriented_angle", a: "glabella", v: "subnasale", b: "pogonion", label: "∠", ru: "Выпуклость (G-Sn-Pg)" }],
  },
  {
    code: "RAMUS_MAND", id: 6, ru: "Отношение ветви к телу челюсти",
    formulaText: "Порион–гонион / гонион–ментон",
    parts: [
      { kind: "seg", a: "porion", b: "gonion", label: "A", ru: "Высота ветви (Ar–Go)" },
      { kind: "seg", a: "gonion", b: "menton", label: "B", ru: "Длина тела челюсти (Go–Me)" },
    ],
  },
  {
    code: "NASOFACIAL", id: 7, ru: "Носолицевой угол",
    formulaText: "Угол кончик носа → назион → погонион",
    parts: [{ kind: "angle", a: "pronasale", v: "nasion", b: "pogonion", label: "∠", ru: "Носолицевой угол" }],
  },
  {
    code: "NASOLABIAL", id: 8, ru: "Носогубный угол",
    formulaText: "Угол колумелла → субназале → верхняя губа",
    parts: [{ kind: "angle", a: "columella", v: "subnasale", b: "upperLip", label: "∠", ru: "Носогубный угол" }],
  },
  {
    code: "MENTOLABIAL", id: 9, ru: "Подбородочно-губной угол",
    formulaText: "Угол нижняя губа → подгубная впадина → погонион",
    parts: [{ kind: "angle", a: "lowerLip", v: "sublabiale", b: "pogonion", label: "∠", ru: "Подбородочно-губной угол" }],
  },
  {
    code: "TOTAL_CONVEXITY", id: 10, ru: "Полная выпуклость профиля",
    formulaText: "Угол глабелла → кончик носа → погонион",
    parts: [{ kind: "oriented_angle", a: "glabella", v: "pronasale", b: "pogonion", label: "∠", ru: "Полная выпуклость" }],
  },
  {
    code: "ORBITAL_VECTOR", id: 11, ru: "Орбитальный вектор",
    formulaText: "(Орбитале x − роговица x) / высота лица",
    frankfortRef: true,
    parts: [
      { kind: "vert_ref", pt: "cornea", span: "orbitale", label: "A", ru: "Вертикаль роговицы" },
      { kind: "h_proj", a: "cornea", b: "orbitale", label: "B", ru: "Сдвиг орбитале" },
    ],
  },
  {
    code: "CONVEXITY_N", id: 12, ru: "Выпуклость лица (назион)",
    formulaText: "Угол назион → субназале → погонион",
    parts: [{ kind: "oriented_angle", a: "nasion", v: "subnasale", b: "pogonion", label: "∠", ru: "Выпуклость (N-Sn-Pg)" }],
  },
  {
    code: "NASAL_PROJ", id: 13, ru: "Проекция носа (Goode)",
    formulaText: "Гориз. крыло носа→кончик / длина назион→кончик",
    frankfortRef: true,
    parts: [
      { kind: "h_proj", a: "alarCrease", b: "pronasale", label: "A", ru: "Гориз. проекция" },
      { kind: "seg", a: "nasion", b: "pronasale", label: "B", ru: "Длина спинки носа" },
    ],
  },
  {
    code: "NASAL_WH", id: 14, ru: "Проекция к высоте носа",
    formulaText: "|Кончик x − крыло носа x| / |роговица y − кончик y|",
    frankfortRef: true,
    parts: [
      { kind: "h_proj", a: "alarCrease", b: "pronasale", label: "A", ru: "Проекция кончика" },
      { kind: "v_proj", a: "cornea", b: "pronasale", label: "B", ru: "Высота до роговицы" },
    ],
  },
  {
    code: "E_LINE", id: 15, ru: "Линия Риккеттса (E-line)",
    formulaText: "Отступ губ от линии кончик носа → погонион",
    parts: [{ kind: "lip_line", a: "pronasale", b: "pogonion", lips: ["upperLip", "lowerLip"], label: "A", ru: "E-line (Pn–Pg)" }],
  },
  {
    code: "H_LINE", id: 16, ru: "Линия Холдуэя (H-line)",
    formulaText: "Положение нижней губы к линии верхняя губа → погонион",
    parts: [{ kind: "lip_line", a: "upperLip", b: "pogonion", lips: ["lowerLip"], label: "A", ru: "H-line (UL–Pg)" }],
  },
  {
    code: "S_LINE", id: 17, ru: "Линия Штайнера (S-line)",
    formulaText: "Отступ губ от середины колумелла–субназале → погонион",
    parts: [{ kind: "lip_line", a: "sMid", b: "pogonion", lips: ["upperLip", "lowerLip"], keys: ["columella", "subnasale"], label: "A", ru: "S-line (S–Pg)" }],
  },
  {
    code: "BURSTONE", id: 18, ru: "Линия Берстоуна (B-line)",
    formulaText: "Отступ губ от линии субназале → погонион",
    parts: [{ kind: "lip_line", a: "subnasale", b: "pogonion", lips: ["upperLip", "lowerLip"], label: "A", ru: "Burstone (Sn–Pg)" }],
  },
  {
    code: "RECESSION_FH", id: 19, ru: "Выступ подбородка к Франкфурту",
    formulaText: "(Погонион x − назион x) / высота лица",
    frankfortRef: true,
    parts: [
      { kind: "vert_ref", pt: "nasion", span: "pogonion", label: "A", ru: "Вертикаль от назиона" },
      { kind: "h_proj", a: "nasion", b: "pogonion", label: "B", ru: "Сдвиг подбородка" },
    ],
  },
  {
    code: "GONION_MOUTH", id: 20, ru: "Гонион к смыканию губ",
    formulaText: "(Гонион y − смыкание губ y) / высота лица",
    frankfortRef: true,
    parts: [
      { kind: "horiz_ref", pt: "stomion", span: "gonion", label: "A", ru: "Уровень смыкания губ" },
      { kind: "v_proj", a: "gonion", b: "stomion", label: "B", ru: "Разница по вертикали" },
    ],
  },
  {
    code: "NASOMENTAL", id: 21, ru: "Носоподбородочный угол",
    formulaText: "Угол назион → кончик носа → погонион",
    parts: [{ kind: "angle", a: "nasion", v: "pronasale", b: "pogonion", label: "∠", ru: "Носоподбородочный угол" }],
  },
  {
    code: "BROWRIDGE", id: 22, ru: "Наклон надбровья",
    formulaText: "Угол линия волос–глабелла к вертикали",
    frankfortRef: true,
    parts: [{ kind: "vert_angle", top: "trichion", bot: "glabella", label: "∠", ru: "Отклонение от вертикали" }],
  },
  {
    code: "NASAL_TIP", id: 23, ru: "Угол кончика носа",
    formulaText: "Угол назион → кончик носа → колумелла",
    parts: [{ kind: "angle", a: "nasion", v: "pronasale", b: "columella", label: "∠", ru: "Угол кончика носа" }],
  },
  {
    code: "NBSA_SNA", id: 24, ru: "Разница углов NBSA − SNA",
    formulaText: "Цефалометрические углы основания черепа и максиллы",
    na: "Требует рентген (ТРГ)",
    parts: [],
  },
  {
    code: "LOWER_THIRD_PROP", id: 25, ru: "Пропорция нижней трети",
    formulaText: "Высота субназале–ментон / глубина челюсти до линии подбородка",
    frankfortRef: true,
    parts: [
      { kind: "seg", a: "subnasale", b: "menton", label: "A", ru: "Высота нижней трети" },
      { kind: "jaw_depth", a: "gonion", b: "subnasale", c: "menton", refY: "stomion", label: "B", ru: "Глубина челюсти на уровне губ" },
    ],
  },
  {
    code: "MAXILLA_PROJ", id: 26, ru: "Проекция максиллы",
    formulaText: "Гориз. угол глаза–крыло носа / верт. отступ",
    frankfortRef: true,
    parts: [
      { kind: "h_proj", a: "latCanthus", b: "alarCrease", label: "A", ru: "Гориз. проекция" },
      { kind: "v_proj", a: "latCanthus", b: "alarCrease", label: "B", ru: "Верт. расстояние" },
    ],
  },
  {
    code: "FACIAL_DEPTH", id: 27, ru: "Глубина к высоте профиля",
    formulaText: "Порион–субназале / назион–подгубная впадина",
    parts: [
      { kind: "seg", a: "porion", b: "subnasale", label: "A", ru: "Глубина (порион–субназале)" },
      { kind: "seg", a: "nasion", b: "sublabiale", label: "B", ru: "Высота (назион–сублабиале)" },
    ],
  },
];

/**
 * Editable landmark keys used by a profile metric (includes Frankfort anchors when needed).
 */
export function profileEditableKeys(m) {
  const keys = new Set();
  for (const p of m.parts || []) {
    if (p.keys) p.keys.forEach((k) => keys.add(k));
    if (p.lips) p.lips.forEach((k) => keys.add(k));
    for (const k of [p.a, p.b, p.c, p.d, p.v, p.pt, p.span, p.top, p.bot, p.refY]) {
      if (k && k in PROFILE_POINT_RU) keys.add(k);
    }
  }
  if (m.frankfortRef) {
    keys.add("porion");
    keys.add("orbitale");
  }
  return [...keys];
}

function classifyOrbital(pct) {
  if (pct >= 1.5) return { tier: 1, pct, label: "Положительный" };
  if (pct >= 0.5) return { tier: 2, pct, label: "Слегка положительный" };
  if (pct >= -0.5) return { tier: 3, pct, label: "Нейтральный" };
  if (pct >= -2.0) return { tier: 4, pct, label: "Слегка отрицательный" };
  return { tier: 5, pct, label: "Отрицательный" };
}

function classifyRecession(pct) {
  if (pct >= -0.5) return { tier: 1, pct, label: "На уровне / впереди" };
  if (pct >= -4.0) return { tier: 2, pct, label: "Лёгкое отставание" };
  if (pct >= -8.5) return { tier: 3, pct, label: "Умеренная рецессия" };
  return { tier: 4, pct, label: "Выраженная рецессия" };
}

function classifyGonionMouth(pct) {
  if (pct >= 3.0) return { tier: 1, pct, label: "Ниже линии губ" };
  if (pct >= -2.0) return { tier: 2, pct, label: "На уровне губ" };
  if (pct >= -8.0) return { tier: 3, pct, label: "Чуть выше линии губ" };
  return { tier: 4, pct, label: "Высокий гонион" };
}

function classifyELine(ulPct, llPct) {
  if (ulPct > 0.5 || llPct > 0.5 || ulPct >= llPct) {
    return { tier: 3, ulPct, llPct, ratio: null, label: ulPct > 0.5 || llPct > 0.5 ? "Заходит за линию" : "В. губа выступает" };
  }
  const behindU = -ulPct, behindL = -llPct;
  if (behindU < 0.5 && behindL < 0.5) {
    return { tier: 3, ulPct, llPct, ratio: null, label: "Касаются линии" };
  }
  const ratio = behindL / Math.max(0.5, behindU); // ideal ~0.50 (-4mm UL, -2mm LL)
  const dev = Math.abs(ratio - 0.5) / 0.5;
  if (dev <= 0.25) return { tier: 1, ulPct, llPct, ratio, label: "Идеальный баланс (~50%)" };
  return { tier: 2, ulPct, llPct, ratio, label: "Отклонение от 50%" };
}

function classifyHLine(llPct) {
  if (Math.abs(llPct) <= 1.2) return { tier: 1, llPct, label: "Касается линии" };
  if (llPct < -1.2 && llPct >= -3.5) return { tier: 2, llPct, label: "Слегка позади" };
  return { tier: 3, llPct, label: llPct > 1.2 ? "Пересекает линию" : "Сильно позади" };
}

function classifySLine(ulPct, llPct) {
  if (ulPct > 1.2 || llPct > 1.2) return { tier: 3, ulPct, llPct, label: "Выступает за линию" };
  if (Math.abs(ulPct) <= 1.2 && Math.abs(llPct) <= 1.2) return { tier: 1, ulPct, llPct, label: "Обе на линии" };
  if (ulPct < -2.5 && llPct < -2.5) return { tier: 3, ulPct, llPct, label: "Обе далеко позади" };
  return { tier: 2, ulPct, llPct, label: "Одна губа позади" };
}

function classifyBurstone(ulPct, llPct) {
  if (llPct > ulPct + 0.5) return { tier: 3, ulPct, llPct, ratio: null, label: "Нижняя губа выступает" };
  if (ulPct <= 0.5 || llPct <= 0.2) return { tier: 3, ulPct, llPct, ratio: null, label: "На линии / позади" };
  const ratio = llPct / Math.max(0.5, ulPct); // ideal ~0.63 (+3.5mm UL, +2.2mm LL)
  if (ratio >= 0.45 && ratio <= 0.80) return { tier: 1, ulPct, llPct, ratio, label: "Идеал (LL:UL ~63%)" };
  return { tier: 2, ulPct, llPct, ratio, label: ratio > 0.80 ? "Почти на равном отступе" : "Верхняя сильно впереди" };
}

function jawDepthIntersectionX(Q) {
  const dy = Q.menton.y - Q.subnasale.y;
  if (Math.abs(dy) < 1e-6) return Q.menton.x;
  const t = (Q.stomion.y - Q.subnasale.y) / dy;
  return Q.subnasale.x + t * (Q.menton.x - Q.subnasale.x);
}

/**
 * Computes all 27 side profile metrics + per-part display values for a point dictionary `P`.
 */
export function computeProfileAll(P) {
  const { Q, unrot, dir, rollDeg, faceH } = levelProfileFrame(P);
  const values = {};
  const partVals = {};

  // Numeric geometry metrics
  values.GONIAL = angleAt(Q.porion, Q.gonion, Q.menton);
  values.NASOFRONTAL = angleAt(Q.glabella, Q.nasion, Q.pronasale);
  values.MPA = Math.abs((Math.atan2(Q.menton.y - Q.gonion.y, dir * (Q.menton.x - Q.gonion.x)) * 180) / Math.PI);
  values.SUBMENTAL = angleAt(Q.menton, Q.cervical, Q.neckFront);
  values.CONVEXITY_G = orientedAngle(Q.glabella, Q.subnasale, Q.pogonion, dir);

  const ramusLen = dist(Q.porion, Q.gonion), mandLen = dist(Q.gonion, Q.menton);
  values.RAMUS_MAND = ramusLen / Math.max(1e-6, mandLen);

  values.NASOFACIAL = angleAt(Q.pronasale, Q.nasion, Q.pogonion);
  values.NASOLABIAL = angleAt(Q.columella, Q.subnasale, Q.upperLip);
  values.MENTOLABIAL = angleAt(Q.lowerLip, Q.sublabiale, Q.pogonion);
  values.TOTAL_CONVEXITY = orientedAngle(Q.glabella, Q.pronasale, Q.pogonion, dir);

  const orbPct = (dir * (Q.orbitale.x - Q.cornea.x) / faceH) * 100;
  values.ORBITAL_VECTOR = classifyOrbital(orbPct);

  values.CONVEXITY_N = orientedAngle(Q.nasion, Q.subnasale, Q.pogonion, dir);

  const nasalHProj = Math.max(0, dir * (Q.pronasale.x - Q.alarCrease.x));
  const dorsumLen = dist(Q.nasion, Q.pronasale);
  values.NASAL_PROJ = nasalHProj / Math.max(1e-6, dorsumLen);

  const nasalDrop = Math.abs(Q.pronasale.y - Q.cornea.y);
  values.NASAL_WH = Math.abs(Q.pronasale.x - Q.alarCrease.x) / Math.max(1e-6, nasalDrop);

  // Aesthetic lip lines (distances expressed as % of faceH = |nasion..menton|)
  const eUL = (signedDistAnterior(Q.upperLip, Q.pronasale, Q.pogonion, dir) / faceH) * 100;
  const eLL = (signedDistAnterior(Q.lowerLip, Q.pronasale, Q.pogonion, dir) / faceH) * 100;
  values.E_LINE = classifyELine(eUL, eLL);

  const hLL = (signedDistAnterior(Q.lowerLip, Q.upperLip, Q.pogonion, dir) / faceH) * 100;
  values.H_LINE = classifyHLine(hLL);

  const sUL = (signedDistAnterior(Q.upperLip, Q.sMid, Q.pogonion, dir) / faceH) * 100;
  const sLL = (signedDistAnterior(Q.lowerLip, Q.sMid, Q.pogonion, dir) / faceH) * 100;
  values.S_LINE = classifySLine(sUL, sLL);

  const bUL = (signedDistAnterior(Q.upperLip, Q.subnasale, Q.pogonion, dir) / faceH) * 100;
  const bLL = (signedDistAnterior(Q.lowerLip, Q.subnasale, Q.pogonion, dir) / faceH) * 100;
  values.BURSTONE = classifyBurstone(bUL, bLL);

  const recPct = (dir * (Q.pogonion.x - Q.nasion.x) / faceH) * 100;
  values.RECESSION_FH = classifyRecession(recPct);

  const gonPct = ((Q.gonion.y - Q.stomion.y) / faceH) * 100;
  values.GONION_MOUTH = classifyGonionMouth(gonPct);

  values.NASOMENTAL = angleAt(Q.nasion, Q.pronasale, Q.pogonion);
  values.BROWRIDGE = (Math.atan2(dir * (Q.glabella.x - Q.trichion.x), Q.glabella.y - Q.trichion.y) * 180) / Math.PI;

  values.NASAL_TIP = angleAt(Q.nasion, Q.pronasale, Q.columella);

  values.NBSA_SNA = null;

  const lowerFront = dist(Q.subnasale, Q.menton);
  const ix = jawDepthIntersectionX(Q);
  const jawDepth = Math.max(1e-6, Math.abs(ix - Q.gonion.x));
  values.LOWER_THIRD_PROP = lowerFront / jawDepth;

  const maxH = Math.max(0, dir * (Q.alarCrease.x - Q.latCanthus.x));
  const maxV = Math.max(1e-6, Math.abs(Q.alarCrease.y - Q.latCanthus.y));
  values.MAXILLA_PROJ = maxH / maxV;

  const depthSeg = dist(Q.porion, Q.subnasale), heightSeg = dist(Q.nasion, Q.sublabiale);
  values.FACIAL_DEPTH = depthSeg / Math.max(1e-6, heightSeg);

  for (const m of PROFILE_METRICS) {
    if (m.na) { partVals[m.code] = []; continue; }
    partVals[m.code] = m.parts.map((p) => {
      if (p.kind === "angle" || p.kind === "fh_angle" || p.kind === "vert_angle" || p.kind === "oriented_angle" || p.kind === "dorsum_col_angle") {
        return values[m.code];
      }
      if (p.kind === "lip_line") return values[m.code];
      if (p.kind === "seg") return dist(Q[p.a], Q[p.b]);
      if (p.kind === "h_proj") return Math.abs(Q[p.b].x - Q[p.a].x);
      if (p.kind === "v_proj") return Math.abs(Q[p.b].y - Q[p.a].y);
      if (p.kind === "jaw_depth") return jawDepth;
      if (p.kind === "vert_ref") return Math.abs(Q[p.span].y - Q[p.pt].y);
      if (p.kind === "horiz_ref") return Math.abs(Q[p.span].x - Q[p.pt].x);
      return 0;
    });
  }

  return { values, partVals, Q, unrot, dir, rollDeg, faceH };
}

/**
 * Returns unrotated canvas geometry for drawing a profile metric part on stage.
 */
export function profilePartGeometry(part, Q, unrot, dir) {
  if (part.kind === "seg") {
    return { type: "line", p: unrot(Q[part.a]), q: unrot(Q[part.b]) };
  }
  if (part.kind === "angle" || part.kind === "oriented_angle") {
    return { type: "angle", a: unrot(Q[part.a]), v: unrot(Q[part.v]), b: unrot(Q[part.b]) };
  }
  if (part.kind === "fh_angle") {
    const v = Q[part.a], b = Q[part.b];
    const len = Math.max(30, dist(v, b) * 0.7);
    const ref = { x: v.x + dir * len, y: v.y };
    return { type: "angle", a: unrot(ref), v: unrot(v), b: unrot(b), dashedA: true };
  }
  if (part.kind === "vert_angle") {
    const bot = Q[part.bot], top = Q[part.top];
    const len = Math.max(30, dist(top, bot));
    const ref = { x: bot.x, y: bot.y - len };
    return { type: "angle", a: unrot(ref), v: unrot(bot), b: unrot(top), dashedA: true };
  }
  if (part.kind === "dorsum_col_angle") {
    const v = lineIntersection(Q[part.a], Q[part.b], Q[part.c], Q[part.d]);
    return { type: "angle", a: unrot(Q[part.a]), v: unrot(v), b: unrot(Q[part.c]) };
  }
  if (part.kind === "lip_line") {
    const A = Q[part.a], B = Q[part.b];
    const drops = (part.lips || []).map((lk) => {
      const lip = Q[lk];
      return { lip: unrot(lip), foot: unrot(footOnLine(lip, A, B)) };
    });
    return { type: "lip_line", p: unrot(A), q: unrot(B), drops };
  }
  if (part.kind === "h_proj") {
    const a = Q[part.a], b = Q[part.b];
    const corner = { x: a.x, y: b.y };
    return { type: "proj", p: unrot(corner), q: unrot(b), refFrom: unrot(a), refTo: unrot(corner) };
  }
  if (part.kind === "v_proj") {
    const a = Q[part.a], b = Q[part.b];
    const corner = { x: a.x, y: b.y };
    return { type: "proj", p: unrot(a), q: unrot(corner), refFrom: unrot(corner), refTo: unrot(b) };
  }
  if (part.kind === "jaw_depth") {
    const ix = jawDepthIntersectionX(Q);
    const y = Q[part.refY].y;
    return { type: "line", p: unrot({ x: Q[part.a].x, y }), q: unrot({ x: ix, y }), leaderFrom: unrot(Q[part.a]), leaderTo: unrot({ x: Q[part.a].x, y }) };
  }
  if (part.kind === "vert_ref") {
    const p = Q[part.pt], s = Q[part.span];
    return { type: "dashed", p: unrot(p), q: unrot({ x: p.x, y: s.y }) };
  }
  if (part.kind === "horiz_ref") {
    const p = Q[part.pt], s = Q[part.span];
    return { type: "dashed", p: unrot(p), q: unrot({ x: s.x, y: p.y }) };
  }
  return null;
}
