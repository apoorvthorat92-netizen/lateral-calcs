import {
  ASCE_LABELS,
  BOUNDARY_POST_OPTIONS,
  BUILDING_CODE_PRESETS,
  CO_FULL_HEIGHT_RATIOS,
  CO_OPENING_THRESHOLDS,
  CO_TABLE,
  DEAD_LOAD_SOURCE_PSF,
  DIAPHRAGM_OPTIONS,
  EXPOSURE_INFO,
  GCPI_MAP,
  HOLD_DOWN_OPTIONS,
  LRP_TABLE,
  SDPWS_LABELS,
  SEISMIC_IMPORTANCE_IE,
  SHEAR_WALL_SPECS,
  SHEAR_WALL_SYSTEM_R,
  STORY_HEIGHT_FACTOR,
  STRAP_TIE_OPTIONS,
  UNBLOCKED_ADJ_TABLE,
  ZONE_INFO,
} from './constants';
import type {
  AsceEdition,
  BuildingCodeEdition,
  DeadLoadRow,
  GridAxisDef,
  GridLineItem,
  LrpItem,
  PerfWallRow,
  PerfWallSegment,
  SdpwsEdition,
  SeismicInputs,
  SegWallRow,
  ShearCapacityInputs,
  ShearWallCode,
  StoryLevel,
  WindInputs,
} from './types';

// ---------------------------------------------------------------------------
// Utility: Linear interpolation matching Excel's FORECAST(x, known_y, known_x)
// ---------------------------------------------------------------------------
export function linearForecast(
  x: number,
  knownY: readonly number[],
  knownX: readonly number[]
): number {
  const n = Math.min(knownX.length, knownY.length);
  if (n === 0) return 0;
  let sumX = 0;
  let sumY = 0;
  for (let i = 0; i < n; i++) {
    sumX += knownX[i];
    sumY += knownY[i];
  }
  const meanX = sumX / n;
  const meanY = sumY / n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    const dx = knownX[i] - meanX;
    num += dx * (knownY[i] - meanY);
    den += dx * dx;
  }
  if (den === 0) return meanY;
  const slope = num / den;
  return meanY + slope * (x - meanX);
}

// ---------------------------------------------------------------------------
// 1. WIND PRESSURE (matches hidden `Wind` + visible `Wind Pressure` sheets)
// ---------------------------------------------------------------------------
export interface WindResult {
  asceEdition: AsceEdition;
  keApplied: boolean;
  alpha: number;
  zgFt: number;
  kz: number;
  ke: number;
  gcpi: number;
  qzPsf: number;
  leewardLB: number;
  leewardCp: number;
  windwardPosPsf: number;
  windwardNegPsf: number;
  leewardPosPsf: number;
  leewardNegPsf: number;
  netPosCasePsf: number;
  netNegCasePsf: number;
  ultimatePressurePsf: number;
  asdRawPsf: number;
  minAllowedPsf: number;
  designPressurePsf: number;
  minimumGoverned: boolean;
}

export function calcWindPressure(w: WindInputs, asceEdition: AsceEdition = 'ASCE_7_16'): WindResult {
  const asceMeta = ASCE_LABELS[asceEdition] ?? ASCE_LABELS.ASCE_7_16;
  const exp = EXPOSURE_INFO[w.exposure];
  const hEff = Math.max(w.heightFt, 15);
  const kz = 2.01 * Math.pow(hEff / exp.zg, 2 / exp.alpha);
  const keApplied = asceMeta.usesKe;
  const ke = keApplied ? Math.exp(-0.0000362 * Math.max(0, w.groundElevationFt)) : 1.0;
  const gcpi = GCPI_MAP[w.enclosure];
  const qzPsf = 0.00256 * kz * w.kzt * w.kd * Math.pow(w.windSpeedMph, 2) * ke;

  const leewardLB = w.widthFt > 0 ? w.lengthFt / w.widthFt : 1;
  let leewardCp = -0.5;
  if (leewardLB <= 1) leewardCp = -0.5;
  else if (leewardLB <= 2) leewardCp = 0.2 * leewardLB - 0.7;
  else if (leewardLB < 4) leewardCp = 0.05 * leewardLB - 0.4;
  else leewardCp = -0.2;

  const qhGcpi = qzPsf * gcpi;
  const windwardCp = 0.8;

  const windwardPosPsf = qzPsf * w.gustFactorG * windwardCp + qhGcpi;
  const windwardNegPsf = qzPsf * w.gustFactorG * windwardCp - qhGcpi;
  const leewardPosPsf = qzPsf * leewardCp * w.gustFactorG + qhGcpi;
  const leewardNegPsf = qzPsf * leewardCp * w.gustFactorG - qhGcpi;

  const netPosCasePsf = windwardPosPsf - leewardPosPsf;
  const netNegCasePsf = windwardNegPsf - leewardNegPsf;
  const ultimatePressurePsf = Math.max(netPosCasePsf, netNegCasePsf);

  const asdRawPsf = ultimatePressurePsf * 0.6;
  // Always apply conservative minimum wind pressure (16 psf walls / 8 psf roof)
  const minAllowedPsf = ZONE_INFO[w.zone].minPsf;
  const designPressurePsf = Math.max(asdRawPsf, minAllowedPsf);

  return {
    asceEdition,
    keApplied,
    alpha: exp.alpha,
    zgFt: exp.zg,
    kz,
    ke,
    gcpi,
    qzPsf,
    leewardLB,
    leewardCp,
    windwardPosPsf,
    windwardNegPsf,
    leewardPosPsf,
    leewardNegPsf,
    netPosCasePsf,
    netNegCasePsf,
    ultimatePressurePsf,
    asdRawPsf,
    minAllowedPsf,
    designPressurePsf,
    minimumGoverned: asdRawPsf < minAllowedPsf,
  };
}

// ---------------------------------------------------------------------------
// 2. SEISMIC LOAD (matches visible `Seismic Load` sheet)
// ---------------------------------------------------------------------------
export interface ComputedDeadLoadRow extends DeadLoadRow {
  unitPsf: number;
  areaSqFt: number;
  deadLoadLb: number;
}

export interface SeismicResult {
  asceEdition: AsceEdition;
  snowThresholdPsf: number;
  snowFactor: number;
  heightFactorF: number;
  importanceIe: number;
  seismicSnowPsf: number;
  responseModR: number;
  csMinApplied: boolean;
  csFactor: number; // max(F * Sds * Ie * rho / R, max(0.044*Sds*Ie, 0.01)) * asdFactor
  roofRows: ComputedDeadLoadRow[];
  upperFloorRows: ComputedDeadLoadRow[];
  secondFloorRows: ComputedDeadLoadRow[];
  roofWeightLb: number;
  roofShearLb: number;
  upperWeightLb: number;
  upperShearLb: number;
  upperTotalShearLb: number;
  secondWeightLb: number;
  secondShearLb: number;
  secondTotalShearLb: number;
  storyShearResisted: Record<StoryLevel, number>;
}

function evalDeadLoadRows(rows: DeadLoadRow[], seismicSnowPsf: number): ComputedDeadLoadRow[] {
  return rows.map((row) => {
    const basePsf =
      row.source === 'Roof - Snow'
        ? seismicSnowPsf
        : row.customPsf !== undefined
          ? row.customPsf
          : (DEAD_LOAD_SOURCE_PSF[row.source] ?? 0);
    const areaSqFt = Math.max(0, row.lengthFt) * Math.max(0, row.widthFt);
    const deadLoadLb = areaSqFt * basePsf;
    return {
      ...row,
      unitPsf: basePsf,
      areaSqFt,
      deadLoadLb,
    };
  });
}

