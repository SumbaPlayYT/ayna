// Ayna — UI: photo in, landmarks, draggable points, report out. Everything runs in the browser.
import { METRICS, POINT_RU, SELFIE_SENSITIVE, UNRELIABLE_KEYS, extractPoints, computeAll, partGeometry, isAngular, editableKeys } from "./metrics.js";
import { loadSheet, scoreAll, tiersFor, rangePercent, fmtRange, fmtVal } from "./scoring.js";
import {
  PROFILE_POINTS, PROFILE_POINT_RU, PROFILE_CONTOUR, PROFILE_METRICS,
  defaultProfilePoints, flipProfilePoints, computeProfileAll, profilePartGeometry, profileEditableKeys,
} from "./profile-metrics.js";
import {
  loadProfileSheet, scoreProfileAll, fmtProfileIdeal, fmtProfileVal, profileBarClass, profileRangePercent,
  MANUAL_TIER_CODES, QUAL_TIER_LABELS,
} from "./profile-scoring.js";
import { computeMiscCV } from "./misc-cv.js";
import {
  loadMiscSheet, loadPillarsSheet, scoreMiscAll, scoreAngularityAll, scoreDimorphismAll,
  classifyArchetype, scoreOverall,
} from "./pillars-scoring.js";
import {
  loadAynaV2Sheet, V2_TIER_KEYS, V2_TIER_SCORES, tierBadgeClass, fmtTierLabel,
  scoreHarmonyV2, scorePillarV2, scoreOverallV2,
} from "./ayna-v2-scoring.js";
import { downloadFullReport } from "./full-report.js";
import { recordMeasurementsVideo, canMakeVideo } from "./video-export.js";
import { videoAbbr } from "./video-abbr.js";

