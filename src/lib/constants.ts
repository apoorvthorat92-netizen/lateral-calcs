import type {
  EnclosureClass,
  FieldNailSpacing,
  HorizontalZone,
  LateralProjectState,
  RiskCategory,
  SeismicDesignCategory,
  ShearWallCode,
  ShearWallSystemType,
  SoilType,
  StoryCount,
  StoryLevel,
  StudSpacing,
  WindExposure,
} from './types';

export const EXPOSURE_OPTIONS: readonly WindExposure[] = ['B', 'C', 'D'] as const;

export const EXPOSURE_INFO: Record<WindExposure, { label: string; alpha: number; zg: number }> = {
  B: { label: 'Areas closely surrounded by obstructions', alpha: 7, zg: 1200 },
  C: { label: 'Open terrain and scattered obstructions', alpha: 9.5, zg: 900 },
  D: { label: 'Flat unobstructed areas or close to large body of water', alpha: 11.5, zg: 700 },
};

export const ENCLOSURE_OPTIONS: readonly EnclosureClass[] = [
  'Enclosed',
  'Partially Enclosed',
  'Open',
] as const;

export const GCPI_MAP: Record<EnclosureClass, number> = {
  Enclosed: 0.18,
  'Partially Enclosed': 0.55,
  Open: 0,
};

export const RISK_CATEGORIES: readonly RiskCategory[] = ['I', 'II', 'III', 'IV'] as const;

export const RISK_INFO: Record<RiskCategory, string> = {
  I: 'Low risk to human life in event of failure',
  II: 'Most residential structures',
  III: 'Substantial risk to human life in event of failure',
  IV: 'Crucial to human life',
};

// ASCE 7-10/16/22 Table 1.5-2 Seismic Importance Factor, Ie
export const SEISMIC_IMPORTANCE_IE: Record<RiskCategory, number> = {
  I: 1.0,
  II: 1.0,
  III: 1.25,
  IV: 1.5,
};

export const ZONE_OPTIONS: readonly HorizontalZone[] = ['A', 'B', 'C', 'D'] as const;

export const ZONE_INFO: Record<HorizontalZone, { label: string; minPsf: number }> = {
  A: { label: 'End zone of wall', minPsf: 16 },
  B: { label: 'End zone of roof', minPsf: 8 },
  C: { label: 'Interior zone of wall', minPsf: 16 },
  D: { label: 'Interior zone of roof', minPsf: 8 },
};

export const SDC_OPTIONS: readonly SeismicDesignCategory[] = ['D', 'D1'] as const;
export const STORY_OPTIONS: readonly StoryCount[] = [
  'One Story',
  'Two Stories',
  'Three Stories',
] as const;
export const STORY_LEVEL_OPTIONS: readonly StoryLevel[] = [
  'First Story',
  'Second Story',
  'Third Story',
] as const;

export const STORY_HEIGHT_FACTOR: Record<StoryCount, number> = {
  'One Story': 1.0,
  'Two Stories': 1.1,
  'Three Stories': 1.2,
};

export const SOIL_OPTIONS: readonly SoilType[] = [
  'Hard Rock, A',
  'Rock, B',
  'Very Stiff Soil, C',
  'Stiff Soil, D (typical)',
  'Soft Soil, E',
] as const;

export const SHEAR_WALL_SYSTEM_R: Record<ShearWallSystemType, number> = {
  'Light-frame walls sheathed with wood structural panels': 6.5,
  'Reinforced Concrete Shear Walls': 4,
  'Light-frame walls with shear panels of all other material': 2,
  'CFS Walls with Wood Structural Panels': 6.5,
  'Unreinforced Concrete Shear Wall': 1.5,
  'Cantilever Column System (Pole Building)': 1.5,
};

export const SHEAR_WALL_SYSTEM_OPTIONS = Object.keys(
  SHEAR_WALL_SYSTEM_R
) as ShearWallSystemType[];

export const DEAD_LOAD_SOURCE_PSF: Record<string, number> = {
  Roof: 15,
  'Roof - Snow': 0,
  'Exterior Walls': 12,
  'Interior Walls': 10,
  'Interior Partition': 8,
  'Floor Diaphragm': 12,
  'Deck/Balcony': 10,
};

