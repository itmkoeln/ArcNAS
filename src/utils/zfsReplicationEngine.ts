import type { NasState } from '../types/nas';
import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import { sha256HexSync } from './systemHandoverPassport';

export interface ReplicationPlanJob {
  id: string;
  name: string;
  sourceDataset: string;
  targetHost: string;
  targetDataset: string;
  sshUser: string;
  sshPort: number;
  bandwidthMbps: number;
  compression: 'zstd-fast' | 'lz4' | 'none';
  useMbuffer: boolean;
  useBookmarks: boolean;
  schedule: string;
  rpoMinutes: number;
  lastStatus: 'Synchron' | 'Läuft' | 'Pausiert';
  transferredGb: number;
  syncoidCommand: string;
  systemdTimerUnit: string;
}

export interface ReplicationSummary {
  jobs: ReplicationPlanJob[];
  activeJobsCount: number;
  totalTransferredGb: number;
  maxRpoMinutes: number;
  syncoidInstallHint: string;
}

export function buildSyncoidCommand(params: {
  sourceDataset: string;
  sshUser: string;
  targetHost: string;
  targetDataset: string;
  sshPort: number;
  bandwidthMbps: number;
  compression: 'zstd-fast' | 'lz4' | 'none';
  useMbuffer: boolean;
  useBookmarks: boolean;
}): string {
  const flags: string[] = [
    'syncoid',
    '--no-privilege-elevation',
    `--compress=${params.compression}`,
    `--sshport=${params.sshPort}`,
  ];
  if (params.useBookmarks) {
    flags.push('--create-bookmark');
  }
  if (params.useMbuffer) {
    flags.push(`--source-bwlimit=${params.bandwidthMbps}m`);
  }
  const cleanSource = params.sourceDataset.replace(/[^a-zA-Z0-9/_.-]/g, '');
  const cleanTarget = `${params.sshUser.replace(/[^a-zA-Z0-9._-]/g, '')}@${params.targetHost.replace(/[^a-zA-Z0-9._-]/g, '')}:${params.targetDataset.replace(/[^a-zA-Z0-9/_.-]/g, '')}`;
  return `${flags.join(' ')} ${cleanSource} ${cleanTarget}`;
}

export function buildReplicationSystemdTimer(jobName: string, schedule: string): string {
  const safeSlug = jobName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'zfs-sync';
  const onCalendar = /stünd|hour/i.test(schedule)
    ? 'hourly'
    : /15/i.test(schedule)
    ? '*:0/15'
    : /tägl|daily/i.test(schedule)
    ? '02:30:00'
    : '*-*-* 00/4:00:00';
  return [
    `# /etc/systemd/system/arctis-syncoid-${safeSlug}.timer`,
    '[Unit]',
    `Description=ArctisOS ZFS Offsite Replication (${jobName})`,
    '',
    '[Timer]',
    `OnCalendar=${onCalendar}`,
    'RandomizedDelaySec=120',
    'Persistent=true',
    '',
    '[Install]',
    'WantedBy=timers.target',
  ].join('\n');
}