const MP_VERSION = "0.10.14";
const MP_BASE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}`;
const FACE_MODEL = "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";
const HAIR_MODEL = "https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite";
const MAX_SIDE = 1400;

const GROUP_RU = { MIR: "Главные", RWHI: "Высокая важность", LIR: "Дополнительные" };
const GROUP_SUB = { MIR: "45% балла", RWHI: "40% балла", LIR: "15% балла" };
const GROUP_RU_V2 = { MIR: "Главные", RWHI: "Высокая важность", LIR: "Дополнительные", V2_SUPP: "Доп. пропорции (v2)" };
const GROUP_SUB_V2 = { MIR: "40.5% балла", RWHI: "36% балла", LIR: "13.5% балла", V2_SUPP: "10% балла" };
const P_GROUP_RU = { jaw: "Челюсть и шея", nose: "Нос и губы", brow: "Лоб, глаза и профиль" };
const P_GROUP_SUB = { jaw: "64.6 / 180", nose: "59.0 / 180", brow: "56.4 / 180" };
const P_GROUP_RU_V2 = { jaw: "Челюсть и шея", nose: "Нос и губы", brow: "Лоб, глаза и профиль", V2_EAR: "Посадка и ось уха (v2)" };
const P_GROUP_SUB_V2 = { jaw: "33.7%", nose: "30.8%", brow: "29.5%", V2_EAR: "6%" };
const MISC_GROUP_RU = {
  symmetry: "Симметрия", eyes: "Зона глаз", nose: "Нос", mouth: "Область рта",
  ears: "Уши", skin: "Кожа", hair: "Волосы", other: "Прочее и контраст",
};
const ANG_GROUP_RU = { lower_third: "Нижняя треть", midface: "Средняя треть и виски" };
const DIM_GROUP_RU = { bone: "Костный каркас", eyes: "Глаза и брови", soft: "Пропорции и мягкие ткани" };
// Part colours: A white, B sky, C amber, D green, angles rose / violet.
const COLORS = { A: "#ffffff", B: "#7dd3fc", C: "#fcd34d", D: "#86efac", "∠": "#fda4af", "∠1": "#fda4af", "∠2": "#c4b5fd" };
const LOUPE_ZOOM = 3;

const $ = (s) => document.querySelector(s);
const state = {
  view: "frontal", uploadView: "frontal",
  scoringSystem: "v2",
  sheet: null, profileSheet: null, miscSheet: null, pillarsSheet: null, v2Sheet: null,
  vision: null, files: null, landmarker: null, segmenter: null,
  image: null, W: 0, H: 0, landmarks: null, P: null, P0: null, result: null, scores: null, miscCV: null,
  mode: "tiers", norm: "asian", gender: "male", overlay: "lines", active: "ESR", handles: true, blend: null,
  hairAuto: false, hairManual: false, pose: null, objectURL: null, foreheadCut: false,
  touched: new Set(), exifFocal35: null, multi: false,
  profileFacing: "right",
  profileAlign: "fh",
  profileTiltDeg: 0,
  profileManualTiers: {},
  miscManualTiers: {},
  angManualTiers: {},
  dimoManualTiers: {},
  v2ManualTiers: {},
  collapsedZones: new Set(),
  dimoVariant: "rizza",
  pillarFilter: "all",
  overallFormula: "rizza",
  overallManual: {},
  profileGuide: { active: false, step: 0, placed: new Set() },
  sessions: { frontal: null, profile: null },
  awaitingUpload: null,
};
window.__ayna = state; // handy for debugging in the console

function groupsForView() {
  if (state.scoringSystem === "v2") {
    if (state.view === "profile") return { names: P_GROUP_RU_V2, subs: P_GROUP_SUB_V2 };
    if (state.view === "misc" || state.view === "angularity" || state.view === "dimorphism") {
      const k = state.view === "misc" ? "features" : state.view;
      const zones = state.v2Sheet?.pillars?.[k]?.zones || [];
      const names = {}, subs = {};
      for (const z of zones) {
        names[z.key] = z.ru;
        subs[z.key] = `${Math.round(z.budget * 100)}% пиллара`;
      }
      return { names, subs };
    }
    return { names: GROUP_RU_V2, subs: GROUP_SUB_V2 };
  }
  if (state.view === "profile") return { names: P_GROUP_RU, subs: P_GROUP_SUB };
  if (state.view === "misc") return { names: MISC_GROUP_RU, subs: {} };
  if (state.view === "angularity") return { names: ANG_GROUP_RU, subs: {} };
  if (state.view === "dimorphism") return { names: DIM_GROUP_RU, subs: {} };
  return { names: GROUP_RU, subs: GROUP_SUB };
}

function setUploadView(v) {
  state.uploadView = v;
  document.querySelectorAll("#upload-view-toggle button").forEach((b) => b.classList.toggle("on", b.dataset.v === v));
  const isP = v === "profile";
  $("#upload-norm-hint").textContent = isP ? "Только европейские нормы · муж. / жен." : "Азия / Европа · муж.";
  $("#drop-title").textContent = isP ? "Загрузи фото в профиль 90°" : "Загрузи фото анфас";
  $("#drop-sub").textContent = isP
    ? "Перетащи сюда или нажми. Строгий боковой ракурс 90°, видны ухо и линия челюсти, губы расслаблены."
    : "Перетащи сюда или нажми. Лицо прямо, нейтральное выражение, ровный свет.";
  $("#upload-tips").innerHTML = isP
    ? `<span class="chip">↔ профиль строго 90°</span><span class="chip">👂 ухо и шея открыты</span><span class="chip">😐 зубы сомкнуты</span>`
    : `<span class="chip">↔ без наклона головы</span><span class="chip">📏 камера с 1.5 м+</span><span class="chip">😐 без улыбки</span>`;
  $("#demo").hidden = isP;
}

// ---------- reveal on scroll ----------
const io = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && e.target.classList.add("in")), { threshold: 0.12 });
document.querySelectorAll(".reveal").forEach((el) => io.observe(el));

// ---------- inputs ----------
const fileInput = $("#file");
document.querySelectorAll("[data-pick]").forEach((b) => b.addEventListener("click", (e) => { e.preventDefault(); fileInput.click(); }));
fileInput.addEventListener("change", () => fileInput.files[0] && handleFile(fileInput.files[0]));
const drop = $("#drop");
["dragenter", "dragover"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add("over"); }));
["dragleave", "drop"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.remove("over"); }));
drop.addEventListener("drop", (e) => { const f = e.dataTransfer.files[0]; if (f) handleFile(f); });
drop.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fileInput.click(); } });
$("#demo").addEventListener("click", () => analyze("assets/demo-face.jpg"));
$("#back").addEventListener("click", goHome);
document.querySelector("[data-home]").addEventListener("click", (e) => { e.preventDefault(); goHome(); });

async function readExifFocal35(file) {
  try {
    const buf = await file.slice(0, 131072).arrayBuffer();
    const dv = new DataView(buf);
    if (dv.byteLength < 12 || dv.getUint16(0, false) !== 0xFFD8) return null;
    for (let pos = 2; pos + 4 <= dv.byteLength;) {
      const m = dv.getUint16(pos, false);
      if ((m & 0xFF00) !== 0xFF00 || m === 0xFFDA || m === 0xFFD9) break;
      const len = dv.getUint16(pos + 2, false);
      if (len < 2) break;
      if (m === 0xFFE1 && pos + 10 <= dv.byteLength && dv.getUint32(pos + 4, false) === 0x45786966 && dv.getUint16(pos + 8, false) === 0x0000) {
        const tiff = pos + 10;
        const le = dv.getUint16(tiff, false) === 0x4949;
        if (dv.getUint16(tiff + 2, le) !== 0x002A) return null;
        const findTag = (off, tag) => {
          if (off + 2 > dv.byteLength) return null;
          const n = dv.getUint16(off, le);
          for (let i = 0; i < n; i++) {
            const e = off + 2 + i * 12;
            if (e + 12 > dv.byteLength) break;
            if (dv.getUint16(e, le) === tag) return e;
          }
          return null;
        };
        const exifPtr = findTag(tiff + dv.getUint32(tiff + 4, le), 0x8769);
        if (!exifPtr) return null;
        const f35 = findTag(tiff + dv.getUint32(exifPtr + 8, le), 0xA405);
        if (!f35) return null;
        const val = dv.getUint16(f35 + 8, le);
        return val > 0 && val < 1000 ? val : null;
      }
      pos += 2 + len;
    }
  } catch {}
  return null;
}

async function handleFile(f) {
  if (!f.type.startsWith("image/")) return showError("Это не изображение. Загрузи фото в JPG или PNG.");
  // Keep the work on the current photo before a new one replaces the live state.
  if (!state.awaitingUpload) saveSession();
  const targetView = state.awaitingUpload || ($("#analysis").hidden ? state.uploadView : state.view);
  const oldSessUrl = state.sessions[targetView]?.objectURL;
  if (oldSessUrl && oldSessUrl !== state.objectURL) URL.revokeObjectURL(oldSessUrl);
  if (state.view === targetView && state.objectURL) URL.revokeObjectURL(state.objectURL);
  const url = URL.createObjectURL(f);
  state.objectURL = url;
  const focal = await readExifFocal35(f);
  if (targetView === "profile") analyzeProfile(url, focal);
  else analyze(url, focal);
  fileInput.value = "";
}

function setExportVisible(on) {
  $("#export-html").hidden = !on;
  $("#export-video").hidden = !on;
}

function hasAnySession() {
  return !!(state.sessions.frontal?.image || state.sessions.profile?.image);
}

function goHome() {
  if (!state.awaitingUpload) saveSession();
  $("#analysis").hidden = true;
  $("#home").hidden = false;
  $("#resume").hidden = !hasAnySession();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

// ---------- toggles ----------
function bindToggle(sel, key, after) {
  const el = $(sel);
  el.addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    el.querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
    state[key] = b.dataset.v;
    after();
  });
}
bindToggle("#norm-toggle", "norm", () => render());
bindToggle("#gender-toggle", "gender", () => render());
bindToggle("#mode-toggle", "mode", () => render());
bindToggle("#system-toggle", "scoringSystem", () => setScoringSystem(state.scoringSystem));
bindToggle("#dimo-variant-toggle", "dimoVariant", () => {
  const cfg = state.dimoVariant === "weighted" ? state.pillarsSheet?.dimorphism_weighted : state.pillarsSheet?.dimorphism_rizza;
  if (cfg?.items?.length && !cfg.items.some((x) => x.code === state.active)) state.active = cfg.items[0].code;
  render();
});
bindToggle("#pillar-filter-toggle", "pillarFilter", () => renderList());
bindToggle("#overlay-toggle", "overlay", () => { buildHandles(); draw(); });
bindToggle("#align-toggle", "profileAlign", () => { buildHandles(); render(); });

function isEarPlaced() {
  const p = state.sessions.profile;
  const activeEar = state.view === "profile" && (
    state.profileGuide.placed.has("earTop") || state.profileGuide.placed.has("earBot")
    || state.touched.has("earTop") || state.touched.has("earBot")
  );
  const sessEar = !!(p && (
    p.profileGuide?.placed?.has("earTop") || p.profileGuide?.placed?.has("earBot")
    || p.touched?.has("earTop") || p.touched?.has("earBot")
  ));
  return activeEar || sessEar;
}

async function setScoringSystem(sys) {
  state.scoringSystem = sys === "v1" ? "v1" : "v2";
  if (state.scoringSystem === "v2" && !state.v2Sheet) {
    try { state.v2Sheet = await loadAynaV2Sheet(); } catch (e) { console.error(e); }
  }
  const items = currentPillarItems();
  if (items.length && !items.some((it) => it.code === state.active)) {
    state.active = items[0].code;
  } else if (state.view === "frontal" && state.scoringSystem === "v1" && state.active?.startsWith("H_")) {
    state.active = "ESR";
  } else if (state.view === "profile" && state.scoringSystem === "v1" && state.active?.startsWith("H_")) {
    state.active = "GONIAL";
  }
  syncViewChrome();
  buildHandles();
  render();
}

$("#tilt-slider").addEventListener("input", (e) => {
  state.profileTiltDeg = Number(e.target.value) || 0;
  render();
});
$("#tilt-reset").addEventListener("click", () => {
  state.profileTiltDeg = 0;
  $("#tilt-slider").value = "0";
  render();
});

$("#upload-view-toggle").addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return;
  setUploadView(b.dataset.v);
});

async function ensurePillarSheets() {
  const tasks = [];
  if (!state.miscSheet) tasks.push(loadMiscSheet().then((s) => { state.miscSheet = s; }));
  if (!state.pillarsSheet) tasks.push(loadPillarsSheet().then((s) => { state.pillarsSheet = s; }));
  if (!state.v2Sheet) tasks.push(loadAynaV2Sheet().then((s) => { state.v2Sheet = s; }));
  if (tasks.length) await Promise.all(tasks);
}

function loadSessionVisuals(s) {
  if (!s) return;
  Object.assign(state, {
    image: s.image, W: s.W, H: s.H, landmarks: s.landmarks,
    P: clonePts(s.P), P0: s.P0 ? clonePts(s.P0) : null,
    result: s.result, blend: s.blend, hairAuto: s.hairAuto, hairManual: s.hairManual,
    pose: s.pose, objectURL: s.objectURL, foreheadCut: s.foreheadCut,
    exifFocal35: s.exifFocal35, multi: s.multi, touched: new Set(s.touched),
  });
}

function getFrontalCV() {
  const fSess = state.sessions.frontal;
  if (!fSess?.image || !fSess?.landmarks || !fSess?.P) return null;
  if (!fSess.miscCV) {
    fSess.miscCV = computeMiscCV(fSess.image, fSess.landmarks, fSess.P, fSess.result, fSess.pose);
  }
  state.miscCV = fSess.miscCV;
  return fSess.miscCV;
}

// The tab has no photo yet: ask for one right here instead of leaving the analysis screen,
// so everything done on the other tabs stays on screen and in memory.
function showInlineUpload(view) {
  state.awaitingUpload = view;
  setUploadView(view);
  const isP = view === "profile";
  $("#ui-title").textContent = isP ? "Добавь фото в профиль 90°" : "Добавь фото анфас";
  $("#ui-sub").textContent = isP
    ? "Работа на других вкладках сохранена. Нужен строгий боковой ракурс: видны ухо и линия челюсти, губы расслаблены."
    : "Работа на других вкладках сохранена. Лицо прямо, нейтральное выражение, ровный свет.";
  $("#an-title").textContent = isP ? "Профиль" : "Анфас";
  document.querySelectorAll("#an-view-toggle button").forEach((b) => b.classList.toggle("on", b.dataset.v === view));
  $("#home").hidden = true;
  $("#analysis").hidden = false;
  $("#loading").hidden = true;
  $("#error").hidden = true;
  $("#result").hidden = true;
  setExportVisible(false);
  $("#upload-inline").hidden = false;
}

function hideInlineUpload() {
  state.awaitingUpload = null;
  $("#upload-inline").hidden = true;
}

async function switchAnalysisView(next) {
  if (state.awaitingUpload) {
    if (next === state.awaitingUpload) return;
    hideInlineUpload();
    if (next === state.view) {
      $("#result").hidden = !state.image;
      setExportVisible(!!state.image);
      syncViewChrome();
      if (state.image) render();
      return;
    }
  }
  if (next === state.view) return;
  if (state.view === "frontal" || state.view === "profile") saveSession();

  if (next === "frontal" || next === "profile") {
    const cached = state.sessions[next];
    if (cached && cached.image) {
      restoreSession(next, cached);
    } else {
      showInlineUpload(next);
    }
    return;
  }

  try {
    await ensurePillarSheets();
    const fSess = state.sessions.frontal;
    if (fSess && fSess.image) {
      loadSessionVisuals(fSess);
      getFrontalCV();
    }
    state.view = next;
    if (next === "misc") {
      state.active = state.scoringSystem === "v2"
        ? (state.v2Sheet?.pillars?.features?.items?.[0]?.code || "M2_SKIN_CLARITY")
        : (state.miscSheet.items[0]?.code || "F201");
    } else if (next === "angularity") {
      state.active = state.scoringSystem === "v2"
        ? (state.v2Sheet?.pillars?.angularity?.items?.[0]?.code || "A2_MANDIBLE_FRONT")
        : (state.pillarsSheet.angularity.items[0]?.code || "A301");
    } else if (next === "dimorphism") {
      if (state.scoringSystem === "v2") {
        state.active = state.v2Sheet?.pillars?.dimorphism?.items?.[0]?.code || "D2_JAW_ZYG";
      } else {
        const cfg = state.dimoVariant === "weighted" ? state.pillarsSheet.dimorphism_weighted : state.pillarsSheet.dimorphism_rizza;
        state.active = cfg.items[0]?.code || "D401";
      }
    }
    $("#home").hidden = true;
    $("#analysis").hidden = false;
    $("#loading").hidden = true;
    $("#error").hidden = true;
    $("#result").hidden = false;
    setExportVisible(true);
    syncViewChrome();
    if (state.W) setupStage();
    render();
  } catch (err) {
    console.error(err);
    showError(err.message || "Не удалось открыть раздел.");
  }
}

$("#an-view-toggle").addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return;
  switchAnalysisView(b.dataset.v);
});

$("#facing-toggle").addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return;
  const dir = b.dataset.v;
  if (dir === state.profileFacing || !state.P) return;
  state.profileFacing = dir;
  $("#facing-toggle").querySelectorAll("button").forEach((x) => x.classList.toggle("on", x.dataset.v === dir));
  state.P = flipProfilePoints(state.P, state.W);
  if (state.P0) state.P0 = flipProfilePoints(state.P0, state.W);
  placeHandles();
  render();
});

$("#pg-prev").addEventListener("click", () => {
  if (state.profileGuide.step > 0) { state.profileGuide.step -= 1; updateGuideUI(); buildHandles(); }
});
$("#pg-skip").addEventListener("click", () => {
  advanceGuideStep();
});
$("#pg-done").addEventListener("click", () => {
  state.profileGuide.active = false;
  syncViewChrome();
  buildHandles();
  draw();
});
$("#guide-reopen").addEventListener("click", () => {
  state.profileGuide.active = true;
  if (state.overlay !== "lines") {
    state.overlay = "lines";
    document.querySelectorAll("#overlay-toggle button").forEach((b) => b.classList.toggle("on", b.dataset.v === "lines"));
  }
  syncViewChrome();
  buildHandles();
  draw();
});

$("#handles-toggle").addEventListener("click", () => {
  state.handles = !state.handles;
  $("#stage").classList.toggle("hide-handles", !state.handles);
  $("#handles-toggle").textContent = state.handles ? "Скрыть точки" : "Показать точки";
});
$("#reset-points").addEventListener("click", () => {
  if (!state.P0) return;
  state.P = clonePts(state.P0);
  state.hairManual = false;
  state.touched.clear();
  if (state.view === "frontal" && state.sessions.frontal) state.sessions.frontal.miscCV = null;
  state.miscCV = null;
  if (state.view === "profile") {
    state.profileGuide.placed.clear();
    state.profileGuide.step = 0;
    state.profileGuide.active = true;
    state.profileManualTiers = {};
    state.profileTiltDeg = 0;
    $("#tilt-slider").value = "0";
    syncViewChrome();
    buildHandles();
  } else {
    placeHandles();
  }
  render();
});
const clonePts = (P) => Object.fromEntries(Object.entries(P || {}).map(([k, p]) => [k, p ? { x: p.x, y: p.y } : p]));

function saveSession() {
  if (!state.image || !state.P) return;
  if (state.view !== "frontal" && state.view !== "profile") return;
  state.sessions[state.view] = {
    image: state.image, W: state.W, H: state.H, landmarks: state.landmarks,
    P: clonePts(state.P), P0: state.P0 ? clonePts(state.P0) : null,
    result: state.result, scores: state.scores, miscCV: state.view === "frontal" ? state.miscCV : null,
    active: state.active, overlay: state.overlay, handles: state.handles, blend: state.blend,
    hairAuto: state.hairAuto, hairManual: state.hairManual, pose: state.pose,
    objectURL: state.objectURL, foreheadCut: state.foreheadCut, exifFocal35: state.exifFocal35,
    multi: state.multi, touched: new Set(state.touched),
    profileFacing: state.profileFacing,
    profileAlign: state.profileAlign,
    profileTiltDeg: state.profileTiltDeg,
    profileManualTiers: { ...state.profileManualTiers },
    profileGuide: { active: state.profileGuide.active, step: state.profileGuide.step, placed: new Set(state.profileGuide.placed) },
  };
}

function restoreSession(view, s) {
  state.view = view;
  Object.assign(state, {
    image: s.image, W: s.W, H: s.H, landmarks: s.landmarks,
    P: clonePts(s.P), P0: s.P0 ? clonePts(s.P0) : null,
    result: s.result, scores: s.scores, active: s.active, overlay: s.overlay, handles: s.handles,
    blend: s.blend, hairAuto: s.hairAuto, hairManual: s.hairManual, pose: s.pose,
    objectURL: s.objectURL, foreheadCut: s.foreheadCut, exifFocal35: s.exifFocal35,
    multi: s.multi, touched: new Set(s.touched), profileFacing: s.profileFacing,
    profileAlign: s.profileAlign || "fh",
    profileTiltDeg: s.profileTiltDeg || 0,
    profileManualTiers: { ...(s.profileManualTiers || {}) },
    profileGuide: { active: s.profileGuide.active, step: s.profileGuide.step, placed: new Set(s.profileGuide.placed) },
  });
  $("#home").hidden = true;
  $("#analysis").hidden = false;
  $("#loading").hidden = true;
  $("#error").hidden = true;
  $("#result").hidden = false;
  setExportVisible(true);
  document.querySelectorAll("#overlay-toggle button").forEach((b) => b.classList.toggle("on", b.dataset.v === state.overlay));
  syncViewChrome();
  setupStage();
  render();
}

function advanceGuideStep() {
  const n = PROFILE_POINTS.length;
  let next = -1;
  for (let i = 1; i <= n; i++) {
    const idx = (state.profileGuide.step + i) % n;
    if (!state.profileGuide.placed.has(PROFILE_POINTS[idx].key)) { next = idx; break; }
  }
  if (next === -1) {
    state.profileGuide.active = false;
    syncViewChrome();
    buildHandles();
    draw();
  } else {
    state.profileGuide.step = next;
    updateGuideUI();
    buildHandles();
  }
}

function updateGuideUI() {
  if (state.view !== "profile" || !state.profileGuide.active) return;
  const idx = state.profileGuide.step;
  const pt = PROFILE_POINTS[idx];
  $("#pg-step").textContent = `Точка ${idx + 1} из ${PROFILE_POINTS.length} · отмечено ${state.profileGuide.placed.size}`;
  $("#pg-title").textContent = pt.ru;
  $("#pg-hint").textContent = `${pt.hint}. Кликни по фото или подвинь жёлтую точку.`;
  $("#pg-prev").style.visibility = idx === 0 ? "hidden" : "visible";
  const pct = Math.max(5, Math.round((Math.max(state.profileGuide.placed.size, idx + 1) / PROFILE_POINTS.length) * 100));
  $("#pg-bar").style.width = `${pct}%`;
  $("#facing-toggle").querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.v === state.profileFacing));
}

const VIEW_TITLES = {
  frontal: "Гармония анфас",
  profile: "Гармония профиля",
  misc: "Misc · 47 черт",
  angularity: "Angularity · Рельеф",
  dimorphism: "Dimorphism · Диморфизм",
  overall: "Итог · 4 пиллара",
};
const VIEW_TITLES_V2 = {
  frontal: "Гармония анфас · v2",
  profile: "Гармония профиля · v2",
  misc: "Здоровье и обрамление · v2",
  angularity: "Рельеф и сухость · v2",
  dimorphism: "Диморфизм · v2",
  overall: "Итог · Ayna v2",
};

function syncViewChrome() {
  const v = state.view;
  const isV2 = state.scoringSystem === "v2";
  const isP = v === "profile";
  const isPillar = v === "misc" || v === "angularity" || v === "dimorphism";
  const isOv = v === "overall";
  $("#an-title").textContent = (isV2 ? VIEW_TITLES_V2[v] : VIEW_TITLES[v]) || "Анализ лица";
  document.querySelectorAll("#an-view-toggle button").forEach((b) => b.classList.toggle("on", b.dataset.v === v));
  document.querySelectorAll("#system-toggle button").forEach((b) => b.classList.toggle("on", b.dataset.v === state.scoringSystem));
  $("#norm-toggle").hidden = isP || isOv;
  $("#norm-toggle").querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.v === state.norm));
  $("#profile-norm-badge").hidden = !isP;
  $("#gender-toggle").hidden = isV2 ? false : !(isP || v === "misc" || v === "dimorphism" || isOv);
  $("#gender-toggle").querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.v === state.gender));
  $("#dimo-variant-toggle").hidden = !(v === "dimorphism" && !isV2);
  $("#dimo-variant-toggle").querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.v === state.dimoVariant));
  $("#pillar-filter-toggle").hidden = !isPillar;
  $("#pillar-filter-toggle").querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.v === state.pillarFilter));
  $("#mode-toggle").hidden = isOv;
  $("#result").classList.toggle("overall-layout", isOv);
  $("#list-panel").hidden = isOv;
  $("#overall-view").hidden = !isOv;
  $("#profile-insight").hidden = !(v === "misc" || isOv);

  const meshBtn = $("#overlay-toggle button[data-v='mesh']");
  if (meshBtn) meshBtn.textContent = isP ? "Силуэт" : "Сетка";
  $("#profile-guide").hidden = !(isP && state.profileGuide.active);
  $("#profile-align").hidden = !isP;
  $("#align-toggle").querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.v === state.profileAlign));
  $("#tilt-slider").value = String(state.profileTiltDeg || 0);
  $("#guide-reopen").hidden = !(isP && !state.profileGuide.active);
  $("#stage").classList.toggle("placing", isP && state.profileGuide.active);
  $("#stage").classList.toggle("hide-handles", !state.handles || isPillar || isOv);
  $("#handles-toggle").hidden = isPillar || isOv;
  $("#handles-toggle").textContent = state.handles ? "Скрыть точки" : "Показать точки";
  $("#reset-points").hidden = isPillar || isOv;
  $("#stage-hint").textContent = isP
    ? (state.profileGuide.active
      ? "Пошаговая разметка: кликни по фото для текущей точки (можно приблизить кнопкой + или двойным кликом) либо перетащи любые жёлтые точки с лупой."
      : "Жёлтые точки — все точки выбранного замера профиля. Наведи для названия; перетащи, чтобы уточнить (появится лупа) — баллы пересчитаются сразу.")
    : isPillar
      ? "Авто-метрики посчитаны по загруженному фото анфас (цвет и геометрия). Нажми на любую строку ниже, чтобы посмотреть ориентир и выбрать или поправить тир вручную."
      : isOv
        ? "Сводный балл объединяет все 4 пиллара по весам Rizza или степенному среднему FaceIQ. Нажми на заголовок пиллара, чтобы перейти к его настройке."
        : "Жёлтые точки — все точки выбранного замера. Наведи, чтобы увидеть название; перетащи, если стоит неточно (появится лупа) — баллы пересчитаются сразу. Стрелки ‹ › или ← → на клавиатуре листают метрики. Приблизить: кнопка +, двойной клик, щипок пальцами или Ctrl + колесо; приближенное фото двигается перетаскиванием.";
  if (isP && state.profileGuide.active) updateGuideUI();
}

// ---------- MediaPipe ----------
async function getVision() {
  if (!state.vision) {
    state.vision = await import(`${MP_BASE}/vision_bundle.mjs`);
    state.files = await state.vision.FilesetResolver.forVisionTasks(`${MP_BASE}/wasm`);
  }
  return state.vision;
}

async function withDelegate(make) {
  try { return await make("GPU"); } catch { return await make("CPU"); }
}

async function getLandmarker() {
  if (state.landmarker) return state.landmarker;
  setLoading("Загружаю модель разметки лица… (один раз)");
  const { FaceLandmarker } = await getVision();
  state.landmarker = await withDelegate((delegate) => FaceLandmarker.createFromOptions(state.files, {
    baseOptions: { modelAssetPath: FACE_MODEL, delegate },
    runningMode: "IMAGE", numFaces: 2, outputFaceBlendshapes: true, outputFacialTransformationMatrixes: true,
  }));
  return state.landmarker;
}

async function getSegmenter() {
  if (state.segmenter) return state.segmenter;
  const { ImageSegmenter } = await getVision();
  state.segmenter = await withDelegate((delegate) => ImageSegmenter.createFromOptions(state.files, {
    baseOptions: { modelAssetPath: HAIR_MODEL, delegate },
    runningMode: "IMAGE", outputCategoryMask: true, outputConfidenceMasks: false,
  }));
  return state.segmenter;
}

// Hairline, method 1 (dark hair): walk up the forehead axis and find where brightness falls
// halfway from forehead skin to hair. Checked on the demo composite: lands at y≈165, which is
// where the forehead visibly turns into hair (the hair segmenter put it ~60px too high there).
function hairlineByContrast(img, lm, W, H) {
  const ctx2 = img.getContext("2d", { willReadFrequently: true });
  const g = { x: lm[9].x * W, y: lm[9].y * H }, top = { x: lm[10].x * W, y: lm[10].y * H };
  const len = Math.hypot(top.x - g.x, top.y - g.y);
  const up = { x: (top.x - g.x) / len, y: (top.y - g.y) / len }, side = { x: -up.y, y: up.x };
  const ipd = Math.hypot((lm[473].x - lm[468].x) * W, (lm[473].y - lm[468].y) * H);
  const lum = (x, y) => {
    x = Math.round(x); y = Math.round(y);
    if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1) return null;
    const d = ctx2.getImageData(x - 1, y - 1, 3, 3).data; let s = 0;
    for (let i = 0; i < 36; i += 4) s += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    return s / 9;
  };
  const hits = [];
  for (const k of [-0.2, 0, 0.2]) {
    const sx = g.x + side.x * ipd * k, sy = g.y + side.y * ipd * k;
    const prof = [];
    for (let t = len * 0.4; t < len * 2.4; t += 1) { const v = lum(sx + up.x * t, sy + up.y * t); if (v == null) break; prof.push([t, v]); }
    if (prof.length < 20) continue;
    // Smooth, then skin = median of the lower forehead stretch, hair = darkest above it.
    const sm = prof.map((_, i) => { let s = 0, n = 0; for (let j = Math.max(0, i - 4); j <= Math.min(prof.length - 1, i + 4); j++) { s += prof[j][1]; n++; } return [prof[i][0], s / n]; });
    const skinVals = sm.filter(([t]) => t <= len * 0.9).map(([, v]) => v).sort((a, b) => a - b);
    if (!skinVals.length) continue;
    const skin = skinVals[Math.floor(skinVals.length / 2)];
    const hair = Math.min(...sm.map(([, v]) => v));
    if (skin - hair < 35) continue; // not enough contrast (light hair, bald, hat)
    // Closer to the hair tone than the midpoint: the hairline is where hair is clearly present,
    // not where the forehead starts to shade (midpoint landed ~15px low on the demo face).
    const thr = hair + (skin - hair) * 0.35;
    const hit = sm.find(([t, v]) => t > len * 0.9 && v < thr);
    if (hit) hits.push(hit[0]);
  }
  if (hits.length < 2) return null;
  hits.sort((a, b) => a - b);
  const t = hits[Math.floor(hits.length / 2)];
  return { x: g.x + up.x * t, y: g.y + up.y * t };
}

// Hairline, method 2 (fallback): walk up until the hair class of the segmentation mask starts.
// Three columns (midline and ±15% of the eye distance), median of the hits.
async function findHairline(img, lm, W, H) {
  const byContrast = hairlineByContrast(img, lm, W, H);
  if (byContrast) return byContrast;
  try {
    const seg = await getSegmenter();
    const res = seg.segment(img);
    const mask = res.categoryMask;
    const mw = mask.width, mh = mask.height;
    const data = mask.getAsUint8Array();
    const at = (x, y) => {
      const mx = Math.round((x / W) * mw), my = Math.round((y / H) * mh);
      if (mx < 0 || my < 0 || mx >= mw || my >= mh) return -1;
      return data[my * mw + mx];
    };
    const g = { x: lm[9].x * W, y: lm[9].y * H }, top = { x: lm[10].x * W, y: lm[10].y * H };
    const len = Math.hypot(top.x - g.x, top.y - g.y);
    const up = { x: (top.x - g.x) / len, y: (top.y - g.y) / len };
    const side = { x: -up.y, y: up.x };
    const ipd = Math.hypot((lm[473].x - lm[468].x) * W, (lm[473].y - lm[468].y) * H);
    const hits = [];
    for (const k of [-0.15, 0, 0.15]) {
      const sx = g.x + side.x * ipd * k, sy = g.y + side.y * ipd * k;
      let run = 0;
      for (let t = len * 0.5; t < len * 2.6; t += 1) {
        const c = at(sx + up.x * t, sy + up.y * t);
        if (c === 1) { run++; if (run >= 4) { hits.push(t - 3); break; } } else run = 0;
      }
    }
    mask.close?.();
    if (hits.length < 2) return null;
    hits.sort((a, b) => a - b);
    const t = hits[Math.floor(hits.length / 2)];
    return { x: g.x + up.x * t, y: g.y + up.y * t };
  } catch (e) {
    console.warn("Hairline segmentation failed", e);
    return null;
  }
}

function loadImage(src) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => rej(new Error("Не удалось открыть фото"));
    img.src = src;
  });
}

async function analyze(src, exifFocal35 = null) {
  state.view = "frontal";
  hideInlineUpload();
  $("#home").hidden = true;
  $("#analysis").hidden = false;
  $("#result").hidden = true;
  setExportVisible(false);
  $("#error").hidden = true;
  $("#loading").hidden = false;
  state.exifFocal35 = exifFocal35;
  state.result = null;
  state.scores = null;
  state.miscCV = null;
  // Manual tiers on Misc / Angularity / Dimorphism are the user's own judgements: keep them.
  state.touched.clear();
  state.profileGuide = { active: false, step: 0, placed: new Set() };
  syncViewChrome();
  window.scrollTo({ top: 0 });
  try {
    await Promise.all([
      !state.sheet ? loadSheet().then((s) => { state.sheet = s; }) : null,
      !state.v2Sheet ? loadAynaV2Sheet().then((s) => { state.v2Sheet = s; }) : null,
    ].filter(Boolean));
    const img = await loadImage(src);
    const k = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    state.image = c; state.W = c.width; state.H = c.height;

    const lm = await getLandmarker();
    setLoading("Размечаю 478 точек лица…");
    await new Promise((r) => setTimeout(r, 30));
    const out = lm.detect(c);
    if (!out.faceLandmarks || !out.faceLandmarks.length) throw new Error("Лицо не найдено. Нужно фото анфас, где лицо видно целиком.");
    let best = 0, bestW = -1;
    out.faceLandmarks.forEach((f, i) => { const xs = f.map((p) => p.x); const w = Math.max(...xs) - Math.min(...xs); if (w > bestW) { bestW = w; best = i; } });
    state.landmarks = out.faceLandmarks[best];
    state.blend = out.faceBlendshapes?.[best]?.categories || null;
    state.multi = out.faceLandmarks.length > 1;
    state.pose = poseFromMatrix(out.facialTransformationMatrixes?.[best]?.data);

    setLoading("Ищу линию роста волос…");
    const hair = await findHairline(c, state.landmarks, state.W, state.H);
    state.hairAuto = !!hair;
    state.hairManual = false;
    state.P = extractPoints(state.landmarks, state.W, state.H, hair);
    state.P0 = clonePts(state.P);
    state.foreheadCut = foreheadCropped(state.landmarks, state.H, hair);
    state.active = "ESR";
    state.overlay = "lines";
    document.querySelectorAll("#overlay-toggle button").forEach((b) => b.classList.toggle("on", b.dataset.v === "lines"));

    $("#loading").hidden = true;
    $("#result").hidden = false;
    setExportVisible(true);
    syncViewChrome();
    setupStage();
    render();
    saveSession();
  } catch (err) {
    console.error(err);
    showError(err.message || "Что-то пошло не так при анализе.");
  }
}

async function analyzeProfile(src, exifFocal35 = null) {
  state.view = "profile";
  hideInlineUpload();
  $("#home").hidden = true;
  $("#analysis").hidden = false;
  $("#result").hidden = true;
  setExportVisible(false);
  $("#error").hidden = true;
  $("#loading").hidden = false;
  setLoading("Готовлю разметку профиля…");
  state.exifFocal35 = exifFocal35;
  state.result = null;
  state.scores = null;
  state.miscCV = null;
  // A new profile photo resets only the profile (and its ear marks), not the frontal pillars.
  delete state.v2ManualTiers.H_EAR_H;
  delete state.v2ManualTiers.H_EAR_INC;
  state.touched.clear();
  state.landmarks = null;
  state.blend = null;
  state.pose = null;
  state.multi = false;
  state.profileTiltDeg = 0;
  state.profileManualTiers = {};
  state.profileGuide = { active: true, step: 0, placed: new Set() };
  syncViewChrome();
  window.scrollTo({ top: 0 });
  try {
    await Promise.all([
      !state.profileSheet ? loadProfileSheet().then((s) => { state.profileSheet = s; }) : null,
      !state.v2Sheet ? loadAynaV2Sheet().then((s) => { state.v2Sheet = s; }) : null,
    ].filter(Boolean));
    const img = await loadImage(src);
    const k = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    state.image = c; state.W = c.width; state.H = c.height;

    state.P = defaultProfilePoints(state.W, state.H, state.profileFacing);
    state.P0 = clonePts(state.P);
    state.active = "GONIAL";
    state.overlay = "lines";
    document.querySelectorAll("#overlay-toggle button").forEach((b) => b.classList.toggle("on", b.dataset.v === "lines"));

    $("#loading").hidden = true;
    $("#result").hidden = false;
    setExportVisible(true);
    syncViewChrome();
    setupStage();
    render();
    saveSession();
  } catch (err) {
    console.error(err);
    showError(err.message || "Не удалось открыть фото профиля.");
  }
}

function setLoading(t) { $("#loading-text").textContent = t; }
function showError(msg) {
  hideInlineUpload();
  $("#home").hidden = true;
  $("#analysis").hidden = false;
  $("#loading").hidden = true;
  $("#result").hidden = true;
  setExportVisible(false);
  const e = $("#error"); e.textContent = msg; e.hidden = false;
}

// ---------- pose and framing ----------
// Facial transformation matrix (column-major 4×4, OpenGL coords: +X horizontal, +Y up, +Z toward viewer).
// The face's forward axis is column 2 (d[8..10] = [fx, fy, fz]): fy > 0 means chin tilted up
// ("запрокинута"), fy < 0 means chin tilted down ("опущена").
function poseFromMatrix(d) {
  if (!d || d.length < 16) return null;
  const fx = d[8], fy = d[9], fz = d[10];
  return {
    yaw: (Math.atan2(fx, fz) * 180) / Math.PI,
    pitch: (Math.atan2(fy, Math.hypot(fx, fz)) * 180) / Math.PI,
  };
}

// Forehead cut off by the frame: no hairline found and the estimated hairline is above the photo.
function foreheadCropped(lm, H, hair) {
  if (hair) return hair.y < 3;
  const top = lm[10].y * H, g = lm[9].y * H;
  return top - (g - top) * 0.6 < 2;
}

// ---------- stage, canvas, handles ----------
const canvas = $("#canvas");
const ctx = canvas.getContext("2d");
const loupe = document.createElement("canvas");
loupe.className = "loupe"; loupe.width = 240; loupe.height = 240; loupe.hidden = true;
const lctx = loupe.getContext("2d");

function setupStage() {
  canvas.width = state.W; canvas.height = state.H;
  if (!loupe.isConnected) $("#stage").appendChild(loupe);
  $("#list-spacer").style.height = "0px";
  fitStage();
  setZoom(1, 0, 0);
  buildHandles();
}

// ---------- zoom & pan ----------
// The canvas and the handles live in #zoom-layer, which is scaled with a CSS transform. Handles
// are counter-scaled so they stay small; lines are redrawn thinner so they stay crisp.
const zoom = { z: 1, tx: 0, ty: 0 };
const zoomLayer = $("#zoom-layer");
const ZMAX = 6;
function setZoom(z, tx, ty) {
  const st = $("#stage"), w = st.clientWidth, h = st.clientHeight;
  z = Math.max(1, Math.min(ZMAX, z));
  zoom.z = z;
  zoom.tx = Math.min(0, Math.max(w - w * z, tx));
  zoom.ty = Math.min(0, Math.max(h - h * z, ty));
  zoomLayer.style.transform = z === 1 ? "" : `translate(${zoom.tx}px, ${zoom.ty}px) scale(${z})`;
  zoomLayer.style.setProperty("--iz", String(1 / z));
  st.classList.toggle("zoomed", z > 1);
  $("#zoom-reset").hidden = z === 1;
  if (state.result) draw();
}
// Zoom by a factor keeping the point (cx, cy) — stage coordinates — under the cursor/fingers.
function zoomAt(f, cx, cy) {
  const nz = Math.max(1, Math.min(ZMAX, zoom.z * f)), k = nz / zoom.z;
  setZoom(nz, cx - (cx - zoom.tx) * k, cy - (cy - zoom.ty) * k);
}
const stageEl = $("#stage");
const stagePt = (e) => { const r = stageEl.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
const stageMid = () => ({ x: stageEl.clientWidth / 2, y: stageEl.clientHeight / 2 });
$("#zoom-in").addEventListener("click", () => { const c = stageMid(); zoomAt(1.6, c.x, c.y); });
$("#zoom-out").addEventListener("click", () => { const c = stageMid(); zoomAt(1 / 1.6, c.x, c.y); });
$("#zoom-reset").addEventListener("click", () => setZoom(1, 0, 0));
// Wheel: Ctrl+wheel / trackpad pinch always zooms; plain wheel zooms only once already zoomed in
// (so the page still scrolls normally over an un-zoomed photo).
stageEl.addEventListener("wheel", (e) => {
  if (!e.ctrlKey && zoom.z === 1) return;
  e.preventDefault();
  const p = stagePt(e);
  zoomAt(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.002)), p.x, p.y);
}, { passive: false });
stageEl.addEventListener("dblclick", (e) => {
  if (e.target.closest(".handle, .zoom-ctl")) return;
  const p = stagePt(e);
  if (zoom.z > 1) setZoom(1, 0, 0); else zoomAt(2.5, p.x, p.y);
});
// Pan with one pointer (when zoomed), pinch with two.
const ptrs = new Map();
let gesture = null;
stageEl.addEventListener("pointerdown", (e) => {
  if (e.target.closest(".handle, .zoom-ctl")) return;
  const p = stagePt(e);
  ptrs.set(e.pointerId, p);
  const placing = state.view === "profile" && state.profileGuide.active;
  if (ptrs.size === 1 && zoom.z === 1 && e.pointerType !== "touch" && !placing) return;
  try { stageEl.setPointerCapture(e.pointerId); } catch {}
  const [a, b] = [...ptrs.values()];
  gesture = b
    ? { pinch: true, moved: true, d: Math.hypot(a.x - b.x, a.y - b.y), m: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } }
    : { pinch: false, last: a, down: p, moved: false };
});
stageEl.addEventListener("pointermove", (e) => {
  if (!ptrs.has(e.pointerId) || !gesture) return;
  const p = stagePt(e);
  ptrs.set(e.pointerId, p);
  const [a, b] = [...ptrs.values()];
  if (gesture.pinch && b) {
    gesture.moved = true;
    const d = Math.hypot(a.x - b.x, a.y - b.y), m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    zoom.tx += m.x - gesture.m.x; zoom.ty += m.y - gesture.m.y;
    zoomAt(d / gesture.d, m.x, m.y);
    gesture.d = d; gesture.m = m;
  } else if (!gesture.pinch) {
    if (gesture.down && Math.hypot(a.x - gesture.down.x, a.y - gesture.down.y) > 5) gesture.moved = true;
    if (zoom.z > 1) {
      stageEl.classList.add("panning");
      setZoom(zoom.z, zoom.tx + a.x - gesture.last.x, zoom.ty + a.y - gesture.last.y);
      gesture.last = a;
    }
  }
});
const endPtr = (e) => {
  const wasTap = gesture && !gesture.pinch && !gesture.moved && ptrs.size === 1 && e.type === "pointerup";
  ptrs.delete(e.pointerId);
  stageEl.classList.remove("panning");
  const [a] = [...ptrs.values()];
  gesture = a ? { pinch: false, last: a, moved: true } : null;
  if (wasTap && state.view === "profile" && state.profileGuide.active) {
    const r = canvas.getBoundingClientRect();
    if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) {
      const x = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * state.W;
      const y = Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)) * state.H;
      const pt = PROFILE_POINTS[state.profileGuide.step];
      state.P[pt.key] = { x, y };
      state.profileGuide.placed.add(pt.key);
      state.touched.add(pt.key);
      advanceGuideStep();
      placeHandles();
      render();
    }
  }
};
["pointerup", "pointercancel"].forEach((t) => stageEl.addEventListener(t, endPtr));

// Size the photo so it fits both the column width and the max-height from CSS (no distortion).
function fitStage() {
  if (!state.W) return;
  const stage = $("#stage"), box = $("#stage-box");
  stage.style.width = "";
  const cs = getComputedStyle(box);
  const avail = box.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const mh = parseFloat(getComputedStyle(canvas).maxHeight);
  const w = Math.floor(Math.min(avail, Number.isFinite(mh) ? (mh * state.W) / state.H : avail));
  stage.style.width = `${w}px`;
  document.documentElement.style.setProperty("--box-h", `${box.offsetHeight}px`);
  if (zoom.z > 1) setZoom(zoom.z, zoom.tx, zoom.ty); // re-clamp to the new size
}

// Handles only for the points the active metric uses (or all 20 landmarks during profile guide).
function buildHandles() {
  const stage = zoomLayer;
  stage.querySelectorAll(".handle").forEach((h) => h.remove());
  if (state.view === "misc" || state.view === "angularity" || state.view === "dimorphism" || state.view === "overall") return;
  if (state.view === "profile") {
    if (state.overlay !== "lines" && state.overlay !== "mesh") return;
    const guideOn = state.profileGuide.active;
    const m = PROFILE_METRICS.find((x) => x.code === state.active);
    let keys = guideOn
      ? PROFILE_POINTS.map((p) => p.key)
      : (m && !m.na ? profileEditableKeys(m, state.profileAlign) : []);
    if (!guideOn && (state.active === "H_EAR_H" || state.active === "H_EAR_INC")) {
      keys = ["earTop", "earBot", "glabella", "subnasale"];
    }
    const activeGuideKey = guideOn ? PROFILE_POINTS[state.profileGuide.step]?.key : null;
    for (const key of keys) {
      const h = document.createElement("div");
      h.className = "handle" + (key === activeGuideKey ? " guide-active" : "");
      h.dataset.key = key;
      h.dataset.label = PROFILE_POINT_RU[key] || key;
      h.setAttribute("aria-label", `${PROFILE_POINT_RU[key] || key} — можно перетащить`);
      stage.appendChild(h);
      dragify(h, key);
    }
    placeHandles();
    return;
  }
  const m = METRICS.find((x) => x.code === state.active);
  if (!m || m.na || state.overlay !== "lines") return;
  for (const key of editableKeys(m, state.P)) {
    const h = document.createElement("div");
    h.className = "handle"; h.dataset.key = key;
    h.dataset.label = handleLabel(key);
    h.setAttribute("aria-label", `${POINT_RU[key] || key} — можно перетащить`);
    stage.appendChild(h);
    dragify(h, key);
  }
  placeHandles();
}

function handleLabel(key) {
  const name = POINT_RU[key] || key;
  if (key !== "trichion") return name;
  return name + (state.hairManual ? " · вручную" : state.hairAuto ? " · найдена авто" : " · оценка");
}

function placeHandles() {
  document.querySelectorAll("#stage .handle").forEach((h) => {
    const p = state.P?.[h.dataset.key];
    if (!p) return;
    h.style.left = `${(p.x / state.W) * 100}%`;
    h.style.top = `${(p.y / state.H) * 100}%`;
  });
}

// Magnifier above the finger/cursor while dragging, so small zones (eyelids, lips) can be hit.
function showLoupe(p) {
  if (!p) { loupe.hidden = true; return; }
  const r = canvas.getBoundingClientRect();
  const k = state.W / r.width;
  // Magnify relative to what is on screen; when the photo is already zoomed in, the loupe adds
  // less (and is skipped past ~2.3×, where it would only show blurry pixels).
  const mag = LOUPE_ZOOM / zoom.z;
  if (mag < 1.3) { loupe.hidden = true; return; }
  const css = 120, src = (css / mag) * k;
  lctx.clearRect(0, 0, 240, 240);
  lctx.drawImage(canvas, p.x - src / 2, p.y - src / 2, src, src, 0, 0, 240, 240);
  lctx.strokeStyle = "#facc15"; lctx.lineWidth = 2;
  lctx.beginPath(); lctx.moveTo(120, 96); lctx.lineTo(120, 110); lctx.moveTo(120, 130); lctx.lineTo(120, 144);
  lctx.moveTo(96, 120); lctx.lineTo(110, 120); lctx.moveTo(130, 120); lctx.lineTo(144, 120); lctx.stroke();
  lctx.fillStyle = "#facc15"; lctx.beginPath(); lctx.arc(120, 120, 4, 0, 7); lctx.fill(); // the point itself
  // position in stage coordinates (the photo may be zoomed and shifted)
  const sr = stageEl.getBoundingClientRect();
  const sx = r.left - sr.left + p.x / k, sy = r.top - sr.top + p.y / k;
  let top = sy - css - 28;
  if (top < 4) top = sy + 28;
  loupe.style.left = `${Math.max(4, Math.min(sr.width - css - 4, sx - css / 2))}px`;
  loupe.style.top = `${Math.min(top, sr.height - css - 4)}px`;
  loupe.hidden = false;
}

let raf = 0;
function dragify(h, key) {
  h.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    const id = e.pointerId;
    try { h.setPointerCapture(id); } catch { /* window listeners below still track the pointer */ }
    h.classList.add("dragging");
    showLoupe(state.P[key]);
    const move = (ev) => {
      if (ev.pointerId !== id) return;
      const r = canvas.getBoundingClientRect();
      const x = Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)) * state.W;
      const y = Math.max(0, Math.min(1, (ev.clientY - r.top) / r.height)) * state.H;
      state.P[key] = { x, y };
      state.touched.add(key);
      if (state.view === "profile") state.profileGuide.placed.add(key);
      if (state.view === "frontal") { state.miscCV = null; if (state.sessions.frontal) state.sessions.frontal.miscCV = null; }
      if (key === "trichion" && !state.hairManual) { state.hairManual = true; h.dataset.label = handleLabel(key); }
      placeHandles();
      if (!raf) raf = requestAnimationFrame(() => { raf = 0; render(); showLoupe(state.P[key]); });
    };
    const end = (ev) => {
      if (ev.pointerId !== id) return;
      h.classList.remove("dragging");
      loupe.hidden = true;
      window.removeEventListener("pointermove", move);
      ["pointerup", "pointercancel"].forEach((t) => window.removeEventListener(t, end));
    };
    window.addEventListener("pointermove", move);
    ["pointerup", "pointercancel"].forEach((t) => window.addEventListener(t, end));
  });
}

// ---------- drawing ----------
let K = 1; // canvas px per css px

// Video style (only while a video is being made): thin white lines, no dimming, and instead of
// label pills just small numbers, like short-form face-analysis edits.
const isVideoStyle = () => !!state.videoStyle;
const vcol = (c) => (isVideoStyle() ? "rgba(255,255,255,.9)" : c);
function dimPhoto(a) {
  if (isVideoStyle()) return;
  ctx.fillStyle = `rgba(10,10,14,${a})`;
  ctx.fillRect(0, 0, state.W, state.H);
}
function videoLabel(text, x, y) {
  // "A", "B 7.6°", "∠89.8°" -> only the number part; bare letters are dropped.
  const num = String(text).replace(/^[A-D∠]\s*/, "").trim();
  if (!num || !/\d/.test(num)) return;
  const k = K;
  ctx.save();
  ctx.font = `500 ${9 * k}px Manrope, sans-serif`;
  ctx.fillStyle = "rgba(255,255,255,.92)";
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.shadowColor = "rgba(0,0,0,.6)"; ctx.shadowBlur = 3 * k;
  ctx.fillText(num, Math.max(10 * k, Math.min(state.W - 10 * k, x)), Math.max(8 * k, Math.min(state.H - 8 * k, y)));
  ctx.restore();
}

function pill(text, x, y, color) {
  if (isVideoStyle()) return videoLabel(text, x, y);
  const k = K;
  ctx.font = `600 ${11 * k}px Manrope, sans-serif`;
  const w = ctx.measureText(text).width + 10 * k, h = 17 * k;
  // keep the label inside the photo
  x = Math.max(w / 2 + 2 * k, Math.min(state.W - w / 2 - 2 * k, x));
  y = Math.max(h / 2 + 2 * k, Math.min(state.H - h / 2 - 2 * k, y));
  ctx.fillStyle = "rgba(24,24,27,.82)";
  ctx.beginPath(); ctx.roundRect(x - w / 2, y - h / 2, w, h, h / 2); ctx.fill();
  ctx.fillStyle = color; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(text, x, y + 0.5 * k);
}

function dot(p, color) { ctx.fillStyle = vcol(color); ctx.beginPath(); ctx.arc(p.x, p.y, (isVideoStyle() ? 1.2 : 1.6) * K, 0, 7); ctx.fill(); }

function line(p, q, color, dash) {
  ctx.strokeStyle = vcol(color); ctx.lineWidth = (isVideoStyle() ? 0.9 : 1.2) * K; ctx.setLineDash(dash ? [4 * K, 4 * K] : []);
  ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke(); ctx.setLineDash([]);
}

const isSideKey = (k) => /[AB]$/.test(k) && k in POINT_RU;

function drawAngleArc(v, a, b, color, text) {
  const k = K;
  dot(v, color); dot(a, color); dot(b, color);
  const a1 = Math.atan2(a.y - v.y, a.x - v.x), a2 = Math.atan2(b.y - v.y, b.x - v.x);
  let start = a1, end = a2;
  if (((end - start + 2 * Math.PI) % (2 * Math.PI)) > Math.PI) [start, end] = [end, start];
  const r = 26 * k;
  ctx.strokeStyle = vcol(color); ctx.lineWidth = 1.4 * k; ctx.beginPath(); ctx.arc(v.x, v.y, r, start, end); ctx.stroke();
  const midA = start + (((end - start + 2 * Math.PI) % (2 * Math.PI)) / 2);
  pill(text, v.x + Math.cos(midA) * (r + 22 * k), v.y + Math.sin(midA) * (r + 22 * k), color);
}

function drawProfile() {
  const k = K, { W, H } = state;
  const res = state.result || {};
  const { Q, unrot, dir } = res;
  if (state.overlay === "mesh") {
    dimPhoto(.14);
    line(state.P.fhPorion, state.P.fhOrbitale, "rgba(125,211,252,.75)", true);
    if (Q?.gonionApex) {
      const uApex = unrot(Q.gonionApex);
      line(state.P.tragus, uApex, "rgba(255,255,255,.55)", true);
      line(uApex, state.P.menton, "rgba(255,255,255,.55)", true);
      dot(uApex, "#fda4af");
    }
    for (let i = 1; i < PROFILE_CONTOUR.length; i++) {
      line(state.P[PROFILE_CONTOUR[i - 1]], state.P[PROFILE_CONTOUR[i]], "rgba(255,255,255,.82)", false);
    }
    for (const pt of PROFILE_POINTS) dot(state.P[pt.key], "#facc15");
    return;
  }

  if (state.active === "H_EAR_H" && Q?.earTop && Q?.earBot) {
    dimPhoto(.18);
    const spanX = Math.max(80 * k, Math.abs(Q.glabella.x - Q.earTop.x) * 1.15);
    line(unrot({ x: Q.earTop.x - dir * 18 * k, y: Q.glabella.y }), unrot({ x: Q.earTop.x + dir * spanX, y: Q.glabella.y }), "rgba(125,211,252,.6)", true);
    line(unrot({ x: Q.earBot.x - dir * 18 * k, y: Q.subnasale.y }), unrot({ x: Q.earBot.x + dir * spanX, y: Q.subnasale.y }), "rgba(252,211,77,.6)", true);
    line(unrot(Q.earTop), unrot(Q.earBot), "#86efac");
    dot(unrot(Q.earTop), "#86efac"); dot(unrot(Q.earBot), "#86efac");
    dot(unrot(Q.glabella), "#7dd3fc"); dot(unrot(Q.subnasale), "#fcd34d");
    pill("Ухо", unrot(Q.earTop).x - dir * 16 * k, (unrot(Q.earTop).y + unrot(Q.earBot).y) / 2, "#86efac");
    return;
  }
  if (state.active === "H_EAR_INC" && Q?.earTop && Q?.earBot) {
    dimPhoto(.18);
    const eTop = Q.earTop, eBot = Q.earBot;
    const vRef = { x: eBot.x, y: eTop.y };
    line(unrot(eBot), unrot(vRef), "rgba(255,255,255,.65)", true);
    line(unrot(eBot), unrot(eTop), "#fda4af");
    drawAngleArc(unrot(eBot), unrot(vRef), unrot(eTop), "#fda4af", `${Number(res.values?.EAR_INCLINATION ?? 0).toFixed(1)}°`);
    return;
  }

  const m = PROFILE_METRICS.find((x) => x.code === state.active);
  if (!m || m.na) return;
  if (!Q?.fhPorion || !Q?.fhOrbitale) return;
  const vals = res.partVals[m.code];
  dimPhoto(.18);
  // Active leveled horizon reference line across the face.
  const hY = state.profileAlign === "fh" ? Q.fhPorion.y : Q.fhPorion.y;
  const span = Math.max(W * 0.35, Math.abs(Q.pronasale.x - Q.fhPorion.x) * 1.15);
  line(unrot({ x: Q.fhPorion.x - dir * 30 * k, y: hY }), unrot({ x: Q.fhPorion.x + dir * span, y: hY }), "rgba(125,211,252,.38)", true);

  m.parts.forEach((part, pi) => {
    const color = COLORS[part.label] || "#fff";
    const g = profilePartGeometry(part, Q, unrot, dir);
    if (!g) return;
    if (g.type === "line") {
      line(g.p, g.q, color);
      dot(g.p, color); dot(g.q, color);
      if (g.leaderFrom && g.leaderTo) { line(g.leaderFrom, g.leaderTo, color + "88", true); dot(g.leaderFrom, color); }
      pill(part.label, (g.p.x + g.q.x) / 2 + (pi % 2 === 0 ? -14 : 14) * k, (g.p.y + g.q.y) / 2, color);
    } else if (g.type === "proj") {
      if (g.refFrom && g.refTo) line(g.refFrom, g.refTo, color + "77", true);
      line(g.p, g.q, color);
      dot(g.p, color); dot(g.q, color);
      pill(part.label, (g.p.x + g.q.x) / 2 + (pi % 2 === 0 ? -12 : 12) * k, (g.p.y + g.q.y) / 2, color);
    } else if (g.type === "dashed") {
      line(g.p, g.q, "rgba(255,255,255,.55)", true);
    } else if (g.type === "angle") {
      line(g.v, g.a, g.dashedA ? "rgba(255,255,255,.65)" : color, !!g.dashedA);
      line(g.v, g.b, color);
      drawAngleArc(g.v, g.a, g.b, color, `${part.label} ${Number(vals[pi]).toFixed(1)}°`);
    } else if (g.type === "lip_line") {
      line(g.p, g.q, color);
      dot(g.p, color); dot(g.q, color);
      for (const d of g.drops) {
        line(d.lip, d.foot, "#fcd34d");
        dot(d.lip, "#fcd34d"); dot(d.foot, "#fcd34d");
      }
      pill(part.label, (g.p.x + g.q.x) / 2 - dir * 18 * k, (g.p.y + g.q.y) / 2, color);
    }
  });
}

function drawPillarOverlay() {
  const k = K, { W, H } = state;
  if (!state.P || !state.landmarks) return;
  const P = state.P;
  if (state.overlay === "mesh") {
    ctx.fillStyle = "rgba(255,255,255,.7)";
    for (const l of state.landmarks) { ctx.beginPath(); ctx.arc(l.x * W, l.y * H, 1.1 * k, 0, 7); ctx.fill(); }
    return;
  }
  dimPhoto(.18);
  if (state.view === "misc") {
    const midX = (P.pupilA.x + P.pupilB.x) / 2;
    const act = state.active;
    if (act === "S_EYE_CT" || act === "S_EYE_EAR" || act === "M2_LID_EXPOSURE" || act === "M2_SCLERA_LIMBAL" || act === "M2_EYE_DIM") {
      line(P.innerA, P.outerA, "#7dd3fc"); line(P.innerB, P.outerB, "#7dd3fc");
      line(P.topA, P.botA, "#86efac"); line(P.topB, P.botB, "#86efac");
      return;
    }
    if (act === "S_EYE_BT" || act === "M2_BROWS") {
      line(P.browHeadA, P.browPeakA, "#fda4af"); line(P.browHeadB, P.browPeakB, "#fda4af");
      return;
    }
    if (act === "S_EYE_MCA" || act === "M2_MCD_MCS") {
      line(P.innerA, P.mcaA, "#fcd34d"); line(P.innerB, P.mcaB, "#fcd34d");
      dot(P.mcaA, "#fcd34d"); dot(P.mcaB, "#fcd34d");
      return;
    }
    if (act === "M2_SYM_DORSUM") {
      line({ x: midX, y: P.glabella.y - 12 }, { x: midX, y: P.subnasale.y + 12 }, "rgba(125,211,252,.65)", true);
      const vg = state.miscCV?.v2?.guides;
      if (vg?.radixImgA && vg?.radixImgB) line(vg.radixImgA, vg.radixImgB, "#fcd34d");
      if (vg?.dorsumImgA && vg?.dorsumImgB) line(vg.dorsumImgA, vg.dorsumImgB, "#86efac");
      dot(P.nasion, "#fff"); dot(P.noseTip, "#fff");
      return;
    }
    line({ x: midX, y: Math.max(12, (P.trichion?.y ?? P.glabella.y - 60) - 10) }, { x: midX, y: Math.min(H - 12, P.menton.y + 12) }, "rgba(125,211,252,.55)", true);
    line(P.alarA, P.alarB, "#fcd34d");
    line(P.mouthA, P.mouthB, "#fda4af");
    const g = state.miscCV?.guides;
    if (g) {
      for (const pt of [g.cheekLCtr, g.cheekRCtr, g.fCenter, g.lipCenter].filter(Boolean)) {
        ctx.strokeStyle = vcol("#86efac"); ctx.lineWidth = 1.4 * k;
        ctx.beginPath(); ctx.arc(pt.x, pt.y, 12 * k, 0, 7); ctx.stroke();
      }
    }
    return;
  }
  if (state.view === "angularity") {
    line(P.zygA, P.zygB, "#7dd3fc");
    line(P.gonA, P.gonB, "#fcd34d");
    line(P.gonA, P.chinCornerA, "#ffffff"); line(P.chinCornerA, P.menton, "#ffffff");
    line(P.gonB, P.chinCornerB, "#ffffff"); line(P.chinCornerB, P.menton, "#ffffff");
    dot(P.zygA, "#7dd3fc"); dot(P.zygB, "#7dd3fc"); dot(P.gonA, "#fcd34d"); dot(P.gonB, "#fcd34d"); dot(P.menton, "#fff");
    return;
  }
  if (state.view === "dimorphism") {
    if (state.active === "D2_FACIAL_IDX") {
      const pMid = { x: (P.pupilA.x + P.pupilB.x) / 2, y: (P.pupilA.y + P.pupilB.y) / 2 };
      line(pMid, P.menton, "#86efac");
      line(P.zygA, P.zygB, "#7dd3fc");
      dot(pMid, "#86efac"); dot(P.menton, "#fff");
      return;
    }
    if (state.active === "D2_NECK_ZYG") {
      line(P.zygA, P.zygB, "#7dd3fc");
      if (P.neckA && P.neckB) line(P.neckA, P.neckB, "#86efac");
      return;
    }
    if (state.active === "D2_RADIX") {
      line(P.pupilA, P.pupilB, "rgba(125,211,252,.65)", true);
      dot(P.nasion, "#fcd34d");
      const vg = state.miscCV?.v2?.guides;
      if (vg?.radixImgA && vg?.radixImgB) line(vg.radixImgA, vg.radixImgB, "#86efac");
      return;
    }
    line(P.templeA, P.templeB, "rgba(196,181,253,.8)");
    line(P.zygA, P.zygB, "#7dd3fc");
    line(P.gonA, P.gonB, "#fcd34d");
    line(P.innerA, P.outerA, "#86efac"); line(P.innerB, P.outerB, "#86efac");
    line(P.browMedA, P.browPeakA, "#fda4af"); line(P.browMedB, P.browPeakB, "#fda4af");
    if (P.neckA && P.neckB) line(P.neckA, P.neckB, "rgba(255,255,255,.8)");
  }
}

function draw() {
  if (state.view === "overall") return;
  if (!state.image || !state.W || !state.H) return;
  const { W, H } = state;
  ctx.clearRect(0, 0, W, H);
  ctx.drawImage(state.image, 0, 0);
  if (state.overlay === "none") return;
  K = W / Math.max(1, canvas.clientWidth * zoom.z); // thinner lines when zoomed in
  const k = K;
  ctx.lineCap = "round";

  if (state.view === "profile") { if (state.result) return drawProfile(); return; }
  if (state.view === "misc" || state.view === "angularity" || state.view === "dimorphism") return drawPillarOverlay();
  if (!state.result) return;

  if (state.overlay === "mesh") {
    ctx.fillStyle = "rgba(255,255,255,.7)";
    for (const l of state.landmarks) { ctx.beginPath(); ctx.arc(l.x * W, l.y * H, 1.1 * k, 0, 7); ctx.fill(); }
    return;
  }

  if (state.active?.startsWith("H_") && state.P) {
    const P = state.P;
    const vg = state.miscCV?.v2?.guides || {};
    dimPhoto(.18);
    if (state.active === "H_BROW_LEN") {
      if (vg.browTailImgA && vg.browTailImgB) {
        line(vg.browTailImgA, vg.browTailImgB, "#86efac");
        dot(vg.browTailImgA, "#86efac"); dot(vg.browTailImgB, "#86efac");
      }
      line(P.zygA, P.zygB, "#7dd3fc"); dot(P.zygA, "#7dd3fc"); dot(P.zygB, "#7dd3fc");
    } else if (state.active === "H_IRIS_PFL") {
      line(P.innerA, P.outerA, "#7dd3fc"); line(P.innerB, P.outerB, "#7dd3fc");
      for (const [pt, rad] of [[P.pupilA, vg.rIrisA], [P.pupilB, vg.rIrisB]]) {
        if (pt && rad) {
          ctx.strokeStyle = vcol("#fcd34d"); ctx.lineWidth = 1.3 * k;
          ctx.beginPath(); ctx.arc(pt.x, pt.y, rad, 0, 7); ctx.stroke();
        }
      }
    } else if (state.active === "H_DORSUM_W") {
      if (vg.dorsumImgA && vg.dorsumImgB) {
        line(vg.dorsumImgA, vg.dorsumImgB, "#86efac");
        dot(vg.dorsumImgA, "#86efac"); dot(vg.dorsumImgB, "#86efac");
      }
      line(P.innerA, P.innerB, "#7dd3fc");
    } else if (state.active === "H_RADIX_W") {
      if (vg.radixImgA && vg.radixImgB) {
        line(vg.radixImgA, vg.radixImgB, "#fda4af");
        dot(vg.radixImgA, "#fda4af"); dot(vg.radixImgB, "#fda4af");
      }
      line(P.innerA, P.innerB, "#7dd3fc");
    } else if (state.active === "H_CRANIAL_W") {
      if (vg.cranImgA && vg.cranImgB) {
        line(vg.cranImgA, vg.cranImgB, "#c4b5fd");
        dot(vg.cranImgA, "#c4b5fd"); dot(vg.cranImgB, "#c4b5fd");
      }
      line(P.zygA, P.zygB, "#7dd3fc");
    }
    return;
  }

  const m = METRICS.find((x) => x.code === state.active);
  if (!m || m.na) return;
  const { Q, unrot } = state.result || {};
  if (!Q?.zygA || !Q?.zygB) return;
  const faceW = Math.abs(Q.zygB.x - Q.zygA.x);
  const vals = state.result.partVals[m.code];
  const sideSeen = {}, sharedRulers = [];
  // Dim the photo slightly so the lines read clearly.
  dimPhoto(.18);
  m.parts.forEach((part, pi) => {
    const color = COLORS[part.label] || "#fff";
    const sk = part.kind === "v" ? [part.a, part.b].find(isSideKey) : null;
    let offset = 0, lblSgn = null;
    if (part.kind === "v" && !sk) {
      // Shared (midline) rulers: stay on the midline unless they overlap an earlier one vertically.
      const y1 = Math.min(Q[part.a].y, Q[part.b].y), y2 = Math.max(Q[part.a].y, Q[part.b].y);
      offset = [0, 0.08, -0.08, 0.16, -0.16, 0.24].map((f) => f * faceW).find((o) =>
        !sharedRulers.some((r) => Math.abs(r.o - o) < 0.04 * faceW && r.y1 < y2 - 2 * k && y1 < r.y2 - 2 * k)) ?? 0;
      sharedRulers.push({ o: offset, y1, y2 });
    }
    else if (sk) { // second ruler on the same eye: nudge it outward so the two don't overlap
      const side = sk.slice(-1), out = side === "A" ? -1 : 1;
      if (sideSeen[side]) offset = out * 9 * k;
      lblSgn = sideSeen[side] ? out : -out; // first ruler labelled inward, second outward
      sideSeen[side] = true;
    }
    const g = partGeometry(part, Q, unrot, offset);
    if (!g) return;
    const sgn = pi % 2 === 0 ? -1 : 1;
    if (part.kind === "tilt") {
      // the eye/brow line, plus a dashed horizontal from its inner point for reference
      const a = Q[part.a], b = Q[part.b];
      line(unrot(a), unrot({ x: b.x, y: a.y }), "rgba(255,255,255,.55)", true);
      line(g.p, g.q, color); dot(g.p, color); dot(g.q, color);
      const out = b.x > a.x ? 1 : -1;
      const lp = unrot({ x: b.x + out * 30 * k, y: b.y - 6 * k });
      pill(`${part.label} ${vals[pi].toFixed(1)}°`, lp.x, lp.y, color);
    } else if (g.type === "line" || g.type === "vline") {
      line(g.p, g.q, color);
      if (g.type === "vline") { // ruler ticks, perpendicular to the line
        const len = Math.hypot(g.q.x - g.p.x, g.q.y - g.p.y) || 1;
        const nx = -(g.q.y - g.p.y) / len, ny = (g.q.x - g.p.x) / len, t = 6 * k;
        for (const p of [g.p, g.q]) line({ x: p.x - nx * t, y: p.y - ny * t }, { x: p.x + nx * t, y: p.y + ny * t }, color);
        // A ruler drawn away from its point: dashed leader from the ruler end to the real point,
        // so it's clear what is measured.
        for (const [key, end] of [[part.a, g.p], [part.b, g.q]]) {
          const real = unrot(Q[key]);
          if (Math.hypot(real.x - end.x, real.y - end.y) > 6 * k) { line(end, real, color + "99", true); dot(real, color); }
        }
        pill(part.label, (g.p.x + g.q.x) / 2 + (lblSgn ?? sgn) * 14 * k, (g.p.y + g.q.y) / 2, color);
      } else {
        dot(g.p, color); dot(g.q, color);
        // Label just past one END of the line, not in the middle (the middle is where midline points
        // like the top of the lip sit). One-sided parts go to their own side; shared ones alternate.
        const side = isSideKey(part.a) && isSideKey(part.b) ? part.a.slice(-1) : null;
        const leftEnd = g.p.x <= g.q.x ? g.p : g.q, rightEnd = g.p.x <= g.q.x ? g.q : g.p;
        const goLeft = side ? side === "A" : pi % 2 === 0;
        const e = goLeft ? leftEnd : rightEnd;
        pill(part.label, e.x + (goLeft ? -1 : 1) * 15 * k, e.y, color);
      }
    } else if (g.type === "angle") {
      line(g.v, g.a, color); line(g.v, g.b, color);
      dot(g.v, color); dot(g.a, color); dot(g.b, color);
      const a1 = Math.atan2(g.a.y - g.v.y, g.a.x - g.v.x), a2 = Math.atan2(g.b.y - g.v.y, g.b.x - g.v.x);
      let start = a1, end = a2;
      if (((end - start + 2 * Math.PI) % (2 * Math.PI)) > Math.PI) [start, end] = [end, start];
      const r = 26 * k;
      ctx.strokeStyle = vcol(color); ctx.lineWidth = 1.4 * k; ctx.beginPath(); ctx.arc(g.v.x, g.v.y, r, start, end); ctx.stroke();
      const midA = start + (((end - start + 2 * Math.PI) % (2 * Math.PI)) / 2);
      pill(`${part.label} ${vals[pi].toFixed(1)}°`, g.v.x + Math.cos(midA) * (r + 22 * k), g.v.y + Math.sin(midA) * (r + 22 * k), color);
    }
  });
}

window.addEventListener("resize", () => { if (state.result) { fitStage(); draw(); } });

function renderAlignStatus() {
  if (state.view !== "profile" || !state.result) return;
  const { rawFhDeg, tiltDeg, appliedDeg } = state.result;
  const fmt = (x) => `${x >= 0 ? "+" : ""}${x.toFixed(1)}°`;
  $("#align-val").textContent = state.profileAlign === "fh"
    ? `FH ${fmt(rawFhDeg)}${tiltDeg ? ` + руч. ${fmt(tiltDeg)} = ${fmt(appliedDeg)}` : ""}`
    : `NHP · руч. ${fmt(tiltDeg)} (FH ${fmt(rawFhDeg)})`;
}

// ---------- report ----------
function currentV2PillarKey() {
  if (state.view === "misc") return "features";
  if (state.view === "angularity") return "angularity";
  if (state.view === "dimorphism") return "dimorphism";
  return null;
}

function computeAllPillarsSummary() {
  const fSess = state.sessions.frontal;
  const pSess = state.sessions.profile;
  const fv = fSess?.result?.values || (state.view === "frontal" ? state.result?.values : null);
  const pv = pSess?.result?.values || (state.view === "profile" ? state.result?.values : null);
  const cv = getFrontalCV();

  const frontScores = fv && state.sheet ? scoreAll(fv, state.sheet, state.mode, state.norm) : fSess?.scores || null;
  const profileScores = pv && state.profileSheet ? scoreProfileAll(pv, state.profileSheet, state.mode, state.gender, state.profileManualTiers) : pSess?.scores || null;
  const miscScores = state.miscSheet ? scoreMiscAll(cv, state.miscSheet, { norm: state.norm, gender: state.gender, mode: state.mode, manualTiers: state.miscManualTiers }) : null;
  const angScores = state.pillarsSheet ? scoreAngularityAll(cv, fv, pv, state.pillarsSheet, { mode: state.mode, manualTiers: state.angManualTiers }) : null;
  const dimoScores = state.pillarsSheet ? scoreDimorphismAll(cv, fv, pv, state.pillarsSheet, { gender: state.gender, variant: state.dimoVariant, mode: state.mode, manualTiers: state.dimoManualTiers }) : null;

  const front10 = frontScores ? frontScores.total / 10 : null;
  const profile10 = profileScores ? profileScores.total / 10 : null;
  const autoPillars = {
    harmony: (front10 != null && profile10 != null) ? 0.6 * front10 + 0.4 * profile10 : (front10 ?? profile10 ?? null),
    features: miscScores && miscScores.ratedCount > 0 ? miscScores.score10 : null,
    angularity: angScores && angScores.ratedCount > 0 ? angScores.score10 : null,
    dimorphism: dimoScores && dimoScores.ratedCount > 0 ? dimoScores.score10 : null,
  };
  const effective = {
    front10: state.overallManual.harmony != null ? null : front10,
    profile10: state.overallManual.harmony != null ? null : profile10,
    features10: state.overallManual.features ?? autoPillars.features,
    angularity10: state.overallManual.angularity ?? autoPillars.angularity,
    dimorphism10: state.overallManual.dimorphism ?? autoPillars.dimorphism,
  };
  const harmonyOverride = state.overallManual.harmony;
  const ovV1 = scoreOverall({
    front10: harmonyOverride != null ? harmonyOverride : effective.front10,
    profile10: harmonyOverride != null ? null : effective.profile10,
    features10: effective.features10,
    angularity10: effective.angularity10,
    dimorphism10: effective.dimorphism10,
    gender: state.gender,
    formula: state.overallFormula,
    weightsConfig: state.pillarsSheet?.overall_config,
  });

  // Ayna v2 hierarchical summary
  const earOk = isEarPlaced();
  let v2 = null;
  if (state.v2Sheet) {
    const harmonyV2 = scoreHarmonyV2({
      fv, pv, frontSheet: state.sheet, profileSheet: state.profileSheet, v2Sheet: state.v2Sheet,
      cv, norm: state.norm, gender: state.gender, mode: state.mode,
      profileManualTiers: state.profileManualTiers, v2ManualTiers: state.v2ManualTiers, earPlaced: earOk,
    });
    const featV2 = scorePillarV2("features", { cv, fv, pv, v2Sheet: state.v2Sheet, norm: state.norm, gender: state.gender, mode: state.mode, v2ManualTiers: state.v2ManualTiers, earPlaced: earOk });
    const angV2 = scorePillarV2("angularity", { cv, fv, pv, v2Sheet: state.v2Sheet, norm: state.norm, gender: state.gender, mode: state.mode, v2ManualTiers: state.v2ManualTiers, earPlaced: earOk });
    const dimoV2 = scorePillarV2("dimorphism", { cv, fv, pv, v2Sheet: state.v2Sheet, norm: state.norm, gender: state.gender, mode: state.mode, v2ManualTiers: state.v2ManualTiers, earPlaced: earOk });
    const ovV2 = scoreOverallV2({
      harmonyV2, dimoV2, angV2, featV2,
      v2Sheet: state.v2Sheet,
      gender: state.gender,
      manualOverrides: state.overallManual,
      hasProfile: !!(pv && state.profileSheet),
    });
    v2 = { harmonyV2, featV2, angV2, dimoV2, ovV2 };
  }

  const isV2 = state.scoringSystem === "v2" && v2 != null;
  const arch = classifyArchetype({
    frontalValues: fv, profileValues: pv, cv,
    dimoScore10: isV2 ? v2.ovV2.rawScores.dimorphism : autoPillars.dimorphism,
    angScore10: isV2 ? v2.ovV2.rawScores.angularity : autoPillars.angularity,
    gender: state.gender, norm: state.norm,
  });

  return {
    frontScores, profileScores, miscScores, angScores, dimoScores,
    autoPillars, effective, ov: ovV1, ovV1, v2, arch, cv, fv, pv,
  };
}

function render() {
  const isV2 = state.scoringSystem === "v2" && state.v2Sheet;
  if (state.view === "profile") {
    if (!state.P || !state.profileSheet) return;
    state.result = computeProfileAll(state.P, { mode: state.profileAlign, tiltDeg: state.profileTiltDeg });
    if (isV2) {
      const h = scoreHarmonyV2({
        pv: state.result.values, profileSheet: state.profileSheet, v2Sheet: state.v2Sheet,
        norm: state.norm, gender: state.gender, mode: state.mode,
        profileManualTiers: state.profileManualTiers, v2ManualTiers: state.v2ManualTiers,
        earPlaced: isEarPlaced(),
      });
      state.scores = h.profileV2;
    } else {
      state.scores = scoreProfileAll(state.result.values, state.profileSheet, state.mode, state.gender, state.profileManualTiers);
    }
    renderAlignStatus();
  } else if (state.view === "frontal") {
    if (!state.P || !state.sheet) return;
    state.result = computeAll(state.P);
    if (isV2) {
      if (!state.miscCV && state.image && state.landmarks) {
        state.miscCV = computeMiscCV(state.image, state.landmarks, state.P, state.result, state.pose);
        if (state.sessions.frontal) state.sessions.frontal.miscCV = state.miscCV;
      }
      const h = scoreHarmonyV2({
        fv: state.result.values, frontSheet: state.sheet, v2Sheet: state.v2Sheet,
        cv: state.miscCV, norm: state.norm, gender: state.gender, mode: state.mode,
        v2ManualTiers: state.v2ManualTiers,
      });
      state.scores = h.frontV2;
    } else {
      state.scores = scoreAll(state.result.values, state.sheet, state.mode, state.norm);
    }
  } else {
    const fSess = state.sessions.frontal;
    const fv = fSess?.result?.values || null;
    const pv = state.sessions.profile?.result?.values || null;
    const cv = getFrontalCV();
    if (state.view === "overall") {
      state.scores = computeAllPillarsSummary();
    } else if (isV2) {
      const pk = currentV2PillarKey();
      state.scores = scorePillarV2(pk, {
        cv, fv, pv, v2Sheet: state.v2Sheet, norm: state.norm, gender: state.gender,
        mode: state.mode, v2ManualTiers: state.v2ManualTiers, earPlaced: isEarPlaced(),
      });
    } else if (state.view === "misc" && state.miscSheet) {
      state.scores = scoreMiscAll(cv, state.miscSheet, { norm: state.norm, gender: state.gender, mode: state.mode, manualTiers: state.miscManualTiers });
    } else if (state.view === "angularity" && state.pillarsSheet) {
      state.scores = scoreAngularityAll(cv, fv, pv, state.pillarsSheet, { mode: state.mode, manualTiers: state.angManualTiers });
    } else if (state.view === "dimorphism" && state.pillarsSheet) {
      state.scores = scoreDimorphismAll(cv, fv, pv, state.pillarsSheet, { gender: state.gender, variant: state.dimoVariant, mode: state.mode, manualTiers: state.dimoManualTiers });
    }
  }
  draw();
  renderScore();
  if (state.view === "misc" || state.view === "overall") renderInsight();
  if (state.view === "overall") renderOverallView();
  else {
    renderList();
    renderBar();
  }
  renderWarnings();
}

// Metric switcher under the photo: name, value, tier, prev/next.
function renderBar() {
  if (state.view === "overall") return;
  const isV2 = state.scoringSystem === "v2" && state.v2Sheet;
  if (state.view === "profile") {
    if (state.active.startsWith("H_EAR_")) {
      const it = state.v2Sheet?.harmony_supplement?.profile_items?.find((x) => x.code === state.active);
      const s = state.scores?.suppScores?.[state.active];
      if (!it) return;
      $("#mbar-name").textContent = it.ru;
      $("#mbar-val").textContent = s ? `${s.valText ? `${s.valText} · ` : ""}идеал ${it.ideal_text}` : `Разметь верх/мочку уха или выбери тир ниже`;
      const t = $("#mbar-tier");
      t.className = `tier ${s ? tierBadgeClass(s.tier) : "unrated"}`;
      t.textContent = s ? (state.mode === "smooth" ? `${s.score100.toFixed(0)}%` : fmtTierLabel(s.tier)) : "—";
      return;
    }
    const m = PROFILE_METRICS.find((x) => x.code === state.active);
    const r = state.profileSheet.metrics.find((x) => x.code === state.active);
    const s = state.scores.perMetric[state.active];
    if (!m || !r || !s) return;
    $("#mbar-name").textContent = r.ru;
    $("#mbar-val").textContent = `${fmtProfileVal(s, r)} · идеал ${fmtProfileIdeal(r, state.gender)}`;
    const t = $("#mbar-tier");
    t.className = `tier ${tierBadgeClass(s.tier)}`;
    t.textContent = state.mode === "smooth" ? `${s.score100.toFixed(0)}%` : fmtTierLabel(s.tier);
    return;
  }
  if (state.view === "misc" || state.view === "angularity" || state.view === "dimorphism") {
    const items = currentPillarItems();
    const it = items.find((x) => x.code === state.active);
    const s = state.scores?.perMetric?.[state.active];
    if (!it) return;
    $("#mbar-name").textContent = it.ru;
    if (isV2) {
      $("#mbar-val").textContent = s
        ? `${s.valText ? `${s.valText} · ` : ""}${s.score100.toFixed(0)} / 96${s.manual ? " (вручную)" : ""}`
        : "Ручной тир · выбери ниже в списке";
      const t = $("#mbar-tier");
      if (!s) { t.className = "tier unrated"; t.textContent = "—"; }
      else {
        t.className = `tier ${tierBadgeClass(s.tier)}`;
        t.textContent = state.mode === "smooth" ? `${s.score100.toFixed(0)}%` : fmtTierLabel(s.tier);
      }
      return;
    }
    $("#mbar-val").textContent = s
      ? `${s.valText ? `${s.valText} · ` : ""}${s.points.toFixed(1)} / ${s.maxPoints} б.${s.manual ? " (вручную)" : ""}`
      : "Ручной тир · выбери ниже в списке";
    const t = $("#mbar-tier");
    if (!s) { t.className = "tier unrated"; t.textContent = "—"; }
    else {
      t.className = `tier ${tierBadgeClass(s.tier)}`;
      t.textContent = fmtTierLabel(s.tier);
    }
    return;
  }
  if (state.active.startsWith("H_") && isV2) {
    const it = state.v2Sheet?.harmony_supplement?.frontal_items?.find((x) => x.code === state.active);
    const s = state.scores?.suppScores?.[state.active];
    if (!it) return;
    $("#mbar-name").textContent = it.ru;
    $("#mbar-val").textContent = s ? `${s.valText || "—"} · идеал ${it.ideal_text}` : "Нет данных для расчёта";
    const t = $("#mbar-tier");
    t.className = `tier ${s ? tierBadgeClass(s.tier) : "unrated"}`;
    t.textContent = s ? (state.mode === "smooth" ? `${s.score100.toFixed(0)}` : fmtTierLabel(s.tier)) : "—";
    return;
  }
  const m = METRICS.find((x) => x.code === state.active);
  const r = state.sheet.ratios.find((x) => x.code === state.active);
  const s = state.scores.perMetric[state.active];
  if (!m || !r || !s) return;
  const ideal = tiersFor(r, state.norm)[1];
  $("#mbar-name").textContent = m.ru;
  $("#mbar-val").textContent = `${r.code} · ${fmtVal(s.value, r.unit)} · идеал ${fmtRange(ideal, r.unit)}`;
  const t = $("#mbar-tier");
  t.className = `tier ${tierBadgeClass(s.tier)}`;
  t.textContent = state.mode === "smooth" ? `${s.score.toFixed(0)}` : fmtTierLabel(s.tier);
}

function currentPillarItems() {
  if (state.scoringSystem === "v2" && state.v2Sheet) {
    const pk = currentV2PillarKey();
    const items = pk ? (state.v2Sheet.pillars?.[pk]?.items || []) : [];
    return state.gender === "female" ? items.filter((it) => !it.male_only) : items;
  }
  if (state.view === "misc") return state.miscSheet?.items || [];
  if (state.view === "angularity") return state.pillarsSheet?.angularity?.items || [];
  if (state.view === "dimorphism") {
    const cfg = state.dimoVariant === "weighted" ? state.pillarsSheet?.dimorphism_weighted : state.pillarsSheet?.dimorphism_rizza;
    return cfg?.items || [];
  }
  return [];
}

const measurableCodes = () => {
  if (state.view === "profile") {
    const base = state.profileSheet.metrics.map((r) => r.code).filter((c) => state.scores.perMetric[c]);
    if (state.scoringSystem === "v2" && state.v2Sheet) {
      return [...base, ...(state.v2Sheet.harmony_supplement?.profile_items || []).map((x) => x.code)];
    }
    return base;
  }
  if (state.view === "misc" || state.view === "angularity" || state.view === "dimorphism") {
    return currentPillarItems().map((it) => it.code);
  }
  if (state.view === "frontal") {
    const base = state.sheet.ratios.map((r) => r.code).filter((c) => state.scores.perMetric[c]);
    if (state.scoringSystem === "v2" && state.v2Sheet) {
      return [...base, ...(state.v2Sheet.harmony_supplement?.frontal_items || []).map((x) => x.code)];
    }
    return base;
  }
  return [];
};

function setActive(code, scroll = true) {
  state.active = code;
  if (state.overlay !== "lines") { state.overlay = "lines"; document.querySelectorAll("#overlay-toggle button").forEach((b) => b.classList.toggle("on", b.dataset.v === "lines")); }
  buildHandles();
  draw();
  renderList();
  renderBar();
  if (scroll) scrollToRow(code);
}

function stepActive(d) {
  const codes = measurableCodes();
  const i = codes.indexOf(state.active);
  setActive(codes[(i + d + codes.length) % codes.length]);
}

// Bring the chosen metric to the top of the screen, just under the sticky photo (narrow layout)
// or under the nav (wide layout, where the photo column is sticky).
function scrollToRow(code) {
  const row = [...document.querySelectorAll(".metric[data-code]")].find((el) => el.dataset.code === code);
  if (!row) return;
  const narrow = getComputedStyle($(".photo-panel")).display === "contents";
  const sticky = narrow ? $("#stage-box") : $(".photo-panel");
  const stickyTop = parseFloat(getComputedStyle(sticky).top) || 96;
  const offset = narrow ? stickyTop + sticky.offsetHeight + 12 + $(".list-tools").offsetHeight : stickyTop + 4;
  const spacer = $("#list-spacer");
  const delta = row.getBoundingClientRect().top - offset;
  // The sticky photo is released when the results grid ends. Near the last metrics, add just
  // enough blank space at the end of the list that the photo stays put and the row can rise.
  // (Computed without the current spacer, and never zeroed first: shrinking the page under the
  // current scroll position would make the browser jump.)
  const gridBottom = $("#result").getBoundingClientRect().bottom - spacer.offsetHeight - delta;
  const need = stickyTop + sticky.offsetHeight + 16 + (narrow ? row.offsetHeight : 0);
  spacer.style.height = `${Math.max(0, need - gridBottom)}px`;
  window.scrollTo({ top: window.scrollY + delta, behavior: "smooth" });
}

$("#m-prev").addEventListener("click", () => stepActive(-1));
$("#m-next").addEventListener("click", () => stepActive(1));
document.addEventListener("keydown", (e) => {
  if ($("#result").hidden || $("#analysis").hidden || e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.target.closest?.("input, textarea, select, [contenteditable]")) return;
  if (e.key === "ArrowRight") { e.preventDefault(); stepActive(1); }
  else if (e.key === "ArrowLeft") { e.preventDefault(); stepActive(-1); }
});

function renderScore() {
  if (state.view === "overall") {
    const useV2 = state.scoringSystem === "v2" && state.scores?.v2?.ovV2;
    const ov = useV2 ? state.scores.v2.ovV2 : state.scores.ov;
    $("#total").textContent = ov.total10.toFixed(2);
    $("#total-of").textContent = useV2 ? "Ayna v2 · 10" : "из 10";
    $("#ring-arc").style.strokeDashoffset = String(326.7 * (1 - ov.total100 / 100));
    const names = useV2
      ? { harmony: "Harmony", dimorphism: "Dimorphism", angularity: "Angularity", features: "Здоровье и обрамление" }
      : { harmony: "Harmony", features: "Misc / Features", angularity: "Angularity", dimorphism: "Dimorphism" };
    $("#sub-scores").innerHTML = Object.entries(ov.weights).map(([k, w]) => {
      const val = ov.rawScores[k];
      const pct = val != null ? (val / 10) * 100 : 0;
      const imp = ov.impacts[k];
      const impTxt = imp != null && imp > 0.01 ? ` · +${imp.toFixed(2)} к итогу` : "";
      return `<div class="sub-score"><div class="row"><span>${names[k]} <span style="color:var(--soft)">· ${(w * 100).toFixed(0)}%${impTxt}</span></span><span>${val != null ? `${val.toFixed(2)} / 10` : "—"}</span></div><div class="bar"><i style="width:${pct.toFixed(1)}%"></i></div></div>`;
    }).join("");
    return;
  }
  const { total, groupScores } = state.scores;
  const { names, subs } = groupsForView();
  $("#total-of").textContent = state.scoringSystem === "v2" ? "Ayna v2 · 100" : "из 100";
  $("#total").textContent = total.toFixed(1);
  $("#ring-arc").style.strokeDashoffset = String(326.7 * (1 - total / 100));
  $("#sub-scores").innerHTML = Object.keys(names).map((g) => {
    const s = groupScores[g]; if (!s) return "";
    const subTxt = subs[g] ? `· ${subs[g]}` : `· ${s.n}/${s.of}`;
    return `<div class="sub-score"><div class="row"><span>${names[g]} <span style="color:var(--soft)">${subTxt}</span></span><span>${s.avg.toFixed(0)} / 100</span></div><div class="bar"><i style="width:${s.avg}%"></i></div></div>`;
  }).join("");
}

function renderInsight() {
  const el = $("#profile-insight");
  if (!el) return;
  const sum = state.view === "overall" ? state.scores : computeAllPillarsSummary();
  const cv = sum?.cv || state.miscCV;
  const arch = sum?.arch;
  if (!cv && !arch) { el.hidden = true; el.innerHTML = ""; return; }

  const col = cv?.coloring;
  const con = cv?.contrast;
  const swatchesHtml = col?.swatches?.map((sw) =>
    `<div class="swatch"><i style="background:${esc(sw.hex)}"></i><span>${esc(sw.ru)}</span><small>ярк. ${sw.L.toFixed(0)}%</small></div>`
  ).join("") || "";
  const fmtCon = (v) => v != null ? `${v >= 0 ? "+" : ""}${Math.round(v)}%` : "—";

  const ax = arch?.axes || { trust: 50, dimorphism: 50, visualWeight: 50, boneVsSoft: 50 };
  const axisRow = (lbl, val) =>
    `<div class="axis-row"><div class="axis-top"><span>${lbl}</span><b>${val}%</b></div><div class="bar"><i style="width:${val}%"></i></div></div>`;

  el.innerHTML = `
    <div class="in-head">
      <div><h3>Колоринг и архетип</h3><span class="in-meta">Информационный профиль без штрафа к числовому баллу</span></div>
      ${col ? `<span class="norm-pill">${esc(col.phototypeRu)} · ${esc(col.contrastLevelRu)}</span>` : ""}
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
        ` : `<div class="hint">Загрузи фото анфас для замера палитры.</div>`}
      </div>
      <div class="in-box">
        <h4>Архетип лица (${state.norm === "asian" ? "Азия / ЦА" : "Европа"})</h4>
        ${arch ? `
          <div class="arch-badge">${esc(arch.title)}</div>
          <p class="arch-desc">${esc(arch.desc)}</p>
          ${axisRow("Открытость взгляда", ax.trust)}
          ${axisRow("Диморфизм", ax.dimorphism)}
          ${axisRow("Выразительность черт", ax.visualWeight)}
          ${axisRow("Чёткость костей", ax.boneVsSoft)}
        ` : ""}
      </div>
    </div>`;
}

