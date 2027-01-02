import {
  BOTTOM_PLATE_THICKNESS_IN,
  DEFAULT_OPENING_HEIGHT_IN,
  WALL_DEAD_PSF,
} from './constants';
import { lookupHeader } from './lookup';
import type { LookupInput, LookupResult, WindExposure } from './types';

export type EngineeredMaterial = 'HF #2' | '2.0E LVL' | '2.0E PSL';

export interface EngineeredMemberSpec {
  id: string;
  material: EngineeredMaterial;
  description: string;
  plies: number;
  widthIn: number; // single ply thickness/width
  depthIn: number; // actual depth
  fbBasePsi: number; // reference bending stress Fb (psi)
  fvPsi: number; // reference shear stress Fv (psi)
  fcPerpPsi: number; // perpendicular-to-grain bearing Fc⊥ (psi)
  ePsi: number; // modulus of elasticity E (psi)
  sizeFactor: number; // CF (sawn) or depth volume factor (LVL/PSL)
}

export interface LoadCheckSummary {
  wDeadPlf: number;
  wWallPlf: number;
  wFloorLivePlf: number;
  wRoofLivePlf: number;
  wSnowPlf: number;
  governingComboLabel: string;
  governingCd: number;
  wGovPlf: number;
  reactionComboLabel: string;
  reactionCd: number;
  momentFtLbs: number;
  shearLbs: number;
  reactionLbs: number;
  snowDeflIn: number;
  liveDeflIn: number;
  totalDeflIn: number;
  allowSnowDeflIn: number;
  allowTotalDeflIn: number;
  bendingUtil: number;
  shearUtil: number;
  snowDeflUtil: number;
  liveDeflUtil: number;
  totalDeflUtil: number;
  bearingPlatePsi: number;
  bearingStressPsi: number;
  bearingUtil: number;
  bearingLengthIn: number;
  trimmerCutLengthIn: number;
  trimmerCp: number;
  trimmerBucklingCapLbs: number;
  trimmerBearingCapLbs: number;
  trimmerBucklingUtil: number;
  trimmerGoverningMode: 'bearing' | 'buckling';
  depthToWidthRatio: number;
  beamStabilityWarning: boolean;
}

export interface EngineeredResult {
  kind: 'ENGINEERED_OK' | 'ENGINEERED_EXCEEDED';
  exposure: WindExposure;
  exposureDWarning: boolean;
  spanFt: number;
  roofTribFt: number;
  floorTribFt: number;
  roofSnowPsf: number;
  wallHeightFt: number;
  openingHeightIn: number;
  kingStuds: number;
  trimmers: number | null;
  selectedMember: EngineeredMemberSpec | null;
  description: string;
  material: EngineeredMaterial | null;
  members: number | null;
  loads: LoadCheckSummary;
  note: string;
  fallbackCheckOrder: string;
}

export type UnifiedLookupResult = LookupResult | EngineeredResult;

/**
 * Hem-Fir No. 2 wall framing / plate properties (ANSI/AWC NDS-2018 Supplement Table 4A).
 * - Fc⊥ = 405 psi (bearing perpendicular to grain on HF #2 plates)
 * - Fc  = 1,300 psi, CF (2x6) = 1.1 (compression parallel to grain for jack/trimmer studs)
 * - Emin = 470,000 psi (modulus of elasticity for stability calculations)
 */
export const HF2_PLATE_FC_PERP_PSI = 405;
export const HF2_STUD_FC_PSI = 1300;
export const HF2_STUD_2X6_CF_FC = 1.1;
export const HF2_STUD_EMIN_PSI = 470_000;
export const HF2_STUD_C_FACTOR = 0.8; // sawn lumber column stability parameter c

export const ROOF_DEAD_PSF = 15;
export const FLOOR_DEAD_PSF = 15;
export const FLOOR_LIVE_PSF = 40;
export const ROOF_LIVE_PSF = 20; // Non-concurrent with Snow S per ASCE 7 ASD 2.4.1
export { WALL_DEAD_PSF };

