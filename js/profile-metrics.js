// Ayna — side profile measurement engine v2 (24 non-overloaded landmarks).
// Combines Rizza's 27-metric geometry (Constructed Gonion, Chin Vertical projection,
// glabella-referenced recession, Euclidean nasal projection, posterior ramus jaw depth)
// with FaceIQ Labs formulas and mandatory head-tilt leveling (Frankfort Horizontal or NHP + fine tilt).

export const PROFILE_POINTS = [
  // Dedicated Frankfort Horizontal anchors (never overloaded with jaw/cheek landmarks)
  { key: "fhPorion",     ru: "Порион FH (верх прохода)",    hint: "Верхний край костного слухового прохода (чуть ВЫШЕ козелка)",                     rx: 0.348, ry: 0.495 },
  { key: "fhOrbitale",   ru: "Орбитале FH (край орбиты)",   hint: "Нижний костный край глазницы на скуле (НИЖЕ нижнего века на ~7–10 мм)",            rx: 0.642, ry: 0.495 },
  // Ear & Constructed Jaw
  { key: "tragus",       ru: "Козелок (ушная вырезка)",     hint: "Ушная вырезка перед каналом — верхняя точка ветви челюсти",                        rx: 0.348, ry: 0.498 },
  { key: "ramusBack",    ru: "Задний край ветви челюсти",   hint: "Прямой участок заднего контура ветви челюсти выше изгиба угла",                    rx: 0.365, ry: 0.612 },
  { key: "jawLower",     ru: "Нижний край челюсти",         hint: "Прямой участок нижней границы челюсти ближе к углу",                               rx: 0.515, ry: 0.742 },
  { key: "menton",       ru: "Ментон (низ подбородка)",     hint: "Самая нижняя точка контура подбородка",                                            rx: 0.678, ry: 0.784 },
  // Eye & Cheek
  { key: "cornea",       ru: "Роговица глаза",              hint: "Самая выступающая передняя точка поверхности глаза",                               rx: 0.645, ry: 0.450 },
  { key: "cheekOrbital", ru: "Подглазничная опора щеки",    hint: "Передний выступ подглазничной области прямо под глазом (Orbital Vector)",           rx: 0.654, ry: 0.506 },
  { key: "latCanthus",   ru: "Внешний уголок глаза",        hint: "Наружный угол глазной щели",                                                       rx: 0.604, ry: 0.455 },
  // Forehead & Nose
  { key: "trichion",     ru: "Линия роста волос",           hint: "Верхняя граница лба в профиль",                                                    rx: 0.640, ry: 0.215 },
  { key: "glabella",     ru: "Глабелла (надбровье)",        hint: "Самая выступающая точка между бровями (и референс выступа подбородка)",            rx: 0.696, ry: 0.375 },
  { key: "nasion",       ru: "Назион (переносица)",         hint: "Самая глубокая вогнутая точка переносицы",                                         rx: 0.680, ry: 0.435 },
  { key: "supratip",     ru: "Спинка носа (supratip)",      hint: "Нижняя часть прямой спинки носа перед переходом в кончик",                         rx: 0.758, ry: 0.542 },
  { key: "pronasale",    ru: "Кончик носа",                 hint: "Самая выступающая передняя точка кончика носа",                                    rx: 0.788, ry: 0.568 },
  { key: "columella",    ru: "Колумелла (перелом)",         hint: "Точка изгиба нижней грани кончика носа перед основанием",                          rx: 0.772, ry: 0.588 },
  { key: "subnasale",    ru: "Субназале (основание носа)",  hint: "Угол перехода основания носа в верхнюю губу",                                      rx: 0.715, ry: 0.608 },
  { key: "alarCrease",   ru: "Основание крыла носа",        hint: "Задняя складка крыла носа (subalare) на щеке",                                     rx: 0.688, ry: 0.586 },
  // Lips, Chin & Neck
  { key: "upperLip",     ru: "Верхняя губа",                hint: "Самая передняя точка красной каймы верхней губы",                                  rx: 0.720, ry: 0.648 },
  { key: "stomion",      ru: "Смыкание губ",                hint: "Линия смыкания верхней и нижней губы в профиль",                                   rx: 0.708, ry: 0.666 },
  { key: "lowerLip",     ru: "Нижняя губа",                 hint: "Самая передняя точка красной каймы нижней губы",                                   rx: 0.722, ry: 0.684 },
  { key: "sublabiale",   ru: "Подгубная впадина",           hint: "Самая глубокая вогнутая точка над подбородком",                                    rx: 0.694, ry: 0.718 },
  { key: "pogonion",     ru: "Погонион (перед подбородка)", hint: "Самая передняя выступающая точка подбородка",                                      rx: 0.716, ry: 0.754 },
  { key: "cervical",     ru: "Шейно-подбородочный угол",    hint: "Точка перехода нижней поверхности подбородка в шею",                               rx: 0.518, ry: 0.788 },
  { key: "neckFront",    ru: "Передняя линия шеи",          hint: "Точка ниже по переднему контуру шеи",                                              rx: 0.498, ry: 0.902 },
  // Ear (for Ayna v2 Ear Height & Ear Inclination)
  { key: "earTop",       ru: "Верх уха (хеликс)",           hint: "Самая верхняя точка завитка ушной раковины",                                        rx: 0.305, ry: 0.395 },
  { key: "earBot",       ru: "Мочка уха (низ)",             hint: "Самая нижняя точка свободного края мочки уха",                                     rx: 0.335, ry: 0.605 },
];

