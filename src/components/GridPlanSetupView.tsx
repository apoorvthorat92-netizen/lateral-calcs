import { useState } from 'react';
import { ArrowRight, FileUp, Plus, Trash2 } from 'lucide-react';
import {
  calcGridLine,
  computeAxisTributaries,
  syncGridLinesWithPlan,
  type SeismicResult,
  type ShearCapacityTableResult,
} from '../lib/calculations';
import { createId } from '../lib/storage';
import type { GridAxisDef, LateralProjectState, StoryLevel } from '../lib/types';
import { DxfImportModal } from './DxfImportModal';
import { extractGridTag } from './GridPlanDiagram';

interface GridPlanSetupViewProps {
  state: LateralProjectState;
  activeLevel: StoryLevel;
  availableLevels: StoryLevel[];
  windPressurePsf: number;
  seismicResult: SeismicResult;
  caps: ShearCapacityTableResult;
  onSelectLevel: (level: StoryLevel) => void;
  onOpenGrid: (tag: string, axis: 'H' | 'V', tribWidthFt: number, totalSpanFt: number) => void;
  onChange: (updater: (prev: LateralProjectState) => LateralProjectState) => void;
}

const fmt = (n: number, d = 1) =>
  Number.isFinite(n)
    ? n.toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d })
    : '0';