function lvlDepthFactor(depthIn: number): number {
  return Math.pow(12 / depthIn, 0.136);
}

function pslDepthFactor(depthIn: number): number {
  return Math.pow(12 / depthIn, 0.111);
}

/**
 * Computes exact trimmer (jack stud) cut length from rough opening height (subfloor to
 * underside of header) assuming a single 1.5" bottom plate.
 */
export function computeTrimmerCutLengthIn(openingHeightIn: number): number {
  return Math.max(0, openingHeightIn - BOTTOM_PLATE_THICKNESS_IN);
}

/**
 * Formats an inch dimension into crisp carpentry notation, e.g. 78.5 -> 6'-6 1/2" (78.5").
 */
export function formatFeetInches(inches: number): string {
  const safe = Math.max(0, inches);
  const feet = Math.floor(safe / 12);
  const rem = safe - feet * 12;
  const wholeIn = Math.floor(rem);
  const frac = rem - wholeIn;
  let fracStr = '';
  if (Math.abs(frac - 0.5) < 0.05) fracStr = ' 1/2';
  else if (Math.abs(frac - 0.25) < 0.05) fracStr = ' 1/4';
  else if (Math.abs(frac - 0.75) < 0.05) fracStr = ' 3/4';
  else if (frac >= 0.05) fracStr = `.${Math.round(frac * 10)}`;
  return `${feet}'-${wholeIn}${fracStr}"`;
}

/**
 * NDS-2018 Section 3.7.1 Column Stability Factor (Cp) for a single HF #2 2x6 trimmer (jack stud)
 * braced on its weak axis by continuous sheathing / king stud nailing, checking strong-axis (d = 5.5").
 */
export function computeTrimmerAxialCapacity(
  trimmerCutLengthIn: number,
  cd: number
): { cp: number; slenderness: number; allowableLbs: number; exceedsSlenderness: boolean } {
  const dIn = 5.5;
  const areaIn2 = 1.5 * dIn; // 8.25 in^2
  const slenderness = trimmerCutLengthIn / dIn;
  const exceedsSlenderness = slenderness > 50;

  if (slenderness <= 0.001) {
    return {
      cp: 1.0,
      slenderness: 0,
      allowableLbs: HF2_STUD_FC_PSI * HF2_STUD_2X6_CF_FC * cd * areaIn2,
      exceedsSlenderness: false,
    };
  }

  const fcStar = HF2_STUD_FC_PSI * HF2_STUD_2X6_CF_FC * cd;
  const fce = (0.822 * HF2_STUD_EMIN_PSI) / (slenderness * slenderness);
  const ratio = fce / fcStar;
  const c = HF2_STUD_C_FACTOR;
  const term = (1 + ratio) / (2 * c);
  const cp = Math.max(0, term - Math.sqrt(Math.max(0, term * term - ratio / c)));
  const allowableLbs = fcStar * cp * areaIn2;

  return { cp, slenderness, allowableLbs, exceedsSlenderness };
}

/**
 * Candidate 2x6-wall headers ordered to prefer 2-ply options (leaving room for insulation
 * between plies in a 5.5" 2x6 wall) before falling back to 3-ply or solid 5 1/4" PSL:
 *   1. (2) Hem-Fir No. 2 sawn lumber   (2.5" cavity for insulation)
 *   2. (2) 2.0E LVL                    (2.0" cavity for insulation)
 *   3. (3) Hem-Fir No. 2 sawn lumber   (1.0" cavity)
 *   4. (3) 2.0E LVL                    (0.25" — no insulation cavity)
 *   5. (1) 5 1/4" 2.0E PSL             (0.25" — no insulation cavity)
 */
