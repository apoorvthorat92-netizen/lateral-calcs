import { useEffect, useState } from 'react';
import { Anchor, ArrowLeft, ArrowRight, ChevronDown, Copy, Maximize2, Plus, Trash2, X } from 'lucide-react';
import {
  BUILDING_CODE_PRESETS,
  SDPWS_LABELS,
  SHEAR_WALL_CODES,
  SHEAR_WALL_SHORT_LABELS,
  STORY_LEVEL_OPTIONS,
} from '../lib/constants';
import {
  calcBoundaryPost,
  calcGridLine,
  calcLrp,
  derivePerfWallFromSegments,
  getFoundationCheck,
  type SeismicResult,
  type ShearCapacityTableResult,
} from '../lib/calculations';
import { createId } from '../lib/storage';
import { extractGridTag, GridPlanDiagram } from './GridPlanDiagram';
import { GridPlanSetupView } from './GridPlanSetupView';
import { GridWallDiagram, type WallHighlightField } from './GridWallDiagram';
import type {
  GridLineItem,
  LateralProjectState,
  LrpItem,
  OverturningSource,
  PerfWallRow,
  PerfWallSegment,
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
  onBack?: () => void;
  onNext?: () => void;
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
  onBack,
  onNext,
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
  const [hoveredWallKey, setHoveredWallKey] = useState<string | null>(null);
  const [highlightedField, setHighlightedField] = useState<WallHighlightField | null>(null);
  const [gridSearch, setGridSearch] = useState('');
  const [gridFilter, setGridFilter] = useState<'all' | 'failing' | 'interior' | 'offset'>('all');
  const [showTribInputs, setShowTribInputs] = useState(false);
  const [expandedDiagram, setExpandedDiagram] = useState<null | 'plan' | 'elevation'>(null);

  const levelGridLines = state.gridLines.filter((g) => g.story === activeLevel);
  const filteredLevelGridLines = levelGridLines.filter((g) => {
    if (gridSearch.trim() && !g.name.toLowerCase().includes(gridSearch.trim().toLowerCase())) {
      return false;
    }
    if (gridFilter === 'interior') {
      return Boolean(g.isInterior) || g.perfWalls.some((w) => w.isInterior) || g.segWalls.some((w) => w.isInterior);
    }
    if (gridFilter === 'offset') {
      return (
        g.perfWalls.some((w) => (w.offsetFromGridFt ?? 0) > 0.75) ||
        g.segWalls.some((w) => (w.offsetFromGridFt ?? 0) > 0.75)
      );
    }
    if (gridFilter === 'failing') {
      const r = calcGridLine(
        g,
        windPressurePsf,
        seismicResult,
        caps,
        state.seismic.sds,
        state.seismic.sdc,
        state.project.sdpwsEdition,
        state.project.asceEdition,
        state.project.buildingCode
      );
      return !r.windPass || !r.seismicPass || (!r.holdDown.notRequired && !r.holdDown.selectedModel);
    }
    return true;
  });
  const activeGl =
    levelGridLines.find((g) => g.id === selectedId) ?? levelGridLines[0] ?? null;

  useEffect(() => {
    if (subView !== 'design' || levelGridLines.length <= 1) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isField =
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');
      if (isField) return;
      if (e.key === '[' || e.key === ']') {
        const curIdx = levelGridLines.findIndex((g) => g.id === activeGl?.id);
        if (curIdx === -1) return;
        e.preventDefault();
        const nextIdx =
          e.key === ']'
            ? (curIdx + 1) % levelGridLines.length
            : (curIdx - 1 + levelGridLines.length) % levelGridLines.length;
        setSelectedId(levelGridLines[nextIdx].id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [subView, levelGridLines, activeGl?.id]);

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
      name: `GRID ${cleanTag}`,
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

  const updateGridLine = (id: string, fn: (g: GridLineItem) => GridLineItem) => {
    onChange((prev) => ({
      ...prev,
      gridLines: prev.gridLines.map((g) => (g.id === id ? fn(g) : g)),
    }));
  };

  const handleEditWallField = (
    wallKey: string,
    field: WallHighlightField,
    value: number
  ) => {
    if (!activeGl) return;
    if (wallKey.startsWith('perf-')) {
      const id = wallKey.slice(5);
      updateGridLine(activeGl.id, (g) => ({
        ...g,
        perfWalls: g.perfWalls.map((w) => {
          if (w.id !== id) return w;
          if (field === 'totalLen') return { ...w, perfLengthFt: value };
          if (field === 'fullLen') return { ...w, fullHeightLengthFt: value };
          if (field === 'minPier') return { ...w, shortestSegFt: value };
          if (field === 'wallH') return { ...w, wallHeightFt: value };
          if (field === 'openH') return { ...w, openingHeightFt: value };
          return w;
        }),
      }));
    } else if (wallKey.startsWith('seg-')) {
      const id = wallKey.slice(4);
      updateGridLine(activeGl.id, (g) => ({
        ...g,
        segWalls: g.segWalls.map((w) => {
          if (w.id !== id) return w;
          if (field === 'totalLen') return { ...w, lengthFt: value };
          if (field === 'wallH') return { ...w, heightFt: value };
          return w;
        }),
      }));
    }
  };

  const addGridLine = (method: WallMethod) => {
    const newId = createId('gl');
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
      name: `GRID ${nextTag}`,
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

  const copyGridLineToStory = (gl: GridLineItem, targetStory: StoryLevel) => {
    if (targetStory === gl.story) return;
    const newId = createId('gl');
    const copy: GridLineItem = {
      ...gl,
      id: newId,
      story: targetStory,
      perfWalls: gl.perfWalls.map((w) => ({ ...w, id: createId('pw'), tensionAboveLb: 0 })),
      segWalls: gl.segWalls.map((w) => ({ ...w, id: createId('sw'), tensionAboveLb: 0 })),
    };
    onChange((prev) => ({ ...prev, gridLines: [...prev.gridLines, copy] }));
    setActiveLevel(targetStory);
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

  const suggestedSwCode: ShearWallCode | null = (() => {
    if (!activeGl || !activeResult) return null;
    if (activeResult.windPass && activeResult.seismicPass) return null;
    if (activeGl.perfWalls.length === 0 && activeGl.segWalls.length === 0) return null;
    const candidates: ShearWallCode[] = ['SW1', 'SW2', 'SW3', 'SW4', 'SW5'];
    for (const code of candidates) {
      const trial: GridLineItem = {
        ...activeGl,
        perfWalls: activeGl.perfWalls.map((w) => ({ ...w, swCode: code })),
        segWalls: activeGl.segWalls.map((w) => ({ ...w, swCode: code })),
      };
      const tr = calcGridLine(
        trial,
        windPressurePsf,
        seismicResult,
        caps,
        state.seismic.sds,
        state.seismic.sdc,
        state.project.sdpwsEdition,
        state.project.asceEdition,
        state.project.buildingCode
      );
      if (tr.windPass && tr.seismicPass) return code;
    }
    return null;
  })();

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

          {levelGridLines.length > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
              <div className="filter-chips" role="group" aria-label="Filter grid lines by status">
                {(
                  [
                    ['all', 'All'],
                    ['failing', 'Failing'],
                    ['interior', 'Interior'],
                    ['offset', 'Offset'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    className={`filter-chip ${gridFilter === key ? 'active' : ''}`}
                    onClick={() => setGridFilter(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {levelGridLines.length >= 4 && (
                <input
                  type="search"
                  className="compact-input"
                  style={{ width: 170, maxWidth: 'none', textAlign: 'left' }}
                  placeholder="Search grids…"
                  aria-label="Filter grid lines"
                  value={gridSearch}
                  onChange={(e) => setGridSearch(e.target.value)}
                />
              )}
            </div>
          )}

          <div className="gridline-pills">
            {filteredLevelGridLines.length === 0 ? (
              <span className="field-hint">
                {levelGridLines.length === 0
                  ? `No grid lines on ${activeLevel} yet. Click Add Perforated or Add Segmented above.`
                  : `No grids match "${gridSearch}".`}
              </span>
            ) : (
              filteredLevelGridLines.map((gl) => {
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
                const maxOff = Math.max(
                  0,
                  ...gl.perfWalls.map((w) => w.offsetFromGridFt ?? 0),
                  ...gl.segWalls.map((w) => w.offsetFromGridFt ?? 0)
                );
                const reasons: string[] = [];
                if (!res.windPass) reasons.push(`Wind Shear (${fmt(res.windDc, 2)})`);
                if (!res.seismicPass) reasons.push(`Seismic Shear (${fmt(res.seismicDc, 2)})`);
                if (!res.holdDown.notRequired && !res.holdDown.selectedModel) reasons.push('HDUE Tension Exceeds');
                if (!res.holdDown.driftPass) reasons.push('Drift > 2%');
                if (res.perfWalls.some((w) => w.aspectRatio !== null && w.aspectRatio > 3.5) || res.segWalls.some((w) => w.aspectRatio !== null && w.aspectRatio > 3.5)) {
                  reasons.push('Aspect Ratio h/b > 3.5');
                }
                if (maxOff > 0.75) reasons.push(`Offset ${maxOff.toFixed(1)}′`);
                const ok = res.windPass && res.seismicPass && (res.holdDown.notRequired || Boolean(res.holdDown.selectedModel));
                const tooltip = reasons.length > 0 ? `Check: ${reasons.join(' · ')}` : `${gl.name}: PASS`;
                return (
                  <button
                    key={gl.id}
                    type="button"
                    title={tooltip}
                    className={`gridline-pill ${activeGl?.id === gl.id ? 'active' : ''}`}
                    onClick={() => setSelectedId(gl.id)}
                  >
                    <span className={`pill-dot ${ok ? 'ok' : 'fail'}`} />
                    <span>{gl.name}</span>
                    {gl.isInterior && (
                      <span style={{ fontSize: '0.64rem', fontWeight: 700, color: '#0284c7' }}>INT</span>
                    )}
                    <span style={{ opacity: 0.72, fontSize: '0.72rem' }}>
                      {!ok && reasons[0] ? reasons[0] : res.effectiveMethod === 'NONE' ? 'EMPTY' : res.effectiveMethod}
                    </span>
                  </button>
                );
              })
            )}
          </div>

          {levelGridLines.length > 0 && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                flexWrap: 'wrap',
                marginTop: 10,
                padding: '7px 10px',
                borderRadius: 8,
                background: 'var(--surface-subtle)',
                border: '1px solid var(--border)',
                fontSize: '0.74rem',
              }}
            >
              <strong style={{ color: 'var(--ink-secondary)' }}>Bulk ({activeLevel}):</strong>
              <select
                className="compact-select"
                aria-label="Bulk set SW code on active story"
                value=""
                onChange={(e) => {
                  const code = e.target.value as ShearWallCode;
                  if (!code) return;
                  onChange((p) => ({
                    ...p,
                    gridLines: p.gridLines.map((g) =>
                      g.story !== activeLevel
                        ? g
                        : {
                            ...g,
                            perfWalls: g.perfWalls.map((w) => ({ ...w, swCode: code })),
                            segWalls: g.segWalls.map((w) => ({ ...w, swCode: code })),
                          }
                    ),
                  }));
                }}
              >
                <option value="">Set all SW#…</option>
                {SHEAR_WALL_CODES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <select
                className="compact-select"
                aria-label="Bulk set wall height on active story"
                value=""
                onChange={(e) => {
                  const h = Number(e.target.value);
                  if (!h) return;
                  onChange((p) => ({
                    ...p,
                    gridLines: p.gridLines.map((g) =>
                      g.story !== activeLevel
                        ? g
                        : {
                            ...g,
                            windHeight1Ft: h,
                            perfWalls: g.perfWalls.map((w) => ({ ...w, wallHeightFt: h })),
                            segWalls: g.segWalls.map((w) => ({ ...w, heightFt: h })),
                          }
                    ),
                  }));
                }}
              >
                <option value="">Set all H (ft)…</option>
                {[8, 9, 10, 12, 14].map((h) => (
                  <option key={h} value={h}>
                    {h} ft
                  </option>
                ))}
              </select>
              <select
                className="compact-select"
                aria-label="Bulk set dead load on active story"
                value=""
                onChange={(e) => {
                  if (e.target.value === '') return;
                  const dl = Number(e.target.value);
                  onChange((p) => ({
                    ...p,
                    gridLines: p.gridLines.map((g) =>
                      g.story !== activeLevel
                        ? g
                        : {
                            ...g,
                            perfWalls: g.perfWalls.map((w) => ({ ...w, deadLoadPlf: dl })),
                            segWalls: g.segWalls.map((w) => ({ ...w, deadLoadPlf: dl })),
                          }
                    ),
                  }));
                }}
              >
                <option value="">Set all DL…</option>
                <option value="0">0 plf</option>
                <option value="150">150 plf</option>
                <option value="300">300 plf</option>
              </select>
            </div>
          )}
        </div>
      </section>

      {/* Active Grid Line Workspace */}
      {activeGl && activeResult && (
        <section className="panel">
          <div className="panel-header">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, flex: 1, minWidth: 260 }}>
              <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
                <h3 className="panel-title" style={{ fontSize: '1.1rem', letterSpacing: '0.01em' }}>
                  {activeGl.name}
                </h3>
                <span
                  className={`wall-type-badge ${activeResult.effectiveMethod.toLowerCase()}`}
                >
                  {activeResult.effectiveMethod === 'MIXED'
                    ? 'Perforated + Segmented'
                    : activeResult.effectiveMethod === 'PERF'
                      ? 'Perforated'
                      : activeResult.effectiveMethod === 'SEG'
                        ? 'Segmented'
                        : 'No Walls'}
                </span>
                <label
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    fontSize: '0.76rem',
                    fontWeight: 600,
                    color: activeGl.isInterior ? '#0369a1' : 'var(--ink-secondary)',
                    background: activeGl.isInterior ? '#e0f2fe' : 'var(--surface-subtle)',
                    border: `1px solid ${activeGl.isInterior ? '#7dd3fc' : 'var(--border)'}`,
                    borderRadius: 6,
                    padding: '3px 8px',
                    cursor: 'pointer',
                  }}
                  title="Tag as an interior shear wall line to enable the interior detailing checklist (diaphragm blocking, drag struts, continuous footing)"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(activeGl.isInterior)}
                    onChange={(e) =>
                      updateGridLine(activeGl.id, (g) => ({
                        ...g,
                        isInterior: e.target.checked,
                      }))
                    }
                  />
                  Interior Wall
                </label>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              {availableLevels.length > 1 && (
                <select
                  className="compact-select"
                  value=""
                  aria-label="Copy grid line to another story"
                  onChange={(e) => {
                    const target = e.target.value as StoryLevel;
                    if (target) copyGridLineToStory(activeGl, target);
                  }}
                >
                  <option value="">Copy to Story…</option>
                  {availableLevels
                    .filter((lvl) => lvl !== activeGl.story)
                    .map((lvl) => (
                      <option key={lvl} value={lvl}>
                        → {lvl}
                      </option>
                    ))}
                </select>
              )}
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

          <div className="sticky-grid-strip">
            <div className="sticky-grid-items">
              <span style={{ color: 'var(--ink)' }}>{activeGl.name}</span>
              <span className={`status-badge ${activeResult.windPass ? 'ok' : 'fail'}`}>
                Wind {activeResult.windPass ? 'PASS' : 'FAIL'} ·{' '}
                {Number.isFinite(activeResult.windDc) ? activeResult.windDc.toFixed(2) : '∞'}
              </span>
              <span className={`status-badge ${activeResult.seismicPass ? 'ok' : 'fail'}`}>
                Seis {activeResult.seismicPass ? 'PASS' : 'FAIL'} ·{' '}
                {Number.isFinite(activeResult.seismicDc) ? activeResult.seismicDc.toFixed(2) : '∞'}
              </span>
              <span style={{ color: activeResult.holdDown.selectedModel ? '#c2410c' : 'var(--ink-muted)', fontSize: '0.74rem' }}>
                {activeResult.holdDown.selectedModel ?? (activeResult.holdDown.notRequired ? 'No HDUE' : 'Exceeds')}
              </span>
            </div>
            <div style={{ display: 'flex', gap: 5, alignItems: 'center', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="diagram-expand-btn"
                onClick={() => {
                  const next: PerfWallRow = {
                    id: createId('pw'),
                    swCode: 'SW2',
                    perfLengthFt: 20,
                    fullHeightLengthFt: 12,
                    shortestSegFt: 4,
                    wallHeightFt: 9,
                    openingHeightFt: 6,
                  };
                  updateGridLine(activeGl.id, (g) => ({ ...g, perfWalls: [...g.perfWalls, next] }));
                }}
                title="Add Perforated shear wall"
              >
                <Plus size={11} /> Perf
              </button>
              <button
                type="button"
                className="diagram-expand-btn"
                onClick={() => {
                  const next: SegWallRow = {
                    id: createId('sw'),
                    swCode: 'SW1',
                    lengthFt: 8,
                    heightFt: 9,
                  };
                  updateGridLine(activeGl.id, (g) => ({ ...g, segWalls: [...g.segWalls, next] }));
                }}
                title="Add Segmented shear wall"
              >
                <Plus size={11} /> Seg
              </button>
              {levelGridLines.length > 1 && (
                <>
                  <button
                    type="button"
                    className="diagram-expand-btn"
                    title="Previous grid line ([)"
                    onClick={() => {
                      const idx = levelGridLines.findIndex((g) => g.id === activeGl.id);
                      const prev = (idx - 1 + levelGridLines.length) % levelGridLines.length;
                      setSelectedId(levelGridLines[prev].id);
                    }}
                  >
                    <ArrowLeft size={11} /> Prev
                  </button>
                  <button
                    type="button"
                    className="diagram-expand-btn"
                    title="Next grid line (])"
                    onClick={() => {
                      const idx = levelGridLines.findIndex((g) => g.id === activeGl.id);
                      const next = (idx + 1) % levelGridLines.length;
                      setSelectedId(levelGridLines[next].id);
                    }}
                  >
                    Next <ArrowRight size={11} />
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="panel-body">
            {/* SIDE-BY-SIDE: BIG EDITABLE SCHEMATIC (LEFT, STICKY) + CALCS (RIGHT) */}
            <div className="wall-design-split">
              <div className="wall-design-sticky">
                <div className="has-expand-btn elevation-big" style={{ position: 'relative' }}>
                  <button
                    type="button"
                    className="diagram-expand-btn"
                    style={{ position: 'absolute', top: 6, right: 8, zIndex: 2 }}
                    onClick={() => setExpandedDiagram('elevation')}
                    title="Expand elevation schematic"
                  >
                    <Maximize2 size={11} /> Expand
                  </button>
                  <GridWallDiagram
                    gridLine={activeGl}
                    result={activeResult}
                    highlightedWallKey={hoveredWallKey}
                    highlightedField={highlightedField}
                    onEditWallField={handleEditWallField}
                    onFocusField={(key, field) => {
                      setHoveredWallKey(key);
                      setHighlightedField(field);
                    }}
                    onSelectWall={(key) => {
                      setHoveredWallKey(key);
                      document.getElementById(`wall-card-${key}`)?.scrollIntoView({
                        behavior: 'smooth',
                        block: 'center',
                      });
                    }}
                  />
                </div>
                <div className="has-expand-btn plan-compact" style={{ position: 'relative' }}>
                  <button
                    type="button"
                    className="diagram-expand-btn"
                    style={{ position: 'absolute', top: 6, right: 8, zIndex: 2 }}
                    onClick={() => setExpandedDiagram('plan')}
                    title="Expand grid plan preview"
                  >
                    <Maximize2 size={11} /> Expand
                  </button>
                  <GridPlanDiagram
                    levelName={activeLevel}
                    levelGridLines={levelGridLines}
                    activeGridId={activeGl.id}
                    buildingLengthFt={state.wind.lengthFt}
                    buildingWidthFt={state.wind.widthFt}
                    onSelectGrid={(id) => setSelectedId(id)}
                  />
                </div>
              </div>

              <div className="wall-cards-col">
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
                <div className="dc-bar" aria-hidden="true">
                  <div
                    className={`dc-bar-fill ${activeResult.windDc > 1 ? 'fail' : activeResult.windDc >= 0.85 ? 'warn' : 'ok'}`}
                    style={{ width: `${Math.min(100, Math.max(0, Number.isFinite(activeResult.windDc) ? activeResult.windDc * 100 : 100))}%` }}
                  />
                </div>
                {!activeResult.windPass && (
                  <>
                    <div className="kpi-fix-hint">
                      Short by {fmt(Math.max(0, activeResult.windForceLb - activeResult.windCapacityLb), 0)} lb — add wall length or upgrade sheathing.
                    </div>
                    {suggestedSwCode && (
                      <button
                        type="button"
                        className="btn-autofix"
                        onClick={() =>
                          updateGridLine(activeGl.id, (g) => ({
                            ...g,
                            perfWalls: g.perfWalls.map((w) => ({ ...w, swCode: suggestedSwCode })),
                            segWalls: g.segWalls.map((w) => ({ ...w, swCode: suggestedSwCode })),
                          }))
                        }
                      >
                        Try {suggestedSwCode} (passes)
                      </button>
                    )}
                  </>
                )}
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
                <div className="dc-bar" aria-hidden="true">
                  <div
                    className={`dc-bar-fill ${activeResult.seismicDc > 1 ? 'fail' : activeResult.seismicDc >= 0.85 ? 'warn' : 'ok'}`}
                    style={{ width: `${Math.min(100, Math.max(0, Number.isFinite(activeResult.seismicDc) ? activeResult.seismicDc * 100 : 100))}%` }}
                  />
                </div>
                {!activeResult.seismicPass && (
                  <>
                    <div className="kpi-fix-hint">
                      Short by {fmt(Math.max(0, activeResult.seismicForceLb - activeResult.seismicCapacityLb), 0)} lb — add wall length or upgrade sheathing.
                    </div>
                    {suggestedSwCode && (
                      <button
                        type="button"
                        className="btn-autofix"
                        onClick={() =>
                          updateGridLine(activeGl.id, (g) => ({
                            ...g,
                            perfWalls: g.perfWalls.map((w) => ({ ...w, swCode: suggestedSwCode })),
                            segWalls: g.segWalls.map((w) => ({ ...w, swCode: suggestedSwCode })),
                          }))
                        }
                      >
                        Try {suggestedSwCode} (passes)
                      </button>
                    )}
                  </>
                )}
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

            {/* Collapsible Demand / Tributary Inputs */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <button
                type="button"
                className="sheet-block"
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  cursor: 'pointer',
                  padding: '8px 12px',
                  fontSize: '0.8rem',
                  width: '100%',
                  textAlign: 'left',
                }}
                onClick={() => setShowTribInputs((v) => !v)}
              >
                <span>
                  <strong>Tributary Inputs:</strong>{' '}
                  <span className="mono" style={{ color: 'var(--ink-secondary)' }}>
                    Wind {activeGl.windHeight1Ft}′ × {activeGl.windWidth1Ft}′ = {fmt(activeResult.windAreaSqFt, 0)} ft² · Seis Trib {activeGl.seismicTribWidthFt ?? activeGl.windWidth1Ft}′ / {activeGl.totalBuildingWidthFt}′
                  </span>
                </span>
                <span style={{ color: 'var(--accent-sky)', fontWeight: 600, fontSize: '0.74rem' }}>
                  {showTribInputs ? 'Hide ▲' : 'Edit ▼'}
                </span>
              </button>
              {showTribInputs && (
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
              )}
            </div>

            {/* Shear Walls (Perforated & Segmented on the same grid line) */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <h4 className="section-title" style={{ marginBottom: 0 }}>
                    Shear Walls
                  </h4>
                  <span style={{ fontSize: '0.78rem', color: 'var(--ink-muted)', fontFamily: 'var(--font-mono)' }}>
                    Wind Cap: {fmt(activeResult.windCapacityLb, 0)} lb · Seis Cap: {fmt(activeResult.seismicCapacityLb, 0)} lb
                  </span>
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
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
                    }}
                  >
                    <Plus size={14} /> Add Perforated
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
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
                    }}
                  >
                    <Plus size={14} /> Add Segmented
                  </button>
                </div>
              </div>

              {activeResult.perfWalls.length === 0 && activeResult.segWalls.length === 0 && (
                <div className="sheet-block" style={{ color: 'var(--ink-muted)', fontSize: '0.84rem', textAlign: 'center', padding: '18px' }}>
                  No shear walls on {activeGl.name} yet. Click <strong>Add Perforated</strong> or <strong>Add Segmented</strong> above.
                </div>
              )}

              {activeResult.perfWalls.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span className="wall-type-badge perf">Perforated</span>
                      <span style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--ink-secondary)' }}>
                        Perforated Shear Walls ({activeResult.perfWalls.length})
                      </span>
                    </div>
                    <span style={{ fontSize: '0.78rem', color: 'var(--ink-muted)', fontFamily: 'var(--font-mono)' }}>
                      Subtotal — Wind: {fmt(activeResult.perfWindCapacityLb, 0)} lb · Seis: {fmt(activeResult.perfSeismicCapacityLb, 0)} lb
                    </span>
                  </div>
                  {activeResult.perfWalls.map((row, idx) => (
                    <div
                      key={row.id}
                      id={`wall-card-perf-${row.id}`}
                      className="wall-card"
                      style={
                        hoveredWallKey === `perf-${row.id}`
                          ? { borderColor: '#0284c7', boxShadow: '0 0 0 2px rgba(2,132,199,0.16)' }
                          : undefined
                      }
                      onMouseEnter={() => setHoveredWallKey(`perf-${row.id}`)}
                      onMouseLeave={() => setHoveredWallKey(null)}
                    >
                      <div className="wall-card-head">
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                          <span className="wall-type-badge perf">P{idx + 1}</span>
                          {row.isInterior && (
                            <span
                              style={{
                                fontSize: '0.68rem',
                                fontWeight: 700,
                                padding: '2px 6px',
                                borderRadius: 4,
                                background: '#e0f2fe',
                                color: '#0369a1',
                                border: '1px solid #7dd3fc',
                              }}
                              title="Interior shear wall — check diaphragm blocking, drag struts, and footing below"
                            >
                              Interior
                            </span>
                          )}
                          {(row.offsetFromGridFt ?? 0) > 0.75 && (
                            <span
                              style={{
                                fontSize: '0.68rem',
                                fontWeight: 700,
                                padding: '2px 6px',
                                borderRadius: 4,
                                background: '#fef3c7',
                                color: '#b45309',
                                border: '1px solid #fcd34d',
                              }}
                              title={`Offset ${(row.offsetFromGridFt ?? 0).toFixed(1)} ft from grid line — verify collector/blocking transfer`}
                            >
                              Offset {(row.offsetFromGridFt ?? 0).toFixed(1)}′
                            </span>
                          )}
                          <select
                            className="compact-select"
                            style={{ minWidth: 220 }}
                            aria-label={`Sheathing type for P${idx + 1}`}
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
                              <option key={c} value={c}>{SHEAR_WALL_SHORT_LABELS[c]}</option>
                            ))}
                          </select>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() =>
                              updateGridLine(activeGl.id, (g) => ({
                                ...g,
                                perfWalls: g.perfWalls.map((w) => {
                                  if (w.id !== row.id) return w;
                                  if (w.segments && w.segments.length > 0) {
                                    return { ...w, segments: undefined };
                                  }
                                  const openLen = Math.max(0, w.perfLengthFt - w.fullHeightLengthFt);
                                  const halfPier = Math.max(1, Number((w.fullHeightLengthFt / 2).toFixed(2)));
                                  const seeded: PerfWallSegment[] =
                                    openLen > 0
                                      ? [
                                          { id: createId('ps'), kind: 'pier', lengthFt: halfPier },
                                          {
                                            id: createId('ps'),
                                            kind: 'opening',
                                            lengthFt: Number(openLen.toFixed(2)),
                                            openingHeightFt: w.openingHeightFt || 6,
                                          },
                                          { id: createId('ps'), kind: 'pier', lengthFt: halfPier },
                                        ]
                                      : [{ id: createId('ps'), kind: 'pier', lengthFt: Math.max(1, w.perfLengthFt) }];
                                  return {
                                    ...w,
                                    segments: seeded,
                                    ...derivePerfWallFromSegments(seeded),
                                  };
                                }),
                              }))
                            }
                            title="Define unequal left/right piers and multiple openings left-to-right"
                          >
                            {row.segments && row.segments.length > 0 ? 'Simple Totals' : '+ Piers / Openings'}
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger-ghost btn-sm"
                            onClick={() =>
                              updateGridLine(activeGl.id, (g) => ({
                                ...g,
                                perfWalls: g.perfWalls.filter((w) => w.id !== row.id),
                              }))
                            }
                            title={`Remove P${idx + 1}`}
                          >
                            <Trash2 size={14} /> Remove
                          </button>
                        </div>
                      </div>

                      <div className="wall-card-inputs">
                        <div className="field-group">
                          <label className="field-label">Total Len (ft)</label>
                          <input
                            type="number"
                            className="text-input mono"
                            value={row.perfLengthFt}
                            onFocus={() => {
                              setHoveredWallKey(`perf-${row.id}`);
                              setHighlightedField('totalLen');
                            }}
                            onBlur={() => setHighlightedField(null)}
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
                        </div>
                        <div className="field-group">
                          <label className="field-label">Full-Ht Len (ft)</label>
                          <input
                            type="number"
                            className="text-input mono"
                            value={row.fullHeightLengthFt}
                            onFocus={() => {
                              setHoveredWallKey(`perf-${row.id}`);
                              setHighlightedField('fullLen');
                            }}
                            onBlur={() => setHighlightedField(null)}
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
                        </div>
                        <div className="field-group">
                          <label className="field-label">Min Pier (ft)</label>
                          <input
                            type="number"
                            className="text-input mono"
                            value={row.shortestSegFt}
                            onFocus={() => {
                              setHoveredWallKey(`perf-${row.id}`);
                              setHighlightedField('minPier');
                            }}
                            onBlur={() => setHighlightedField(null)}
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
                        </div>
                        <div className="field-group">
                          <label className="field-label">Wall H (ft)</label>
                          <input
                            type="number"
                            className="text-input mono"
                            value={row.wallHeightFt}
                            onFocus={() => {
                              setHoveredWallKey(`perf-${row.id}`);
                              setHighlightedField('wallH');
                            }}
                            onBlur={() => setHighlightedField(null)}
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
                        </div>
                        <div className="field-group">
                          <label className="field-label">Opening H (ft)</label>
                          <input
                            type="number"
                            className="text-input mono"
                            value={row.openingHeightFt}
                            onFocus={() => {
                              setHoveredWallKey(`perf-${row.id}`);
                              setHighlightedField('openH');
                            }}
                            onBlur={() => setHighlightedField(null)}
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
                        </div>
                      </div>

                      {row.segments && row.segments.length > 0 && (
                        <div
                          style={{
                            border: '1px solid var(--border)',
                            borderRadius: 8,
                            padding: '10px 12px',
                            background: 'var(--surface-subtle)',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 8,
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                            <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--ink-secondary)' }}>
                              Piers &amp; Openings (Left → Right) — auto-updates totals above
                            </span>
                            <div style={{ display: 'flex', gap: 6 }}>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() =>
                                  updateGridLine(activeGl.id, (g) => ({
                                    ...g,
                                    perfWalls: g.perfWalls.map((w) => {
                                      if (w.id !== row.id) return w;
                                      const next: PerfWallSegment[] = [
                                        ...(w.segments ?? []),
                                        { id: createId('ps'), kind: 'pier', lengthFt: 4 },
                                      ];
                                      return { ...w, segments: next, ...derivePerfWallFromSegments(next) };
                                    }),
                                  }))
                                }
                              >
                                <Plus size={12} /> Pier
                              </button>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() =>
                                  updateGridLine(activeGl.id, (g) => ({
                                    ...g,
                                    perfWalls: g.perfWalls.map((w) => {
                                      if (w.id !== row.id) return w;
                                      const next: PerfWallSegment[] = [
                                        ...(w.segments ?? []),
                                        {
                                          id: createId('ps'),
                                          kind: 'opening',
                                          lengthFt: 4,
                                          openingHeightFt: w.openingHeightFt || 6,
                                        },
                                      ];
                                      return { ...w, segments: next, ...derivePerfWallFromSegments(next) };
                                    }),
                                  }))
                                }
                              >
                                <Plus size={12} /> Opening
                              </button>
                            </div>
                          </div>

                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                            {row.segments.map((seg, sIdx) => (
                              <div
                                key={seg.id}
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: 6,
                                  padding: '5px 8px',
                                  borderRadius: 6,
                                  border: seg.kind === 'pier' ? '1px solid #7dd3fc' : '1px dashed #94a3b8',
                                  background: 'var(--surface)',
                                  fontSize: '0.74rem',
                                }}
                              >
                                <span
                                  style={{
                                    fontWeight: 700,
                                    color: seg.kind === 'pier' ? '#0369a1' : 'var(--ink-muted)',
                                    whiteSpace: 'nowrap',
                                  }}
                                >
                                  {seg.kind === 'pier' ? `Pier ${sIdx + 1}` : `Open ${sIdx + 1}`}
                                </span>
                                <input
                                  type="number"
                                  step="0.5"
                                  min="0"
                                  className="compact-input"
                                  style={{ width: 54, minWidth: 46, padding: '3px 5px' }}
                                  title="Width (ft)"
                                  aria-label={`${seg.kind} ${sIdx + 1} width (ft)`}
                                  value={seg.lengthFt}
                                  onFocus={() => {
                                    setHoveredWallKey(`perf-${row.id}`);
                                    setHighlightedField(seg.kind === 'pier' ? 'fullLen' : 'openH');
                                  }}
                                  onBlur={() => setHighlightedField(null)}
                                  onChange={(e) =>
                                    updateGridLine(activeGl.id, (g) => ({
                                      ...g,
                                      perfWalls: g.perfWalls.map((w) => {
                                        if (w.id !== row.id) return w;
                                        const next = (w.segments ?? []).map((s) =>
                                          s.id === seg.id
                                            ? { ...s, lengthFt: Math.max(0, Number(e.target.value) || 0) }
                                            : s
                                        );
                                        return { ...w, segments: next, ...derivePerfWallFromSegments(next) };
                                      }),
                                    }))
                                  }
                                />
                                <span style={{ color: 'var(--ink-muted)' }}>ft</span>
                                {seg.kind === 'opening' && (
                                  <>
                                    <span style={{ color: 'var(--ink-muted)' }}>×</span>
                                    <input
                                      type="number"
                                      step="0.5"
                                      min="0"
                                      className="compact-input"
                                      style={{ width: 52, minWidth: 44, padding: '3px 5px' }}
                                      title="Opening height (ft)"
                                      aria-label={`Opening ${sIdx + 1} height (ft)`}
                                      value={seg.openingHeightFt ?? row.openingHeightFt ?? 6}
                                      onFocus={() => {
                                        setHoveredWallKey(`perf-${row.id}`);
                                        setHighlightedField('openH');
                                      }}
                                      onBlur={() => setHighlightedField(null)}
                                      onChange={(e) =>
                                        updateGridLine(activeGl.id, (g) => ({
                                          ...g,
                                          perfWalls: g.perfWalls.map((w) => {
                                            if (w.id !== row.id) return w;
                                            const next = (w.segments ?? []).map((s) =>
                                              s.id === seg.id
                                                ? { ...s, openingHeightFt: Math.max(0, Number(e.target.value) || 0) }
                                                : s
                                            );
                                            return { ...w, segments: next, ...derivePerfWallFromSegments(next) };
                                          }),
                                        }))
                                      }
                                    />
                                    <span style={{ color: 'var(--ink-muted)' }}>H</span>
                                  </>
                                )}
                                <button
                                  type="button"
                                  className="btn btn-danger-ghost"
                                  style={{ padding: '2px 4px' }}
                                  disabled={(row.segments?.length ?? 0) <= 1}
                                  title="Remove segment"
                                  onClick={() =>
                                    updateGridLine(activeGl.id, (g) => ({
                                      ...g,
                                      perfWalls: g.perfWalls.map((w) => {
                                        if (w.id !== row.id) return w;
                                        const next = (w.segments ?? []).filter((s) => s.id !== seg.id);
                                        return { ...w, segments: next, ...derivePerfWallFromSegments(next) };
                                      }),
                                    }))
                                  }
                                >
                                  <Trash2 size={12} />
                                </button>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="wall-card-metrics">
                        <span className="wall-metric">
                          <span className="hint-term" title="Height-to-width aspect ratio of the narrowest full-height pier (max 2:1 unblocked, 3.5:1 blocked)">h/b</span>:{' '}
                          <strong>{fmt(row.aspectRatio, 2)}</strong>
                        </span>
                        <span className="wall-metric">
                          <span className="hint-term" title="Percent of total wall length sheathed full-height (ΣFull / Total Len)">% Full</span>:{' '}
                          <strong style={row.percentFullHeight !== null && row.percentFullHeight > 1 ? { color: 'var(--warn)' } : undefined}>
                            {row.percentFullHeight !== null ? `${(row.percentFullHeight * 100).toFixed(0)}%` : '—'}
                          </strong>
                        </span>
                        <span className="wall-metric">
                          <span className="hint-term" title="SDPWS Table 4.3.3.5 adjustment factor for openings in perforated shear walls">Co</span>:{' '}
                          <strong>{fmt(row.coFactor, 2)}</strong>
                        </span>
                        <span className="wall-metric">
                          <span className="hint-term" title="Aspect ratio strength reduction factor (1.0 if h/b ≤ 2.0)">AR Fac</span>:{' '}
                          <strong>{fmt(row.aspectFactor, 2)}</strong>
                        </span>
                        <span className="wall-metric">
                          Wind: <strong>{fmt(row.windCapLb, 0)} lb</strong> ({fmt(row.designWindPlf, 0)} plf)
                        </span>
                        <span className="wall-metric">
                          Seis: <strong>{fmt(row.seismicCapLb, 0)} lb</strong> ({fmt(row.designSeismicPlf, 0)} plf)
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {activeResult.segWalls.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span className="wall-type-badge seg">Segmented</span>
                      <span style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--ink-secondary)' }}>
                        Segmented Shear Walls ({activeResult.segWalls.length})
                      </span>
                    </div>
                    <span style={{ fontSize: '0.78rem', color: 'var(--ink-muted)', fontFamily: 'var(--font-mono)' }}>
                      Subtotal — Wind: {fmt(activeResult.segWindCapacityLb, 0)} lb · Seis: {fmt(activeResult.segSeismicCapacityLb, 0)} lb
                    </span>
                  </div>
                  {activeResult.segWalls.map((row, idx) => (
                    <div
                      key={row.id}
                      id={`wall-card-seg-${row.id}`}
                      className="wall-card"
                      style={
                        hoveredWallKey === `seg-${row.id}`
                          ? { borderColor: '#0284c7', boxShadow: '0 0 0 2px rgba(2,132,199,0.16)' }
                          : undefined
                      }
                      onMouseEnter={() => setHoveredWallKey(`seg-${row.id}`)}
                      onMouseLeave={() => setHoveredWallKey(null)}
                    >
                      <div className="wall-card-head">
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                          <span className="wall-type-badge seg">S{idx + 1}</span>
                          {row.isInterior && (
                            <span
                              style={{
                                fontSize: '0.68rem',
                                fontWeight: 700,
                                padding: '2px 6px',
                                borderRadius: 4,
                                background: '#e0f2fe',
                                color: '#0369a1',
                                border: '1px solid #7dd3fc',
                              }}
                              title="Interior shear wall — check diaphragm blocking, drag struts, and footing below"
                            >
                              Interior
                            </span>
                          )}
                          {(row.offsetFromGridFt ?? 0) > 0.75 && (
                            <span
                              style={{
                                fontSize: '0.68rem',
                                fontWeight: 700,
                                padding: '2px 6px',
                                borderRadius: 4,
                                background: '#fef3c7',
                                color: '#b45309',
                                border: '1px solid #fcd34d',
                              }}
                              title={`Offset ${(row.offsetFromGridFt ?? 0).toFixed(1)} ft from grid line — verify collector/blocking transfer`}
                            >
                              Offset {(row.offsetFromGridFt ?? 0).toFixed(1)}′
                            </span>
                          )}
                          <select
                            className="compact-select"
                            style={{ minWidth: 220 }}
                            aria-label={`Sheathing type for S${idx + 1}`}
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
                              <option key={c} value={c}>{SHEAR_WALL_SHORT_LABELS[c]}</option>
                            ))}
                          </select>
                        </div>
                        <button
                          type="button"
                          className="btn btn-danger-ghost btn-sm"
                          onClick={() =>
                            updateGridLine(activeGl.id, (g) => ({
                              ...g,
                              segWalls: g.segWalls.filter((w) => w.id !== row.id),
                            }))
                          }
                          title={`Remove S${idx + 1}`}
                        >
                          <Trash2 size={14} /> Remove
                        </button>
                      </div>

                      <div className="wall-card-inputs" style={{ maxWidth: 360 }}>
                        <div className="field-group">
                          <label className="field-label">Length (ft)</label>
                          <input
                            type="number"
                            className="text-input mono"
                            value={row.lengthFt}
                            onFocus={() => {
                              setHoveredWallKey(`seg-${row.id}`);
                              setHighlightedField('totalLen');
                            }}
                            onBlur={() => setHighlightedField(null)}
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
                        </div>
                        <div className="field-group">
                          <label className="field-label">Height (ft)</label>
                          <input
                            type="number"
                            className="text-input mono"
                            value={row.heightFt}
                            onFocus={() => {
                              setHoveredWallKey(`seg-${row.id}`);
                              setHighlightedField('wallH');
                            }}
                            onBlur={() => setHighlightedField(null)}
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
                        </div>
                      </div>

                      <div className="wall-card-metrics">
                        <span className="wall-metric">
                          <span className="hint-term" title="Wall height-to-length aspect ratio (max 2:1 unblocked, 3.5:1 blocked)">h/b</span>:{' '}
                          <strong>{fmt(row.aspectRatio, 2)}</strong>
                        </span>
                        <span className="wall-metric">
                          <span className="hint-term" title="Aspect ratio strength reduction factor (1.0 if h/b ≤ 2.0)">AR Fac</span>:{' '}
                          <strong>{fmt(row.aspectFactor, 2)}</strong>
                        </span>
                        <span className="wall-metric">
                          Wind: <strong>{fmt(row.windCapLb, 0)} lb</strong> ({fmt(row.designWindPlf, 0)} plf)
                        </span>
                        <span className="wall-metric">
                          Seis: <strong>{fmt(row.seismicCapLb, 0)} lb</strong> ({fmt(row.designSeismicPlf, 0)} plf)
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {activeResult.effectiveMethod === 'MIXED' && (
                <div className="mixed-totals-bar">
                  <strong>Combined Grid Line Capacity (Perforated + Segmented)</strong>
                  <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap', fontFamily: 'var(--font-mono)', fontSize: '0.84rem' }}>
                    <span>
                      Wind: <strong>{fmt(activeResult.windCapacityLb, 0)} lb</strong>{' '}
                      <span style={{ color: 'var(--ink-muted)' }}>
                        ({fmt(activeResult.perfWindCapacityLb, 0)} + {fmt(activeResult.segWindCapacityLb, 0)})
                      </span>
                    </span>
                    <span>
                      Seismic: <strong>{fmt(activeResult.seismicCapacityLb, 0)} lb</strong>{' '}
                      <span style={{ color: 'var(--ink-muted)' }}>
                        ({fmt(activeResult.perfSeismicCapacityLb, 0)} + {fmt(activeResult.segSeismicCapacityLb, 0)})
                      </span>
                    </span>
                  </div>
                </div>
              )}
            </div>
              </div>
            </div>

            <div className="divider" />

            {/* Hold-Down / Strap Tie Overturning Check */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                <h4 className="section-title" style={{ marginBottom: 0, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Anchor size={16} /> Hold-Down / Strap Tie Check
                  {activeResult.wallHoldDowns.length > 1 && activeResult.holdDown.governingLabel && (
                    <span className="wall-type-badge mixed" style={{ marginLeft: 4 }}>
                      Governing: {activeResult.holdDown.governingLabel}
                    </span>
                  )}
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
                    <option value="Wind">Shear V: Wind</option>
                    <option value="Seismic">Shear V: Seismic</option>
                    <option value="Governing">Shear V: Governing max(W, E)</option>
                  </select>
                  <label
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: '0.76rem', color: 'var(--ink-secondary)', fontWeight: 600 }}
                    title="Hold-down anchor bolt edge-to-centerline inset e (in) for L − 2e moment arm"
                  >
                    <span>Bolt Inset (in):</span>
                    <input
                      type="number"
                      min={0}
                      max={12}
                      step={0.5}
                      className="compact-input"
                      style={{ width: 58 }}
                      aria-label="Hold-down bolt inset e in inches"
                      value={activeGl.holdDownOffsetIn ?? 0}
                      onChange={(e) =>
                        updateGridLine(activeGl.id, (g) => ({
                          ...g,
                          holdDownOffsetIn: Math.max(0, Number(e.target.value) || 0),
                        }))
                      }
                    />
                  </label>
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
                  <div className="kpi-label">
                    Overturning Moment
                    {activeResult.wallHoldDowns.length > 1 && activeResult.holdDown.governingLabel
                      ? ` (${activeResult.holdDown.governingLabel})`
                      : ''}
                  </div>
                  <div className="kpi-value">{fmt(activeResult.holdDown.overturningMomentMo, 0)} lb-ft</div>
                  {activeResult.wallHoldDowns.length > 1 && (
                    <div className="kpi-sub">
                      Share V: {fmt(activeResult.holdDown.shearForceVLb, 0)} / {fmt(activeResult.holdDown.totalGridShearLb, 0)} lb
                    </div>
                  )}
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">Resisting Moment</div>
                  <div className="kpi-value">{fmt(activeResult.holdDown.resistingMomentMd, 0)} lb-ft</div>
                  {activeResult.holdDown.holdDownOffsetIn > 0 && (
                    <div className="kpi-sub">
                      Effective arm: {fmt(activeResult.holdDown.effectiveArmFt, 2)} ft
                    </div>
                  )}
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">Required Moment</div>
                  <div className="kpi-value">{fmt(activeResult.holdDown.requiredMomentMr, 0)} lb-ft</div>
                </div>
                <div className={`kpi-card ${activeResult.holdDown.notRequired || activeResult.holdDown.selectedModel ? 'ok' : 'fail'}`}>
                  <div className="kpi-label">
                    {activeResult.wallHoldDowns.length > 1 ? 'Governing Tension' : 'Tension Force'}
                  </div>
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

              {activeResult.wallHoldDowns.length > 0 && (() => {
                const postCheck = calcBoundaryPost(
                  activeResult.holdDown.compressionForceCLb,
                  activeResult.holdDown.wallHeightFt || 9,
                  caps.sgFactor >= 1.0,
                  activeResult.holdDown.selectedModel
                );
                const fdnCheck = getFoundationCheck(activeResult.holdDown.selectedModel);
                return (
                <div className="kpi-strip">
                  <div className={`kpi-card ${postCheck.pass ? 'ok' : 'fail'}`}>
                    <div className="kpi-label">Boundary Post ({fmt(activeResult.holdDown.compressionForceCLb, 0)} lb)</div>
                    <div className="kpi-value" style={{ fontSize: '1.05rem' }}>{postCheck.label}</div>
                    <div className="kpi-sub">
                      Allow: {fmt(postCheck.allowableLb, 0)} lb (D/C {Number.isFinite(postCheck.dcRatio) ? postCheck.dcRatio.toFixed(2) : '∞'})
                    </div>
                  </div>
                  <div className="kpi-card">
                    <div className="kpi-label">Sill Anchor Bolts ({activeResult.holdDown.anchorBoltSize})</div>
                    <div className="kpi-value" style={{ fontSize: '1.05rem' }}>
                      {activeResult.holdDown.anchorBoltCount} min @ {fmt(activeResult.holdDown.anchorBoltSpacingFt, 1)}′ O.C.
                    </div>
                    <div className="kpi-sub">Max spacing {activeResult.holdDown.anchorBoltMaxFt}′ O.C.</div>
                  </div>
                  <div className="kpi-card">
                    <div className="kpi-label">Foundation / HDUE Embed</div>
                    <div className="kpi-value" style={{ fontSize: '1.05rem' }}>
                      {fdnCheck ? `${fdnCheck.embedIn}" embed · ${fdnCheck.edgeDistIn}" edge` : 'No HDUE req’d'}
                    </div>
                    <div className="kpi-sub">
                      {fdnCheck ? `Min. ${fdnCheck.minFootingWidthIn}" stem/footing (f'c ≥ 2,500 psi)` : 'Verify slab/stem wall'}
                    </div>
                  </div>
                  <div className={`kpi-card ${activeResult.holdDown.driftPass ? 'ok' : 'fail'}`}>
                    <div className="kpi-label">Est. Governing Drift</div>
                    <div className="kpi-value" style={{ fontSize: '1.05rem' }}>
                      {fmt(activeResult.holdDown.estDriftIn, 2)}&Prime; ({(activeResult.holdDown.driftRatio * 100).toFixed(2)}%)
                    </div>
                    <div className="kpi-sub">
                      {activeResult.holdDown.driftPass ? 'Within' : 'Exceeds'} {(activeResult.holdDown.driftLimitRatio * 100).toFixed(1)}% limit
                    </div>
                  </div>
                </div>
                );
              })()}

              <div
                className={`hdu-callout ${
                  activeResult.holdDown.notRequired || activeResult.holdDown.selectedModel
                    ? 'ok'
                    : 'fail'
                }`}
              >
                {activeResult.holdDown.callout}
              </div>

              {activeResult.wallHoldDowns.length > 0 && (() => {
                const storyAbove: StoryLevel | null =
                  activeGl.story === 'First Story'
                    ? 'Second Story'
                    : activeGl.story === 'Second Story'
                      ? 'Third Story'
                      : null;
                const matchingAbove = storyAbove
                  ? state.gridLines.find(
                      (g) =>
                        g.story === storyAbove &&
                        extractGridTag(g.name) === extractGridTag(activeGl.name)
                    )
                  : undefined;
                const pullFromAbove = () => {
                  if (!matchingAbove) return;
                  const aboveRes = calcGridLine(
                    matchingAbove,
                    windPressurePsf,
                    seismicResult,
                    caps,
                    state.seismic.sds,
                    state.seismic.sdc,
                    state.project.sdpwsEdition,
                    state.project.asceEdition,
                    state.project.buildingCode
                  );
                  const govAboveT = Math.round(aboveRes.holdDown.tensionForceTLb);
                  updateGridLine(activeGl.id, (g) => ({
                    ...g,
                    perfWalls: g.perfWalls.map((w, idx) => {
                      const matchW = aboveRes.wallHoldDowns.find((aw) => aw.label === `P${idx + 1}`);
                      return {
                        ...w,
                        tensionAboveLb: matchW ? Math.round(matchW.tensionForceTLb) : govAboveT,
                      };
                    }),
                    segWalls: g.segWalls.map((w, idx) => {
                      const matchW = aboveRes.wallHoldDowns.find((aw) => aw.label === `S${idx + 1}`);
                      return {
                        ...w,
                        tensionAboveLb: matchW ? Math.round(matchW.tensionForceTLb) : govAboveT,
                      };
                    }),
                  }));
                };

                return (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                    <p className="field-hint" style={{ margin: 0, flex: '1 1 320px' }}>
                      Optional: Enter <strong>Dead Load (plf)</strong> (permanent roof/floor/wall weight only — no live or snow), <strong>Roof Uplift (plf)</strong> if wind lifts the roof above, and <strong>Tension Above (lb)</strong> for stacked walls on multi-story buildings. Leave at 0 for a single-story conservative check.
                    </p>
                    <div className="preset-pills" aria-label="Quick dead load presets">
                      {matchingAbove && storyAbove && (
                        <button
                          type="button"
                          className="preset-pill"
                          style={{ borderColor: '#38bdf8', color: '#0369a1', background: '#f0f9ff' }}
                          onClick={pullFromAbove}
                        >
                          Pull T_above from {storyAbove}
                        </button>
                      )}
                      <span style={{ fontSize: '0.72rem', color: 'var(--ink-muted)', fontWeight: 600 }}>Set DL:</span>
                      {[
                        { label: 'Non-bearing: 0', value: 0 },
                        { label: 'Light roof: 150', value: 150 },
                        { label: '2-story bearing: 300', value: 300 },
                      ].map((preset) => (
                        <button
                          key={preset.value}
                          type="button"
                          className="preset-pill"
                          onClick={() =>
                            updateGridLine(activeGl.id, (g) => ({
                              ...g,
                              perfWalls: g.perfWalls.map((w) => ({
                                ...w,
                                deadLoadPlf: preset.value,
                              })),
                              segWalls: g.segWalls.map((w) => ({
                                ...w,
                                deadLoadPlf: preset.value,
                              })),
                            }))
                          }
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="table-wrap">
                    <table className="data-table" style={{ fontSize: '0.78rem' }}>
                      <thead>
                        <tr>
                          <th>Wall</th>
                          <th>Type</th>
                          <th>SW</th>
                          <th className="num">Shear (lb)</th>
                          <th className="num" title="Permanent dead load bearing on wall (no live or snow)">
                            DL (plf)
                          </th>
                          <th className="num" title="ASD roof wind uplift deducted when Wind governs">
                            Uplift (plf)
                          </th>
                          <th className="num" title="Hold-down tension carried down from a stacked wall above (0 for top/single story)">
                            T Above (lb)
                          </th>
                          <th className="num">DL (lb)</th>
                          <th className="num">Tension (lb)</th>
                          <th>Selected Tie</th>
                          <th className="num">Cap (lb)</th>
                          <th className="center">Status</th>
                        </tr>
                      </thead>
                    <tbody>
                      {activeResult.wallHoldDowns.map((wh) => {
                        const isGov =
                          activeResult.wallHoldDowns.length > 1 &&
                          wh.label === activeResult.holdDown.governingLabel &&
                          !wh.notRequired;
                        const ok = wh.notRequired || wh.selectedModel !== null;
                        const rawId = wh.wallKey.replace(/^(perf|seg)-/, '');
                        const updateWallLoad = (patch: {
                          deadLoadPlf?: number;
                          windUpliftPlf?: number;
                          tensionAboveLb?: number;
                        }) => {
                          updateGridLine(activeGl.id, (g) =>
                            wh.wallType === 'PERF'
                              ? {
                                  ...g,
                                  perfWalls: g.perfWalls.map((w) =>
                                    w.id === rawId ? { ...w, ...patch } : w
                                  ),
                                }
                              : {
                                  ...g,
                                  segWalls: g.segWalls.map((w) =>
                                    w.id === rawId ? { ...w, ...patch } : w
                                  ),
                                }
                          );
                        };
                        return (
                          <tr key={wh.wallKey}>
                            <td>
                              <span className={`wall-type-badge ${wh.wallType.toLowerCase()}`}>
                                {wh.label}
                              </span>
                            </td>
                            <td style={{ whiteSpace: 'nowrap' }}>{wh.wallType === 'PERF' ? 'Perf' : 'Seg'}</td>
                            <td style={{ whiteSpace: 'nowrap' }}>{wh.swCode}</td>
                            <td className="num" style={{ whiteSpace: 'nowrap' }}>{fmt(wh.shearShareLb, 0)}</td>
                            <td className="num" style={{ width: 76 }}>
                              <input
                                type="number"
                                min={0}
                                step={10}
                                className="compact-input"
                                style={{ width: 68 }}
                                aria-label={`Permanent dead load plf for ${wh.label}`}
                                value={wh.deadLoadPlf}
                                onChange={(e) =>
                                  updateWallLoad({
                                    deadLoadPlf: Math.max(0, Number(e.target.value) || 0),
                                  })
                                }
                              />
                            </td>
                            <td className="num" style={{ width: 76 }}>
                              <input
                                type="number"
                                min={0}
                                step={10}
                                className="compact-input"
                                style={{ width: 68 }}
                                aria-label={`Concurrent ASD wind uplift plf for ${wh.label}`}
                                value={wh.windUpliftPlf}
                                onChange={(e) =>
                                  updateWallLoad({
                                    windUpliftPlf: Math.max(0, Number(e.target.value) || 0),
                                  })
                                }
                              />
                            </td>
                            <td className="num" style={{ width: 84 }}>
                              <input
                                type="number"
                                min={0}
                                step={50}
                                className="compact-input"
                                style={{ width: 76 }}
                                aria-label={`Hold-down tension from story above lb for ${wh.label}`}
                                value={wh.tensionAboveLb}
                                onChange={(e) =>
                                  updateWallLoad({
                                    tensionAboveLb: Math.max(0, Number(e.target.value) || 0),
                                  })
                                }
                              />
                            </td>
                            <td className="num" style={{ whiteSpace: 'nowrap' }}>{fmt(wh.deadLoadWLb, 0)}</td>
                            <td className="num" style={{ whiteSpace: 'nowrap' }}>
                              <strong>{fmt(wh.tensionForceTLb, 0)}</strong>
                              {isGov ? ' *' : ''}
                            </td>
                            <td style={{ fontWeight: 600, whiteSpace: 'nowrap', color: ok ? (wh.notRequired ? 'var(--ink-muted)' : '#c2410c') : 'var(--danger)' }}>
                              {wh.selectedModel ?? (wh.notRequired ? 'None req’d' : 'Exceeds')}
                            </td>
                            <td className="num" style={{ whiteSpace: 'nowrap' }}>
                              {wh.selectedCapacityLb !== null ? fmt(wh.selectedCapacityLb, 0) : '—'}
                            </td>
                            <td className="center">
                              <span className={`status-badge ${ok ? 'ok' : 'fail'}`}>
                                {wh.notRequired ? 'DL OK' : ok ? 'PASS' : 'FAIL'}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  </div>
                </div>
                );
              })()}

              {activeResult.codeWarnings.length > 0 && (
                <div
                  className="kpi-card warn"
                  style={{ display: 'flex', flexDirection: 'column', gap: 6 }}
                  role="alert"
                >
                  <div className="kpi-label" style={{ color: 'var(--warn)' }}>
                    {SDPWS_LABELS[state.project.sdpwsEdition].label} / {BUILDING_CODE_PRESETS[state.project.buildingCode].shortLabel} §2306.3 Code Checks &amp; Detailing Notes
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

      {/* APA Portal Frame / LRP Section (collapsible when empty) */}
      <section className="panel">
        <details className="lrp-details" open={state.lrpItems.length > 0}>
          <summary className="panel-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <ChevronDown size={16} style={{ color: 'var(--ink-muted)' }} />
              <h3 className="panel-title">Lateral Restraint Panels (LRP)</h3>
              <span className="data-version-tag">
                {state.lrpItems.length === 0 ? 'None' : `${state.lrpItems.length} item${state.lrpItems.length === 1 ? '' : 's'}`}
              </span>
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={(e) => {
                e.preventDefault();
                addLrp();
              }}
            >
              <Plus size={14} /> Add LRP
            </button>
          </summary>
          <div className="panel-body">
            {state.lrpItems.length === 0 ? (
              <p className="field-hint" style={{ margin: 0 }}>
                Optional: Click <strong>Add LRP</strong> to check garage portal frames or narrow wall segments.
              </p>
            ) : (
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
            )}
          </div>
        </details>
      </section>

      <div className="step-footer no-print">
        {onBack ? (
          <button type="button" className="btn btn-secondary" onClick={onBack}>
            <ArrowLeft size={14} /> Back to Wind &amp; Seismic
          </button>
        ) : <span />}
        {onNext && (
          <button type="button" className="btn btn-primary" onClick={onNext}>
            Next: Diaphragm &amp; Chords <ArrowRight size={14} />
          </button>
        )}
      </div>

      {expandedDiagram && activeGl && activeResult && (
        <div
          className="modal-backdrop no-print"
          role="dialog"
          aria-modal="true"
          aria-label={expandedDiagram === 'plan' ? 'Expanded grid plan' : 'Expanded elevation schematic'}
          onClick={() => setExpandedDiagram(null)}
        >
          <div
            className="modal-card"
            style={{ maxWidth: 980, width: '95vw' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 700 }}>
                {expandedDiagram === 'plan'
                  ? `Grid Line Plan — ${activeLevel}`
                  : `Wall Elevation — ${activeGl.name} (${activeGl.story})`}
              </h3>
              <button
                type="button"
                className="btn btn-danger-ghost btn-sm"
                onClick={() => setExpandedDiagram(null)}
              >
                <X size={16} /> Close
              </button>
            </div>
            {expandedDiagram === 'plan' ? (
              <GridPlanDiagram
                levelName={activeLevel}
                levelGridLines={levelGridLines}
                activeGridId={activeGl.id}
                buildingLengthFt={state.wind.lengthFt}
                buildingWidthFt={state.wind.widthFt}
                onSelectGrid={(id) => {
                  setSelectedId(id);
                  setExpandedDiagram(null);
                }}
              />
            ) : (
              <GridWallDiagram
                gridLine={activeGl}
                result={activeResult}
                highlightedWallKey={hoveredWallKey}
                highlightedField={highlightedField}
                onEditWallField={handleEditWallField}
                onFocusField={(key, field) => {
                  setHoveredWallKey(key);
                  setHighlightedField(field);
                }}
                onSelectWall={(key) => {
                  setHoveredWallKey(key);
                  setExpandedDiagram(null);
                  document.getElementById(`wall-card-${key}`)?.scrollIntoView({
                    behavior: 'smooth',
                    block: 'center',
                  });
                }}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