export function GridPlanSetupView({
  state,
  activeLevel,
  availableLevels,
  windPressurePsf,
  seismicResult,
  caps,
  onSelectLevel,
  onOpenGrid,
  onChange,
}: GridPlanSetupViewProps) {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const [showDxfModal, setShowDxfModal] = useState(false);
  const [dxfSummary, setDxfSummary] = useState<string | null>(null);

  const horizSummary = computeAxisTributaries(state.gridPlan.horizontalGrids);
  const vertSummary = computeAxisTributaries(state.gridPlan.verticalGrids);

  const levelGrids = state.gridLines.filter((g) => g.story === activeLevel);
  const gridStatusByTag = new Map<
    string,
    { id: string; pass: boolean; method: string; dc: number; tie: string }
  >();
  for (const gl of levelGrids) {
    const tag = extractGridTag(gl.name);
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
    const dc = Math.max(res.windDc, res.seismicDc);
    const tie = res.holdDown.selectedModel
      ? res.holdDown.selectedModel
      : res.holdDown.notRequired
        ? 'None'
        : 'Exceeds';
    gridStatusByTag.set(tag, {
      id: gl.id,
      pass: res.windPass && res.seismicPass,
      method: res.effectiveMethod,
      dc,
      tie,
    });
  }

  const withSyncedWindDims = (
    prev: LateralProjectState,
    nextPlan: LateralProjectState['gridPlan']
  ) => {
    const lenFt = computeAxisTributaries(nextPlan.verticalGrids).totalSpanFt;
    const widFt = computeAxisTributaries(nextPlan.horizontalGrids).totalSpanFt;
    return {
      ...prev.wind,
      lengthFt: lenFt > 0 ? Number(lenFt.toFixed(2)) : prev.wind.lengthFt,
      widthFt: widFt > 0 ? Number(widFt.toFixed(2)) : prev.wind.widthFt,
    };
  };

  const updateAxis = (
    axisKey: 'horizontalGrids' | 'verticalGrids',
    id: string,
    patch: Partial<GridAxisDef>
  ) => {
    onChange((prev) => {
      const oldAxis = prev.gridPlan[axisKey].find((a) => a.id === id);
      const oldTag = oldAxis ? oldAxis.label.trim().toUpperCase() : '';
      const newTag = patch.label !== undefined ? patch.label.trim().toUpperCase() : oldTag;

      const nextPlan = {
        ...prev.gridPlan,
        [axisKey]: prev.gridPlan[axisKey].map((a) => (a.id === id ? { ...a, ...patch } : a)),
      };
      const renamedLines =
        oldTag && newTag && oldTag !== newTag
          ? prev.gridLines.map((gl) =>
              extractGridTag(gl.name) === oldTag ? { ...gl, name: `GRID ${newTag}` } : gl
            )
          : prev.gridLines;
      return {
        ...prev,
        wind: withSyncedWindDims(prev, nextPlan),
        gridPlan: nextPlan,
        gridLines: syncGridLinesWithPlan(
          nextPlan.horizontalGrids,
          nextPlan.verticalGrids,
          renamedLines
        ),
      };
    });
  };

  const addAxis = (axisKey: 'horizontalGrids' | 'verticalGrids') => {
    onChange((prev) => {
      const list = prev.gridPlan[axisKey];
      const used = new Set(list.map((x) => x.label.trim().toUpperCase()));
      let label = '';
      if (axisKey === 'horizontalGrids') {
        const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
        label = Array.from(letters).find((c) => !used.has(c)) ?? `G${list.length + 1}`;
      } else {
        let n = 1;
        while (used.has(String(n))) n++;
        label = String(n);
      }
      const next = list.map((item, idx) =>
        idx === list.length - 1 && item.spacingToNextFt === 0
          ? { ...item, spacingToNextFt: 15 }
          : item
      );
      next.push({ id: createId(axisKey === 'horizontalGrids' ? 'hg' : 'vg'), label, spacingToNextFt: 0 });
      const nextPlan = { ...prev.gridPlan, [axisKey]: next };
      return {
        ...prev,
        wind: withSyncedWindDims(prev, nextPlan),
        gridPlan: nextPlan,
        gridLines: syncGridLinesWithPlan(
          nextPlan.horizontalGrids,
          nextPlan.verticalGrids,
          prev.gridLines
        ),
      };
    });
  };

  const deleteAxis = (axisKey: 'horizontalGrids' | 'verticalGrids', id: string) => {
    onChange((prev) => {
      if (prev.gridPlan[axisKey].length <= 2) return prev;
      const nextPlan = {
        ...prev.gridPlan,
        [axisKey]: prev.gridPlan[axisKey].filter((a) => a.id !== id),
      };
      return {
        ...prev,
        wind: withSyncedWindDims(prev, nextPlan),
        gridPlan: nextPlan,
        gridLines: syncGridLinesWithPlan(
          nextPlan.horizontalGrids,
          nextPlan.verticalGrids,
          prev.gridLines
        ),
      };
    });
  };

  // Large Architectural SVG Dimensions
  const W = 900;
  const H = 430;
  const padL = 86;
  const padR = 76;
  const padT = 76;
  const padB = 72;
  const drawW = W - padL - padR;
  const drawH = H - padT - padB;

  const totalX = Math.max(vertSummary.totalSpanFt, 1);
  const totalY = Math.max(horizSummary.totalSpanFt, 1);

  const mapX = (posFt: number) => padL + (posFt / totalX) * drawW;
  const mapY = (posFt: number) => padT + (posFt / totalY) * drawH;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      <section className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">Step 3 — Grid Line Plan &amp; Tributaries</h2>
            <p className="field-hint">
              Enter your grid names and bay spacings below, then click any grid line to design its
              shear walls and HDUE hold-downs.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <button
              type="button"
              id="btn-import-dxf"
              className="btn btn-primary btn-sm"
              onClick={() => setShowDxfModal(true)}
            >
              <FileUp size={14} /> Import DXF Plans
            </button>
            <span className="status-badge ok">Auto-Synced</span>
          </div>
        </div>

        <div className="panel-body">
          {dxfSummary && (
            <div className="workspace-toast ok" role="status">
              {dxfSummary}
            </div>
          )}
          {/* Level Tabs */}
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
                  onClick={() => onSelectLevel(lvl)}
                >
                  <span>{lvl}</span>
                  <span className="level-count">{count}</span>
                </button>
              );
            })}
          </div>

          {/* BIG INTERACTIVE GRID LINE PLAN */}
          <div className="diagram-card">
            <div className="diagram-head">
              <span className="diagram-title">
                Interactive Grid Plan — {activeLevel}
              </span>
              <span className="diagram-meta">
                Overall: {fmt(vertSummary.totalSpanFt, 1)}′ × {fmt(horizSummary.totalSpanFt, 1)}′ ·
                Click any grid bubble to design
              </span>
            </div>

            <svg viewBox={`0 0 ${W} ${H}`} className="big-plan-svg" role="img">
              {/* Outer Building Footprint */}
              <rect
                x={padL}
                y={padT}
                width={drawW}
                height={drawH}
                fill="#f8fafc"
                stroke="#64748b"
                strokeWidth="1.6"
                rx="2"
              />

              {/* Horizontal Tributary Band Highlight on Hover */}
              {horizSummary.items.map((h, i) => {
                if (hoveredKey !== `H-${h.label}`) return null;
                const y0 = i > 0 ? mapY(h.positionFt - horizSummary.items[i - 1].spacingToNextFt / 2) : padT;
                const y1 = i < horizSummary.items.length - 1 ? mapY(h.positionFt + h.spacingToNextFt / 2) : padT + drawH;
                return (
                  <rect
                    key={`hband-${h.id}`}
                    x={padL}
                    y={y0}
                    width={drawW}
                    height={Math.max(2, y1 - y0)}
                    fill="rgba(2, 132, 199, 0.12)"
                  />
                );
              })}

              {/* Vertical Tributary Band Highlight on Hover */}
              {vertSummary.items.map((v, i) => {
                if (hoveredKey !== `V-${v.label}`) return null;
                const x0 = i > 0 ? mapX(v.positionFt - vertSummary.items[i - 1].spacingToNextFt / 2) : padL;
                const x1 = i < vertSummary.items.length - 1 ? mapX(v.positionFt + v.spacingToNextFt / 2) : padL + drawW;
                return (
                  <rect
                    key={`vband-${v.id}`}
                    x={x0}
                    y={padT}
                    width={Math.max(2, x1 - x0)}
                    height={drawH}
                    fill="rgba(2, 132, 199, 0.12)"
                  />
                );
              })}

              {/* Horizontal Grid Lines (A, B, C...) */}
              {horizSummary.items.map((h, i) => {
                const y = mapY(h.positionFt);
                const status = gridStatusByTag.get(h.label.trim().toUpperCase());
                const isHover = hoveredKey === `H-${h.label}`;
                const nextY = i < horizSummary.items.length - 1 ? mapY(horizSummary.items[i + 1].positionFt) : null;

                return (
                  <g
                    key={h.id}
                    style={{ cursor: 'pointer' }}
                    onMouseEnter={() => setHoveredKey(`H-${h.label}`)}
                    onMouseLeave={() => setHoveredKey(null)}
                    onClick={() => onOpenGrid(h.label, 'H', h.tributaryWidthFt, horizSummary.totalSpanFt)}
                  >
                    <line
                      x1={padL - 26}
                      y1={y}
                      x2={padL + drawW + 18}
                      y2={y}
                      stroke={isHover ? '#0284c7' : status ? '#0f172a' : '#94a3b8'}
                      strokeWidth={isHover ? 3.5 : status ? 2.2 : 1.4}
                      strokeDasharray={status || isHover ? undefined : '6 5'}
                    />
                    {status && (
                      <>
                        <circle cx={padL + 3} cy={y} r="5.5" fill="#ea580c" stroke="#fff" strokeWidth="1.5" />
                        <circle cx={padL + drawW - 3} cy={y} r="5.5" fill="#ea580c" stroke="#fff" strokeWidth="1.5" />
                      </>
                    )}
                    {/* Bubble */}
                    <circle
                      cx={padL - 44}
                      cy={y}
                      r={16}
                      fill={isHover ? '#0284c7' : status ? (status.pass ? '#15803d' : '#b42318') : '#ffffff'}
                      stroke={isHover ? '#0284c7' : status ? (status.pass ? '#15803d' : '#b42318') : '#64748b'}
                      strokeWidth="1.8"
                    />
                    <text
                      x={padL - 44}
                      y={y + 4.5}
                      fontSize="12"
                      fontWeight="700"
                      textAnchor="middle"
                      fill={isHover || status ? '#ffffff' : '#334155'}
                    >
                      {h.label}
                    </text>

                    {/* Bay Spacing Dimension on Right */}
                    {nextY !== null && h.spacingToNextFt > 0 && (
                      <g>
                        <line x1={padL + drawW + 30} y1={y} x2={padL + drawW + 30} y2={nextY} stroke="#64748b" strokeWidth="1.2" />
                        <line x1={padL + drawW + 25} y1={y} x2={padL + drawW + 35} y2={y} stroke="#64748b" strokeWidth="1.2" />
                        <line x1={padL + drawW + 25} y1={nextY} x2={padL + drawW + 35} y2={nextY} stroke="#64748b" strokeWidth="1.2" />
                        <text
                          x={padL + drawW + 40}
                          y={(y + nextY) / 2 + 4}
                          fontSize="11"
                          fontWeight="600"
                          fill="#334155"
                        >
                          {fmt(h.spacingToNextFt, 1)}′
                        </text>
                      </g>
                    )}
                  </g>
                );
              })}

              {/* Vertical Grid Lines (1, 2, 3...) */}
              {vertSummary.items.map((v, i) => {
                const x = mapX(v.positionFt);
                const status = gridStatusByTag.get(v.label.trim().toUpperCase());
                const isHover = hoveredKey === `V-${v.label}`;
                const nextX = i < vertSummary.items.length - 1 ? mapX(vertSummary.items[i + 1].positionFt) : null;

                return (
                  <g
                    key={v.id}
                    style={{ cursor: 'pointer' }}
                    onMouseEnter={() => setHoveredKey(`V-${v.label}`)}
                    onMouseLeave={() => setHoveredKey(null)}
                    onClick={() => onOpenGrid(v.label, 'V', v.tributaryWidthFt, vertSummary.totalSpanFt)}
                  >
                    <line
                      x1={x}
                      y1={padT - 26}
                      x2={x}
                      y2={padT + drawH + 18}
                      stroke={isHover ? '#0284c7' : status ? '#0f172a' : '#94a3b8'}
                      strokeWidth={isHover ? 3.5 : status ? 2.2 : 1.4}
                      strokeDasharray={status || isHover ? undefined : '6 5'}
                    />
                    {status && (
                      <>
                        <circle cx={x} cy={padT + 3} r="5.5" fill="#ea580c" stroke="#fff" strokeWidth="1.5" />
                        <circle cx={x} cy={padT + drawH - 3} r="5.5" fill="#ea580c" stroke="#fff" strokeWidth="1.5" />
                      </>
                    )}
                    {/* Bubble */}
                    <circle
                      cx={x}
                      cy={padT - 44}
                      r={16}
                      fill={isHover ? '#0284c7' : status ? (status.pass ? '#15803d' : '#b42318') : '#ffffff'}
                      stroke={isHover ? '#0284c7' : status ? (status.pass ? '#15803d' : '#b42318') : '#64748b'}
                      strokeWidth="1.8"
                    />
                    <text
                      x={x}
                      y={padT - 39.5}
                      fontSize="12"
                      fontWeight="700"
                      textAnchor="middle"
                      fill={isHover || status ? '#ffffff' : '#334155'}
                    >
                      {v.label}
                    </text>

                    {/* Bay Spacing Dimension on Bottom */}
                    {nextX !== null && v.spacingToNextFt > 0 && (
                      <g>
                        <line x1={x} y1={padT + drawH + 28} x2={nextX} y2={padT + drawH + 28} stroke="#64748b" strokeWidth="1.2" />
                        <line x1={x} y1={padT + drawH + 23} x2={x} y2={padT + drawH + 33} stroke="#64748b" strokeWidth="1.2" />
                        <line x1={nextX} y1={padT + drawH + 23} x2={nextX} y2={padT + drawH + 33} stroke="#64748b" strokeWidth="1.2" />
                        <text
                          x={(x + nextX) / 2}
                          y={padT + drawH + 46}
                          fontSize="11"
                          fontWeight="600"
                          fill="#334155"
                          textAnchor="middle"
                        >
                          {fmt(v.spacingToNextFt, 1)}′
                        </text>
                      </g>
                    )}
                  </g>
                );
              })}

              {/* Legend */}
              <g transform={`translate(${padL}, ${H - 12})`}>
                <circle cx="6" cy="-4" r="5" fill="#15803d" />
                <text x="16" y="0" fontSize="10.5" fill="#475569">Pass</text>
                <circle cx="62" cy="-4" r="5" fill="#b42318" />
                <text x="72" y="0" fontSize="10.5" fill="#475569">Fail</text>
                <circle cx="112" cy="-4" r="5" fill="#ffffff" stroke="#64748b" strokeWidth="1.4" />
                <text x="122" y="0" fontSize="10.5" fill="#475569">Not Designed</text>
                <circle cx="212" cy="-4" r="5" fill="#ea580c" />
                <text x="222" y="0" fontSize="10.5" fill="#475569">HDUE Hold-Down</text>
              </g>
            </svg>
          </div>

          {/* EDITABLE GRID SPACING & TRIBUTARY TABLES */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            {/* Horizontal Grids (A, B, C...) */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h4 className="section-title" style={{ marginBottom: 0 }}>
                  Horizontal Grids (A, B, C…)
                </h4>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => addAxis('horizontalGrids')}
                >
                  <Plus size={14} /> Add Grid
                </button>
              </div>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Grid</th>
                      <th className="num">Dist. to Next (ft)</th>
                      <th className="num">Trib. Width (ft)</th>
                      <th className="center">Status</th>
                      <th className="num">D/C</th>
                      <th>Tie</th>
                      <th className="center">Design</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {horizSummary.items.map((h, i) => {
                      const isLast = i === horizSummary.items.length - 1;
                      const st = gridStatusByTag.get(h.label.trim().toUpperCase());
                      return (
                        <tr
                          key={h.id}
                          onMouseEnter={() => setHoveredKey(`H-${h.label}`)}
                          onMouseLeave={() => setHoveredKey(null)}
                        >
                          <td style={{ width: 64 }}>
                            <input
                              className="compact-input"
                              style={{ textAlign: 'center', fontWeight: 700 }}
                              value={h.label}
                              onChange={(e) =>
                                updateAxis('horizontalGrids', h.id, {
                                  label: e.target.value.toUpperCase(),
                                })
                              }
                            />
                          </td>
                          <td className="num" style={{ width: 108 }}>
                            {isLast ? (
                              <span style={{ color: 'var(--ink-muted)' }}>—</span>
                            ) : (
                              <input
                                type="number"
                                className="compact-input"
                                value={h.spacingToNextFt}
                                onChange={(e) =>
                                  updateAxis('horizontalGrids', h.id, {
                                    spacingToNextFt: Math.max(0, Number(e.target.value) || 0),
                                  })
                                }
                              />
                            )}
                          </td>
                          <td className="num">
                            <strong>{fmt(h.tributaryWidthFt, 1)}</strong>
                          </td>
                          <td className="center">
                            {st ? (
                              <span className={`status-badge ${st.pass ? 'ok' : 'fail'}`}>
                                {st.pass ? 'PASS' : 'FAIL'}
                              </span>
                            ) : (
                              <span style={{ color: 'var(--ink-muted)', fontSize: '0.75rem' }}>—</span>
                            )}
                          </td>
                          <td className="num" style={{ fontFamily: 'var(--font-mono)', fontSize: '0.78rem' }}>
                            {st ? (
                              <span
                                className={
                                  !Number.isFinite(st.dc) || st.dc > 1
                                    ? 'dc-cell-fail'
                                    : st.dc >= 0.85
                                      ? 'dc-cell-warn'
                                      : 'dc-cell-ok'
                                }
                              >
                                {Number.isFinite(st.dc) ? st.dc.toFixed(2) : '∞'}
                              </span>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td style={{ fontSize: '0.75rem', fontWeight: 600, whiteSpace: 'nowrap', color: st && st.tie !== 'None' ? '#c2410c' : 'var(--ink-muted)' }}>
                            {st ? st.tie : '—'}
                          </td>
                          <td className="center">
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              onClick={() =>
                                onOpenGrid(h.label, 'H', h.tributaryWidthFt, horizSummary.totalSpanFt)
                              }
                            >
                              Design <ArrowRight size={13} />
                            </button>
                          </td>
                          <td className="center">
                            <button
                              type="button"
                              className="btn btn-danger-ghost"
                              disabled={horizSummary.items.length <= 2}
                              onClick={() => deleteAxis('horizontalGrids', h.id)}
                              title="Remove grid"
                            >
                              <Trash2 size={14} />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td>Total</td>
                      <td className="num">{fmt(horizSummary.totalSpanFt, 1)} ft</td>
                      <td className="num">{fmt(horizSummary.totalSpanFt, 1)} ft</td>
                      <td colSpan={5} />
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>

            {/* Vertical Grids (1, 2, 3...) */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h4 className="section-title" style={{ marginBottom: 0 }}>
                  Vertical Grids (1, 2, 3…)
                </h4>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => addAxis('verticalGrids')}
                >
                  <Plus size={14} /> Add Grid
                </button>
              </div>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Grid</th>
                      <th className="num">Dist. to Next (ft)</th>
                      <th className="num">Trib. Width (ft)</th>
                      <th className="center">Status</th>
                      <th className="num">D/C</th>
                      <th>Tie</th>
                      <th className="center">Design</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {vertSummary.items.map((v, i) => {
                      const isLast = i === vertSummary.items.length - 1;
                      const st = gridStatusByTag.get(v.label.trim().toUpperCase());
                      return (
                        <tr
                          key={v.id}
                          onMouseEnter={() => setHoveredKey(`V-${v.label}`)}
                          onMouseLeave={() => setHoveredKey(null)}
                        >
                          <td style={{ width: 64 }}>
                            <input
                              className="compact-input"
                              style={{ textAlign: 'center', fontWeight: 700 }}
                              value={v.label}
                              onChange={(e) =>
                                updateAxis('verticalGrids', v.id, {
                                  label: e.target.value.toUpperCase(),
                                })
                              }
                            />
                          </td>
                          <td className="num" style={{ width: 108 }}>
                            {isLast ? (
                              <span style={{ color: 'var(--ink-muted)' }}>—</span>
                            ) : (
                              <input
                                type="number"
                                className="compact-input"
                                value={v.spacingToNextFt}
                                onChange={(e) =>
                                  updateAxis('verticalGrids', v.id, {
                                    spacingToNextFt: Math.max(0, Number(e.target.value) || 0),
                                  })
                                }
                              />
                            )}
                          </td>
                          <td className="num">
                            <strong>{fmt(v.tributaryWidthFt, 1)}</strong>
                          </td>
                          <td className="center">
                            {st ? (
                              <span className={`status-badge ${st.pass ? 'ok' : 'fail'}`}>
                                {st.pass ? 'PASS' : 'FAIL'}
                              </span>
                            ) : (
                              <span style={{ color: 'var(--ink-muted)', fontSize: '0.75rem' }}>—</span>
                            )}
                          </td>
                          <td className="num" style={{ fontFamily: 'var(--font-mono)', fontSize: '0.78rem' }}>
                            {st ? (
                              <span
                                className={
                                  !Number.isFinite(st.dc) || st.dc > 1
                                    ? 'dc-cell-fail'
                                    : st.dc >= 0.85
                                      ? 'dc-cell-warn'
                                      : 'dc-cell-ok'
                                }
                              >
                                {Number.isFinite(st.dc) ? st.dc.toFixed(2) : '∞'}
                              </span>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td style={{ fontSize: '0.75rem', fontWeight: 600, whiteSpace: 'nowrap', color: st && st.tie !== 'None' ? '#c2410c' : 'var(--ink-muted)' }}>
                            {st ? st.tie : '—'}
                          </td>
                          <td className="center">
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              onClick={() =>
                                onOpenGrid(v.label, 'V', v.tributaryWidthFt, vertSummary.totalSpanFt)
                              }
                            >
                              Design <ArrowRight size={13} />
                            </button>
                          </td>
                          <td className="center">
                            <button
                              type="button"
                              className="btn btn-danger-ghost"
                              disabled={vertSummary.items.length <= 2}
                              onClick={() => deleteAxis('verticalGrids', v.id)}
                              title="Remove grid"
                            >
                              <Trash2 size={14} />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td>Total</td>
                      <td className="num">{fmt(vertSummary.totalSpanFt, 1)} ft</td>
                      <td className="num">{fmt(vertSummary.totalSpanFt, 1)} ft</td>
                      <td colSpan={5} />
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          </div>
        </div>
      </section>

      {showDxfModal && (
        <DxfImportModal
          state={state}
          onClose={() => setShowDxfModal(false)}
          onApply={(res) => {
            onChange(() => res.nextState);
            setShowDxfModal(false);
            setDxfSummary(
              `Imported ${res.importedGridCount} grid line${res.importedGridCount === 1 ? '' : 's'} from DXF — ${res.passingCount} PASS, ${res.failingCount} need review. Click any grid below to verify.`
            );
          }}
        />
      )}
    </div>
  );
}
