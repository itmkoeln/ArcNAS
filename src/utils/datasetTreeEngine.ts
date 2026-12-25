import type { NasState } from '../types/nas';
import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import { sha256HexSync } from './systemHandoverPassport';

export interface DatasetSnapshotPoint {
  id: string;
  datasetPath: string;
  name: string;
  createdAt: string;
  deltaGb: number;
  retentionTag: 'hourly' | 'daily' | 'weekly' | 'pre-update' | 'manual';
  wormLocked: boolean;
}

export interface DatasetTreeNode {
  id: string;
  poolName: string;
  path: string;
  label: string;
  depth: number;
  fsType: 'ZFS' | 'Btrfs' | 'XFS';
  mountpoint: string;
  usedGb: number;
  availGb: number;
  quotaGb: number | null;
  quotaPct: number | null;
  compressionAlgo: string;
  compressRatio: number;
  savedByCompressionGb: number;
  encrypted: boolean;
  wormProtected: boolean;
  snapshotCount: number;
  snapshots: DatasetSnapshotPoint[];
  cliSnapshotCmd: string;
  cliQuotaCmd: string;
}

export interface DatasetTreeSummary {
  totalDatasets: number;
  totalUsedGb: number;
  totalSavedCompressionGb: number;
  avgCompressRatio: number;
  totalSnapshots: number;
  encryptedCount: number;
  wormProtectedCount: number;
  nodes: DatasetTreeNode[];
  timeline: DatasetSnapshotPoint[];
}

