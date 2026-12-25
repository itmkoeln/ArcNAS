import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import { NasState, NavSectionId } from '../types/nas';
import { sha256HexSync } from './systemHandoverPassport';

export type DailyFocusTaskId =
  | 'storage-health'
  | 'updates-mainline'
  | 'backups-offsite'
  | 'zero-trust-keys'
  | 'live-topology'
  | 'emergency-check';

export type DailyFocusSeverity = 'ready' | 'review' | 'action';

export interface DailyFocusTaskCard {
  id: DailyFocusTaskId;
  title: string;
  summary: string;
  metricValue: string;
  severity: DailyFocusSeverity;
  statusLabel: string;
  ctaLabel: string;
  targetSection?: NavSectionId;
  launchEvent?: string;
  completed: boolean;
}

export const DAILY_FOCUS_STORAGE_KEY = 'arctis_daily_focus_completed_v318';

export function evaluateDailyFocusTasks(
  nasState: NasState,
  completedIds: string[] = []
): DailyFocusTaskCard[] {
  const doneSet = new Set(completedIds);

  // 1. Storage pools & SMART
  const degradedPools = (nasState.pools || []).filter((p) => p.status !== 'ONLINE').length;
  const diskAlerts = (nasState.disks || []).filter(
    (d) => d.healthStatus !== 'PASSED' || d.temperatureC >= 52
  ).length;
  const storageSeverity: DailyFocusSeverity =
    degradedPools > 0 ? 'action' : diskAlerts > 0 ? 'review' : 'ready';

  // 2. Updates & GitHub Mainline
  const updatesSeverity: DailyFocusSeverity = 'ready';

  // 3. Backups & Offsite Sync
  const backups = nasState.cloudBackups || [];
  const failedBackups = backups.filter((b) => b.lastStatus === 'Warnung').length;
  const backupSeverity: DailyFocusSeverity =
    failedBackups > 0 ? 'action' : backups.length === 0 ? 'review' : 'ready';

  // 4. Zero-Trust, FIDO2 & SSH-CA
  const ransomwareOn = nasState.ransomwareGuard?.enabled !== false;
  const securitySeverity: DailyFocusSeverity = ransomwareOn ? 'ready' : 'review';

  // 5. Live Topology (Storage -> Network -> VMs)
  const totalNodes =
    (nasState.disks || []).length +
    (nasState.pools || []).length +
    (nasState.networkInterfaces || []).length +
    (nasState.dockerContainers || []).length +
    (nasState.kvmVms || []).length;
  const topoSeverity: DailyFocusSeverity = degradedPools > 0 ? 'action' : 'ready';

  // 6. Emergency & SRE Readiness
  const stoppedContainers = (nasState.dockerContainers || []).filter((c) => c.status !== 'running').length;
  const emergencySeverity: DailyFocusSeverity = stoppedContainers > 1 ? 'review' : 'ready';

  const statusText = (sev: DailyFocusSeverity) =>
    sev === 'action' ? 'Aktion erforderlich' : sev === 'review' ? 'Prüfung empfohlen' : 'Bereit';

  return [
    {
      id: 'storage-health',
      title: 'Speicherpools & Snapshots',
      summary:
        degradedPools > 0
          ? `${degradedPools} Pool(s) benötigen Aufmerksamkeit. Scrub und SMART-Werte sofort prüfen.`
          : `${(nasState.pools || []).length} Pools aktiv, ${(nasState.snapshots || []).length} Snapshots geschützt.`,
      metricValue: `${(nasState.pools || []).length} Pools · ${(nasState.disks || []).length} Laufwerke`,
      severity: storageSeverity,
      statusLabel: statusText(storageSeverity),
      ctaLabel: 'Speicher prüfen',
      targetSection: 'storage',
      completed: doneSet.has('storage-health'),
    },
    {
      id: 'updates-mainline',
      title: 'Updates & GitHub Mainline',
      summary: `Stand v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) gegen itmkoeln/ArcNAS mit SHA-256 abgleichen.`,
      metricValue: `v${ARCTIS_CURRENT_VERSION} · Mainline`,
      severity: updatesSeverity,
      statusLabel: statusText(updatesSeverity),
      ctaLabel: 'OTA-Check öffnen',
      launchEvent: 'arctis:open-github-ota',
      completed: doneSet.has('updates-mainline'),
    },
    {
      id: 'backups-offsite',
      title: 'Backups & Cloud-Sync',
      summary:
        failedBackups > 0
          ? `${failedBackups} Backup-Job(s) mit Fehler. Rclone-Crypt & Zielspeicher prüfen.`
          : `${backups.length} Sicherungsjobs eingerichtet, Offsite-Sync und Restore-Drill abrufbar.`,
      metricValue: `${backups.length} Jobs · ${failedBackups} Fehler`,
      severity: backupSeverity,
      statusLabel: statusText(backupSeverity),
      ctaLabel: 'Cloud-Sync öffnen',
      launchEvent: 'arctis:open-rclone-cloud',
      completed: doneSet.has('backups-offsite'),
    },
    {
      id: 'zero-trust-keys',
      title: 'Zero-Trust, FIDO2 & SIEM',
      summary: 'Hardware-Keys, kurzlebige SSH-CA-Zertifikate und verschlüsselten SIEM-Syslog-Export verifizieren.',
      metricValue: 'FIDO2 · SSH-CA · TLS',
      severity: securitySeverity,
      statusLabel: statusText(securitySeverity),
      ctaLabel: 'Zero-Trust öffnen',
      launchEvent: 'arctis:open-zero-trust-siem',
      completed: doneSet.has('zero-trust-keys'),
    },
    {
      id: 'live-topology',
      title: 'Interaktive Live-Topologie',
      summary: 'Abhängigkeiten von Laufwerken über Pools und Netzwerke bis zu Docker & KVM-VMs visualisieren.',
      metricValue: `${totalNodes} aktive Knoten`,
      severity: topoSeverity,
      statusLabel: statusText(topoSeverity),
      ctaLabel: 'Topologie öffnen',
      launchEvent: 'arctis:open-live-topology',
      completed: doneSet.has('live-topology'),
    },
    {
      id: 'emergency-check',
      title: 'SRE-Cockpit & Notfall-Check',
      summary: 'Nachweis-Tresor, Pre-Flight-Selbstheilung und SLA-Übersicht für ruhigen Alltagsbetrieb prüfen.',
      metricValue: `${(nasState.dockerContainers || []).length} Container · ${(nasState.kvmVms || []).length} VMs`,
      severity: emergencySeverity,
      statusLabel: statusText(emergencySeverity),
      ctaLabel: 'SRE-Cockpit öffnen',
      launchEvent: 'arctis:open-sre-command-center',
      completed: doneSet.has('emergency-check'),
    },
  ];
}

export function loadLocalDailyFocusIds(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(DAILY_FOCUS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function saveLocalDailyFocusIds(ids: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(DAILY_FOCUS_STORAGE_KEY, JSON.stringify(Array.from(new Set(ids))));
  } catch {
    // ignore storage errors
  }
}

export function buildDailyFocusEvidenceReport(
  hostname: string,
  tasks: DailyFocusTaskCard[]
): { text: string; sha256: string } {
  const completedCount = tasks.filter((t) => t.completed).length;
  const actionCount = tasks.filter((t) => t.severity === 'action').length;
  const unsigned = [
    '========================================================================',
    `  ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — Alltags-Fokus Bereitschaftsbericht`,
    '========================================================================',
    `Host:               ${hostname}`,
    `Erledigte Karten:   ${completedCount} / ${tasks.length}`,
    `Dringende Aktionen: ${actionCount}`,
    ...tasks.map(
      (t) => `  • [${t.completed ? 'ERLEDIGT' : 'OFFEN'}] ${t.title} (${t.statusLabel}) — ${t.metricValue}`
    ),
  ].join('\n');
  const sha256 = sha256HexSync(unsigned);
  return { text: `${unsigned}\nSHA-256:            ${sha256}\n`, sha256 };
}
