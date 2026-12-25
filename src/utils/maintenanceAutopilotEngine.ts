import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import { sha256HexSync } from './systemHandoverPassport';

export interface AutopilotPolicy {
  enabled: boolean;
  quietStart: string;
  quietEnd: string;
  blockDuringActiveIo: boolean;
  autoHealLocksAndUnits: boolean;
  scrubDayOfMonth: number;
  smartShortWeekday: string;
  backupVerifyHours: number;
}

export interface AutopilotJobItem {
  id: string;
  title: string;
  category: 'scrub' | 'smart' | 'backup' | 'self-heal';
  scheduleLabel: string;
  nextWindow: string;
  respectsQuietHours: boolean;
  guardStatus: 'ready' | 'deferred-quiet' | 'protected-io';
}

export const DEFAULT_AUTOPILOT_POLICY: AutopilotPolicy = {
  enabled: true,
  quietStart: '22:00',
  quietEnd: '06:30',
  blockDuringActiveIo: true,
  autoHealLocksAndUnits: true,
  scrubDayOfMonth: 1,
  smartShortWeekday: 'Sonntag',
  backupVerifyHours: 24,
};

function parseMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map((v) => Number(v) || 0);
  return h * 60 + m;
}

export function isInsideQuietHours(policy: AutopilotPolicy, currentHHMM: string): boolean {
  const cur = parseMinutes(currentHHMM);
  const start = parseMinutes(policy.quietStart);
  const end = parseMinutes(policy.quietEnd);
  if (start <= end) {
    return cur >= start && cur < end;
  }
  return cur >= start || cur < end;
}

export function buildAutopilotTimeline(policy: AutopilotPolicy, currentHHMM = '14:00'): AutopilotJobItem[] {
  const quietNow = isInsideQuietHours(policy, currentHHMM);
  return [
    {
      id: 'job-zfs-scrub',
      title: 'ZFS / Btrfs Pool-Scrub (Integritätsprüfung)',
      category: 'scrub',
      scheduleLabel: `Monatlich am ${policy.scrubDayOfMonth}. · außerhalb Ruhezeit`,
      nextWindow: quietNow ? `Nach ${policy.quietEnd} Uhr` : 'Geplant · nächstes Fenster frei',
      respectsQuietHours: true,
      guardStatus: quietNow ? 'deferred-quiet' : 'ready',
    },
    {
      id: 'job-smart-short',
      title: 'SMART Kurztest aller SATA-/NVMe-Laufwerke',
      category: 'smart',
      scheduleLabel: `Wöchentlich (${policy.smartShortWeekday})`,
      nextWindow: `${policy.smartShortWeekday} · 11:00 Uhr`,
      respectsQuietHours: true,
      guardStatus: 'ready',
    },
    {
      id: 'job-backup-verify',
      title: 'Offsite-Backup & SHA-256 Integritäts-Drill',
      category: 'backup',
      scheduleLabel: `Alle ${policy.backupVerifyHours} Stunden`,
      nextWindow: policy.blockDuringActiveIo ? 'Wartet auf Leerlauf (< 15 MB/s SMB)' : 'Sofort im Zeitfenster',
      respectsQuietHours: true,
      guardStatus: policy.blockDuringActiveIo ? 'protected-io' : 'ready',
    },
    {
      id: 'job-self-heal',
      title: 'Autonome Selbstheilung (Pacman-Locks, DNS, Dienste)',
      category: 'self-heal',
      scheduleLabel: policy.autoHealLocksAndUnits ? 'Aktiv (alle 6 h, ohne Neustart)' : 'Nur manuell',
      nextWindow: policy.autoHealLocksAndUnits ? 'Aktiv überwacht' : 'Pausiert',
      respectsQuietHours: false,
      guardStatus: 'ready',
    },
  ];
}

export function generateAutopilotSystemdBundle(policy: AutopilotPolicy): string {
  return [
    `# ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — Wartungs-Autopilot Timer`,
    `# Ruhezeit: ${policy.quietStart} - ${policy.quietEnd} | I/O-Schutz: ${policy.blockDuringActiveIo ? 'aktiv' : 'aus'}`,
    '[Unit]',
    'Description=ArctisOS Autonomer Wartungs- & Selbstheilungs-Autopilot',
    '',
    '[Timer]',
    `OnCalendar=*-*-${String(policy.scrubDayOfMonth).padStart(2, '0')} 11:00:00`,
    'Persistent=true',
    'RandomizedDelaySec=15m',
    '',
    '[Install]',
    'WantedBy=timers.target',
  ].join('\n');
}

export function buildMaintenanceAutopilotEvidenceReport(
  hostname: string,
  policy: AutopilotPolicy,
  jobs: AutopilotJobItem[]
): { filename: string; sha256: string; text: string } {
  const unsigned = [
    '========================================================================',
    `  ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — Wartungs- & Selbstheilungs-Autopilot`,
    '========================================================================',
    `Host: ${hostname} | Aktiv: ${policy.enabled ? 'Ja' : 'Nein'} | Ruhezeiten: ${policy.quietStart}–${policy.quietEnd}`,
    `SMB/KVM I/O-Schutz: ${policy.blockDuringActiveIo ? 'Aktiv' : 'Aus'} | Auto-Heal: ${policy.autoHealLocksAndUnits ? 'Aktiv' : 'Aus'}`,
    '',
    'Geplante Autopilot-Aufgaben:',
    ...jobs.map((j) => `  - ${j.title} (${j.scheduleLabel}) [${j.guardStatus}]`),
  ].join('\n');
  const sha256 = sha256HexSync(unsigned);
  return {
    filename: `arctisos-maintenance-autopilot-${hostname}.txt`,
    sha256,
    text: `${unsigned}\nSHA-256: ${sha256}\n`,
  };
}
