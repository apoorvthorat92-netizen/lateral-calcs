import { useState } from 'react';
import { ArrowLeft, ArrowRight, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { DEAD_LOAD_SOURCE_OPTIONS } from '../lib/constants';
import {
  computeAxisTributaries,
  type ComputedDeadLoadRow,
  type SeismicResult,
  type WindResult,
} from '../lib/calculations';
import { createId } from '../lib/storage';
import type { DeadLoadRow, LateralProjectState } from '../lib/types';

const UI_PREF_ADV_WIND = 'lateral-calcs-adv-wind-open';

interface LoadsViewProps {
  state: LateralProjectState;
  windResult: WindResult;
  seismicResult: SeismicResult;
  onChange: (updater: (prev: LateralProjectState) => LateralProjectState) => void;
  onEditSetup?: () => void;
  onNext?: () => void;
}

const fmt = (n: number, d = 1) =>
  Number.isFinite(n)
    ? n.toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d })
    : '—';

interface DeadLoadTableProps {
  title: string;
  rows: ComputedDeadLoadRow[];
  weightLabel: string;
  weightLb: number;
  shearLabel: string;
  shearLb: number;
  totalLabel?: string;
  totalLb?: number;
  onUpdateRow: (id: string, patch: Partial<DeadLoadRow>) => void;
  onAddRow: () => void;
  onDeleteRow: (id: string) => void;
}

function DeadLoadTable({
  title,
  rows,
  weightLabel,
  weightLb,
  shearLabel,
  shearLb,
  totalLabel,
  totalLb,
  onUpdateRow,
  onAddRow,
  onDeleteRow,
}: DeadLoadTableProps) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h4 className="section-title" style={{ marginBottom: 0 }}>
          {title}
        </h4>
        <button type="button" className="btn btn-secondary btn-sm" onClick={onAddRow}>
          <Plus size={14} /> Add Load Source
        </button>
      </div>
      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Load Source</th>
              <th className="num">L (ft)</th>
              <th className="num">W (ft)</th>
              <th className="num">Unit (psf)</th>
              <th className="num">Area (ft²)</th>
              <th className="num">Weight (lb)</th>
              <th className="center" style={{ width: 44 }} />
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>
                  <select
                    className="compact-select"
                    value={r.source}
                    onChange={(e) => onUpdateRow(r.id, { source: e.target.value })}
                  >
                    {DEAD_LOAD_SOURCE_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="num" style={{ width: 96 }}>
                  <input
                    type="number"
                    className="compact-input"
                    value={r.lengthFt}
                    onChange={(e) => onUpdateRow(r.id, { lengthFt: Number(e.target.value) || 0 })}
                  />
                </td>
                <td className="num" style={{ width: 96 }}>
                  <input
                    type="number"
                    className="compact-input"
                    value={r.widthFt}
                    onChange={(e) => onUpdateRow(r.id, { widthFt: Number(e.target.value) || 0 })}
                  />
                </td>
                <td className="num">{fmt(r.unitPsf, 1)}</td>
                <td className="num">{fmt(r.areaSqFt, 1)}</td>
                <td className="num">
                  <strong>{fmt(r.deadLoadLb, 0)}</strong>
                </td>
                <td className="center">
                  <button
                    type="button"
                    className="btn btn-danger-ghost"
                    onClick={() => onDeleteRow(r.id)}
                    title="Remove row"
                  >
                    <Trash2 size={14} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={4}>{weightLabel}</td>
              <td className="num" colSpan={2}>
                {fmt(weightLb, 0)} lb
              </td>
              <td />
            </tr>
            <tr>
              <td colSpan={4}>{shearLabel}</td>
              <td className="num" colSpan={2}>
                {fmt(shearLb, 0)} lb
              </td>
              <td />
            </tr>
            {totalLabel && totalLb !== undefined && (
              <tr>
                <td colSpan={4}>{totalLabel}</td>
                <td className="num" colSpan={2}>
                  {fmt(totalLb, 0)} lb
                </td>
                <td />
              </tr>
            )}
          </tfoot>
        </table>
      </div>
    </div>
  );
}