export interface DatasetTreeAuditReport {
  filename: string;
  sha256: string;
  text: string;
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

export function buildDatasetTreeSummary(state: NasState): DatasetTreeSummary {
  const nodes: DatasetTreeNode[] = [];
  const allTimeline: DatasetSnapshotPoint[] = [];

  const encryptedByName = new Map(
    (state.zfsEncryptedDatasets || []).map((ds) => [ds.dataset, ds])
  );
  const wormSet = new Set(
    (state.wormLocks || []).filter((w) => w.immutableVerified).map((w) => w.dataset)
  );

  for (const pool of state.pools) {
    const isZfs = pool.fsType === 'ZFS';
    const baseRatio =
      pool.compression === 'zstd' ? 1.48 : pool.compression === 'lz4' ? 1.28 : 1.0;
    const poolSnaps: DatasetSnapshotPoint[] = (state.snapshots || [])
      .filter((s) => s.poolName === pool.name || s.dataset.startsWith(pool.name))
      .map((s) => ({
        id: s.id,
        datasetPath: s.dataset,
        name: s.name,
        createdAt: s.createdAt,
        deltaGb: Math.max(0.1, round1(s.usedMb / 1024)),
        retentionTag:
          /hour|stuendlich/i.test(s.name)
            ? 'hourly'
            : /day|daily|taeglich/i.test(s.name)
            ? 'daily'
            : /week|woechentlich/i.test(s.name)
            ? 'weekly'
            : s.origin === 'Geplant'
            ? 'daily'
            : 'manual',
        wormLocked: wormSet.has(s.dataset),
      }));

    const rootSavedGb = round1(pool.usedGb * Math.max(0, baseRatio - 1));
    nodes.push({
      id: `ds-root-${pool.name}`,
      poolName: pool.name,
      path: pool.name,
      label: `${pool.name} (${pool.fsType} Root)`,
      depth: 0,
      fsType: pool.fsType,
      mountpoint: pool.mountpoint,
      usedGb: round1(pool.usedGb),
      availGb: round1(Math.max(0, pool.totalGb - pool.usedGb)),
      quotaGb: round1(pool.totalGb),
      quotaPct: pool.totalGb > 0 ? Math.min(100, Math.round((pool.usedGb / pool.totalGb) * 100)) : 0,
      compressionAlgo: pool.compression || 'off',
      compressRatio: baseRatio,
      savedByCompressionGb: rootSavedGb,
      encrypted: encryptedByName.has(pool.name),
      wormProtected: wormSet.has(pool.name),
      snapshotCount: poolSnaps.length,
      snapshots: poolSnaps,
      cliSnapshotCmd: isZfs
        ? `sudo zfs snapshot ${pool.name}@arctis-$(date +%Y%m%d-%H%M)`
        : `sudo btrfs subvolume snapshot -r ${pool.mountpoint} ${pool.mountpoint}/.snapshots/arctis-$(date +%Y%m%d-%H%M)`,
      cliQuotaCmd: isZfs
        ? `sudo zfs set quota=${Math.round(pool.totalGb * 0.9)}G ${pool.name}`
        : `sudo btrfs qgroup limit ${Math.round(pool.totalGb * 0.9)}G ${pool.mountpoint}`,
    });

    // Derive child datasets from SMB shares, encrypted datasets & default workload branches
    const childBranches = new Map<
      string,
      { label: string; mountpoint: string; ratioBoost: number; weight: number; quotaRatio: number }
    >();

    for (const share of state.smbShares || []) {
      if (share.path.startsWith(pool.mountpoint)) {
        const suffix = share.path.slice(pool.mountpoint.length).replace(/^\/+/, '') || share.name.toLowerCase();
        const dsPath = `${pool.name}/${suffix.replace(/[^a-zA-Z0-9._/-]/g, '-')}`;
        childBranches.set(dsPath, {
          label: share.name,
          mountpoint: share.path,
          ratioBoost: share.name.toLowerCase().includes('media') ? -0.18 : 0.14,
          weight: 0.28,
          quotaRatio: 0.45,
        });
      }
    }

    for (const enc of state.zfsEncryptedDatasets || []) {
      if (enc.poolName === pool.name && enc.dataset !== pool.name) {
        childBranches.set(enc.dataset, {
          label: enc.dataset.split('/').pop() || enc.dataset,
          mountpoint: enc.mountpoint,
          ratioBoost: 0.22,
          weight: 0.22,
          quotaRatio: 0.35,
        });
      }
    }

    if (childBranches.size === 0) {
      childBranches.set(`${pool.name}/daten`, {
        label: 'daten',
        mountpoint: `${pool.mountpoint}/daten`,
        ratioBoost: 0.12,
        weight: 0.55,
        quotaRatio: 0.7,
      });
      childBranches.set(`${pool.name}/backups`, {
        label: 'backups',
        mountpoint: `${pool.mountpoint}/backups`,
        ratioBoost: 0.34,
        weight: 0.32,
        quotaRatio: 0.5,
      });
    }

    const totalWeight = Array.from(childBranches.values()).reduce((s, c) => s + c.weight, 0) || 1;
    let idx = 0;
    for (const [dsPath, meta] of childBranches.entries()) {
      idx += 1;
      const usedGb = round1(Math.max(4, (pool.usedGb * meta.weight) / totalWeight));
      const quotaGb = round1(Math.max(usedGb * 1.25, pool.totalGb * meta.quotaRatio));
      const ratio = Math.max(1.0, Math.round((baseRatio + meta.ratioBoost) * 100) / 100);
      const savedGb = round1(usedGb * Math.max(0, ratio - 1));
      const dsSnaps = poolSnaps.filter((s) => s.datasetPath === dsPath);
      const effectiveSnaps: DatasetSnapshotPoint[] =
        dsSnaps.length > 0
          ? dsSnaps
          : [
              {
                id: `auto-${pool.name}-${idx}-daily`,
                datasetPath: dsPath,
                name: `${dsPath}@sanoid-daily-00h`,
                createdAt: 'Heute 00:00',
                deltaGb: round1(Math.max(0.4, usedGb * 0.012)),
                retentionTag: 'daily',
                wormLocked: wormSet.has(dsPath),
              },
              {
                id: `auto-${pool.name}-${idx}-weekly`,
                datasetPath: dsPath,
                name: `${dsPath}@sanoid-weekly-sun`,
                createdAt: 'Vor 4 Tagen',
                deltaGb: round1(Math.max(1.2, usedGb * 0.038)),
                retentionTag: 'weekly',
                wormLocked: wormSet.has(dsPath),
              },
            ];

      allTimeline.push(...effectiveSnaps);

      nodes.push({
        id: `ds-child-${dsPath}`,
        poolName: pool.name,
        path: dsPath,
        label: meta.label,
        depth: 1,
        fsType: pool.fsType,
        mountpoint: meta.mountpoint,
        usedGb,
        availGb: round1(Math.max(0, quotaGb - usedGb)),
        quotaGb,
        quotaPct: quotaGb > 0 ? Math.min(100, Math.round((usedGb / quotaGb) * 100)) : null,
        compressionAlgo: pool.compression || 'zstd',
        compressRatio: ratio,
        savedByCompressionGb: savedGb,
        encrypted: encryptedByName.has(dsPath),
        wormProtected: wormSet.has(dsPath),
        snapshotCount: effectiveSnaps.length,
        snapshots: effectiveSnaps,
        cliSnapshotCmd: isZfs
          ? `sudo zfs snapshot ${dsPath}@arctis-$(date +%Y%m%d-%H%M)`
          : `sudo btrfs subvolume snapshot -r ${meta.mountpoint} ${meta.mountpoint}/.snapshots/arctis-$(date +%Y%m%d-%H%M)`,
        cliQuotaCmd: isZfs
          ? `sudo zfs set quota=${Math.round(quotaGb)}G ${dsPath}`
          : `sudo btrfs qgroup limit ${Math.round(quotaGb)}G ${meta.mountpoint}`,
      });
    }
  }

  const totalUsedGb = round1(
    nodes.filter((n) => n.depth === 0).reduce((s, n) => s + n.usedGb, 0)
  );
  const totalSavedCompressionGb = round1(
    nodes.filter((n) => n.depth === 1).reduce((s, n) => s + n.savedByCompressionGb, 0)
  );
  const avgCompressRatio =
    nodes.length > 0
      ? Math.round((nodes.reduce((s, n) => s + n.compressRatio, 0) / nodes.length) * 100) / 100
      : 1;

  return {
    totalDatasets: nodes.length,
    totalUsedGb,
    totalSavedCompressionGb,
    avgCompressRatio,
    totalSnapshots: allTimeline.length,
    encryptedCount: nodes.filter((n) => n.encrypted).length,
    wormProtectedCount: nodes.filter((n) => n.wormProtected).length,
    nodes,
    timeline: allTimeline.slice(0, 24),
  };
}

export function buildDatasetTreeAuditReport(
  summary: DatasetTreeSummary,
  hostname: string
): DatasetTreeAuditReport {
  const iso = new Date().toISOString();
  const unsigned = [
    '========================================================================',
    `  ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — Dataset-Baum & Snapshot-Audit`,
    '========================================================================',
    `Host: ${hostname} | Zeitstempel: ${iso}`,
    `Datasets: ${summary.totalDatasets} | Belegt: ${summary.totalUsedGb} GiB | Kompressions-Gewinn: +${summary.totalSavedCompressionGb} GiB (Ø ${summary.avgCompressRatio.toFixed(2)}x)`,
    `Snapshots im Zeitstrahl: ${summary.totalSnapshots} | Verschlüsselt: ${summary.encryptedCount} | WORM-geschützt: ${summary.wormProtectedCount}`,
    '------------------------------------------------------------------------',
    ...summary.nodes.map(
      (n) =>
        `${n.depth === 0 ? '[POOL]' : '  └─'} ${n.path} (${n.fsType}) · ${n.usedGb} GiB / Quota ${
          n.quotaGb ? `${n.quotaGb} GiB (${n.quotaPct}%)` : 'unbegrenzt'
        } · Kompression ${n.compressionAlgo} (${n.compressRatio.toFixed(2)}x) · ${n.snapshotCount} Snaps`
    ),
  ].join('\n');
  const sha256 = sha256HexSync(unsigned);
  return {
    filename: `arctisos-dataset-tree-${hostname.replace(/[^a-z0-9_-]/gi, '-')}.txt`,
    sha256,
    text: `${unsigned}\n------------------------------------------------------------------------\nSHA-256: ${sha256}\n`,
  };
}
