import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calculator,
  CheckCircle2,
  Compass,
  FileDown,
  FilePlus2,
  FolderCog,
  FolderOpen,
  History,
  Layers,
  LogOut,
  Menu,
  Moon,
  Save,
  Search,
  ShieldCheck,
  Sun,
  Table2,
  Trash2,
  Undo2,
  Wind,
  X,
} from 'lucide-react';
import { CapacitiesView } from './components/CapacitiesView';
import { DiaphragmView } from './components/DiaphragmView';
import { ExportView } from './components/ExportView';
import { CalculatorView } from './components/header/CalculatorView';
import { ExportView as HeaderExportView } from './components/header/HeaderExportView';
import { LoadsView } from './components/LoadsView';
import { ModuleSelectView } from './components/ModuleSelectView';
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
import { DEFAULT_INPUT as HEADER_DEFAULT_INPUT } from './lib/header/constants';
import {
  createId as createHeaderId,
  loadProjectState as loadHeaderState,
  nextSuggestedMark,
  saveProjectState as saveHeaderState,
} from './lib/header/storage';
import type {
  ProjectState as HeaderProjectState,
  ScheduleItem as HeaderScheduleItem,
  SnowType as HeaderSnowType,
} from './lib/header/types';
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
import type { AnalyzedDxfPlan } from './lib/dxf';
import type { LateralProjectState, StoryLevel } from './lib/types';

type TabKey =
  | 'setup'
  | 'select'
  | 'loads'
  | 'walls'
  | 'diaphragm'
  | 'capacities'
  | 'export'
  | 'header-sizing'
  | 'header-export';
type ActiveModule = 'lateral' | 'header';
type StateUpdater = LateralProjectState | ((prev: LateralProjectState) => LateralProjectState);

const MAX_UNDO = 25;
const THEME_KEY = 'lateral-calcs-theme-v1';

