import { describe, expect, it } from 'vitest';
import { createDefaultState } from './constants';
import {
  analyzeDxfFloorPlan,
  buildAutoDesignedState,
  generateCalloutDxf,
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

  it('imports S-nonbearing interior walls and flags walls offset 0.75-4.0 ft from grids', () => {
    const dxf = [
      '0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', '2', '0', 'ENDSEC',
      '0', 'SECTION', '2', 'ENTITIES',
      // Horizontal grids A (y=20), B (y=0)
      '0', 'LINE', '8', 'S-Grids', '10', '0', '20', '20', '11', '30', '21', '20',
      '0', 'TEXT', '8', 'S-Grids', '10', '-2', '20', '20', '40', '1.5', '1', 'A',
      '0', 'LINE', '8', 'S-Grids', '10', '0', '20', '0', '11', '30', '21', '0',
      '0', 'TEXT', '8', 'S-Grids', '10', '-2', '20', '0', '40', '1.5', '1', 'B',
      // Vertical grids 1 (x=0), 2 (x=30)
      '0', 'LINE', '8', 'S-Grids', '10', '0', '20', '0', '11', '0', '21', '20',
      '0', 'TEXT', '8', 'S-Grids', '10', '0', '20', '22', '40', '1.5', '1', '1',
      '0', 'LINE', '8', 'S-Grids', '10', '30', '20', '0', '11', '30', '21', '20',
      '0', 'TEXT', '8', 'S-Grids', '10', '30', '20', '22', '40', '1.5', '1', '2',
      // Exterior bearing wall collinear with Grid A
      '0', 'LINE', '8', 'S-Bearingwalls', '10', '0', '20', '20', '11', '12', '21', '20',
      // Interior wall on S-nonbearing offset 2.5 ft from Grid B (y=2.5)
      '0', 'LINE', '8', 'S-nonbearing', '10', '5', '20', '2.5', '11', '17', '21', '2.5',
      // Wall too far (> 4 ft) from any grid (y=10)
      '0', 'LINE', '8', 'S-nonbearing', '10', '5', '20', '10', '11', '15', '21', '10',
      '0', 'ENDSEC', '0', 'EOF',
    ].join('\n');

    const parsed = parseDxfString(dxf, 'offset-test.dxf');
    expect(parsed.layers).toContain('S-nonbearing');

    const plan = analyzeDxfFloorPlan(parsed, {
      gridLayer: 'S-Grids',
      wallLayer: 'S-Bearingwalls',
      interiorWallLayer: 'S-nonbearing',
      unit: 'ft',
      matchToleranceFt: 0.75,
      offsetLimitFt: 4.0,
    });

    expect(plan.matchedWalls.length).toBe(2);
    expect(plan.interiorWallCount).toBe(1);
    expect(plan.offsetWallCount).toBe(1);
    expect(plan.unmatchedWalls.length).toBe(1);
    expect(plan.warnings.some((w) => w.includes('offset 0.75–4 ft'))).toBe(true);
    expect(plan.warnings.some((w) => w.includes('interior shear wall'))).toBe(true);
    expect(plan.warnings.some((w) => w.includes('more than 4 ft'))).toBe(true);

    const auto = buildAutoDesignedState(
      createDefaultState(),
      { 'First Story': plan },
      { defaultWallHeightFt: 9, autoSelectSw: true }
    );
    const gridB = auto.nextState.gridLines.find((g) => g.name === 'GRID B');
    expect(gridB).toBeDefined();
    expect(gridB!.isInterior).toBe(true);
    expect(gridB!.segWalls[0].isInterior).toBe(true);
    expect(gridB!.segWalls[0].offsetFromGridFt).toBeCloseTo(2.5, 2);
  });

  it('supports PERF_AUTO import mode and exports S-LATERAL-CALLOUT DXF', () => {
    const parsed = parseDxfString(generateSampleDxfString(), 'sample.dxf');
    const plan = analyzeDxfFloorPlan(parsed, {
      gridLayer: 'S-Grids',
      wallLayer: 'S-Bearingwalls',
      unit: 'ft',
    });

    const auto = buildAutoDesignedState(
      createDefaultState(),
      { 'First Story': plan },
      { defaultWallHeightFt: 9, autoSelectSw: true, importMode: 'PERF_AUTO' }
    );
    const gridA = auto.nextState.gridLines.find((g) => g.name === 'GRID A');
    expect(gridA).toBeDefined();
    expect(gridA!.method).toBe('PERF');
    expect(gridA!.perfWalls.length).toBe(1);
    expect(gridA!.perfWalls[0].perfLengthFt).toBeCloseTo(40, 1);
    expect(gridA!.perfWalls[0].fullHeightLengthFt).toBeCloseTo(26, 1);

    const callout = generateCalloutDxf(auto.nextState);
    expect(callout).toContain('S-LATERAL-CALLOUT');
    expect(callout).toContain('L1:');
  });

  it('computes exterior and interior wall LF and populates seismic dead load rows (h/2)', () => {
    const dxf = [
      '0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', '2', '0', 'ENDSEC',
      '0', 'SECTION', '2', 'ENTITIES',
      '0', 'LINE', '8', 'S-Grids', '10', '0', '20', '20', '11', '30', '21', '20',
      '0', 'TEXT', '8', 'S-Grids', '10', '-2', '20', '20', '40', '1.5', '1', 'A',
      '0', 'LINE', '8', 'S-Grids', '10', '0', '20', '0', '11', '30', '21', '0',
      '0', 'TEXT', '8', 'S-Grids', '10', '-2', '20', '0', '40', '1.5', '1', 'B',
      '0', 'LINE', '8', 'S-Grids', '10', '0', '20', '0', '11', '0', '21', '20',
      '0', 'TEXT', '8', 'S-Grids', '10', '0', '20', '22', '40', '1.5', '1', '1',
      '0', 'LINE', '8', 'S-Grids', '10', '30', '20', '0', '11', '30', '21', '20',
      '0', 'TEXT', '8', 'S-Grids', '10', '30', '20', '22', '40', '1.5', '1', '2',
      // 30 ft + 20 ft = 50 LF exterior
      '0', 'LINE', '8', 'S-Bearingwalls', '10', '0', '20', '20', '11', '30', '21', '20',
      '0', 'LINE', '8', 'S-Bearingwalls', '10', '0', '20', '0', '11', '0', '21', '20',
      // 12 ft matched + 10 ft unmatched = 22 LF interior
      '0', 'LINE', '8', 'S-nonbearing', '10', '5', '20', '2.5', '11', '17', '21', '2.5',
      '0', 'LINE', '8', 'S-nonbearing', '10', '5', '20', '10', '11', '15', '21', '10',
      '0', 'ENDSEC', '0', 'EOF',
    ].join('\n');

    const parsed = parseDxfString(dxf, 'dl-test.dxf');
    const plan = analyzeDxfFloorPlan(parsed, {
      gridLayer: 'S-Grids',
      wallLayer: 'S-Bearingwalls',
      interiorWallLayer: 'S-nonbearing',
      unit: 'ft',
    });

    expect(plan.exteriorWallLf).toBeCloseTo(50, 1);
    expect(plan.interiorWallLf).toBeCloseTo(22, 1);

    const auto = buildAutoDesignedState(
      createDefaultState(),
      { 'First Story': plan, 'Second Story': plan },
      { defaultWallHeightFt: 10, autoSelectSw: true }
    );

    const roofExt = auto.nextState.seismic.roofLoads.find((r) => r.source === 'Exterior Walls');
    const roofInt = auto.nextState.seismic.roofLoads.find((r) => r.source === 'Interior Walls');
    const flrExt = auto.nextState.seismic.upperFloorLoads.find((r) => r.source === 'Exterior Walls');
    const flrInt = auto.nextState.seismic.upperFloorLoads.find((r) => r.source === 'Interior Walls');

    expect(roofExt?.lengthFt).toBeCloseTo(50, 1);
    expect(roofExt?.widthFt).toBeCloseTo(5, 1); // h/2
    expect(roofInt?.lengthFt).toBeCloseTo(22, 1);
    expect(flrExt?.lengthFt).toBeCloseTo(100, 1); // 2nd + 1st ext
    expect(flrInt?.lengthFt).toBeCloseTo(44, 1); // 2nd + 1st int
    expect(auto.deadLoadSummary).toContain('50 LF ext');
  });

  it('detects wall openings between collinear DXF segments for Header Calcs', () => {
    const parsed = parseDxfString(generateSampleDxfString(), 'sample.dxf');
    const plan = analyzeDxfFloorPlan(parsed, {
      gridLayer: 'S-Grids',
      wallLayer: 'S-Bearingwalls',
      unit: 'ft',
    });

    // Grid A has gap 12 -> 26 (14 ft), Grid C has gap 14 -> 28 (14 ft), Grid 1 has 12 -> 18 (6 ft), Grid 3 has 14 -> 20 (6 ft)
    expect(plan.detectedOpenings.length).toBe(4);
    expect(plan.detectedOpenings.some((o) => o.gridLabel === 'A' && o.widthFt === 14 && o.scheduleSpanFt === 14)).toBe(true);
    expect(plan.detectedOpenings.some((o) => o.gridLabel === '1' && o.widthFt === 6 && o.scheduleSpanFt === 6)).toBe(true);

    const auto = buildAutoDesignedState(
      createDefaultState(),
      { 'First Story': plan },
      { defaultWallHeightFt: 9, autoSelectSw: true }
    );
    expect(auto.detectedHeaders.length).toBe(4);
    expect(auto.detectedHeaders[0].mark).toBe('H1');
    expect(auto.detectedHeaders[0].level).toBe('First Story');
    expect(auto.detectedHeaders.some((h) => h.span_ft === 14)).toBe(true);
  });
});