export const PROFILE_POINT_RU = Object.fromEntries(PROFILE_POINTS.map((p) => [p.key, p.ru]));

export const PROFILE_CONTOUR = [
  "trichion", "glabella", "nasion", "supratip", "pronasale", "columella", "subnasale",
  "upperLip", "stomion", "lowerLip", "sublabiale", "pogonion", "menton",
  "cervical", "neckFront",
];

const PROFILE_DEPS = {
  gonionApex: ["tragus", "ramusBack", "jawLower", "menton"],
  chinProj: ["tragus", "ramusBack", "jawLower", "menton", "pogonion"],
  ramusAtMouth: ["tragus", "ramusBack", "jawLower", "menton", "stomion"],
  sMid: ["columella", "subnasale"],
};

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

export function flipProfilePoints(P, W) {
  return Object.fromEntries(
    Object.entries(P).map(([k, p]) => [k, { x: W - p.x, y: p.y }]),
  );
}

const dist = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

function angleAt(a, v, b) {
  const ux = a.x - v.x, uy = a.y - v.y;
  const vx = b.x - v.x, vy = b.y - v.y;
  const lu = Math.hypot(ux, uy), lv = Math.hypot(vx, vy);
  if (lu < 1e-6 || lv < 1e-6) return 0;
  const c = Math.max(-1, Math.min(1, (ux * vx + uy * vy) / (lu * lv)));
  return (Math.acos(c) * 180) / Math.PI;
}

function orientedAngle(a, v, b, dir) {
  const ux = v.x - a.x, uy = v.y - a.y;
  const vx = b.x - v.x, vy = b.y - v.y;
  const cross = (ux * vy - uy * vx) * dir;
  const interior = angleAt(a, v, b);
  return cross >= 0 ? interior : 360 - interior;
}

function lineIntersection(p1, p2, p3, p4) {
  const a1 = p2.y - p1.y, b1 = p1.x - p2.x, c1 = a1 * p1.x + b1 * p1.y;
  const a2 = p4.y - p3.y, b2 = p3.x - p4.x, c2 = a2 * p3.x + b2 * p3.y;
  const det = a1 * b2 - a2 * b1;
  if (Math.abs(det) < 1e-6) return null;
  return { x: (b2 * c1 - b1 * c2) / det, y: (a1 * c2 - a2 * c1) / det };
}

function signedDistAnterior(pt, a, b, dir) {
  const top = a.y <= b.y ? a : b;
  const bot = a.y <= b.y ? b : a;
  const vx = bot.x - top.x, vy = bot.y - top.y;
  const L = Math.hypot(vx, vy);
  if (L < 1e-6) return 0;
  return ((pt.x - top.x) * (dir * vy) + (pt.y - top.y) * (-dir * vx)) / L;
}

export function footOnLine(pt, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const L2 = dx * dx + dy * dy;
  if (L2 < 1e-6) return { x: a.x, y: a.y };
  const t = ((pt.x - a.x) * dx + (pt.y - a.y) * dy) / L2;
  return { x: a.x + t * dx, y: a.y + t * dy };
}

