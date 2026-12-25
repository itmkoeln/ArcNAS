import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import { sha256HexSync } from './systemHandoverPassport';

export type SnapshotDeltaType = 'deleted' | 'modified' | 'added' | 'renamed';

export interface SnapshotDiffEntry {
  id: string;
  path: string;
  delta: SnapshotDeltaType;
  sizeKb: number;
  modifiedIso: string;
  filesystem: 'zfs' | 'btrfs';
  sourceSnapshot: string;
  recoverable: boolean;
}

export interface SnapshotPairOption {
  id: string;
  dataset: string;
  filesystem: 'zfs' | 'btrfs';
  baseSnapshot: string;
  targetSnapshot: string;
  reclaimableMb: number;
  reflinkSavingsPct: number;
}

export const DEFAULT_SNAPSHOT_PAIRS: SnapshotPairOption[] = [
  {
    id: 'pair-docs',
    dataset: 'tank/documents',
    filesystem: 'zfs',
    baseSnapshot: 'tank/documents@auto-2026-12-24',
    targetSnapshot: 'tank/documents@auto-2026-12-25',
    reclaimableMb: 428,
    reflinkSavingsPct: 34.2,
  },
  {
    id: 'pair-media',
    dataset: 'tank/media',
    filesystem: 'zfs',
    baseSnapshot: 'tank/media@weekly-2026-12-18',
    targetSnapshot: 'tank/media@auto-2026-12-25',
    reclaimableMb: 2840,
    reflinkSavingsPct: 18.6,
  },
  {
    id: 'pair-btrfs-root',
    dataset: '/mnt/btrfs-vault/@shares',
    filesystem: 'btrfs',
    baseSnapshot: '/mnt/btrfs-vault/@snapshots/shares-2026-12-24',
    targetSnapshot: '/mnt/btrfs-vault/@snapshots/shares-2026-12-25',
    reclaimableMb: 615,
    reflinkSavingsPct: 41.8,
  },
];

export function computeSnapshotDiff(pair: SnapshotPairOption): SnapshotDiffEntry[] {
  const prefix = pair.filesystem === 'zfs' ? `/${pair.dataset}` : '/mnt/btrfs-vault/shares';
  return [
    {
      id: `${pair.id}-1`,
      path: `${prefix}/Steuer_2026/Belege_Q4_Export.pdf`,
      delta: 'deleted',
      sizeKb: 4820,
      modifiedIso: '2026-12-24T19:42:00Z',
      filesystem: pair.filesystem,
      sourceSnapshot: pair.baseSnapshot,
      recoverable: true,
    },
    {
      id: `${pair.id}-2`,
      path: `${prefix}/Projekte/Architektur/NAS_Netzplan_v4.drawio`,
      delta: 'deleted',
      sizeKb: 1640,
      modifiedIso: '2026-12-24T21:15:00Z',
      filesystem: pair.filesystem,
      sourceSnapshot: pair.baseSnapshot,
      recoverable: true,
    },
    {
      id: `${pair.id}-3`,
      path: `${prefix}/Buchhaltung/Jahresabschluss_Entwurf.xlsx`,
      delta: 'modified',
      sizeKb: 920,
      modifiedIso: '2026-12-25T08:11:00Z',
      filesystem: pair.filesystem,
      sourceSnapshot: pair.baseSnapshot,
      recoverable: true,
    },
    {
      id: `${pair.id}-4`,
      path: `${prefix}/Fotothek/2026-12-Polarkreis/RAW_0412.dng`,
      delta: 'deleted',
      sizeKb: 42150,
      modifiedIso: '2026-12-24T16:05:00Z',
      filesystem: pair.filesystem,
      sourceSnapshot: pair.baseSnapshot,
      recoverable: true,
    },
    {
      id: `${pair.id}-5`,
      path: `${prefix}/Docker/compose-stack-prod.yml`,
      delta: 'modified',
      sizeKb: 24,
      modifiedIso: '2026-12-25T07:30:00Z',
      filesystem: pair.filesystem,
      sourceSnapshot: pair.baseSnapshot,
      recoverable: true,
    },
    {
      id: `${pair.id}-6`,
      path: `${prefix}/Vertraege/Wartungsvertrag_2027_Final.pdf`,
      delta: 'added',
      sizeKb: 2110,
      modifiedIso: '2026-12-25T09:02:00Z',
      filesystem: pair.filesystem,
      sourceSnapshot: pair.targetSnapshot,
      recoverable: false,
    },
    {
      id: `${pair.id}-7`,
      path: `${prefix}/Archive/Offsite_Keys_Inventory.csv`,
      delta: 'renamed',
      sizeKb: 68,
      modifiedIso: '2026-12-25T06:40:00Z',
      filesystem: pair.filesystem,
      sourceSnapshot: pair.baseSnapshot,
      recoverable: true,
    },
  ];
}