export const ENGINEERED_MEMBER_CATALOG: readonly EngineeredMemberSpec[] = [
  // 1. (2) plies Hem-Fir No. 2 (2.5" insulation cavity in 2x6 wall)
  {
    id: 'hf2-2x8x2',
    material: 'HF #2',
    description: '(2) 2x8 HF #2',
    plies: 2,
    widthIn: 1.5,
    depthIn: 7.25,
    fbBasePsi: 850,
    fvPsi: 150,
    fcPerpPsi: 405,
    ePsi: 1_300_000,
    sizeFactor: 1.2,
  },
  {
    id: 'hf2-2x10x2',
    material: 'HF #2',
    description: '(2) 2x10 HF #2',
    plies: 2,
    widthIn: 1.5,
    depthIn: 9.25,
    fbBasePsi: 850,
    fvPsi: 150,
    fcPerpPsi: 405,
    ePsi: 1_300_000,
    sizeFactor: 1.1,
  },
  {
    id: 'hf2-2x12x2',
    material: 'HF #2',
    description: '(2) 2x12 HF #2',
    plies: 2,
    widthIn: 1.5,
    depthIn: 11.25,
    fbBasePsi: 850,
    fvPsi: 150,
    fcPerpPsi: 405,
    ePsi: 1_300_000,
    sizeFactor: 1.0,
  },

  // 2. (2) plies 2.0E LVL (2.0" insulation cavity in 2x6 wall)
  ...[7.25, 9.25, 9.5, 11.25, 11.875, 14, 16, 18].map((d): EngineeredMemberSpec => {
    const label = formatInches(d);
    return {
      id: `lvl-2x-${d}`,
      material: '2.0E LVL',
      description: `(2) 1 3/4" x ${label}" 2.0E LVL`,
      plies: 2,
      widthIn: 1.75,
      depthIn: d,
      fbBasePsi: 2600,
      fvPsi: 285,
      fcPerpPsi: 750,
      ePsi: 2_000_000,
      sizeFactor: lvlDepthFactor(d),
    };
  }),

  // 3. (3) plies Hem-Fir No. 2 (fallback if 2-ply options are insufficient)
  {
    id: 'hf2-2x8x3',
    material: 'HF #2',
    description: '(3) 2x8 HF #2',
    plies: 3,
    widthIn: 1.5,
    depthIn: 7.25,
    fbBasePsi: 850,
    fvPsi: 150,
    fcPerpPsi: 405,
    ePsi: 1_300_000,
    sizeFactor: 1.2,
  },
  {
    id: 'hf2-2x10x3',
    material: 'HF #2',
    description: '(3) 2x10 HF #2',
    plies: 3,
    widthIn: 1.5,
    depthIn: 9.25,
    fbBasePsi: 850,
    fvPsi: 150,
    fcPerpPsi: 405,
    ePsi: 1_300_000,
    sizeFactor: 1.1,
  },
  {
    id: 'hf2-2x12x3',
    material: 'HF #2',
    description: '(3) 2x12 HF #2',
    plies: 3,
    widthIn: 1.5,
    depthIn: 11.25,
    fbBasePsi: 850,
    fvPsi: 150,
    fcPerpPsi: 405,
    ePsi: 1_300_000,
    sizeFactor: 1.0,
  },

  // 4. (3) plies 2.0E LVL (fallback — minimal space left for insulation)
  ...[7.25, 9.25, 9.5, 11.25, 11.875, 14, 16, 18].map((d): EngineeredMemberSpec => {
    const label = formatInches(d);
    return {
      id: `lvl-3x-${d}`,
      material: '2.0E LVL',
      description: `(3) 1 3/4" x ${label}" 2.0E LVL`,
      plies: 3,
      widthIn: 1.75,
      depthIn: d,
      fbBasePsi: 2600,
      fvPsi: 285,
      fcPerpPsi: 750,
      ePsi: 2_000_000,
      sizeFactor: lvlDepthFactor(d),
    };
  }),

  // 5. (1) 5 1/4" 2.0E PSL (fallback — fills 2x6 wall)
  ...[9.25, 9.5, 11.25, 11.875, 14, 16, 18].map((d): EngineeredMemberSpec => {
    const label = formatInches(d);
    return {
      id: `psl-1x-${d}`,
      material: '2.0E PSL',
      description: `5 1/4" x ${label}" 2.0E PSL`,
      plies: 1,
      widthIn: 5.25,
      depthIn: d,
      fbBasePsi: 2900,
      fvPsi: 290,
      fcPerpPsi: 750,
      ePsi: 2_000_000,
      sizeFactor: pslDepthFactor(d),
    };
  }),
];