function renderOverallView() {
  const el = $("#overall-view");
  if (!el) return;
  const sum = state.scores;
  const isV2 = state.scoringSystem === "v2" && sum.v2?.ovV2;

  if (isV2) {
    const v2 = sum.v2;
    const ov = v2.ovV2;
    const fV2 = v2.harmonyV2?.frontV2;
    const pV2 = v2.harmonyV2?.profileV2;
    const f10 = fV2 ? fV2.score10 : null;
    const p10 = pV2 ? pV2.score10 : null;

    const cards = [
      {
        key: "harmony", title: "Harmony (Пропорции и усреднённость)", target: f10 != null ? "frontal" : "profile",
        sub: f10 != null && p10 != null
          ? `60% Анфас (${f10.toFixed(2)}) + 40% Профиль (${p10.toFixed(2)}) · покрытие ${Math.round((v2.harmonyV2.coverage || 0) * 100)}%`
          : f10 != null ? `Только Анфас (${f10.toFixed(2)}) — добавь Профиль для 60/40 и полной уверенности`
          : p10 != null ? `Только Профиль (${p10.toFixed(2)}) — добавь Анфас` : "Фото ещё не загружено",
        auto: ov.autoScores.harmony,
      },
      {
        key: "dimorphism", title: "Dimorphism (Половой диморфизм)", target: "dimorphism",
        sub: `5 ортогональных зон · оценено ${v2.dimoV2.ratedCount} из ${v2.dimoV2.applicableCount} (покрытие ${Math.round(v2.dimoV2.coverage * 100)}%)`,
        auto: ov.autoScores.dimorphism,
      },
      {
        key: "angularity", title: "Angularity & Leanness (Рельеф и сухость)", target: "angularity",
        sub: `3 зоны (челюсть 38% · скулы 34% · сухость 28%) · оценено ${v2.angV2.ratedCount} из ${v2.angV2.applicableCount}`,
        auto: ov.autoScores.angularity,
      },
      {
        key: "features", title: "Health & Framing (Здоровье и обрамление)", target: "misc",
        sub: `5 зон · оценено ${v2.featV2.ratedCount} из ${v2.featV2.applicableCount} (${v2.featV2.autoCount} авто + ${v2.featV2.manualRatedCount} вручную)`,
        auto: ov.autoScores.features,
      },
    ];

    const cardsHtml = cards.map((c) => {
      const val = ov.rawScores[c.key];
      const w = ov.weights[c.key];
      const contrib = ov.contributions[c.key];
      const imp = ov.impacts[c.key];
      const manVal = state.overallManual[c.key];
      return `<div class="panel ov-card">
        <div class="ov-top">
          <div><div class="ov-title" data-ov-jump="${c.target}">${c.title} →</div><div class="ov-sub">${c.sub}</div></div>
          <div class="ov-score">${val != null ? val.toFixed(2) : "—"}</div>
        </div>
        <div class="ov-meta">
          <span>Вес: <b>${(w * 100).toFixed(0)}%</b></span>
          <span>Вклад: <b>${contrib != null ? contrib.toFixed(2) : "—"}</b></span>
          <span>До потолка: <b>${imp != null ? `+${imp.toFixed(2)}` : "—"}</b></span>
        </div>
        <div class="ov-foot">
          <span style="color:var(--muted)">Свой балл (0–10):</span>
          <div style="display:flex;gap:8px;align-items:center">
            <input class="ov-input" type="number" min="0" max="10" step="0.1" placeholder="${c.auto != null ? c.auto.toFixed(2) : "—"}" value="${manVal != null ? manVal : ""}" data-ov-input="${c.key}">
            ${manVal != null ? `<button class="link-btn" data-ov-clear="${c.key}">Авто</button>` : ""}
          </div>
        </div>
      </div>`;
    }).join("");

    const confClass = ov.isPreliminary ? "conf-pill prelim" : "conf-pill";
    const confLabel = ov.isPreliminary
      ? `Уверенность: ${ov.confidencePct}% · Предварительная оценка`
      : `Уверенность: ${ov.confidencePct}% · Полный расчёт`;
    const pslHtml = ov.pslBand
      ? `<span class="psl-pill">Уровень: ${esc(ov.pslBand.label)} · ${esc(ov.pslBand.psl)} PSL · ${esc(ov.pslBand.rarity)}</span>`
      : "";
    const failoHtml = ov.activeFailos.length
      ? `<div class="failo-box"><b>Ограничитель критических провалов (−${Math.round(ov.failoPenalty * 100)}% к итогу, потолок −18%):</b><div>${ov.activeFailos.map((r) => `${esc(r.ru)} (−${Math.round(r.penalty * 100)}%)`).join(" · ")}</div></div>`
      : `<div class="failo-box clean"><b>Ограничитель провалов: 0%</b> — критических стоп-факторов среди оценённых пунктов не отмечено.</div>`;
    const wTxt = state.gender === "female"
      ? "Harmony 33% · Dimorphism 24% · Здоровье/обрамление 27% · Рельеф 16%"
      : "Harmony 34% · Dimorphism 20% · Здоровье/обрамление 24% · Рельеф 22%";

    el.innerHTML = `
      <div class="panel ov-controls">
        <div class="toggle" id="ov-system-toggle" aria-label="Система оценки">
          <button class="on" data-ov-sys="v2">Ayna v2 · Научная</button>
          <button data-ov-sys="v1">Классика v1</button>
        </div>
        <div style="display:flex;gap:12px;align-items:center">
          <span class="norm-pill">${state.gender === "female" ? "Женские веса v2" : "Мужские веса v2"}</span>
          <button class="link-btn" id="ov-reset-all">Сбросить ручные</button>
        </div>
      </div>
      <div class="ov-badges"><span class="${confClass}">${confLabel}</span>${pslHtml}</div>
      ${failoHtml}
      <div class="ov-grid">${cardsHtml}</div>
      <div class="panel ov-summary">
        <div><b>Модель Ayna v2 (анти-оверрейт шкала 96 / 82 / 68 / 50 / 28 / 8):</b> фиксированные бюджеты зон без двойного счёта + степенное среднее (по зонам и пилларам). База до поправок: <b>${ov.base10.toFixed(2)}</b>.</div>
        <div><b>Единые веса (${state.gender === "female" ? "жен." : "муж."}):</b> ${wTxt}.</div>
        <div><b>Сравнение с классикой v1:</b> ${sum.ovV1.total10.toFixed(2)} / 10 (${state.overallFormula === "power" ? "Power Mean" : "табличный разброс"}).</div>
      </div>`;
    return;
  }

  const ov = sum.ov;
  const front10 = sum.frontScores ? sum.frontScores.total / 10 : null;
  const prof10 = sum.profileScores ? sum.profileScores.total / 10 : null;

  const cards = [
    {
      key: "harmony", title: "Harmony (Гармония)", target: front10 != null ? "frontal" : "profile",
      sub: front10 != null && prof10 != null
        ? `60% Анфас (${front10.toFixed(2)}) + 40% Профиль (${prof10.toFixed(2)})`
        : front10 != null ? `Только Анфас (${front10.toFixed(2)}) — добавь Профиль для 60/40`
        : prof10 != null ? `Только Профиль (${prof10.toFixed(2)}) — добавь Анфас` : "Фото ещё не загружено",
      auto: sum.autoPillars.harmony,
    },
    {
      key: "features", title: "Misc / Features (Черты)", target: "misc",
      sub: sum.miscScores ? `Оценено ${sum.miscScores.ratedCount} из 47 (${sum.miscScores.autoCount} авто + ${sum.miscScores.manualRatedCount} вручную)` : "Нет данных",
      auto: sum.autoPillars.features,
    },
    {
      key: "angularity", title: "Angularity (Рельеф)", target: "angularity",
      sub: sum.angScores ? `Оценено ${sum.angScores.ratedCount} из 10 (${sum.angScores.autoCount} авто + ${sum.angScores.manualRatedCount} вручную)` : "Нет данных",
      auto: sum.autoPillars.angularity,
    },
    {
      key: "dimorphism", title: "Dimorphism (Диморфизм)", target: "dimorphism",
      sub: sum.dimoScores ? `Модель ${state.dimoVariant === "weighted" ? "Взвешенная · 11" : "Классика · 15"} · оценено ${sum.dimoScores.ratedCount}` : "Нет данных",
      auto: sum.autoPillars.dimorphism,
    },
  ];

  const cardsHtml = cards.map((c) => {
    const val = ov.rawScores[c.key];
    const w = ov.weights[c.key];
    const contrib = ov.contributions[c.key];
    const imp = ov.impacts[c.key];
    const manVal = state.overallManual[c.key];
    return `<div class="panel ov-card">
      <div class="ov-top">
        <div><div class="ov-title" data-ov-jump="${c.target}">${c.title} →</div><div class="ov-sub">${c.sub}</div></div>
        <div class="ov-score">${val != null ? val.toFixed(2) : "—"}</div>
      </div>
      <div class="ov-meta">
        <span>Вес: <b>${(w * 100).toFixed(0)}%</b></span>
        <span>Вклад: <b>${contrib != null ? contrib.toFixed(2) : "—"}</b></span>
        <span>До 10: <b>${imp != null ? `+${imp.toFixed(2)}` : "—"}</b></span>
      </div>
      <div class="ov-foot">
        <span style="color:var(--muted)">Свой балл (0–10):</span>
        <div style="display:flex;gap:8px;align-items:center">
          <input class="ov-input" type="number" min="0" max="10" step="0.1" placeholder="${c.auto != null ? c.auto.toFixed(2) : "—"}" value="${manVal != null ? manVal : ""}" data-ov-input="${c.key}">
          ${manVal != null ? `<button class="link-btn" data-ov-clear="${c.key}">Авто</button>` : ""}
        </div>
      </div>
    </div>`;
  }).join("");

  const formulaInfo = state.overallFormula === "power"
    ? `<b>Мягкий штраф за провал (Power Mean):</b> плавно усиливает вклад самого отстающего пиллара без скачка порога.`
    : ov.imbalancePenalty > 0
      ? `<b>Штраф за дисбаланс (Классика):</b> взвешенное отклонение <b>${ov.weightedDeviation.toFixed(2)}</b> ≥ 0.50 → вычитается половина (<b>−${ov.imbalancePenalty.toFixed(2)}</b>) от базовых ${ov.weightedScore.toFixed(2)}.`
      : `<b>Баланс в норме (Классика):</b> взвешенное отклонение <b>${ov.weightedDeviation.toFixed(2)}</b> &lt; 0.50 → штраф не применяется.`;

  el.innerHTML = `
    <div class="panel ov-controls">
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <div class="toggle" id="ov-system-toggle" aria-label="Система оценки">
          <button data-ov-sys="v2">Ayna v2 · Научная</button>
          <button class="on" data-ov-sys="v1">Классика v1</button>
        </div>
        <div class="toggle" id="ov-formula-toggle" aria-label="Формула итога">
          <button class="${state.overallFormula === "rizza" ? "on" : ""}" data-ov-formula="rizza">Классика (штраф за разброс)</button>
          <button class="${state.overallFormula === "power" ? "on" : ""}" data-ov-formula="power">Power Mean</button>
        </div>
      </div>
      <div style="display:flex;gap:12px;align-items:center">
        <span class="norm-pill">${state.gender === "female" ? "Женские веса" : "Мужские веса"}</span>
        <button class="link-btn" id="ov-reset-all">Сбросить ручные</button>
      </div>
    </div>
    <div class="ov-grid">${cardsHtml}</div>
    <div class="panel ov-summary">
      <div>${formulaInfo}</div>
      <div>Единые веса и штрафы: <b>Harmony 32%</b> · <b>Misc 26%</b> · <b>Angularity ${state.gender === "female" ? "19%" : "22%"}</b> · <b>Dimorphism ${state.gender === "female" ? "23%" : "20%"}</b>.${sum.v2?.ovV2 ? ` · Сравнение с Ayna v2: <b>${sum.v2.ovV2.total10.toFixed(2)} / 10</b>` : ""}</div>
    </div>`;
}