export function calcSeismicLoads(
  s: SeismicInputs,
  asceEdition: AsceEdition = 'ASCE_7_16'
): SeismicResult {
  const asceMeta = ASCE_LABELS[asceEdition] ?? ASCE_LABELS.ASCE_7_16;
  const heightFactorF = STORY_HEIGHT_FACTOR[s.stories];
  const importanceIe = SEISMIC_IMPORTANCE_IE[s.riskCategory] ?? 1.0;
  // ASCE 7-10/7-16 §12.7.2: 20% if Pf > 30 psf; ASCE 7-22 §12.7.2: 15% if Pf > 45 psf
  const snowThresholdPsf = asceMeta.snowThresholdPsf;
  const snowFactor = asceMeta.snowFactor;
  const seismicSnowPsf = s.baseSnowPsf > snowThresholdPsf ? s.baseSnowPsf * snowFactor : 0;
  const responseModR = SHEAR_WALL_SYSTEM_R[s.shearWallType] || 6.5;
  const csStrengthRaw = (heightFactorF * s.sds * importanceIe * s.redundancyRho) / responseModR;
  // ASCE 7-10/7-16/7-22 §12.8.1.1 Eq. 12.8-5 minimum Cs
  const csStrengthMin = Math.max(0.044 * s.sds * importanceIe, 0.01);
  const csMinApplied = csStrengthRaw < csStrengthMin;
  const csFactor = Math.max(csStrengthRaw, csStrengthMin) * s.asdFactor;

  const roofRows = evalDeadLoadRows(s.roofLoads, seismicSnowPsf);
  const upperFloorRows = evalDeadLoadRows(s.upperFloorLoads, seismicSnowPsf);
  const secondFloorRows = evalDeadLoadRows(s.secondFloorLoads, seismicSnowPsf);

  const roofWeightLb = roofRows.reduce((acc, r) => acc + r.deadLoadLb, 0);
  const roofShearLb = csFactor * roofWeightLb;

  const upperWeightLb = upperFloorRows.reduce((acc, r) => acc + r.deadLoadLb, 0);
  const upperShearLb = csFactor * upperWeightLb;
  const upperTotalShearLb = upperShearLb + roofShearLb;

  const secondWeightLb = secondFloorRows.reduce((acc, r) => acc + r.deadLoadLb, 0);
  const secondShearLb = csFactor * secondWeightLb;
  const secondTotalShearLb = secondShearLb + upperShearLb + roofShearLb;

  // Match Excel R35:R37 story shear distribution
  let storyShearResisted: Record<StoryLevel, number>;
  if (s.stories === 'One Story') {
    storyShearResisted = {
      'First Story': roofShearLb,
      'Second Story': 0,
      'Third Story': 0,
    };
  } else if (s.stories === 'Two Stories') {
    storyShearResisted = {
      'First Story': upperTotalShearLb,
      'Second Story': roofShearLb,
      'Third Story': 0,
    };
  } else {
    storyShearResisted = {
      'First Story': secondTotalShearLb,
      'Second Story': upperTotalShearLb,
      'Third Story': roofShearLb,
    };
  }

  return {
    asceEdition,
    snowThresholdPsf,
    snowFactor,
    heightFactorF,
    importanceIe,
    seismicSnowPsf,
    responseModR,
    csMinApplied,
    csFactor,
    roofRows,
    upperFloorRows,
    secondFloorRows,
    roofWeightLb,
    roofShearLb,
    upperWeightLb,
    upperShearLb,
    upperTotalShearLb,
    secondWeightLb,
    secondShearLb,
    secondTotalShearLb,
    storyShearResisted,
  };
}

// ---------------------------------------------------------------------------
// 3. SHEAR WALL CAPACITIES (matches `Shear Capacities` sheet)
// ---------------------------------------------------------------------------
export interface ComputedShearWallCap {
  code: ShearWallCode;
  blocked: boolean;
  description: string;
  sheathingLabel: string;
  side1Nominal: number;
  side2Nominal: number;
  side1Reduced: number;
  side2Reduced: number;
  side1SeismicAsdPlf: number;
  seismicAsdPlf: number;
  windAsdPlf: number;
}

export interface ShearCapacityTableResult {
  sgFactor: number;
  unblockedAdjFactor: number;
  walls: ComputedShearWallCap[];
  byCode: Record<ShearWallCode, ComputedShearWallCap>;
}

export function calcShearCapacities(cfg: ShearCapacityInputs): ShearCapacityTableResult {
  // Exact Excel formula: =1-(0.5-E59)
  // Note: SDPWS caps SG factor at 1.0 for G >= 0.50; clamp max to 1.0 for engineering safety if user picks Southern Pine
  const sgRaw = 1 - (0.5 - cfg.specificGravity);
  const sgFactor = Math.min(1, sgRaw);
  const unblockedAdjFactor =
    UNBLOCKED_ADJ_TABLE[cfg.unblockedFieldNail][cfg.unblockedStudSpacing];

  const walls: ComputedShearWallCap[] = SHEAR_WALL_SPECS.map((spec) => {
    const mult = spec.blocked ? sgFactor : sgFactor * unblockedAdjFactor;
    const side1Reduced = spec.side1Nominal * mult;
    const side2Reduced = spec.side2Nominal * mult;
    const side1SeismicAsdPlf =
      cfg.seismicAsdFactor > 0 ? side1Reduced / cfg.seismicAsdFactor : 0;
    const seismicAsdPlf =
      cfg.seismicAsdFactor > 0 ? (side1Reduced + side2Reduced) / cfg.seismicAsdFactor : 0;
    const windAsdPlf =
      cfg.windAsdFactor > 0 ? (side1Reduced + side2Reduced) / cfg.windAsdFactor : 0;

    return {
      code: spec.code,
      blocked: spec.blocked,
      description: spec.description,
      sheathingLabel: spec.sheathingLabel,
      side1Nominal: spec.side1Nominal,
      side2Nominal: spec.side2Nominal,
      side1Reduced,
      side2Reduced,
      side1SeismicAsdPlf,
      seismicAsdPlf,
      windAsdPlf,
    };
  });

  const byCode = {} as Record<ShearWallCode, ComputedShearWallCap>;
  for (const w of walls) byCode[w.code] = w;

  return { sgFactor, unblockedAdjFactor, walls, byCode };
}

// ---------------------------------------------------------------------------
// 4. ASPECT RATIO FACTOR & Co FACTOR (SDPWS 4.3.3.5)
// ---------------------------------------------------------------------------
export function calcAspectRatioFactor(swCode: ShearWallCode, aspectRatio: number): number {
  if (aspectRatio > 3.5) return 0;
  if (swCode === 'SW0' && aspectRatio > 2) return 0;
  if (aspectRatio > 2) return 1.25 - 0.125 * aspectRatio;
  return 1;
}

export function calcPerforatedCo(fullHeightRatio: number, maxOpeningHeightRatio: number): number {
  if (!Number.isFinite(fullHeightRatio) || !Number.isFinite(maxOpeningHeightRatio)) return 0;

  let colIdx = 4;
  for (let i = 0; i < CO_OPENING_THRESHOLDS.length; i++) {
    if (maxOpeningHeightRatio < CO_OPENING_THRESHOLDS[i]) {
      colIdx = i;
      break;
    }
  }
  const colValues = CO_TABLE.map((row) => row[colIdx]);
  const x = Math.max(0.1, Math.min(1.0, fullHeightRatio));
  for (let i = 0; i < CO_FULL_HEIGHT_RATIOS.length - 1; i++) {
    const x0 = CO_FULL_HEIGHT_RATIOS[i];
    const x1 = CO_FULL_HEIGHT_RATIOS[i + 1];
    if (x >= x0 && x <= x1) {
      const y0 = colValues[i];
      const y1 = colValues[i + 1];
      return y0 + ((x - x0) / (x1 - x0)) * (y1 - y0);
    }
  }
  return colValues[colValues.length - 1];
}

// ---------------------------------------------------------------------------
// 5. PERFORATED & SEGMENTED SHEAR WALL + HDU (matches PERF/SEG & HDU sheets)
// ---------------------------------------------------------------------------
export interface ComputedPerfWall extends PerfWallRow {
  aspectRatio: number | null;
  percentFullHeight: number | null;
  openingHeightRatio: number | null;
  coFactor: number;
  aspectFactor: number;
  baseWindPlf: number;
  designWindPlf: number;
  windCapLb: number;
  baseSeismicPlf: number;
  designSeismicPlf: number;
  seismicCapLb: number;
}

