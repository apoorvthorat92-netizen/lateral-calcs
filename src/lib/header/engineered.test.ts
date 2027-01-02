import { describe, expect, it } from 'vitest';
import {
  calculateEngineeredHeader,
  getKingStudsR602_7_5,
  resolveHeader,
} from './engineered';
import { HEADER_DATASET } from './lookup';

describe('IRC 2018 Table R602.7.5 king stud parity', () => {
  it('matches every single row in header_table.csv for both Exposure B and C', () => {
    for (const row of HEADER_DATASET.rows) {
      expect(getKingStudsR602_7_5(row.span_ft, 'B')).toBe(row.king_studs_exp_b);
      expect(getKingStudsR602_7_5(row.span_ft, 'C')).toBe(row.king_studs_exp_c);
    }
  });
});

describe('Engineered NDS-2018 ASD header sizing (80–150 psf)', () => {
  it('selects HF #2 first for short spans even at high snow load', () => {
    const res = calculateEngineeredHeader({
      exposure: 'C',
      span_ft: 4,
      roof_trib_ft: 10,
      floor_trib_ft: 0,
      roof_snow: 90,
    });

    expect(res.kind).toBe('ENGINEERED_OK');
    expect(res.material).toBe('HF #2');
    expect(res.loads.bendingUtil).toBeLessThanOrEqual(1);
    expect(res.loads.shearUtil).toBeLessThanOrEqual(1);
    expect(res.loads.snowDeflUtil).toBeLessThanOrEqual(1);
    expect(res.loads.totalDeflUtil).toBeLessThanOrEqual(1);
    expect(res.loads.bearingUtil).toBeLessThanOrEqual(1);
    expect(res.trimmers).toBeGreaterThanOrEqual(1);
    expect(res.kingStuds).toBe(1);
  });

  it('promotes from HF #2 to 2.0E LVL or 2.0E PSL for heavy spans at 120 psf', () => {
    const res = calculateEngineeredHeader({
      exposure: 'C',
      span_ft: 12,
      roof_trib_ft: 15,
      floor_trib_ft: 10,
      roof_snow: 120,
    });

    expect(res.kind).toBe('ENGINEERED_OK');
    expect(['2.0E LVL', '2.0E PSL']).toContain(res.material);
    expect(res.loads.bendingUtil).toBeLessThanOrEqual(1);
    expect(res.loads.shearUtil).toBeLessThanOrEqual(1);
    expect(res.loads.totalDeflUtil).toBeLessThanOrEqual(1);
    expect(res.loads.bearingUtil).toBeLessThanOrEqual(1);
    expect(res.trimmers).toBeGreaterThanOrEqual(2);
    expect(res.kingStuds).toBe(3);
  });

  it('prefers 2-ply headers over 3-ply so insulation fits between plies in a 2x6 wall', () => {
    // 8 ft span, R15, F0, 100 psf -> (2) 2x12 HF #2 fails, so it should pick (2) 2.0E LVL
    // rather than jumping to (3) HF #2 or (3) LVL.
    const res = calculateEngineeredHeader({
      exposure: 'C',
      span_ft: 8,
      roof_trib_ft: 15,
      floor_trib_ft: 0,
      roof_snow: 100,
    });

    expect(res.kind).toBe('ENGINEERED_OK');
    expect(res.members).toBe(2);
    expect(res.material).toBe('2.0E LVL');
  });

  it('handles 150 psf extreme span by returning ENGINEERED_EXCEEDED when PSL maxes out', () => {
    const res = calculateEngineeredHeader({
      exposure: 'C',
      span_ft: 20,
      roof_trib_ft: 25,
      floor_trib_ft: 25,
      roof_snow: 150,
    });

    expect(res.kind).toBe('ENGINEERED_EXCEEDED');
    expect(res.selectedMember).toBeNull();
    expect(res.trimmers).toBeNull();
    expect(res.kingStuds).toBe(4);
  });

  it('uses roof_snow <= 70 as exact CSV lookup and > 70 as engineered NDS mode', () => {
    const csvRes = resolveHeader({
      exposure: 'C',
      span_ft: 18,
      roof_trib_ft: 10,
      floor_trib_ft: 20,
      roof_snow: 30,
    });
    expect(csvRes.kind).toBe('OK');
    if (csvRes.kind === 'OK') {
      expect(csvRes.description).toBe('5 1/4" x 18" 2.0E PSL');
      expect(csvRes.sourceRow).toBe(1860);
    }

    const engRes = resolveHeader({
      exposure: 'C',
      span_ft: 10,
      roof_trib_ft: 10,
      floor_trib_ft: 10,
      roof_snow: 100,
    });
    expect(['ENGINEERED_OK', 'ENGINEERED_EXCEEDED']).toContain(engRes.kind);
  });

  it('routes Exposure D and wall_height_ft > 0 to NDS engine with clear warnings', () => {
    const expDRes = resolveHeader({
      exposure: 'D',
      span_ft: 10,
      roof_trib_ft: 10,
      floor_trib_ft: 0,
      roof_snow: 30,
    });
    expect(expDRes.kind === 'ENGINEERED_OK' || expDRes.kind === 'ENGINEERED_EXCEEDED').toBe(true);
    if (expDRes.kind === 'ENGINEERED_OK' || expDRes.kind === 'ENGINEERED_EXCEEDED') {
      expect(expDRes.exposureDWarning).toBe(true);
      expect(expDRes.kingStuds).toBe(3); // Exp C minimum baseline for 10 ft
    }

    const wallRes = resolveHeader({
      exposure: 'C',
      span_ft: 10,
      roof_trib_ft: 10,
      floor_trib_ft: 0,
      roof_snow: 30,
      wall_height_ft: 10,
    });
    expect(wallRes.kind === 'ENGINEERED_OK' || wallRes.kind === 'ENGINEERED_EXCEEDED').toBe(true);
    if (wallRes.kind === 'ENGINEERED_OK' || wallRes.kind === 'ENGINEERED_EXCEEDED') {
      expect(wallRes.wallHeightFt).toBe(10);
      expect(wallRes.loads.wWallPlf).toBe(120); // 10 ft * 12 psf
      expect(wallRes.loads.wDeadPlf).toBe(15 * 10 + 120); // roof dead + wall dead

      const brick4Res = resolveHeader({
        exposure: 'C',
        span_ft: 8,
        roof_trib_ft: 10,
        floor_trib_ft: 0,
        roof_snow: 40,
        wall_height_ft: 10,
        wall_dead_psf: 48,
      });
      if (brick4Res.kind === 'ENGINEERED_OK' || brick4Res.kind === 'ENGINEERED_EXCEEDED') {
        expect(brick4Res.loads.wWallPlf).toBe(480); // 10 ft * 48 psf
      }
    }
  });

  it('computes exact trimmer cut lengths and triggers NDS buckling Cp check on tall openings', () => {
    const std = calculateEngineeredHeader({
      exposure: 'C',
      span_ft: 8,
      roof_trib_ft: 10,
      floor_trib_ft: 0,
      roof_snow: 90,
      opening_height_in: 80, // 6'-8" RO
    });
    expect(std.loads.trimmerCutLengthIn).toBe(78.5); // 80 - 1.5" plate
    expect(std.loads.trimmerGoverningMode).toBe('bearing');

    const tall = calculateEngineeredHeader({
      exposure: 'C',
      span_ft: 10,
      roof_trib_ft: 15,
      floor_trib_ft: 10,
      roof_snow: 120,
      opening_height_in: 168, // 14'-0" tall RO -> le/d = 166.5 / 5.5 = 30.27
    });
    expect(tall.loads.trimmerCutLengthIn).toBe(166.5);
    expect(tall.loads.trimmerCp).toBeLessThan(std.loads.trimmerCp);
    expect(tall.loads.trimmerCp).toBeLessThan(0.35);
    expect(tall.loads.trimmerBucklingCapLbs).toBeLessThan(std.loads.trimmerBucklingCapLbs);
    // For a 3.5"-wide 2-ply LVL (bearing cap = 405 * 1.5 * 3.5 = 2,126.25 lb), bearing governs over 14' buckling (3,270 lb)
    expect(tall.loads.trimmerGoverningMode).toBe(
      tall.loads.trimmerBucklingCapLbs < tall.loads.trimmerBearingCapLbs ? 'buckling' : 'bearing'
    );
  });

  it('flags beamStabilityWarning when header depth/width ratio exceeds 4.0', () => {
    // 16 ft span at 100 psf selects a deep narrow (2) 1 3/4" x 16"+ LVL (d/b >= 4.57 > 4.0)
    const res = calculateEngineeredHeader({
      exposure: 'C',
      span_ft: 16,
      roof_trib_ft: 10,
      floor_trib_ft: 0,
      roof_snow: 100,
    });
    if (res.kind === 'ENGINEERED_OK' && res.selectedMember) {
      const ratio = res.selectedMember.depthIn / (res.selectedMember.plies * res.selectedMember.widthIn);
      expect(res.loads.beamStabilityWarning).toBe(ratio > 4.0);
    }
  });
});
