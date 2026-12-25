import { NasState, NavSectionId } from '../types/nas';

export type AlertSourceCategory =
  | 'storage'
  | 'smart'
  | 'ups'
  | 'security'
  | 'containers'
  | 'system';

export type AlertSeverity = 'critical' | 'warn' | 'info' | 'ok';

export interface UnifiedAlertItem {
  id: string;
  source: AlertSourceCategory;
  severity: AlertSeverity;
  title: string;
  detail: string;
  timestamp: string;
  targetSection: NavSectionId;
  targetSubTab?: string | null;
  acknowledged?: boolean;
  origin: 'live-state' | 'inbox';
}

export interface QuietHoursConfig {
  enabled: boolean;
  startHour: number; // 0-23
  endHour: number; // 0-23
  allowCriticalBypass: boolean;
}

export interface AlertMuteState {
  /** Epoch ms until which all non-bypassed alerts are muted; -1 = indefinite; null = inactive */
  globalMuteUntil: number | null;
  /** Per-source mute expiry epoch ms (-1 = indefinite) */
  mutedSources: Partial<Record<AlertSourceCategory, number>>;
  /** Locally acknowledged alert IDs */
  acknowledgedIds: string[];
  /** Quiet hours configuration */
  quietHours: QuietHoursConfig;
}

export const ALERT_SOURCE_META: Record<
  AlertSourceCategory,
  { label: string; shortLabel: string; description: string }
> = {
  storage: {
    label: 'Speicher & ZFS',
    shortLabel: 'Speicher',
    description: 'Pools, ZFS-Scrubs, Kapazität & Backup-Hinweise',
  },
  smart: {
    label: 'SMART & NVMe',
    shortLabel: 'SMART',
    description: 'Ausfallprognose, Sektoren, Wear-Level & NVMe-Temperatur',
  },
  ups: {
    label: 'USV & Energie',
    shortLabel: 'USV',
    description: 'NUT-USV-Status, Akkustand, Stromausfall & Shutdown-Kaskade',
  },
  security: {
    label: 'Sicherheit & Audit',
    shortLabel: 'Sicherheit',
    description: 'PQC-Profil, Tresore, Firewall, Login- & Audit-Ereignisse',
  },
  containers: {
    label: 'Container & VMs',
    shortLabel: 'Container',
    description: 'Docker Compose, LXC-Container & KVM-Instanzen',
  },
  system: {
    label: 'System & Updates',
    shortLabel: 'System',
    description: 'Arch-Pacman-Updates, Kernel-Boot-Lifecycle & Dienste',
  },
};

export const ALERT_SOURCE_ORDER: AlertSourceCategory[] = [
  'storage',
  'smart',
  'ups',
  'security',
  'containers',
  'system',
];

export interface SnoozePreset {
  id: string;
  label: string;
  durationMs: number; // -1 = indefinite
}

export const SNOOZE_PRESETS: SnoozePreset[] = [
  { id: '15m', label: '15 Min', durationMs: 15 * 60 * 1000 },
  { id: '1h', label: '1 Std', durationMs: 60 * 60 * 1000 },
  { id: '8h', label: '8 Std', durationMs: 8 * 60 * 60 * 1000 },
  { id: '24h', label: '24 Std', durationMs: 24 * 60 * 60 * 1000 },
  { id: 'indefinite', label: 'Bis Aufhebung', durationMs: -1 },
];

export const DEFAULT_ALERT_MUTE_STATE: AlertMuteState = {
  globalMuteUntil: null,
  mutedSources: {},
  acknowledgedIds: [],
  quietHours: {
    enabled: false,
    startHour: 22,
    endHour: 7,
    allowCriticalBypass: true,
  },
};

const STORAGE_KEY = 'arctisos.alertCenter.mute.v1';

export function loadAlertMuteState(): AlertMuteState {
  if (typeof window === 'undefined' || !window.localStorage) {
    return DEFAULT_ALERT_MUTE_STATE;
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_ALERT_MUTE_STATE;
    const parsed = JSON.parse(raw) as Partial<AlertMuteState>;
    return {
      globalMuteUntil:
        typeof parsed.globalMuteUntil === 'number' ? parsed.globalMuteUntil : null,
      mutedSources:
        parsed.mutedSources && typeof parsed.mutedSources === 'object'
          ? parsed.mutedSources
          : {},
      acknowledgedIds: Array.isArray(parsed.acknowledgedIds)
        ? parsed.acknowledgedIds.filter((x): x is string => typeof x === 'string')
        : [],
      quietHours: {
        enabled: Boolean(parsed.quietHours?.enabled),
        startHour:
          typeof parsed.quietHours?.startHour === 'number'
            ? Math.min(23, Math.max(0, Math.floor(parsed.quietHours.startHour)))
            : 22,
        endHour:
          typeof parsed.quietHours?.endHour === 'number'
            ? Math.min(23, Math.max(0, Math.floor(parsed.quietHours.endHour)))
            : 7,
        allowCriticalBypass:
          parsed.quietHours?.allowCriticalBypass !== undefined
            ? Boolean(parsed.quietHours.allowCriticalBypass)
            : true,
      },
    };
  } catch {
    return DEFAULT_ALERT_MUTE_STATE;
  }
}

