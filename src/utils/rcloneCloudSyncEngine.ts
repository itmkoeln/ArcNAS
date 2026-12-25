import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import { sha256HexSync } from './systemHandoverPassport';

export type RcloneProviderId =
  | 's3-hetzner'
  | 's3-backblaze'
  | 's3-wasabi'
  | 's3-aws'
  | 'webdav-nextcloud'
  | 'sftp-offsite';

export interface RcloneSyncJobDraft {
  id: string;
  name: string;
  provider: RcloneProviderId;
  sourcePath: string;
  remoteTarget: string;
  cryptEnabled: boolean;
  bwLimitDayMbps: number;
  bwLimitNightMbps: number;
  scheduleCron: string;
  retentionDays: number;
}

export const DEFAULT_RCLONE_CLOUD_JOBS: RcloneSyncJobDraft[] = [
  {
    id: 'rcl-hetzner-vault',
    name: 'Hetzner Object Storage Crypt-Vault',
    provider: 's3-hetzner',
    sourcePath: '/tank/finanzen',
    remoteTarget: 'hetzner-crypt:arctis-offsite-vault/finanzen',
    cryptEnabled: true,
    bwLimitDayMbps: 25,
    bwLimitNightMbps: 250,
    scheduleCron: '02:30 täglich',
    retentionDays: 90,
  },
  {
    id: 'rcl-b2-media',
    name: 'Backblaze B2 Immutable Archive',
    provider: 's3-backblaze',
    sourcePath: '/tank/fotos-raw',
    remoteTarget: 'b2-crypt:arctis-media-cold/fotos',
    cryptEnabled: true,
    bwLimitDayMbps: 15,
    bwLimitNightMbps: 180,
    scheduleCron: 'Sonntag 03:00',
    retentionDays: 180,
  },
];

export function generateRcloneConfAndTimer(job: RcloneSyncJobDraft): string {
  const safeName = job.name.replace(/[^a-zA-Z0-9._ -]/g, '').slice(0, 64) || 'arctis-cloud-sync';
  const unitSlug = safeName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'cloud-sync';
  const dayMbyte = Math.max(1, Math.round(job.bwLimitDayMbps / 8));
  const nightMbyte = Math.max(1, Math.round(job.bwLimitNightMbps / 8));
  return [
    `# /etc/arctisos/rclone-${unitSlug}.conf — Generiert von ArctisOS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME})`,
    `# Hinweis: Zugangsdaten & Crypt-Passphrasen werden ausschließlich über /etc/arctisos/rclone.env geladen (nie im Klartext).`,
    `[${unitSlug}-base]`,
    `type = ${job.provider.startsWith('s3-') ? 's3' : job.provider === 'webdav-nextcloud' ? 'webdav' : 'sftp'}`,
    ...(job.provider.startsWith('s3-')
      ? [
          `provider = ${job.provider === 's3-aws' ? 'AWS' : job.provider === 's3-wasabi' ? 'Wasabi' : 'Other'}`,
          `env_auth = true`,
        ]
      : [`env_auth = true`]),
    '',
    ...(job.cryptEnabled
      ? [
          `[${unitSlug}-crypt]`,
          `type = crypt`,
          `remote = ${job.remoteTarget}`,
          `filename_encryption = standard`,
          `directory_name_encryption = true`,
          `# RCLONE_CRYPT_PASSWORD & RCLONE_CRYPT_PASSWORD2 via EnvironmentFile=/etc/arctisos/rclone.env`,
          '',
        ]
      : []),
    `# systemd-Service Aufruf mit tageszeitabhängigem Bandbreiten-Zeitplan:`,
    `rclone sync "${job.sourcePath}" "${job.remoteTarget}" \\`,
    `  --bwlimit "07:00,${dayMbyte}M 22:00,${nightMbyte}M" \\`,
    `  --transfers 4 --checkers 8 --fast-list --create-empty-src-dirs \\`,
    `  --backup-dir "${job.remoteTarget}-archive-$(date +%F)" \\`,
    `  --log-file /var/log/arctis-rclone-${unitSlug}.log --log-level INFO`,
  ].join('\n');
}

export function buildRcloneCloudEvidenceReport(hostname: string, jobs: RcloneSyncJobDraft[]): { text: string; sha256: string } {
  const cryptCount = jobs.filter((j) => j.cryptEnabled).length;
  const unsigned = [
    '========================================================================',
    `  ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — Rclone & Multi-Cloud-Sync Nachweis`,
    '========================================================================',
    `Host:           ${hostname}`,
    `Sync-Jobs:      ${jobs.length} (Zero-Knowledge Crypt aktiv: ${cryptCount}/${jobs.length})`,
    ...jobs.map(
      (j) =>
        `  • ${j.name} | ${j.sourcePath} -> ${j.remoteTarget} | ${j.bwLimitDayMbps}/${j.bwLimitNightMbps} Mbit/s | ${j.scheduleCron}`
    ),
  ].join('\n');
  const sha256 = sha256HexSync(unsigned);
  return { text: `${unsigned}\nSHA-256:        ${sha256}\n`, sha256 };
}
