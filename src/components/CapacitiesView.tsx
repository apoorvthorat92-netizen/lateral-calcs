import {
  FIELD_NAIL_OPTIONS,
  HOLD_DOWN_OPTIONS,
  STRAP_TIE_OPTIONS,
  STUD_SPACING_OPTIONS,
} from '../lib/constants';
import type { ShearCapacityTableResult } from '../lib/calculations';
import type { FieldNailSpacing, LateralProjectState, StudSpacing } from '../lib/types';

interface CapacitiesViewProps {
  state: LateralProjectState;
  caps: ShearCapacityTableResult;
  onChange: (updater: (prev: LateralProjectState) => LateralProjectState) => void;
}

const fmt = (n: number, d = 1) =>
  Number.isFinite(n) ? n.toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d }) : '—';

export function CapacitiesView({ state, caps, onChange }: CapacitiesViewProps) {
  const { shearConfig } = state;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      <section className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">Allowable Shear Wall Capacities</h2>
          </div>
          <span className="data-version-tag">
            SG Factor: {caps.sgFactor.toFixed(2)}
          </span>
        </div>
        <div className="panel-body">
          <div className="grid-2" style={{ maxWidth: 520 }}>
            <div className="field-group">
              <label className="field-label">Unblocked Stud Spacing (SW0)</label>
              <select
                className="select-input"
                value={shearConfig.unblockedStudSpacing}
                onChange={(e) =>
                  onChange((p) => ({
                    ...p,
                    shearConfig: {
                      ...p.shearConfig,
                      unblockedStudSpacing: e.target.value as StudSpacing,
                    },
                  }))
                }
              >
                {STUD_SPACING_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>{opt}</option>
                ))}
              </select>
            </div>
            <div className="field-group">
              <label className="field-label">Unblocked Field Nail (Edge 6&quot; O.C.)</label>
              <select
                className="select-input"
                value={shearConfig.unblockedFieldNail}
                onChange={(e) =>
                  onChange((p) => ({
                    ...p,
                    shearConfig: {
                      ...p.shearConfig,
                      unblockedFieldNail: e.target.value as FieldNailSpacing,
                    },
                  }))
                }
              >
                {FIELD_NAIL_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>{opt}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Type</th>
                  <th>Description</th>
                  <th className="num">Side 1 Nom</th>
                  <th className="num">Side 2 Nom</th>
                  <th className="num">Seismic ASD (plf)</th>
                  <th className="num" title="Used automatically in Step 3 when SDC is D or D1 (excludes GWB on SW2–SW4)">
                    Seis SDC D/D1 (plf)
                  </th>
                  <th className="num">Wind ASD (plf)</th>
                </tr>
              </thead>
              <tbody>
                {caps.walls.map((w) => {
                  const isGwb = w.code === 'SW2' || w.code === 'SW3' || w.code === 'SW4';
                  return (
                    <tr key={w.code}>
                      <td><strong>{w.code}</strong></td>
                      <td>
                        <span className={`status-badge ${w.blocked ? 'info' : 'ok'}`}>
                          {w.blocked ? 'Blocked' : 'Unblocked'}
                        </span>
                      </td>
                      <td>{w.description}</td>
                      <td className="num">{fmt(w.side1Nominal, 0)}</td>
                      <td className="num">{fmt(w.side2Nominal, 0)}</td>
                      <td className="num" style={isGwb ? { color: 'var(--ink-muted)', textDecoration: 'line-through' } : undefined}>
                        <strong>{fmt(w.seismicAsdPlf, 1)}</strong>
                      </td>
                      <td className="num" style={isGwb ? { color: '#c2410c' } : undefined}>
                        <strong>{fmt(w.side1SeismicAsdPlf, 1)}</strong>
                      </td>
                      <td className="num"><strong>{fmt(w.windAsdPlf, 1)}</strong></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="field-hint" style={{ margin: 0 }}>
            <strong>Note:</strong> Current project is <strong>SDC {state.seismic.sdc}</strong>. In SDC D/D1, Step 3 automatically excludes the gypsum wallboard (GWB) side on <strong>SW2–SW4</strong> for seismic resistance (using the orange <em>Seis SDC D/D1</em> column). GWB remains included for wind.
          </p>
        </div>
      </section>

      <div className="grid-2">
        <section className="panel">
          <div className="panel-header">
            <h3 className="panel-title">Simpson HDUE Hold-Down Capacities</h3>
          </div>
          <div className="panel-body">
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>HDUE Model</th>
                    <th>Replaces</th>
                    <th>Anchor</th>
                    <th>Min Post</th>
                    <th className="num">SPF/HF (lb)</th>
                    <th className="num">DF/SP (lb)</th>
                  </tr>
                </thead>
                <tbody>
                  {HOLD_DOWN_OPTIONS.map((h) => (
                    <tr key={h.model}>
                      <td><strong>{h.model}</strong></td>
                      <td style={{ color: 'var(--ink-muted)', fontSize: '0.78rem' }}>{h.replaces}</td>
                      <td className="mono">{h.anchorBolt}</td>
                      <td style={{ fontSize: '0.78rem' }}>{h.minPost}</td>
                      <td className="num">{fmt(h.spfHfLb, 0)}</td>
                      <td className="num"><strong>{fmt(h.dfSpLb, 0)}</strong></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        <section className="panel">
          <div className="panel-header">
            <h3 className="panel-title">Simpson Steel Strap Tie Capacities</h3>
          </div>
          <div className="panel-body">
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Model</th>
                    <th className="num">Allowable Load (lb)</th>
                    <th>Callout</th>
                  </tr>
                </thead>
                <tbody>
                  {STRAP_TIE_OPTIONS.map((s) => (
                    <tr key={s.model}>
                      <td><strong>{s.model}</strong></td>
                      <td className="num">{fmt(s.capacityLb, 0)}</td>
                      <td style={{ fontSize: '0.78rem' }}>{s.callout}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