export interface ComputedSegWall extends SegWallRow {
  aspectRatio: number | null;
  aspectFactor: number;
  baseWindPlf: number;
  designWindPlf: number;
  windCapLb: number;
  baseSeismicPlf: number;
  designSeismicPlf: number;
  seismicCapLb: number;
}

export type EffectiveWallMethod = 'PERF' | 'SEG' | 'MIXED' | 'NONE';

export interface WallHoldDownResult {
  wallKey: string;
  label: string;
  wallType: 'PERF' | 'SEG';
  swCode: string;
  equationRef: string;
  deadLoadFactor: number;
  shearShareLb: number;
  wallLengthRefFt: number;
  wallHeightFt: number;
  effectiveFullHeightFt: number;
  coFactor: number | null;
  deadLoadPlf: number;
  deadLoadWLb: number;
  windUpliftPlf: number;
  windUpliftLb: number;
  netResistingCreditLb: number;
  tensionAboveLb: number;
  effectiveArmFt: number;
  compressionForceCLb: number;
  anchorBoltSize: string;
  anchorBoltCount: number;
  anchorBoltSpacingFt: number;
  anchorBoltMaxFt: number;
  overturningMomentMo: number;
  resistingMomentMd: number;
  requiredMomentMr: number;
  tensionForceTLb: number;
  notRequired: boolean;
  selectedModel: string | null;
  selectedCapacityLb: number | null;
  callout: string;
}

export interface HoldDownResult {
  equationRef: string;
  governingLabel: string | null;
  totalGridShearLb: number;
  deadLoadFactor: number;
  holdDownOffsetIn: number;
  effectiveArmFt: number;
  wallLengthRefFt: number;
  wallHeightFt: number;
  sumFullHeightFt: number;
  coFactor: number | null;
  deadLoadPlf: number;
  deadLoadWLb: number;
  windUpliftPlf: number;
  windUpliftLb: number;
  tensionAboveLb: number;
  compressionForceCLb: number;
  anchorBoltSize: string;
  anchorBoltCount: number;
  anchorBoltSpacingFt: number;
  anchorBoltMaxFt: number;
  estDriftIn: number;
  driftRatio: number;
  driftLimitRatio: number;
  driftPass: boolean;
  shearForceVLb: number;
  overturningMomentMo: number;
  resistingMomentMd: number;
  requiredMomentMr: number;
  tensionForceTLb: number;
  notRequired: boolean;
  selectedModel: string | null;
  selectedCapacityLb: number | null;
  callout: string;
}

export interface GridLineResult {
  effectiveMethod: EffectiveWallMethod;
  windAreaSqFt: number;
  windPressurePsf: number;
  windForceLb: number;
  perfWindCapacityLb: number;
  segWindCapacityLb: number;
  windCapacityLb: number;
  windPass: boolean;
  windDc: number;

  storySeismicShearLb: number;
  seismicTribWidthFt: number;
  seismicProportion: number;
  seismicForceLb: number;
  perfSeismicCapacityLb: number;
  segSeismicCapacityLb: number;
  seismicCapacityLb: number;
  seismicPass: boolean;
  seismicDc: number;

  perfWalls: ComputedPerfWall[];
  segWalls: ComputedSegWall[];
  wallHoldDowns: WallHoldDownResult[];
  holdDown: HoldDownResult;
  codeWarnings: string[];
}

/**
 * Derives SDPWS §4.3.3.5 perforated shear wall summary dimensions from an
 * explicit left-to-right list of piers and openings:
 * - Total Length (L) = sum of all segments (piers + openings)
 * - Full-Height Length (ΣLi) = sum of all pier lengths
 * - Min Pier (bmin) = narrowest pier length (> 0)
 * - Opening Height (max h0) = tallest opening height among openings
 */
export function derivePerfWallFromSegments(segments: PerfWallSegment[]): {
  perfLengthFt: number;
  fullHeightLengthFt: number;
  shortestSegFt: number;
  openingHeightFt: number;
} {
  let perfLengthFt = 0;
  let fullHeightLengthFt = 0;
  let shortestSegFt = Infinity;
  let openingHeightFt = 0;

  for (const seg of segments) {
    const len = Math.max(0, seg.lengthFt || 0);
    perfLengthFt += len;
    if (seg.kind === 'pier') {
      fullHeightLengthFt += len;
      if (len > 0 && len < shortestSegFt) {
        shortestSegFt = len;
      }
    } else if (seg.kind === 'opening') {
      const h = Math.max(0, seg.openingHeightFt || 0);
      if (h > openingHeightFt) {
        openingHeightFt = h;
      }
    }
  }

  return {
    perfLengthFt: Number(perfLengthFt.toFixed(2)),
    fullHeightLengthFt: Number(fullHeightLengthFt.toFixed(2)),
    shortestSegFt: Number.isFinite(shortestSegFt) ? Number(shortestSegFt.toFixed(2)) : 0,
    openingHeightFt: Number(openingHeightFt.toFixed(2)),
  };
}

