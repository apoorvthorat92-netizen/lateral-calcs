import { describe, expect, it } from 'vitest';
import {
  calcAspectRatioFactor,
  calcBoundaryPost,
  calcDiaphragm,
  calcGridLine,
  calcLrp,
  calcPerforatedCo,
  calcSeismicLoads,
  calcShearCapacities,
  calcWindPressure,
  computeAxisTributaries,
  derivePerfWallFromSegments,
  getFoundationCheck,
} from './calculations';
import { createDefaultState } from './constants';

describe('Excel parity: Wind Pressure', () => {
  it('matches cached Wind & Wind Pressure sheet values for default case', () => {
    const res = calcWindPressure({
      windSpeedMph: 115,
      heightFt: 0,
      groundElevationFt: 0,
      exposure: 'C',
      enclosure: 'Partially Enclosed',
      zone: 'A',
      kzt: 1,
      riskCategory: 'II',
      lengthFt: 40,
      widthFt: 40,
      roofPitchX12: 8,
      gustFactorG: 0.85,
      kd: 0.85,
    });
    expect(res.kz).toBeCloseTo(0.848884, 5);
    expect(res.qzPsf).toBeCloseTo(24.428849, 4);
    expect(res.ultimatePressurePsf).toBeCloseTo(26.993878, 4);
    expect(res.asdRawPsf).toBeCloseTo(16.196327, 4);
    expect(res.designPressurePsf).toBeCloseTo(16.196327, 4);
    expect(res.minimumGoverned).toBe(false);
  });

  it('always enforces conservative minimum 16 psf for wall zone A/C', () => {
    const res = calcWindPressure({
      ...createDefaultState().wind,
      windSpeedMph: 80,
      zone: 'A',
    });
    expect(res.designPressurePsf).toBe(16);
    expect(res.minimumGoverned).toBe(true);
  });

  it('enforces minimum 16 psf for wall zone A/C in conservative_16 mode', () => {
    const res = calcWindPressure({
      ...createDefaultState().wind,
      windSpeedMph: 90,
      zone: 'A',
      windMinMode: 'conservative_16',
    });
    expect(res.designPressurePsf).toBe(16);
    expect(res.minimumGoverned).toBe(true);
  });

  it('enforces minimum 8 psf for roof zone B/D in conservative_16 mode', () => {
    const res = calcWindPressure({
      ...createDefaultState().wind,
      windSpeedMph: 70,
      zone: 'B',
      windMinMode: 'conservative_16',
    });
    expect(res.designPressurePsf).toBe(8);
    expect(res.minimumGoverned).toBe(true);
  });
});

describe('Excel parity: Shear Capacities (Hem-Fir G=0.43)', () => {
  const caps = calcShearCapacities({
    specificGravity: 0.43,
    windAsdFactor: 2.0,
    seismicAsdFactor: 2.8,
    unblockedStudSpacing: '16" O.C.',
    unblockedFieldNail: '12" O.C.',
  });

  it('matches SG factor and unblocked Table 4.3.3.2 factor', () => {
    expect(caps.sgFactor).toBeCloseTo(0.93, 5);
    expect(caps.unblockedAdjFactor).toBeCloseTo(0.6, 5);
  });

  it('matches SW0..SW5 ASD capacities from SDPWS Table 4.3A / Excel', () => {
    expect(caps.byCode.SW0.windAsdPlf).toBeCloseTo(199.485, 3);
    expect(caps.byCode.SW0.seismicAsdPlf).toBeCloseTo(142.489, 2);
    expect(caps.byCode.SW1.windAsdPlf).toBeCloseTo(332.475, 3);
    expect(caps.byCode.SW1.seismicAsdPlf).toBeCloseTo(237.482, 2);
    expect(caps.byCode.SW2.windAsdPlf).toBeCloseTo(476.625, 3);
    expect(caps.byCode.SW2.seismicAsdPlf).toBeCloseTo(340.446, 2);
    expect(caps.byCode.SW3.windAsdPlf).toBeCloseTo(657.975, 3);
    expect(caps.byCode.SW3.seismicAsdPlf).toBeCloseTo(469.982, 2);
    expect(caps.byCode.SW4.windAsdPlf).toBeCloseTo(802.125, 3);
    expect(caps.byCode.SW4.seismicAsdPlf).toBeCloseTo(572.946, 2);
    expect(caps.byCode.SW5.windAsdPlf).toBeCloseTo(1027.65, 3);
    expect(caps.byCode.SW5.seismicAsdPlf).toBeCloseTo(734.036, 2);
  });
});