/**
 * Levels all points around `fhPorion` using either:
 * - mode === "fh": automatic Frankfort Horizontal leveling (`fhPorion -> fhOrbitale`) + optional fine tilt
 * - mode === "nhp": keeps photo horizontal + user manual tiltDeg adjustment
 *
 * Canonical pitch convention (invariant across Left/Right facing profiles):
 * `pitchUpDeg > 0` means nose/chin is pitched UP; `tiltDeg > 0` rotates nose DOWN to compensate.
 */
export function levelProfileFrame(P, alignOpts = { mode: "fh", tiltDeg: 0 }) {
  const dir = P.pronasale.x >= P.tragus.x ? 1 : -1;
  const dx = P.fhOrbitale.x - P.fhPorion.x;
  const dy = P.fhOrbitale.y - P.fhPorion.y;
  const rawFhRad = dir === 1 ? Math.atan2(dy, dx) : Math.atan2(-dy, -dx);
  const rawFhDeg = -dir * ((rawFhRad * 180) / Math.PI); // >0 = nose pitched up on raw image

  const mode = alignOpts?.mode === "nhp" ? "nhp" : "fh";
  const tiltDeg = Number(alignOpts?.tiltDeg) || 0;
  const appliedDeg = (mode === "fh" ? rawFhDeg : 0) + tiltDeg;
  const theta = dir * ((appliedDeg * Math.PI) / 180);

  const c = Math.cos(theta), s = Math.sin(theta);
  const O = P.fhPorion;
  const Q = {};
  for (const [k, p] of Object.entries(P)) {
    const px = p.x - O.x, py = p.y - O.y;
    Q[k] = { x: O.x + px * c - py * s, y: O.y + px * s + py * c };
  }

  const faceH = Math.max(1e-6, dist(Q.nasion, Q.menton));
  const inter = lineIntersection(Q.tragus, Q.ramusBack, Q.jawLower, Q.menton);
  Q.gonionApex = inter && dist(inter, Q.tragus) < 1.8 * faceH
    ? inter
    : mid(Q.ramusBack, Q.jawLower);

  // Intersect mandibular plane (gonionApex -> menton) with vertical line x = pogonion.x (#6)
  const jdx = Q.menton.x - Q.gonionApex.x;
  Q.chinProj = Math.abs(jdx) > 1e-6
    ? { x: Q.pogonion.x, y: Q.gonionApex.y + ((Q.pogonion.x - Q.gonionApex.x) / jdx) * (Q.menton.y - Q.gonionApex.y) }
    : { ...Q.menton };

  // Intersect posterior ramus line (tragus -> gonionApex) with horizontal y = stomion.y (#25)
  const rdy = Q.gonionApex.y - Q.tragus.y;
  Q.ramusAtMouth = Math.abs(rdy) > 1e-6
    ? { x: Q.tragus.x + ((Q.stomion.y - Q.tragus.y) / rdy) * (Q.gonionApex.x - Q.tragus.x), y: Q.stomion.y }
    : { x: Q.gonionApex.x, y: Q.stomion.y };

  Q.sMid = mid(Q.columella, Q.subnasale);

  const unrot = (q) => {
    const px = q.x - O.x, py = q.y - O.y;
    return { x: O.x + px * c + py * s, y: O.y - px * s + py * c };
  };
  return { Q, unrot, dir, alignMode: mode, rawFhDeg, tiltDeg, appliedDeg, faceH };
}