export function calcGridLine(
  gl: GridLineItem,
  windPressurePsf: number,
  seismicResult: SeismicResult,
  caps: ShearCapacityTableResult,
  sds = 0.364,
  sdc: 'D' | 'D1' = 'D1',
  sdpwsEdition: SdpwsEdition = 'SDPWS_2021',
  asceEdition: AsceEdition = 'ASCE_7_16',
  buildingCode: BuildingCodeEdition = 'IBC_2021'
): GridLineResult {
  const sdpwsLabel = SDPWS_LABELS[sdpwsEdition]?.label ?? 'AWC SDPWS 2021';
  const asceLabel = ASCE_LABELS[asceEdition]?.label ?? 'ASCE 7-16';
  const bldgLabel = BUILDING_CODE_PRESETS[buildingCode]?.shortLabel ?? 'IBC/IRC 2021';
  const windAreaSqFt =
    Math.max(0, gl.windHeight1Ft) * Math.max(0, gl.windWidth1Ft) +
    Math.max(0, gl.windHeight2Ft) * Math.max(0, gl.windWidth2Ft);
  const windForceLb = windPressurePsf * windAreaSqFt;

  const storySeismicShearLb = seismicResult.storyShearResisted[gl.story] ?? 0;
  const seismicTribWidthFt =
    gl.seismicTribWidthFt !== null ? gl.seismicTribWidthFt : gl.windWidth1Ft;
  const seismicProportion =
    gl.totalBuildingWidthFt > 0 ? seismicTribWidthFt / gl.totalBuildingWidthFt : 0;
  const seismicForceLb = storySeismicShearLb * seismicProportion;

  const isHighSdc = sdc === 'D' || sdc === 'D1';
  const isGwbCombo = (code: ShearWallCode) => code === 'SW2' || code === 'SW3' || code === 'SW4';

  // Always evaluate BOTH perforated and segmented walls so mixed lines work seamlessly
  const perfWalls: ComputedPerfWall[] = gl.perfWalls.map((row) => {
    const aspectRatio = row.shortestSegFt > 0 ? row.wallHeightFt / row.shortestSegFt : null;
    const percentFullHeight =
      row.perfLengthFt > 0 ? row.fullHeightLengthFt / row.perfLengthFt : null;
    const openingHeightRatio =
      row.wallHeightFt > 0 ? row.openingHeightFt / row.wallHeightFt : null;
    const coFactor =
      percentFullHeight !== null && openingHeightRatio !== null
        ? calcPerforatedCo(percentFullHeight, openingHeightRatio)
        : 0;
    const aspectFactor =
      aspectRatio !== null ? calcAspectRatioFactor(row.swCode, aspectRatio) : 0;
    const spec = caps.byCode[row.swCode];
    const baseWindPlf = spec?.windAsdPlf ?? 0;
    // IBC §2306.3 / SDPWS §4.3.3.3: exclude GWB side for seismic in SDC D/D1 (SW2-SW4)
    const baseSeismicPlf =
      isHighSdc && isGwbCombo(row.swCode)
        ? (spec?.side1SeismicAsdPlf ?? 0)
        : (spec?.seismicAsdPlf ?? 0);
    const designWindPlf = aspectFactor * baseWindPlf * coFactor;
    const designSeismicPlf = aspectFactor * baseSeismicPlf * coFactor;
    const windCapLb = designWindPlf * row.perfLengthFt;
    const seismicCapLb = designSeismicPlf * row.perfLengthFt;
    return {
      ...row,
      aspectRatio,
      percentFullHeight,
      openingHeightRatio,
      coFactor,
      aspectFactor,
      baseWindPlf,
      designWindPlf,
      windCapLb,
      baseSeismicPlf,
      designSeismicPlf,
      seismicCapLb,
    };
  });

  const segWalls: ComputedSegWall[] = gl.segWalls.map((row) => {
    const aspectRatio = row.lengthFt > 0 ? row.heightFt / row.lengthFt : null;
    const aspectFactor =
      aspectRatio !== null ? calcAspectRatioFactor(row.swCode, aspectRatio) : 0;
    const spec = caps.byCode[row.swCode];
    const baseWindPlf = spec?.windAsdPlf ?? 0;
    // IBC §2306.3 / SDPWS §4.3.3.3: exclude GWB side for seismic in SDC D/D1 (SW2-SW4)
    const baseSeismicPlf =
      isHighSdc && isGwbCombo(row.swCode)
        ? (spec?.side1SeismicAsdPlf ?? 0)
        : (spec?.seismicAsdPlf ?? 0);
    const designWindPlf = aspectFactor * baseWindPlf;
    const designSeismicPlf = aspectFactor * baseSeismicPlf;
    const windCapLb = designWindPlf * row.lengthFt;
    const seismicCapLb = designSeismicPlf * row.lengthFt;
    return {
      ...row,
      aspectRatio,
      aspectFactor,
      baseWindPlf,
      designWindPlf,
      windCapLb,
      baseSeismicPlf,
      designSeismicPlf,
      seismicCapLb,
    };
  });

  const perfWindCapacityLb = perfWalls.reduce((s, r) => s + r.windCapLb, 0);
  const perfSeismicCapacityLb = perfWalls.reduce((s, r) => s + r.seismicCapLb, 0);
  const segWindCapacityLb = segWalls.reduce((s, r) => s + r.windCapLb, 0);
  const segSeismicCapacityLb = segWalls.reduce((s, r) => s + r.seismicCapLb, 0);

  const windCapacityLb = perfWindCapacityLb + segWindCapacityLb;
  const seismicCapacityLb = perfSeismicCapacityLb + segSeismicCapacityLb;

  const effectiveMethod: EffectiveWallMethod =
    perfWalls.length > 0 && segWalls.length > 0
      ? 'MIXED'
      : perfWalls.length > 0
        ? 'PERF'
        : segWalls.length > 0
          ? 'SEG'
          : 'NONE';

  const windPass = windCapacityLb > windForceLb;
  const seismicPass = seismicCapacityLb > seismicForceLb;
  const windDc = windCapacityLb > 0 ? windForceLb / windCapacityLb : windForceLb > 0 ? Infinity : 0;
  const seismicDc =
    seismicCapacityLb > 0 ? seismicForceLb / seismicCapacityLb : seismicForceLb > 0 ? Infinity : 0;

  // Overturning shear source & ASCE 7 ASD resisting dead load factor:
  //   Wind (Eq. 7): 0.6D + 0.6W
  //   Seismic (Eq. 10): (0.6 - 0.14*Sds)D + 0.7*rho*Qe
  const windGoverns =
    gl.overturningSource === 'Wind' ||
    (gl.overturningSource === 'Governing' && windForceLb >= seismicForceLb);

  const totalGridShearLb =
    gl.overturningSource === 'Wind'
      ? windForceLb
      : gl.overturningSource === 'Seismic'
        ? seismicForceLb
        : Math.max(windForceLb, seismicForceLb);

  const windDlFactor = 0.6;
  const seisDlFactor = Math.max(0, 0.6 - 0.14 * sds);
  const deadLoadFactor = windGoverns ? windDlFactor : seisDlFactor;
  const useDfSp = caps.sgFactor >= 1.0;

  const selectTie = (tensionForceTLb: number) => {
    const notRequired = tensionForceTLb <= 0;
    let selectedModel: string | null = null;
    let selectedCapacityLb: number | null = null;
    let callout = '';

    if (notRequired) {
      callout = 'Hold-downs not required. Factored dead load resists overturning forces.';
    } else if (gl.tieType === 'Hold Down') {
      const match = HOLD_DOWN_OPTIONS.find(
        (h) => tensionForceTLb < (useDfSp ? h.dfSpLb : h.spfHfLb)
      );
      if (match) {
        selectedModel = match.model;
        selectedCapacityLb = useDfSp ? match.dfSpLb : match.spfHfLb;
        callout = match.callout;
      } else {
        callout = 'Simpson HDUE hold-downs do not adequately resist overturning forces.';
      }
    } else {
      const match = STRAP_TIE_OPTIONS.find((st) => tensionForceTLb < st.capacityLb);
      if (match) {
        selectedModel = match.model;
        selectedCapacityLb = match.capacityLb;
        callout = match.callout;
      } else {
        callout = 'Strap ties do not adequately resist overturning forces.';
      }
    }

    return { notRequired, selectedModel, selectedCapacityLb, callout };
  };

  // Distribute total grid line shear using stiffness-adjusted weighting (2b/h factor for h/b > 2)
  type WallDistEntry = { cap: number; len: number; ar: number };
  const distEntries: WallDistEntry[] = [
    ...perfWalls.map((w) => ({
      cap: Math.max(0, windGoverns ? w.windCapLb : w.seismicCapLb),
      len: Math.max(0, w.perfLengthFt),
      ar: w.aspectRatio ?? 0,
    })),
    ...segWalls.map((w) => ({
      cap: Math.max(0, windGoverns ? w.windCapLb : w.seismicCapLb),
      len: Math.max(0, w.lengthFt),
      ar: w.aspectRatio ?? 0,
    })),
  ];
  const stiffnessWeight = (cap: number, ar: number) =>
    Math.max(0, cap) * (ar > 2 ? 2 / ar : 1);
  const totalDistWeight = distEntries.reduce((s, e) => s + stiffnessWeight(e.cap, e.ar), 0);
  const totalDistLen = distEntries.reduce((s, e) => s + e.len, 0);
  const totalWallCount = distEntries.length;

  const getShare = (cap: number, len: number, ar: number) => {
    if (totalWallCount === 0) return 0;
    if (totalWallCount === 1) return 1;
    if (totalDistWeight > 0) return stiffnessWeight(cap, ar) / totalDistWeight;
    if (totalDistLen > 0) return Math.max(0, len) / totalDistLen;
    return 1 / totalWallCount;
  };

  // Hold-down bolt edge inset e (in) -> effective moment arm L - 2e
  const holdDownOffsetIn = Math.max(0, gl.holdDownOffsetIn ?? 0);
  const offsetFt = holdDownOffsetIn / 12;

  // Conservative 5/8" ASTM F1554 Gr. 36 anchor bolt ASD single-shear parallel-to-grain (NDS)
  const anchorBoltSize = '5/8"';
  const boltAllowableLb = useDfSp ? 780 : 660;
  const calcAnchors = (shearLb: number, wallLenFt: number, unitSeisPlf: number) => {
    const maxSpacingFt = isHighSdc && unitSeisPlf > 350 ? 4 : 6;
    if (wallLenFt <= 0) {
      return { anchorBoltSize, anchorBoltCount: 0, anchorBoltSpacingFt: 0, anchorBoltMaxFt: maxSpacingFt };
    }
    const minByCode = Math.max(2, Math.ceil(wallLenFt / maxSpacingFt) + 1);
    const minByShear = shearLb > 0 ? Math.ceil(shearLb / boltAllowableLb) : 0;
    const count = Math.max(minByCode, minByShear);
    const spacingFt = count > 1 ? wallLenFt / (count - 1) : wallLenFt;
    return {
      anchorBoltSize,
      anchorBoltCount: count,
      anchorBoltSpacingFt: Math.min(maxSpacingFt, spacingFt),
      anchorBoltMaxFt: maxSpacingFt,
    };
  };

  const wallHoldDowns: WallHoldDownResult[] = [];

  perfWalls.forEach((w, i) => {
    const share = getShare(
      windGoverns ? w.windCapLb : w.seismicCapLb,
      w.perfLengthFt,
      w.aspectRatio ?? 0
    );
    const shearShareLb = totalGridShearLb * share;
    const wallLengthRefFt = Math.max(0, w.perfLengthFt);
    const effectiveFullHeightFt = Math.min(wallLengthRefFt, Math.max(0, w.fullHeightLengthFt));
    const deadLoadPlf = Math.max(0, w.deadLoadPlf ?? 0);
    const windUpliftPlf = Math.max(0, w.windUpliftPlf ?? 0);
    const tensionAboveLb = Math.max(0, w.tensionAboveLb ?? 0);
    const deadLoadWLb = deadLoadPlf * effectiveFullHeightFt;
    const windUpliftLb = windGoverns ? windUpliftPlf * effectiveFullHeightFt : 0;
    const overturningMomentMo = w.wallHeightFt * shearShareLb;
    // SDPWS §4.3.6.4.2 Eq. 4.3-8 with optional L - 2e bolt offset
    const effectiveArmFt = Math.max(
      0.5,
      effectiveFullHeightFt > 0 ? Math.max(0.5, effectiveFullHeightFt - 2 * offsetFt) : 0
    );
    const effectiveDenom = w.coFactor * effectiveArmFt;
    const grossTensionLb = effectiveDenom > 0 ? overturningMomentMo / effectiveDenom : 0;
    const netResistingCreditLb = (deadLoadFactor * deadLoadWLb - windUpliftLb) / 2;
    const tensionForceTLb = Math.max(0, grossTensionLb - netResistingCreditLb) + tensionAboveLb;
    const compressionForceCLb = tensionForceTLb + deadLoadWLb / 2;
    const resistingMomentMd = netResistingCreditLb * wallLengthRefFt;
    const requiredMomentMr = overturningMomentMo - resistingMomentMd;
    const tie = selectTie(tensionForceTLb);
    const anchors = calcAnchors(shearShareLb, effectiveFullHeightFt, w.designSeismicPlf);

    wallHoldDowns.push({
      wallKey: `perf-${w.id}`,
      label: `P${i + 1}`,
      wallType: 'PERF',
      swCode: w.swCode,
      equationRef: `${sdpwsLabel} Eq. 4.3-8`,
      deadLoadFactor,
      shearShareLb,
      wallLengthRefFt,
      wallHeightFt: w.wallHeightFt,
      effectiveFullHeightFt,
      coFactor: w.coFactor,
      deadLoadPlf,
      deadLoadWLb,
      windUpliftPlf,
      windUpliftLb,
      netResistingCreditLb,
      tensionAboveLb,
      effectiveArmFt,
      compressionForceCLb,
      ...anchors,
      overturningMomentMo,
      resistingMomentMd,
      requiredMomentMr,
      tensionForceTLb,
      ...tie,
    });
  });

  segWalls.forEach((w, i) => {
    const share = getShare(
      windGoverns ? w.windCapLb : w.seismicCapLb,
      w.lengthFt,
      w.aspectRatio ?? 0
    );
    const shearShareLb = totalGridShearLb * share;
    const wallLengthRefFt = Math.max(0, w.lengthFt);
    const deadLoadPlf = Math.max(0, w.deadLoadPlf ?? 0);
    const windUpliftPlf = Math.max(0, w.windUpliftPlf ?? 0);
    const tensionAboveLb = Math.max(0, w.tensionAboveLb ?? 0);
    const deadLoadWLb = deadLoadPlf * wallLengthRefFt;
    const windUpliftLb = windGoverns ? windUpliftPlf * wallLengthRefFt : 0;
    const overturningMomentMo = w.heightFt * shearShareLb;
    // SDPWS §4.3.6.1.2 Eq. 4.3-7 with optional L - 2e bolt offset
    const effectiveArmFt = Math.max(0.5, wallLengthRefFt - 2 * offsetFt);
    const netResistingCreditLb = (deadLoadFactor * deadLoadWLb - windUpliftLb) / 2;
    const resistingMomentMd = netResistingCreditLb * wallLengthRefFt;
    const requiredMomentMr = overturningMomentMo - resistingMomentMd;
    const localTensionLb =
      requiredMomentMr > 0 && wallLengthRefFt > 0 ? requiredMomentMr / effectiveArmFt : 0;
    const tensionForceTLb = localTensionLb + tensionAboveLb;
    const compressionForceCLb = tensionForceTLb + deadLoadWLb / 2;
    const tie = selectTie(tensionForceTLb);
    const anchors = calcAnchors(shearShareLb, wallLengthRefFt, w.designSeismicPlf);

    wallHoldDowns.push({
      wallKey: `seg-${w.id}`,
      label: `S${i + 1}`,
      wallType: 'SEG',
      swCode: w.swCode,
      equationRef: `${sdpwsLabel} Eq. 4.3-7`,
      deadLoadFactor,
      shearShareLb,
      wallLengthRefFt,
      wallHeightFt: w.heightFt,
      effectiveFullHeightFt: wallLengthRefFt,
      coFactor: null,
      deadLoadPlf,
      deadLoadWLb,
      windUpliftPlf,
      windUpliftLb,
      netResistingCreditLb,
      tensionAboveLb,
      effectiveArmFt,
      compressionForceCLb,
      ...anchors,
      overturningMomentMo,
      resistingMomentMd,
      requiredMomentMr,
      tensionForceTLb,
      ...tie,
    });
  });

  const equationRef =
    effectiveMethod === 'MIXED'
      ? `${sdpwsLabel} Eq. 4.3-8 (PERF) & Eq. 4.3-7 (SEG) · ${asceLabel}`
      : effectiveMethod === 'PERF'
        ? `${sdpwsLabel} Eq. 4.3-8 (T = Vh / CoΣLi) · ${asceLabel}`
        : effectiveMethod === 'SEG'
          ? `${sdpwsLabel} Eq. 4.3-7 (T = Mr / b) · ${asceLabel}`
          : `${sdpwsLabel} · ${asceLabel}`;

  const governingWall =
    wallHoldDowns.length > 0
      ? wallHoldDowns.reduce((best, cur) =>
          cur.tensionForceTLb > best.tensionForceTLb ? cur : best
        )
      : null;

  // Estimated governing wall deflection (SDPWS Eq. 4.3-1 simplified 3-term estimate)
  // Double 2x4 boundary post (A = 5.25 in^2, E = 1,400,000 psi), Ga ≈ 13 kips/in (7/16" WSP), δa ≈ 0.03 in
  const driftLimitRatio = 0.02;
  let estDriftIn = 0;
  let driftRatio = 0;
  if (governingWall && governingWall.effectiveFullHeightFt > 0 && governingWall.wallHeightFt > 0) {
    const hIn = governingWall.wallHeightFt * 12;
    const bIn = governingWall.effectiveFullHeightFt * 12;
    const vPlf = governingWall.shearShareLb / governingWall.effectiveFullHeightFt;
    const ePsi = useDfSp ? 1_600_000 : 1_400_000;
    const areaPost = 5.25;
    const gaKipIn = 13.0;
    const termBending = (8 * vPlf * Math.pow(governingWall.wallHeightFt, 3)) / (ePsi * areaPost * governingWall.effectiveFullHeightFt);
    const termShear = (vPlf * governingWall.wallHeightFt) / (1000 * gaKipIn);
    const termHoldDown = (governingWall.wallHeightFt / governingWall.effectiveFullHeightFt) * 0.03;
    estDriftIn = Math.max(0, termBending + termShear + termHoldDown);
    driftRatio = estDriftIn / hIn;
    void bIn;
  }
  const driftPass = driftRatio <= driftLimitRatio;

  const holdDown: HoldDownResult = governingWall
    ? {
        equationRef,
        governingLabel: governingWall.label,
        totalGridShearLb,
        deadLoadFactor,
        holdDownOffsetIn,
        effectiveArmFt: governingWall.effectiveArmFt,
        wallLengthRefFt: governingWall.wallLengthRefFt,
        wallHeightFt: governingWall.wallHeightFt,
        sumFullHeightFt: governingWall.effectiveFullHeightFt,
        coFactor: governingWall.coFactor,
        deadLoadPlf: governingWall.deadLoadPlf,
        deadLoadWLb: governingWall.deadLoadWLb,
        windUpliftPlf: governingWall.windUpliftPlf,
        windUpliftLb: governingWall.windUpliftLb,
        tensionAboveLb: governingWall.tensionAboveLb,
        compressionForceCLb: governingWall.compressionForceCLb,
        anchorBoltSize: governingWall.anchorBoltSize,
        anchorBoltCount: governingWall.anchorBoltCount,
        anchorBoltSpacingFt: governingWall.anchorBoltSpacingFt,
        anchorBoltMaxFt: governingWall.anchorBoltMaxFt,
        estDriftIn,
        driftRatio,
        driftLimitRatio,
        driftPass,
        shearForceVLb: governingWall.shearShareLb,
        overturningMomentMo: governingWall.overturningMomentMo,
        resistingMomentMd: governingWall.resistingMomentMd,
        requiredMomentMr: governingWall.requiredMomentMr,
        tensionForceTLb: governingWall.tensionForceTLb,
        notRequired: governingWall.notRequired,
        selectedModel: governingWall.selectedModel,
        selectedCapacityLb: governingWall.selectedCapacityLb,
        callout: governingWall.callout,
      }
    : {
        equationRef,
        governingLabel: null,
        totalGridShearLb,
        deadLoadFactor,
        holdDownOffsetIn,
        effectiveArmFt: 0,
        wallLengthRefFt: 0,
        wallHeightFt: 0,
        sumFullHeightFt: 0,
        coFactor: null,
        deadLoadPlf: 0,
        deadLoadWLb: 0,
        windUpliftPlf: 0,
        windUpliftLb: 0,
        tensionAboveLb: 0,
        compressionForceCLb: 0,
        anchorBoltSize,
        anchorBoltCount: 0,
        anchorBoltSpacingFt: 0,
        anchorBoltMaxFt: 6,
        estDriftIn: 0,
        driftRatio: 0,
        driftLimitRatio,
        driftPass: true,
        shearForceVLb: 0,
        overturningMomentMo: 0,
        resistingMomentMd: 0,
        requiredMomentMr: 0,
        tensionForceTLb: 0,
        notRequired: true,
        selectedModel: null,
        selectedCapacityLb: null,
        callout: 'Add at least one perforated or segmented shear wall to evaluate hold-downs.',
      };

  // Automated SDPWS & IBC/IRC Code Compliance Warnings across BOTH wall arrays
  const codeWarnings: string[] = [];
  const allRows: Array<{ swCode: string; baseSeismicPlf: number; aspectRatio: number | null }> = [
    ...perfWalls,
    ...segWalls,
  ];
  const usesGwb = allRows.some((w) => w.swCode === 'SW2' || w.swCode === 'SW3' || w.swCode === 'SW4');
  const usesUnblocked = allRows.some((w) => w.swCode === 'SW0');
  const highSeisShear = allRows.some((w) => w.baseSeismicPlf > 350);

  if (allRows.length > 1) {
    const validArs = allRows.map((w) => w.aspectRatio).filter((ar): ar is number => ar !== null && Number.isFinite(ar));
    if (validArs.length > 1 && Math.max(...validArs) - Math.min(...validArs) > 1.0) {
      codeWarnings.push(
        `Multi-wall stiffness check: Aspect ratios (h/b) vary by ${(Math.max(...validArs) - Math.min(...validArs)).toFixed(2)} across this grid line — shear is distributed using 2b/h stiffness weighting.`
      );
    }
  }
  perfWalls.forEach((w, i) => {
    if ((w.offsetFromGridFt ?? 0) > 0.75) {
      codeWarnings.push(
        `Wall P${i + 1}: Offset ${(w.offsetFromGridFt ?? 0).toFixed(1)} ft from ${gl.name} — verify out-of-plane collector/sub-diaphragm blocking transfer (IBC §2306 / SDPWS; prescriptive IRC §R602.10.1.3 allows ≤ 4 ft).`
      );
    }
  });
  segWalls.forEach((w, i) => {
    if ((w.offsetFromGridFt ?? 0) > 0.75) {
      codeWarnings.push(
        `Wall S${i + 1}: Offset ${(w.offsetFromGridFt ?? 0).toFixed(1)} ft from ${gl.name} — verify out-of-plane collector/sub-diaphragm blocking transfer (IBC §2306 / SDPWS; prescriptive IRC §R602.10.1.3 allows ≤ 4 ft).`
      );
    }
  });
  if (gl.isInterior || perfWalls.some((w) => w.isInterior) || segWalls.some((w) => w.isInterior)) {
    codeWarnings.push(
      `Interior shear wall checklist: (1) Connect top directly to diaphragm above with blocking/straps (not just dropped ceiling), (2) provide drag-strut/collector continuity into wall, (3) verify continuous footing or thickened slab below (not unreinforced 4" slab-on-grade).`
    );
  }
  if (!driftPass) {
    codeWarnings.push(
      `Estimated governing drift (${estDriftIn.toFixed(2)}" = ${(driftRatio * 100).toFixed(2)}% of h) exceeds 2.0% limit — verify full SDPWS Eq. 4.3-1 deflection or stiffen wall.`
    );
  }
  if (windGoverns) {
    wallHoldDowns.forEach((wh) => {
      if (wh.windUpliftLb > wh.deadLoadFactor * wh.deadLoadWLb) {
        codeWarnings.push(
          `Wall ${wh.label}: Concurrent ASD wind uplift (${Math.round(wh.windUpliftLb)} lb) exceeds factored dead load (${Math.round(wh.deadLoadFactor * wh.deadLoadWLb)} lb) — net uplift tension is added to the hold-down.`
        );
      }
    });
  }
  if (effectiveMethod === 'MIXED') {
    codeWarnings.push(
      `${sdpwsLabel} §4.3.3.4 / §4.3.4: Combined perforated and segmented walls share this grid line. Shear is distributed proportionally with 2b/h stiffness weighting — verify collector/drag-strut continuity and diaphragm transfer between walls.`
    );
  }
  if (isHighSdc && usesGwb) {
    codeWarnings.push(
      `${bldgLabel} §2306.3 / ${sdpwsLabel} §4.3.3.3: GWB side (SW2–SW4) is automatically excluded from seismic capacity in SDC D–F (WSP side only). GWB remains included for wind.`
    );
  }
  if (isHighSdc && highSeisShear) {
    codeWarnings.push(
      `${sdpwsLabel} §4.3.6.4.3 & §4.3.7.1: Seismic ASD unit shear > 350 plf in SDC D–F requires 3× nominal framing (or double 2×) at adjoining panel edges, staggered edge nailing, and 0.229″ × 3″ × 3″ steel plate washers on anchor bolts.`
    );
  }
  if (usesUnblocked) {
    const maxUnblockedH = Math.max(
      0,
      ...perfWalls.filter((w) => w.swCode === 'SW0').map((w) => w.wallHeightFt),
      ...segWalls.filter((w) => w.swCode === 'SW0').map((w) => w.heightFt)
    );
    if (maxUnblockedH > 16) {
      codeWarnings.push(
        `${sdpwsLabel} §4.3.3.2: Unblocked shear wall (SW0) height (${maxUnblockedH} ft) exceeds the 16 ft maximum limit.`
      );
    }
    const badAr = allRows.some((w) => w.swCode === 'SW0' && w.aspectRatio !== null && w.aspectRatio > 2);
    if (badAr) {
      codeWarnings.push(
        `${sdpwsLabel} Table 4.3.4: Unblocked shear wall (SW0) aspect ratio h/b exceeds 2:1 (capacity reduced to 0).`
      );
    }
  }
  perfWalls.forEach((w, i) => {
    if (w.fullHeightLengthFt > w.perfLengthFt) {
      codeWarnings.push(
        `Perforated wall P${i + 1}: Full-height length (${w.fullHeightLengthFt} ft) exceeds total wall length (${w.perfLengthFt} ft) — capped at ${w.perfLengthFt} ft for overturning.`
      );
    }
    if (w.coFactor === 0 && totalGridShearLb > 0) {
      codeWarnings.push(
        `Perforated wall P${i + 1}: Co = 0 or zero full-height sheathing — check opening height / full-height segment inputs.`
      );
    }
  });
  if (perfWalls.some((w) => w.wallHeightFt > 20)) {
    codeWarnings.push(`${sdpwsLabel} §4.3.5.3: Perforated shear wall height exceeds the 20 ft maximum limit.`);
  }
  if (allRows.some((w) => w.aspectRatio !== null && w.aspectRatio > 3.5)) {
    codeWarnings.push(`${sdpwsLabel} Table 4.3.4: Blocked shear wall aspect ratio h/b exceeds 3.5:1 (capacity reduced to 0).`);
  }

  return {
    effectiveMethod,
    windAreaSqFt,
    windPressurePsf,
    windForceLb,
    perfWindCapacityLb,
    segWindCapacityLb,
    windCapacityLb,
    windPass,
    windDc,
    storySeismicShearLb,
    seismicTribWidthFt,
    seismicProportion,
    seismicForceLb,
    perfSeismicCapacityLb,
    segSeismicCapacityLb,
    seismicCapacityLb,
    seismicPass,
    seismicDc,
    perfWalls,
    segWalls,
    wallHoldDowns,
    holdDown,
    codeWarnings,
  };
}

