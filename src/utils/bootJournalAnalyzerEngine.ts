import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import { sha256HexSync } from './systemHandoverPassport';

export type JournalPriority = 'err' | 'warning' | 'notice' | 'info';

export interface SystemdBootUnitTiming {
  unit: string;
  durationMs: number;
  offsetMs: number;
  category: 'storage' | 'network' | 'container' | 'core';
  status: 'active' | 'degraded' | 'failed';
}

export interface JournalCorrelatedEntry {
  id: string;
  timestamp: string;
  unit: string;
  priority: JournalPriority;
  message: string;
  correlationGroup: 'zfs-io' | 'network-tls' | 'auth-security' | 'docker-runtime';
}

export function buildSeedBootWaterfall(): SystemdBootUnitTiming[] {
  return [
    { unit: 'zfs-import-cache.service', durationMs: 2480, offsetMs: 420, category: 'storage', status: 'active' },
    { unit: 'systemd-networkd-wait-online.service', durationMs: 1860, offsetMs: 650, category: 'network', status: 'active' },
    { unit: 'docker.service', durationMs: 1420, offsetMs: 2100, category: 'container', status: 'active' },
    { unit: 'arctisos-nas.service', durationMs: 640, offsetMs: 2600, category: 'core', status: 'active' },
    { unit: 'smbd.service', durationMs: 520, offsetMs: 2900, category: 'storage', status: 'active' },
    { unit: 'wg-quick@wg0.service', durationMs: 390, offsetMs: 2520, category: 'network', status: 'active' },
    { unit: 'nut-monitor.service', durationMs: 280, offsetMs: 3180, category: 'core', status: 'active' },
  ];
}

export function buildSeedJournalEntries(): JournalCorrelatedEntry[] {
  const now = Date.now();
  const fmt = (minsAgo: number) => new Date(now - minsAgo * 60000).toISOString().replace('T', ' ').slice(0, 19);
  return [
    {
      id: 'jrn-1',
      timestamp: fmt(3),
      unit: 'zfs-zed.service',
      priority: 'notice',
      message: 'Pool tank scrub verification completed with 0 checksum errors.',
      correlationGroup: 'zfs-io',
    },
    {
      id: 'jrn-2',
      timestamp: fmt(9),
      unit: 'sshd.service',
      priority: 'warning',
      message: 'Blocked 3 invalid SSH publickey probes from 192.168.178.94 (nftables rate-limit).',
      correlationGroup: 'auth-security',
    },
    {
      id: 'jrn-3',
      timestamp: fmt(18),
      unit: 'caddy.service',
      priority: 'warning',
      message: 'ACME certificate for cloud.arctis.lan.arctis.local expires in 14 days — renewal scheduled.',
      correlationGroup: 'network-tls',
    },
    {
      id: 'jrn-4',
      timestamp: fmt(31),
      unit: 'docker.service',
      priority: 'info',
      message: 'Container immich-server passed healthcheck after compose revision reload.',
      correlationGroup: 'docker-runtime',
    },
    {
      id: 'jrn-5',
      timestamp: fmt(46),
      unit: 'smartd.service',
      priority: 'err',
      message: 'Drive /dev/sdd reached 46 C briefly during scrub peak (PWM curve boosted fan to 72%).',
      correlationGroup: 'zfs-io',
    },
  ];
}

export function summarizeJournalCorrelations(entries: JournalCorrelatedEntry[]): Record<string, number> {
  const counts: Record<string, number> = {
    'zfs-io': 0,
    'network-tls': 0,
    'auth-security': 0,
    'docker-runtime': 0,
  };
  for (const e of entries) {
    counts[e.correlationGroup] = (counts[e.correlationGroup] || 0) + 1;
  }
  return counts;
}

export function buildJournalctlCommand(unit: string, priority: JournalPriority, lines = 50): string {
  const cleanUnit = unit.trim().replace(/[^a-zA-Z0-9@._-]/g, '');
  return `journalctl -n ${lines} -p ${priority}..emerg${cleanUnit ? ` -u ${cleanUnit}` : ''} --no-pager --output=short-iso`;
}

export function buildBootJournalReport(
  hostname: string,
  units: SystemdBootUnitTiming[],
  entries: JournalCorrelatedEntry[]
): { filename: string; sha256: string; text: string } {
  const now = new Date().toISOString();
  const totalBootMs = Math.max(1000, ...units.map((u) => u.offsetMs + u.durationMs));
  const unsigned = [
    '========================================================================',
    `  ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — Systemd-Boot & Journald Bericht`,
    '========================================================================',
    `Host: ${hostname} | Geschätzte Boot-Dauer: ${(totalBootMs / 1000).toFixed(2)} s | Zeitstempel: ${now}`,
    `Units: ${units.length} | Korrelierte Journal-Einträge: ${entries.length}`,
    '',
    ...units.map((u) => `  [BOOT] ${u.unit.padEnd(38)} ${u.durationMs} ms (${u.status})`),
    '',
    ...entries.map((e) => `  [${e.priority.toUpperCase()}] ${e.timestamp} ${e.unit}: ${e.message}`),
  ].join('\n');
  const sha256 = sha256HexSync(unsigned);
  return {
    filename: `arctis-boot-journal-${hostname}-${now.slice(0, 10)}.txt`,
    sha256,
    text: `${unsigned}\nSHA-256: ${sha256}\n`,
  };
}