describe('SDPWS 2021 & ASCE 7-16 code checks', () => {
  it('calculates aspect ratio factor correctly', () => {
    expect(calcAspectRatioFactor('SW1', 2.0)).toBe(1);
    expect(calcAspectRatioFactor('SW1', 3.0)).toBeCloseTo(0.875, 4);
    expect(calcAspectRatioFactor('SW1', 3.6)).toBe(0);
    expect(calcAspectRatioFactor('SW0', 2.1)).toBe(0);
  });

  it('interpolates Table 4.3.3.5 Co factor', () => {
    expect(calcPerforatedCo(1.0, 0.5)).toBeCloseTo(1.0, 3);
    expect(calcPerforatedCo(0.5, 0.9)).toBeCloseTo(0.5, 2);
    expect(calcPerforatedCo(0.5, 0.6)).toBeCloseTo(0.67, 2);
  });

  it('matches ASCE 7-16 §12.7.2 seismic snow load rule (>30 psf => 20%)', () => {
    const s = createDefaultState().seismic;
    expect(calcSeismicLoads({ ...s, baseSnowPsf: 30 }, 'ASCE_7_16').seismicSnowPsf).toBe(0);
    expect(calcSeismicLoads({ ...s, baseSnowPsf: 40 }, 'ASCE_7_16').seismicSnowPsf).toBe(8);
  });

  it('matches ASCE 7-22 §12.7.2 seismic snow load rule (>45 psf => 15%)', () => {
    const s = createDefaultState().seismic;
    expect(calcSeismicLoads({ ...s, baseSnowPsf: 40 }, 'ASCE_7_22').seismicSnowPsf).toBe(0);
    expect(calcSeismicLoads({ ...s, baseSnowPsf: 60 }, 'ASCE_7_22').seismicSnowPsf).toBeCloseTo(9, 4);
  });

  it('omits Ke (Ke = 1.0) under ASCE 7-10 and applies Ke under ASCE 7-16 / 7-22', () => {
    const w = { ...createDefaultState().wind, groundElevationFt: 5000 };
    expect(calcWindPressure(w, 'ASCE_7_10').ke).toBe(1.0);
    expect(calcWindPressure(w, 'ASCE_7_16').ke).toBeLessThan(0.85);
    expect(calcWindPressure(w, 'ASCE_7_22').ke).toBeLessThan(0.85);
  });

  it('matches LRP hidden sheet cached values (24"x10\' both sides = 4000 lb)', () => {
    const res = calcLrp(
      {
        id: 't1',
        location: 'Grid C',
        description: 'Garage',
        windHeightFt: 20,
        windWidthFt: 10.75,
        panelWidthIn: 24,
        panelHeightFt: 10,
        panelCount: 2,
        bothSides: true,
        windPressurePsf: 16,
      },
      16.2
    );
    expect(res.areaSqFt).toBe(215);
    expect(res.windForceLb).toBe(3440);
    expect(res.perFrameCapLb).toBe(1000);
    expect(res.totalCapacityLb).toBe(4000);
    expect(res.pass).toBe(true);
  });

  it('selects Simpson HDUE hold-downs using SPF/HF for Hem-Fir and DF/SP for G >= 0.50', () => {
    const state = createDefaultState();
    const seis = calcSeismicLoads(state.seismic, 'ASCE_7_16');
    const hfCaps = calcShearCapacities({ ...state.shearConfig, specificGravity: 0.43 });
    const dfCaps = calcShearCapacities({ ...state.shearConfig, specificGravity: 0.5 });

    const gl = {
      ...state.gridLines[0],
      perfWalls: [{ ...state.gridLines[0].perfWalls[0], deadLoadPlf: 75 }],
    };
    const hfRes = calcGridLine(gl, 17.2, seis, hfCaps, 0.364, 'D1', 'SDPWS_2021', 'ASCE_7_16', 'IBC_2021');
    expect(hfRes.holdDown.selectedModel?.startsWith('HDUE')).toBe(true);
    expect(hfRes.holdDown.selectedModel).toBe('HDUE5-SDS3');
    expect(hfRes.holdDown.selectedCapacityLb).toBe(4700);

    const dfRes = calcGridLine(gl, 17.2, seis, dfCaps, 0.364, 'D1', 'SDPWS_2021', 'ASCE_7_16', 'IBC_2021');
    expect(dfRes.holdDown.selectedModel).toBe('HDUE3-SDS3');
    expect(dfRes.holdDown.selectedCapacityLb).toBe(3790);
  });

  it('computes grid tributary widths and total span from bay spacings', () => {
    const res = computeAxisTributaries([
      { id: '1', label: 'A', spacingToNextFt: 16 },
      { id: '2', label: 'B', spacingToNextFt: 24 },
      { id: '3', label: 'C', spacingToNextFt: 0 },
    ]);
    expect(res.totalSpanFt).toBe(40);
    expect(res.items[0].tributaryWidthFt).toBe(8);
    expect(res.items[1].tributaryWidthFt).toBe(20);
    expect(res.items[2].tributaryWidthFt).toBe(12);
    expect(res.items[1].positionFt).toBe(16);
    expect(res.items[2].positionFt).toBe(40);
  });

  it('combines perforated and segmented walls on the same grid line with proportional hold-down checks', () => {
    const state = createDefaultState();
    const seis = calcSeismicLoads(state.seismic, 'ASCE_7_16');
    const hfCaps = calcShearCapacities({ ...state.shearConfig, specificGravity: 0.43 });

    const mixedGrid = {
      ...state.gridLines[0],
      perfWalls: [
        {
          id: 'p1',
          swCode: 'SW2' as const,
          perfLengthFt: 20,
          fullHeightLengthFt: 12,
          shortestSegFt: 4,
          wallHeightFt: 9,
          openingHeightFt: 6,
        },
      ],
      segWalls: [
        {
          id: 's1',
          swCode: 'SW1' as const,
          lengthFt: 8,
          heightFt: 9,
        },
      ],
      overturningSource: 'Wind' as const,
      tieType: 'Hold Down' as const,
    };

    const res = calcGridLine(mixedGrid, 17.21, seis, hfCaps, 0.364, 'D1', 'SDPWS_2021', 'ASCE_7_16', 'IBC_2021');
    expect(res.effectiveMethod).toBe('MIXED');
    expect(res.perfWindCapacityLb).toBeGreaterThan(0);
    expect(res.segWindCapacityLb).toBeGreaterThan(0);
    expect(res.windCapacityLb).toBeCloseTo(res.perfWindCapacityLb + res.segWindCapacityLb, 6);
    expect(res.seismicCapacityLb).toBeCloseTo(res.perfSeismicCapacityLb + res.segSeismicCapacityLb, 6);

    expect(res.wallHoldDowns).toHaveLength(2);
    expect(res.wallHoldDowns[0].label).toBe('P1');
    expect(res.wallHoldDowns[0].equationRef).toContain('4.3-8');
    expect(res.wallHoldDowns[1].label).toBe('S1');
    expect(res.wallHoldDowns[1].equationRef).toContain('4.3-7');

    // Proportional shear shares sum to total grid shear
    const sumShare = res.wallHoldDowns.reduce((s, w) => s + w.shearShareLb, 0);
    expect(sumShare).toBeCloseTo(res.holdDown.totalGridShearLb, 4);

    // Governing hold-down matches max tension across all walls
    const maxT = Math.max(...res.wallHoldDowns.map((w) => w.tensionForceTLb));
    expect(res.holdDown.tensionForceTLb).toBeCloseTo(maxT, 6);

    // Mixed collector/drag-strut note included
    expect(res.codeWarnings.some((w) => w.includes('Combined perforated and segmented'))).toBe(true);
  });

  it('caps perforated full-height length at Lt and emits a warning when ΣFull > Lt', () => {
    const state = createDefaultState();
    const seis = calcSeismicLoads(state.seismic, 'ASCE_7_16');
    const hfCaps = calcShearCapacities({ ...state.shearConfig, specificGravity: 0.43 });

    const twoPerfGrid = {
      ...state.gridLines[0],
      perfWalls: [
        {
          id: 'p1',
          swCode: 'SW2' as const,
          perfLengthFt: 24,
          fullHeightLengthFt: 16,
          shortestSegFt: 4,
          wallHeightFt: 9,
          openingHeightFt: 6,
        },
        {
          id: 'p2',
          swCode: 'SW2' as const,
          perfLengthFt: 10,
          fullHeightLengthFt: 12,
          shortestSegFt: 4,
          wallHeightFt: 9,
          openingHeightFt: 6,
        },
      ],
      segWalls: [],
    };

    const res = calcGridLine(twoPerfGrid, 17.21, seis, hfCaps, 0.364, 'D1', 'SDPWS_2021', 'ASCE_7_16', 'IBC_2021');
    expect(res.effectiveMethod).toBe('PERF');
    expect(res.wallHoldDowns).toHaveLength(2);
    expect(res.wallHoldDowns[1].label).toBe('P2');
    expect(res.wallHoldDowns[1].effectiveFullHeightFt).toBe(10);
    expect(res.codeWarnings.some((w) => w.includes('P2') && w.includes('capped at 10 ft'))).toBe(true);
  });

  it('handles empty grid lines gracefully with effectiveMethod NONE', () => {
    const state = createDefaultState();
    const seis = calcSeismicLoads(state.seismic, 'ASCE_7_16');
    const hfCaps = calcShearCapacities({ ...state.shearConfig, specificGravity: 0.43 });
    const emptyGrid = { ...state.gridLines[0], perfWalls: [], segWalls: [] };

    const res = calcGridLine(emptyGrid, 17.21, seis, hfCaps);
    expect(res.effectiveMethod).toBe('NONE');
    expect(res.wallHoldDowns).toHaveLength(0);
    expect(res.holdDown.notRequired).toBe(true);
    expect(res.windCapacityLb).toBe(0);
  });

  it('defaults vertical dead load to 0 plf (conservative), applies user deadLoadPlf, and deducts ASD windUpliftPlf only when wind governs', () => {
    const state = createDefaultState();
    const seis = calcSeismicLoads(state.seismic, 'ASCE_7_16');
    const hfCaps = calcShearCapacities({ ...state.shearConfig, specificGravity: 0.43 });

    const baseSeg = {
      ...state.gridLines[0],
      overturningSource: 'Wind' as const,
      perfWalls: [],
      segWalls: [{ id: 's1', swCode: 'SW1' as const, lengthFt: 10, heightFt: 9 }],
    };

    // Default 0 plf => no DL credit
    const res0 = calcGridLine(baseSeg, 17.2, seis, hfCaps, 0.364, 'D1', 'SDPWS_2021', 'ASCE_7_16', 'IBC_2021');
    expect(res0.holdDown.deadLoadPlf).toBe(0);
    expect(res0.holdDown.deadLoadWLb).toBe(0);
    expect(res0.holdDown.resistingMomentMd).toBe(0);

    // 250 plf permanent DL reduces tension by 0.6 * 250 * 10 / 2 = 750 lb
    const withDl = {
      ...baseSeg,
      segWalls: [{ ...baseSeg.segWalls[0], deadLoadPlf: 250 }],
    };
    const resDl = calcGridLine(withDl, 17.2, seis, hfCaps, 0.364, 'D1', 'SDPWS_2021', 'ASCE_7_16', 'IBC_2021');
    expect(resDl.holdDown.deadLoadWLb).toBe(2500);
    expect(resDl.holdDown.tensionForceTLb).toBeCloseTo(res0.holdDown.tensionForceTLb - 750, 4);

    // 200 plf ASD wind uplift exceeds 0.6*250=150 plf => adds net uplift (200 - 150)*10/2 = 250 lb above 0 plf baseline
    const withUplift = {
      ...baseSeg,
      segWalls: [{ ...baseSeg.segWalls[0], deadLoadPlf: 250, windUpliftPlf: 200 }],
    };
    const resUp = calcGridLine(withUplift, 17.2, seis, hfCaps, 0.364, 'D1', 'SDPWS_2021', 'ASCE_7_16', 'IBC_2021');
    expect(resUp.holdDown.windUpliftLb).toBe(2000);
    expect(resUp.holdDown.tensionForceTLb).toBeCloseTo(res0.holdDown.tensionForceTLb + 250, 4);
    expect(resUp.codeWarnings.some((w) => w.includes('net uplift tension'))).toBe(true);

    // Under seismic governing, wind uplift is NOT applied
    const seisUp = { ...withUplift, overturningSource: 'Seismic' as const };
    const resSeis = calcGridLine(seisUp, 17.2, seis, hfCaps, 0.364, 'D1', 'SDPWS_2021', 'ASCE_7_16', 'IBC_2021');
    expect(resSeis.holdDown.windUpliftLb).toBe(0);
    expect(resSeis.codeWarnings.some((w) => w.includes('net uplift tension'))).toBe(false);
  });

  it('applies seismic importance factor Ie and ASCE 7 §12.8.1.1 minimum Cs', () => {
    const base = createDefaultState().seismic;
    const cat2 = calcSeismicLoads({ ...base, riskCategory: 'II' }, 'ASCE_7_16');
    const cat3 = calcSeismicLoads({ ...base, riskCategory: 'III' }, 'ASCE_7_16');
    const cat4 = calcSeismicLoads({ ...base, riskCategory: 'IV' }, 'ASCE_7_16');

    expect(cat2.importanceIe).toBe(1.0);
    expect(cat3.importanceIe).toBe(1.25);
    expect(cat4.importanceIe).toBe(1.5);
    expect(cat3.csFactor).toBeCloseTo(cat2.csFactor * 1.25, 6);
    expect(cat4.csFactor).toBeCloseTo(cat2.csFactor * 1.5, 6);

    // Very low Sds triggers the 0.01 * asdFactor minimum Cs floor
    const lowSds = calcSeismicLoads({ ...base, sds: 0.01, riskCategory: 'II' }, 'ASCE_7_16');
    expect(lowSds.csMinApplied).toBe(true);
    expect(lowSds.csFactor).toBeCloseTo(0.01 * base.asdFactor, 6);
  });

  it('excludes GWB seismic capacity on SW2–SW4 in SDC D/D1 while keeping wind capacity', () => {
    const state = createDefaultState();
    const seis = calcSeismicLoads(state.seismic, 'ASCE_7_16');
    const hfCaps = calcShearCapacities({ ...state.shearConfig, specificGravity: 0.43 });

    const gwbSeg = {
      ...state.gridLines[0],
      perfWalls: [],
      segWalls: [{ id: 's1', swCode: 'SW2' as const, lengthFt: 10, heightFt: 9 }],
    };

    const res = calcGridLine(gwbSeg, 17.2, seis, hfCaps, 0.364, 'D1', 'SDPWS_2021', 'ASCE_7_16', 'IBC_2021');
    // Wind still uses full SW2 (side1 + side2)
    expect(res.segWalls[0].baseWindPlf).toBeCloseTo(hfCaps.byCode.SW2.windAsdPlf, 4);
    // Seismic uses WSP side1 only (equal to SW1 seismic capacity)
    expect(res.segWalls[0].baseSeismicPlf).toBeCloseTo(hfCaps.byCode.SW1.seismicAsdPlf, 4);
    expect(res.codeWarnings.some((w) => w.includes('automatically excluded from seismic capacity'))).toBe(true);
  });

  it('adds multi-story tensionAboveLb carry-down directly to hold-down tension', () => {
    const state = createDefaultState();
    const seis = calcSeismicLoads(state.seismic, 'ASCE_7_16');
    const hfCaps = calcShearCapacities({ ...state.shearConfig, specificGravity: 0.43 });

    const baseSeg = {
      ...state.gridLines[0],
      perfWalls: [],
      segWalls: [{ id: 's1', swCode: 'SW1' as const, lengthFt: 10, heightFt: 9 }],
    };
    const stackedSeg = {
      ...baseSeg,
      segWalls: [{ ...baseSeg.segWalls[0], tensionAboveLb: 1500 }],
    };

    const resBase = calcGridLine(baseSeg, 17.2, seis, hfCaps, 0.364, 'D1', 'SDPWS_2021', 'ASCE_7_16', 'IBC_2021');
    const resStacked = calcGridLine(stackedSeg, 17.2, seis, hfCaps, 0.364, 'D1', 'SDPWS_2021', 'ASCE_7_16', 'IBC_2021');
    expect(resStacked.holdDown.tensionAboveLb).toBe(1500);
    expect(resStacked.holdDown.tensionForceTLb).toBeCloseTo(resBase.holdDown.tensionForceTLb + 1500, 4);
  });

  it('uses L - 2e moment arm when holdDownOffsetIn is set', () => {
    const state = createDefaultState();
    const seis = calcSeismicLoads(state.seismic, 'ASCE_7_16');
    const hfCaps = calcShearCapacities({ ...state.shearConfig, specificGravity: 0.43 });

    const baseSeg = {
      ...state.gridLines[0],
      perfWalls: [],
      segWalls: [{ id: 's1', swCode: 'SW1' as const, lengthFt: 4, heightFt: 9 }],
      holdDownOffsetIn: 0,
    };
    const insetSeg = { ...baseSeg, holdDownOffsetIn: 3 }; // 2e = 0.5 ft => arm = 3.5 ft

    const r0 = calcGridLine(baseSeg, 17.2, seis, hfCaps, 0.364, 'D1', 'SDPWS_2021', 'ASCE_7_16', 'IBC_2021');
    const r3 = calcGridLine(insetSeg, 17.2, seis, hfCaps, 0.364, 'D1', 'SDPWS_2021', 'ASCE_7_16', 'IBC_2021');
    expect(r0.holdDown.effectiveArmFt).toBeCloseTo(4, 4);
    expect(r3.holdDown.effectiveArmFt).toBeCloseTo(3.5, 4);
    expect(r3.holdDown.tensionForceTLb).toBeGreaterThan(r0.holdDown.tensionForceTLb);
  });

  it('computes boundary compression force, sill anchor bolts, and drift estimate', () => {
    const state = createDefaultState();
    const seis = calcSeismicLoads(state.seismic, 'ASCE_7_16');
    const hfCaps = calcShearCapacities({ ...state.shearConfig, specificGravity: 0.43 });

    const seg = {
      ...state.gridLines[0],
      perfWalls: [],
      segWalls: [{ id: 's1', swCode: 'SW1' as const, lengthFt: 10, heightFt: 9, deadLoadPlf: 200 }],
    };
    const res = calcGridLine(seg, 17.2, seis, hfCaps, 0.364, 'D1', 'SDPWS_2021', 'ASCE_7_16', 'IBC_2021');
    expect(res.holdDown.compressionForceCLb).toBeCloseTo(res.holdDown.tensionForceTLb + 1000, 4);
    expect(res.holdDown.anchorBoltCount).toBeGreaterThanOrEqual(3);
    expect(res.holdDown.anchorBoltSpacingFt).toBeLessThanOrEqual(res.holdDown.anchorBoltMaxFt);
    expect(res.holdDown.estDriftIn).toBeGreaterThan(0);
    expect(res.holdDown.driftRatio).toBeCloseTo(res.holdDown.estDriftIn / (9 * 12), 6);
  });

  it('warns when mixed aspect ratios vary by > 1.0 and uses 2b/h stiffness weighting', () => {
    const state = createDefaultState();
    const seis = calcSeismicLoads(state.seismic, 'ASCE_7_16');
    const hfCaps = calcShearCapacities({ ...state.shearConfig, specificGravity: 0.43 });

    const mixedAr = {
      ...state.gridLines[0],
      perfWalls: [],
      segWalls: [
        { id: 'wide', swCode: 'SW1' as const, lengthFt: 10, heightFt: 9 }, // h/b = 0.9
        { id: 'narrow', swCode: 'SW1' as const, lengthFt: 3, heightFt: 9 }, // h/b = 3.0
      ],
    };
    const res = calcGridLine(mixedAr, 17.2, seis, hfCaps, 0.364, 'D1', 'SDPWS_2021', 'ASCE_7_16', 'IBC_2021');
    expect(res.codeWarnings.some((w) => w.includes('2b/h stiffness weighting'))).toBe(true);
    const sumShare = res.wallHoldDowns.reduce((s, w) => s + w.shearShareLb, 0);
    expect(sumShare).toBeCloseTo(res.holdDown.totalGridShearLb, 4);
  });

  it('sizes boundary post stud pack respecting HDUE minimum post dimensions and NDS capacity', () => {
    const light = calcBoundaryPost(2500, 9, false, 'HDUE3-SDS3');
    expect(light.pass).toBe(true);
    expect(light.widthIn).toBeGreaterThanOrEqual(3.0);
    expect(light.allowableLb).toBeGreaterThanOrEqual(2500);

    const heavy = calcBoundaryPost(12000, 9, false, 'HDUE17-SDS4.5');
    expect(heavy.widthIn).toBeGreaterThanOrEqual(5.5);
    expect(heavy.depthIn).toBeGreaterThanOrEqual(5.5);
  });

  it('returns HDUE foundation embedment and edge-distance reference values', () => {
    expect(getFoundationCheck(null)).toBeNull();
    const hd5 = getFoundationCheck('HDUE5-SDS3');
    expect(hd5?.embedIn).toBe(8);
    expect(hd5?.edgeDistIn).toBe(3);
    expect(hd5?.minFootingWidthIn).toBe(6);

    const hd13 = getFoundationCheck('HDUE13-SDS3.5');
    expect(hd13?.embedIn).toBe(14);
    expect(hd13?.minFootingWidthIn).toBe(12);
  });

  it('calculates flexible wood diaphragm unit shear, chord force, and collector shortfall', () => {
    const d = calcDiaphragm({
      story: 'First Story',
      lengthFt: 40,
      widthFt: 30,
      storyHeightFt: 10,
      windPressurePsf: 16,
      seismicStoryShearLb: 5000,
      sgFactor: 0.93,
      windAsdFactor: 2.0,
      seismicAsdFactor: 2.8,
      gridLines: [
        { name: 'GRID A', story: 'First Story', windForceLb: 4000, seismicForceLb: 2000, windCapLb: 5500, seismicCapLb: 3000 },
        { name: 'GRID B', story: 'First Story', windForceLb: 4000, seismicForceLb: 2000, windCapLb: 3200, seismicCapLb: 3000 },
      ],
    });
    // N-S wind: 16 * 10 * 40 = 6400 lb > 5000 lb seismic
    expect(d.transverse.governingSource).toBe('Wind');
    expect(d.transverse.governingForceLb).toBeCloseTo(6400, 2);
    expect(d.transverse.unitShearPlf).toBeCloseTo(6400 / (2 * 30), 2);
    expect(d.transverse.chordForceLb).toBeCloseTo((6400 * 40) / (8 * 30), 2);
    expect(d.transverse.pass).toBe(true);

    // Collectors: GRID A has surplus (0 drag), GRID B has 800 lb shortfall
    expect(d.collectors[0].collectorForceLb).toBe(0);
    expect(d.collectors[1].collectorForceLb).toBeCloseTo(800, 2);
  });
});

describe('derivePerfWallFromSegments', () => {
  it('computes total length, full-height length, narrowest pier, and tallest opening for unequal piers & multiple openings', () => {
    const derived = derivePerfWallFromSegments([
      { id: '1', kind: 'pier', lengthFt: 6 },
      { id: '2', kind: 'opening', lengthFt: 5, openingHeightFt: 6 },
      { id: '3', kind: 'pier', lengthFt: 4 },
      { id: '4', kind: 'opening', lengthFt: 4, openingHeightFt: 6.67 },
    ]);
    expect(derived.perfLengthFt).toBeCloseTo(19, 2);
    expect(derived.fullHeightLengthFt).toBeCloseTo(10, 2);
    expect(derived.shortestSegFt).toBeCloseTo(4, 2);
    expect(derived.openingHeightFt).toBeCloseTo(6.67, 2);
  });
});