// ---------------------------------------------------------------------------
// 6. APA PORTAL FRAME / LRP (matches hidden `LRP` sheet)
// ---------------------------------------------------------------------------
export interface LrpResult {
  areaSqFt: number;
  windPressurePsf: number;
  windForceLb: number;
  cap8ftLb: number;
  cap10ftLb: number;
  perFrameCapLb: number;
  totalCapacityLb: number;
  pass: boolean;
}

export function calcLrp(item: LrpItem, projectWindPsf: number): LrpResult {
  const areaSqFt = Math.max(0, item.windHeightFt) * Math.max(0, item.windWidthFt);
  const windPressurePsf = item.windPressurePsf !== null ? item.windPressurePsf : projectWindPsf;
  const windForceLb = windPressurePsf * areaSqFt;

  const { w1, w2, h1, h2, asdW1H1, asdW1H2, asdW2H1, asdW2H2 } = LRP_TABLE;
  const cap8ftLb = asdW1H1 + ((item.panelWidthIn - w1) * (asdW2H1 - asdW1H1)) / (w2 - w1);
  const cap10ftLb = asdW1H2 + ((item.panelWidthIn - w1) * (asdW2H2 - asdW1H2)) / (w2 - w1);
  const perFrameCapLb = cap10ftLb + ((h2 - item.panelHeightFt) * (cap8ftLb - cap10ftLb)) / (h2 - h1);
  const totalCapacityLb =
    item.bothSides ? perFrameCapLb * item.panelCount * 2 : perFrameCapLb * item.panelCount;

  return {
    areaSqFt,
    windPressurePsf,
    windForceLb,
    cap8ftLb,
    cap10ftLb,
    perFrameCapLb,
    totalCapacityLb,
    pass: totalCapacityLb > windForceLb,
  };
}

