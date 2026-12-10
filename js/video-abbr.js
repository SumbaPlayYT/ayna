// Short English names for the video captions ("FWHR: 1.96 Tier 1").
// Frontal codes are already abbreviations (ESR, FWHR, CTPR…); ratios written "A : B" become "A/B".

const ABBR = {
  // Frontal: names as they are usually written in face-analysis edits
  "BIGONIAL W": "BIG",
  "BITEMPORAL W": "BIT",
  MTNR: "MOUTH TO NOSE",
  "MW : IPD": "MOUTH TO IPD",
  "MW : BIGONIAL W": "MOUTH TO JAW",
  "MW : CW": "CHIN WIDTH",
  "BROW SPACING": "BROW SPACE",
  "PFL : BIZYGO": "PFL",
  "LL : UL": "UPPER TO LOWER LIP",
  FHWHR: "UPPER THIRD HW",
  "ICD (CONJUNCTIVA)": "ICD",
  "IAA : JFA": "DEVIATION",
  "EME ANGLE": "EME",
  "CANTHAL TILT": "CT",
  "BROW TILT": "BT",
  "BITW : BIGW": "BIT/BIG",

  // Side profile
  GONIAL: "GA",
  NASOFRONTAL: "NFA",
  MPA: "MPA",
  SUBMENTAL: "SCA",
  CONVEXITY_G: "FC-G",
  RAMUS_MAND: "RMR",
  NASOFACIAL: "NFcA",
  NASOLABIAL: "NLA",
  MENTOLABIAL: "MLA",
  TOTAL_CONVEXITY: "TFC",
  ORBITAL_VECTOR: "OV",
  CONVEXITY_N: "FC-N",
  NASAL_PROJ: "NP",
  NASAL_WH: "NWHP",
  E_LINE: "E-LINE",
  H_LINE: "H-LINE",
  S_LINE: "S-LINE",
  BURSTONE: "B-LINE",
  RECESSION_FH: "RFH",
  GONION_MOUTH: "GMR",
  NASOMENTAL: "NMA",
  BROWRIDGE: "BIA",
  NASAL_TIP: "NTA",
  NBSA_SNA: "NBSA-SNA",
  LOWER_THIRD_PROP: "LTP",
  MAXILLA_PROJ: "MPR",
  FACIAL_DEPTH: "FDR",

  // Ayna v2 harmony supplement
  H_BROW_LEN: "BL/BIZYGO",
  H_IRIS_PFL: "PFL/IRIS",
  H_DORSUM_W: "DW/ICD",
  H_RADIX_W: "RW/ICD",
  H_CRANIAL_W: "CW/BIZYGO",
  H_EAR_H: "EAR HEIGHT",
  H_EAR_INC: "EAR TILT",

  // Dimorphism
  D2_JAW_ZYG: "BIGO/BIZYGO",
  D2_FACIAL_IDX: "FI",
  D2_RAMUS: "RAMUS",
  D2_CHIN: "CHIN",
  D2_SUPRA_PROJ: "SOR",
  D2_SUPEROLATERAL: "SLO",
  D2_BROW_COMPLEX: "BROW",
  D2_NECK_ZYG: "NECK/BIZYGO",
  D2_FRONTAL_BONE: "FRONTAL",
  D2_RADIX: "RADIX",
  D2_DORSUM_BASE: "DORSUM",
  D2_EYE_DIM: "EYE DIM",
  D2_FACIAL_HAIR: "FACIAL HAIR",

  // Angularity
  A2_MANDIBLE_FRONT: "JAW (F)",
  A2_MANDIBLE_PROFILE: "JAW (P)",
  A2_GONION_SHARP: "GONION",
  A2_CHIN_ANG: "CHIN",
  A2_ZYGO_LAT: "ZYGO (LAT)",
  A2_ZYGO_ANT: "ZYGO (ANT)",
  A2_OGEE_TAPER: "OGEE",
  A2_FAT_DIST: "LEANNESS",
  A2_BUCCAL: "BUCCAL",
  A2_DEPTH_TEMPLE: "DEPTH",

  // Features (health and framing)
  M2_SKIN_CLARITY: "SKIN",
  M2_SKIN_TONE: "TONE",
  M2_SKIN_COLLAGEN: "COLLAGEN",
  M2_LID_EXPOSURE: "LID",
  M2_HOODING: "HOODING",
  M2_PERIORBITAL: "UNDEREYE",
  M2_MCD_MCS: "MCD",
  M2_SCLERA_LIMBAL: "SCLERA",
  M2_LASHES: "LASHES",
  M2_STRABISMUS: "GAZE",
  M2_HAIRLINE: "HAIRLINE",
  M2_HAIR_SHAFT: "HAIR",
  M2_BROWS: "BROWS",
  M2_CONTRAST: "CONTRAST",
  M2_LIPS: "LIPS",
  M2_SMILE: "SMILE",
  M2_EARS: "EARS",
  M2_SYM_GLOBAL: "SYM",
  M2_SYM_DORSUM: "NOSE SYM",
  S_EYE_CT: "CT SYM",
  S_EYE_BT: "BT SYM",
  S_EYE_MCA: "MCA SYM",
  S_EYE_EAR: "EAR SYM",
};

/** English short name for a metric code, or null when there is none (e.g. v1 pillar items). */
export function videoAbbr(code) {
  if (!code) return null;
  if (ABBR[code]) return ABBR[code];
  // Frontal harmony codes: already English abbreviations.
  if (/^[A-Z][A-Z0-9 :()]*$/.test(code) && !/^[FAD]\d{3}$/.test(code)) return code.replace(/\s*:\s*/g, "/");
  return null;
}
