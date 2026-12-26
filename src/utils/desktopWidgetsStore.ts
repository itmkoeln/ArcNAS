import type { NavSectionId } from '../types/nas';
import type { CircleDockGlassPreset } from './circleDockStore';

export type DesktopWidgetId =
  | 'storage-health'
  | 'power-thermals'
  | 'ops-ingress'
  | 'systemd-pulse';

export interface DesktopWidgetPlacement {
  id: DesktopWidgetId;
  xPct: number;
  yPct: number;
  visible: boolean;
  compact: boolean;
}

export interface DesktopWidgetsStoreState {
  enabled: boolean;
  glassPreset: CircleDockGlassPreset;
  pinnedSplitTabs: NavSectionId[];
  widgets: DesktopWidgetPlacement[];
  updatedAtIso: string;
}

export const DESKTOP_WIDGETS_STORAGE_KEY = 'arctis_desktop_widgets_v315';

export const DEFAULT_PINNED_SPLIT_TABS: NavSectionId[] = [
  'dashboard',
  'storage',
  'snapshots',
  'docker',
  'network',
  'security',
];

export const DEFAULT_DESKTOP_WIDGETS: DesktopWidgetPlacement[] = [
  { id: 'storage-health', xPct: 2, yPct: 10, visible: true, compact: false },
  { id: 'systemd-pulse', xPct: 40, yPct: 10, visible: true, compact: false },
  { id: 'power-thermals', xPct: 2, yPct: 38, visible: true, compact: false },
  { id: 'ops-ingress', xPct: 40, yPct: 38, visible: true, compact: false },
];

const DESKTOP_WIDGETS_GRID_MIGRATION_KEY = 'arctis_desktop_widgets_grid_v322_migrated';

export function createDefaultDesktopWidgetsState(): DesktopWidgetsStoreState {
  return {
    enabled: true,
    glassPreset: 'frost',
    pinnedSplitTabs: [...DEFAULT_PINNED_SPLIT_TABS],
    widgets: DEFAULT_DESKTOP_WIDGETS.map((w) => ({ ...w })),
    updatedAtIso: new Date().toISOString(),
  };
}

export function sanitizeDesktopWidgetsState(
  raw: Partial<DesktopWidgetsStoreState> | null | undefined
): DesktopWidgetsStoreState {
  const defaults = createDefaultDesktopWidgetsState();
  if (!raw) return defaults;
  const preset: CircleDockGlassPreset =
    raw.glassPreset === 'crystal' || raw.glassPreset === 'obsidian' || raw.glassPreset === 'frost'
      ? raw.glassPreset
      : defaults.glassPreset;
  const rawWidgets = Array.isArray(raw.widgets) ? raw.widgets : [];
  const mergedWidgets: DesktopWidgetPlacement[] = DEFAULT_DESKTOP_WIDGETS.map((def) => {
    const found = rawWidgets.find((w) => w && w.id === def.id);
    if (!found) return { ...def };
    return {
      id: def.id,
      xPct: Math.max(2, Math.min(78, Number(found.xPct) || def.xPct)),
      yPct: Math.max(6, Math.min(76, Number(found.yPct) || def.yPct)),
      visible: found.visible !== false,
      compact: Boolean(found.compact),
    };
  });
  const pinnedSplitTabs =
    Array.isArray(raw.pinnedSplitTabs) && raw.pinnedSplitTabs.length > 0
      ? (raw.pinnedSplitTabs.slice(0, 8) as NavSectionId[])
      : defaults.pinnedSplitTabs;

  return {
    enabled: raw.enabled !== false,
    glassPreset: preset,
    pinnedSplitTabs,
    widgets: mergedWidgets,
    updatedAtIso: typeof raw.updatedAtIso === 'string' ? raw.updatedAtIso : new Date().toISOString(),
  };
}

export function loadDesktopWidgetsLocal(): DesktopWidgetsStoreState {
  if (typeof window === 'undefined') return createDefaultDesktopWidgetsState();
  try {
    const raw = window.localStorage.getItem(DESKTOP_WIDGETS_STORAGE_KEY);
    if (!raw) return createDefaultDesktopWidgetsState();
    const sanitized = sanitizeDesktopWidgetsState(JSON.parse(raw) as Partial<DesktopWidgetsStoreState>);
    const migrated = window.localStorage.getItem(DESKTOP_WIDGETS_GRID_MIGRATION_KEY) === '1';
    if (!migrated) {
      window.localStorage.setItem(DESKTOP_WIDGETS_GRID_MIGRATION_KEY, '1');
      const ops = sanitized.widgets.find((w) => w.id === 'ops-ingress');
      const pwr = sanitized.widgets.find((w) => w.id === 'power-thermals');
      const isLegacyStack =
        ops &&
        pwr &&
        Math.abs(ops.xPct - 2) <= 2 &&
        Math.abs(ops.yPct - 62) <= 4 &&
        Math.abs(pwr.xPct - 2) <= 2 &&
        Math.abs(pwr.yPct - 36) <= 4;
      if (isLegacyStack) {
        const next: DesktopWidgetsStoreState = {
          ...sanitized,
          widgets: DEFAULT_DESKTOP_WIDGETS.map((def) => {
            const existing = sanitized.widgets.find((w) => w.id === def.id);
            return { ...def, visible: existing ? existing.visible : true };
          }),
          updatedAtIso: new Date().toISOString(),
        };
        saveDesktopWidgetsLocal(next);
        return next;
      }
    }
    return sanitized;
  } catch {
    return createDefaultDesktopWidgetsState();
  }
}

export function saveDesktopWidgetsLocal(state: DesktopWidgetsStoreState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(DESKTOP_WIDGETS_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota
  }
}