// ---------------------------------------------------------------------------
// 7. GRID PLAN TRIBUTARY CALCULATOR (spacing between grids -> tributary width)
// ---------------------------------------------------------------------------
export interface AxisTributary extends GridAxisDef {
  positionFt: number;
  tributaryWidthFt: number;
}

export interface AxisSummary {
  totalSpanFt: number;
  items: AxisTributary[];
}

export function computeAxisTributaries(axes: GridAxisDef[]): AxisSummary {
  const n = axes.length;
  if (n === 0) return { totalSpanFt: 0, items: [] };

  let pos = 0;
  const items: AxisTributary[] = axes.map((ax, i) => {
    const prevGap = i > 0 ? Math.max(0, axes[i - 1].spacingToNextFt) : 0;
    const nextGap = i < n - 1 ? Math.max(0, ax.spacingToNextFt) : 0;
    const tributaryWidthFt = prevGap / 2 + nextGap / 2;
    const positionFt = pos;
    if (i < n - 1) pos += nextGap;
    return { ...ax, positionFt, tributaryWidthFt };
  });

  return { totalSpanFt: pos, items };
}

function extractTagForSync(name: string): string {
  const m = name.match(/\bGRID\s+([A-Z0-9]+)\b/i);
  if (m) return m[1].toUpperCase();
  const parts = name.trim().split(/\s+/);
  const last = parts[parts.length - 1] ?? '';
  if (/^[A-Z0-9]{1,3}$/i.test(last)) return last.toUpperCase();
  return '';
}

