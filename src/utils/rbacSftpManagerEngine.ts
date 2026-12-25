import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import { sha256HexSync } from './systemHandoverPassport';

export type RbacRoleId = 'admin' | 'operator' | 'readonly' | 'backup-only';

export interface RbacMember {
  id: string;
  username: string;
  role: RbacRoleId;
  quotaGb: number;
  mfaRequired: boolean;
  lastActive: string;
}

export interface TempShareGrant {
  id: string;
  path: string;
  tokenPreview: string;
  ttlHours: number;
  maxDownloads: number;
  readOnly: boolean;
  expiresAtIso: string;
  status: 'active' | 'revoked';
}

export interface SftpChrootJail {
  id: string;
  username: string;
  chrootDir: string;
  bandwidthMbps: number;
  allowUpload: boolean;
}

export const RBAC_ROLE_CAPABILITIES: Record<
  RbacRoleId,
  { label: string; scope: string; rootAllowed: boolean }
> = {
  admin: { label: 'Administrator', scope: 'Vollzugriff + Root-Kontext + Benutzerverwaltung', rootAllowed: true },
  operator: { label: 'Operator', scope: 'Docker, Snapshots, Replikation & Dienste (ohne IAM)', rootAllowed: false },
  readonly: { label: 'Nur-Lesen / Auditor', scope: 'Telemetrie, SHA-256 Tresor & Diagnose', rootAllowed: false },
  'backup-only': { label: 'Backup-Dienstkonto', scope: 'Nur ZFS Send/Receive & SFTP-Chroot-Ziele', rootAllowed: false },
};

export function buildSeedRbacMembers(): RbacMember[] {
  return [
    { id: 'u-root', username: 'admin', role: 'admin', quotaGb: 4000, mfaRequired: true, lastActive: 'Aktiv' },
    { id: 'u-ops', username: 'sre-ops', role: 'operator', quotaGb: 1000, mfaRequired: true, lastActive: 'Vor 14 min' },
    { id: 'u-aud', username: 'audit-ro', role: 'readonly', quotaGb: 50, mfaRequired: true, lastActive: 'Vor 2 h' },
    { id: 'u-bkp', username: 'syncoid-bot', role: 'backup-only', quotaGb: 8000, mfaRequired: false, lastActive: 'Vor 4 min' },
  ];
}

export function buildSeedTempShares(): TempShareGrant[] {
  const in24h = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
  const in72h = new Date(Date.now() + 72 * 3600 * 1000).toISOString();
  return [
    {
      id: 'tsh-demo-1',
      path: '/mnt/tank/projects/Q4-Handover',
      tokenPreview: '8f3c91a2e40b',
      ttlHours: 24,
      maxDownloads: 5,
      readOnly: true,
      expiresAtIso: in24h,
      status: 'active',
    },
    {
      id: 'tsh-demo-2',
      path: '/mnt/tank/media/Raw-Cut-Preview',
      tokenPreview: 'c14a7b9d2e55',
      ttlHours: 72,
      maxDownloads: 12,
      readOnly: true,
      expiresAtIso: in72h,
      status: 'active',
    },
  ];
}

export function buildSeedSftpChroots(): SftpChrootJail[] {
  return [
    {
      id: 'jail-1',
      username: 'syncoid-bot',
      chrootDir: '/srv/sftp-jails/syncoid',
      bandwidthMbps: 500,
      allowUpload: true,
    },
    {
      id: 'jail-2',
      username: 'extern-kunde',
      chrootDir: '/srv/sftp-jails/extern-kunde',
      bandwidthMbps: 80,
      allowUpload: false,
    },
  ];
}

export function renderSftpChrootSshdConfig(jails: SftpChrootJail[]): string {
  const header = `# /etc/ssh/sshd_config.d/95-arctis-sftp-chroots.conf (ArctisOS v${ARCTIS_CURRENT_VERSION})`;
  const blocks = jails.map(
    (j) =>
      `Match User ${j.username}\n  ChrootDirectory ${j.chrootDir}\n  ForceCommand internal-sftp -u 0027${j.allowUpload ? '' : ' -R'}\n  AllowTcpForwarding no\n  X11Forwarding no\n  PermitTunnel no`
  );
  return `${header}\n\n${blocks.join('\n\n')}\n`;
}

export function buildRbacSftpReport(
  hostname: string,
  members: RbacMember[],
  shares: TempShareGrant[],
  jails: SftpChrootJail[]
): { filename: string; sha256: string; text: string } {
  const now = new Date().toISOString();
  const unsigned = [
    '========================================================================',
    `  ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — Multi-User-RBAC & SFTP-Chroot Nachweis`,
    '========================================================================',
    `Host: ${hostname} | Zeitstempel: ${now}`,
    `RBAC-Konten: ${members.length} | Aktive Zeit-Freigaben: ${shares.filter((s) => s.status === 'active').length} | SFTP-Chroot-Jails: ${jails.length}`,
    '',
    ...members.map((m) => `  [RBAC] ${m.username} -> ${m.role} (Quota ${m.quotaGb} GB, MFA=${m.mfaRequired ? 'JA' : 'NEIN'})`),
    ...shares.map((s) => `  [TEMP] ${s.path} :: TTL=${s.ttlHours}h MaxDL=${s.maxDownloads} Status=${s.status}`),
    ...jails.map((j) => `  [JAIL] ${j.username} -> ${j.chrootDir} (${j.bandwidthMbps} Mbit/s, Upload=${j.allowUpload ? 'JA' : 'RO'})`),
  ].join('\n');
  const sha256 = sha256HexSync(unsigned);
  return {
    filename: `arctis-rbac-sftp-${hostname}-${now.slice(0, 10)}.txt`,
    sha256,
    text: `${unsigned}\nSHA-256: ${sha256}\n`,
  };
}