function profilePartText(p, v) {
  if (typeof v === "object") {
    const bits = [];
    if (v.ulMm != null) bits.push(`В. губа ${v.ulMm >= 0 ? "+" : ""}${v.ulMm.toFixed(1)}мм`);
    if (v.llMm != null) bits.push(`Н. губа ${v.llMm >= 0 ? "+" : ""}${v.llMm.toFixed(1)}мм`);
    if (!bits.length && v.estMm != null) bits.push(`~${v.estMm >= 0 ? "+" : ""}${v.estMm.toFixed(1)}мм`);
    return bits.join(" · ") || v.label || "—";
  }
  return ["angle", "fh_angle", "vert_angle", "oriented_angle"].includes(p.kind)
    ? `${v.toFixed(1)}°`
    : `${v.toFixed(0)} px`;
}

function profileLegend(m, r, s) {
  const vals = state.result.partVals[m.code] || [];
  const rows = m.parts.map((p, i) => {
    const v = vals[i];
    return `<div class="lg-row"><span class="sw" style="background:${COLORS[p.label] || "#fff"}"></span><b>${p.label}</b> ${p.ru}<span class="lg-v">${profilePartText(p, v)}</span></div>`;
  }).join("");
  const ideal = fmtProfileIdeal(r, state.gender);
  const fNote = r.faceiq_male_ideal && state.gender === "male"
    ? `<div class="lg-note">Ориентир FaceIQ Labs (муж.): ${r.faceiq_male_ideal}</div>` : "";
  const aNote = r.asian_note
    ? `<div class="lg-asian">Азиатский ориентир (справочно): ${r.asian_note}</div>` : "";
  const relNote = r.computable_2d === "relative_only"
    ? `<div class="lg-note">2D-ориентир масштабирован к ВЛ ≈ 120 мм; при спорных мягких тканях тир можно уточнить вручную:</div>` : "";
  let manualBar = "";
  if (MANUAL_TIER_CODES.has(r.code)) {
    const labels = QUAL_TIER_LABELS[r.code] || [];
    const autoOn = !s.manual ? " on" : "";
    const btns = Array.from({ length: s.maxTier }, (_, idx) => {
      const tNum = idx + 1;
      const cls = s.manual && s.tier === tNum ? " on" : "";
      return `<button type="button" class="${cls}" data-manual-tier="${tNum}" data-metric="${r.code}" title="${esc(labels[idx] || "")}">T${tNum}${labels[idx] ? ` · ${esc(labels[idx])}` : ""}</button>`;
    }).join("");
    manualBar = `<div class="lg-manual"><span>Тир:</span><button type="button" class="${autoOn}" data-manual-tier="auto" data-metric="${r.code}">Авто</button>${btns}</div>`;
  }
  return `<div class="legend">${rows}
    <div class="lg-formula">${m.formulaText} = <b>${fmtProfileVal(s, r)}</b> · идеал ${ideal} · тир ${s.tier} из ${s.maxTier}${s.manual ? " (вручную)" : ""} · ${s.points.toFixed(1)} / ${s.maxPoints} очк.</div>
    ${fNote}${aNote}${relNote}${manualBar}<div class="lg-note">Жёлтые точки на фото — ключевые точки этого замера. Перетащи с лупой для точной подгонки.</div></div>`;
}

