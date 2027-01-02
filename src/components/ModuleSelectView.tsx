import { ArrowLeft, ArrowRight, Calculator, Layers } from 'lucide-react';

interface ModuleSelectViewProps {
  projectLabel: string;
  gridCount: number;
  headerCount: number;
  onSelectLateral: () => void;
  onSelectHeader: () => void;
  onBackToSetup: () => void;
}

export function ModuleSelectView({
  projectLabel,
  gridCount,
  headerCount,
  onSelectLateral,
  onSelectHeader,
  onBackToSetup,
}: ModuleSelectViewProps) {
  return (
    <section className="panel" style={{ maxWidth: 820, margin: '24px auto' }}>
      <div className="panel-header">
        <div>
          <h2 className="panel-title" style={{ fontSize: '1.2rem' }}>
            Select Structural Design Module
          </h2>
          <p className="field-hint" style={{ marginTop: 4 }}>
            Project: <strong>{projectLabel}</strong>. Your project details and uploaded DXF plans are shared across both modules.
          </p>
        </div>
        <button type="button" className="btn btn-secondary btn-sm" onClick={onBackToSetup}>
          <ArrowLeft size={14} /> Edit Setup / Plans
        </button>
      </div>

      <div className="panel-body">
        <div className="grid-2" style={{ gap: 16 }}>
          <button
            type="button"
            id="select-module-lateral"
            className="sheet-block"
            style={{
              textAlign: 'left',
              padding: 22,
              cursor: 'pointer',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              borderColor: 'var(--border-strong)',
              transition: 'border-color 150ms ease, transform 150ms ease',
            }}
            onClick={onSelectLateral}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: 40,
                  height: 40,
                  borderRadius: 10,
                  background: '#e0f2fe',
                  color: '#0284c7',
                }}
              >
                <Layers size={20} />
              </span>
              <span className="status-badge ok">{gridCount} grid{gridCount === 1 ? '' : 's'}</span>
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700, color: 'var(--ink)' }}>
                Lateral Calcs
              </h3>
              <p className="field-hint" style={{ marginTop: 4 }}>
                ASCE 7 wind &amp; seismic loads, SDPWS perforated &amp; segmented shear walls, HDUE hold-downs, diaphragm chords, and plan-check PDF schedules.
              </p>
            </div>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: '#0284c7', fontWeight: 700, fontSize: '0.84rem', marginTop: 'auto' }}>
              Open Lateral Calcs <ArrowRight size={15} />
            </div>
          </button>

          <button
            type="button"
            id="select-module-header"
            className="sheet-block"
            style={{
              textAlign: 'left',
              padding: 22,
              cursor: 'pointer',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              borderColor: 'var(--border-strong)',
              transition: 'border-color 150ms ease, transform 150ms ease',
            }}
            onClick={onSelectHeader}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: 40,
                  height: 40,
                  borderRadius: 10,
                  background: '#ffedd5',
                  color: '#c2410c',
                }}
              >
                <Calculator size={20} />
              </span>
              <span className="status-badge ok">{headerCount} header{headerCount === 1 ? '' : 's'}</span>
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700, color: 'var(--ink)' }}>
                Header Calcs
              </h3>
              <p className="field-hint" style={{ marginTop: 4 }}>
                2×6 exterior &amp; bearing header schedule (0–70 psf prescriptive schedule, 80–150 psf NDS-2018 ASD), king studs, trimmers, and auto-sized DXF openings.
              </p>
            </div>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: '#c2410c', fontWeight: 700, fontSize: '0.84rem', marginTop: 'auto' }}>
              Open Header Calcs <ArrowRight size={15} />
            </div>
          </button>
        </div>
      </div>
    </section>
  );
}