export const PROFILE_METRICS = [
  {
    code: "GONIAL", id: 1, ru: "Гониальный угол",
    formulaText: "Пересечение касательной ветви и нижнего края челюсти",
    parts: [{ kind: "angle", a: "tragus", v: "gonionApex", b: "menton", label: "∠", ru: "Гониальный угол (Constructed)" }],
  },
  {
    code: "NASOFRONTAL", id: 2, ru: "Носолобный угол",
    formulaText: "Угол глабелла → назион → спинка носа (supratip)",
    parts: [{ kind: "angle", a: "glabella", v: "nasion", b: "supratip", label: "∠", ru: "Носолобный угол" }],
  },
  {
    code: "MPA", id: 3, ru: "Наклон нижней челюсти",
    formulaText: "Угол линии гонион–ментон к активной горизонтали",
    frankfortRef: true,
    parts: [{ kind: "fh_angle", a: "gonionApex", b: "menton", label: "∠", ru: "К активной горизонтали" }],
  },
  {
    code: "SUBMENTAL", id: 4, ru: "Шейно-подбородочный угол",
    formulaText: "Угол ментон → шейная точка → перед шеи",
    parts: [{ kind: "angle", a: "menton", v: "cervical", b: "neckFront", label: "∠", ru: "Шейно-подбородочный угол" }],
  },
  {
    code: "CONVEXITY_G", id: 5, ru: "Выпуклость лица (глабелла)",
    formulaText: "Угол глабелла → субназале → погонион",
    parts: [{ kind: "oriented_angle", a: "glabella", v: "subnasale", b: "pogonion", label: "∠", ru: "Выпуклость (G–Sn–Pg)" }],
  },
  {
    code: "RAMUS_MAND", id: 6, ru: "Отношение ветви к телу челюсти",
    formulaText: "Козелок–гонион / гонион–вертикаль подбородка",
    frankfortRef: true,
    parts: [
      { kind: "seg", a: "tragus", b: "gonionApex", label: "A", ru: "Ветвь (Ar/Tr–Go)" },
      { kind: "seg", a: "gonionApex", b: "chinProj", dropFrom: "pogonion", label: "B", ru: "Челюсть до вертикали Pg" },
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
    formulaText: "Подглазничная опора щеки относительно вертикали роговицы",
    frankfortRef: true,
    parts: [
      { kind: "vert_ref", pt: "cornea", span: "cheekOrbital", label: "A", ru: "Вертикаль роговицы" },
      { kind: "h_proj", a: "cornea", b: "cheekOrbital", label: "B", ru: "Сдвиг опоры" },
    ],
  },
  {
    code: "CONVEXITY_N", id: 12, ru: "Выпуклость лица (назион)",
    formulaText: "Угол назион → субназале → погонион",
    parts: [{ kind: "oriented_angle", a: "nasion", v: "subnasale", b: "pogonion", label: "∠", ru: "Выпуклость (N–Sn–Pg)" }],
  },
  {
    code: "NASAL_PROJ", id: 13, ru: "Проекция носа",
    formulaText: "Прямая основание крыла→кончик / назион→кончик",
    parts: [
      { kind: "seg", a: "alarCrease", b: "pronasale", label: "A", ru: "Проекция кончика" },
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
    parts: [{ kind: "lip_line", a: "sMid", b: "pogonion", lips: ["upperLip", "lowerLip"], label: "A", ru: "S-line (S–Pg)" }],
  },
  {
    code: "BURSTONE", id: 18, ru: "Линия Берстоуна (B-line)",
    formulaText: "Отступ губ от линии субназале → погонион",
    parts: [{ kind: "lip_line", a: "subnasale", b: "pogonion", lips: ["upperLip", "lowerLip"], label: "A", ru: "Burstone (Sn–Pg)" }],
  },
  {
    code: "RECESSION_FH", id: 19, ru: "Выступ подбородка к Франкфурту",
    formulaText: "Положение погониона к вертикали от надбровья (глабеллы)",
    frankfortRef: true,
    parts: [
      { kind: "vert_ref", pt: "glabella", span: "pogonion", label: "A", ru: "Вертикаль надбровья" },
      { kind: "h_proj", a: "glabella", b: "pogonion", label: "B", ru: "Сдвиг подбородка" },
    ],
  },
  {
    code: "GONION_MOUTH", id: 20, ru: "Гонион к смыканию губ",
    formulaText: "Вертикаль гониона (Constructed) относительно смыкания губ",
    frankfortRef: true,
    parts: [
      { kind: "horiz_ref", pt: "stomion", span: "gonionApex", label: "A", ru: "Уровень смыкания губ" },
      { kind: "v_proj", a: "gonionApex", b: "stomion", label: "B", ru: "Разница по вертикали" },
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
    formulaText: "Угол спинка (supratip) → кончик носа → колумелла",
    parts: [{ kind: "angle", a: "supratip", v: "pronasale", b: "columella", label: "∠", ru: "Угол кончика носа" }],
  },
  {
    code: "NBSA_SNA", id: 24, ru: "Разница углов NBSA − SNA",
    formulaText: "Цефалометрические углы основания черепа и максиллы",
    na: "Требует рентген (ТРГ)",
    parts: [],
  },
  {
    code: "LOWER_THIRD_PROP", id: 25, ru: "Пропорция нижней трети",
    formulaText: "Длина субназале–ментон / глубина челюсти до задней линии ветви на уровне губ",
    frankfortRef: true,
    parts: [
      { kind: "seg", a: "subnasale", b: "menton", label: "A", ru: "Длина нижней трети" },
      { kind: "jaw_depth", a: "ramusAtMouth", b: "subnasale", c: "menton", refY: "stomion", label: "B", ru: "Глубина до линии ветви" },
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
    formulaText: "Козелок–субназале / назион–подгубная впадина",
    parts: [
      { kind: "seg", a: "tragus", b: "subnasale", label: "A", ru: "Глубина (козелок–субназале)" },
      { kind: "seg", a: "nasion", b: "sublabiale", label: "B", ru: "Высота (назион–сублабиале)" },
    ],
  },
];

export function profileEditableKeys(m, alignMode = "fh") {
  const keys = new Set();
  const addKey = (k) => {
    if (!k) return;
    if (PROFILE_DEPS[k]) PROFILE_DEPS[k].forEach((d) => keys.add(d));
    else if (k in PROFILE_POINT_RU) keys.add(k);
  };
  for (const p of m.parts || []) {
    if (p.lips) p.lips.forEach(addKey);
    [p.a, p.b, p.c, p.d, p.v, p.pt, p.span, p.top, p.bot, p.refY, p.dropFrom].forEach(addKey);
  }
  if (m.frankfortRef && alignMode === "fh") {
    keys.add("fhPorion");
    keys.add("fhOrbitale");
  }
  return [...keys];
}

function classifyOrbital(pct) {
  const estMm = pct * 1.2; // scale assuming ~120mm nasion-menton vertical
  if (pct >= 1.5) return { tier: 1, pct, estMm, label: "Положительный" };
  if (pct >= 0.5) return { tier: 2, pct, estMm, label: "Слегка положительный" };
  if (pct >= -0.5) return { tier: 3, pct, estMm, label: "Нейтральный" };
  if (pct >= -2.0) return { tier: 4, pct, estMm, label: "Слегка отрицательный" };
  return { tier: 5, pct, estMm, label: "Отрицательный" };
}

function classifyRecession(pct) {
  const estMm = pct * 1.2;
  if (pct >= -0.5) return { tier: 1, pct, estMm, label: "На уровне надбровья+" };
  if (pct >= -3.8) return { tier: 2, pct, estMm, label: "Лёгкое отставание" };
  if (pct >= -8.0) return { tier: 3, pct, estMm, label: "Умеренная рецессия" };
  return { tier: 4, pct, estMm, label: "Выраженная рецессия" };
}

function classifyGonionMouth(pct) {
  const estMm = pct * 1.2;
  if (pct >= 2.5) return { tier: 1, pct, estMm, label: "Ниже смыкания губ" };
  if (pct >= -2.0) return { tier: 2, pct, estMm, label: "На уровне губ" };
  if (pct >= -7.5) return { tier: 3, pct, estMm, label: "Чуть выше губ" };
  return { tier: 4, pct, estMm, label: "Высокий гонион" };
}

function classifyELine(ulPct, llPct) {
  const ulMm = ulPct * 1.2, llMm = llPct * 1.2;
  if (ulPct > 0.6 || llPct > 0.6 || ulPct >= llPct) {
    return { tier: 3, ulPct, llPct, ulMm, llMm, ratio: null, label: ulPct > 0.6 || llPct > 0.6 ? "Заходит за линию" : "В. губа выступает" };
  }
  const behindU = -ulPct, behindL = -llPct;
  if (behindU < 0.6 && behindL < 0.6) {
    return { tier: 3, ulPct, llPct, ulMm, llMm, ratio: null, label: "Касаются линии" };
  }
  const ratio = behindL / Math.max(0.6, behindU);
  const dev = Math.abs(ratio - 0.5) / 0.5;
  if (dev <= 0.25) return { tier: 1, ulPct, llPct, ulMm, llMm, ratio, label: "Баланс (~50%)" };
  return { tier: 2, ulPct, llPct, ulMm, llMm, ratio, label: "Отклонение от 50%" };
}

function classifyHLine(llPct) {
  const llMm = llPct * 1.2;
  if (Math.abs(llPct) <= 1.2) return { tier: 1, llPct, llMm, label: "Касается линии" };
  if (llPct < -1.2 && llPct >= -3.5) return { tier: 2, llPct, llMm, label: "Слегка позади" };
  return { tier: 3, llPct, llMm, label: llPct > 1.2 ? "Пересекает линию" : "Сильно позади" };
}

function classifySLine(ulPct, llPct) {
  const ulMm = ulPct * 1.2, llMm = llPct * 1.2;
  if (ulPct > 1.2 || llPct > 1.2) return { tier: 3, ulPct, llPct, ulMm, llMm, label: "Выступает за линию" };
  if (Math.abs(ulPct) <= 1.2 && Math.abs(llPct) <= 1.2) return { tier: 1, ulPct, llPct, ulMm, llMm, label: "Обе на линии" };
  if (ulPct < -2.6 && llPct < -2.6) return { tier: 3, ulPct, llPct, ulMm, llMm, label: "Обе далеко позади" };
  return { tier: 2, ulPct, llPct, ulMm, llMm, label: "Одна губа позади" };
}

function classifyBurstone(ulPct, llPct) {
  const ulMm = ulPct * 1.2, llMm = llPct * 1.2;
  if (llPct > ulPct + 0.5) return { tier: 3, ulPct, llPct, ulMm, llMm, ratio: null, label: "Нижняя выступает" };
  if (ulPct <= 0.5 || llPct <= 0.2) return { tier: 3, ulPct, llPct, ulMm, llMm, ratio: null, label: "На линии / позади" };
  const ratio = llPct / Math.max(0.5, ulPct);
  if (ratio >= 0.45 && ratio <= 0.80) return { tier: 1, ulPct, llPct, ulMm, llMm, ratio, label: "Баланс (LL:UL ~63%)" };
  return { tier: 2, ulPct, llPct, ulMm, llMm, ratio, label: ratio > 0.80 ? "Почти равный отступ" : "Верхняя впереди" };
}

function jawFrontXAtStomion(Q) {
  const dy = Q.menton.y - Q.subnasale.y;
  if (Math.abs(dy) < 1e-6) return Q.menton.x;
  const t = (Q.stomion.y - Q.subnasale.y) / dy;
  return Q.subnasale.x + t * (Q.menton.x - Q.subnasale.x);
}

/**
 * Computes all 27 side profile metrics + derived landmarks + part values.
 */
export function computeProfileAll(P, alignOpts = { mode: "fh", tiltDeg: 0 }) {
  const { Q, unrot, dir, alignMode, rawFhDeg, tiltDeg, appliedDeg, faceH } = levelProfileFrame(P, alignOpts);
  const values = {};
  const partVals = {};

  values.GONIAL = angleAt(Q.tragus, Q.gonionApex, Q.menton);
  values.NASOFRONTAL = angleAt(Q.glabella, Q.nasion, Q.supratip);
  values.MPA = (Math.atan2(Q.menton.y - Q.gonionApex.y, dir * (Q.menton.x - Q.gonionApex.x)) * 180) / Math.PI;
  values.SUBMENTAL = angleAt(Q.menton, Q.cervical, Q.neckFront);
  values.CONVEXITY_G = orientedAngle(Q.glabella, Q.subnasale, Q.pogonion, dir);

  const ramusLen = dist(Q.tragus, Q.gonionApex);
  const mandLen = dist(Q.gonionApex, Q.chinProj);
  values.RAMUS_MAND = ramusLen / Math.max(1e-6, mandLen);

  values.NASOFACIAL = angleAt(Q.pronasale, Q.nasion, Q.pogonion);
  values.NASOLABIAL = angleAt(Q.columella, Q.subnasale, Q.upperLip);
  values.MENTOLABIAL = angleAt(Q.lowerLip, Q.sublabiale, Q.pogonion);
  values.TOTAL_CONVEXITY = orientedAngle(Q.glabella, Q.pronasale, Q.pogonion, dir);

  const orbPct = (dir * (Q.cheekOrbital.x - Q.cornea.x) / faceH) * 100;
  values.ORBITAL_VECTOR = classifyOrbital(orbPct);

  values.CONVEXITY_N = orientedAngle(Q.nasion, Q.subnasale, Q.pogonion, dir);

  // Euclidean subalare-to-tip / nasion-to-tip per Rizza profile-13.jpg
  values.NASAL_PROJ = dist(Q.alarCrease, Q.pronasale) / Math.max(1e-6, dist(Q.nasion, Q.pronasale));
  values.NASAL_WH = Math.abs(Q.pronasale.x - Q.alarCrease.x) / Math.max(1e-6, Math.abs(Q.cornea.y - Q.pronasale.y));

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

  // Referenced to glabella (brow ridge) per Rizza profile-19.jpg
  const recPct = (dir * (Q.pogonion.x - Q.glabella.x) / faceH) * 100;
  values.RECESSION_FH = classifyRecession(recPct);

  const gonPct = ((Q.gonionApex.y - Q.stomion.y) / faceH) * 100;
  values.GONION_MOUTH = classifyGonionMouth(gonPct);

  values.NASOMENTAL = angleAt(Q.nasion, Q.pronasale, Q.pogonion);
  values.BROWRIDGE = (Math.atan2(dir * (Q.glabella.x - Q.trichion.x), Q.glabella.y - Q.trichion.y) * 180) / Math.PI;
  values.NASAL_TIP = angleAt(Q.supratip, Q.pronasale, Q.columella);
  values.NBSA_SNA = null;

  const lowerFront = dist(Q.subnasale, Q.menton);
  const ix = jawFrontXAtStomion(Q);
  const jawDepth = Math.max(1e-6, Math.abs(ix - Q.ramusAtMouth.x));
  values.LOWER_THIRD_PROP = lowerFront / jawDepth;

  const maxH = Math.max(0, dir * (Q.alarCrease.x - Q.latCanthus.x));
  const maxV = Math.max(1e-6, Math.abs(Q.alarCrease.y - Q.latCanthus.y));
  values.MAXILLA_PROJ = maxH / maxV;

  values.FACIAL_DEPTH = dist(Q.tragus, Q.subnasale) / Math.max(1e-6, dist(Q.nasion, Q.sublabiale));

  if (Q.earTop && Q.earBot) {
    const midfaceH = Math.max(1, Math.abs(Q.subnasale.y - Q.glabella.y));
    values.EAR_HEIGHT = (((Math.abs(Q.earTop.y - Q.glabella.y) + Math.abs(Q.earBot.y - Q.subnasale.y)) / 2) / midfaceH) * 100;
    const dx = (Q.earTop.x - Q.earBot.x) * dir;
    const dy = Math.max(1, Q.earBot.y - Q.earTop.y);
    values.EAR_INCLINATION = (Math.atan2(dx, dy) * 180) / Math.PI;
    partVals.H_EAR_H = [Math.abs(Q.earTop.y - Q.glabella.y), Math.abs(Q.earBot.y - Q.subnasale.y)];
    partVals.H_EAR_INC = [values.EAR_INCLINATION];
  } else {
    values.EAR_HEIGHT = null;
    values.EAR_INCLINATION = null;
  }

  for (const m of PROFILE_METRICS) {
    if (m.na) { partVals[m.code] = []; continue; }
    partVals[m.code] = m.parts.map((p) => {
      if (["angle", "fh_angle", "vert_angle", "oriented_angle"].includes(p.kind)) return values[m.code];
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

  return { values, partVals, Q, unrot, dir, alignMode, rawFhDeg, tiltDeg, appliedDeg, faceH };
}

export function profilePartGeometry(part, Q, unrot, dir) {
  if (part.kind === "seg") {
    return {
      type: "line",
      p: unrot(Q[part.a]),
      q: unrot(Q[part.b]),
      leaderFrom: part.dropFrom ? unrot(Q[part.dropFrom]) : null,
      leaderTo: part.dropFrom ? unrot(Q[part.b]) : null,
    };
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
    const ix = jawFrontXAtStomion(Q);
    const y = Q[part.refY].y;
    const start = Q[part.a];
    return {
      type: "line",
      p: unrot({ x: start.x, y }),
      q: unrot({ x: ix, y }),
      leaderFrom: unrot(Q.tragus),
      leaderTo: unrot(Q.gonionApex),
    };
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