function v2SuppLegend(item, s) {
  const isManualChoice = state.v2ManualTiers[item.code] != null;
  const btns = V2_TIER_KEYS.map((tVal) => {
    const on = s && s.tier === tVal ? " on" : "";
    const sc = V2_TIER_SCORES[tVal];
    return `<button type="button" class="${on}" data-v2-tier="${tVal}" data-v2-code="${item.code}" title="${fmtTierLabel(tVal)}: ${sc} б.">${fmtTierLabel(tVal, true)} (${sc})</button>`;
  }).join("");
  const resetBtn = isManualChoice
    ? `<button type="button" data-v2-tier="auto" data-v2-code="${item.code}">Авто</button>`
    : "";
  return `<div class="legend">
    <div class="lg-row"><b>Идеал</b> ${esc(item.ideal_text)}</div>
    <div class="lg-row"><b>T1</b> ${esc(item.t1)}</div>
    ${item.t5 ? `<div class="lg-row"><b>T5</b> ${esc(item.t5)}</div>` : ""}
    <div class="lg-formula">${s ? `Результат: <b>${fmtTierLabel(s.tier)}</b>${s.valText ? ` (${esc(s.valText)})` : ""} · <b>${s.score100.toFixed(0)} / 96</b>${s.manual ? " (вручную)" : " (авто)"}` : "Ещё не оценено · выбери тир ниже или разметь точки"}</div>
    <div class="lg-manual"><span>Тир v2:</span>${resetBtn}${btns}</div>
  </div>`;
}

