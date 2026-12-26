import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import { sha256HexSync } from './systemHandoverPassport';

export type ClientBackupProtocol = 'timemachine' | 'borg' | 'restic';

export interface ClientBackupTarget {
  id: string;
  name: string;
  protocol: ClientBackupProtocol;
  repoPath: string;
  quotaGb: number;
  usedGb: number;
  encrypted: boolean;
  lastSuccessIso: string;
  status: 'ok' | 'warn';
}

export const DEFAULT_CLIENT_BACKUP_TARGETS: ClientBackupTarget[] = [
  {
    id: 'cli-macbook-pro',
    name: 'MacBook Pro Studio',
    protocol: 'timemachine',
    repoPath: '/tank/backups/timemachine/macbook-pro',
    quotaGb: 1500,
    usedGb: 642,
    encrypted: true,
    lastSuccessIso: '2026-12-26T00:45:00.000Z',
    status: 'ok',
  },
  {
    id: 'cli-arch-workstation',
    name: 'Arch Workstation Dev',
    protocol: 'borg',
    repoPath: '/tank/backups/borg/arch-workstation',
    quotaGb: 1000,
    usedGb: 388,
    encrypted: true,
    lastSuccessIso: '2026-12-26T01:10:00.000Z',
    status: 'ok',
  },
  {
    id: 'cli-win-laptop',
    name: 'Windows ThinkPad Mobil',
    protocol: 'restic',
    repoPath: '/tank/backups/restic/win-thinkpad',
    quotaGb: 800,
    usedGb: 512,
    encrypted: true,
    lastSuccessIso: '2026-12-24T19:20:00.000Z',
    status: 'warn',
  },
];

export function isAllowedClientRepoPath(rawPath: string): boolean {
  const clean = String(rawPath || '').trim();
  if (!clean || clean.includes('..') || /[\r\n\0;|&$`]/.test(clean)) return false;
  return clean.startsWith('/tank/backups/') || clean.startsWith('/srv/backups/');
}

export function evaluateClientBackupSummary(clients: ClientBackupTarget[]): {
  totalClients: number;
  healthyCount: number;
  totalUsedGb: number;
  totalQuotaGb: number;
  utilizationPct: number;
} {
  const totalClients = clients.length;
  const healthyCount = clients.filter((c) => c.status === 'ok').length;
  const totalUsedGb = clients.reduce((acc, c) => acc + c.usedGb, 0);
  const totalQuotaGb = clients.reduce((acc, c) => acc + c.quotaGb, 0);
  const utilizationPct = totalQuotaGb > 0 ? Math.round((totalUsedGb / totalQuotaGb) * 100) : 0;
  return { totalClients, healthyCount, totalUsedGb, totalQuotaGb, utilizationPct };
}

export function generateClientBackupSetupSnippet(client: ClientBackupTarget, hostname: string): string {
  if (client.protocol === 'timemachine') {
    return [
      `# macOS Time Machine SMB3-Konfiguration (${client.name})`,
      `# smb.conf: fruit:time machine = yes · fruit:time machine max size = ${client.quotaGb}G`,
      `sudo tmutil setdestination -p "smb://backup@${hostname}/TimeMachine_${client.id}"`,
      `tmutil startbackup --auto`,
    ].join('\n');
  }
  if (client.protocol === 'borg') {
    return [
      `# BorgBackup Repokey-Blake2 Einrichtung (${client.name})`,
      `export BORG_REPO="ssh://backup@${hostname}${client.repoPath}"`,
      `borg init --encryption=repokey-blake2 "$BORG_REPO"`,
      `borg create --stats --compression zstd,6 "$BORG_REPO::{hostname}-{now:%Y-%m-%d}" /home /etc`,
      `borg check --verify-data "$BORG_REPO"`,
    ].join('\n');
  }
  return [
    `# Restic SFTP/REST-Client Einrichtung (${client.name})`,
    `export RESTIC_REPOSITORY="sftp:backup@${hostname}:${client.repoPath}"`,
    `restic init`,
    `restic backup --one-file-system --exclude-caches /home /Users`,
    `restic check --read-data-subset=5%`,
  ].join('\n');
}

export function buildClientBackupHubEvidenceReport(
  hostname: string,
  clients: ClientBackupTarget[]
): { filename: string; text: string; sha256: string } {
  const sum = evaluateClientBackupSummary(clients);
  const text = [
    `ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — Time-Machine-, Borg- & Restic-Client-Backup Bericht`,
    `Host: ${hostname} · Endgeräte: ${sum.healthyCount}/${sum.totalClients} OK · Belegung: ${sum.totalUsedGb}/${sum.totalQuotaGb} GB (${sum.utilizationPct}%)`,
    '',
    ...clients.map(
      (c) => `- ${c.name} [${c.protocol}] · ${c.usedGb}/${c.quotaGb} GB · Pfad: ${c.repoPath} · Status: ${c.status.toUpperCase()}`
    ),
  ].join('\n');
  return {
    filename: `arctisos-client-backup-hub-${hostname}.txt`,
    text,
    sha256: sha256HexSync(text),
  };
}
