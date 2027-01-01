import { useEffect, useMemo, useRef, useState } from 'react';
import {
  FileDown,
  FolderCog,
  FolderOpen,
  Layers,
  LogOut,
  Save,
  ShieldCheck,
  Table2,
  Wind,
} from 'lucide-react';
import { CapacitiesView } from './components/CapacitiesView';
import { ExportView } from './components/ExportView';
import { LoadsView } from './components/LoadsView';
import { ProjectSetupView } from './components/ProjectSetupView';
import { ShearWallsView } from './components/ShearWallsView';
import {
  calcSeismicLoads,
  calcShearCapacities,
  calcWindPressure,
} from './lib/calculations';
import { getDesignCriteria } from './lib/constants';
import {
  downloadProjectJson,
  loadProjectState,
  parseProjectJson,
  saveProjectState,
} from './lib/storage';
import type { LateralProjectState } from './lib/types';

type TabKey = 'setup' | 'loads' | 'walls' | 'capacities' | 'export';

export function App() {
  const [activeTab, setActiveTab] = useState<TabKey>('setup');
  const [state, setState] = useState<LateralProjectState>(() => loadProjectState());
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    saveProjectState(state);
  }, [state]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3500);
    return () => window.clearTimeout(t);
  }, [toast]);

  const windResult = useMemo(
    () => calcWindPressure(state.wind, state.project.asceEdition),
    [state.wind, state.project.asceEdition]
  );
  const seismicResult = useMemo(
    () => calcSeismicLoads(state.seismic, state.project.asceEdition),
    [state.seismic, state.project.asceEdition]
  );
  const caps = useMemo(() => calcShearCapacities(state.shearConfig), [state.shearConfig]);
  const designCriteria = useMemo(
    () =>
      getDesignCriteria(
        state.project.buildingCode,
        state.project.asceEdition,
        state.project.sdpwsEdition
      ),
    [state.project.buildingCode, state.project.asceEdition, state.project.sdpwsEdition]
  );

  const handleSaveJson = () => {
    downloadProjectJson(state);
    setToast({ kind: 'ok', text: 'Saved project .json file' });
  };

  const handleOpenJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const loaded = parseProjectJson(text);
      setState(loaded);
      setToast({
        kind: 'ok',
        text: `Opened "${file.name}" (${loaded.gridLines.length} grid line${loaded.gridLines.length === 1 ? '' : 's'})`,
      });
      setActiveTab('walls');
    } catch (err) {
      setToast({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Could not open project file.',
      });
    }
  };

  return (
    <div className="app-shell">
      <aside className="app-sidebar no-print" aria-label="Workspace sidebar">
        <div className="sidebar-brand">
          <div className="sidebar-logo" aria-hidden="true">
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M3 20h18M5 20V8l7-4 7 4v12M5 12h14M9 12l6 8M15 12l-6 8" />
            </svg>
          </div>
          <div>
            <h1 className="sidebar-title">Lateral Calcs</h1>
            <div className="sidebar-subtitle">Traditional Wood-Frame</div>
          </div>
        </div>

        <nav className="sidebar-nav" aria-label="Primary navigation">
          <button
            type="button"
            id="tab-setup"
            className={`sidebar-btn ${activeTab === 'setup' ? 'active' : ''}`}
            onClick={() => setActiveTab('setup')}
          >
            <FolderCog size={17} />
            <span>1. Project Setup</span>
          </button>
          <button
            type="button"
            id="tab-loads"
            className={`sidebar-btn ${activeTab === 'loads' ? 'active' : ''}`}
            onClick={() => setActiveTab('loads')}
          >
            <Wind size={17} />
            <span>2. Wind &amp; Seismic</span>
          </button>
          <button
            type="button"
            id="tab-walls"
            className={`sidebar-btn ${activeTab === 'walls' ? 'active' : ''}`}
            onClick={() => setActiveTab('walls')}
          >
            <Layers size={17} />
            <span>3. Shear Walls &amp; HDUE</span>
            {state.gridLines.length > 0 && (
              <span className="sidebar-count">{state.gridLines.length}</span>
            )}
          </button>
          <button
            type="button"
            id="tab-capacities"
            className={`sidebar-btn ${activeTab === 'capacities' ? 'active' : ''}`}
            onClick={() => setActiveTab('capacities')}
          >
            <Table2 size={17} />
            <span>4. Shear Capacities</span>
          </button>
          <button
            type="button"
            id="tab-export"
            className={`sidebar-btn ${activeTab === 'export' ? 'active' : ''}`}
            onClick={() => setActiveTab('export')}
          >
            <FileDown size={17} />
            <span>Export Preview</span>
          </button>
        </nav>

        <div className="sidebar-footer">
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            style={{ display: 'none' }}
            onChange={handleOpenJson}
          />
          <button
            type="button"
            className="sidebar-action-btn"
            onClick={() => fileRef.current?.click()}
          >
            <FolderOpen size={16} />
            <span>Open Project</span>
          </button>
          <button type="button" className="sidebar-action-btn" onClick={handleSaveJson}>
            <Save size={16} />
            <span>Save Project</span>
          </button>
          <a
            href="/logout"
            id="btn-sign-out"
            className="sidebar-action-btn"
            style={{ textDecoration: 'none' }}
            title="Sign out of this workspace"
          >
            <LogOut size={16} />
            <span>Sign Out</span>
          </a>
        </div>
      </aside>

      <div className="app-workspace">
        <main className="app-main">
          {toast && (
            <div role="status" className={`workspace-toast ${toast.kind}`}>
              {toast.text}
            </div>
          )}

          <aside className="criteria-card no-print" aria-label="Design criteria">
            <div className="criteria-header">
              <ShieldCheck size={14} />
              Design Criteria
            </div>
            <ul className="criteria-list">
              {designCriteria.map((c) => (
                <li key={c}>
                  <span className="criteria-dot" aria-hidden="true" />
                  {c}
                </li>
              ))}
            </ul>
          </aside>

          {activeTab === 'setup' && (
            <ProjectSetupView
              state={state}
              windPressurePsf={windResult.designPressurePsf}
              sgFactor={caps.sgFactor}
              onChange={setState}
              onNext={() => setActiveTab('loads')}
            />
          )}

          {activeTab === 'loads' && (
            <LoadsView
              state={state}
              windResult={windResult}
              seismicResult={seismicResult}
              onChange={setState}
            />
          )}

          {activeTab === 'walls' && (
            <ShearWallsView
              state={state}
              windPressurePsf={windResult.designPressurePsf}
              seismicResult={seismicResult}
              caps={caps}
              onChange={setState}
            />
          )}

          {activeTab === 'capacities' && (
            <CapacitiesView state={state} caps={caps} onChange={setState} />
          )}

          {activeTab === 'export' && (
            <ExportView
              state={state}
              windResult={windResult}
              seismicResult={seismicResult}
              caps={caps}
            />
          )}
        </main>
      </div>
    </div>
  );
}

export default App;
