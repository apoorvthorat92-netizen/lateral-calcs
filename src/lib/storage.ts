import { createDefaultState } from './constants';
import type { LateralProjectState } from './types';

const STORAGE_KEY = 'lateral-calcs-project-v1';

export function createId(prefix = 'id'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function normalizeGridName(name: string): string {
  const m = name.match(/\bGRID\s+([A-Z0-9]+)\b/i);
  if (m) return `GRID ${m[1].toUpperCase()}`;
  return name.trim();
}

export function loadProjectState(): LateralProjectState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultState();
    const parsed = JSON.parse(raw) as Partial<LateralProjectState>;
    const def = createDefaultState();
    const loadedLines = Array.isArray(parsed.gridLines) ? parsed.gridLines : def.gridLines;
    return {
      project: { ...def.project, ...(parsed.project ?? {}) },
      wind: { ...def.wind, ...(parsed.wind ?? {}) },
      seismic: {
        ...def.seismic,
        ...(parsed.seismic ?? {}),
        roofLoads: parsed.seismic?.roofLoads ?? def.seismic.roofLoads,
        upperFloorLoads: parsed.seismic?.upperFloorLoads ?? def.seismic.upperFloorLoads,
        secondFloorLoads: parsed.seismic?.secondFloorLoads ?? def.seismic.secondFloorLoads,
      },
      shearConfig: { ...def.shearConfig, ...(parsed.shearConfig ?? {}) },
      gridPlan:
        parsed.gridPlan &&
        Array.isArray(parsed.gridPlan.horizontalGrids) &&
        Array.isArray(parsed.gridPlan.verticalGrids)
          ? parsed.gridPlan
          : def.gridPlan,
      gridLines: loadedLines.map((gl) => ({ ...gl, name: normalizeGridName(gl.name) })),
      lrpItems: Array.isArray(parsed.lrpItems) ? parsed.lrpItems : def.lrpItems,
    };
  } catch {
    return createDefaultState();
  }
}

export function saveProjectState(state: LateralProjectState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}

export function downloadProjectJson(state: LateralProjectState): void {
  const slug = (state.project.projectNumber || state.project.name || 'lateral-project')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${slug || 'lateral-project'}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export function parseProjectJson(text: string): LateralProjectState {
  const parsed = JSON.parse(text) as Partial<LateralProjectState>;
  if (!parsed || typeof parsed !== 'object' || !parsed.project || !parsed.wind || !parsed.seismic) {
    throw new Error('Invalid Lateral Calcs project JSON file.');
  }
  const def = createDefaultState();
  return {
    project: { ...def.project, ...parsed.project },
    wind: { ...def.wind, ...parsed.wind },
    seismic: {
      ...def.seismic,
      ...parsed.seismic,
      roofLoads: parsed.seismic.roofLoads ?? [],
      upperFloorLoads: parsed.seismic.upperFloorLoads ?? [],
      secondFloorLoads: parsed.seismic.secondFloorLoads ?? [],
    },
    shearConfig: { ...def.shearConfig, ...(parsed.shearConfig ?? {}) },
    gridPlan:
      parsed.gridPlan &&
      Array.isArray(parsed.gridPlan.horizontalGrids) &&
      Array.isArray(parsed.gridPlan.verticalGrids)
        ? parsed.gridPlan
        : def.gridPlan,
    gridLines: Array.isArray(parsed.gridLines)
      ? parsed.gridLines.map((gl) => ({ ...gl, name: normalizeGridName(gl.name) }))
      : [],
    lrpItems: Array.isArray(parsed.lrpItems) ? parsed.lrpItems : [],
  };
}

const RECENTS_KEY = 'lateral-calcs-recents-v1';
const MAX_RECENTS = 10;

export interface RecentProjectEntry {
  id: string;
  projectNumber: string;
  name: string;
  gridCount: number;
  updatedAt: string;
  state: LateralProjectState;
}

export function loadRecentProjects(): RecentProjectEntry[] {
  try {
    const raw = window.localStorage.getItem(RECENTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as RecentProjectEntry[]) : [];
  } catch {
    return [];
  }
}

export function saveRecentProject(state: LateralProjectState): RecentProjectEntry[] {
  const num = state.project.projectNumber.trim();
  const name = state.project.name.trim() || 'Untitled Project';
  const id = `${num}::${name}`.toLowerCase();
  const entry: RecentProjectEntry = {
    id,
    projectNumber: num,
    name,
    gridCount: state.gridLines.length,
    updatedAt: new Date().toISOString(),
    state,
  };
  const next = [entry, ...loadRecentProjects().filter((r) => r.id !== id)].slice(0, MAX_RECENTS);
  try {
    window.localStorage.setItem(RECENTS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  return next;
}

export function deleteRecentProject(id: string): RecentProjectEntry[] {
  const next = loadRecentProjects().filter((r) => r.id !== id);
  try {
    window.localStorage.setItem(RECENTS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  return next;
}

export function exportAllRecentProjectsJson(currentState?: LateralProjectState): void {
  const recents = loadRecentProjects();
  const payload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    currentProject: currentState ?? null,
    recentProjects: recents,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `lateral-calcs-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export function importRecentProjectsJson(text: string): {
  recents: RecentProjectEntry[];
  importedCount: number;
  currentProject?: LateralProjectState;
} {
  const raw = JSON.parse(text) as {
    recentProjects?: RecentProjectEntry[];
    currentProject?: LateralProjectState | null;
    project?: unknown;
  };
  // Single-project JSON fallback
  if (!Array.isArray(raw.recentProjects) && raw.project) {
    const single = parseProjectJson(text);
    const updated = saveRecentProject(single);
    return { recents: updated, importedCount: 1, currentProject: single };
  }
  const incoming = Array.isArray(raw.recentProjects) ? raw.recentProjects : [];
  const existing = loadRecentProjects();
  const byId = new Map<string, RecentProjectEntry>();
  for (const r of existing) byId.set(r.id, r);
  let importedCount = 0;
  for (const entry of incoming) {
    if (!entry || !entry.state || !entry.state.project) continue;
    const id = entry.id || `${entry.projectNumber ?? ''}::${entry.name ?? 'project'}`.toLowerCase();
    byId.set(id, { ...entry, id });
    importedCount++;
  }
  const merged = Array.from(byId.values())
    .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''))
    .slice(0, MAX_RECENTS);
  try {
    window.localStorage.setItem(RECENTS_KEY, JSON.stringify(merged));
  } catch {
    // ignore storage quota errors
  }
  return {
    recents: merged,
    importedCount,
    currentProject: raw.currentProject ?? undefined,
  };
}