export const DEAD_LOAD_SOURCE_OPTIONS = Object.keys(DEAD_LOAD_SOURCE_PSF);

export const SPECIFIC_GRAVITY_PRESETS = [
  { label: 'Hem-Fir (Excel default)', value: 0.43 },
  { label: 'Douglas Fir-Larch', value: 0.5 },
  { label: 'Spruce-Pine-Fir (SPF)', value: 0.42 },
  { label: 'Southern Pine', value: 0.55 },
] as const;

export interface ShearWallSpec {
  code: ShearWallCode;
  blocked: boolean;
  description: string;
  side1Nominal: number;
  side2Nominal: number;
  sheathingLabel: string;
}

export const SHEAR_WALL_SPECS: readonly ShearWallSpec[] = [
  {
    code: 'SW0',
    blocked: false,
    description: 'Unblocked 7/16" Structural I WSP one side, 8d common 6/12 (edge/field), max H=16 ft, h/b≤2:1',
    side1Nominal: 715,
    side2Nominal: 0,
    sheathingLabel: '7/16" Str I',
  },
  {
    code: 'SW1',
    blocked: true,
    description: 'Blocked 7/16" Structural I WSP one side, 8d common 6/12 (edge/field)',
    side1Nominal: 715,
    side2Nominal: 0,
    sheathingLabel: '7/16" Str I',
  },
  {
    code: 'SW2',
    blocked: true,
    description:
      'Blocked 7/16" Str I WSP 8d 6/12 + 1/2" GWB other side No.6 screws 4/12 (verify GWB in SDC D–F)',
    side1Nominal: 715,
    side2Nominal: 310,
    sheathingLabel: '7/16" + GWB',
  },
  {
    code: 'SW3',
    blocked: true,
    description:
      'Blocked 7/16" Str I WSP 8d 4/12 + 1/2" GWB other side No.6 screws 4/12 (verify GWB in SDC D–F)',
    side1Nominal: 1105,
    side2Nominal: 310,
    sheathingLabel: '7/16" + GWB',
  },
  {
    code: 'SW4',
    blocked: true,
    description:
      'Blocked 7/16" Str I WSP 8d 3/12 + 1/2" GWB other side No.6 screws 4/12 (verify GWB in SDC D–F)',
    side1Nominal: 1415,
    side2Nominal: 310,
    sheathingLabel: '7/16" + GWB',
  },
  {
    code: 'SW5',
    blocked: true,
    description: 'Blocked 7/16" Structural I WSP both sides, 8d common 4/12 (edge/field)',
    side1Nominal: 1105,
    side2Nominal: 1105,
    sheathingLabel: '7/16" Str I ×2',
  },
  {
    code: 'SW6',
    blocked: true,
    description: 'N/A (user-defined slot in Excel)',
    side1Nominal: 0,
    side2Nominal: 0,
    sheathingLabel: '—',
  },
  {
    code: 'SW7',
    blocked: true,
    description: 'N/A (user-defined slot in Excel)',
    side1Nominal: 0,
    side2Nominal: 0,
    sheathingLabel: '—',
  },
] as const;

export const SHEAR_WALL_CODES: readonly ShearWallCode[] = SHEAR_WALL_SPECS.map((s) => s.code);

export const SHEAR_WALL_SHORT_LABELS: Record<ShearWallCode, string> = {
  SW0: 'SW0 — Unblocked 7/16" @ 6"/12"',
  SW1: 'SW1 — Blocked 7/16" @ 6"/12"',
  SW2: 'SW2 — 7/16" @ 6" + 1/2" GWB',
  SW3: 'SW3 — 7/16" @ 4" + 1/2" GWB',
  SW4: 'SW4 — 7/16" @ 3" + 1/2" GWB',
  SW5: 'SW5 — 7/16" @ 4" both sides',
  SW6: 'SW6 — Custom (unused)',
  SW7: 'SW7 — Custom (unused)',
};

