import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Compass,
  FileDown,
  FilePlus2,
  FolderCog,
  FolderOpen,
  History,
  Layers,
  LogOut,
  Menu,
  Save,
  ShieldCheck,
  Table2,
  Trash2,
  Undo2,
  Wind,
  X,
} from 'lucide-react';
import { CapacitiesView } from './components/CapacitiesView';
import { DiaphragmView } from './components/DiaphragmView';
import { ExportView } from './components/ExportView';
import { LoadsView } from './components/LoadsView';
import { ProjectSetupView } from './components/ProjectSetupView';
import { ShearWallsView } from './components/ShearWallsView';
import {
  calcGridLine,
  calcSeismicLoads,
  calcShearCapacities,
  calcWindPressure,
} from './lib/calculations';
import {
  createTemplateState,
  getDesignCriteria,
  type ProjectTemplateKey,
} from './lib/constants';
import {
  deleteRecentProject,
  downloadProjectJson,
  importRecentProjectsJson,
  loadProjectState,
  loadRecentProjects,
  saveProjectState,
  saveRecentProject,
  type RecentProjectEntry,
} from './lib/storage';
import type { LateralProjectState } from './lib/types';

type TabKey = 'setup' | 'loads' | 'walls' | 'diaphragm' | 'capacities' | 'export';
type StateUpdater = LateralProjectState | ((prev: LateralProjectState) => LateralProjectState);

const MAX_UNDO = 25;