export function LoadsView({
  state,
  windResult,
  seismicResult,
  onChange,
  onEditSetup,
  onNext,
}: LoadsViewProps) {
  const { wind, seismic } = state;
  const [advWindOpen, setAdvWindOpen] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(UI_PREF_ADV_WIND) === '1';
    } catch {
      return false;
    }
  });

  const gridLenFt = computeAxisTributaries(state.gridPlan.verticalGrids).totalSpanFt;
  const gridWidFt = computeAxisTributaries(state.gridPlan.horizontalGrids).totalSpanFt;
  const dimsOutOfSync =
    (gridLenFt > 0 && Math.abs(gridLenFt - wind.lengthFt) > 0.1) ||
    (gridWidFt > 0 && Math.abs(gridWidFt - wind.widthFt) > 0.1);

  const fillDeadLoadsFromDims = () => {
    const L = Math.max(0, wind.lengthFt);
    const W = Math.max(0, wind.widthFt);
    const perim = 2 * (L + W);
    const mapRows = (rows: DeadLoadRow[]) =>
      rows.map((r) => {
        if (r.source === 'Roof' || r.source === 'Roof - Snow' || r.source === 'Floor Diaphragm') {
          return { ...r, lengthFt: L, widthFt: W };
        }
        if (r.source === 'Exterior Walls') {
          return { ...r, lengthFt: perim };
        }
        return r;
      });
    onChange((prev) => ({
      ...prev,
      seismic: {
        ...prev.seismic,
        roofLoads: mapRows(prev.seismic.roofLoads),
        upperFloorLoads: mapRows(prev.seismic.upperFloorLoads),
        secondFloorLoads: mapRows(prev.seismic.secondFloorLoads),
      },
    }));
  };

  const updateList = (
    key: 'roofLoads' | 'upperFloorLoads' | 'secondFloorLoads',
    fn: (rows: DeadLoadRow[]) => DeadLoadRow[]
  ) => {
    onChange((prev) => ({
      ...prev,
      seismic: { ...prev.seismic, [key]: fn(prev.seismic[key]) },
    }));
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      {/* Read-only Project Setup Summary Bar */}
      <div className="summary-bar" aria-label="Active setup parameters">
        <div className="summary-bar-items">
          <span className="summary-bar-item">
            V: <strong>{wind.windSpeedMph} mph</strong>
          </span>
          <span className="summary-bar-item">
            Exp: <strong>{wind.exposure}</strong>
          </span>
          <span className="summary-bar-item">
            H: <strong>{wind.heightFt} ft</strong>
          </span>
          <span className="summary-bar-item">
            Zone: <strong>{wind.zone}</strong>
          </span>
          <span className="summary-bar-item">
            Sds: <strong>{seismic.sds}g</strong>
          </span>
          <span className="summary-bar-item">
            SDC: <strong>{seismic.sdc}</strong>
          </span>
        </div>
        {onEditSetup && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={onEditSetup}>
            Edit in Project Setup <ArrowRight size={13} />
          </button>
        )}
      </div>

      {/* Wind Pressure Panel */}
      <section className="panel" aria-labelledby="wind-heading">
        <div className="panel-header">
          <div>
            <h2 id="wind-heading" className="panel-title">
              Wind Pressure
            </h2>
          </div>
          <span className={`status-badge ${windResult.minimumGoverned ? 'info' : 'ok'}`}>
            {windResult.minimumGoverned
              ? `Min (${windResult.minAllowedPsf} psf)`
              : `${windResult.designPressurePsf.toFixed(1)} psf`}
          </span>
        </div>

        <div className="panel-body">
          <div className="kpi-strip">
            <div className="kpi-card ok">
              <div className="kpi-label">Design Wind Pressure</div>
              <div className="kpi-value">{fmt(windResult.designPressurePsf, 2)} psf</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Calculated ASD Pressure</div>
              <div className="kpi-value">{fmt(windResult.asdRawPsf, 2)} psf</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Minimum Applied</div>
              <div className="kpi-value">{fmt(windResult.minAllowedPsf, 1)} psf</div>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="grid-3">
              <div className="field-group">
                <label htmlFor="mwfrs-l" className="field-label">
                  Building Length (ft)
                </label>
                <input
                  id="mwfrs-l"
                  type="number"
                  className="text-input mono"
                  value={wind.lengthFt}
                  onChange={(e) =>
                    onChange((p) => ({
                      ...p,
                      wind: { ...p.wind, lengthFt: Number(e.target.value) || 0 },
                    }))
                  }
                />
              </div>
              <div className="field-group">
                <label htmlFor="mwfrs-b" className="field-label">
                  Building Width (ft)
                </label>
                <input
                  id="mwfrs-b"
                  type="number"
                  className="text-input mono"
                  value={wind.widthFt}
                  onChange={(e) =>
                    onChange((p) => ({
                      ...p,
                      wind: { ...p.wind, widthFt: Number(e.target.value) || 0 },
                    }))
                  }
                />
              </div>
              <div className="field-group">
                <label htmlFor="mwfrs-pitch" className="field-label">
                  Roof Pitch (x:12)
                </label>
                <input
                  id="mwfrs-pitch"
                  type="number"
                  className="text-input mono"
                  value={wind.roofPitchX12}
                  onChange={(e) =>
                    onChange((p) => ({
                      ...p,
                      wind: { ...p.wind, roofPitchX12: Number(e.target.value) || 0 },
                    }))
                  }
                />
              </div>
            </div>

            {dimsOutOfSync && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.76rem', color: 'var(--ink-secondary)' }}>
                <span>
                  Grid Plan total is <strong>{fmt(gridLenFt, 1)}′ × {fmt(gridWidFt, 1)}′</strong>.
                </span>
                <button
                  type="button"
                  className="inline-sync-link"
                  onClick={() =>
                    onChange((p) => ({
                      ...p,
                      wind: {
                        ...p.wind,
                        lengthFt: Number(gridLenFt.toFixed(2)),
                        widthFt: Number(gridWidFt.toFixed(2)),
                      },
                    }))
                  }
                >
                  <RefreshCw size={12} /> Sync from Grid Plan
                </button>
              </div>
            )}

            <details
              className="advanced-details"
              open={advWindOpen}
              onToggle={(e) => {
                const isOpen = (e.currentTarget as HTMLDetailsElement).open;
                setAdvWindOpen(isOpen);
                try {
                  window.localStorage.setItem(UI_PREF_ADV_WIND, isOpen ? '1' : '0');
                } catch {
                  // ignore
                }
              }}
            >
              <summary>Advanced Wind Settings (defaults: G = 0.85, Kd = 0.85)</summary>
              <div className="grid-2" style={{ maxWidth: 420 }}>
                <div className="field-group">
                  <label htmlFor="mwfrs-g" className="field-label">
                    Gust Factor (G)
                  </label>
                  <input
                    id="mwfrs-g"
                    type="number"
                    step="0.05"
                    className="text-input mono"
                    value={wind.gustFactorG}
                    onChange={(e) =>
                      onChange((p) => ({
                        ...p,
                        wind: { ...p.wind, gustFactorG: Number(e.target.value) || 0.85 },
                      }))
                    }
                  />
                </div>
                <div className="field-group">
                  <label htmlFor="mwfrs-kd" className="field-label">
                    Directionality Factor (Kd)
                  </label>
                  <input
                    id="mwfrs-kd"
                    type="number"
                    step="0.05"
                    className="text-input mono"
                    value={wind.kd}
                    onChange={(e) =>
                      onChange((p) => ({
                        ...p,
                        wind: { ...p.wind, kd: Number(e.target.value) || 0.85 },
                      }))
                    }
                  />
                </div>
              </div>
            </details>
          </div>
        </div>
      </section>

      {/* Seismic Story Shear Panel */}
      <section className="panel" aria-labelledby="seismic-heading">
        <div className="panel-header">
          <div>
            <h2 id="seismic-heading" className="panel-title">
              Seismic Story Shear ({seismic.stories})
            </h2>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={fillDeadLoadsFromDims}
            title="Updates Roof, Roof-Snow, and Floor rows to Building L × W and Exterior Walls to perimeter 2(L + W)"
          >
            <RefreshCw size={13} />
            Fill from {fmt(wind.lengthFt, 0)}′ × {fmt(wind.widthFt, 0)}′
          </button>
        </div>

        <div className="panel-body">
          <div className="kpi-strip">
            <div className="kpi-card ok">
              <div className="kpi-label">1st Story Shear</div>
              <div className="kpi-value">
                {fmt(seismicResult.storyShearResisted['First Story'], 0)} lb
              </div>
            </div>
            {seismic.stories !== 'One Story' && (
              <div className="kpi-card">
                <div className="kpi-label">2nd Story Shear</div>
                <div className="kpi-value">
                  {fmt(seismicResult.storyShearResisted['Second Story'], 0)} lb
                </div>
              </div>
            )}
            {seismic.stories === 'Three Stories' && (
              <div className="kpi-card">
                <div className="kpi-label">3rd Story Shear</div>
                <div className="kpi-value">
                  {fmt(seismicResult.storyShearResisted['Third Story'], 0)} lb
                </div>
              </div>
            )}
            <div className="kpi-card">
              <div className="kpi-label">Seismic Snow Load</div>
              <div className="kpi-value">{fmt(seismicResult.seismicSnowPsf, 1)} psf</div>
            </div>
          </div>

          <DeadLoadTable
            title="Roof Level Dead Loads"
            rows={seismicResult.roofRows}
            weightLabel="Roof Weight"
            weightLb={seismicResult.roofWeightLb}
            shearLabel="Roof Shear"
            shearLb={seismicResult.roofShearLb}
            onUpdateRow={(id, patch) =>
              updateList('roofLoads', (rows) =>
                rows.map((r) => (r.id === id ? { ...r, ...patch } : r))
              )
            }
            onAddRow={() =>
              updateList('roofLoads', (rows) => [
                ...rows,
                { id: createId('rl'), source: 'Roof', lengthFt: 0, widthFt: 0 },
              ])
            }
            onDeleteRow={(id) => updateList('roofLoads', (rows) => rows.filter((r) => r.id !== id))}
          />

          {seismic.stories !== 'One Story' && (
            <DeadLoadTable
              title={
                seismic.stories === 'Three Stories'
                  ? 'Third Story Diaphragm Dead Loads'
                  : 'Second Story Diaphragm Dead Loads'
              }
              rows={seismicResult.upperFloorRows}
              weightLabel="Story Weight"
              weightLb={seismicResult.upperWeightLb}
              shearLabel="Story Shear"
              shearLb={seismicResult.upperShearLb}
              totalLabel="Cumulative Shear"
              totalLb={seismicResult.upperTotalShearLb}
              onUpdateRow={(id, patch) =>
                updateList('upperFloorLoads', (rows) =>
                  rows.map((r) => (r.id === id ? { ...r, ...patch } : r))
                )
              }
              onAddRow={() =>
                updateList('upperFloorLoads', (rows) => [
                  ...rows,
                  { id: createId('ul'), source: 'Floor Diaphragm', lengthFt: 0, widthFt: 0 },
                ])
              }
              onDeleteRow={(id) =>
                updateList('upperFloorLoads', (rows) => rows.filter((r) => r.id !== id))
              }
            />
          )}

          {seismic.stories === 'Three Stories' && (
            <DeadLoadTable
              title="Second Story Diaphragm Dead Loads"
              rows={seismicResult.secondFloorRows}
              weightLabel="Story Weight"
              weightLb={seismicResult.secondWeightLb}
              shearLabel="Story Shear"
              shearLb={seismicResult.secondShearLb}
              totalLabel="Total Base Shear"
              totalLb={seismicResult.secondTotalShearLb}
              onUpdateRow={(id, patch) =>
                updateList('secondFloorLoads', (rows) =>
                  rows.map((r) => (r.id === id ? { ...r, ...patch } : r))
                )
              }
              onAddRow={() =>
                updateList('secondFloorLoads', (rows) => [
                  ...rows,
                  { id: createId('sl'), source: 'Floor Diaphragm', lengthFt: 0, widthFt: 0 },
                ])
              }
              onDeleteRow={(id) =>
                updateList('secondFloorLoads', (rows) => rows.filter((r) => r.id !== id))
              }
            />
          )}
        </div>
      </section>

      <div className="step-footer no-print">
        {onEditSetup ? (
          <button type="button" className="btn btn-secondary" onClick={onEditSetup}>
            <ArrowLeft size={14} /> Back to Setup
          </button>
        ) : <span />}
        {onNext && (
          <button type="button" className="btn btn-primary" onClick={onNext}>
            Next: Shear Walls <ArrowRight size={14} />
          </button>
        )}
      </div>
    </div>
  );
}