function v2PillarLegend(item, s) {
  const isAsian = state.norm === "asian";
  const isF = state.gender === "female";
  const idealTxt = isF && item.female_ideal ? item.female_ideal : (item.male_ideal || item.ideal || "");
  const t1Txt = isF && item.t1_f ? item.t1_f : (item.t1_m || item.t1 || "");
  const t5Txt = isF && item.t5_f ? item.t5_f : (item.t5_m || item.t5 || "");
  const isManualChoice = state.v2ManualTiers[item.code] != null;
  const hasAuto = item.measure_mode !== "manual" && s?.rawVal != null;

  const btns = V2_TIER_KEYS.map((tVal) => {
    const on = s && s.tier === tVal ? " on" : "";
    const sc = V2_TIER_SCORES[tVal];
    return `<button type="button" class="${on}" data-v2-tier="${tVal}" data-v2-code="${item.code}" title="${fmtTierLabel(tVal)}: ${sc} б.">${fmtTierLabel(tVal, true)} (${sc})</button>`;
  }).join("");

  const resetBtn = isManualChoice
    ? `<button type="button" data-v2-tier="auto" data-v2-code="${item.code}">${hasAuto ? "Авто" : "Сбросить"}</button>`
    : "";
  const advisorySkin = item.code === "M2_SKIN_CLARITY" && state.miscCV?.pixel?.skinStdDeltaE != null
    ? `<div class="lg-asian">Подсказка по фото (неровность тона щёк): ${state.miscCV.pixel.skinStdDeltaE.toFixed(1)} (ориентир до 3) — активные воспаления и поры отметь вручную.</div>`
    : "";
  const asianNote = isAsian && item.asian_note
    ? `<div class="lg-asian">Азия / ЦА (справочно): ${esc(item.asian_note)}</div>`
    : "";

  return `<div class="legend">
    ${idealTxt ? `<div class="lg-row"><b>Оптимум</b> ${esc(idealTxt)}</div>` : ""}
    ${t1Txt ? `<div class="lg-row"><b>T1</b> ${esc(t1Txt)}</div>` : ""}
    ${t5Txt ? `<div class="lg-row"><b>T5</b> ${esc(t5Txt)}</div>` : ""}
    <div class="lg-formula">${s ? `Выбрано: <b>${fmtTierLabel(s.tier)}</b>${s.valText ? ` (${esc(s.valText)})` : ""} · <b>${s.score100.toFixed(0)} / 96</b>${s.manual ? " (вручную)" : " (авто)"}` : `Ещё не оценено (выбери тир ниже — иначе не портит бюджет зоны)`}</div>
    ${advisorySkin}${asianNote}
    <div class="lg-manual"><span>Тир v2:</span>${resetBtn}${btns}</div>
  </div>`;
}

function pillarLegend(item, s) {
  if (state.scoringSystem === "v2" && state.v2Sheet) return v2PillarLegend(item, s);
  const isAsian = state.norm === "asian";
  const isF = state.gender === "female";
  let idealTxt = "";
  let worstTxt = "";
  if (state.view === "misc") {
    idealTxt = isAsian ? item.asian_ideal : item.euro_ideal;
    worstTxt = isAsian ? item.asian_worst : item.euro_worst;
  } else if (state.view === "angularity") {
    idealTxt = item.ideal;
  } else if (state.view === "dimorphism") {
    idealTxt = isF ? item.female_ideal : item.male_ideal;
  }
  const tierLabels = item.tier_labels || [];
  const manualMap = state.view === "misc" ? state.miscManualTiers : state.view === "angularity" ? state.angManualTiers : state.dimoManualTiers;
  const isManualChoice = manualMap[item.id] != null;
  const hasAuto = item.measure_mode !== "manual" && (s?.rawVal != null || state.view === "dimorphism");

  const btns = item.scores.map((sc, idx) => {
    const tNum = idx + 1;
    const on = s && s.tier === tNum ? " on" : "";
    const scStr = sc > 0 ? `+${sc}` : String(sc);
    const lbl = tierLabels[idx] ? ` · ${tierLabels[idx]}` : "";
    return `<button type="button" class="${on}" data-pillar-tier="${tNum}" data-item-id="${item.id}" title="Tier ${tNum}: ${scStr} б.">T${tNum}${lbl} (${scStr})</button>`;
  }).join("");

  const resetBtn = isManualChoice
    ? `<button type="button" data-pillar-tier="auto" data-item-id="${item.id}">${hasAuto ? "Авто" : "Сбросить"}</button>`
    : "";

  const advisorySkin = item.id === 233 && state.miscCV?.pixel?.skinStdDeltaE != null
    ? `<div class="lg-asian">Подсказка по фото (неровность тона щёк): ${state.miscCV.pixel.skinStdDeltaE.toFixed(1)} (норма до 3) — активное акне и рубцы выстави вручную ниже.</div>`
    : "";
  const asianNote = (state.view === "angularity" || state.view === "dimorphism") && isAsian && item.asian_note
    ? `<div class="lg-asian">Азия / ЦА (справочно): ${esc(item.asian_note)}</div>`
    : "";

  return `<div class="legend">
    <div class="lg-row"><b>T1</b> ${esc(idealTxt)}</div>
    ${worstTxt ? `<div class="lg-row"><b>T${item.scores.length}</b> ${esc(worstTxt)}</div>` : ""}
    <div class="lg-formula">${s ? `Выбрано: <b>Tier ${s.tier} из ${s.maxTier}</b>${s.valText ? ` (${esc(s.valText)})` : ""} · <b>${s.points >= 0 ? "+" : ""}${s.points.toFixed(2)}</b> / ${s.maxPoints} б.${s.manual ? " (вручную)" : " (авто)"}` : `Ещё не оценено · максимум +${item.scores[0]} б. (выбери тир ниже — иначе не учитывается в балле)`}</div>
    ${advisorySkin}${asianNote}
    <div class="lg-manual"><span>Тир:</span>${resetBtn}${btns}</div>
  </div>`;
}

function renderPillarList() {
  if (state.scoringSystem === "v2" && state.v2Sheet) {
    const pk = currentV2PillarKey();
    const pCfg = state.v2Sheet.pillars?.[pk];
    if (!pCfg) return;
    const per = state.scores.perMetric || {};
    const zScores = state.scores.zoneScores || {};
    const f = state.pillarFilter;
    const isF = state.gender === "female";

    const html = pCfg.zones.map((z) => {
      const zoneItems = pCfg.items.filter((it) => it.zone === z.key && (!it.male_only || !isF) && (
        f === "all"
        || (f === "auto" && it.measure_mode !== "manual")
        || (f === "manual" && it.measure_mode === "manual")
      ));
      if (!zoneItems.length) return "";
      const zs = zScores[z.key];
      const collapsed = state.collapsedZones.has(`${pk}:${z.key}`);
      const rows = zoneItems.map((it) => {
        const s = per[it.code];
        const act = state.active === it.code ? " active" : "";
        const idealShort = isF && it.female_ideal ? it.female_ideal : (it.male_ideal || it.ideal || "");
        const wZone = `${Math.round(it.weight * 100)}% зоны`;
        if (!s) {
          return `<div class="metric unrated${act}" data-code="${it.code}">
            <div><div class="m-title">${esc(it.ru)}</div><div class="m-code">${wZone} · ${it.measure_mode === "manual" ? "ручная оценка" : "нужно фото или ручной выбор"}</div><div class="m-hint">Нажми, чтобы выставить тир</div></div>
            <div class="range-wrap"><div class="range-bar onesided" style="opacity:.25"></div></div>
            <div class="m-val"><b>—</b><small>T1 = 96</small></div>
            <span class="tier unrated">Оценить</span>
            <div class="m-detail">${act ? v2PillarLegend(it, null) : ""}</div>
          </div>`;
        }
        const pos = Math.max(2, Math.min(98, 100 - s.score100));
        const badge = state.mode === "smooth" ? `${s.score100.toFixed(0)}%` : fmtTierLabel(s.tier);
        const ptsTxt = `${s.score100.toFixed(0)} / 96`;
        return `<div class="metric${act}" data-code="${it.code}">
          <div><div class="m-title">${esc(it.ru)}</div><div class="m-code">${wZone} · ${s.manual ? "вручную" : "авто"}${it.measure_mode === "auto_override" ? " (можно поправить)" : ""}</div></div>
          <div class="range-wrap" title="${esc(idealShort)}"><div class="range-bar onesided"><i class="range-thumb" style="left:${pos.toFixed(1)}%"></i></div></div>
          <div class="m-val"><b>${s.valText ? esc(s.valText) : ptsTxt}</b><small>${s.valText ? ptsTxt : ""}</small></div>
          <span class="tier ${tierBadgeClass(s.tier)}">${badge}</span>
          <div class="m-detail">${act ? v2PillarLegend(it, s) : ""}</div>
        </div>`;
      }).join("");
      return `<div class="zone-head${collapsed ? " collapsed" : ""}" data-zone-toggle="${pk}:${z.key}">
        <div class="zone-head-left">
          <div class="zone-head-title"><h3>${esc(z.ru)}</h3><span class="zone-budget-pill">Бюджет: ${Math.round(z.budget * 100)}%</span></div>
          <div class="zone-head-desc">${esc(z.desc)}</div>
        </div>
        <div class="zone-head-right"><span>${zs ? `${zs.n}/${zs.of} · ${zs.avg.toFixed(0)}/100` : `0/${zoneItems.length}`}</span><span class="zone-chev">▾</span></div>
      </div>
      <div class="zone-body${collapsed ? " collapsed" : ""}">${rows}</div>`;
    }).join("");

    $("#metric-list").innerHTML = html || `<div class="hint" style="padding:22px">В этом фильтре нет пунктов.</div>`;
    const sc = state.scores;
    $("#measured-count").textContent = `Ayna v2 (${isF ? "жен." : "муж."} · единые штрафы) · оценено ${sc.ratedCount} из ${sc.applicableCount} · покрытие ${Math.round(sc.coverage * 100)}%`;
    return;
  }

  const items = currentPillarItems();
  const { names } = groupsForView();
  const per = state.scores.perMetric;
  const f = state.pillarFilter;

  const html = Object.keys(names).map((g) => {
    const groupItems = items.filter((it) => it.category === g && (
      f === "all"
      || (f === "auto" && it.measure_mode !== "manual")
      || (f === "manual" && it.measure_mode === "manual")
    ));
    if (!groupItems.length) return "";
    const rows = groupItems.map((it) => {
      const s = per[it.code];
      const act = state.active === it.code ? " active" : "";
      const isAsian = state.norm === "asian";
      const idealShort = state.view === "misc" ? (isAsian ? it.asian_ideal : it.euro_ideal)
        : state.view === "angularity" ? it.ideal
        : (state.gender === "female" ? it.female_ideal : it.male_ideal);
      if (!s) {
        return `<div class="metric unrated${act}" data-code="${it.code}">
          <div><div class="m-title">${esc(it.ru)}</div><div class="m-code">#${it.id} · ${it.measure_mode === "manual" ? "ручная оценка" : "нужно фото анфас / профиль"}</div><div class="m-hint">Нажми, чтобы выставить тир</div></div>
          <div class="range-wrap"><div class="range-bar onesided" style="opacity:.25"></div></div>
          <div class="m-val"><b>—</b><small>до +${it.scores[0]} б.</small></div>
          <span class="tier unrated">Оценить</span>
          <div class="m-detail">${act ? pillarLegend(it, null) : ""}</div>
        </div>`;
      }
      const pos = Math.max(2, Math.min(98, 100 - s.score100));
      const badge = state.mode === "smooth" ? `${s.score100.toFixed(0)}%` : `Tier ${s.tier}`;
      const ptsTxt = `${s.points >= 0 ? "+" : ""}${s.points.toFixed(1)} б.`;
      return `<div class="metric${act}" data-code="${it.code}">
        <div><div class="m-title">${esc(it.ru)}</div><div class="m-code">#${it.id} · ${s.manual ? "вручную" : "авто"}${it.measure_mode === "auto_override" ? " (можно поправить)" : ""}</div></div>
        <div class="range-wrap" title="${esc(idealShort)}"><div class="range-bar onesided"><i class="range-thumb" style="left:${pos.toFixed(1)}%"></i></div></div>
        <div class="m-val"><b>${s.valText ? esc(s.valText) : ptsTxt}</b><small>${s.valText ? ptsTxt : `макс +${s.maxPoints}`}</small></div>
        <span class="tier t${Math.min(7, s.tier)}">${badge}</span>
        <div class="m-detail">${act ? pillarLegend(it, s) : ""}</div>
      </div>`;
    }).join("");
    const gs = state.scores.groupScores[g];
    return `<div class="metric-group-title"><h3>${names[g]}</h3><span>${gs ? `${gs.n}/${gs.of} · ${gs.avg.toFixed(0)}/100` : `0/${groupItems.length}`}</span></div>${rows}`;
  }).join("");

  $("#metric-list").innerHTML = html || `<div class="hint" style="padding:22px">В этом фильтре нет пунктов.</div>`;
  const sc = state.scores;
  const normTxt = state.view === "misc" ? (state.norm === "asian" ? "Азия / ЦА" : "Европа · Rizza")
    : state.view === "dimorphism" ? `${state.dimoVariant === "weighted" ? "Взвешенная · 11" : "Rizza · 15"} (${state.gender === "female" ? "жен." : "муж."})`
    : (state.norm === "asian" ? "Азия / ЦА (единые штрафы)" : "Европа · Rizza");
  $("#measured-count").textContent = `${normTxt} · оценено ${sc.ratedCount} из ${items.length} (${sc.autoCount} авто + ${sc.manualRatedCount} вручную) · сумма ${sc.earnedSum.toFixed(1)} / ${sc.maxSum.toFixed(0)}`;
}

function legend(m, r, s) {
  if (state.view === "profile") return profileLegend(m, r, s);
  if (state.view === "misc" || state.view === "angularity" || state.view === "dimorphism") {
    const it = currentPillarItems().find((x) => x.code === r?.code);
    return it ? pillarLegend(it, s) : "";
  }
  const vals = state.result.partVals[m.code] || [];
  const rows = m.parts.map((p, i) => {
    const v = vals[i];
    const txt = isAngular(p) ? `${v.toFixed(1)}°` : `${v.toFixed(0)} px`;
    return `<div class="lg-row"><span class="sw" style="background:${COLORS[p.label] || "#fff"}"></span><b>${p.label}</b> ${p.ru}<span class="lg-v">${txt}</span></div>`;
  }).join("");
  const keys = editableKeys(m, state.P);
  const ideal = tiersFor(r, state.norm)[1];
  const tiltNote = m.parts.some((p) => p.kind === "tilt") ? `<div class="lg-note">Градусы наклона: плюс — внешний конец выше внутреннего, минус — ниже. Пунктир — горизонталь по линии зрачков.</div>` : "";
  const hairNote = keys.includes("trichion") ? `<div class="lg-note">Линия волос ${state.hairManual ? "поставлена вручную" : state.hairAuto ? "найдена автоматически" : "оценена по форме лба"} — если стоит неточно, подвинь её.</div>` : "";
  const boneKeys = ["gonA", "gonB", "templeA", "templeB", "chinA", "chinB", "chinCornerA", "chinCornerB"];
  const manualNote = r.mediapipe_auto === false && keys.some((k) => boneKeys.includes(k) && !state.touched.has(k))
    ? `<div class="lg-note">По 2D-фото костные углы челюсти и виски под волосами определяются неточно — проверь жёлтые точки и поправь при необходимости.</div>` : "";
  const selfieNote = SELFIE_SENSITIVE.has(r.code)
    ? `<div class="lg-note">Чувствительно к дистанции: на селфи с 30 см основание носа кажется шире до +30% (Ward et al., 2018).</div>` : "";
  const zygoNote = r.code === "ZYGO SETNESS"
    ? `<div class="lg-note">Высота скул зависит от вертикального положения точек скул — при необходимости сдвинь их на самую выступающую часть скуловой дуги.</div>` : "";
  const browSetNote = r.code === "BROW SETNESS"
    ? `<div class="lg-note">Формула использует смыкание губ (стомион) и нижний край начала брови — при необходимости проверь положение точек у нижнего края волосков.</div>` : "";
  const neckNote = r.code === "NECK WIDTH"
    ? `<div class="lg-note">У MediaPipe нет точек шеи — поставь жёлтые точки точно на края верхней/средней части шеи (чуть ниже углов челюсти).</div>` : "";
  const mcaNote = r.code === "MCA"
    ? `<div class="lg-note">Слёзное мясцо занимает 4–6 px на обычном портрете — приблизь фото (до 6×) и проверь точки внутреннего уголка глаза.</div>` : "";
  return `<div class="legend">${rows}
    <div class="lg-formula">${m.formulaText} = <b>${fmtVal(s.value, r.unit)}</b> · идеал ${fmtRange(ideal, r.unit)} · тир ${s.tier} из 7 · ${s.score.toFixed(0)} баллов · вес ${(s.weight * 100).toFixed(1)}%</div>
    ${tiltNote}${hairNote}${manualNote}${selfieNote}${zygoNote}${browSetNote}${neckNote}${mcaNote}<div class="lg-note">Жёлтые точки на фото — все точки этого замера. Перетащи, если какая-то стоит неточно.</div></div>`;
}

function renderProfileList() {
  const sheet = state.profileSheet;
  const per = state.scores.perMetric;
  const isV2 = state.scoringSystem === "v2" && state.v2Sheet;
  let measured = 0;
  let html = Object.keys(P_GROUP_RU).map((g) => {
    const rows = sheet.metrics.filter((r) => r.group === g).map((r) => {
      const m = PROFILE_METRICS.find((x) => x.code === r.code);
      const s = per[r.code];
      const ideal = fmtProfileIdeal(r, state.gender);
      if (!s) {
        return `<div class="metric na"><div><div class="m-title">${r.ru}</div><div class="m-code">${r.name}</div></div>
          <div class="m-val"><small>${m?.na || "нет данных"}</small></div><span class="tier na">—</span></div>`;
      }
      measured++;
      const act = state.active === r.code ? " active" : "";
      const scoreTxt = state.mode === "smooth" ? `${s.score100.toFixed(0)}%` : fmtTierLabel(s.tier);
      const pos = profileRangePercent(s, r, state.gender);
      const barCls = profileBarClass(r);
      const valTxt = fmtProfileVal(s, r);
      return `<div class="metric${act}" data-code="${r.code}">
        <div><div class="m-title">${r.ru}</div><div class="m-code">${r.name}${r.gender_dependent ? ` · ${state.gender === "female" ? "жен." : "муж."}` : ""}</div></div>
        <div class="range-wrap" title="Значение ${valTxt} · идеал ${ideal}"><div class="${barCls}"><i class="range-thumb" style="left:${pos.toFixed(1)}%"></i></div></div>
        <div class="m-val"><b>${valTxt}</b><small>идеал ${ideal}</small></div>
        <span class="tier ${tierBadgeClass(s.tier)}">${scoreTxt}</span>
        <div class="m-detail">${act ? legend(m, r, s) : ""}</div>
      </div>`;
    }).join("");
    const gs = state.scores.groupScores[g];
    const subLabel = isV2 ? P_GROUP_SUB_V2[g] : P_GROUP_SUB[g];
    return `<div class="metric-group-title"><h3>${P_GROUP_RU[g]}</h3><span>${subLabel}${gs ? ` · ${gs.avg.toFixed(0)}/100` : ""}</span></div>${rows}`;
  }).join("");

  if (isV2) {
    const earItems = state.v2Sheet.harmony_supplement?.profile_items || [];
    const suppScores = state.scores.suppScores || {};
    const earRows = earItems.map((it) => {
      const s = suppScores[it.code];
      const act = state.active === it.code ? " active" : "";
      if (!s) {
        return `<div class="metric unrated${act}" data-code="${it.code}">
          <div><div class="m-title">${esc(it.ru)}</div><div class="m-code">${it.code} · разметь верх/мочку уха или выбери тир</div><div class="m-hint">Нажми, чтобы разметить ухо или поставить тир</div></div>
          <div class="range-wrap"><div class="range-bar onesided" style="opacity:.25"></div></div>
          <div class="m-val"><b>—</b><small>T1 = 96</small></div>
          <span class="tier unrated">Оценить</span>
          <div class="m-detail">${act ? v2SuppLegend(it, null) : ""}</div>
        </div>`;
      }
      measured++;
      const pos = Math.max(2, Math.min(98, 100 - s.score100)).toFixed(1);
      const badge = state.mode === "smooth" ? `${s.score100.toFixed(0)}%` : fmtTierLabel(s.tier);
      return `<div class="metric${act}" data-code="${it.code}">
        <div><div class="m-title">${esc(it.ru)}</div><div class="m-code">${it.code} · ухо (Ayna v2)</div></div>
        <div class="range-wrap" title="${esc(it.ideal_text)}"><div class="range-bar onesided"><i class="range-thumb" style="left:${pos}%"></i></div></div>
        <div class="m-val"><b>${esc(s.valText || `${s.score100.toFixed(0)} / 96`)}</b><small>${esc(it.ideal_text)}</small></div>
        <span class="tier ${tierBadgeClass(s.tier)}">${badge}</span>
        <div class="m-detail">${act ? v2SuppLegend(it, s) : ""}</div>
      </div>`;
    }).join("");
    const egs = state.scores.groupScores?.V2_EAR;
    html += `<div class="metric-group-title"><h3>Посадка и ось уха (Ayna v2)</h3><span>6% профиля${egs ? ` · ${egs.avg.toFixed(0)}/100` : " · ждёт разметки уха"}</span></div>${earRows}`;
  }

  $("#metric-list").innerHTML = html;
  const gLabel = state.gender === "female" ? "жен." : "муж.";
  $("#measured-count").textContent = isV2
    ? `Ayna v2 · Профиль (${gLabel}) · посчитано ${measured} из ${sheet.metrics.length + 2}`
    : `Европа (${gLabel}, только европейские тиры) · посчитано ${measured} из ${sheet.metrics.length} · сумма ${state.scores.earnedSum.toFixed(1)} / ${state.scores.maxSum.toFixed(0)}`;
}