export function syncGridLinesWithPlan(
  horizontalGrids: GridAxisDef[],
  verticalGrids: GridAxisDef[],
  gridLines: GridLineItem[]
): GridLineItem[] {
  const hSum = computeAxisTributaries(horizontalGrids);
  const vSum = computeAxisTributaries(verticalGrids);

  return gridLines.map((gl) => {
    const tag = extractTagForSync(gl.name);
    const hMatch = hSum.items.find((x) => x.label.trim().toUpperCase() === tag);
    if (hMatch) {
      return {
        ...gl,
        windWidth1Ft: Number(hMatch.tributaryWidthFt.toFixed(2)),
        seismicTribWidthFt: Number(hMatch.tributaryWidthFt.toFixed(2)),
        totalBuildingWidthFt: Number(hSum.totalSpanFt.toFixed(2)) || gl.totalBuildingWidthFt,
      };
    }
    const vMatch = vSum.items.find((x) => x.label.trim().toUpperCase() === tag);
    if (vMatch) {
      return {
        ...gl,
        windWidth1Ft: Number(vMatch.tributaryWidthFt.toFixed(2)),
        seismicTribWidthFt: Number(vMatch.tributaryWidthFt.toFixed(2)),
        totalBuildingWidthFt: Number(vSum.totalSpanFt.toFixed(2)) || gl.totalBuildingWidthFt,
      };
    }
    return gl;
  });
}

// ---------------------------------------------------------------------------
// 8. BOUNDARY POST / STUD PACK SIZER (NDS Column Stability Factor Cp)
// ---------------------------------------------------------------------------
export interface BoundaryPostResult {
  label: string;
  widthIn: number;
  depthIn: number;
  allowableLb: number;
  dcRatio: number;
  pass: boolean;
  note: string;
}