function formatInches(val: number): string {
  const whole = Math.floor(val);
  const frac = val - whole;
  if (Math.abs(frac) < 1e-6) return String(whole);
  if (Math.abs(frac - 0.25) < 1e-6) return `${whole} 1/4`;
  if (Math.abs(frac - 0.5) < 1e-6) return `${whole} 1/2`;
  if (Math.abs(frac - 0.75) < 1e-6) return `${whole} 3/4`;
  if (Math.abs(frac - 0.875) < 1e-6) return `${whole} 7/8`;
  return String(val);
}

/**
 * Exact minimum full-height (king) studs per IRC 2018 Table R602.7.5
 * (matches header_table.csv king_studs_exp_b / king_studs_exp_c identically).
 *
 * NOTE: Exposure D is NOT included in prescriptive IRC Table R602.7.5.
 * For Exposure D, returns Exposure C count as a minimum reference baseline only;
 * lateral wind design by a licensed PE is required.
 */
export function getKingStudsR602_7_5(spanFt: number, exposure: WindExposure): number {
  if (spanFt <= 4) return 1;
  if (spanFt <= 8) return exposure === 'B' ? 1 : 2;
  if (spanFt <= 14) return exposure === 'B' ? 2 : 3;
  return exposure === 'B' ? 2 : 4;
}

interface LoadCombo {
  label: string;
  cd: number;
  wPlf: number;
}

function buildLoadCombos(
  roofTribFt: number,
  floorTribFt: number,
  roofSnowPsf: number,
  wallHeightFt: number,
  wallDeadPsf: number = WALL_DEAD_PSF
): {
  wDeadPlf: number;
  wWallPlf: number;
  wFloorLivePlf: number;
  wRoofLivePlf: number;
  wSnowPlf: number;
  combos: LoadCombo[];
} {
  const wWallPlf = wallDeadPsf * Math.max(0, wallHeightFt);
  const wDeadPlf = ROOF_DEAD_PSF * roofTribFt + FLOOR_DEAD_PSF * floorTribFt + wWallPlf;
  const wFloorLivePlf = FLOOR_LIVE_PSF * floorTribFt;
  const wRoofLivePlf = ROOF_LIVE_PSF * roofTribFt;
  const wSnowPlf = roofSnowPsf * roofTribFt;

  // Per ASCE 7 ASD Section 2.4.1, Roof Live (Lr) and Snow (S) are NOT concurrent.
  const useSnow = wSnowPlf >= wRoofLivePlf;
  const wRoofGov = useSnow ? wSnowPlf : wRoofLivePlf;
  const roofCd = useSnow ? 1.15 : 1.25;
  const roofTag = useSnow ? 'S' : 'Lr';

  const combos: LoadCombo[] = [
    { label: 'D', cd: 0.9, wPlf: wDeadPlf },
    { label: 'D + L', cd: 1.0, wPlf: wDeadPlf + wFloorLivePlf },
    { label: `D + ${roofTag}`, cd: roofCd, wPlf: wDeadPlf + wRoofGov },
    {
      label: `D + 0.75L + 0.75${roofTag}`,
      cd: roofCd,
      wPlf: wDeadPlf + 0.75 * wFloorLivePlf + 0.75 * wRoofGov,
    },
  ];

  return { wDeadPlf, wWallPlf, wFloorLivePlf, wRoofLivePlf, wSnowPlf, combos };
}