function renderList() {
  if (state.view === "profile") return renderProfileList();
  if (state.view === "misc" || state.view === "angularity" || state.view === "dimorphism") return renderPillarList();
  if (state.view === "overall") return;
  const { sheet } = state;
  const per = state.scores.perMetric;
  const isV2 = state.scoringSystem === "v2" && state.v2Sheet;
  let measured = 0;
  let html = Object.keys(GROUP_RU).map((g) => {
    const rows = sheet.ratios.filter((r) => r.group === g).map((r) => {
      const m = METRICS.find((x) => x.code === r.code);
      const s = per[r.code];
      const ideal = fmtRange(tiersFor(r, state.norm)[1], r.unit);
      if (!s) {
        return `<div class="metric na"><div><div class="m-title">${m.ru}</div><div class="m-code">${r.code}</div></div>
          <div class="m-val"><small>${m.na || m.naMsg || "нет данных"}</small></div><span class="tier na">—</span></div>`;
      }
      measured++;
      const act = state.active === r.code ? " active" : "";
      const needsVerify = (r.mediapipe_auto === false || r.mediapipe_auto === "partial")
        && editableKeys(m, state.P).some((k) => UNRELIABLE_KEYS.has(k) && !state.touched.has(k));
      const scoreTxt = state.mode === "smooth" ? `${s.score.toFixed(0)} баллов` : fmtTierLabel(s.tier);
      const pos = rangePercent(s.value, r, state.norm);
      const barCls = r.tier_mode === "one_sided_diff" ? "range-bar onesided" : "range-bar";
      return `<div class="metric${act}${needsVerify ? " manual" : ""}" data-code="${r.code}">
        <div><div class="m-title">${m.ru}</div><div class="m-code">${r.code}</div></div>
        <div class="range-wrap" title="Значение ${fmtVal(s.value, r.unit)} · идеал ${ideal}"><div class="${barCls}"><i class="range-thumb" style="left:${pos.toFixed(1)}%"></i></div></div>
        <div class="m-val"><b>${fmtVal(s.value, r.unit)}</b><small>идеал ${ideal}</small></div>
        <span class="tier ${tierBadgeClass(s.tier)}">${scoreTxt}</span>
        <div class="m-detail">${act ? legend(m, r, s) : ""}</div>
      </div>`;
    }).join("");
    const gs = state.scores.groupScores[g];
    const subTxt = isV2 ? GROUP_SUB_V2[g] : GROUP_SUB[g];
    return `<div class="metric-group-title"><h3>${GROUP_RU[g]}</h3><span>${subTxt}${gs ? ` · ${gs.avg.toFixed(0)}/100` : ""}</span></div>${rows}`;
  }).join("");

  if (isV2) {
    const suppItems = state.v2Sheet.harmony_supplement?.frontal_items || [];
    const suppScores = state.scores.suppScores || {};
    const suppRows = suppItems.map((it) => {
      const s = suppScores[it.code];
      const act = state.active === it.code ? " active" : "";
      if (!s) {
        return `<div class="metric unrated${act}" data-code="${it.code}">
          <div><div class="m-title">${esc(it.ru)}</div><div class="m-code">${it.code} · можно выбрать вручную</div></div>
          <div class="range-wrap"><div class="range-bar onesided" style="opacity:.25"></div></div>
          <div class="m-val"><b>—</b><small>${esc(it.ideal_text)}</small></div>
          <span class="tier unrated">Оценить</span>
          <div class="m-detail">${act ? v2SuppLegend(it, null) : ""}</div>
        </div>`;
      }
      measured++;
      const pos = Math.max(2, Math.min(98, 100 - s.score100)).toFixed(1);
      const badge = state.mode === "smooth" ? `${s.score100.toFixed(0)} баллов` : fmtTierLabel(s.tier);
      return `<div class="metric${act}" data-code="${it.code}">
        <div><div class="m-title">${esc(it.ru)}</div><div class="m-code">${it.code} · ${s.manual ? "вручную" : "авто v2"}</div></div>
        <div class="range-wrap" title="${esc(it.ideal_text)}"><div class="range-bar onesided"><i class="range-thumb" style="left:${pos}%"></i></div></div>
        <div class="m-val"><b>${esc(s.valText || `${s.score100.toFixed(0)} / 96`)}</b><small>идеал ${esc(it.ideal_text)}</small></div>
        <span class="tier ${tierBadgeClass(s.tier)}">${badge}</span>
        <div class="m-detail">${act ? v2SuppLegend(it, s) : ""}</div>
      </div>`;
    }).join("");
    const sgs = state.scores.groupScores?.V2_SUPP;
    html += `<div class="metric-group-title"><h3>Доп. пропорции (Ayna v2)</h3><span>10% балла${sgs ? ` · ${sgs.avg.toFixed(0)}/100` : ""}</span></div>${suppRows}`;
  }

  $("#metric-list").innerHTML = html;
  const normLabel = state.norm === "european" ? "Европа" : "Азия / ЦА";
  $("#measured-count").textContent = isV2
    ? `Ayna v2 (${normLabel}, ${state.gender === "female" ? "жен." : "муж."}) · посчитано ${measured} из ${sheet.ratios.length + 5}`
    : `${normLabel} (муж.) · посчитано ${measured} из ${sheet.ratios.length} · нажми на метрику, чтобы увидеть замер`;
}

$("#metric-list").addEventListener("click", (e) => {
  const zHead = e.target.closest("[data-zone-toggle]");
  if (zHead) {
    const key = zHead.dataset.zoneToggle;
    if (state.collapsedZones.has(key)) state.collapsedZones.delete(key);
    else state.collapsedZones.add(key);
    renderPillarList();
    return;
  }
  const v2Btn = e.target.closest("[data-v2-tier]");
  if (v2Btn) {
    e.stopPropagation();
    const code = v2Btn.dataset.v2Code;
    const raw = v2Btn.dataset.v2Tier;
    if (raw === "auto") delete state.v2ManualTiers[code];
    else state.v2ManualTiers[code] = parseFloat(raw);
    render();
    return;
  }
  const pillarBtn = e.target.closest("[data-pillar-tier]");
  if (pillarBtn) {
    e.stopPropagation();
    const id = Number(pillarBtn.dataset.itemId);
    const raw = pillarBtn.dataset.pillarTier;
    const map = state.view === "misc" ? state.miscManualTiers : state.view === "angularity" ? state.angManualTiers : state.dimoManualTiers;
    if (raw === "auto") delete map[id];
    else map[id] = Number(raw);
    render();
    return;
  }
  const manualBtn = e.target.closest("[data-manual-tier]");
  if (manualBtn) {
    e.stopPropagation();
    const code = manualBtn.dataset.metric;
    const raw = manualBtn.dataset.manualTier;
    if (raw === "auto") delete state.profileManualTiers[code];
    else state.profileManualTiers[code] = Number(raw);
    render();
    return;
  }
  const row = e.target.closest(".metric[data-code]"); if (!row) return;
  setActive(row.dataset.code);
});

$("#overall-view").addEventListener("click", (e) => {
  const sysBtn = e.target.closest("[data-ov-sys]");
  if (sysBtn) { setScoringSystem(sysBtn.dataset.ovSys); return; }
  const fBtn = e.target.closest("[data-ov-formula]");
  if (fBtn) { state.overallFormula = fBtn.dataset.ovFormula; render(); return; }
  const jBtn = e.target.closest("[data-ov-jump]");
  if (jBtn) { switchAnalysisView(jBtn.dataset.ovJump); return; }
  const cBtn = e.target.closest("[data-ov-clear]");
  if (cBtn) { delete state.overallManual[cBtn.dataset.ovClear]; render(); return; }
  if (e.target.closest("#ov-reset-all")) { state.overallManual = {}; render(); }
});
$("#overall-view").addEventListener("change", (e) => {
  const inp = e.target.closest("[data-ov-input]");
  if (!inp) return;
  const k = inp.dataset.ovInput;
  const raw = inp.value.trim();
  if (raw === "") { delete state.overallManual[k]; render(); return; }
  const val = Number(raw);
  if (Number.isFinite(val)) {
    state.overallManual[k] = Math.max(0, Math.min(10, val));
    render();
  }
});

function renderWarnings() {
  if (state.view === "misc" || state.view === "angularity" || state.view === "dimorphism" || state.view === "overall") {
    const w = [];
    const info = (t) => `<div class="ok" style="background:#f4f4f5;color:#52525b">${t}</div>`;
    const gate = state.miscCV?.gate;
    if (!state.sessions.frontal?.image) w.push("Фото анфас не загружено — авто-замеры отключены, доступны только ручные тиры.");
    if (gate?.warnings?.length) w.push(...gate.warnings);
    if (state.view === "angularity" || state.view === "dimorphism") {
      if (!state.sessions.profile?.image) w.push("Боковой профиль ещё не размечен — профильные пункты (глубина лица, рамус, NFA, гониальный угол) временно скрыты или ждут ручной оценки.");
      if (state.view === "dimorphism" && state.scores?.ogreWarning) w.push("Высокий диморфизм (≥8.8/10): лучший визуальный баланс обычно даёт сочетание сильного каркаса с чистой кожей и ухоженными волосами, без ухода в избыточную грубость.");
    }
    const sc = state.scores;
    let statusLine = "";
    if (state.view === "overall") {
      statusLine = info("Итог объединяет все доступные пиллары. Неразмеченные ручные пункты честно исключаются из расчёта.");
    } else if (sc) {
      const rem = sc.manualTotalCount - sc.manualRatedCount;
      statusLine = rem > 0
        ? info(`Единая шкала штрафов для всех. Посчитано ${sc.autoCount} авто + ${sc.manualRatedCount} вручную; осталось ${rem} ручных (неразмеченные не портят балл).`)
        : `<div class="ok">Единая шкала штрафов · все пункты размечены (${sc.ratedCount}).</div>`;
    }
    $("#warnings").innerHTML = w.map((t) => `<div>${esc(t)}</div>`).join("") + statusLine;
    return;
  }
  if (state.view === "profile") {
    const r = state.result, w = [];
    if (state.profileAlign === "fh" && Math.abs(r.rawFhDeg) > 12) {
      w.push(`Наклон FH ${r.rawFhDeg >= 0 ? "+" : ""}${r.rawFhDeg.toFixed(1)}° довольно большой — проверь, что Порион стоит по ВЕРХНЕМУ краю слухового прохода (выше козелка), а Орбитале на КОСТНОМ крае ниже века. Либо переключись на «Горизонт фото (NHP)».`);
    } else if (state.profileAlign === "nhp" && Math.abs(r.rawFhDeg) > 10 && Math.abs(state.profileTiltDeg) < 2) {
      w.push(`Похоже, голова наклонена (FH ${r.rawFhDeg >= 0 ? "+" : ""}${r.rawFhDeg.toFixed(1)}°) — подстрой ползунок наклона или включи «По Франкфурту (FH)».`);
    }
    if (state.exifFocal35 && state.exifFocal35 < 35) {
      w.push(`Широкоугольная камера (${state.exifFocal35} мм экв.) — при съёмке вблизи проекция носа кажется больше, а челюсть и ухо уходят назад.`);
    }
    const info = (t) => `<div class="ok" style="background:#f4f4f5;color:#52525b">${t}</div>`;
    const alignInfo = info(`Выравнивание кадра: ${state.profileAlign === "fh" ? `По Франкфурту (FH ${r.rawFhDeg >= 0 ? "+" : ""}${r.rawFhDeg.toFixed(1)}°)` : "Горизонт фото (NHP)"} · итого поворот ${r.appliedDeg >= 0 ? "+" : ""}${r.appliedDeg.toFixed(1)}°.`);
    const guideNote = state.profileGuide.placed.size < PROFILE_POINTS.length
      ? `<div>Размечено ${state.profileGuide.placed.size} из ${PROFILE_POINTS.length} точек вручную — нетронутые точки стоят на базовом шаблоне.</div>`
      : `<div class="ok">Все ${PROFILE_POINTS.length} точки профиля размечены.</div>`;
    const normNote = info("Профиль оценивается по европейским нормам (муж. / жен.). Готовых азиатских 7-тировых таблиц профиля не существует — сдвиги для Азии указаны справочно в карточке каждой метрики.");
    $("#warnings").innerHTML = w.map((t) => `<div>${t}</div>`).join("") + alignInfo + guideNote + normNote;
    return;
  }
  const r = state.result, w = [], pose = state.pose;
  if (state.multi) w.push("На фото несколько лиц — взял самое крупное.");
  if (Math.abs(r.rollDeg) > 6) {
    w.push(`Голова наклонена на ${Math.abs(r.rollDeg).toFixed(0)}° — выровнял автоматически${Math.abs(r.rollDeg) > 10 ? ", но при сильном наклоне углы и трети искажаются" : ", но лучше переснять"}.`);
  }
  const yawDeg = pose ? Math.abs(pose.yaw) : null;
  if (pose ? yawDeg > 5 : Math.abs(r.yaw) > 0.04) {
    w.push(`Голова повёрнута в сторону${pose ? ` (~${yawDeg.toFixed(0)}°)` : ""} — ширины и углы (JFA, IAA, наклон глаз) искажены. Нужно строго анфас.`);
  }
  if (pose && Math.abs(pose.pitch) > 6) {
    w.push(`Голова ${pose.pitch > 0 ? "запрокинута" : "опущена"} (~${Math.abs(pose.pitch).toFixed(0)}°) — вертикальные пропорции (трети, подбородок, нос) искажены. Держи камеру на уровне глаз.`);
  }
  if (state.foreheadCut) w.push("Лоб обрезан кадром — верхняя треть и полная высота лица посчитаны по оценке. Нужно фото, где видна линия волос.");
  if (r.mouthOpen > 0.06) w.push("Рот приоткрыт — метрики губ и нижней трети будут неточными.");
  const sc = (n) => state.blend?.find((c) => c.categoryName === n)?.score || 0;
  if ((sc("mouthSmileLeft") + sc("mouthSmileRight")) / 2 > 0.35) w.push("Похоже на улыбку — она меняет рот, скулы и глаза. Нужно нейтральное лицо.");
  if (sc("browInnerUp") > 0.35 || (sc("browOuterUpLeft") + sc("browOuterUpRight")) / 2 > 0.35 || (sc("browDownLeft") + sc("browDownRight")) / 2 > 0.45) {
    w.push("Брови приподняты или нахмурены — это искажает наклон, посадку бровей и трети лица.");
  }
  if ((sc("eyeBlinkLeft") + sc("eyeBlinkRight")) / 2 > 0.35 || (sc("eyeSquintLeft") + sc("eyeSquintRight")) / 2 > 0.65) {
    w.push("Глаза прищурены или полузакрыты — это искажает форму глаза (EAR).");
  }
  if (state.exifFocal35 && state.exifFocal35 < 35) {
    w.push(`Широкоугольная камера (${state.exifFocal35} мм экв.) — при съёмке вблизи нос визуально шире до +30%, а скулы у́же (Ward et al., 2018). Лучше снимать с ≥1.5 м на зум 2×.`);
  }
  const info = (t) => `<div class="ok" style="background:#f4f4f5;color:#52525b">${t}</div>`;
  const hair = state.hairManual ? info("Линия волос поставлена вручную.")
    : state.hairAuto ? info("Линия волос найдена автоматически. Если чёлка или залысины сбили её — выбери «Верхняя треть» и подвинь точку.")
    : `<div>Линию волос не удалось найти — она оценена по форме лба. Выбери «Верхняя треть» и поставь точку на границу роста волос.</div>`;
  const manualHint = ["gonA", "gonB", "templeA", "templeB"].some((k) => !state.touched.has(k))
    ? info("Углы челюсти и виски нейросеть ставит приближённо по коже и волосам — проверь метрики с пометкой «проверь точки».")
    : "";
  $("#warnings").innerHTML = (w.map((t) => `<div>${t}</div>`).join("") || `<div class="ok">Поза и выражение в порядке.</div>`) + hair + manualHint;
}

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c]));

