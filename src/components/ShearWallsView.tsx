import { useState } from 'react';
import { Anchor, ArrowLeft, Copy, Plus, Trash2 } from 'lucide-react';
import {
  SHEAR_WALL_CODES,
  STORY_LEVEL_OPTIONS,
} from '../lib/constants';
import {
  calcGridLine,
  calcLrp,
  computeAxisTributaries,
  type SeismicResult,
  type ShearCapacityTableResult,
} from '../lib/calculations';
import { createId } from '../lib/storage';
import { extractGridTag, GridPlanDiagram } from './GridPlanDiagram';
import { GridPlanSetupView } from './GridPlanSetupView';
import { GridWallDiagram } from './GridWallDiagram';
import type {
  GridLineItem,
  LateralProjectState,
  LrpItem,
  OverturningSource,
  PerfWallRow,
  SegWallRow,
  ShearWallCode,
  StoryLevel,
  TieType,
  WallMethod,
} from '../lib/types';

interface ShearWallsViewProps {
  state: LateralProjectState;
  windPressurePsf: number;
  seismicResult: SeismicResult;
  caps: ShearCapacityTableResult;
  onChange: (updater: (prev: LateralProjectState) => LateralProjectState) => void;
}

const fmt = (n: number | null | undefined, d = 1) =>
  n !== null && n !== undefined && Number.isFinite(n)
    ? n.toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d })
    : '—';

