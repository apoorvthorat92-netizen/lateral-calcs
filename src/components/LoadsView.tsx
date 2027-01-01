import { Plus, Trash2 } from 'lucide-react';
import {
  DEAD_LOAD_SOURCE_OPTIONS,
  PS30_V110,
  PS30_V115,
} from '../lib/constants';
import type { ComputedDeadLoadRow, SeismicResult, WindResult } from '../lib/calculations';
import { createId } from '../lib/storage';
import type { DeadLoadRow, LateralProjectState } from '../lib/types';

interface LoadsViewProps {
  state: LateralProjectState;
  windResult: WindResult;
  seismicResult: SeismicResult;
  onChange: (updater: (prev: LateralProjectState) => LateralProjectState) => void;
}

const fmt = (n: number, d = 1) =>
  Number.isFinite(n) ? n.toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d }) : '—';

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
        <h4 className="section-title" style={{ marginBottom: 0 }}>{title}</h4>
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
              <th className="num">DL (lb)</th>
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
                      <option key={opt} value={opt}>{opt}</option>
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
                <td className="num"><strong>{fmt(r.deadLoadLb, 0)}</strong></td>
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
              <td className="num" colSpan={2}>{fmt(weightLb, 0)} lb</td>
              <td />
            </tr>
            <tr>
              <td colSpan={4}>{shearLabel}</td>
              <td className="num" colSpan={2}>{fmt(shearLb, 0)} lb</td>
              <td />
            </tr>
            {totalLabel && totalLb !== undefined && (
              <tr>
                <td colSpan={4}>{totalLabel}</td>
                <td className="num" colSpan={2}>{fmt(totalLb, 0)} lb</td>
                <td />
              </tr>
            )}
          </tfoot>
        </table>
      </div>
    </div>
  );
}

