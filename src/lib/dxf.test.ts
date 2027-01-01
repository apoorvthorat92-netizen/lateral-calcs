import { describe, expect, it } from 'vitest';
import { createDefaultState } from './constants';
import {
  analyzeDxfFloorPlan,
  buildAutoDesignedState,
  generateSampleDxfString,
  parseDxfString,
  pickDefaultLayer,
} from './dxf';

describe('DXF parser & auto-design (S-Grids / S-Bearingwalls)', () => {
  it('parses sample DXF, detects units and exact layers', () => {
    const dxf = generateSampleDxfString();
    const parsed = parseDxfString(dxf, 'sample.dxf');
    expect(parsed.detectedUnit).toBe('ft');
    expect(parsed.layers).toContain('S-Grids');
    expect(parsed.layers).toContain('S-Bearingwalls');
    expect(pickDefaultLayer(parsed.layers, 'S-Grids', ['grid'])).toBe('S-Grids');
    expect(pickDefaultLayer(parsed.layers, 'S-Bearingwalls', ['wall'])).toBe('S-Bearingwalls');
  });

  it('extracts exact grid names, spacings, tributaries, and bearing walls', () => {
    const parsed = parseDxfString(generateSampleDxfString(), 'sample.dxf');
    const plan = analyzeDxfFloorPlan(parsed, {
      gridLayer: 'S-Grids',
      wallLayer: 'S-Bearingwalls',
      unit: 'ft',
    });

    expect(plan.horizontalGrids.map((g) => g.label)).toEqual(['A', 'B', 'C']);
    expect(plan.verticalGrids.map((g) => g.label)).toEqual(['1', '2', '3']);
    expect(plan.totalWidthFt).toBeCloseTo(40, 2);
    expect(plan.totalHeightFt).toBeCloseTo(30, 2);
    expect(plan.horizontalGrids[0].spacingToNextFt).toBeCloseTo(15, 2);
    expect(plan.verticalGrids[0].spacingToNextFt).toBeCloseTo(20, 2);
    expect(plan.matchedWalls.length).toBe(10);
    expect(plan.unmatchedWalls.length).toBe(0);
    expect(plan.warnings).toHaveLength(0);
  });

  it('handles multi-story auto-design and carries T_above from Second Story to First Story', () => {
    const parsed = parseDxfString(generateSampleDxfString(), 'level.dxf');
    const plan = analyzeDxfFloorPlan(parsed, {
      gridLayer: 'S-Grids',
      wallLayer: 'S-Bearingwalls',
      unit: 'ft',
    });

    const base = createDefaultState();
    const res = buildAutoDesignedState(
      base,
      { 'First Story': plan, 'Second Story': plan },
      { defaultWallHeightFt: 9, autoSelectSw: true }
    );

    expect(res.nextState.seismic.stories).toBe('Two Stories');
    expect(res.importedGridCount).toBe(12); // 6 grids * 2 levels
    expect(res.nextState.wind.lengthFt).toBeCloseTo(40, 1);
    expect(res.nextState.wind.widthFt).toBeCloseTo(30, 1);

    // At least one First Story wall receives T_above carried down from Second Story
    const firstStoryWalls = res.nextState.gridLines
      .filter((g) => g.story === 'First Story')
      .flatMap((g) => g.segWalls);
    expect(firstStoryWalls.some((w) => (w.tensionAboveLb ?? 0) > 0)).toBe(true);
  });
});