function evaluateMember(
  spec: EngineeredMemberSpec,
  spanFt: number,
  roofTribFt: number,
  floorTribFt: number,
  roofSnowPsf: number,
  wallHeightFt: number,
  openingHeightIn: number,
  wallDeadPsf: number = WALL_DEAD_PSF
): { passes: boolean; trimmers: number; loads: LoadCheckSummary } {
  const totalWidthIn = spec.plies * spec.widthIn;
  const depthIn = spec.depthIn;
  const areaIn2 = totalWidthIn * depthIn;
  const sectionModulus = (totalWidthIn * depthIn * depthIn) / 6;
  const momentOfInertia = (totalWidthIn * Math.pow(depthIn, 3)) / 12;

  const { wDeadPlf, wWallPlf, wFloorLivePlf, wRoofLivePlf, wSnowPlf, combos } = buildLoadCombos(
    roofTribFt,
    floorTribFt,
    roofSnowPsf,
    wallHeightFt,
    wallDeadPsf
  );

  let maxBendingUtil = 0;
  let maxShearUtil = 0;
  let maxCombinedUtil = -1;
  let governingCombo = combos[0];
  let reactionCombo = combos[0];
  let maxMomentFtLbs = 0;
  let maxShearLbs = 0;
  let maxReactionLbs = -1;

  for (const combo of combos) {
    const momentFtLbs = (combo.wPlf * spanFt * spanFt) / 8;
    const momentInLbs = momentFtLbs * 12;
    const reactionLbs = (combo.wPlf * spanFt) / 2;
    // Conservative full end-reaction shear check (NDS 3.4.3.1 allows reducing within d of support)
    const shearLbs = reactionLbs;

    const fbAllow = spec.fbBasePsi * combo.cd * spec.sizeFactor;
    const fvAllow = spec.fvPsi * combo.cd;

    const bUtil = momentInLbs / (sectionModulus * fbAllow);
    const sUtil = (1.5 * shearLbs) / (areaIn2 * fvAllow);
    const combinedUtil = Math.max(bUtil, sUtil);

    if (bUtil > maxBendingUtil) maxBendingUtil = bUtil;
    if (sUtil > maxShearUtil) maxShearUtil = sUtil;
    if (combinedUtil >= maxCombinedUtil) {
      maxCombinedUtil = combinedUtil;
      governingCombo = combo;
    }
    if (momentFtLbs > maxMomentFtLbs) maxMomentFtLbs = momentFtLbs;
    if (shearLbs > maxShearLbs) maxShearLbs = shearLbs;
    if (reactionLbs >= maxReactionLbs) {
      maxReactionLbs = reactionLbs;
      reactionCombo = combo;
    }
  }

  // Deflection checks (service loads, simple span uniform load: 5 w L^4 / (384 E I))
  const spanIn = spanFt * 12;
  const deflFactor = (5 * Math.pow(spanIn, 4)) / (384 * spec.ePsi * momentOfInertia);
  const wRoofServiceMax = Math.max(wSnowPlf, wRoofLivePlf);
  const snowDeflIn = (wRoofServiceMax / 12) * deflFactor;
  const liveDeflIn = (wFloorLivePlf / 12) * deflFactor;
  const totalServicePlf = wDeadPlf + Math.max(wFloorLivePlf, 0) + wRoofServiceMax;
  const totalDeflIn = (totalServicePlf / 12) * deflFactor;

  const allowSnowDeflIn = spanIn / 360;
  const allowTotalDeflIn = spanIn / 240;

  const snowDeflUtil = allowSnowDeflIn > 0 ? snowDeflIn / allowSnowDeflIn : 0;
  const liveDeflUtil = allowSnowDeflIn > 0 ? liveDeflIn / allowSnowDeflIn : 0;
  const totalDeflUtil = allowTotalDeflIn > 0 ? totalDeflIn / allowTotalDeflIn : 0;

  // Trimmer (jack stud) checks:
  //   1) Bearing perpendicular-to-grain (Cb = 1.0 at header end per NDS 3.10.4)
  //      governed by weaker of header Fc⊥ and HF #2 wall plate Fc⊥ = 405 psi.
  //   2) Axial column buckling (NDS 3.7.1 Cp) for HF #2 2x6 trimmer cut length (RO - 1.5").
  const trimmerCutLengthIn = computeTrimmerCutLengthIn(openingHeightIn);
  const bearingWidthIn = Math.min(totalWidthIn, 5.5);
  const governingFcPerp = Math.min(spec.fcPerpPsi, HF2_PLATE_FC_PERP_PSI);
  const trimmerBearingCapLbs = governingFcPerp * 1.5 * bearingWidthIn;
  const trimmersByBearing = Math.max(1, Math.ceil(maxReactionLbs / trimmerBearingCapLbs));

  const axial = computeTrimmerAxialCapacity(trimmerCutLengthIn, reactionCombo.cd);
  const trimmerBucklingCapLbs = axial.allowableLbs;
  const trimmersByBuckling =
    trimmerBucklingCapLbs > 0 ? Math.max(1, Math.ceil(maxReactionLbs / trimmerBucklingCapLbs)) : 99;

  const trimmers = Math.max(trimmersByBearing, trimmersByBuckling);
  const trimmerGoverningMode: 'bearing' | 'buckling' =
    trimmersByBuckling > trimmersByBearing ? 'buckling' : 'bearing';

  const bearingLengthIn = trimmers * 1.5;
  const bearingAreaIn2 = bearingLengthIn * bearingWidthIn;
  const bearingStressPsi = bearingAreaIn2 > 0 ? maxReactionLbs / bearingAreaIn2 : 0;
  const bearingUtil = governingFcPerp > 0 ? bearingStressPsi / governingFcPerp : 0;
  const trimmerBucklingUtil =
    trimmerBucklingCapLbs > 0 ? maxReactionLbs / (trimmers * trimmerBucklingCapLbs) : 0;

  // NDS 3.3.3 / 4.4.1 lateral support reminder for deep narrow headers (d/b > 4.0)
  const depthToWidthRatio = depthIn / totalWidthIn;
  const beamStabilityWarning = depthToWidthRatio > 4.0;

  const passes =
    maxBendingUtil <= 1.0 &&
    maxShearUtil <= 1.0 &&
    snowDeflUtil <= 1.0 &&
    liveDeflUtil <= 1.0 &&
    totalDeflUtil <= 1.0;

  return {
    passes,
    trimmers,
    loads: {
      wDeadPlf,
      wWallPlf,
      wFloorLivePlf,
      wRoofLivePlf,
      wSnowPlf,
      governingComboLabel: governingCombo.label,
      governingCd: governingCombo.cd,
      wGovPlf: governingCombo.wPlf,
      reactionComboLabel: reactionCombo.label,
      reactionCd: reactionCombo.cd,
      momentFtLbs: maxMomentFtLbs,
      shearLbs: maxShearLbs,
      reactionLbs: Math.max(0, maxReactionLbs),
      snowDeflIn,
      liveDeflIn,
      totalDeflIn,
      allowSnowDeflIn,
      allowTotalDeflIn,
      bendingUtil: maxBendingUtil,
      shearUtil: maxShearUtil,
      snowDeflUtil,
      liveDeflUtil,
      totalDeflUtil,
      bearingPlatePsi: governingFcPerp,
      bearingStressPsi,
      bearingUtil,
      bearingLengthIn,
      trimmerCutLengthIn,
      trimmerCp: axial.cp,
      trimmerBucklingCapLbs,
      trimmerBearingCapLbs,
      trimmerBucklingUtil,
      trimmerGoverningMode,
      depthToWidthRatio,
      beamStabilityWarning,
    },
  };
}