// SDPWS Table 4.3.3.2 Unblocked Shear Wall Adjustment Factor (edge nail = 6" O.C.)
export const UNBLOCKED_ADJ_TABLE: Record<FieldNailSpacing, Record<StudSpacing, number>> = {
  '6" O.C.': {
    '12" O.C.': 1.0,
    '16" O.C.': 0.8,
    '20" O.C.': 0.6,
    '24" O.C.': 0.5,
  },
  '12" O.C.': {
    '12" O.C.': 0.8,
    '16" O.C.': 0.6,
    '20" O.C.': 0.5,
    '24" O.C.': 0.4,
  },
};

export const STUD_SPACING_OPTIONS: readonly StudSpacing[] = [
  '12" O.C.',
  '16" O.C.',
  '20" O.C.',
  '24" O.C.',
] as const;

export const FIELD_NAIL_OPTIONS: readonly FieldNailSpacing[] = ['6" O.C.', '12" O.C.'] as const;

// SDPWS Table 4.3.3.5 Shear Capacity Adjustment Factor, Co
export const CO_OPENING_THRESHOLDS = [0.33, 0.5, 0.666, 5 / 6, 1.0] as const;
export const CO_OPENING_LABELS = ['h/3', 'h/2', '2h/3', '5h/6', 'h'] as const;
export const CO_FULL_HEIGHT_RATIOS = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1.0] as const;

export const CO_TABLE: readonly (readonly [number, number, number, number, number])[] = [
  [1.0, 0.69, 0.53, 0.43, 0.36], // 10%
  [1.0, 0.71, 0.56, 0.45, 0.38], // 20%
  [1.0, 0.74, 0.59, 0.49, 0.42], // 30%
  [1.0, 0.77, 0.63, 0.53, 0.45], // 40%
  [1.0, 0.8, 0.67, 0.57, 0.5], // 50%
  [1.0, 0.83, 0.71, 0.63, 0.56], // 60%
  [1.0, 0.87, 0.77, 0.69, 0.63], // 70%
  [1.0, 0.91, 0.83, 0.77, 0.71], // 80%
  [1.0, 0.95, 0.91, 0.87, 0.83], // 90%
  [1.0, 1.0, 1.0, 1.0, 1.0], // 100%
] as const;

// Simpson Strong-Tie HDUE Hold-Downs (1-for-1 replacement for discontinued HDU, F-C-HDUE25 / ESR-2330)
export interface HoldDownOption {
  model: string;
  replaces: string;
  anchorBolt: string;
  minPost: string;
  minPostWidthIn: number;
  minPostDepthIn: number;
  embedIn: number;
  edgeDistIn: number;
  minFootingWidthIn: number;
  dfSpLb: number;
  spfHfLb: number;
  capacityLb: number; // SPF/HF conservative baseline
  callout: string;
}

