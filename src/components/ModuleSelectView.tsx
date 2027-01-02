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
            className="module-card module-card-lateral"
            onClick={onSelectLateral}
          >
            <div className="module-card-top">
              <span className="module-card-icon lateral">
                <Layers size={20} />
              </span>
              <span className="status-badge info">{gridCount} grid{gridCount === 1 ? '' : 's'}</span>
            </div>
            <div>
              <h3 className="module-card-title">Lateral Calcs</h3>
              <p className="field-hint" style={{ marginTop: 4 }}>
                ASCE 7 wind &amp; seismic loads, SDPWS perforated &amp; segmented shear walls, HDUE hold-downs, diaphragm chords, and plan-check PDF schedules.
              </p>
            </div>
            <div className="module-card-cta lateral">
              Open Lateral Calcs <ArrowRight size={15} />
            </div>
          </button>

          <button
            type="button"
            id="select-module-header"
            className="module-card module-card-header"
            onClick={onSelectHeader}
          >
            <div className="module-card-top">
              <span className="module-card-icon header">
                <Calculator size={20} />
              </span>
              <span className="status-badge ok">{headerCount} header{headerCount === 1 ? '' : 's'}</span>
            </div>
            <div>
              <h3 className="module-card-title">Header Calcs</h3>
              <p className="field-hint" style={{ marginTop: 4 }}>
                2×6 exterior &amp; bearing header schedule (0–70 psf prescriptive schedule, 80–150 psf NDS-2018 ASD), king studs, trimmers, and auto-sized DXF openings.
              </p>
            </div>
            <div className="module-card-cta header">
              Open Header Calcs <ArrowRight size={15} />
            </div>
          </button>
        </div>
      </div>
    </section>
  );
}
