import type { NavSectionId } from '../types/nas';

export type WindowTilingPreset = 'full' | 'split-50' | 'split-65' | 'quad';

export interface VirtualWorkspaceSlot {
  id: 'ws-1' | 'ws-2' | 'ws-3' | 'ws-4';
  index: 1 | 2 | 3 | 4;
  label: string;
  shortLabel: string;
  openAppIds: NavSectionId[];
  activeAppId: NavSectionId | null;
  secondaryAppId: NavSectionId | null;
  tilingPreset: WindowTilingPreset;
}

export interface DesktopWorkspaceTilingState {
  activeWorkspaceId: VirtualWorkspaceSlot['id'];
  workspaces: VirtualWorkspaceSlot[];
}

export interface DesktopShortcutItem {
  id: string;
  keys: string;
  label: string;
  category: 'Navigation' | 'Arbeitsbereiche' | 'Tiling' | 'v3.24.0 Studios';
  description: string;
  actionType: 'event' | 'workspace' | 'tiling' | 'command-palette';
  actionValue: string;
}

export const WORKSPACE_TILING_STORAGE_KEY = 'arctis_workspaces_tiling_v1';

export function createDefaultWorkspaceTilingState(): DesktopWorkspaceTilingState {
  return {
    activeWorkspaceId: 'ws-1',
    workspaces: [
      {
        id: 'ws-1',
        index: 1,
        label: 'Alltag & Fokus',
        shortLabel: '1 Alltag',
        openAppIds: ['dashboard'],
        activeAppId: null,
        secondaryAppId: null,
        tilingPreset: 'full',
      },
      {
        id: 'ws-2',
        index: 2,
        label: 'Speicher & Bare-Metal',
        shortLabel: '2 Speicher',
        openAppIds: ['storage', 'smartctl', 'pxe'],
        activeAppId: 'storage',
        secondaryAppId: 'smartctl',
        tilingPreset: 'split-50',
      },
      {
        id: 'ws-3',
        index: 3,
        label: 'Heimnetz & Smart-Home',
        shortLabel: '3 Heimnetz',
        openAppIds: ['network', 'security'],
        activeAppId: 'network',
        secondaryAppId: 'security',
        tilingPreset: 'split-65',
      },
      {
        id: 'ws-4',
        index: 4,
        label: 'Medien & KI-Labor',
        shortLabel: '4 Labor',
        openAppIds: ['docker', 'virtualization'],
        activeAppId: 'docker',
        secondaryAppId: 'virtualization',
        tilingPreset: 'quad',
      },
    ],
  };
}

export function loadWorkspaceTilingState(): DesktopWorkspaceTilingState {
  const fallback = createDefaultWorkspaceTilingState();
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(WORKSPACE_TILING_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<DesktopWorkspaceTilingState>;
    if (!Array.isArray(parsed.workspaces) || parsed.workspaces.length !== 4) return fallback;
    const activeId = parsed.activeWorkspaceId;
    const validActive = parsed.workspaces.some((w) => w.id === activeId) ? activeId! : 'ws-1';
    return {
      activeWorkspaceId: validActive,
      workspaces: parsed.workspaces.map((ws, idx) => ({
        ...fallback.workspaces[idx],
        ...ws,
        openAppIds: Array.isArray(ws.openAppIds) ? ws.openAppIds : fallback.workspaces[idx].openAppIds,
        tilingPreset:
          ws.tilingPreset === 'full' ||
          ws.tilingPreset === 'split-50' ||
          ws.tilingPreset === 'split-65' ||
          ws.tilingPreset === 'quad'
            ? ws.tilingPreset
            : fallback.workspaces[idx].tilingPreset,
      })),
    };
  } catch {
    return fallback;
  }
}