export const HOLD_DOWN_OPTIONS: readonly HoldDownOption[] = [
  {
    model: 'HDUE3-SDS3',
    replaces: 'HDU2',
    anchorBolt: '5/8"',
    minPost: '3 × 3-1/2"',
    minPostWidthIn: 3.0,
    minPostDepthIn: 3.5,
    embedIn: 6,
    edgeDistIn: 3,
    minFootingWidthIn: 6,
    dfSpLb: 3790,
    spfHfLb: 3340,
    capacityLb: 3340,
    callout: 'Use Simpson HDUE3-SDS3 with 5/8" anchor bolt min. (3 × 3-1/2" post).',
  },
  {
    model: 'HDUE5-SDS3',
    replaces: 'HDU4',
    anchorBolt: '5/8"',
    minPost: '3 × 3-1/2"',
    minPostWidthIn: 3.0,
    minPostDepthIn: 3.5,
    embedIn: 8,
    edgeDistIn: 3,
    minFootingWidthIn: 6,
    dfSpLb: 5375,
    spfHfLb: 4700,
    capacityLb: 4700,
    callout: 'Use Simpson HDUE5-SDS3 with 5/8" anchor bolt min. (3 × 3-1/2" post).',
  },
  {
    model: 'HDUE7-SDS3',
    replaces: 'HDU5 / HDU8',
    anchorBolt: '5/8"',
    minPost: '3 × 3-1/2"',
    minPostWidthIn: 3.0,
    minPostDepthIn: 3.5,
    embedIn: 10,
    edgeDistIn: 3.75,
    minFootingWidthIn: 8,
    dfSpLb: 7015,
    spfHfLb: 6030,
    capacityLb: 6030,
    callout: 'Use Simpson HDUE7-SDS3 with 5/8" anchor bolt min. (3 × 3-1/2" post).',
  },
  {
    model: 'HDUE9-SDS3.5',
    replaces: 'HDU8',
    anchorBolt: '7/8"',
    minPost: '4-1/2 × 3-1/2"',
    minPostWidthIn: 4.5,
    minPostDepthIn: 3.5,
    embedIn: 12,
    edgeDistIn: 4.5,
    minFootingWidthIn: 10,
    dfSpLb: 9390,
    spfHfLb: 7995,
    capacityLb: 7995,
    callout: 'Use Simpson HDUE9-SDS3.5 with 7/8" anchor bolt min. (4-1/2 × 3-1/2" post).',
  },
  {
    model: 'HDUE13-SDS3.5',
    replaces: 'HDU11',
    anchorBolt: '1"',
    minPost: '5-1/2 × 3-1/2"',
    minPostWidthIn: 5.5,
    minPostDepthIn: 3.5,
    embedIn: 14,
    edgeDistIn: 5.25,
    minFootingWidthIn: 12,
    dfSpLb: 11900,
    spfHfLb: 10215,
    capacityLb: 10215,
    callout: 'Use Simpson HDUE13-SDS3.5 with 1" anchor bolt & heavy-hex nut (5-1/2 × 3-1/2" post).',
  },
  {
    model: 'HDUE17-SDS4.5',
    replaces: 'HDU14',
    anchorBolt: '1"',
    minPost: '5-1/2 × 5-1/2"',
    minPostWidthIn: 5.5,
    minPostDepthIn: 5.5,
    embedIn: 16,
    edgeDistIn: 6,
    minFootingWidthIn: 12,
    dfSpLb: 17685,
    spfHfLb: 14775,
    capacityLb: 14775,
    callout: 'Use Simpson HDUE17-SDS4.5 with 1" anchor bolt min. (5-1/2 × 5-1/2" post).',
  },
] as const;

export interface BoundaryPostOption {
  label: string;
  widthIn: number; // along wall length (b)
  depthIn: number; // wall thickness (d_perp, out-of-plane buckling)
  areaIn2: number;
}

export const BOUNDARY_POST_OPTIONS: readonly BoundaryPostOption[] = [
  { label: '2-2×4 (3.0" × 3.5")', widthIn: 3.0, depthIn: 3.5, areaIn2: 10.5 },
  { label: '4×4 (3.5" × 3.5")', widthIn: 3.5, depthIn: 3.5, areaIn2: 12.25 },
  { label: '3-2×4 (4.5" × 3.5")', widthIn: 4.5, depthIn: 3.5, areaIn2: 15.75 },
  { label: '4-2×4 (6.0" × 3.5")', widthIn: 6.0, depthIn: 3.5, areaIn2: 21.0 },
  { label: '4×6 (3.5" × 5.5")', widthIn: 3.5, depthIn: 5.5, areaIn2: 19.25 },
  { label: '6×6 (5.5" × 5.5")', widthIn: 5.5, depthIn: 5.5, areaIn2: 30.25 },
] as const;

// AWC SDPWS Table 4.2A / 4.2C Representative Wood Diaphragm Capacities (nominal plf, 2x framing, Rated Sheathing)
export interface DiaphragmScheduleOption {
  id: string;
  label: string;
  blocked: boolean;
  nail: string;
  spacing: string;
  nominalSeisPlf: number; // divided by 2.8 for ASD
  nominalWindPlf: number; // divided by 2.0 for ASD
  maxAspectRatio: number;
}