export function saveAlertMuteState(next: AlertMuteState): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore quota errors
  }
}

export function computeMuteUntil(durationMs: number, nowMs = Date.now()): number {
  return durationMs === -1 ? -1 : nowMs + durationMs;
}

export function isMuteActive(until: number | null | undefined, nowMs = Date.now()): boolean {
  if (until === null || until === undefined) return false;
  if (until === -1) return true;
  return until > nowMs;
}

export function isWithinQuietHours(qh: QuietHoursConfig, now: Date = new Date()): boolean {
  if (!qh.enabled) return false;
  const h = now.getHours();
  if (qh.startHour === qh.endHour) return true;
  if (qh.startHour < qh.endHour) {
    return h >= qh.startHour && h < qh.endHour;
  }
  // Overnight window (e.g. 22:00 -> 07:00)
  return h >= qh.startHour || h < qh.endHour;
}

export function isAlertSuppressed(
  item: Pick<UnifiedAlertItem, 'source' | 'severity'>,
  muteState: AlertMuteState,
  now: Date = new Date()
): { suppressed: boolean; reason: 'global' | 'source' | 'quiet-hours' | null } {
  const nowMs = now.getTime();
  if (isMuteActive(muteState.globalMuteUntil, nowMs)) {
    return { suppressed: true, reason: 'global' };
  }
  if (isMuteActive(muteState.mutedSources[item.source], nowMs)) {
    return { suppressed: true, reason: 'source' };
  }
  if (isWithinQuietHours(muteState.quietHours, now)) {
    if (item.severity === 'critical' && muteState.quietHours.allowCriticalBypass) {
      return { suppressed: false, reason: null };
    }
    return { suppressed: true, reason: 'quiet-hours' };
  }
  return { suppressed: false, reason: null };
}

export function formatMuteRemaining(until: number | null | undefined, nowMs = Date.now()): string {
  if (!isMuteActive(until, nowMs)) return '';
  if (until === -1) return 'Bis Aufhebung';
  const diffMin = Math.max(1, Math.ceil(((until as number) - nowMs) / 60000));
  if (diffMin < 60) return `noch ${diffMin} Min`;
  const hours = Math.floor(diffMin / 60);
  const mins = diffMin % 60;
  return mins > 0 ? `noch ${hours} Std ${mins} Min` : `noch ${hours} Std`;
}

export function formatHour(hour: number): string {
  return `${String(Math.min(23, Math.max(0, Math.floor(hour)))).padStart(2, '0')}:00`;
}

export function mapCategoryToAlertSource(
  category?: string,
  targetSection?: string
): AlertSourceCategory {
  const c = (category || '').toLowerCase();
  const s = (targetSection || '').toLowerCase();
  if (c.includes('smart') || c.includes('nvme') || s === 'smartctl' || s === 'sensors') {
    return 'smart';
  }
  if (c.includes('usv') || c.includes('ups') || c.includes('energie') || s === 'operations') {
    return 'ups';
  }
  if (
    c.includes('sicher') ||
    c.includes('security') ||
    c.includes('pqc') ||
    c.includes('audit') ||
    c.includes('vault') ||
    s === 'security'
  ) {
    return 'security';
  }
  if (c.includes('docker') || c.includes('container') || c.includes('vm') || c.includes('lxc') || s === 'docker') {
    return 'containers';
  }
  if (c.includes('backup') || c.includes('zfs') || c.includes('pool') || c.includes('storage') || s === 'storage' || s === 'backups') {
    return 'storage';
  }
  return 'system';
}