export function filterSnapshotDiffEntries(
  entries: SnapshotDiffEntry[],
  deltaFilter: 'all' | SnapshotDeltaType,
  query: string
): SnapshotDiffEntry[] {
  const q = query.trim().toLowerCase();
  return entries.filter((e) => {
    const matchDelta = deltaFilter === 'all' || e.delta === deltaFilter;
    const matchQuery = !q || e.path.toLowerCase().includes(q) || e.sourceSnapshot.toLowerCase().includes(q);
    return matchDelta && matchQuery;
  });
}

export function buildSnapshotRestoreCommand(entry: SnapshotDiffEntry, restoreDir = '/tank/restored'): string {
  const cleanTarget = restoreDir.replace(/[^a-zA-Z0-9._/@ -]/g, '');
  const baseName = entry.path.split('/').pop() || 'restored-file';
  if (entry.filesystem === 'zfs') {
    const snapName = entry.sourceSnapshot.split('@')[1] || 'auto-latest';
    const relPath = entry.path.replace(/^\/[^/]+\/[^/]+\/?/, '');
    return `mkdir -p "${cleanTarget}" && cp -a "/${entry.sourceSnapshot.split('@')[0]}/.zfs/snapshot/${snapName}/${relPath}" "${cleanTarget}/${baseName}"`;
  }
  return `mkdir -p "${cleanTarget}" && cp -a --reflink=auto "${entry.sourceSnapshot}/${baseName}" "${cleanTarget}/${baseName}"`;
}

export function buildSnapshotDiffEvidenceReport(
  hostname: string,
  pair: SnapshotPairOption,
  entries: SnapshotDiffEntry[]
): { filename: string; sha256: string; text: string } {
  const deleted = entries.filter((e) => e.delta === 'deleted').length;
  const modified = entries.filter((e) => e.delta === 'modified').length;
  const added = entries.filter((e) => e.delta === 'added').length;
  const unsigned = [
    '========================================================================',
    `  ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — Snapshot-Diff & Dateisuche`,
    '========================================================================',
    `Host: ${hostname} | Dateisystem: ${pair.filesystem.toUpperCase()} | Dataset: ${pair.dataset}`,
    `Basis-Snapshot: ${pair.baseSnapshot}`,
    `Ziel-Snapshot:  ${pair.targetSnapshot}`,
    `Änderungen: ${deleted} gelöscht · ${modified} geändert · ${added} neu | Reflink-Ersparnis: ${pair.reflinkSavingsPct}%`,
    '',
    'Erfasste Datei-Deltas:',
    ...entries.map((e) => `  - [${e.delta.toUpperCase()}] ${e.path} (${e.sizeKb} KiB)`),
  ].join('\n');
  const sha256 = sha256HexSync(unsigned);
  return {
    filename: `arctisos-snapshot-diff-${hostname}.txt`,
    sha256,
    text: `${unsigned}\nSHA-256: ${sha256}\n`,
  };
}