export const DIAPHRAGM_OPTIONS: readonly DiaphragmScheduleOption[] = [
  {
    id: 'unblk-8d-6',
    label: 'Unblocked 7/16"–15/32" WSP, 8d @ 6"/12"',
    blocked: false,
    nail: '8d common',
    spacing: '6" edge / 12" field (Unblocked)',
    nominalSeisPlf: 480,
    nominalWindPlf: 480,
    maxAspectRatio: 2.0,
  },
  {
    id: 'blk-8d-6',
    label: 'Blocked 15/32" WSP, 8d @ 6"/12"',
    blocked: true,
    nail: '8d common',
    spacing: '6" boundary & edge / 12" field',
    nominalSeisPlf: 540,
    nominalWindPlf: 540,
    maxAspectRatio: 3.5,
  },
  {
    id: 'blk-8d-4',
    label: 'Blocked 15/32" WSP, 8d @ 4"/12"',
    blocked: true,
    nail: '8d common',
    spacing: '4" boundary & edge / 12" field',
    nominalSeisPlf: 720,
    nominalWindPlf: 720,
    maxAspectRatio: 3.5,
  },
  {
    id: 'blk-8d-2.5',
    label: 'Blocked 15/32" WSP, 8d @ 2-1/2"/12"',
    blocked: true,
    nail: '8d common',
    spacing: '2-1/2" boundary & edge / 12" field',
    nominalSeisPlf: 1060,
    nominalWindPlf: 1060,
    maxAspectRatio: 3.5,
  },
  {
    id: 'blk-10d-2',
    label: 'Blocked 19/32" WSP, 10d @ 2"/12" (3× framing)',
    blocked: true,
    nail: '10d common',
    spacing: '2" boundary & edge / 12" field',
    nominalSeisPlf: 1640,
    nominalWindPlf: 1640,
    maxAspectRatio: 3.5,
  },
] as const;

// Simpson Strong-Tie Steel Straps (from PERF/SEG HDU sheets)
export const STRAP_TIE_OPTIONS = [
  {
    model: 'MST37',
    capacityLb: 2705,
    callout: 'Use MST37 Strap Tie with (22) 0.162 x 2-1/2" nails min.',
  },
  {
    model: 'MST48',
    capacityLb: 4200,
    callout: 'Use MST48 Strap Tie with (34) 0.162 x 2-1/2" nails min.',
  },
  {
    model: 'MST60',
    capacityLb: 6235,
    callout: 'Use MST60 Strap Tie with (46) 0.162 x 2-1/2" nails min.',
  },
  {
    model: 'MST72',
    capacityLb: 6730,
    callout: 'Use MST72 Strap Tie with (62) 0.162 x 2-1/2" nails min.',
  },
] as const;

// ASCE 7-16 Figure 28.6-1 Ps30 reference table (from Wind Pressure sheet)
export const PS30_V110 = [
  { angle: 0, a: 19.2, b: -10, c: 12.7, d: -5.9 },
  { angle: 5, a: 19.2, b: -10, c: 12.7, d: -5.9 },
  { angle: 10, a: 21.6, b: -9, c: 14.4, d: -5.2 },
  { angle: 15, a: 24.1, b: -8, c: 16, d: -4.6 },
  { angle: 25, a: 24.1, b: 3.9, c: 17.4, d: 4 },
  { angle: 30, a: 21.6, b: 14.8, c: 17.2, d: 11.8 },
  { angle: 60, a: 21.6, b: 14.8, c: 17.2, d: 11.8 },
] as const;

export const PS30_V115 = [
  { angle: 0, a: 21, b: -10.9, c: 13.9, d: -6.5 },
  { angle: 5, a: 21, b: -10.9, c: 13.9, d: -6.5 },
  { angle: 10, a: 23.7, b: -9.8, c: 15.7, d: -5.7 },
  { angle: 15, a: 26.3, b: -8.7, c: 17.5, d: -5 },
  { angle: 20, a: 29, b: -7.7, c: 19.4, d: -4.2 },
  { angle: 25, a: 26.3, b: 4.2, c: 19.1, d: 4.3 },
  { angle: 30, a: 23.6, b: 18.8, c: 18.8, d: 12.9 },
] as const;

// APA Portal Frame Table 1 (from hidden LRP sheet)
export const LRP_TABLE = {
  w1: 16,
  w2: 24,
  h1: 8,
  h2: 10,
  asdW1H1: 1000,
  asdW1H2: 600,
  asdW2H1: 1700,
  asdW2H2: 1000,
  ultW1H1: 2780,
  ultW1H2: 2180,
  ultW2H1: 4720,
  ultW2H2: 3630,
} as const;