export function LoadsView({ state, windResult, seismicResult, onChange }: LoadsViewProps) {
  const { wind, seismic } = state;

  const updateList = (
    key: 'roofLoads' | 'upperFloorLoads' | 'secondFloorLoads',
    fn: (rows: DeadLoadRow[]) => DeadLoadRow[]
  ) => {
    onChange((prev) => ({
      ...prev,
      seismic: { ...prev.seismic, [key]: fn(prev.seismic[key]) },
    }));
  };

  const ps30Table = wind.windSpeedMph <= 110 ? PS30_V110 : PS30_V115;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      {/* Wind Pressure Panel */}
      <section className="panel" aria-labelledby="wind-heading">
        <div className="panel-header">
          <div>
            <h2 id="wind-heading" className="panel-title">
              Wind Pressure Calculation (ASCE 7 MWFRS)
            </h2>
            <p className="field-hint">
              Mirrors the workbook&rsquo;s Wind &amp; Wind Pressure sheets with ASD 0.6W factor and
              ASCE 28.5.4 minimum check.
            </p>
          </div>
          <span className={`status-badge ${windResult.minimumGoverned ? 'info' : 'ok'}`}>
            {windResult.minimumGoverned
              ? `Min Governed (${windResult.minAllowedPsf} psf)`
              : `Calculated (${windResult.designPressurePsf.toFixed(2)} psf)`}
          </span>
        </div>

        <div className="panel-body">
          <div className="kpi-strip">
            <div className="kpi-card">
              <div className="kpi-label">Velocity Pressure qz</div>
              <div className="kpi-value">{fmt(windResult.qzPsf, 2)} psf</div>
              <div className="kpi-sub">Kz={fmt(windResult.kz, 3)} · Ke={fmt(windResult.ke, 3)}</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Ultimate Net P</div>
              <div className="kpi-value">{fmt(windResult.ultimatePressurePsf, 2)} psf</div>
              <div className="kpi-sub">GCpi=±{windResult.gcpi.toFixed(2)} · Cp(L)={windResult.leewardCp.toFixed(2)}</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">ASD (0.6 × P)</div>
              <div className="kpi-value">{fmt(windResult.asdRawPsf, 2)} psf</div>
              <div className="kpi-sub">Min Zone {wind.zone}: {windResult.minAllowedPsf} psf</div>
            </div>
            <div className="kpi-card ok">
              <div className="kpi-label">Design Wind Pressure</div>
              <div className="kpi-value">{fmt(windResult.designPressurePsf, 2)} psf</div>
              <div className="kpi-sub">Applied to all shear walls</div>
            </div>
          </div>

          <div className="grid-4">
            <div className="field-group">
              <label htmlFor="mwfrs-l" className="field-label">Building Length L (ft)</label>
              <input
                id="mwfrs-l"
                type="number"
                className="text-input mono"
                value={wind.lengthFt}
                onChange={(e) =>
                  onChange((p) => ({ ...p, wind: { ...p.wind, lengthFt: Number(e.target.value) || 0 } }))
                }
              />
            </div>
            <div className="field-group">
              <label htmlFor="mwfrs-b" className="field-label">Building Width B (ft)</label>
              <input
                id="mwfrs-b"
                type="number"
                className="text-input mono"
                value={wind.widthFt}
                onChange={(e) =>
                  onChange((p) => ({ ...p, wind: { ...p.wind, widthFt: Number(e.target.value) || 0 } }))
                }
              />
            </div>
            <div className="field-group">
              <label htmlFor="mwfrs-pitch" className="field-label">Roof Pitch (x:12)</label>
              <input
                id="mwfrs-pitch"
                type="number"
                className="text-input mono"
                value={wind.roofPitchX12}
                onChange={(e) =>
                  onChange((p) => ({ ...p, wind: { ...p.wind, roofPitchX12: Number(e.target.value) || 0 } }))
                }
              />
            </div>
            <div className="field-group">
              <label htmlFor="mwfrs-min-mode" className="field-label">Min Pressure Basis</label>
              <select
                id="mwfrs-min-mode"
                className="select-input"
                value={wind.windMinMode ?? 'code_asd'}
                onChange={(e) =>
                  onChange((p) => ({
                    ...p,
                    wind: {
                      ...p.wind,
                      windMinMode: e.target.value as 'code_asd' | 'conservative_16',
                    },
                  }))
                }
              >
                <option value="code_asd">ASCE 7-16 ASD (9.6 / 4.8 psf)</option>
                <option value="conservative_16">Conservative (16 / 8 psf)</option>
              </select>
            </div>
            <div className="field-group">
              <label htmlFor="mwfrs-g" className="field-label">Gust G / Kd</label>
              <div style={{ display: 'flex', gap: 6 }}>
                <input
                  id="mwfrs-g"
                  type="number"
                  step="0.05"
                  className="text-input mono"
                  value={wind.gustFactorG}
                  onChange={(e) =>
                    onChange((p) => ({ ...p, wind: { ...p.wind, gustFactorG: Number(e.target.value) || 0.85 } }))
                  }
                />
                <input
                  type="number"
                  step="0.05"
                  className="text-input mono"
                  value={wind.kd}
                  onChange={(e) =>
                    onChange((p) => ({ ...p, wind: { ...p.wind, kd: Number(e.target.value) || 0.85 } }))
                  }
                />
              </div>
            </div>
          </div>

          <div>
            <h4 className="section-title">
              Reference: ASCE 7-16 Fig. 28.6-1 Ps30 (V = {wind.windSpeedMph <= 110 ? 110 : 115} mph)
            </h4>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th className="num">Roof Angle (°)</th>
                    <th className="num">Zone A (Wall End)</th>
                    <th className="num">Zone B (Roof End)</th>
                    <th className="num">Zone C (Wall Int.)</th>
                    <th className="num">Zone D (Roof Int.)</th>
                  </tr>
                </thead>
                <tbody>
                  {ps30Table.map((row) => (
                    <tr key={row.angle}>
                      <td className="num">{row.angle}°</td>
                      <td className="num">{row.a.toFixed(1)} psf</td>
                      <td className="num">{row.b.toFixed(1)} psf</td>
                      <td className="num">{row.c.toFixed(1)} psf</td>
                      <td className="num">{row.d.toFixed(1)} psf</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>

      {/* Seismic Story Shear Panel */}
      <section className="panel" aria-labelledby="seismic-heading">
        <div className="panel-header">
          <div>
            <h2 id="seismic-heading" className="panel-title">
              Seismic Story Shear Loads ({seismic.stories})
            </h2>
            <p className="field-hint">
              Formula: V = F × Sds × ASD × ρ × W / R &nbsp;|&nbsp; F={seismicResult.heightFactorF},
              Sds={seismic.sds}, ASD={seismic.asdFactor}, ρ={seismic.redundancyRho}, R=
              {seismicResult.responseModR}
            </p>
          </div>
          <span className="data-version-tag">
            Cs,ASD = {(seismicResult.csFactor * 100).toFixed(2)}% W
          </span>
        </div>

        <div className="panel-body">
          <div className="kpi-strip">
            <div className="kpi-card">
              <div className="kpi-label">1st Story Resisted Shear</div>
              <div className="kpi-value">{fmt(seismicResult.storyShearResisted['First Story'], 0)} lb</div>
              <div className="kpi-sub">Cumulative base shear</div>
            </div>
            {seismic.stories !== 'One Story' && (
              <div className="kpi-card">
                <div className="kpi-label">2nd Story Resisted Shear</div>
                <div className="kpi-value">{fmt(seismicResult.storyShearResisted['Second Story'], 0)} lb</div>
                <div className="kpi-sub">Above 2nd floor diaphragm</div>
              </div>
            )}
            {seismic.stories === 'Three Stories' && (
              <div className="kpi-card">
                <div className="kpi-label">3rd Story Resisted Shear</div>
                <div className="kpi-value">{fmt(seismicResult.storyShearResisted['Third Story'], 0)} lb</div>
                <div className="kpi-sub">Roof level shear</div>
              </div>
            )}
            <div className="kpi-card">
              <div className="kpi-label">Seismic Snow Load</div>
              <div className="kpi-value">{fmt(seismicResult.seismicSnowPsf, 1)} psf</div>
              <div className="kpi-sub">
                {Math.round(seismicResult.snowFactor * 100)}% of base if &gt;{' '}
                {seismicResult.snowThresholdPsf} psf ({state.project.asceEdition.replace(/_/g, ' ')}{' '}
                §12.7.2)
              </div>
            </div>
          </div>

          <DeadLoadTable
            title="Roof Level Dead Loads"
            rows={seismicResult.roofRows}
            weightLabel="Roof Weight, Wr"
            weightLb={seismicResult.roofWeightLb}
            shearLabel="Roof Shear, Vr"
            shearLb={seismicResult.roofShearLb}
            onUpdateRow={(id, patch) =>
              updateList('roofLoads', (rows) => rows.map((r) => (r.id === id ? { ...r, ...patch } : r)))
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
                  ? 'Dead Loads to Third Story Diaphragm'
                  : 'Dead Loads to Second Story Diaphragm'
              }
              rows={seismicResult.upperFloorRows}
              weightLabel={seismic.stories === 'Three Stories' ? 'Story Weight, W3' : 'Story Weight, W2'}
              weightLb={seismicResult.upperWeightLb}
              shearLabel={seismic.stories === 'Three Stories' ? 'Story Shear, V3' : 'Story Shear, V2'}
              shearLb={seismicResult.upperShearLb}
              totalLabel={seismic.stories === 'Three Stories' ? 'Vtot = V3 + Vr' : 'Vtot = V2 + Vr'}
              totalLb={seismicResult.upperTotalShearLb}
              onUpdateRow={(id, patch) =>
                updateList('upperFloorLoads', (rows) => rows.map((r) => (r.id === id ? { ...r, ...patch } : r)))
              }
              onAddRow={() =>
                updateList('upperFloorLoads', (rows) => [
                  ...rows,
                  { id: createId('ul'), source: 'Floor Diaphragm', lengthFt: 0, widthFt: 0 },
                ])
              }
              onDeleteRow={(id) => updateList('upperFloorLoads', (rows) => rows.filter((r) => r.id !== id))}
            />
          )}

          {seismic.stories === 'Three Stories' && (
            <DeadLoadTable
              title="Dead Loads to Second Story Diaphragm"
              rows={seismicResult.secondFloorRows}
              weightLabel="Story Weight, W2"
              weightLb={seismicResult.secondWeightLb}
              shearLabel="Story Shear, V2"
              shearLb={seismicResult.secondShearLb}
              totalLabel="Vtot = V3 + V2 + Vr"
              totalLb={seismicResult.secondTotalShearLb}
              onUpdateRow={(id, patch) =>
                updateList('secondFloorLoads', (rows) => rows.map((r) => (r.id === id ? { ...r, ...patch } : r)))
              }
              onAddRow={() =>
                updateList('secondFloorLoads', (rows) => [
                  ...rows,
                  { id: createId('sl'), source: 'Floor Diaphragm', lengthFt: 0, widthFt: 0 },
                ])
              }
              onDeleteRow={(id) => updateList('secondFloorLoads', (rows) => rows.filter((r) => r.id !== id))}
            />
          )}
        </div>
      </section>
    </div>
  );
}