export function buildUnifiedStateAlerts(state: NasState): UnifiedAlertItem[] {
  const nowIso = new Date().toISOString();
  const items: UnifiedAlertItem[] = [];

  // 1. SMART & NVMe alerts
  const failedDisks = state.disks.filter((d) => d.healthStatus === 'FEHLER');
  const warningDisks = state.disks.filter((d) => {
    if (d.healthStatus === 'WARNUNG') return true;
    return d.smartAttributes.some((a) => a.status === 'WARN' || a.status === 'CRIT');
  });
  if (failedDisks.length > 0) {
    items.push({
      id: 'state-smart-failed',
      source: 'smart',
      severity: 'critical',
      title: `SMART Ausfallrisiko (${failedDisks.length} Laufwerk)`,
      detail: `${failedDisks.map((d) => d.devicePath).join(', ')} meldet kritischen SMART-Zustand — Sofort-Austausch empfohlen.`,
      timestamp: nowIso,
      targetSection: 'smartctl',
      origin: 'live-state',
    });
  }
  if (warningDisks.length > 0) {
    items.push({
      id: 'state-smart-warn',
      source: 'smart',
      severity: 'warn',
      title: `SMART-Prognose Hinweis (${warningDisks.length} Laufwerk)`,
      detail: `${warningDisks.map((d) => `${d.devicePath} (${d.temperatureC}°C)`).join(', ')} zeigt erhöhte Sektor- oder Temperaturwerte.`,
      timestamp: nowIso,
      targetSection: 'smartctl',
      origin: 'live-state',
    });
  }

  // 2. UPS / NUT Resilience alerts
  const upsStatus = (state.upsNut.status || '').toUpperCase();
  const upsOnBattery = upsStatus.includes('OB') || upsStatus.includes('LB');
  const upsCritical = upsStatus.includes('LB') || state.upsNut.batteryChargePct < 30;
  items.push({
    id: 'state-ups-status',
    source: 'ups',
    severity: upsCritical ? 'critical' : upsOnBattery ? 'warn' : 'ok',
    title: upsOnBattery
      ? `USV im Batteriebetrieb (${state.upsNut.batteryChargePct}%)`
      : `USV ${state.upsNut.status} · Resilienz bereit`,
    detail: `${state.upsNut.model} · ${state.upsNut.batteryChargePct}% Akku (${state.upsNut.runtimeMinutes} Min Restlaufzeit · Last ${state.upsNut.loadPct}%)`,
    timestamp: nowIso,
    targetSection: 'operations',
    origin: 'live-state',
  });

  // 3. Storage & ZFS Pools
  const degradedPools = state.pools.filter((p) => p.status !== 'ONLINE');
  if (degradedPools.length > 0) {
    items.push({
      id: 'state-pool-degraded',
      source: 'storage',
      severity: 'critical',
      title: `Speicherpool degradiert (${degradedPools.map((p) => p.name).join(', ')})`,
      detail: 'Redundanz eingeschränkt — ZFS-Topologie und Resilver-Status im Speicher-Manager prüfen.',
      timestamp: nowIso,
      targetSection: 'storage',
      origin: 'live-state',
    });
  }
  const highUsagePools = state.pools.filter((p) => p.totalGb > 0 && p.usedGb / p.totalGb >= 0.8);
  if (highUsagePools.length > 0) {
    items.push({
      id: 'state-pool-usage',
      source: 'storage',
      severity: 'warn',
      title: `Pool-Auslastung über 80 % (${highUsagePools.map((p) => p.name).join(', ')})`,
      detail: 'Für optimale ZFS-Copy-on-Write-Leistung mindestens 15–20 % freien Platz vorhalten.',
      timestamp: nowIso,
      targetSection: 'storage',
      origin: 'live-state',
    });
  }

  // 4. Security & Vaults
  const mountedVcCount = state.veraCryptContainers.filter((v) => v.mounted).length;
  items.push({
    id: 'state-vc-status',
    source: 'security',
    severity: 'ok',
    title: 'VeraCrypt & Bitwarden Tresore',
    detail: `${mountedVcCount} verschlüsselte Container aktiv eingebunden · PQC ${state.pqcSecurity.kemAlgorithm}.`,
    timestamp: nowIso,
    targetSection: 'storage',
    origin: 'live-state',
  });

  // 5. Containers & VMs
  const stoppedContainers = state.dockerContainers.filter((c) => c.status !== 'running');
  if (stoppedContainers.length > 0) {
    items.push({
      id: 'state-containers-stopped',
      source: 'containers',
      severity: 'info',
      title: `${stoppedContainers.length} Container angehalten`,
      detail: `${stoppedContainers.slice(0, 3).map((c) => c.name).join(', ')} derzeit nicht gestartet.`,
      timestamp: nowIso,
      targetSection: 'docker',
      origin: 'live-state',
    });
  }

  // 6. System & Boot-Environments / Kernel
  if (state.bootEnvironments.length > 0) {
    items.push({
      id: 'state-boot-lifecycle',
      source: 'system',
      severity: 'info',
      title: `Arch-Kernel ${state.archKernel} · ${state.bootEnvironments.length} Boot-Snapshots`,
      detail: 'Boot-Lifecycle & Pre-Update-Rollback für kontrollierte Pacman-Live-Upgrades bereit.',
      timestamp: nowIso,
      targetSection: 'updates',
      origin: 'live-state',
    });
  }

  return items;
}