export const BUILDING_CODE_PRESETS: Record<
  import('./types').BuildingCodeEdition,
  {
    label: string;
    shortLabel: string;
    asce: import('./types').AsceEdition;
    sdpws: import('./types').SdpwsEdition;
  }
> = {
  IBC_2024: {
    label: 'IBC 2024 / IRC 2024',
    shortLabel: 'IBC/IRC 2024',
    asce: 'ASCE_7_22',
    sdpws: 'SDPWS_2021',
  },
  IBC_2021: {
    label: 'IBC 2021 / IRC 2021',
    shortLabel: 'IBC/IRC 2021',
    asce: 'ASCE_7_16',
    sdpws: 'SDPWS_2021',
  },
  IBC_2018: {
    label: 'IBC 2018 / IRC 2018',
    shortLabel: 'IBC/IRC 2018',
    asce: 'ASCE_7_16',
    sdpws: 'SDPWS_2015',
  },
  IBC_2015: {
    label: 'IBC 2015 / IRC 2015',
    shortLabel: 'IBC/IRC 2015',
    asce: 'ASCE_7_10',
    sdpws: 'SDPWS_2015',
  },
};

export const ASCE_LABELS: Record<
  import('./types').AsceEdition,
  {
    label: string;
    usesKe: boolean;
    snowThresholdPsf: number;
    snowFactor: number;
    windMinSection: string;
    asdEqWind: string;
    asdEqSeis: string;
  }
> = {
  ASCE_7_22: {
    label: 'ASCE 7-22',
    usesKe: true,
    snowThresholdPsf: 45,
    snowFactor: 0.15,
    windMinSection: '§27.1.5 / §28.4.4',
    asdEqWind: 'Eq. 2.4-7 (0.6D)',
    asdEqSeis: 'Eq. 2.4-10 ((0.6−0.14Sds)D)',
  },
  ASCE_7_16: {
    label: 'ASCE 7-16',
    usesKe: true,
    snowThresholdPsf: 30,
    snowFactor: 0.2,
    windMinSection: '§27.1.5 / §28.4.4',
    asdEqWind: 'Eq. 2.4-7 (0.6D)',
    asdEqSeis: 'Eq. 2.4-10 ((0.6−0.14Sds)D)',
  },
  ASCE_7_10: {
    label: 'ASCE 7-10',
    usesKe: false,
    snowThresholdPsf: 30,
    snowFactor: 0.2,
    windMinSection: '§27.4.7 / §28.4.4',
    asdEqWind: 'Eq. 2.4-7 (0.6D)',
    asdEqSeis: 'Eq. 2.4-8 ((0.6−0.14Sds)D)',
  },
};

export const SDPWS_LABELS: Record<
  import('./types').SdpwsEdition,
  { label: string; arSection: string }
> = {
  SDPWS_2021: { label: 'AWC SDPWS 2021', arSection: '§4.3.3.2' },
  SDPWS_2015: { label: 'AWC SDPWS 2015', arSection: '§4.3.4.2' },
};

export function getDesignCriteria(
  buildingCode: import('./types').BuildingCodeEdition = 'IBC_2021',
  asceEdition: import('./types').AsceEdition = 'ASCE_7_16',
  sdpwsEdition: import('./types').SdpwsEdition = 'SDPWS_2021'
): string[] {
  const b = BUILDING_CODE_PRESETS[buildingCode] ?? BUILDING_CODE_PRESETS.IBC_2021;
  const a = ASCE_LABELS[asceEdition] ?? ASCE_LABELS.ASCE_7_16;
  const s = SDPWS_LABELS[sdpwsEdition] ?? SDPWS_LABELS.SDPWS_2021;
  return [
    b.shortLabel,
    a.label,
    s.label,
    'Conservative min wind pressure (16 psf wall / 8 psf roof)',
    'Overturning & hold-down sizing per SDPWS',
  ];
}

export const DESIGN_CRITERIA: readonly string[] = getDesignCriteria('IBC_2021', 'ASCE_7_16', 'SDPWS_2021');