export function App() {
  const [activeTab, setActiveTab] = useState<TabKey>('setup');
  const [activeModule, setActiveModule] = useState<ActiveModule>('lateral');
  const [state, setStateRaw] = useState<LateralProjectState>(() => loadProjectState());
  const [headerState, setHeaderState] = useState<HeaderProjectState>(() => loadHeaderState());
  const [headerSpanFt, setHeaderSpanFt] = useState<number>(HEADER_DEFAULT_INPUT.span_ft);
  const [headerSnowType, setHeaderSnowType] = useState<HeaderSnowType>('heated');
  const [history, setHistory] = useState<LateralProjectState[]>([]);
  const [lastSavedAt, setLastSavedAt] = useState<string>(() =>
    new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  );
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string; allowUndo?: boolean } | null>(null);
  const [showNewModal, setShowNewModal] = useState(false);
  const [showRecentsModal, setShowRecentsModal] = useState(false);
  const [showPalette, setShowPalette] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState('');
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      return window.localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [recents, setRecents] = useState<RecentProjectEntry[]>(() => loadRecentProjects());
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      window.localStorage.setItem(THEME_KEY, theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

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
    saveHeaderState(headerState);
  }, [headerState]);

  useEffect(() => {
    const snappedSnow = Math.min(150, Math.max(0, Math.round(state.seismic.baseSnowPsf / 10) * 10));
    const heatedSnow = state.project.heatedSnowPsf ?? snappedSnow;
    const unheatedSnow = state.project.unheatedSnowPsf ?? snappedSnow;
    setHeaderState((prev) => ({
      ...prev,
      project: {
        ...prev.project,
        projectNumber: state.project.projectNumber,
        name: state.project.name,
        address: state.project.address,
        designer: state.project.designer,
        defaultExposure: state.wind.exposure,
        heatedSnow,
        unheatedSnow,
      },
    }));
  }, [
    state.project.projectNumber,
    state.project.name,
    state.project.address,
    state.project.designer,
    state.project.heatedSnowPsf,
    state.project.unheatedSnowPsf,
    state.wind.exposure,
    state.seismic.baseSnowPsf,
  ]);

  const DXF_PLANS_KEY = 'lateral-calcs-dxf-plans-v1';
  const [dxfPlans, setDxfPlans] = useState<Partial<Record<StoryLevel, AnalyzedDxfPlan>>>(() => {
    try {
      const raw = window.localStorage.getItem(DXF_PLANS_KEY);
      return raw ? (JSON.parse(raw) as Partial<Record<StoryLevel, AnalyzedDxfPlan>>) : {};
    } catch {
      return {};
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(DXF_PLANS_KEY, JSON.stringify(dxfPlans));
    } catch {
      // ignore quota errors
    }
  }, [dxfPlans]);

  const handleHeadersDetected = useCallback(
    (headers: HeaderScheduleItem[], levelPlans?: Partial<Record<StoryLevel, AnalyzedDxfPlan>>) => {
      if (levelPlans) {
        setDxfPlans(levelPlans);
      }
      if (headers.length > 0) {
        setHeaderState((prev) => ({ ...prev, items: headers }));
        setToast({
          kind: 'ok',
          text: `Auto-sized ${headers.length} header${headers.length === 1 ? '' : 's'} from DXF openings!`,
        });
      }
    },
    []
  );

  const handleAddHeader = useCallback((entry: Omit<HeaderScheduleItem, 'id'>) => {
    setHeaderState((prev) => ({
      ...prev,
      items: [...prev.items, { ...entry, id: createHeaderId() }],
    }));
  }, []);

  const handleDuplicateHeader = useCallback((id: string) => {
    setHeaderState((prev) => {
      const idx = prev.items.findIndex((i) => i.id === id);
      if (idx === -1) return prev;
      const source = prev.items[idx];
      const dup: HeaderScheduleItem = {
        ...source,
        id: createHeaderId(),
        mark: nextSuggestedMark(prev.items),
      };
      const next = [...prev.items];
      next.splice(idx + 1, 0, dup);
      return { ...prev, items: next };
    });
  }, []);

  const handleDeleteHeader = useCallback((id: string) => {
    setHeaderState((prev) => ({ ...prev, items: prev.items.filter((i) => i.id !== id) }));
  }, []);

  const handleClearHeaders = useCallback(() => {
    setHeaderState((prev) => ({ ...prev, items: [] }));
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowPalette((prev) => !prev);
        setPaletteQuery('');
        return;
      }
      if (e.key === 'Escape' && showPalette) {
        setShowPalette(false);
        return;
      }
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
  }, [history.length, handleUndo, showPalette]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 4200);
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
            <h1 className="sidebar-title">Structural Calcs</h1>
            <div className="sidebar-subtitle">
              {activeModule === 'header' ? 'Header Schedule' : 'Lateral · Wood-Frame'}
            </div>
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
              <span>1. Setup &amp; DXF Plans</span>
            </button>
            <button
              type="button"
              id="tab-select"
              className={`sidebar-btn ${activeTab === 'select' ? 'active' : ''}`}
              onClick={() => goTab('select')}
            >
              <Calculator size={17} />
              <span>Switch Module</span>
            </button>

            {activeModule === 'lateral' ? (
              <>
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
              </>
            ) : (
              <>
                <button
                  type="button"
                  id="tab-header-sizing"
                  className={`sidebar-btn ${activeTab === 'header-sizing' ? 'active' : ''}`}
                  onClick={() => goTab('header-sizing')}
                >
                  <Calculator size={17} />
                  <span>2. Header Sizing</span>
                  {headerState.items.length > 0 && (
                    <span className="sidebar-count ok">{headerState.items.length}</span>
                  )}
                </button>
                <button
                  type="button"
                  id="tab-header-export"
                  className={`sidebar-btn ${activeTab === 'header-export' ? 'active' : ''}`}
                  onClick={() => goTab('header-export')}
                >
                  <FileDown size={17} />
                  <span>Header PDF Export</span>
                </button>
              </>
            )}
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
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className="sidebar-action-btn"
                style={{ flex: 1 }}
                onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
                title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              >
                {theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
                <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
              </button>
              <a
                href="/logout"
                id="btn-sign-out"
                className="sidebar-action-btn"
                style={{ textDecoration: 'none', flex: 1 }}
                title="Sign out of this workspace"
              >
                <LogOut size={14} />
                <span>Sign Out</span>
              </a>
            </div>
          </div>
        </div>
      </aside>

      <div className="app-workspace">
        <main className="app-main">
          <div className="top-util-bar no-print">
            <div className="criteria-inline-pills" aria-label="Design criteria">
              <span className="criteria-pill criteria-pill-accent">
                <ShieldCheck size={12} />
                {activeModule === 'header'
                  ? 'NDS-2018 ASD · 2×6 Exterior & Bearing'
                  : designCriteria.slice(0, 3).join(' · ')}
              </span>
              <span className="autosave-tag">
                <span className="autosave-dot" aria-hidden="true" />
                Saved {lastSavedAt}
              </span>
            </div>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  setShowPalette(true);
                  setPaletteQuery('');
                }}
                title="Quick Jump (Ctrl+K)"
              >
                <Search size={13} />
                <span>Jump</span>
                <kbd className="kbd-hint">⌘K</kbd>
              </button>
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
          </div>

          {activeTab !== 'select' && (
            <div className="workflow-steps no-print" aria-label="Workflow progress">
              {(activeModule === 'header'
                ? ([
                    { key: 'setup' as TabKey, label: '1. Setup', done: Boolean(state.project.name || state.project.projectNumber), warn: false },
                    { key: 'header-sizing' as TabKey, label: `2. Header Sizing (${headerState.items.length})`, done: headerState.items.length > 0, warn: false },
                    { key: 'header-export' as TabKey, label: 'Export PDF', done: headerState.items.length > 0, warn: false },
                  ] as const)
                : ([
                    { key: 'setup' as TabKey, label: '1. Setup', done: Boolean(state.project.name || state.project.projectNumber), warn: false },
                    { key: 'loads' as TabKey, label: '2. Loads', done: windResult.designPressurePsf > 0, warn: false },
                    {
                      key: 'walls' as TabKey,
                      label: failingGridCount > 0 ? `3. Grids (${failingGridCount} FAIL)` : '3. Grids',
                      done: state.gridLines.length > 0 && failingGridCount === 0,
                      warn: failingGridCount > 0,
                    },
                    { key: 'diaphragm' as TabKey, label: '4. Diaphragm', done: state.gridLines.length > 0, warn: false },
                    { key: 'export' as TabKey, label: 'Export', done: state.gridLines.length > 0 && failingGridCount === 0, warn: false },
                  ] as const)
              ).map((step) => (
                <button
                  key={step.key}
                  type="button"
                  className={`workflow-step-btn ${activeTab === step.key ? 'active' : step.warn ? 'warn' : step.done ? 'done' : ''}`}
                  onClick={() => goTab(step.key)}
                >
                  {step.warn ? <AlertTriangle size={12} /> : step.done ? <CheckCircle2 size={12} /> : null}
                  <span>{step.label}</span>
                </button>
              ))}
            </div>
          )}

          {toast && (
            <div className="toast-dock no-print" role="status">
              <div className={`workspace-toast toast-floating ${toast.kind}`}>
                <span>{toast.text}</span>
                <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  {(toast.allowUndo || history.length > 0) && toast.kind === 'ok' && toast.text !== 'Undid last change' && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      style={{ padding: '2px 8px', fontSize: '0.72rem' }}
                      onClick={handleUndo}
                    >
                      Undo
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label="Dismiss notification"
                    style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'inherit', padding: 2 }}
                    onClick={() => setToast(null)}
                  >
                    <X size={13} />
                  </button>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'setup' && (
            <ProjectSetupView
              state={state}
              windPressurePsf={windResult.designPressurePsf}
              sgFactor={caps.sgFactor}
              onChange={setState}
              onHeadersDetected={handleHeadersDetected}
              onNext={() => setActiveTab('select')}
            />
          )}

          {activeTab === 'select' && (
            <ModuleSelectView
              projectLabel={activeProjLabel}
              gridCount={state.gridLines.length}
              headerCount={headerState.items.length}
              onSelectLateral={() => {
                setActiveModule('lateral');
                goTab(state.gridLines.length > 0 ? 'walls' : 'loads');
              }}
              onSelectHeader={() => {
                setActiveModule('header');
                goTab('header-sizing');
              }}
              onBackToSetup={() => goTab('setup')}
            />
          )}

          {activeTab === 'header-sizing' && (
            <CalculatorView
              project={headerState.project}
              items={headerState.items}
              dxfPlans={dxfPlans}
              allowedLevels={
                state.seismic.stories === 'Three Stories'
                  ? ['First Story', 'Second Story', 'Third Story']
                  : state.seismic.stories === 'Two Stories'
                    ? ['First Story', 'Second Story']
                    : ['First Story']
              }
              spanFt={headerSpanFt}
              snowType={headerSnowType}
              suggestedMark={nextSuggestedMark(headerState.items)}
              onChangeSpan={setHeaderSpanFt}
              onChangeSnowType={setHeaderSnowType}
              onEditSetup={() => goTab('setup')}
              onAddToReport={handleAddHeader}
              onDuplicateItem={handleDuplicateHeader}
              onDeleteItem={handleDeleteHeader}
              onClearAll={handleClearHeaders}
            />
          )}

          {activeTab === 'header-export' && <HeaderExportView state={headerState} />}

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

      {showPalette && (
        <div
          className="modal-backdrop no-print"
          role="dialog"
          aria-modal="true"
          aria-label="Quick jump palette"
          onClick={() => setShowPalette(false)}
        >
          <div
            className="modal-card"
            style={{ maxWidth: 480, padding: 14, gap: 10 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, borderBottom: '1px solid var(--border)', paddingBottom: 8 }}>
              <Search size={15} style={{ color: 'var(--ink-muted)' }} />
              <input
                autoFocus
                className="text-input"
                style={{ border: 'none', boxShadow: 'none', padding: '4px 2px' }}
                placeholder="Jump to tab, grid line, or action…"
                value={paletteQuery}
                onChange={(e) => setPaletteQuery(e.target.value)}
              />
              <button type="button" className="btn btn-danger-ghost btn-sm" onClick={() => setShowPalette(false)}>
                <X size={14} />
              </button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2, maxHeight: 300, overflowY: 'auto' }}>
              {(() => {
                const q = paletteQuery.trim().toLowerCase();
                const items: Array<{ label: string; sub: string; run: () => void }> = [
                  { label: '1. Setup & DXF Plans', sub: 'Shared', run: () => goTab('setup') },
                  { label: 'Switch Module (Lateral / Header)', sub: 'Menu', run: () => goTab('select') },
                  { label: 'Header Calcs — Sizing & Schedule', sub: 'Header', run: () => { setActiveModule('header'); goTab('header-sizing'); } },
                  { label: 'Header Calcs — PDF Export', sub: 'Header', run: () => { setActiveModule('header'); goTab('header-export'); } },
                  { label: '2. Wind & Seismic', sub: 'Lateral', run: () => { setActiveModule('lateral'); goTab('loads'); } },
                  { label: '3. Shear Walls & HDUE', sub: 'Lateral', run: () => { setActiveModule('lateral'); goTab('walls'); } },
                  { label: '4. Diaphragm & Chords', sub: 'Lateral', run: () => { setActiveModule('lateral'); goTab('diaphragm'); } },
                  { label: '5. Shear Capacities', sub: 'Lateral', run: () => { setActiveModule('lateral'); goTab('capacities'); } },
                  { label: 'Export Preview & Schedules', sub: 'Lateral', run: () => { setActiveModule('lateral'); goTab('export'); } },
                  { label: 'New Project', sub: 'Action', run: () => setShowNewModal(true) },
                  { label: 'Recent Projects', sub: 'Action', run: () => { setRecents(loadRecentProjects()); setShowRecentsModal(true); } },
                  { label: theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode', sub: 'Theme', run: () => setTheme((t) => (t === 'dark' ? 'light' : 'dark')) },
                  ...state.gridLines.map((gl) => ({
                    label: gl.name,
                    sub: gl.story,
                    run: () => { setActiveModule('lateral'); goTab('walls'); },
                  })),
                ];
                const filtered = q
                  ? items.filter((i) => i.label.toLowerCase().includes(q) || i.sub.toLowerCase().includes(q))
                  : items;
                if (filtered.length === 0) {
                  return <div className="field-hint" style={{ padding: 8 }}>No matches for "{paletteQuery}".</div>;
                }
                return filtered.map((item, idx) => (
                  <button
                    key={`${item.label}-${idx}`}
                    type="button"
                    className="palette-item"
                    onClick={() => {
                      item.run();
                      setShowPalette(false);
                    }}
                  >
                    <strong>{item.label}</strong>
                    <span style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>{item.sub}</span>
                  </button>
                ));
              })()}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
