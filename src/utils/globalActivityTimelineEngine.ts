import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import { NasState } from '../types/nas';
import { sha256HexSync } from './systemHandoverPassport';

export type ActivityCategory = 'storage' | 'security' | 'network' | 'backup' | 'hardware' | 'quota';
export type ActivitySeverity = 'info' | 'warn' | 'critical';

export interface GlobalActivityEvent {
  id: string;
  tsIso: string;
  category: ActivityCategory;
  severity: ActivitySeverity;
  actor: string;
  summary: string;
}

export function buildInitialActivityTimeline(nasState: NasState): GlobalActivityEvent[] {
  const poolCount = nasState.pools?.length || 1;
  const vmCount = nasState.kvmVms?.length || 0;
  return [
    {
      id: 'ev-hw-nvme',
      tsIso: '2026-12-25T05:18:00.000Z',
      category: 'hardware',
      severity: 'info',
      actor: 'smartd',
      summary: 'NVMe SMART & PCIe-Link-Prüfung abgeschlossen (Samsung PM9A3 Gen4 x4, Wear 8 %).',
    },
    {
      id: 'ev-storage-snap',
      tsIso: '2026-12-25T04:45:00.000Z',
      category: 'storage',
      severity: 'info',
      actor: 'autopilot',
      summary: `Automatisierte Snapshots über ${poolCount} Speicher-Pool(s) erstellt (0 Fehler).`,
    },
    {
      id: 'ev-quota-warn',
      tsIso: '2026-12-25T03:30:00.000Z',
      category: 'quota',
      severity: 'warn',
      actor: 'quota-guard',
      summary: 'Team-Dataset tank/team/studio überschreitet 80 % Soft-Limit (4920 / 6000 GiB).',
    },
    {
      id: 'ev-sec-fido',
      tsIso: '2026-12-25T02:15:00.000Z',
      category: 'security',
      severity: 'info',
      actor: 'zero-trust',
      summary: 'FIDO2 Hardware-Key & OpenSSH-CA Zertifikatsstatus verifiziert.',
    },
    {
      id: 'ev-net-mesh',
      tsIso: '2026-12-25T01:40:00.000Z',
      category: 'network',
      severity: 'info',
      actor: 'wireguard',
      summary: `WireGuard-Mesh-Handshake aktiv · ${vmCount} KVM-VMs über Bridge erreichbar.`,
    },
    {
      id: 'ev-backup-rclone',
      tsIso: '2026-12-25T00:30:00.000Z',
      category: 'backup',
      severity: 'info',
      actor: 'rclone-crypt',
      summary: 'Offsite-Sync verschlüsselt abgeschlossen (SHA-256 Prüfsummen identisch).',
    },
  ];
}

export function filterActivityTimeline(
  events: GlobalActivityEvent[],
  category: ActivityCategory | 'all',
  severity: ActivitySeverity | 'all',
  query: string
): GlobalActivityEvent[] {
  const q = query.trim().toLowerCase();
  return events.filter((ev) => {
    if (category !== 'all' && ev.category !== category) return false;
    if (severity !== 'all' && ev.severity !== severity) return false;
    if (!q) return true;
    return `${ev.summary} ${ev.actor} ${ev.category}`.toLowerCase().includes(q);
  });
}

export function buildActivityTimelineEvidenceReport(
  hostname: string,
  events: GlobalActivityEvent[],
  retentionDays = 90
): { filename: string; text: string; sha256: string } {
  const warnCount = events.filter((e) => e.severity === 'warn').length;
  const critCount = events.filter((e) => e.severity === 'critical').length;
  const unsigned = [
    '========================================================================',
    `  ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — Globaler Live-Aktivitäts- & Audit-Zeitstrahl`,
    '========================================================================',
    `Host: ${hostname} | Ereignisse: ${events.length} | Warnungen: ${warnCount} | Kritisch: ${critCount} | Aufbewahrung: ${retentionDays} T`,
    '',
    ...events.slice(0, 20).map((e) => `  [${e.severity.toUpperCase()}] ${e.tsIso} · ${e.category} · ${e.actor} — ${e.summary}`),
  ].join('\n');
  const sha256 = sha256HexSync(unsigned);
  return {
    filename: `arctisos-activity-timeline-${hostname}.txt`,
    text: `${unsigned}\nSHA-256: ${sha256}\n`,
    sha256,
  };
}
