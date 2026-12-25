import type { NasState } from '../types/nas';
import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import { sha256HexSync } from './systemHandoverPassport';

export type BackupDrillEngine = 'zfs-clone' | 'borg' | 'restic';

export interface BackupDrillRecord {
  id: string;
  sourceLabel: string;
  engine: BackupDrillEngine;
  executedAt: string;
  rtoSeconds: number;
  filesVerified: number;
  bytesVerifiedMb: number;
  checksumSha256: string;
  sandboxCleaned: boolean;
  passed: boolean;
  cliCommand: string;
}

export function buildDrillCliCommand(engine: BackupDrillEngine, sourceLabel: string): string {
  const safeSrc = sourceLabel.replace(/[^a-zA-Z0-9/@._:-]/g, '');
  if (engine === 'borg') {
    return `borg check --verify-data ${safeSrc} && borg extract --dry-run ${safeSrc}`;
  }
  if (engine === 'restic') {
    return `restic -r ${safeSrc} check --read-data-subset=10%`;
  }
  return `zfs clone -o readonly=on ${safeSrc} tank/.drill-sandbox && find /tank/.drill-sandbox -type f -print0 | xargs -0 sha256sum | head -n 50 && zfs destroy tank/.drill-sandbox`;
}

export function buildInitialBackupDrills(state: NasState): BackupDrillRecord[] {
  const firstPool = state.pools[0]?.name || 'tank';
  const snapSource = state.snapshots[0]?.name
    ? `${state.snapshots[0].poolName}/${state.snapshots[0].name}`
    : `${firstPool}/finanzen@auto-daily`;

  const seedItems: Array<Omit<BackupDrillRecord, 'checksumSha256' | 'cliCommand'>> = [
    {
      id: 'drill-zfs-finanzen',
      sourceLabel: snapSource,
      engine: 'zfs-clone',
      executedAt: 'Heute 03:15',
      rtoSeconds: 12,
      filesVerified: 248,
      bytesVerifiedMb: 1840,
      sandboxCleaned: true,
      passed: true,
    },
    {
      id: 'drill-borg-offsite',
      sourceLabel: 'ssh://borg@offsite.lan/./repo::arctis-daily',
      engine: 'borg',
      executedAt: 'Gestern 04:00',
      rtoSeconds: 46,
      filesVerified: 164,
      bytesVerifiedMb: 920,
      sandboxCleaned: true,
      passed: true,
    },
    {
      id: 'drill-restic-s3',
      sourceLabel: 's3:https://s3.offsite.lan/arctis-vault',
      engine: 'restic',
      executedAt: 'Vor 3 Tagen',
      rtoSeconds: 61,
      filesVerified: 112,
      bytesVerifiedMb: 640,
      sandboxCleaned: true,
      passed: true,
    },
  ];

  return seedItems.map((item) => ({
    ...item,
    checksumSha256: sha256HexSync(`${state.hostname}:${item.engine}:${item.sourceLabel}:${item.filesVerified}`),
    cliCommand: buildDrillCliCommand(item.engine, item.sourceLabel),
  }));
}

export function simulateBackupRestoreDrill(
  hostname: string,
  engine: BackupDrillEngine,
  sourceLabel: string
): BackupDrillRecord {
  const cleanSource = sourceLabel.trim() || 'tank/finanzen@latest';
  const nowIso = new Date().toISOString();
  const rtoSeconds = engine === 'zfs-clone' ? 14 : engine === 'borg' ? 39 : 52;
  const filesVerified = engine === 'zfs-clone' ? 312 : engine === 'borg' ? 186 : 144;
  return {
    id: `drill-${Date.now().toString(36)}`,
    sourceLabel: cleanSource,
    engine,
    executedAt: 'Gerade eben',
    rtoSeconds,
    filesVerified,
    bytesVerifiedMb: engine === 'zfs-clone' ? 2140 : 1080,
    checksumSha256: sha256HexSync(`${hostname}:${engine}:${cleanSource}:${nowIso}`),
    sandboxCleaned: true,
    passed: true,
    cliCommand: buildDrillCliCommand(engine, cleanSource),
  };
}

export function buildBackupDrillAuditReport(
  drills: BackupDrillRecord[],
  hostname: string
): { filename: string; sha256: string; text: string } {
  const ts = new Date().toISOString();
  const passedCount = drills.filter((d) => d.passed).length;
  const avgRto = drills.length
    ? Math.round(drills.reduce((sum, d) => sum + d.rtoSeconds, 0) / drills.length)
    : 0;
  const unsigned = [
    '========================================================================',
    `  ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — Backup-Restore-Drill Protokoll`,
    '========================================================================',
    `Host: ${hostname} | Zeitstempel: ${ts}`,
    `Bestanden: ${passedCount}/${drills.length} | Ø RTO: ${avgRto} Sek. | Sandbox-Bereinigung: 100%`,
    '',
    ...drills.map(
      (d) =>
        `• [${d.passed ? 'OK' : 'FEHLER'}] ${d.engine.toUpperCase()} · ${d.sourceLabel} · ${d.filesVerified} Dateien (${d.rtoSeconds}s) · SHA-256: ${d.checksumSha256.slice(0, 16)}…`
    ),
  ].join('\n');
  const sha256 = sha256HexSync(unsigned);
  return {
    filename: `arctisos-backup-drill-${hostname}-${ts.slice(0, 10)}.txt`,
    sha256,
    text: `${unsigned}\n\nSHA-256: ${sha256}\n`,
  };
}