export function calcBoundaryPost(
  compressionLb: number,
  wallHeightFt: number,
  useDfSp: boolean,
  selectedModel: string | null
): BoundaryPostResult {
  const hdMeta = selectedModel ? HOLD_DOWN_OPTIONS.find((h) => h.model === selectedModel) : undefined;
  const minW = hdMeta?.minPostWidthIn ?? 3.0;
  const minD = hdMeta?.minPostDepthIn ?? 3.5;

  // Conservative No. 2 grade sawn lumber values, CD = 1.6 (wind/seismic ASD)
  const fcStar = (useDfSp ? 1350 : 1150) * 1.6;
  const eMin = useDfSp ? 580_000 : 470_000;
  const c = 0.8;
  const leIn = Math.max(48, wallHeightFt * 12);

  const evalPost = (depthIn: number, areaIn2: number) => {
    // Out-of-plane buckling governs (sheathing braces stud pack in wall plane)
    const slenderness = Math.min(50, leIn / depthIn);
    const fcE = (0.822 * eMin) / (slenderness * slenderness);
    const ratio = fcE / fcStar;
    const cp =
      (1 + ratio) / (2 * c) -
      Math.sqrt(Math.max(0, Math.pow((1 + ratio) / (2 * c), 2) - ratio / c));
    return Math.max(0, fcStar * cp * areaIn2);
  };

  for (const opt of BOUNDARY_POST_OPTIONS) {
    if (opt.widthIn + 0.01 < minW || opt.depthIn + 0.01 < minD) continue;
    const allow = evalPost(opt.depthIn, opt.areaIn2);
    if (allow >= compressionLb) {
      return {
        label: opt.label,
        widthIn: opt.widthIn,
        depthIn: opt.depthIn,
        allowableLb: allow,
        dcRatio: allow > 0 ? compressionLb / allow : 0,
        pass: true,
        note: hdMeta ? `Meets ${hdMeta.model} min. post (${hdMeta.minPost})` : 'NDS No. 2, CD=1.6',
      };
    }
  }

  const largest = BOUNDARY_POST_OPTIONS[BOUNDARY_POST_OPTIONS.length - 1];
  const maxAllow = evalPost(largest.depthIn, largest.areaIn2);
  return {
    label: `${largest.label} (Verify PSL/Glulam)`,
    widthIn: largest.widthIn,
    depthIn: largest.depthIn,
    allowableLb: maxAllow,
    dcRatio: maxAllow > 0 ? compressionLb / maxAllow : Infinity,
    pass: false,
    note: 'Exceeds 6×6 sawn lumber capacity — verify engineered post (PSL/LSL/HSS).',
  };
}

// ---------------------------------------------------------------------------
// 9. FOUNDATION EMBEDMENT & EDGE-DISTANCE CHECK (HDUE Reference)
// ---------------------------------------------------------------------------
export interface FoundationCheckResult {
  anchorBolt: string;
  embedIn: number;
  edgeDistIn: number;
  minFootingWidthIn: number;
  note: string;
}

export function getFoundationCheck(selectedModel: string | null): FoundationCheckResult | null {
  if (!selectedModel) return null;
  const hd = HOLD_DOWN_OPTIONS.find((h) => h.model === selectedModel);
  if (!hd) return null;
  return {
    anchorBolt: hd.anchorBolt,
    embedIn: hd.embedIn,
    edgeDistIn: hd.edgeDistIn,
    minFootingWidthIn: hd.minFootingWidthIn,
    note: `Min. ${hd.embedIn}" embed · ${hd.edgeDistIn}" edge · ${hd.minFootingWidthIn}" stem/footing (ACI 318 ref, f'c ≥ 2,500 psi)`,
  };
}

// ---------------------------------------------------------------------------
// 10. FLEXIBLE WOOD DIAPHRAGM, CHORD & COLLECTOR CALCULATOR (SDPWS 4.2)
// ---------------------------------------------------------------------------
export interface DiaphragmDirectionResult {
  direction: 'N-S (Transverse)' | 'E-W (Longitudinal)';
  spanLFt: number; // span perpendicular to lateral load
  depthBFt: number; // depth parallel to lateral load
  aspectRatio: number;
  windForceLb: number;
  seismicForceLb: number;
  governingSource: 'Wind' | 'Seismic';
  governingForceLb: number;
  unitShearPlf: number;
  chordForceLb: number; // T = C = (V * L) / (8 * B)
  scheduleId: string;
  scheduleLabel: string;
  nailSpacing: string;
  allowablePlf: number;
  dcRatio: number;
  aspectPass: boolean;
  shearPass: boolean;
  pass: boolean;
}

export interface CollectorLineResult {
  gridName: string;
  story: StoryLevel;
  deliveredShearLb: number;
  wallCapacityLb: number;
  collectorForceLb: number; // drag force = max(0, delivered - capacity)
}

export interface DiaphragmResult {
  story: StoryLevel;
  transverse: DiaphragmDirectionResult;
  longitudinal: DiaphragmDirectionResult;
  collectors: CollectorLineResult[];
}

export function calcDiaphragm(
  opts: {
    story: StoryLevel;
    lengthFt: number; // X dimension (ft)
    widthFt: number; // Y dimension (ft)
    storyHeightFt: number;
    windPressurePsf: number;
    seismicStoryShearLb: number;
    sgFactor: number;
    windAsdFactor: number;
    seismicAsdFactor: number;
    scheduleIdOverride?: string | null;
    gridLines: Array<{ name: string; story: StoryLevel; windForceLb: number; seismicForceLb: number; windCapLb: number; seismicCapLb: number }>;
  }
): DiaphragmResult {
  const Lx = Math.max(1, opts.lengthFt);
  const Wy = Math.max(1, opts.widthFt);
  const hEff = Math.max(4, opts.storyHeightFt);

  const evalDir = (
    direction: 'N-S (Transverse)' | 'E-W (Longitudinal)',
    spanLFt: number,
    depthBFt: number
  ): DiaphragmDirectionResult => {
    const windForceLb = opts.windPressurePsf * hEff * spanLFt;
    const seismicForceLb = opts.seismicStoryShearLb;
    const governingSource: 'Wind' | 'Seismic' = windForceLb >= seismicForceLb ? 'Wind' : 'Seismic';
    const governingForceLb = Math.max(windForceLb, seismicForceLb);
    const unitShearPlf = governingForceLb / (2 * depthBFt);
    // Simple-span flexible diaphragm chord force: M = wL^2/8 = VL/8 => T = C = M/B
    const chordForceLb = (governingForceLb * spanLFt) / (8 * depthBFt);
    const aspectRatio = spanLFt / depthBFt;

    const getAllow = (opt: (typeof DIAPHRAGM_OPTIONS)[number]) => {
      const nom = governingSource === 'Wind' ? opt.nominalWindPlf : opt.nominalSeisPlf;
      const div = governingSource === 'Wind' ? opts.windAsdFactor : opts.seismicAsdFactor;
      return div > 0 ? (nom * Math.min(1, opts.sgFactor)) / div : 0;
    };

    let chosen =
      (opts.scheduleIdOverride
        ? DIAPHRAGM_OPTIONS.find((d) => d.id === opts.scheduleIdOverride)
        : undefined) ??
      DIAPHRAGM_OPTIONS.find(
        (d) => getAllow(d) >= unitShearPlf && aspectRatio <= d.maxAspectRatio
      ) ??
      DIAPHRAGM_OPTIONS[DIAPHRAGM_OPTIONS.length - 1];

    const allowablePlf = getAllow(chosen);
    const dcRatio = allowablePlf > 0 ? unitShearPlf / allowablePlf : Infinity;
    const aspectPass = aspectRatio <= chosen.maxAspectRatio;
    const shearPass = unitShearPlf <= allowablePlf;

    return {
      direction,
      spanLFt,
      depthBFt,
      aspectRatio,
      windForceLb,
      seismicForceLb,
      governingSource,
      governingForceLb,
      unitShearPlf,
      chordForceLb,
      scheduleId: chosen.id,
      scheduleLabel: chosen.label,
      nailSpacing: chosen.spacing,
      allowablePlf,
      dcRatio,
      aspectPass,
      shearPass,
      pass: aspectPass && shearPass,
    };
  };

  // N-S load acts perpendicular to Lx (span = Lx, depth = Wy)
  const transverse = evalDir('N-S (Transverse)', Lx, Wy);
  // E-W load acts perpendicular to Wy (span = Wy, depth = Lx)
  const longitudinal = evalDir('E-W (Longitudinal)', Wy, Lx);

  const collectors: CollectorLineResult[] = opts.gridLines
    .filter((g) => g.story === opts.story)
    .map((g) => {
      const windGov = g.windForceLb >= g.seismicForceLb;
      const deliveredShearLb = Math.max(g.windForceLb, g.seismicForceLb);
      const wallCapacityLb = windGov ? g.windCapLb : g.seismicCapLb;
      // Simplified drag/collector demand check where delivered force exceeds wall capacity
      const collectorForceLb = Math.max(0, deliveredShearLb - wallCapacityLb);
      return {
        gridName: g.name,
        story: g.story,
        deliveredShearLb,
        wallCapacityLb,
        collectorForceLb,
      };
    });

  return {
    story: opts.story,
    transverse,
    longitudinal,
    collectors,
  };
}