export function buildInitialReplicationJobs(state: NasState): ReplicationPlanJob[] {
  const existing = Array.isArray(state.zfsReplications) ? state.zfsReplications : [];
  if (existing.length > 0) {
    return existing.map((j, idx) => {
      const compression: 'zstd-fast' | 'lz4' | 'none' =
        j.compression === 'lz4' ? 'lz4' : j.compression === 'none' ? 'none' : 'zstd-fast';
      const bandwidthMbps = idx === 0 ? 500 : 250;
      const sshUser = 'zfs-sync';
      const sshPort = 22;
      const syncoidCommand = buildSyncoidCommand({
        sourceDataset: j.sourceDataset,
        sshUser,
        targetHost: j.targetHost,
        targetDataset: j.targetDataset,
        sshPort,
        bandwidthMbps,
        compression,
        useMbuffer: true,
        useBookmarks: true,
      });
      return {
        id: j.id,
        name: j.name,
        sourceDataset: j.sourceDataset,
        targetHost: j.targetHost,
        targetDataset: j.targetDataset,
        sshUser,
        sshPort,
        bandwidthMbps,
        compression,
        useMbuffer: true,
        useBookmarks: true,
        schedule: j.schedule,
        rpoMinutes: /15/i.test(j.schedule) ? 15 : /stünd/i.test(j.schedule) ? 60 : 240,
        lastStatus: j.lastStatus,
        transferredGb: j.transferredGb,
        syncoidCommand,
        systemdTimerUnit: buildReplicationSystemdTimer(j.name, j.schedule),
      };
    });
  }

  const fallbackPool = state.pools[0]?.name || 'tank';
  const defaultJobs = [
    {
      id: 'repl-finanzen-offsite',
      name: 'Offsite Tresor-Replikation',
      sourceDataset: `${fallbackPool}/finanzen`,
      targetHost: 'vault-offsite.lan',
      targetDataset: 'backup/arctis-finanzen',
      sshUser: 'zfs-sync',
      sshPort: 22,
      bandwidthMbps: 500,
      compression: 'zstd-fast' as const,
      useMbuffer: true,
      useBookmarks: true,
      schedule: 'Stündlich (RPO 60 Min.)',
      rpoMinutes: 60,
      lastStatus: 'Synchron' as const,
      transferredGb: 412.6,
    },
    {
      id: 'repl-projekte-dr',
      name: 'Projekte DR-Mirror',
      sourceDataset: `${fallbackPool}/projekte`,
      targetHost: 'dr-node-02.wg',
      targetDataset: 'drpool/projekte',
      sshUser: 'zfs-sync',
      sshPort: 2222,
      bandwidthMbps: 250,
      compression: 'lz4' as const,
      useMbuffer: true,
      useBookmarks: true,
      schedule: 'Alle 4 Stunden',
      rpoMinutes: 240,
      lastStatus: 'Synchron' as const,
      transferredGb: 1280.4,
    },
  ];
  return defaultJobs.map((j) => ({
    ...j,
    syncoidCommand: buildSyncoidCommand(j),
    systemdTimerUnit: buildReplicationSystemdTimer(j.name, j.schedule),
  }));
}

export function summarizeReplicationJobs(jobs: ReplicationPlanJob[]): ReplicationSummary {
  const activeJobsCount = jobs.filter((j) => j.lastStatus !== 'Pausiert').length;
  const totalTransferredGb = Number(jobs.reduce((acc, j) => acc + j.transferredGb, 0).toFixed(1));
  const maxRpoMinutes = jobs.reduce((max, j) => Math.max(max, j.rpoMinutes), 0);
  return {
    jobs,
    activeJobsCount,
    totalTransferredGb,
    maxRpoMinutes,
    syncoidInstallHint: 'sudo pacman -S --needed sanoid mbuffer lzop pv openssh',
  };
}

export function buildZfsReplicationAuditReport(
  jobs: ReplicationPlanJob[],
  hostname: string
): { filename: string; sha256: string; text: string } {
  const summary = summarizeReplicationJobs(jobs);
  const ts = new Date().toISOString();
  const unsigned = [
    '========================================================================',
    `  ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — ZFS-Replikations-Plan`,
    '========================================================================',
    `Host: ${hostname} | Zeitstempel: ${ts}`,
    `Aktive Jobs: ${summary.activeJobsCount}/${jobs.length} | Transferiert: ${summary.totalTransferredGb} GiB | Max. RPO: ${summary.maxRpoMinutes} Min.`,
    '',
    ...jobs.map(
      (j) =>
        `• ${j.name}: ${j.sourceDataset} -> ${j.sshUser}@${j.targetHost}:${j.targetDataset} (${j.bandwidthMbps} Mbit/s, ${j.compression}, ${j.schedule})\n  CMD: ${j.syncoidCommand}`
    ),
  ].join('\n');
  const sha256 = sha256HexSync(unsigned);
  return {
    filename: `arctisos-zfs-replication-${hostname}-${ts.slice(0, 10)}.txt`,
    sha256,
    text: `${unsigned}\n\nSHA-256: ${sha256}\n`,
  };
}