export function ShearWallsView({
  state,
  windPressurePsf,
  seismicResult,
  caps,
  onChange,
}: ShearWallsViewProps) {
  const availableLevels: StoryLevel[] = STORY_LEVEL_OPTIONS.filter((lvl) => {
    if (lvl === 'First Story') return true;
    if (lvl === 'Second Story') return state.seismic.stories !== 'One Story' || state.gridLines.some((g) => g.story === lvl);
    return state.seismic.stories === 'Three Stories' || state.gridLines.some((g) => g.story === lvl);
  });

  const [activeLevel, setActiveLevel] = useState<StoryLevel>(
    state.gridLines[0]?.story ?? 'First Story'
  );
  const [selectedId, setSelectedId] = useState<string>(state.gridLines[0]?.id ?? '');
  const [subView, setSubView] = useState<'plan' | 'design'>('plan');

  const levelGridLines = state.gridLines.filter((g) => g.story === activeLevel);
  const activeGl =
    levelGridLines.find((g) => g.id === selectedId) ?? levelGridLines[0] ?? null;

  const levelPrefixFor = (lvl: StoryLevel) =>
    lvl === 'First Story' ? '1ST FLOOR' : lvl === 'Second Story' ? '2ND FLOOR' : '3RD FLOOR';

  const handleOpenGrid = (tag: string, axis: 'H' | 'V', tribWidthFt: number, totalSpanFt: number) => {
    const cleanTag = tag.trim().toUpperCase();
    const existing = state.gridLines.find(
      (g) => g.story === activeLevel && extractGridTag(g.name) === cleanTag
    );
    if (existing) {
      setSelectedId(existing.id);
      setSubView('design');
      return;
    }
    const method: WallMethod = axis === 'H' ? 'PERF' : 'SEG';
    const newId = createId('gl');
    const newGl: GridLineItem = {
      id: newId,
      name: `${levelPrefixFor(activeLevel)} GRID ${cleanTag}`,
      method,
      story: activeLevel,
      windHeight1Ft: 14,
      windWidth1Ft: Number(tribWidthFt.toFixed(2)),
      windHeight2Ft: 0,
      windWidth2Ft: 0,
      totalBuildingWidthFt: Number(totalSpanFt.toFixed(2)) || state.wind.widthFt || 40,
      seismicTribWidthFt: Number(tribWidthFt.toFixed(2)),
      perfWalls:
        method === 'PERF'
          ? [
              {
                id: createId('pw'),
                swCode: 'SW2',
                perfLengthFt: 20,
                fullHeightLengthFt: 12,
                shortestSegFt: 4,
                wallHeightFt: 9,
                openingHeightFt: 6,
              },
            ]
          : [],
      segWalls:
        method === 'SEG'
          ? [{ id: createId('sw'), swCode: 'SW1', lengthFt: 10, heightFt: 9 }]
          : [],
      tieType: 'Hold Down',
      overturningSource: 'Wind',
    };
    onChange((prev) => ({ ...prev, gridLines: [...prev.gridLines, newGl] }));
    setSelectedId(newId);
    setSubView('design');
  };

  const handleSyncTributaries = () => {
    const hSum = computeAxisTributaries(state.gridPlan.horizontalGrids);
    const vSum = computeAxisTributaries(state.gridPlan.verticalGrids);
    onChange((prev) => ({
      ...prev,
      gridLines: prev.gridLines.map((gl) => {
        const tag = extractGridTag(gl.name);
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
      }),
    }));
  };

  const updateGridLine = (id: string, fn: (g: GridLineItem) => GridLineItem) => {
    onChange((prev) => ({
      ...prev,
      gridLines: prev.gridLines.map((g) => (g.id === id ? fn(g) : g)),
    }));
  };

  const addGridLine = (method: WallMethod) => {
    const newId = createId('gl');
    const levelPrefix = levelPrefixFor(activeLevel);
    const usedTags = new Set(levelGridLines.map((g) => extractGridTag(g.name)));
    let nextTag = '';
    if (method === 'PERF') {
      const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
      nextTag = Array.from(letters).find((ch) => !usedTags.has(ch)) ?? `A${levelGridLines.length + 1}`;
    } else {
      let n = 1;
      while (usedTags.has(String(n))) n++;
      nextTag = String(n);
    }
    const newGl: GridLineItem = {
      id: newId,
      name: `${levelPrefix} GRID ${nextTag}`,
      method,
      story: activeLevel,
      windHeight1Ft: 14,
      windWidth1Ft: 20,
      windHeight2Ft: 0,
      windWidth2Ft: 0,
      totalBuildingWidthFt: state.wind.widthFt || 40,
      seismicTribWidthFt: null,
      perfWalls:
        method === 'PERF'
          ? [
              {
                id: createId('pw'),
                swCode: 'SW2',
                perfLengthFt: 20,
                fullHeightLengthFt: 12,
                shortestSegFt: 4,
                wallHeightFt: 9,
                openingHeightFt: 6,
              },
            ]
          : [],
      segWalls:
        method === 'SEG'
          ? [{ id: createId('sw'), swCode: 'SW1', lengthFt: 10, heightFt: 9 }]
          : [],
      tieType: 'Hold Down',
      overturningSource: 'Wind',
    };
    onChange((prev) => ({ ...prev, gridLines: [...prev.gridLines, newGl] }));
    setSelectedId(newId);
    setSubView('design');
  };

  const duplicateGridLine = (gl: GridLineItem) => {
    const newId = createId('gl');
    const copy: GridLineItem = {
      ...gl,
      id: newId,
      name: `${gl.name} (Copy)`,
      perfWalls: gl.perfWalls.map((w) => ({ ...w, id: createId('pw') })),
      segWalls: gl.segWalls.map((w) => ({ ...w, id: createId('sw') })),
    };
    onChange((prev) => ({ ...prev, gridLines: [...prev.gridLines, copy] }));
    setSelectedId(newId);
  };

  const deleteGridLine = (id: string) => {
    onChange((prev) => {
      const next = prev.gridLines.filter((g) => g.id !== id);
      if (selectedId === id) {
        const sameLevel = next.filter((g) => g.story === activeLevel);
        setSelectedId(sameLevel[0]?.id ?? '');
      }
      return { ...prev, gridLines: next };
    });
  };

  const addLrp = () => {
    const item: LrpItem = {
      id: createId('lrp'),
      location: 'Garage Entry',
      description: 'Portal Frame',
      windHeightFt: 16,
      windWidthFt: 10,
      panelWidthIn: 24,
      panelHeightFt: 8,
      panelCount: 2,
      bothSides: false,
      windPressurePsf: null,
    };
    onChange((prev) => ({ ...prev, lrpItems: [...prev.lrpItems, item] }));
  };

  const updateLrp = (id: string, patch: Partial<LrpItem>) => {
    onChange((prev) => ({
      ...prev,
      lrpItems: prev.lrpItems.map((it) => (it.id === id ? { ...it, ...patch } : it)),
    }));
  };

  const deleteLrp = (id: string) => {
    onChange((prev) => ({
      ...prev,
      lrpItems: prev.lrpItems.filter((it) => it.id !== id),
    }));
  };

  const activeResult = activeGl
    ? calcGridLine(
        activeGl,
        windPressurePsf,
        seismicResult,
        caps,
        state.seismic.sds,
        state.seismic.sdc,
        state.project.sdpwsEdition,
        state.project.asceEdition,
        state.project.buildingCode
      )
    : null;

  if (subView === 'plan') {
    return (
      <GridPlanSetupView
        state={state}
        activeLevel={activeLevel}
        availableLevels={availableLevels}
        windPressurePsf={windPressurePsf}
        seismicResult={seismicResult}
        caps={caps}
        onSelectLevel={(lvl) => {
          setActiveLevel(lvl);
          const firstOnLevel = state.gridLines.find((g) => g.story === lvl);
          setSelectedId(firstOnLevel?.id ?? '');
        }}
        onOpenGrid={handleOpenGrid}
        onSyncTributaries={handleSyncTributaries}
        onChange={onChange}
      />
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      {/* Secondary Page: Back to Grid Plan bar */}
      <section className="panel">
        <div className="panel-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setSubView('plan')}
            >
              <ArrowLeft size={14} /> Back to Grid Plan
            </button>
            <div>
              <h2 className="panel-title">Grid Line Design &amp; HDUE ({activeLevel})</h2>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => addGridLine('PERF')}>
              <Plus size={14} /> Add Perforated
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => addGridLine('SEG')}>
              <Plus size={14} /> Add Segmented
            </button>
          </div>
        </div>

        <div className="panel-body">
          <div className="level-tabs" role="tablist" aria-label="Story levels">
            {availableLevels.map((lvl) => {
              const count = state.gridLines.filter((g) => g.story === lvl).length;
              return (
                <button
                  key={lvl}
                  type="button"
                  role="tab"
                  aria-selected={activeLevel === lvl}
                  className={`level-tab ${activeLevel === lvl ? 'active' : ''}`}
                  onClick={() => {
                    setActiveLevel(lvl);
                    const firstOnLevel = state.gridLines.find((g) => g.story === lvl);
                    setSelectedId(firstOnLevel?.id ?? '');
                  }}
                >
                  <span>{lvl}</span>
                  <span className="level-count">{count}</span>
                </button>
              );
            })}
          </div>

          <div className="gridline-pills">
            {levelGridLines.length === 0 ? (
              <span className="field-hint">
                No grid lines on {activeLevel} yet. Click Add Perforated or Add Segmented above.
              </span>
            ) : (
              levelGridLines.map((gl) => {
                const res = calcGridLine(
                  gl,
                  windPressurePsf,
                  seismicResult,
                  caps,
                  state.seismic.sds,
                  state.seismic.sdc,
                  state.project.sdpwsEdition,
                  state.project.asceEdition,
                  state.project.buildingCode
                );
                const ok = res.windPass && res.seismicPass;
                return (
                  <button
                    key={gl.id}
                    type="button"
                    className={`gridline-pill ${activeGl?.id === gl.id ? 'active' : ''}`}
                    onClick={() => setSelectedId(gl.id)}
                  >
                    <span className={`pill-dot ${ok ? 'ok' : 'fail'}`} />
                    <span>{gl.name}</span>
                    <span style={{ opacity: 0.65, fontSize: '0.72rem' }}>{gl.method}</span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      </section>

      {/* Active Grid Line Workspace */}
      {activeGl && activeResult && (
        <section className="panel">
          <div className="panel-header">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, flex: 1, minWidth: 260 }}>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                <input
                  className="text-input"
                  style={{ maxWidth: 320, fontWeight: 700 }}
                  value={activeGl.name}
                  onChange={(e) =>
                    updateGridLine(activeGl.id, (g) => ({ ...g, name: e.target.value }))
                  }
                  aria-label="Grid line name"
                />
                <div className="method-toggle">
                  <button
                    type="button"
                    className={activeGl.method === 'PERF' ? 'active' : ''}
                    onClick={() =>
                      updateGridLine(activeGl.id, (g) => ({
                        ...g,
                        method: 'PERF',
                        perfWalls:
                          g.perfWalls.length > 0
                            ? g.perfWalls
                            : [
                                {
                                  id: createId('pw'),
                                  swCode: 'SW2',
                                  perfLengthFt: 20,
                                  fullHeightLengthFt: 12,
                                  shortestSegFt: 4,
                                  wallHeightFt: 9,
                                  openingHeightFt: 6,
                                },
                              ],
                      }))
                    }
                  >
                    Perforated
                  </button>
                  <button
                    type="button"
                    className={activeGl.method === 'SEG' ? 'active' : ''}
                    onClick={() =>
                      updateGridLine(activeGl.id, (g) => ({
                        ...g,
                        method: 'SEG',
                        segWalls:
                          g.segWalls.length > 0
                            ? g.segWalls
                            : [{ id: createId('sw'), swCode: 'SW1', lengthFt: 10, heightFt: 9 }],
                      }))
                    }
                  >
                    Segmented
                  </button>
                </div>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => duplicateGridLine(activeGl)}
              >
                <Copy size={14} /> Duplicate
              </button>
              <button
                type="button"
                className="btn btn-danger-ghost btn-sm"
                onClick={() => deleteGridLine(activeGl.id)}
              >
                <Trash2 size={14} /> Delete
              </button>
            </div>
          </div>

          <div className="panel-body">
            {/* Live Grid Line Plan (Left) + Elevation Schematic (Right) */}
            <div className="diagram-grid">
              <GridPlanDiagram
                levelName={activeLevel}
                levelGridLines={levelGridLines}
                activeGridId={activeGl.id}
                buildingLengthFt={state.wind.lengthFt}
                buildingWidthFt={state.wind.widthFt}
                onSelectGrid={(id) => setSelectedId(id)}
              />
              <GridWallDiagram gridLine={activeGl} result={activeResult} />
            </div>

            {/* KPI Status Strip */}
            <div className="kpi-strip">
              <div className={`kpi-card ${activeResult.windPass ? 'ok' : 'fail'}`}>
                <div className="kpi-label">Wind Check (Fwind vs Cap)</div>
                <div className="kpi-value">
                  {activeResult.windPass ? 'PASS' : 'FAIL'} · D/C{' '}
                  {Number.isFinite(activeResult.windDc) ? activeResult.windDc.toFixed(2) : '∞'}
                </div>
                <div className="kpi-sub">
                  {fmt(activeResult.windForceLb, 0)} lb / {fmt(activeResult.windCapacityLb, 0)} lb
                </div>
              </div>
              <div className={`kpi-card ${activeResult.seismicPass ? 'ok' : 'fail'}`}>
                <div className="kpi-label">Seismic Check (Fseis vs Cap)</div>
                <div className="kpi-value">
                  {activeResult.seismicPass ? 'PASS' : 'FAIL'} · D/C{' '}
                  {Number.isFinite(activeResult.seismicDc) ? activeResult.seismicDc.toFixed(2) : '∞'}
                </div>
                <div className="kpi-sub">
                  {fmt(activeResult.seismicForceLb, 0)} lb / {fmt(activeResult.seismicCapacityLb, 0)} lb
                </div>
              </div>
              <div className="kpi-card">
                <div className="kpi-label">Wind Tributary Force</div>
                <div className="kpi-value">{fmt(activeResult.windForceLb, 0)} lb</div>
                <div className="kpi-sub">
                  {fmt(activeResult.windAreaSqFt, 1)} ft² × {fmt(activeResult.windPressurePsf, 2)} psf
                </div>
              </div>
              <div className="kpi-card">
                <div className="kpi-label">Seismic Proportion ({activeGl.story})</div>
                <div className="kpi-value">{fmt(activeResult.seismicForceLb, 0)} lb</div>
                <div className="kpi-sub">
                  {(activeResult.seismicProportion * 100).toFixed(1)}% of{' '}
                  {fmt(activeResult.storySeismicShearLb, 0)} lb
                </div>
              </div>
            </div>

            {/* Demand Inputs */}
            <div className="grid-2">
              <div className="sheet-block">
                <h4>Wind Tributary Area</h4>
                <div className="grid-4" style={{ marginTop: 8 }}>
                  <div className="field-group">
                    <label className="field-label">Height 1 (ft)</label>
                    <input
                      type="number"
                      className="text-input mono"
                      value={activeGl.windHeight1Ft}
                      onChange={(e) =>
                        updateGridLine(activeGl.id, (g) => ({
                          ...g,
                          windHeight1Ft: Number(e.target.value) || 0,
                        }))
                      }
                    />
                  </div>
                  <div className="field-group">
                    <label className="field-label">Width 1 (ft)</label>
                    <input
                      type="number"
                      className="text-input mono"
                      value={activeGl.windWidth1Ft}
                      onChange={(e) =>
                        updateGridLine(activeGl.id, (g) => ({
                          ...g,
                          windWidth1Ft: Number(e.target.value) || 0,
                        }))
                      }
                    />
                  </div>
                  <div className="field-group">
                    <label className="field-label">Height 2 (ft)</label>
                    <input
                      type="number"
                      className="text-input mono"
                      value={activeGl.windHeight2Ft}
                      onChange={(e) =>
                        updateGridLine(activeGl.id, (g) => ({
                          ...g,
                          windHeight2Ft: Number(e.target.value) || 0,
                        }))
                      }
                    />
                  </div>
                  <div className="field-group">
                    <label className="field-label">Width 2 (ft)</label>
                    <input
                      type="number"
                      className="text-input mono"
                      value={activeGl.windWidth2Ft}
                      onChange={(e) =>
                        updateGridLine(activeGl.id, (g) => ({
                          ...g,
                          windWidth2Ft: Number(e.target.value) || 0,
                        }))
                      }
                    />
                  </div>
                </div>
              </div>

              <div className="sheet-block">
                <h4>Seismic Force Proportion</h4>
                <div className="grid-3" style={{ marginTop: 8 }}>
                  <div className="field-group">
                    <label className="field-label">Story Level</label>
                    <select
                      className="select-input"
                      value={activeGl.story}
                      onChange={(e) =>
                        updateGridLine(activeGl.id, (g) => ({
                          ...g,
                          story: e.target.value as StoryLevel,
                        }))
                      }
                    >
                      {STORY_LEVEL_OPTIONS.map((st) => (
                        <option key={st} value={st}>{st}</option>
                      ))}
                    </select>
                  </div>
                  <div className="field-group">
                    <label className="field-label">Total Bldg Width (ft)</label>
                    <input
                      type="number"
                      className="text-input mono"
                      value={activeGl.totalBuildingWidthFt}
                      onChange={(e) =>
                        updateGridLine(activeGl.id, (g) => ({
                          ...g,
                          totalBuildingWidthFt: Number(e.target.value) || 0,
                        }))
                      }
                    />
                  </div>
                  <div className="field-group">
                    <label className="field-label">Trib Width (ft)</label>
                    <input
                      type="number"
                      className="text-input mono"
                      placeholder={String(activeGl.windWidth1Ft)}
                      value={activeGl.seismicTribWidthFt ?? activeGl.windWidth1Ft}
                      onChange={(e) =>
                        updateGridLine(activeGl.id, (g) => ({
                          ...g,
                          seismicTribWidthFt:
                            e.target.value === '' ? null : Number(e.target.value) || 0,
                        }))
                      }
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Wall Schedule Table */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h4 className="section-title" style={{ marginBottom: 0 }}>
                  {activeGl.method === 'PERF'
                    ? 'Perforated Shear Walls'
                    : 'Segmented Shear Walls'}
                </h4>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    if (activeGl.method === 'PERF') {
                      const next: PerfWallRow = {
                        id: createId('pw'),
                        swCode: 'SW2',
                        perfLengthFt: 20,
                        fullHeightLengthFt: 12,
                        shortestSegFt: 4,
                        wallHeightFt: 9,
                        openingHeightFt: 6,
                      };
                      updateGridLine(activeGl.id, (g) => ({
                        ...g,
                        perfWalls: [...g.perfWalls, next],
                      }));
                    } else {
                      const next: SegWallRow = {
                        id: createId('sw'),
                        swCode: 'SW1',
                        lengthFt: 8,
                        heightFt: 9,
                      };
                      updateGridLine(activeGl.id, (g) => ({
                        ...g,
                        segWalls: [...g.segWalls, next],
                      }));
                    }
                  }}
                >
                  <Plus size={14} /> Add Wall
                </button>
              </div>

              <div className="table-wrap">
                {activeGl.method === 'PERF' ? (
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>SW</th>
                        <th className="num">Lt (ft)</th>
                        <th className="num">ΣFull (ft)</th>
                        <th className="num">Min Seg</th>
                        <th className="num">Wall H</th>
                        <th className="num">Open H</th>
                        <th className="num">h/b</th>
                        <th className="num">% Full</th>
                        <th className="num">Co</th>
                        <th className="num">AR Fac</th>
                        <th className="num">Wind (plf)</th>
                        <th className="num">Wind (lb)</th>
                        <th className="num">Seis (plf)</th>
                        <th className="num">Seis (lb)</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {activeResult.perfWalls.map((row) => (
                        <tr key={row.id}>
                          <td>
                            <select
                              className="compact-select"
                              value={row.swCode}
                              onChange={(e) =>
                                updateGridLine(activeGl.id, (g) => ({
                                  ...g,
                                  perfWalls: g.perfWalls.map((w) =>
                                    w.id === row.id
                                      ? { ...w, swCode: e.target.value as ShearWallCode }
                                      : w
                                  ),
                                }))
                              }
                            >
                              {SHEAR_WALL_CODES.map((c) => (
                                <option key={c} value={c}>{c}</option>
                              ))}
                            </select>
                          </td>
                          <td className="num">
                            <input
                              type="number"
                              className="compact-input"
                              value={row.perfLengthFt}
                              onChange={(e) =>
                                updateGridLine(activeGl.id, (g) => ({
                                  ...g,
                                  perfWalls: g.perfWalls.map((w) =>
                                    w.id === row.id
                                      ? { ...w, perfLengthFt: Number(e.target.value) || 0 }
                                      : w
                                  ),
                                }))
                              }
                            />
                          </td>
                          <td className="num">
                            <input
                              type="number"
                              className="compact-input"
                              value={row.fullHeightLengthFt}
                              onChange={(e) =>
                                updateGridLine(activeGl.id, (g) => ({
                                  ...g,
                                  perfWalls: g.perfWalls.map((w) =>
                                    w.id === row.id
                                      ? { ...w, fullHeightLengthFt: Number(e.target.value) || 0 }
                                      : w
                                  ),
                                }))
                              }
                            />
                          </td>
                          <td className="num">
                            <input
                              type="number"
                              className="compact-input"
                              value={row.shortestSegFt}
                              onChange={(e) =>
                                updateGridLine(activeGl.id, (g) => ({
                                  ...g,
                                  perfWalls: g.perfWalls.map((w) =>
                                    w.id === row.id
                                      ? { ...w, shortestSegFt: Number(e.target.value) || 0 }
                                      : w
                                  ),
                                }))
                              }
                            />
                          </td>
                          <td className="num">
                            <input
                              type="number"
                              className="compact-input"
                              value={row.wallHeightFt}
                              onChange={(e) =>
                                updateGridLine(activeGl.id, (g) => ({
                                  ...g,
                                  perfWalls: g.perfWalls.map((w) =>
                                    w.id === row.id
                                      ? { ...w, wallHeightFt: Number(e.target.value) || 0 }
                                      : w
                                  ),
                                }))
                              }
                            />
                          </td>
                          <td className="num">
                            <input
                              type="number"
                              className="compact-input"
                              value={row.openingHeightFt}
                              onChange={(e) =>
                                updateGridLine(activeGl.id, (g) => ({
                                  ...g,
                                  perfWalls: g.perfWalls.map((w) =>
                                    w.id === row.id
                                      ? { ...w, openingHeightFt: Number(e.target.value) || 0 }
                                      : w
                                  ),
                                }))
                              }
                            />
                          </td>
                          <td className="num">{fmt(row.aspectRatio, 2)}</td>
                          <td className="num">
                            {row.percentFullHeight !== null
                              ? `${(row.percentFullHeight * 100).toFixed(0)}%`
                              : '—'}
                          </td>
                          <td className="num">{fmt(row.coFactor, 2)}</td>
                          <td className="num">{fmt(row.aspectFactor, 2)}</td>
                          <td className="num">{fmt(row.designWindPlf, 1)}</td>
                          <td className="num"><strong>{fmt(row.windCapLb, 0)}</strong></td>
                          <td className="num">{fmt(row.designSeismicPlf, 1)}</td>
                          <td className="num"><strong>{fmt(row.seismicCapLb, 0)}</strong></td>
                          <td className="center">
                            <button
                              type="button"
                              className="btn btn-danger-ghost"
                              onClick={() =>
                                updateGridLine(activeGl.id, (g) => ({
                                  ...g,
                                  perfWalls: g.perfWalls.filter((w) => w.id !== row.id),
                                }))
                              }
                            >
                              <Trash2 size={14} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr>
                        <td colSpan={11}>Total Design Shear Capacity</td>
                        <td className="num">{fmt(activeResult.windCapacityLb, 0)} lb</td>
                        <td />
                        <td className="num">{fmt(activeResult.seismicCapacityLb, 0)} lb</td>
                        <td />
                      </tr>
                    </tfoot>
                  </table>
                ) : (
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>SW</th>
                        <th className="num">Length (ft)</th>
                        <th className="num">Height (ft)</th>
                        <th className="num">Aspect Ratio</th>
                        <th className="num">AR Factor</th>
                        <th className="num">ASD Wind (plf)</th>
                        <th className="num">Design Wind (plf)</th>
                        <th className="num">Wind Cap (lb)</th>
                        <th className="num">ASD Seis (plf)</th>
                        <th className="num">Design Seis (plf)</th>
                        <th className="num">Seis Cap (lb)</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {activeResult.segWalls.map((row) => (
                        <tr key={row.id}>
                          <td>
                            <select
                              className="compact-select"
                              value={row.swCode}
                              onChange={(e) =>
                                updateGridLine(activeGl.id, (g) => ({
                                  ...g,
                                  segWalls: g.segWalls.map((w) =>
                                    w.id === row.id
                                      ? { ...w, swCode: e.target.value as ShearWallCode }
                                      : w
                                  ),
                                }))
                              }
                            >
                              {SHEAR_WALL_CODES.map((c) => (
                                <option key={c} value={c}>{c}</option>
                              ))}
                            </select>
                          </td>
                          <td className="num">
                            <input
                              type="number"
                              className="compact-input"
                              value={row.lengthFt}
                              onChange={(e) =>
                                updateGridLine(activeGl.id, (g) => ({
                                  ...g,
                                  segWalls: g.segWalls.map((w) =>
                                    w.id === row.id
                                      ? { ...w, lengthFt: Number(e.target.value) || 0 }
                                      : w
                                  ),
                                }))
                              }
                            />
                          </td>
                          <td className="num">
                            <input
                              type="number"
                              className="compact-input"
                              value={row.heightFt}
                              onChange={(e) =>
                                updateGridLine(activeGl.id, (g) => ({
                                  ...g,
                                  segWalls: g.segWalls.map((w) =>
                                    w.id === row.id
                                      ? { ...w, heightFt: Number(e.target.value) || 0 }
                                      : w
                                  ),
                                }))
                              }
                            />
                          </td>
                          <td className="num">{fmt(row.aspectRatio, 2)}</td>
                          <td className="num">{fmt(row.aspectFactor, 2)}</td>
                          <td className="num">{fmt(row.baseWindPlf, 1)}</td>
                          <td className="num">{fmt(row.designWindPlf, 1)}</td>
                          <td className="num"><strong>{fmt(row.windCapLb, 0)}</strong></td>
                          <td className="num">{fmt(row.baseSeismicPlf, 1)}</td>
                          <td className="num">{fmt(row.designSeismicPlf, 1)}</td>
                          <td className="num"><strong>{fmt(row.seismicCapLb, 0)}</strong></td>
                          <td className="center">
                            <button
                              type="button"
                              className="btn btn-danger-ghost"
                              onClick={() =>
                                updateGridLine(activeGl.id, (g) => ({
                                  ...g,
                                  segWalls: g.segWalls.filter((w) => w.id !== row.id),
                                }))
                              }
                            >
                              <Trash2 size={14} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr>
                        <td colSpan={7}>Total Design Shear Capacity</td>
                        <td className="num">{fmt(activeResult.windCapacityLb, 0)} lb</td>
                        <td colSpan={2} />
                        <td className="num">{fmt(activeResult.seismicCapacityLb, 0)} lb</td>
                        <td />
                      </tr>
                    </tfoot>
                  </table>
                )}
              </div>
            </div>

            <div className="divider" />

            {/* Hold-Down / Strap Tie Overturning Check */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                <h4 className="section-title" style={{ marginBottom: 0, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Anchor size={16} /> Hold-Down / Strap Tie Check
                </h4>
                <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                  <select
                    className="compact-select"
                    value={activeGl.overturningSource}
                    onChange={(e) =>
                      updateGridLine(activeGl.id, (g) => ({
                        ...g,
                        overturningSource: e.target.value as OverturningSource,
                      }))
                    }
                    aria-label="Overturning shear source"
                  >
                    <option value="Wind">Shear V: Wind (Excel default)</option>
                    <option value="Seismic">Shear V: Seismic</option>
                    <option value="Governing">Shear V: Governing max(W, E)</option>
                  </select>
                  <div className="method-toggle">
                    {(['Hold Down', 'Strap Tie'] as TieType[]).map((t) => (
                      <button
                        key={t}
                        type="button"
                        className={activeGl.tieType === t ? 'active' : ''}
                        onClick={() => updateGridLine(activeGl.id, (g) => ({ ...g, tieType: t }))}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="kpi-strip">
                <div className="kpi-card">
                  <div className="kpi-label">Overturning Moment</div>
                  <div className="kpi-value">{fmt(activeResult.holdDown.overturningMomentMo, 0)} lb-ft</div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">Resisting Moment</div>
                  <div className="kpi-value">{fmt(activeResult.holdDown.resistingMomentMd, 0)} lb-ft</div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">Required Moment</div>
                  <div className="kpi-value">{fmt(activeResult.holdDown.requiredMomentMr, 0)} lb-ft</div>
                </div>
                <div className={`kpi-card ${activeResult.holdDown.notRequired || activeResult.holdDown.selectedModel ? 'ok' : 'fail'}`}>
                  <div className="kpi-label">Tension Force</div>
                  <div className="kpi-value">{fmt(activeResult.holdDown.tensionForceTLb, 0)} lb</div>
                  <div className="kpi-sub">
                    {activeResult.holdDown.selectedModel
                      ? `${activeResult.holdDown.selectedModel} (${fmt(activeResult.holdDown.selectedCapacityLb, 0)} lb)`
                      : activeResult.holdDown.notRequired
                        ? 'Not required'
                        : 'Exceeds catalog'}
                  </div>
                </div>
              </div>

              <div
                className={`hdu-callout ${
                  activeResult.holdDown.notRequired || activeResult.holdDown.selectedModel
                    ? 'ok'
                    : 'fail'
                }`}
              >
                {activeResult.holdDown.callout}
              </div>

              {activeResult.codeWarnings.length > 0 && (
                <div
                  className="kpi-card warn"
                  style={{ display: 'flex', flexDirection: 'column', gap: 6 }}
                  role="alert"
                >
                  <div className="kpi-label" style={{ color: 'var(--warn)' }}>
                    SDPWS 2021 / IBC §2306.3 Code Checks &amp; Detailing Notes
                  </div>
                  <ul
                    style={{
                      margin: 0,
                      paddingLeft: 18,
                      fontSize: '0.8rem',
                      color: 'var(--warn)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4,
                    }}
                  >
                    {activeResult.codeWarnings.map((w) => (
                      <li key={w}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* APA Portal Frame / LRP Section (from hidden LRP sheet) */}
      <section className="panel">
        <div className="panel-header">
          <div>
            <h3 className="panel-title">Lateral Restraint Panels (LRP)</h3>
          </div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={addLrp}>
            <Plus size={14} /> Add LRP
          </button>
        </div>
        <div className="panel-body">
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Location</th>
                  <th className="num">H (ft)</th>
                  <th className="num">W (ft)</th>
                  <th className="num">Fwind (lb)</th>
                  <th className="num">Panel W (in)</th>
                  <th className="num">Panel H (ft)</th>
                  <th className="num">Qty</th>
                  <th className="center">Both Sides</th>
                  <th className="num">Total Cap (lb)</th>
                  <th className="center">Check</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {state.lrpItems.map((item) => {
                  const res = calcLrp(item, windPressurePsf);
                  return (
                    <tr key={item.id}>
                      <td>
                        <input
                          className="compact-input"
                          style={{ textAlign: 'left', minWidth: 130 }}
                          value={item.location}
                          onChange={(e) => updateLrp(item.id, { location: e.target.value })}
                        />
                      </td>
                      <td className="num">
                        <input
                          type="number"
                          className="compact-input"
                          value={item.windHeightFt}
                          onChange={(e) => updateLrp(item.id, { windHeightFt: Number(e.target.value) || 0 })}
                        />
                      </td>
                      <td className="num">
                        <input
                          type="number"
                          className="compact-input"
                          value={item.windWidthFt}
                          onChange={(e) => updateLrp(item.id, { windWidthFt: Number(e.target.value) || 0 })}
                        />
                      </td>
                      <td className="num">{fmt(res.windForceLb, 0)}</td>
                      <td className="num">
                        <input
                          type="number"
                          className="compact-input"
                          value={item.panelWidthIn}
                          onChange={(e) => updateLrp(item.id, { panelWidthIn: Number(e.target.value) || 16 })}
                        />
                      </td>
                      <td className="num">
                        <input
                          type="number"
                          className="compact-input"
                          value={item.panelHeightFt}
                          onChange={(e) => updateLrp(item.id, { panelHeightFt: Number(e.target.value) || 8 })}
                        />
                      </td>
                      <td className="num">
                        <input
                          type="number"
                          className="compact-input"
                          value={item.panelCount}
                          onChange={(e) => updateLrp(item.id, { panelCount: Number(e.target.value) || 1 })}
                        />
                      </td>
                      <td className="center">
                        <input
                          type="checkbox"
                          checked={item.bothSides}
                          onChange={(e) => updateLrp(item.id, { bothSides: e.target.checked })}
                        />
                      </td>
                      <td className="num"><strong>{fmt(res.totalCapacityLb, 0)}</strong></td>
                      <td className="center">
                        <span className={`status-badge ${res.pass ? 'ok' : 'fail'}`}>
                          {res.pass ? 'PASS' : 'FAIL'}
                        </span>
                      </td>
                      <td className="center">
                        <button
                          type="button"
                          className="btn btn-danger-ghost"
                          onClick={() => deleteLrp(item.id)}
                        >
                          <Trash2 size={14} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}
