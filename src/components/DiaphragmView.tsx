import { useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Compass, Layers } from 'lucide-react';
import { DIAPHRAGM_OPTIONS, STORY_LEVEL_OPTIONS } from '../lib/constants';
import {
  calcDiaphragm,
  calcGridLine,
  type SeismicResult,
  type ShearCapacityTableResult,
  type WindResult,
} from '../lib/calculations';
import type { LateralProjectState, StoryLevel } from '../lib/types';

interface DiaphragmViewProps {
  state: LateralProjectState;
  windResult: WindResult;
  seismicResult: SeismicResult;
  caps: ShearCapacityTableResult;
  onBack?: () => void;
  onNext?: () => void;
}

const fmt = (n: number, d = 0) =>
  Number.isFinite(n)
    ? n.toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d })
    : '—';

export function DiaphragmView({
  state,
  windResult,
  seismicResult,
  caps,
  onBack,
  onNext,
}: DiaphragmViewProps) {
  const availableLevels: StoryLevel[] = STORY_LEVEL_OPTIONS.filter((lvl) => {
    if (lvl === 'First Story') return true;
    if (lvl === 'Second Story') return state.seismic.stories !== 'One Story';
    return state.seismic.stories === 'Three Stories';
  });

  const [activeLevel, setActiveLevel] = useState<StoryLevel>(availableLevels[0] ?? 'First Story');
  const [storyHeightFt, setStoryHeightFt] = useState<number>(10);
  const [scheduleOverride, setScheduleOverride] = useState<string>('');

  const gridSummary = useMemo(
    () =>
      state.gridLines.map((gl) => {
        const r = calcGridLine(
          gl,
          windResult.designPressurePsf,
          seismicResult,
          caps,
          state.seismic.sds,
          state.seismic.sdc,
          state.project.sdpwsEdition,
          state.project.asceEdition,
          state.project.buildingCode
        );
        return {
          name: gl.name,
          story: gl.story,
          windForceLb: r.windForceLb,
          seismicForceLb: r.seismicForceLb,
          windCapLb: r.windCapacityLb,
          seismicCapLb: r.seismicCapacityLb,
        };
      }),
    [
      state.gridLines,
      windResult.designPressurePsf,
      seismicResult,
      caps,
      state.seismic.sds,
      state.seismic.sdc,
      state.project.sdpwsEdition,
      state.project.asceEdition,
      state.project.buildingCode,
    ]
  );

  const result = useMemo(
    () =>
      calcDiaphragm({
        story: activeLevel,
        lengthFt: state.wind.lengthFt,
        widthFt: state.wind.widthFt,
        storyHeightFt,
        windPressurePsf: windResult.designPressurePsf,
        seismicStoryShearLb: seismicResult.storyShearResisted[activeLevel] ?? 0,
        sgFactor: caps.sgFactor,
        windAsdFactor: state.shearConfig.windAsdFactor,
        seismicAsdFactor: state.shearConfig.seismicAsdFactor,
        scheduleIdOverride: scheduleOverride || null,
        gridLines: gridSummary,
      }),
    [
      activeLevel,
      state.wind.lengthFt,
      state.wind.widthFt,
      storyHeightFt,
      windResult.designPressurePsf,
      seismicResult.storyShearResisted,
      caps.sgFactor,
      state.shearConfig.windAsdFactor,
      state.shearConfig.seismicAsdFactor,
      scheduleOverride,
      gridSummary,
    ]
  );

  const directions = [result.transverse, result.longitudinal];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      <section className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">Diaphragm, Chords &amp; Collectors</h2>
            <p className="field-hint">
              Flexible wood diaphragm check (AWC SDPWS Table 4.2A/4.2C) auto-linked to your building
              dimensions ({fmt(state.wind.lengthFt, 1)}′ × {fmt(state.wind.widthFt, 1)}′), wind pressure,
              and seismic story shear.
            </p>
          </div>
          <span className="status-badge info">ASD · Flexible</span>
        </div>

        <div className="panel-body">
          {/* Level Tabs */}
          <div className="level-tabs" role="tablist" aria-label="Story levels">
            {availableLevels.map((lvl) => (
              <button
                key={lvl}
                type="button"
                role="tab"
                aria-selected={activeLevel === lvl}
                className={`level-tab ${activeLevel === lvl ? 'active' : ''}`}
                onClick={() => setActiveLevel(lvl)}
              >
                <span>{lvl}</span>
              </button>
            ))}
          </div>

          <div className="grid-3" style={{ maxWidth: 680 }}>
            <div className="field-group">
              <label htmlFor="diaph-h" className="field-label">
                Diaphragm Trib. Height (ft)
              </label>
              <input
                id="diaph-h"
                type="number"
                min={4}
                step={0.5}
                className="text-input mono"
                value={storyHeightFt}
                onChange={(e) => setStoryHeightFt(Math.max(4, Number(e.target.value) || 10))}
              />
            </div>
            <div className="field-group" style={{ gridColumn: 'span 2' }}>
              <label htmlFor="diaph-sched" className="field-label">
                Diaphragm Sheathing &amp; Nailing
              </label>
              <select
                id="diaph-sched"
                className="select-input"
                value={scheduleOverride}
                onChange={(e) => setScheduleOverride(e.target.value)}
              >
                <option value="">Auto-select lightest passing schedule</option>
                {DIAPHRAGM_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Transverse & Longitudinal Checks */}
          <div className="grid-2">
            {directions.map((d) => (
              <div key={d.direction} className="wall-card">
                <div className="wall-card-head">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Compass size={16} style={{ color: '#0284c7' }} />
                    <strong style={{ fontSize: '0.95rem' }}>{d.direction}</strong>
                    <span className="data-version-tag">{d.governingSource} gov.</span>
                  </div>
                  <span className={`status-badge ${d.pass ? 'ok' : 'fail'}`}>
                    {d.pass ? 'PASS' : 'FAIL'} · D/C {Number.isFinite(d.dcRatio) ? d.dcRatio.toFixed(2) : '∞'}
                  </span>
                </div>

                <div className="kpi-strip">
                  <div className="kpi-card">
                    <div className="kpi-label">Governing Force (V)</div>
                    <div className="kpi-value">{fmt(d.governingForceLb, 0)} lb</div>
                    <div className="kpi-sub">
                      Wind {fmt(d.windForceLb, 0)} / Seis {fmt(d.seismicForceLb, 0)} lb
                    </div>
                  </div>
                  <div className={`kpi-card ${d.shearPass ? 'ok' : 'fail'}`}>
                    <div className="kpi-label">Unit Shear (v)</div>
                    <div className="kpi-value">{fmt(d.unitShearPlf, 1)} plf</div>
                    <div className="kpi-sub">Allow: {fmt(d.allowablePlf, 1)} plf</div>
                  </div>
                  <div className="kpi-card">
                    <div className="kpi-label">Chord Force (T = C)</div>
                    <div className="kpi-value">{fmt(d.chordForceLb, 0)} lb</div>
                    <div className="kpi-sub">
                      Span {fmt(d.spanLFt, 0)}′ / Depth {fmt(d.depthBFt, 0)}′
                    </div>
                  </div>
                </div>

                <div className="dc-bar" aria-hidden="true">
                  <div
                    className={`dc-bar-fill ${d.dcRatio > 1 ? 'fail' : d.dcRatio >= 0.85 ? 'warn' : 'ok'}`}
                    style={{ width: `${Math.min(100, Math.max(0, Number.isFinite(d.dcRatio) ? d.dcRatio * 100 : 100))}%` }}
                  />
                </div>

                <div className="wall-card-metrics">
                  <span className="wall-metric">
                    Schedule: <strong>{d.scheduleLabel}</strong>
                  </span>
                  <span className="wall-metric">
                    Aspect L/B:{' '}
                    <strong style={!d.aspectPass ? { color: 'var(--danger)' } : undefined}>
                      {d.aspectRatio.toFixed(2)}:1 {d.aspectPass ? '(OK)' : '(Exceeds limit)'}
                    </strong>
                  </span>
                </div>
              </div>
            ))}
          </div>

          {/* Collector / Drag-Strut Check per Grid Line */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Layers size={16} style={{ color: 'var(--ink-secondary)' }} />
              <h3 className="section-title" style={{ marginBottom: 0 }}>
                Collector / Drag-Strut Check — {activeLevel}
              </h3>
            </div>
            {result.collectors.length === 0 ? (
              <p className="field-hint" style={{ margin: 0 }}>
                No grid lines defined on {activeLevel} yet.
              </p>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Grid Line</th>
                      <th className="num">Delivered Shear (lb)</th>
                      <th className="num">Wall Capacity (lb)</th>
                      <th className="num">Shortfall / Drag (lb)</th>
                      <th className="center">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.collectors.map((c) => {
                      const ok = c.collectorForceLb === 0;
                      return (
                        <tr key={c.gridName}>
                          <td><strong>{c.gridName}</strong></td>
                          <td className="num">{fmt(c.deliveredShearLb, 0)}</td>
                          <td className="num">{fmt(c.wallCapacityLb, 0)}</td>
                          <td className="num" style={!ok ? { color: 'var(--danger)', fontWeight: 700 } : undefined}>
                            {fmt(c.collectorForceLb, 0)}
                          </td>
                          <td className="center">
                            <span className={`status-badge ${ok ? 'ok' : 'fail'}`}>
                              {ok ? 'OK' : 'CHECK DRAG'}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            <p className="field-hint" style={{ margin: 0 }}>
              Note: Simple-span flexible diaphragm check assumes continuous top-plate chord splices (verify
              strap/nailing for chord force <em>T = C</em>) and Case 1 nailing layout. Verify opening cutouts and
              cantilevers separately.
            </p>
          </div>
        </div>
      </section>

      <div className="step-footer no-print">
        {onBack ? (
          <button type="button" className="btn btn-secondary" onClick={onBack}>
            <ArrowLeft size={14} /> Back to Shear Walls
          </button>
        ) : <span />}
        {onNext && (
          <button type="button" className="btn btn-primary" onClick={onNext}>
            Next: Shear Capacities <ArrowRight size={14} />
          </button>
        )}
      </div>
    </div>
  );
}
