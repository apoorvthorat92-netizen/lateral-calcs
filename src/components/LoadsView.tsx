import { useState } from 'react';
import { ArrowLeft, ArrowRight, Compass, Layers, Plus, RefreshCw, Trash2, Wind } from 'lucide-react';
import {
  DEAD_LOAD_SOURCE_OPTIONS,
  ENCLOSURE_OPTIONS,
  EXPOSURE_INFO,
  EXPOSURE_OPTIONS,
  RISK_CATEGORIES,
  RISK_INFO,
  SDC_OPTIONS,
  SHEAR_WALL_SYSTEM_OPTIONS,
  SHEAR_WALL_SYSTEM_R,
  SOIL_OPTIONS,
  SPECIFIC_GRAVITY_PRESETS,
  STORY_OPTIONS,
  ZONE_INFO,
  ZONE_OPTIONS,
} from '../lib/constants';
import {
  computeAxisTributaries,
  type ComputedDeadLoadRow,
  type SeismicResult,
  type WindResult,
} from '../lib/calculations';
import { createId } from '../lib/storage';
import type {
  DeadLoadRow,
  EnclosureClass,
  HorizontalZone,
  LateralProjectState,
  RiskCategory,
  SeismicDesignCategory,
  ShearWallSystemType,
  SoilType,
  StoryCount,
  WindExposure,
} from '../lib/types';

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
  const { wind, seismic, shearConfig } = state;
  const [criteriaOpen, setCriteriaOpen] = useState<boolean>(true);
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
      {/* Editable Lateral Design Criteria (moved from Project Setup) */}
      <section className="panel" aria-label="Lateral design inputs">
        <div className="panel-header" style={{ cursor: 'pointer' }} onClick={() => setCriteriaOpen((v) => !v)}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
            <h2 className="panel-title">Lateral Design Inputs</h2>
            <div className="summary-bar-items" style={{ fontSize: '0.78rem' }}>
              <span className="summary-bar-item">V: <strong>{wind.windSpeedMph} mph</strong></span>
              <span className="summary-bar-item">Exp: <strong>{wind.exposure}</strong></span>
              <span className="summary-bar-item">Sds: <strong>{seismic.sds}g</strong></span>
              <span className="summary-bar-item">SDC: <strong>{seismic.sdc}</strong></span>
              <span className="summary-bar-item">G: <strong>{shearConfig.specificGravity}</strong></span>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={(e) => {
              e.stopPropagation();
              setCriteriaOpen((v) => !v);
            }}
          >
            {criteriaOpen ? 'Hide Inputs ▲' : 'Edit Inputs ▼'}
          </button>
        </div>

        {criteriaOpen && (
          <div className="panel-body">
            {/* Wind Inputs */}
            <div>
              <h3 className="section-title" style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                <Wind size={15} /> Wind Inputs
              </h3>
              <div className="grid-4">
                <div className="field-group">
                  <label htmlFor="wind-v" className="field-label">Wind Speed, V (mph)</label>
                  <input
                    id="wind-v"
                    type="number"
                    className="text-input mono"
                    value={wind.windSpeedMph}
                    onChange={(e) =>
                      onChange((p) => ({
                        ...p,
                        wind: { ...p.wind, windSpeedMph: Number(e.target.value) || 0 },
                      }))
                    }
                  />
                </div>
                <div className="field-group">
                  <label htmlFor="wind-h" className="field-label">Mean Roof Height, H (ft)</label>
                  <input
                    id="wind-h"
                    type="number"
                    className="text-input mono"
                    value={wind.heightFt}
                    onChange={(e) =>
                      onChange((p) => ({
                        ...p,
                        wind: { ...p.wind, heightFt: Number(e.target.value) || 0 },
                      }))
                    }
                  />
                </div>
                <div className="field-group">
                  <label htmlFor="wind-elev" className="field-label">Ground Elevation (ft)</label>
                  <input
                    id="wind-elev"
                    type="number"
                    className="text-input mono"
                    value={wind.groundElevationFt}
                    onChange={(e) =>
                      onChange((p) => ({
                        ...p,
                        wind: { ...p.wind, groundElevationFt: Number(e.target.value) || 0 },
                      }))
                    }
                  />
                </div>
                <div className="field-group">
                  <label htmlFor="wind-kzt" className="field-label">
                    <span className="hint-term" title="Accounts for wind speed-up over hills or escarpments (1.0 on flat terrain)">
                      Topographic Factor, Kzt
                    </span>
                  </label>
                  <input
                    id="wind-kzt"
                    type="number"
                    step="0.05"
                    className="text-input mono"
                    value={wind.kzt}
                    onChange={(e) =>
                      onChange((p) => ({
                        ...p,
                        wind: { ...p.wind, kzt: Number(e.target.value) || 1 },
                      }))
                    }
                  />
                </div>
                <div className="field-group">
                  <label htmlFor="wind-exp" className="field-label">Exposure Category</label>
                  <select
                    id="wind-exp"
                    className="select-input"
                    value={wind.exposure}
                    onChange={(e) =>
                      onChange((p) => ({
                        ...p,
                        wind: { ...p.wind, exposure: e.target.value as WindExposure },
                      }))
                    }
                  >
                    {EXPOSURE_OPTIONS.map((exp) => (
                      <option key={exp} value={exp}>
                        Exposure {exp} — {EXPOSURE_INFO[exp].label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field-group">
                  <label htmlFor="wind-enc" className="field-label">Enclosure Classification</label>
                  <select
                    id="wind-enc"
                    className="select-input"
                    value={wind.enclosure}
                    onChange={(e) =>
                      onChange((p) => ({
                        ...p,
                        wind: { ...p.wind, enclosure: e.target.value as EnclosureClass },
                      }))
                    }
                  >
                    {ENCLOSURE_OPTIONS.map((enc) => (
                      <option key={enc} value={enc}>{enc}</option>
                    ))}
                  </select>
                </div>
                <div className="field-group">
                  <label htmlFor="wind-zone" className="field-label">Horizontal Pressure Zone</label>
                  <select
                    id="wind-zone"
                    className="select-input"
                    value={wind.zone}
                    onChange={(e) =>
                      onChange((p) => ({
                        ...p,
                        wind: { ...p.wind, zone: e.target.value as HorizontalZone },
                      }))
                    }
                  >
                    {ZONE_OPTIONS.map((z) => (
                      <option key={z} value={z}>
                        Zone {z} — {ZONE_INFO[z].label} (min {ZONE_INFO[z].minPsf} psf)
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field-group">
                  <label htmlFor="wind-risk" className="field-label">Risk Category</label>
                  <select
                    id="wind-risk"
                    className="select-input"
                    value={wind.riskCategory}
                    onChange={(e) =>
                      onChange((p) => ({
                        ...p,
                        wind: { ...p.wind, riskCategory: e.target.value as RiskCategory },
                      }))
                    }
                  >
                    {RISK_CATEGORIES.map((r) => (
                      <option key={r} value={r}>{r} — {RISK_INFO[r]}</option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            <div className="divider" />

            {/* Seismic Inputs */}
            <div>
              <h3 className="section-title" style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                <Compass size={15} /> Seismic Design Inputs
              </h3>
              <div className="grid-4">
                <div className="field-group">
                  <label htmlFor="seis-sdc" className="field-label">Seismic Design Category</label>
                  <select
                    id="seis-sdc"
                    className="select-input"
                    value={seismic.sdc}
                    onChange={(e) =>
                      onChange((p) => ({
                        ...p,
                        seismic: { ...p.seismic, sdc: e.target.value as SeismicDesignCategory },
                      }))
                    }
                  >
                    {SDC_OPTIONS.map((s) => (
                      <option key={s} value={s}>SDC {s}</option>
                    ))}
                  </select>
                </div>
                <div className="field-group">
                  <label htmlFor="seis-stories" className="field-label">Number of Stories</label>
                  <select
                    id="seis-stories"
                    className="select-input"
                    value={seismic.stories}
                    onChange={(e) =>
                      onChange((p) => ({
                        ...p,
                        seismic: { ...p.seismic, stories: e.target.value as StoryCount },
                      }))
                    }
                  >
                    {STORY_OPTIONS.map((st) => (
                      <option key={st} value={st}>{st}</option>
                    ))}
                  </select>
                </div>
                <div className="field-group">
                  <label htmlFor="seis-sds" className="field-label">
                    <span className="hint-term" title="Design short-period spectral acceleration from the ASCE 7 Hazard Tool (in g)">
                      Sds (g)
                    </span>
                  </label>
                  <input
                    id="seis-sds"
                    type="number"
                    step="0.01"
                    className="text-input mono"
                    value={seismic.sds}
                    onChange={(e) =>
                      onChange((p) => ({
                        ...p,
                        seismic: { ...p.seismic, sds: Number(e.target.value) || 0 },
                      }))
                    }
                  />
                </div>
                <div className="field-group">
                  <label htmlFor="seis-snow" className="field-label">Base Snow Load (psf)</label>
                  <input
                    id="seis-snow"
                    type="number"
                    className="text-input mono"
                    value={seismic.baseSnowPsf}
                    onChange={(e) =>
                      onChange((p) => ({
                        ...p,
                        seismic: { ...p.seismic, baseSnowPsf: Number(e.target.value) || 0 },
                      }))
                    }
                  />
                </div>
                <div className="field-group" style={{ gridColumn: 'span 2' }}>
                  <label htmlFor="seis-system" className="field-label">Shear Wall System Type</label>
                  <select
                    id="seis-system"
                    className="select-input"
                    value={seismic.shearWallType}
                    onChange={(e) =>
                      onChange((p) => ({
                        ...p,
                        seismic: { ...p.seismic, shearWallType: e.target.value as ShearWallSystemType },
                      }))
                    }
                  >
                    {SHEAR_WALL_SYSTEM_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt} (R = {SHEAR_WALL_SYSTEM_R[opt]})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field-group">
                  <label htmlFor="seis-soil" className="field-label">Soil Site Class</label>
                  <select
                    id="seis-soil"
                    className="select-input"
                    value={seismic.soilType}
                    onChange={(e) =>
                      onChange((p) => ({
                        ...p,
                        seismic: { ...p.seismic, soilType: e.target.value as SoilType },
                      }))
                    }
                  >
                    {SOIL_OPTIONS.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
                <div className="field-group">
                  <label htmlFor="seis-rho" className="field-label">
                    <span className="hint-term" title="Redundancy factor ρ (1.0 or 1.3 per ASCE 7 §12.3.4) and seismic ASD load factor (0.7)">
                      Redundancy ρ / ASD Factor
                    </span>
                  </label>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <input
                      id="seis-rho"
                      type="number"
                      step="0.1"
                      className="text-input mono"
                      value={seismic.redundancyRho}
                      onChange={(e) =>
                        onChange((p) => ({
                          ...p,
                          seismic: { ...p.seismic, redundancyRho: Number(e.target.value) || 1 },
                        }))
                      }
                    />
                    <input
                      id="seis-asd"
                      type="number"
                      step="0.05"
                      className="text-input mono"
                      value={seismic.asdFactor}
                      onChange={(e) =>
                        onChange((p) => ({
                          ...p,
                          seismic: { ...p.seismic, asdFactor: Number(e.target.value) || 0.7 },
                        }))
                      }
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="divider" />

            {/* Framing Species & SDPWS Factors */}
            <div>
              <h3 className="section-title" style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                <Layers size={15} /> Framing Species &amp; SDPWS Factors
              </h3>
              <div className="grid-4">
                <div className="field-group" style={{ gridColumn: 'span 2' }}>
                  <label htmlFor="sg-preset" className="field-label">Quick Species Preset (Specific Gravity, G)</label>
                  <select
                    id="sg-preset"
                    className="select-input"
                    value={
                      SPECIFIC_GRAVITY_PRESETS.some((x) => x.value === shearConfig.specificGravity)
                        ? String(shearConfig.specificGravity)
                        : 'custom'
                    }
                    onChange={(e) => {
                      if (e.target.value === 'custom') return;
                      onChange((p) => ({
                        ...p,
                        shearConfig: { ...p.shearConfig, specificGravity: Number(e.target.value) },
                      }));
                    }}
                  >
                    {SPECIFIC_GRAVITY_PRESETS.map((preset) => (
                      <option key={preset.label} value={String(preset.value)}>
                        {preset.label} — G = {preset.value.toFixed(2)}
                      </option>
                    ))}
                    <option value="custom">Custom G</option>
                  </select>
                </div>
                <div className="field-group">
                  <label htmlFor="sg-val" className="field-label">Specific Gravity, G</label>
                  <input
                    id="sg-val"
                    type="number"
                    step="0.01"
                    className="text-input mono"
                    value={shearConfig.specificGravity}
                    onChange={(e) =>
                      onChange((p) => ({
                        ...p,
                        shearConfig: { ...p.shearConfig, specificGravity: Number(e.target.value) || 0.43 },
                      }))
                    }
                  />
                </div>
                <div className="field-group">
                  <label htmlFor="asd-red" className="field-label">ASD Red. Factors (Wind / Seismic)</label>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <input
                      id="asd-red"
                      type="number"
                      step="0.1"
                      className="text-input mono"
                      value={shearConfig.windAsdFactor}
                      onChange={(e) =>
                        onChange((p) => ({
                          ...p,
                          shearConfig: { ...p.shearConfig, windAsdFactor: Number(e.target.value) || 2.0 },
                        }))
                      }
                    />
                    <input
                      type="number"
                      step="0.1"
                      className="text-input mono"
                      value={shearConfig.seismicAsdFactor}
                      onChange={(e) =>
                        onChange((p) => ({
                          ...p,
                          shearConfig: { ...p.shearConfig, seismicAsdFactor: Number(e.target.value) || 2.8 },
                        }))
                      }
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </section>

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
