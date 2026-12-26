import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import { sha256HexSync } from './systemHandoverPassport';

export interface DiskReplacePlan {
  poolName: string;
  oldDevice: string;
  newDevice: string;
  estimatedResilverHours: number;
  badblocksPrecheck: boolean;
  status: string;
}

export type MigrationSourceVendor = 'synology' | 'qnap' | 'truenas' | 'linux';
export type MigrationProtocol = 'rsync-ssh' | 'zfs-send';

export interface NasMigrationJob {
  id: string;
  sourceVendor: MigrationSourceVendor;
  sourceHost: string;
  targetPath: string;
  protocol: MigrationProtocol;
  estimatedGb: number;
  status: string;
}

export const DEFAULT_DISK_REPLACE_PLAN: DiskReplacePlan = {
  poolName: 'tank',
  oldDevice: '/dev/disk/by-id/ata-NAS_BAY_3_OLD',
  newDevice: '/dev/disk/by-id/ata-NAS_BAY_3_NEW',
  estimatedResilverHours: 6.5,
  badblocksPrecheck: true,
  status: 'Bereit für Vorprüfung',
};

export const DEFAULT_NAS_MIGRATION_JOBS: NasMigrationJob[] = [
  {
    id: 'mig-synology-1',
    sourceVendor: 'synology',
    sourceHost: '192.168.178.40',
    targetPath: '/tank/import-synology',
    protocol: 'rsync-ssh',
    estimatedGb: 4200,
    status: 'Geplant (Prüfsummen-Sync)',
  },
];

const PROTECTED_BOOT_DEVICES = ['/dev/nvme0n1p1', '/dev/sda1', '/dev/vda'];
const ALLOWED_MIGRATION_TARGET_PREFIXES = ['/tank', '/mnt', '/srv', '/data'];

export function isProtectedBootDevice(devicePath: string): boolean {
  const clean = String(devicePath || '').trim();
  return PROTECTED_BOOT_DEVICES.includes(clean);
}

export function isValidBlockDevicePath(devicePath: string): boolean {
  const clean = String(devicePath || '').trim();
  return /^\/dev\/(sd[a-z][0-9]*|nvme\d+n\d+(p\d+)?|vd[a-z][0-9]*|disk\/by-id\/[A-Za-z0-9._-]+)$/.test(clean);
}

export function isAllowedMigrationTarget(targetPath: string): boolean {
  const clean = String(targetPath || '').trim();
  if (!clean || clean.includes('..') || /[\s;&|`$<>]/.test(clean)) return false;
  return ALLOWED_MIGRATION_TARGET_PREFIXES.some((p) => clean === p || clean.startsWith(`${p}/`));
}

export function estimateResilverHours(usedTb: number, throughputMbPerSec = 145): number {
  const safeTb = Math.max(0.2, Number(usedTb) || 1);
  const safeRate = Math.max(40, Number(throughputMbPerSec) || 145);
  const totalMb = safeTb * 1024 * 1024;
  return Number((totalMb / safeRate / 3600).toFixed(1));
}

export function generateDiskReplaceAndMigrationScript(
  plan: DiskReplacePlan,
  migration: NasMigrationJob | null
): string {
  const lines = [
    `# ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — Festplattentausch & NAS-Migration`,
    'set -euo pipefail',
    `# 1. Vorprüfung & ZFS-Austausch im Pool "${plan.poolName}"`,
  ];
  if (plan.badblocksPrecheck) {
    lines.push(`sudo smartctl -t short "${plan.newDevice}" && sudo smartctl -H "${plan.newDevice}"`);
  }
  lines.push(`sudo zpool offline "${plan.poolName}" "${plan.oldDevice}"`);
  lines.push(`sudo zpool replace "${plan.poolName}" "${plan.oldDevice}" "${plan.newDevice}"`);
  lines.push(`sudo zpool status -v "${plan.poolName}"`);
  if (migration) {
    lines.push('');
    lines.push(`# 2. NAS-Datenmigration von ${migration.sourceVendor.toUpperCase()} (${migration.sourceHost})`);
    if (migration.protocol === 'zfs-send') {
      lines.push(`ssh root@${migration.sourceHost} "zfs send -R tank@migration" | sudo zfs recv -F ${plan.poolName}/migrated`);
    } else {
      lines.push(`sudo rsync -aHAX --numeric-ids --checksum --info=progress2 "root@${migration.sourceHost}:/volume1/" "${migration.targetPath}/"`);
    }
  }
  return lines.join('\n');
}

export function buildDiskMigrationEvidenceReport(
  hostname: string,
  plan: DiskReplacePlan,
  migrations: NasMigrationJob[]
): { filename: string; text: string; sha256: string } {
  const unsigned = [
    '========================================================================',
    `  ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — Festplattentausch- & NAS-Migrations-Assistent`,
    '========================================================================',
    `Host: ${hostname} | Pool: ${plan.poolName} | Status: ${plan.status}`,
    `Alt: ${plan.oldDevice} -> Neu: ${plan.newDevice} | Geschätzter Resilver: ~${plan.estimatedResilverHours} h | SMART-Precheck: ${plan.badblocksPrecheck ? 'JA' : 'NEIN'}`,
    '--- Geplante/Aktive Migrationen ---',
    ...(migrations.length > 0
      ? migrations.map(
          (m) => `  - ${m.sourceVendor.toUpperCase()} (${m.sourceHost}) -> ${m.targetPath} [${m.protocol}, ${m.estimatedGb} GB, ${m.status}]`
        )
      : ['  Keine aktiven Migrationsjobs.']),
  ].join('\n');
  const sha256 = sha256HexSync(unsigned);
  return {
    filename: `arctisos-disk-migration-${hostname}.txt`,
    text: `${unsigned}\nSHA-256: ${sha256}\n`,
    sha256,
  };
}