export function createDefaultState(): LateralProjectState {
  const today = new Date().toISOString().slice(0, 10);
  return {
    project: {
      projectNumber: '260101',
      name: 'Sample Residence',
      address: '',
      designer: '',
      date: today,
      buildingCode: 'IBC_2021',
      asceEdition: 'ASCE_7_16',
      sdpwsEdition: 'SDPWS_2021',
    },
    wind: {
      windSpeedMph: 115,
      heightFt: 20,
      groundElevationFt: 0,
      exposure: 'C',
      enclosure: 'Partially Enclosed',
      zone: 'A',
      kzt: 1.0,
      riskCategory: 'II',
      lengthFt: 40,
      widthFt: 40,
      roofPitchX12: 8,
      gustFactorG: 0.85,
      kd: 0.85,
      windMinMode: 'conservative_16',
    },
    seismic: {
      sdc: 'D1',
      stories: 'Two Stories',
      riskCategory: 'II',
      shearWallType: 'Light-frame walls sheathed with wood structural panels',
      soilType: 'Stiff Soil, D (typical)',
      baseSnowPsf: 30,
      sds: 0.364,
      asdFactor: 0.7,
      redundancyRho: 1.3,
      roofLoads: [
        { id: 'r-1', source: 'Roof', lengthFt: 40, widthFt: 30 },
        { id: 'r-2', source: 'Exterior Walls', lengthFt: 140, widthFt: 4.5 },
        { id: 'r-3', source: 'Interior Partition', lengthFt: 60, widthFt: 4.5 },
        { id: 'r-4', source: 'Roof - Snow', lengthFt: 40, widthFt: 30 },
      ],
      upperFloorLoads: [
        { id: 'u-1', source: 'Floor Diaphragm', lengthFt: 40, widthFt: 30 },
        { id: 'u-2', source: 'Deck/Balcony', lengthFt: 12, widthFt: 8 },
        { id: 'u-3', source: 'Exterior Walls', lengthFt: 140, widthFt: 9 },
        { id: 'u-4', source: 'Interior Walls', lengthFt: 80, widthFt: 9 },
      ],
      secondFloorLoads: [
        { id: 's-1', source: 'Floor Diaphragm', lengthFt: 40, widthFt: 30 },
        { id: 's-2', source: 'Exterior Walls', lengthFt: 140, widthFt: 9 },
      ],
    },
    shearConfig: {
      specificGravity: 0.43,
      windAsdFactor: 2.0,
      seismicAsdFactor: 2.8,
      unblockedStudSpacing: '16" O.C.',
      unblockedFieldNail: '12" O.C.',
    },
    gridPlan: {
      horizontalGrids: [
        { id: 'hg-a', label: 'A', spacingToNextFt: 20 },
        { id: 'hg-b', label: 'B', spacingToNextFt: 20 },
        { id: 'hg-c', label: 'C', spacingToNextFt: 0 },
      ],
      verticalGrids: [
        { id: 'vg-1', label: '1', spacingToNextFt: 20 },
        { id: 'vg-2', label: '2', spacingToNextFt: 20 },
        { id: 'vg-3', label: '3', spacingToNextFt: 0 },
      ],
    },
    gridLines: [
      {
        id: 'gl-1',
        name: 'GRID A',
        method: 'PERF',
        story: 'First Story',
        windHeight1Ft: 14,
        windWidth1Ft: 20,
        windHeight2Ft: 0,
        windWidth2Ft: 0,
        totalBuildingWidthFt: 40,
        seismicTribWidthFt: null,
        perfWalls: [
          {
            id: 'pw-1',
            swCode: 'SW2',
            perfLengthFt: 24,
            fullHeightLengthFt: 16,
            shortestSegFt: 4,
            wallHeightFt: 9,
            openingHeightFt: 6,
          },
        ],
        segWalls: [],
        tieType: 'Hold Down',
        overturningSource: 'Wind',
      },
      {
        id: 'gl-2',
        name: 'GRID 1',
        method: 'SEG',
        story: 'First Story',
        windHeight1Ft: 14,
        windWidth1Ft: 18,
        windHeight2Ft: 0,
        windWidth2Ft: 0,
        totalBuildingWidthFt: 40,
        seismicTribWidthFt: null,
        perfWalls: [],
        segWalls: [
          { id: 'sw-1', swCode: 'SW1', lengthFt: 8, heightFt: 9 },
          { id: 'sw-2', swCode: 'SW3', lengthFt: 6, heightFt: 9 },
        ],
        tieType: 'Hold Down',
        overturningSource: 'Wind',
      },
    ],
    lrpItems: [
      {
        id: 'lrp-1',
        location: 'Main Floor Grid C',
        description: 'Garage Entry Walls',
        windHeightFt: 20,
        windWidthFt: 10.75,
        panelWidthIn: 24,
        panelHeightFt: 10,
        panelCount: 2,
        bothSides: true,
        windPressurePsf: null,
      },
    ],
  };
}