/**
 * Pure ANSI/AWC NDS-2018 ASD engineered header sizing.
 * Used when roof_snow > 70 psf, exterior wall height on header > 0 ft, or Wind Exposure D.
 * Selection order prefers 2-ply headers (leaving cavity for insulation in 2x6 walls):
 *   (2) HF #2 -> (2) 2.0E LVL -> (3) HF #2 -> (3) 2.0E LVL -> (1) 5 1/4" 2.0E PSL.
 */
export function calculateEngineeredHeader(input: LookupInput): EngineeredResult {
  const wallHeightFt = Math.max(0, input.wall_height_ft ?? 0);
  const wallDeadPsf = Math.max(0, input.wall_dead_psf ?? WALL_DEAD_PSF);
  const openingHeightIn = Math.max(12, input.opening_height_in ?? DEFAULT_OPENING_HEIGHT_IN);
  const kingStuds = getKingStudsR602_7_5(input.span_ft, input.exposure);
  const exposureDWarning = input.exposure === 'D';

  let lastEvaluated = evaluateMember(
    ENGINEERED_MEMBER_CATALOG[ENGINEERED_MEMBER_CATALOG.length - 1],
    input.span_ft,
    input.roof_trib_ft,
    input.floor_trib_ft,
    input.roof_snow,
    wallHeightFt,
    openingHeightIn,
    wallDeadPsf
  );

  for (const spec of ENGINEERED_MEMBER_CATALOG) {
    const evalRes = evaluateMember(
      spec,
      input.span_ft,
      input.roof_trib_ft,
      input.floor_trib_ft,
      input.roof_snow,
      wallHeightFt,
      openingHeightIn,
      wallDeadPsf
    );
    lastEvaluated = evalRes;

    if (evalRes.passes) {
      return {
        kind: 'ENGINEERED_OK',
        exposure: input.exposure,
        exposureDWarning,
        spanFt: input.span_ft,
        roofTribFt: input.roof_trib_ft,
        floorTribFt: input.floor_trib_ft,
        roofSnowPsf: input.roof_snow,
        wallHeightFt,
        openingHeightIn,
        kingStuds,
        trimmers: evalRes.trimmers,
        selectedMember: spec,
        description: spec.description,
        material: spec.material,
        members: spec.plies,
        loads: evalRes.loads,
        note:
          'Preliminary engineered sizing per ANSI/AWC NDS-2018 ASD (2-ply preferred for cavity insulation in 2x6 walls). Verify product ICC-ES values and stamp with a licensed PE.',
        fallbackCheckOrder: '(2) HF #2 → (2) 2.0E LVL → (3) HF #2 → (3) LVL → PSL',
      };
    }
  }

  return {
    kind: 'ENGINEERED_EXCEEDED',
    exposure: input.exposure,
    exposureDWarning,
    spanFt: input.span_ft,
    roofTribFt: input.roof_trib_ft,
    floorTribFt: input.floor_trib_ft,
    roofSnowPsf: input.roof_snow,
    wallHeightFt,
    openingHeightIn,
    kingStuds,
    trimmers: null,
    selectedMember: null,
    description: 'Exceeds HF #2, 2.0E LVL & 2.0E PSL catalog — custom PE design required',
    material: null,
    members: null,
    loads: lastEvaluated.loads,
    note:
      'Even 5 1/4" x 18" 2.0E PSL exceeds bending, shear, or deflection limits for this load case. Use glulam, steel beam, or custom PE-engineered design.',
    fallbackCheckOrder: '(2) HF #2 → (2) 2.0E LVL → (3) HF #2 → (3) LVL → PSL',
  };
}

/**
 * Unified entry point used by Calculator, Report Builder, and Exports:
 *   - roof_snow <= 70, roof/floor trib <= 25, wall_height_ft === 0, Exposure B or C: exact CSV lookup
 *   - roof_snow > 70, roof/floor trib > 25, wall_height_ft > 0, or Exposure D: NDS-2018 ASD sizing
 */
export function resolveHeader(input: LookupInput): UnifiedLookupResult {
  if (
    input.roof_snow > 70 ||
    input.roof_snow % 10 !== 0 ||
    input.roof_trib_ft > 25 ||
    input.floor_trib_ft > 25 ||
    (input.wall_height_ft ?? 0) > 0 ||
    input.exposure === 'D'
  ) {
    return calculateEngineeredHeader(input);
  }
  return lookupHeader(input);
}
