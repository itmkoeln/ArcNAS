import type { NavSectionId } from '../types/nas';
import type { CircleDockGlassPreset, CircleDockMode } from './circleDockStore';

export type SplitRatioPreset = '50-50' | '60-40' | '40-60' | '65-35' | 'quad';

export interface DesktopWorkspaceProfile {
  id: string;
  name: string;
  description: string;
  primarySection: NavSectionId;
  splitSection: NavSectionId | null;
  splitRatio: SplitRatioPreset;
  dockMode: CircleDockMode;
  dockSubRingId: string | null;
  dockGlassPreset: CircleDockGlassPreset;
  dockHudEnabled: boolean;
  builtin?: boolean;
  updatedAtIso: string;
}

export interface WorkspaceProfilesStoreState {
  activeProfileId: string | null;
  profiles: DesktopWorkspaceProfile[];
}

export const WORKSPACE_PROFILES_STORAGE_KEY = 'arctis_workspace_profiles_v314';

export const BUILTIN_WORKSPACE_PROFILES: DesktopWorkspaceProfile[] = [
  {
    id: 'ws-storage-repl',
    name: 'Storage & Replikation',
    description: 'ZFS/Btrfs-Pools links, Snapshots & Offsite-Sync rechts + Speicher-Ring.',
    primarySection: 'storage',
    splitSection: 'snapshots',
    splitRatio: '50-50',
    dockMode: 'stacks',
    dockSubRingId: 'stack-storage',
    dockGlassPreset: 'frost',
    dockHudEnabled: true,
    builtin: true,
    updatedAtIso: '2026-12-24T08:00:00.000Z',
  },
  {
    id: 'ws-container-ops',
    name: 'Container & Ops',
    description: 'Docker-Stacks links, Netzwerk/WireGuard rechts + Betrieb-Ring.',
    primarySection: 'docker',
    splitSection: 'network',
    splitRatio: '60-40',
    dockMode: 'stacks',
    dockSubRingId: 'stack-ops',
    dockGlassPreset: 'obsidian',
    dockHudEnabled: true,
    builtin: true,
    updatedAtIso: '2026-12-24T08:00:00.000Z',
  },
  {
    id: 'ws-security-cve',
    name: 'Sicherheit & CVE',
    description: 'Security-Dashboard links, Updates rechts + Sicherheits-Ring.',
    primarySection: 'security',
    splitSection: 'updates',
    splitRatio: '50-50',
    dockMode: 'stacks',
    dockSubRingId: 'stack-security',
    dockGlassPreset: 'crystal',
    dockHudEnabled: true,
    builtin: true,
    updatedAtIso: '2026-12-24T08:00:00.000Z',
  },
  {
    id: 'ws-sre-command',
    name: 'SRE & Thermik-Cockpit',
    description: 'Dashboard links, Sensoren & Hardware rechts + SRE-Ring.',
    primarySection: 'dashboard',
    splitSection: 'sensors',
    splitRatio: '60-40',
    dockMode: 'stacks',
    dockSubRingId: 'stack-sre',
    dockGlassPreset: 'frost',
    dockHudEnabled: true,
    builtin: true,
    updatedAtIso: '2026-12-24T08:00:00.000Z',
  },
];

export function createDefaultWorkspaceProfilesState(): WorkspaceProfilesStoreState {
  return {
    activeProfileId: null,
    profiles: [...BUILTIN_WORKSPACE_PROFILES],
  };
}

export function mergeWithBuiltinProfiles(
  customOrRemote: DesktopWorkspaceProfile[]
): DesktopWorkspaceProfile[] {
  const map = new Map<string, DesktopWorkspaceProfile>();
  for (const b of BUILTIN_WORKSPACE_PROFILES) {
    map.set(b.id, b);
  }
  for (const p of customOrRemote) {
    if (p && p.id && p.name) {
      map.set(p.id, { ...p, builtin: BUILTIN_WORKSPACE_PROFILES.some((b) => b.id === p.id) });
    }
  }
  return Array.from(map.values());
}

export function loadWorkspaceProfilesLocal(): WorkspaceProfilesStoreState {
  if (typeof window === 'undefined') return createDefaultWorkspaceProfilesState();
  try {
    const raw = window.localStorage.getItem(WORKSPACE_PROFILES_STORAGE_KEY);
    if (!raw) return createDefaultWorkspaceProfilesState();
    const parsed = JSON.parse(raw) as Partial<WorkspaceProfilesStoreState>;
    const profiles = Array.isArray(parsed.profiles)
      ? mergeWithBuiltinProfiles(parsed.profiles as DesktopWorkspaceProfile[])
      : [...BUILTIN_WORKSPACE_PROFILES];
    return {
      activeProfileId: typeof parsed.activeProfileId === 'string' ? parsed.activeProfileId : null,
      profiles,
    };
  } catch {
    return createDefaultWorkspaceProfilesState();
  }
}

export function saveWorkspaceProfilesLocal(state: WorkspaceProfilesStoreState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(WORKSPACE_PROFILES_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota
  }
}

export function createCustomWorkspaceProfile(
  input: Omit<DesktopWorkspaceProfile, 'id' | 'builtin' | 'updatedAtIso'>
): DesktopWorkspaceProfile {
  const cleanName = input.name.trim().slice(0, 48) || 'Mein Workspace';
  return {
    ...input,
    name: cleanName,
    id: `ws-custom-${Date.now().toString(36)}`,
    builtin: false,
    updatedAtIso: new Date().toISOString(),
  };
}

export function removeCustomWorkspaceProfile(
  state: WorkspaceProfilesStoreState,
  profileId: string
): WorkspaceProfilesStoreState {
  const target = state.profiles.find((p) => p.id === profileId);
  if (!target || target.builtin) return state;
  const profiles = state.profiles.filter((p) => p.id !== profileId);
  return {
    activeProfileId: state.activeProfileId === profileId ? null : state.activeProfileId,
    profiles,
  };
}