export function App() {
  const [activeTab, setActiveTab] = useState<TabKey>('setup');
  const [state, setStateRaw] = useState<LateralProjectState>(() => loadProjectState());
  const [history, setHistory] = useState<LateralProjectState[]>([]);
  const [lastSavedAt, setLastSavedAt] = useState<string>(() =>
    new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  );
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [showNewModal, setShowNewModal] = useState(false);
  const [showRecentsModal, setShowRecentsModal] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [recents, setRecents] = useState<RecentProjectEntry[]>(() => loadRecentProjects());
  const fileRef = useRef<HTMLInputElement>(null);

  const setState = useCallback((updater: StateUpdater) => {
    setStateRaw((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      if (next === prev) return prev;
      setHistory((h) => [...h.slice(-(MAX_UNDO - 1)), prev]);
      return next;
    });
  }, []);

  const handleUndo = useCallback(() => {
    setHistory((h) => {
      if (h.length === 0) return h;
      const prev = h[h.length - 1];
      setStateRaw(prev);
      setToast({ kind: 'ok', text: 'Undid last change' });
      return h.slice(0, -1);
    });
  }, []);

  useEffect(() => {
    saveProjectState(state);
    setLastSavedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
  }, [state]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isField =
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');
      if (isField) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        if (history.length > 0) {
          e.preventDefault();
          handleUndo();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [history.length, handleUndo]);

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

  const failingGridCount = useMemo(
    () =>
      state.gridLines.filter((gl) => {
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
        return !r.windPass || !r.seismicPass || (!r.holdDown.notRequired && !r.holdDown.selectedModel);
      }).length,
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

  const goTab = (tab: TabKey) => {
    setActiveTab(tab);
    setMobileMenuOpen(false);
  };

  const handleSaveJson = () => {
    downloadProjectJson(state);
    setRecents(saveRecentProject(state));
    setToast({ kind: 'ok', text: 'Saved project .json file' });
  };

  const handleStartTemplate = (template: ProjectTemplateKey, label: string) => {
    setRecents(saveRecentProject(state));
    const next = createTemplateState(template);
    setState(next);
    setShowNewModal(false);
    goTab('setup');
    setToast({ kind: 'ok', text: `Started "${label}" (Undo available)` });
  };

  const handleOpenRecent = (entry: RecentProjectEntry) => {
    setRecents(saveRecentProject(state));
    setState(entry.state);
    setShowRecentsModal(false);
    goTab('walls');
    setToast({ kind: 'ok', text: `Switched to "${entry.name}"` });
  };

  const handleOpenJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const result = importRecentProjectsJson(text);
      setRecents(result.recents);
      if (result.currentProject) {
        setRecents(saveRecentProject(state));
        setState(result.currentProject);
        setRecents(saveRecentProject(result.currentProject));
        setToast({
          kind: 'ok',
          text:
            result.importedCount > 1
              ? `Restored ${result.importedCount} recent projects & opened "${result.currentProject.project.name || file.name}"`
              : `Opened "${file.name}" (${result.currentProject.gridLines.length} grid line${result.currentProject.gridLines.length === 1 ? '' : 's'})`,
        });
        goTab('walls');
      } else {
        setToast({
          kind: 'ok',
          text: `Restored ${result.importedCount} recent project${result.importedCount === 1 ? '' : 's'} from "${file.name}"`,
        });
      }
    } catch (err) {
      setToast({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Could not open project file.',
      });
    }
  };

  const activeProjLabel = [state.project.projectNumber, state.project.name || 'Untitled Project']
    .filter(Boolean)
    .join(' — ');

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
          <button
            type="button"
            className="mobile-menu-btn"
            aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
            onClick={() => setMobileMenuOpen((v) => !v)}
          >
            {mobileMenuOpen ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>

        <div className="sidebar-project-chip" title={activeProjLabel}>
          {activeProjLabel}
        </div>

        <div className={`sidebar-collapsible ${mobileMenuOpen ? 'open' : ''}`}>
          <nav className="sidebar-nav" aria-label="Primary navigation">
            <button
              type="button"
              id="tab-setup"
              className={`sidebar-btn ${activeTab === 'setup' ? 'active' : ''}`}
              onClick={() => goTab('setup')}
            >
              <FolderCog size={17} />
              <span>1. Project Setup</span>
            </button>
            <button
              type="button"
              id="tab-loads"
              className={`sidebar-btn ${activeTab === 'loads' ? 'active' : ''}`}
              onClick={() => goTab('loads')}
            >
              <Wind size={17} />
              <span>2. Wind &amp; Seismic</span>
            </button>
            <button
              type="button"
              id="tab-walls"
              className={`sidebar-btn ${activeTab === 'walls' ? 'active' : ''}`}
              onClick={() => goTab('walls')}
            >
              <Layers size={17} />
              <span>3. Shear Walls &amp; HDUE</span>
              {state.gridLines.length > 0 && (
                <span className={`sidebar-count ${failingGridCount > 0 ? 'fail' : 'ok'}`}>
                  {failingGridCount > 0 ? `${failingGridCount} FAIL` : state.gridLines.length}
                </span>
              )}
            </button>
            <button
              type="button"
              id="tab-diaphragm"
              className={`sidebar-btn ${activeTab === 'diaphragm' ? 'active' : ''}`}
              onClick={() => goTab('diaphragm')}
            >
              <Compass size={17} />
              <span>4. Diaphragm &amp; Chords</span>
            </button>
            <button
              type="button"
              id="tab-capacities"
              className={`sidebar-btn ${activeTab === 'capacities' ? 'active' : ''}`}
              onClick={() => goTab('capacities')}
            >
              <Table2 size={17} />
              <span>5. Shear Capacities</span>
            </button>
            <button
              type="button"
              id="tab-export"
              className={`sidebar-btn ${activeTab === 'export' ? 'active' : ''}`}
              onClick={() => goTab('export')}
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
            <div className="sidebar-footer-grid">
              <button
                type="button"
                id="btn-new-project"
                className="sidebar-action-btn"
                onClick={() => setShowNewModal(true)}
              >
                <FilePlus2 size={14} />
                <span>New</span>
              </button>
              <button
                type="button"
                id="btn-recent-projects"
                className="sidebar-action-btn"
                onClick={() => {
                  setRecents(loadRecentProjects());
                  setShowRecentsModal(true);
                }}
              >
                <History size={14} />
                <span>Recent{recents.length > 0 ? ` (${recents.length})` : ''}</span>
              </button>
              <button
                type="button"
                className="sidebar-action-btn"
                onClick={() => fileRef.current?.click()}
              >
                <FolderOpen size={14} />
                <span>Open</span>
              </button>
              <button type="button" className="sidebar-action-btn" onClick={handleSaveJson}>
                <Save size={14} />
                <span>Save</span>
              </button>
            </div>
            <a
              href="/logout"
              id="btn-sign-out"
              className="sidebar-action-btn"
              style={{ textDecoration: 'none' }}
              title="Sign out of this workspace"
            >
              <LogOut size={15} />
              <span>Sign Out</span>
            </a>
          </div>
        </div>
      </aside>

      <div className="app-workspace">
        <main className="app-main">
          {toast && (
            <div role="status" className={`workspace-toast ${toast.kind}`}>
              {toast.text}
            </div>
          )}

          <div className="top-util-bar no-print">
            <div className="criteria-inline-pills" aria-label="Design criteria">
              <span className="criteria-pill" style={{ color: '#0369a1', borderColor: '#bae6fd', background: '#f0f9ff' }}>
                <ShieldCheck size={12} />
                {designCriteria.slice(0, 3).join(' · ')}
              </span>
              <span className="autosave-tag">
                <span className="autosave-dot" aria-hidden="true" />
                Saved {lastSavedAt}
              </span>
            </div>
            <button
              type="button"
              id="btn-undo"
              className="btn btn-secondary btn-sm"
              disabled={history.length === 0}
              onClick={handleUndo}
              title="Undo last change (Ctrl+Z)"
            >
              <Undo2 size={13} />
              Undo{history.length > 0 ? ` (${history.length})` : ''}
            </button>
          </div>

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
              onEditSetup={() => setActiveTab('setup')}
              onNext={() => setActiveTab('walls')}
            />
          )}

          {activeTab === 'walls' && (
            <ShearWallsView
              state={state}
              windPressurePsf={windResult.designPressurePsf}
              seismicResult={seismicResult}
              caps={caps}
              onChange={setState}
              onBack={() => setActiveTab('loads')}
              onNext={() => setActiveTab('diaphragm')}
            />
          )}

          {activeTab === 'diaphragm' && (
            <DiaphragmView
              state={state}
              windResult={windResult}
              seismicResult={seismicResult}
              caps={caps}
              onBack={() => setActiveTab('walls')}
              onNext={() => setActiveTab('capacities')}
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
              onReviewGrids={() => setActiveTab('walls')}
            />
          )}
        </main>
      </div>

      {showNewModal && (
        <div
          className="modal-backdrop no-print"
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-project-title"
          onClick={() => setShowNewModal(false)}
        >
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 id="new-project-title" style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700 }}>
                Start a New Project
              </h3>
              <button
                type="button"
                className="btn btn-danger-ghost btn-sm"
                aria-label="Close modal"
                onClick={() => setShowNewModal(false)}
              >
                <X size={16} />
              </button>
            </div>
            <p className="field-hint" style={{ margin: 0 }}>
              Choose a starting template. Save your current project first if you want to keep it.
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <button
                type="button"
                className="template-option"
                onClick={() => handleStartTemplate('one-story', '1-Story Simple')}
              >
                <strong>1-Story Simple</strong>
                <span>40′ × 30′ single-story box (Grids A–B, 1–2) with starter shear walls.</span>
              </button>
              <button
                type="button"
                className="template-option"
                onClick={() => handleStartTemplate('two-story', '2-Story Residential')}
              >
                <strong>2-Story Residential</strong>
                <span>40′ × 40′ two-story house (Grids A–C, 1–3) with roof, floor, and LRP examples.</span>
              </button>
              <button
                type="button"
                className="template-option"
                onClick={() => handleStartTemplate('blank', 'Blank Project')}
              >
                <strong>Blank Project</strong>
                <span>Clean slate with a minimal 30′ × 20′ grid plan and no pre-filled walls.</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {showRecentsModal && (
        <div
          className="modal-backdrop no-print"
          role="dialog"
          aria-modal="true"
          aria-labelledby="recent-projects-title"
          onClick={() => setShowRecentsModal(false)}
        >
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 id="recent-projects-title" style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700 }}>
                Recent Projects
              </h3>
              <button
                type="button"
                className="btn btn-danger-ghost btn-sm"
                aria-label="Close modal"
                onClick={() => setShowRecentsModal(false)}
              >
                <X size={16} />
              </button>
            </div>
            <p className="field-hint" style={{ margin: 0 }}>
              Projects are stored locally in this browser when you save, open, or switch jobs.
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 340, overflowY: 'auto' }}>
              {recents.length === 0 ? (
                <div className="sheet-block" style={{ color: 'var(--ink-muted)', fontSize: '0.84rem', textAlign: 'center', padding: 16 }}>
                  No recent projects saved yet. Click <strong>Save Project</strong> to pin the current job here.
                </div>
              ) : (
                recents.map((entry) => (
                  <div
                    key={entry.id}
                    style={{ display: 'flex', alignItems: 'center', gap: 8 }}
                  >
                    <button
                      type="button"
                      className="template-option"
                      style={{ flex: 1 }}
                      onClick={() => handleOpenRecent(entry)}
                    >
                      <strong>
                        {entry.projectNumber ? `${entry.projectNumber} — ` : ''}
                        {entry.name}
                      </strong>
                      <span>
                        {entry.gridCount} grid line{entry.gridCount === 1 ? '' : 's'} ·{' '}
                        {new Date(entry.updatedAt).toLocaleDateString()}
                      </span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger-ghost btn-sm"
                      title={`Remove ${entry.name} from recents`}
                      onClick={() => setRecents(deleteRecentProject(entry.id))}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