export type ProjectTemplateKey = 'one-story' | 'two-story' | 'blank';

export function createTemplateState(template: ProjectTemplateKey): LateralProjectState {
  const base = createDefaultState();
  const today = new Date().toISOString().slice(0, 10);

  if (template === 'two-story') {
    return {
      ...base,
      project: {
        ...base.project,
        projectNumber: '',
        name: '2-Story Residential',
        date: today,
      },
    };
  }

  if (template === 'one-story') {
    return {
      ...base,
      project: {
        ...base.project,
        projectNumber: '',
        name: '1-Story Simple',
        date: today,
      },
      wind: {
        ...base.wind,
        heightFt: 14,
        lengthFt: 40,
        widthFt: 30,
      },
      seismic: {
        ...base.seismic,
        stories: 'One Story',
        upperFloorLoads: [],
        secondFloorLoads: [],
      },
      gridPlan: {
        horizontalGrids: [
          { id: 'hg-a', label: 'A', spacingToNextFt: 30 },
          { id: 'hg-b', label: 'B', spacingToNextFt: 0 },
        ],
        verticalGrids: [
          { id: 'vg-1', label: '1', spacingToNextFt: 40 },
          { id: 'vg-2', label: '2', spacingToNextFt: 0 },
        ],
      },
      gridLines: [
        {
          id: 'gl-1',
          name: 'GRID A',
          method: 'PERF',
          story: 'First Story',
          windHeight1Ft: 10,
          windWidth1Ft: 15,
          windHeight2Ft: 0,
          windWidth2Ft: 0,
          totalBuildingWidthFt: 30,
          seismicTribWidthFt: 15,
          perfWalls: [
            {
              id: 'pw-1',
              swCode: 'SW1',
              perfLengthFt: 24,
              fullHeightLengthFt: 16,
              shortestSegFt: 4,
              wallHeightFt: 9,
              openingHeightFt: 6,
            },
          ],
          segWalls: [],
          tieType: 'Hold Down',
          overturningSource: 'Wind',
        },
        {
          id: 'gl-2',
          name: 'GRID 1',
          method: 'SEG',
          story: 'First Story',
          windHeight1Ft: 10,
          windWidth1Ft: 20,
          windHeight2Ft: 0,
          windWidth2Ft: 0,
          totalBuildingWidthFt: 40,
          seismicTribWidthFt: 20,
          perfWalls: [],
          segWalls: [{ id: 'sw-1', swCode: 'SW1', lengthFt: 12, heightFt: 9 }],
          tieType: 'Hold Down',
          overturningSource: 'Wind',
        },
      ],
      lrpItems: [],
    };
  }

  // blank
  return {
    ...base,
    project: {
      ...base.project,
      projectNumber: '',
      name: 'New Project',
      address: '',
      designer: '',
      date: today,
    },
    wind: {
      ...base.wind,
      heightFt: 14,
      lengthFt: 30,
      widthFt: 20,
    },
    seismic: {
      ...base.seismic,
      stories: 'One Story',
      roofLoads: [{ id: 'r-1', source: 'Roof', lengthFt: 30, widthFt: 20 }],
      upperFloorLoads: [],
      secondFloorLoads: [],
    },
    gridPlan: {
      horizontalGrids: [
        { id: 'hg-a', label: 'A', spacingToNextFt: 20 },
        { id: 'hg-b', label: 'B', spacingToNextFt: 0 },
      ],
      verticalGrids: [
        { id: 'vg-1', label: '1', spacingToNextFt: 30 },
        { id: 'vg-2', label: '2', spacingToNextFt: 0 },
      ],
    },
    gridLines: [],
    lrpItems: [],
  };
}
