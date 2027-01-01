import type { ProjectState, ScheduleItem } from './types';

const STORAGE_KEY = 'header-schedule-selector.project.v2';

export const DEFAULT_PROJECT_STATE: ProjectState = {
  project: {
    projectNumber: '',
    name: '',
    address: '',
    designer: '',
    heatedSnow: 30,
    unheatedSnow: 40,
    defaultExposure: 'C',
    defaultRoofTrib: 10,
    defaultFloorTrib: 20,
    defaultWallHeightFt: 0,
  },
  items: [],
};

export function loadProjectState(): ProjectState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PROJECT_STATE;
    const parsed = JSON.parse(raw) as Partial<ProjectState>;
    if (!parsed || typeof parsed !== 'object') return DEFAULT_PROJECT_STATE;
    const def = DEFAULT_PROJECT_STATE.project;
    return {
      project: {
        projectNumber:
          typeof parsed.project?.projectNumber === 'string'
            ? parsed.project.projectNumber
            : def.projectNumber,
        name: typeof parsed.project?.name === 'string' ? parsed.project.name : def.name,
        address: typeof parsed.project?.address === 'string' ? parsed.project.address : def.address,
        designer:
          typeof parsed.project?.designer === 'string' ? parsed.project.designer : def.designer,
        heatedSnow:
          typeof parsed.project?.heatedSnow === 'number'
            ? parsed.project.heatedSnow
            : def.heatedSnow,
        unheatedSnow:
          typeof parsed.project?.unheatedSnow === 'number'
            ? parsed.project.unheatedSnow
            : def.unheatedSnow,
        defaultExposure:
          parsed.project?.defaultExposure === 'B' ||
          parsed.project?.defaultExposure === 'C' ||
          parsed.project?.defaultExposure === 'D'
            ? parsed.project.defaultExposure
            : def.defaultExposure,
        defaultRoofTrib:
          typeof parsed.project?.defaultRoofTrib === 'number'
            ? parsed.project.defaultRoofTrib
            : def.defaultRoofTrib,
        defaultFloorTrib:
          typeof parsed.project?.defaultFloorTrib === 'number'
            ? parsed.project.defaultFloorTrib
            : def.defaultFloorTrib,
        defaultWallHeightFt:
          typeof parsed.project?.defaultWallHeightFt === 'number'
            ? parsed.project.defaultWallHeightFt
            : def.defaultWallHeightFt,
      },
      items: Array.isArray(parsed.items) ? (parsed.items as ScheduleItem[]) : [],
    };
  } catch {
    return DEFAULT_PROJECT_STATE;
  }
}

export function saveProjectState(state: ProjectState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota or private browsing errors gracefully.
  }
}

export function nextSuggestedMark(items: readonly ScheduleItem[], level?: string): string {
  const lvlLower = (level ?? '').toLowerCase();
  const levelDigit =
    lvlLower.includes('third') || lvlLower.includes('3')
      ? 3
      : lvlLower.includes('second') || lvlLower.includes('2')
        ? 2
        : 1;
  const baseNum = levelDigit * 100;
  let maxNum = baseNum;
  for (const item of items) {
    const match = /^HB(\d+)$/i.exec(item.mark.trim());
    if (match) {
      const n = Number.parseInt(match[1], 10);
      if (Math.floor(n / 100) === levelDigit && n > maxNum) maxNum = n;
    }
  }
  return `HB${maxNum + 1}`;
}

export function sortItemsByLevel(items: readonly ScheduleItem[]): ScheduleItem[] {
  return [...items].sort((a, b) => {
    const levelA = (a.level ?? '').trim();
    const levelB = (b.level ?? '').trim();

    if (levelA && !levelB) return -1;
    if (!levelA && levelB) return 1;
    if (levelA !== levelB) {
      const cmp = levelA.localeCompare(levelB, undefined, { numeric: true, sensitivity: 'base' });
      if (cmp !== 0) return cmp;
    }

    return a.mark.localeCompare(b.mark, undefined, { numeric: true, sensitivity: 'base' });
  });
}

export function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `item-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}