export function saveWorkspaceTilingState(state: DesktopWorkspaceTilingState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(WORKSPACE_TILING_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

export function getTilingGridClass(preset: WindowTilingPreset): {
  primaryColClass: string;
  secondaryColClass: string;
  isSplit: boolean;
  label: string;
} {
  if (preset === 'split-50') {
    return {
      primaryColClass: 'lg:w-1/2',
      secondaryColClass: 'lg:w-1/2',
      isSplit: true,
      label: '50/50 Split',
    };
  }
  if (preset === 'split-65') {
    return {
      primaryColClass: 'lg:w-[65%]',
      secondaryColClass: 'lg:w-[35%]',
      isSplit: true,
      label: '65/35 Fokus',
    };
  }
  if (preset === 'quad') {
    return {
      primaryColClass: 'lg:w-1/2',
      secondaryColClass: 'lg:w-1/2',
      isSplit: true,
      label: '2×2 Kacheln',
    };
  }
  return {
    primaryColClass: 'w-full',
    secondaryColClass: 'hidden',
    isSplit: false,
    label: 'Vollbild',
  };
}

export const DESKTOP_SHORTCUT_CATALOG: DesktopShortcutItem[] = [
  {
    id: 'sc-cmd-k',
    keys: 'Strg+K',
    label: 'Command-Palette öffnen',
    category: 'Navigation',
    description: 'Globale Suche über alle Module, Dienste und Studio-Modals.',
    actionType: 'command-palette',
    actionValue: 'open',
  },
  {
    id: 'sc-hud',
    keys: 'Alt+K / ?',
    label: 'Shortcut-HUD ein-/ausblenden',
    category: 'Navigation',
    description: 'Zeigt alle Tastenkürzel, Arbeitsbereiche und Tiling-Layouts.',
    actionType: 'event',
    actionValue: 'arctis:open-shortcut-hud',
  },
  {
    id: 'sc-ws-1',
    keys: 'Alt+1',
    label: 'Arbeitsbereich 1: Alltag & Fokus',
    category: 'Arbeitsbereiche',
    description: 'Wechselt zum Desktop- und Alltags-Fokus-Arbeitsbereich.',
    actionType: 'workspace',
    actionValue: 'ws-1',
  },
  {
    id: 'sc-ws-2',
    keys: 'Alt+2',
    label: 'Arbeitsbereich 2: Speicher & Bare-Metal',
    category: 'Arbeitsbereiche',
    description: 'Öffnet Speicher-Pools und SMART-Diagnose im 50/50-Split.',
    actionType: 'workspace',
    actionValue: 'ws-2',
  },
  {
    id: 'sc-ws-3',
    keys: 'Alt+3',
    label: 'Arbeitsbereich 3: Heimnetz & Smart-Home',
    category: 'Arbeitsbereiche',
    description: 'Öffnet Netzwerk/VPN und Abwehr & 2FA im 65/35-Fokus-Split.',
    actionType: 'workspace',
    actionValue: 'ws-3',
  },
  {
    id: 'sc-ws-4',
    keys: 'Alt+4',
    label: 'Arbeitsbereich 4: Medien & KI-Labor',
    category: 'Arbeitsbereiche',
    description: 'Öffnet Docker-Container und KVM-VMs im 2×2-Kachel-Modus.',
    actionType: 'workspace',
    actionValue: 'ws-4',
  },
  {
    id: 'sc-tile-full',
    keys: 'Alt+M',
    label: 'Tiling: Vollbild-Fokus',
    category: 'Tiling',
    description: 'Maximiert das aktive Studio auf die volle Fensterbreite.',
    actionType: 'tiling',
    actionValue: 'full',
  },
  {
    id: 'sc-tile-50',
    keys: 'Alt+S',
    label: 'Tiling: 50/50 Split-View',
    category: 'Tiling',
    description: 'Teilt das App-Fenster symmetrisch in zwei gleich große Ansichten.',
    actionType: 'tiling',
    actionValue: 'split-50',
  },
  {
    id: 'sc-tile-65',
    keys: 'Alt+F',
    label: 'Tiling: 65/35 Fokus-Split',
    category: 'Tiling',
    description: 'Hauptansicht 65 % links, Live-Begleitansicht 35 % rechts.',
    actionType: 'tiling',
    actionValue: 'split-65',
  },
  {
    id: 'sc-tile-quad',
    keys: 'Alt+Q',
    label: 'Tiling: 2×2 Studio-Kacheln',
    category: 'Tiling',
    description: 'Aktiviert den kompakten Kachel-Verbund mit Telemetrie-Leiste.',
    actionType: 'tiling',
    actionValue: 'quad',
  },
  {
    id: 'sc-pxe',
    keys: 'Studio',
    label: 'Bare-Metal-PXE, Secure-Boot & Burn-In',
    category: 'v3.24.0 Studios',
    description: 'iPXE-Netboot-Server, UEFI sbctl-Signierung und SMART/Burn-In-Prüfstand.',
    actionType: 'event',
    actionValue: 'arctis:open-pxe-baremetal',
  },
  {
    id: 'sc-nvr',
    keys: 'Studio',
    label: 'Lokales NVR-Kamera- & Frigate-Studio',
    category: 'v3.24.0 Studios',
    description: 'RTSP/ONVIF-Kameras, lokale KI-Detektoren und ZFS-Retention-Quotas.',
    actionType: 'event',
    actionValue: 'arctis:open-nvr-frigate',
  },
  {
    id: 'sc-smarthome',
    keys: 'Studio',
    label: 'Smart-Home-, MQTT-, Zigbee- & Matter-Zentrale',
    category: 'v3.24.0 Studios',
    description: 'Lokaler Mosquitto-Broker, USB-Koordinator und Matter-OTBR-Bridge.',
    actionType: 'event',
    actionValue: 'arctis:open-smarthome-gateway',
  },
  {
    id: 'sc-edge-ai',
    keys: 'Studio',
    label: 'Lokale Edge-KI-Konsole (Ollama, Whisper & OCR)',
    category: 'v3.24.0 Studios',
    description: 'Lokale LLM-Modelle, VRAM-Budget, Audio-Transkription und OCR-Suche.',
    actionType: 'event',
    actionValue: 'arctis:open-edge-ai-console',
  },
];