function exportReportHtml() {
  if (!state.scores) return;
  if (state.view === "overall") {
    downloadFullReport(state);
    return;
  }
  const v = state.view;
  const isP = v === "profile";
  const isPillar = v === "misc" || v === "angularity" || v === "dimorphism";
  const isOv = v === "overall";
  if ((v === "frontal" || isP) && (!state.result || !state.image)) return;

  const { scores, result } = state;
  const { names: gNames, subs: gSubs } = groupsForView();
  const normLabel = isP
    ? `Только европейские нормы (${state.gender === "female" ? "жен." : "муж."}) · Выравнивание: ${state.profileAlign === "fh" ? "FH" : "NHP"} (${result.appliedDeg >= 0 ? "+" : ""}${result.appliedDeg.toFixed(1)}°)`
    : isOv
      ? `${state.norm === "asian" ? "Азия / ЦА" : "Европа"} · ${state.gender === "female" ? "жен." : "муж."} · ${state.overallFormula === "power" ? "Power Mean" : "Rizza (штраф)"}`
      : (state.norm === "european" ? "Европа" : "Азия / ЦА (единые штрафы)");
  const modeLabel = isOv ? "4 пиллара" : (state.mode === "smooth" ? "Плавный балл" : "По тирам таблицы");
  const now = new Date();
  const dateStr = now.toISOString().slice(0, 10);
  const stamp = now.toLocaleString("ru-RU");
  const imgSrc = state.image || state.sessions.frontal?.image || state.sessions.profile?.image;
  const photoUrl = imgSrc ? imgSrc.toDataURL("image/jpeg", 0.88) : "";
  const warnsHtml = [...document.querySelectorAll("#warnings > div")].map((d) => {
    const ok = d.classList.contains("ok");
    return `<div class="w${ok ? " ok" : ""}">${esc(d.textContent)}</div>`;
  }).join("");

  let mainScoreText = "0.0", mainScoreOf = "из 100", dashVal = 326.7;
  let groupsHtml = "", listHtml = "";

  if (isOv) {
    const ov = scores.ov;
    mainScoreText = ov.total10.toFixed(2);
    mainScoreOf = "из 10";
    dashVal = 326.7 * (1 - ov.total100 / 100);
    const pNames = { harmony: "Harmony", features: "Misc / Features", angularity: "Angularity", dimorphism: "Dimorphism" };
    groupsHtml = Object.entries(ov.weights).map(([k, w]) => {
      const val = ov.rawScores[k];
      const pct = val != null ? (val / 10) * 100 : 0;
      return `<div class="sub"><div class="sub-top"><span>${esc(pNames[k])} · <small>${(w * 100).toFixed(0)}%</small></span><b>${val != null ? `${val.toFixed(2)} / 10` : "—"}</b></div><div class="bar"><i style="width:${pct.toFixed(1)}%"></i></div></div>`;
    }).join("");
    const ovRows = Object.entries(ov.weights).map(([k, w]) => {
      const val = ov.rawScores[k], contrib = ov.contributions[k], imp = ov.impacts[k];
      return `<div class="row"><div><b>${esc(pNames[k])}</b><div class="code">Вес ${(w * 100).toFixed(0)}% · вклад ${contrib != null ? contrib.toFixed(2) : "—"}</div></div><div class="rwrap"><div class="rbar onesided"><i style="left:${val != null ? (100 - val * 10).toFixed(1) : 50}%"></i></div></div><div class="val"><b>${val != null ? val.toFixed(2) : "—"}</b><small>${imp != null ? `+${imp.toFixed(2)} до 10` : ""}</small></div><span class="tier ${val >= 7 ? "t1" : val >= 5 ? "t3" : val != null ? "t4" : "na"}">${val != null ? `${(val * 10).toFixed(0)}%` : "—"}</span></div>`;
    }).join("");
    listHtml = `<div class="ghead"><h3>Сводка по 4 пилларам</h3><span>${state.overallFormula === "power" ? "Power Mean" : `Отклонение ${ov.weightedDeviation.toFixed(2)} · штраф −${ov.imbalancePenalty.toFixed(2)}`}</span></div>${ovRows}`;
  } else if (isPillar) {
    mainScoreText = scores.total.toFixed(1);
    dashVal = 326.7 * (1 - scores.total / 100);
    groupsHtml = Object.keys(gNames).map((g) => {
      const s = scores.groupScores[g];
      if (!s) return "";
      return `<div class="sub"><div class="sub-top"><span>${esc(gNames[g])} · <small>${s.n}/${s.of}</small></span><b>${s.avg.toFixed(0)} / 100</b></div><div class="bar"><i style="width:${s.avg.toFixed(1)}%"></i></div></div>`;
    }).join("");
    const items = currentPillarItems();
    const isV2 = state.scoringSystem === "v2" && state.v2Sheet;
    const catField = isV2 ? "zone" : "category";
    listHtml = Object.keys(gNames).map((g) => {
      const gItems = items.filter((it) => it[catField] === g);
      if (!gItems.length) return "";
      const rows = gItems.map((it) => {
        const s = scores.perMetric[it.code];
        if (!s) return `<div class="row na"><div><b>${esc(it.ru)}</b><div class="code">${esc(it.code)} · не оценено</div></div><div class="val"><small>${isV2 ? "T1 = 96" : `макс +${it.scores[0]}`}</small></div><span class="tier na">—</span></div>`;
        const pos = Math.max(2, Math.min(98, 100 - s.score100)).toFixed(1);
        const ptsTxt = isV2 ? `${s.score100.toFixed(0)} / 96` : `${s.points >= 0 ? "+" : ""}${s.points.toFixed(1)} б.`;
        return `<div class="row"><div><b>${esc(it.ru)}</b><div class="code">${esc(it.code)} · ${s.manual ? "вручную" : "авто"}</div></div><div class="rwrap"><div class="rbar onesided"><i style="left:${pos}%"></i></div></div><div class="val"><b>${s.valText ? esc(s.valText) : ptsTxt}</b><small>${s.valText ? ptsTxt : (isV2 ? "" : `макс +${s.maxPoints}`)}</small></div><span class="tier ${tierBadgeClass(s.tier)}">${fmtTierLabel(s.tier)}</span></div>`;
      }).join("");
      const gs = scores.groupScores[g];
      return `<div class="ghead"><h3>${esc(gNames[g])}</h3><span>${gs ? `${gs.n}/${gs.of} · ${gs.avg.toFixed(0)}/100` : `0/${gItems.length}`}</span></div>${rows}`;
    }).join("");
  } else {
    mainScoreText = scores.total.toFixed(1);
    dashVal = 326.7 * (1 - scores.total / 100);
    groupsHtml = Object.keys(gNames).map((g) => {
      const s = scores.groupScores[g];
      if (!s) return "";
      return `<div class="sub"><div class="sub-top"><span>${esc(gNames[g])} · <small>${esc(gSubs[g] || "")}</small></span><b>${s.avg.toFixed(0)} / 100</b></div><div class="bar"><i style="width:${s.avg.toFixed(1)}%"></i></div></div>`;
    }).join("");
    listHtml = Object.keys(gNames).map((g) => {
      if (g === "V2_SUPP" || g === "V2_EAR") return "";
      const gs = scores.groupScores[g];
      if (isP) {
        const rows = state.profileSheet.metrics.filter((r) => r.group === g).map((r) => {
          const m = PROFILE_METRICS.find((x) => x.code === r.code);
          const s = scores.perMetric[r.code];
          const ideal = fmtProfileIdeal(r, state.gender);
          if (!s) {
            return `<div class="row na"><div><b>${esc(r.ru)}</b><div class="code">${esc(r.name)}</div></div><div class="val"><small>${esc(m?.na || "нет данных")}</small></div><span class="tier na">—</span></div>`;
          }
          const pos = profileRangePercent(s, r, state.gender).toFixed(1);
          const barCls = r.tier_mode === "two_sided" ? "rbar" : "rbar onesided";
          const badge = state.mode === "smooth" ? `${s.score100.toFixed(0)}%` : fmtTierLabel(s.tier);
          const pVals = (result.partVals[r.code] || []).map((v, idx) => {
            const pt = m.parts[idx];
            return `${esc(pt.label)} ${esc(pt.ru)}: ${esc(profilePartText(pt, v))}`;
          }).join(" · ");
          const aNote = r.asian_note ? `<div class="parts" style="color:#0369a1">Азиатский ориентир: ${esc(r.asian_note)}</div>` : "";
          return `<div class="row">
            <div><b>${esc(r.ru)}</b><div class="code">${esc(r.name)} · ${esc(m.formulaText)}</div><div class="parts">${pVals}</div>${aNote}</div>
            <div class="rwrap"><div class="${barCls}"><i style="left:${pos}%"></i></div></div>
            <div class="val"><b>${esc(fmtProfileVal(s, r))}</b><small>идеал ${esc(ideal)}</small></div>
            <span class="tier ${tierBadgeClass(s.tier)}">${esc(badge)}</span>
          </div>`;
        }).join("");
        return `<div class="ghead"><h3>${esc(gNames[g])}</h3><span>${esc(gSubs[g] || "")}${gs ? ` · ${gs.avg.toFixed(0)}/100` : ""}</span></div>${rows}`;
      }
      const rows = state.sheet.ratios.filter((r) => r.group === g).map((r) => {
        const m = METRICS.find((x) => x.code === r.code);
        const s = scores.perMetric[r.code];
        const ideal = fmtRange(tiersFor(r, state.norm)[1], r.unit);
        if (!s) {
          return `<div class="row na"><div><b>${esc(m.ru)}</b><div class="code">${esc(r.code)}</div></div><div class="val"><small>${esc(m.na || m.naMsg || "нет данных")}</small></div><span class="tier na">—</span></div>`;
        }
        const pos = rangePercent(s.value, r, state.norm).toFixed(1);
        const barCls = r.tier_mode === "one_sided_diff" ? "rbar onesided" : "rbar";
        const badge = state.mode === "smooth" ? `${s.score.toFixed(0)} б.` : fmtTierLabel(s.tier);
        const pVals = (result.partVals[r.code] || []).map((v, idx) => {
          const pt = m.parts[idx];
          return `${esc(pt.label)} ${esc(pt.ru)}: ${isAngular(pt) ? v.toFixed(1) + "°" : v.toFixed(0) + " px"}`;
        }).join(" · ");
        return `<div class="row">
          <div><b>${esc(m.ru)}</b><div class="code">${esc(r.code)} · ${esc(m.formulaText)}</div><div class="parts">${pVals}</div></div>
          <div class="rwrap"><div class="${barCls}"><i style="left:${pos}%"></i></div></div>
          <div class="val"><b>${esc(fmtVal(s.value, r.unit))}</b><small>идеал ${esc(ideal)}</small></div>
          <span class="tier ${tierBadgeClass(s.tier)}">${esc(badge)}</span>
        </div>`;
      }).join("");
      return `<div class="ghead"><h3>${esc(gNames[g])}</h3><span>${esc(gSubs[g] || "")}${gs ? ` · ${gs.avg.toFixed(0)}/100` : ""}</span></div>${rows}`;
    }).join("");
  }

  const dash = dashVal.toFixed(2);
  const viewBadge = isP
    ? `${Object.values(scores.perMetric).filter(Boolean).length} из ${state.profileSheet.metrics.length} профиля`
    : isPillar ? `${VIEW_TITLES[v]} (${scores.ratedCount} замерено)`
    : isOv ? "Общий балл по 4 пилларам"
    : "Все соотношения анфас";
  const fileSuffix = isP ? `profile-${state.gender}` : isPillar || isOv ? `${v}-${state.norm}` : state.norm;

  const html = `<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Отчёт анализа лица (${esc(dateStr)})</title>
  <style>
    :root{--ink:#18181b;--muted:#71717a;--soft:#a1a1aa;--line:#e4e4e7;--t1:#15803d;--t2:#4d7c0f;--t3:#a16207;--t4:#c2410c;--t5:#b91c1c}
    *{box-sizing:border-box} body{margin:0;padding:32px 20px;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;color:var(--ink);background:#f6f8fc;line-height:1.45}
    .wrap{max-width:980px;margin:0 auto;display:grid;gap:20px}
    .card{background:#fff;border:1px solid var(--line);border-radius:20px;padding:24px;box-shadow:0 6px 24px -12px rgba(24,24,27,.12)}
    .head{display:flex;justify-content:space-between;align-items:flex-end;gap:16px;flex-wrap:wrap}
    .head h1{margin:0;font-size:28px;font-weight:600;letter-spacing:-.02em} .meta{color:var(--muted);font-size:13px;margin-top:4px}
    .top{display:grid;grid-template-columns:240px 1fr;gap:24px;align-items:start}
    .photo{width:100%;border-radius:14px;display:block;border:1px solid var(--line)}
    .score-box{display:grid;grid-template-columns:auto 1fr;gap:24px;align-items:center}
    .ring{position:relative;width:140px;height:140px} .ring svg{width:100%;height:100%;transform:rotate(-90deg)}
    .ring .v{position:absolute;inset:0;display:grid;place-items:center;text-align:center} .ring .num{font-size:38px;font-weight:700;line-height:1} .ring .of{font-size:11px;color:var(--soft)}
    .subs{display:grid;gap:12px} .sub-top{display:flex;justify-content:space-between;font-size:13px;margin-bottom:4px} .sub-top small{color:var(--soft)}
    .bar{height:6px;border-radius:99px;background:#f4f4f5;overflow:hidden} .bar i{display:block;height:100%;background:var(--ink);border-radius:99px}
    .warns{display:grid;gap:6px;margin-top:16px} .w{font-size:13px;padding:9px 12px;border-radius:10px;background:#fff7ed;color:#9a3412} .w.ok{background:#f0fdf4;color:#166534}
    .ghead{padding:18px 0 8px;display:flex;justify-content:space-between;align-items:baseline;border-bottom:1px solid var(--line)} .ghead h3{margin:0;font-size:18px} .ghead span{font-size:13px;color:var(--soft)}
    .row{display:grid;grid-template-columns:minmax(180px,1.25fr) minmax(110px,1fr) auto auto;gap:14px;align-items:center;padding:12px 0;border-bottom:1px solid #f4f4f5}
    .row.na{grid-template-columns:1fr auto auto;opacity:.65}
    .code,.parts{font-size:12px;color:var(--soft)} .parts{margin-top:2px}
    .rwrap{padding:4px 0} .rbar{position:relative;width:100%;height:7px;border-radius:999px;background:linear-gradient(90deg,rgba(217,139,139,.35) 0%,#d98b8b 8%,#d7a675 22%,#7fa88e 35%,#5f9a88 50%,#7fa88e 65%,#d7a675 78%,#d98b8b 92%,rgba(217,139,139,.35) 100%)}
    .rbar.onesided{background:linear-gradient(90deg,rgba(95,154,136,.5) 0%,#5f9a88 6%,#7fa88e 32%,#d7a675 64%,#d98b8b 92%,rgba(217,139,139,.35) 100%)}
    .rbar i{position:absolute;top:50%;transform:translate(-50%,-50%);width:14px;height:8px;border-radius:999px;background:#fff;border:1.5px solid #3f3f46}
    .val{text-align:right;font-variant-numeric:tabular-nums} .val small{display:block;font-size:12px;color:var(--soft)}
    .tier{min-width:70px;text-align:center;font-size:12px;font-weight:600;padding:4px 10px;border-radius:999px;color:#fff}
    .tier.t1{background:var(--t1)}.tier.t1_5{background:#1e824c}.tier.t2{background:var(--t2)}.tier.t3{background:var(--t3)}.tier.t4{background:var(--t4)}.tier.t5,.tier.t6,.tier.t7{background:var(--t5)}.tier.na{background:#f4f4f5;color:var(--soft)}
    @media(max-width:720px){.top,.score-box{grid-template-columns:1fr}.row{grid-template-columns:1fr auto auto}.rwrap{grid-column:1/-1;order:4}}
    @media print{body{background:#fff;padding:0}.card{box-shadow:none}}
  </style>
</head>
<body>
  <div class="wrap">
    <div class="card head">
      <div><h1>Отчёт анализа лица</h1><div class="meta">${esc(stamp)} · Норма: ${esc(normLabel)} · Режим: ${esc(modeLabel)}</div></div>
      <div class="meta">${esc(viewBadge)}</div>
    </div>
    <div class="card top"${photoUrl ? "" : ' style="grid-template-columns:1fr"'}>
      ${photoUrl ? `<img class="photo" src="${photoUrl}" alt="Фото анализа">` : ""}
      <div>
        <div class="score-box">
          <div class="ring">
            <svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="52" stroke="#f4f4f5" stroke-width="8" fill="none"/><circle cx="60" cy="60" r="52" stroke="#18181b" stroke-width="8" fill="none" stroke-linecap="round" stroke-dasharray="326.7" stroke-dashoffset="${dash}"/></svg>
            <div class="v"><div><div class="num">${mainScoreText}</div><div class="of">${mainScoreOf}</div></div></div>
          </div>
          <div class="subs">${groupsHtml}</div>
        </div>
        <div class="warns">${warnsHtml}</div>
      </div>
    </div>
    <div class="card">${listHtml}</div>
  </div>
</body>
</html>`;
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `harmony-report-${fileSuffix}-${dateStr}.html`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

$("#export-html").addEventListener("click", exportReportHtml);

// ---------- home: back to the analysis ----------
$("#resume").addEventListener("click", () => {
  $("#home").hidden = true;
  $("#analysis").hidden = false;
  if (!state.awaitingUpload && state.image) { syncViewChrome(); render(); }
  window.scrollTo({ top: 0 });
});

// ---------- video export: every measurement on the face with its tier ----------
const VIDEO_SPEEDS = [{ sec: 0.5, ru: "Быстро" }, { sec: 0.9, ru: "Обычно" }, { sec: 1.5, ru: "Медленно" }];
state.videoSpeed = 0.5;
const VIDEO_SECTION_EN = { frontal: "FRONTAL PROFILE", profile: "SIDE PROFILE", misc: "FEATURES", angularity: "ANGULARITY", dimorphism: "DIMORPHISM" };
const VIDEO_SECTIONS = ["frontal", "profile", "misc", "angularity", "dimorphism"];

function videoSectionsAvailable() {
  const hasF = !!state.sessions.frontal?.image;
  const hasP = !!state.sessions.profile?.image;
  return VIDEO_SECTIONS.filter((v) => (v === "profile" ? hasP : hasF));
}

function tierFrame(section, index, count) {
  return {
    image: canvas,
    section,
    name: videoAbbr(state.active) || $("#mbar-name").textContent.trim(),
    score: videoScoreText($("#mbar-val").textContent),
    tier: $("#mbar-tier").textContent.trim(),
    index, count,
  };
}

// The metric's own value from the bar text ("ESR · 45.4% · идеал …" -> "45.4%"):
// drops the code, the ideal range and the "(вручную)" note.
function videoScoreText(raw) {
  const parts = String(raw || "").split(" · ")
    .map((s) => s.replace(/\s*\(вручную\)\s*/, "").trim())
    .filter(Boolean);
  const keep = parts.filter((s) => !/^идеал/i.test(s) && s !== state.active && !/^(Разметь|Ручной тир|Нет данных)/.test(s));
  return keep[0] || "";
}

// Codes of the current section that have a value or a tier (unrated manual items are skipped).
function ratedCodesForVideo() {
  const keep = state.active;
  const out = [];
  for (const code of measurableCodes()) {
    state.active = code;
    $("#mbar-tier").className = "tier unrated"; $("#mbar-tier").textContent = "—";
    renderBar();
    if (!$("#mbar-tier").classList.contains("unrated") && $("#mbar-tier").textContent.trim() !== "—") out.push(code);
  }
  state.active = keep;
  renderBar();
  return out;
}

function openVideoDialog() {
  if (!canMakeVideo()) {
    alert("Этот браузер не умеет записывать видео. Открой сайт в Chrome, Edge или Safari 17+.");
    return;
  }
  const secs = videoSectionsAvailable();
  const curOk = VIDEO_SECTIONS.includes(state.view);
  const wrap = document.createElement("div");
  wrap.className = "vx-backdrop";
  wrap.innerHTML = `
    <div class="vx-card" role="dialog" aria-modal="true" aria-label="Видео с замерами">
      <h3>Видео с замерами</h3>
      <p>Каждый замер по очереди появляется на лице вместе со значением и тиром. Видео в пропорциях фото (ширина 1080) создаётся прямо в браузере — фото никуда не отправляется.</p>
      <div class="vx-speed"><span>Темп</span><div class="toggle" id="vx-speed">${VIDEO_SPEEDS.map((s) => `<button data-s="${s.sec}" class="${s.sec === state.videoSpeed ? "on" : ""}">${s.ru}</button>`).join("")}</div></div>
      <div class="vx-opts">
        ${curOk ? `<button class="btn" data-vx="current">Только этот раздел · ${esc($("#an-title").textContent)}</button>` : ""}
        <button class="btn ${curOk ? "ghost" : ""}" data-vx="all">Весь анализ · ${secs.length} ${secs.length === 1 ? "раздел" : secs.length < 5 ? "раздела" : "разделов"}</button>
      </div>
      <div class="vx-progress" hidden>
        <div class="vx-status">Готовлю…</div>
        <div class="vx-bar"><i></i></div>
      </div>
      <button class="btn ghost small" data-vx="cancel">Отмена</button>
    </div>`;
  document.body.appendChild(wrap);
  const signal = { cancelled: false };
  let running = false;
  const close = () => wrap.remove();
  wrap.addEventListener("click", async (e) => {
    const sp = e.target.closest("#vx-speed button");
    if (sp && !running) {
      state.videoSpeed = Number(sp.dataset.s);
      wrap.querySelectorAll("#vx-speed button").forEach((x) => x.classList.toggle("on", x === sp));
      return;
    }
    const b = e.target.closest("[data-vx]");
    if (!b) return;
    const k = b.dataset.vx;
    if (k === "cancel") { signal.cancelled = true; if (!running) close(); return; }
    if (running) return;
    running = true;
    wrap.querySelector(".vx-opts").hidden = true;
    wrap.querySelector(".vx-speed").hidden = true;
    wrap.querySelector(".vx-progress").hidden = false;
    try {
      await runVideoExport(k === "all" ? secs : [state.view], signal, (txt, frac) => {
        wrap.querySelector(".vx-status").textContent = txt;
        wrap.querySelector(".vx-bar i").style.width = `${Math.round(frac * 100)}%`;
      });
    } catch (err) {
      console.error(err);
      alert(err.message || "Не удалось создать видео.");
    }
    close();
  });
}

async function runVideoExport(sections, signal, report) {
  const origView = state.view, origActive = state.active, origOverlay = state.overlay;
  state.overlay = "lines";
  state.videoStyle = true; // thin white lines and bare numbers while the video is made
  // Pre-pass: which metrics each section shows, so the counter and the progress bar are honest.
  const plan = [];
  for (const v of sections) {
    if (v !== state.view) await switchAnalysisView(v);
    if (state.view !== v) continue;
    const codes = ratedCodesForVideo();
    if (codes.length) plan.push({ view: v, title: $("#an-title").textContent, codes });
  }
  const total = plan.reduce((s, p) => s + p.codes.length, 0);
  if (!total) { state.videoStyle = false; throw new Error("Нет замеров для видео: сначала загрузи фото."); }
  const secPerMetric = state.videoSpeed || 0.5;
  let done = 0;
  let verb = "Создаю видео";
  report(`${verb}… 0 / ${total}`, 0);

  const introImg = state.sessions.frontal?.image || state.sessions.profile?.image || state.image;
  const frames = async function* () {
    for (const p of plan) {
      if (signal.cancelled) return;
      if (p.view !== state.view) await switchAnalysisView(p.view);
      state.overlay = "lines";
      for (let i = 0; i < p.codes.length; i++) {
        if (signal.cancelled) return;
        state.active = p.codes[i];
        draw();
        renderBar();
        yield tierFrame(p.title, i + 1, p.codes.length);
      }
    }
  };

  let result = null;
  try {
    result = await recordMeasurementsVideo({
      frames,
      perMetric: secPerMetric,
      signal,
      onStart: (kind) => {
        if (kind === "record") {
          verb = "Записываю в реальном времени";
          report(`${verb}… 0 / ${total} (≈ ${Math.ceil((total * secPerMetric + 4) / 60)} мин)`, 0);
        }
      },
      // Title lines appear one by one, as in short-form face-analysis edits.
      intro: {
        image: introImg,
        lines: [
          { text: plan.length > 1 ? "FULL PROFILE" : (VIDEO_SECTION_EN[plan[0].view] || "FACE"), k: 1 },
          { text: "FACIAL ANALYSIS", k: 1.35 },
        ],
      },
      outro: () => {
        try {
          const sum = computeAllPillarsSummary();
          const isV2 = state.scoringSystem === "v2" && sum.v2?.ovV2;
          const ov = isV2 ? sum.v2.ovV2 : sum.ovV1;
          if (!ov || !Number.isFinite(ov.total10)) return null;
          // Pillar scores line by line, then OVERALL bigger and the level in brackets.
          const p10 = isV2 ? ov.rawScores : sum.autoPillars;
          const fmt = (x) => (Number.isFinite(x) ? String(Math.round(x * 100) / 100) : null);
          const lines = [["HARMONY", p10?.harmony], ["MISC", p10?.features], ["DIMO", p10?.dimorphism], ["ANG", p10?.angularity]]
            .filter(([, v]) => fmt(v) != null)
            .map(([k, v]) => ({ text: `${k}: ${fmt(v)}`, k: 0.9 }));
          lines.push({ text: `OVERALL: ${ov.total10.toFixed(3)}`, k: 1.35 });
          const lvl = isV2 ? (ov.pslBand?.label || "").match(/\(([A-Z]+)\)/)?.[1] : null;
          if (lvl) lines.push({ text: `(${lvl})`, k: 0.9 });
          return { image: introImg, lines };
        } catch (e) { console.error(e); return null; }
      },
      onProgress: () => {
        done += 1;
        report(`${verb}… ${done} / ${total}`, done / total);
      },
    });
  } finally {
    state.videoStyle = false;
    // Back to where the user was.
    if (state.view !== origView) await switchAnalysisView(origView);
    state.overlay = origOverlay;
    document.querySelectorAll("#overlay-toggle button").forEach((b) => b.classList.toggle("on", b.dataset.v === state.overlay));
    if (measurableCodes().includes(origActive)) state.active = origActive;
    buildHandles();
    render();
  }
  if (!result) return;
  const url = URL.createObjectURL(result.blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `face-measurements.${result.ext}`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

$("#export-video").addEventListener("click", openVideoDialog);
