import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Cpu,
  Database,
  HardDrive,
  Layers,
  Pause,
  Play,
  RefreshCw,
  Server,
  ShieldCheck,
  AlertTriangle,
  Zap,
  Plus,
  X,
  Thermometer,
  RotateCcw,
  Flame,
} from 'lucide-react';
import { DiskDevice, NasState, StoragePool, ZfsSpecialVdev } from '../../types/nas';
import {
  executeHostAction,
  LiveConnectionMode,
  LiveSystemMetricsPayload,
} from '../../utils/liveHostClient';
import { useLiveTelemetryBus } from '../../hooks/useLiveTelemetryBus';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface StorageTopologyMapPanelProps {
  state: NasState;
  connectionMode?: LiveConnectionMode;
  adminToken?: string | null;
  onRequireAuth?: () => void;
  initialPoolId?: string | null;
  onTriggerScrub: (poolId: string) => void;
  onOpenAddVdev: (poolName: string) => void;
  onNotify: (msg: string) => void;
  initialViewMode?: DualViewMode;
}

type FlowFilter = 'all' | 'read' | 'write' | 'cache';

interface TopologyNodeDetails {
  id: string;
  title: string;
  subtitle: string;
  tier: 'Host / Protokolle' | 'Caching-Layer' | 'VDEV-Layout' | 'Physisches Laufwerk';
  status: 'ONLINE' | 'WARNUNG' | 'AVAIL' | 'SCRUBBING';
  cachePolicy: string;
  metrics: Array<{ label: string; value: string; tone?: 'default' | 'good' | 'warn' | 'accent' }>;
  description: string;
}

function getDriveCachingStatus(disk: DiskDevice | undefined, role: 'data' | 'slog' | 'l2arc' | 'special' | 'spare'): {
  shortLabel: string;
  detail: string;
} {
  if (role === 'spare') {
    return {
      shortLabel: 'Standby · Idle',
      detail: 'Hot Spare im Bereitschaftsmodus (Write-Cache inaktiv bis Resilvering)',
    };
  }
  if (role === 'slog') {
    return {
      shortLabel: 'Sync FUA · PLP',
      detail: 'Power-Loss-Protected NVMe (FUA Direct Sync · kein flüchtiger Write-Back)',
    };
  }
  if (role === 'l2arc') {
    return {
      shortLabel: 'Read-Cache · Warm',
      detail: 'Persistenter L2ARC Lese-Cache (asynchrones Feed über ARC-Eviction)',
    };
  }
  if (role === 'special') {
    return {
      shortLabel: 'Meta-Cache · Mirror',
      detail: 'NVMe-Mirror mit aktiviertem DRAM-Puffer & Metadaten-Pinning (<= 64K)',
    };
  }
  if (disk?.interfaceType.startsWith('NVMe')) {
    return {
      shortLabel: 'NVMe PLP · WCE',
      detail: 'Enterprise NVMe Write-Cache aktiv (PLP-Kondensator + Volatile Write Cache)',
    };
  }
  return {
    shortLabel: 'HDD WCE · 256MB',
    detail: 'SATA/SAS Drive Write-Cache aktiv (ZFS TXG Flush & Barrier-geschützt)',
  };
}

interface DiskModalTarget {
  devicePath: string;
  role: 'data' | 'spare';
  disk?: DiskDevice;
  tempC: number;
  cache: { shortLabel: string; detail: string };
}

function parseRawInt(raw: string | undefined): number {
  if (!raw) return 0;
  const match = raw.match(/\d+/);
  return match ? Number.parseInt(match[0], 10) : 0;
}

function computeZfsDiskErrorCounts(disk: DiskDevice | undefined, cleared: boolean) {
  if (!disk) {
    return { read: 0, write: 0, cksum: 0, reallocated: 0, pending: 0, crcErrors: 0, stateLabel: 'ONLINE' };
  }
  const attrs = disk.smartAttributes ?? [];
  const byId = (id: number) => parseRawInt(attrs.find((a) => a.id === id)?.rawValue);
  const reallocated = byId(5);
  const uncorrectable = byId(187) + byId(198);
  const pending = byId(197);
  const crcErrors = byId(199);
  const nvmeMediaErrors = disk.nvmeLog?.mediaErrors ?? 0;

  const rawRead = uncorrectable + pending + nvmeMediaErrors;
  const rawWrite = disk.healthStatus === 'FEHLER' ? Math.max(1, reallocated) : 0;
  const rawCksum = crcErrors + (nvmeMediaErrors > 0 ? nvmeMediaErrors : 0);

  return {
    read: cleared ? 0 : rawRead,
    write: cleared ? 0 : rawWrite,
    cksum: cleared ? 0 : rawCksum,
    reallocated,
    pending,
    crcErrors,
    stateLabel:
      disk.healthStatus === 'FEHLER'
        ? 'FAULTED'
        : disk.healthStatus === 'WARNUNG' && !cleared
        ? 'ONLINE (WARN)'
        : 'ONLINE',
  };
}

export const StorageTopologyMapPanel: React.FC<StorageTopologyMapPanelProps> = ({
  state,
  connectionMode = 'preview',
  adminToken = null,
  onRequireAuth,
  initialPoolId,
  onTriggerScrub,
  onOpenAddVdev,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const isLiveHost = connectionMode === 'live-host';
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const [selectedPoolId, setSelectedPoolId] = useState<string>(
    initialPoolId ?? state.pools[0]?.id ?? ''
  );
  const [flowFilter, setFlowFilter] = useState<FlowFilter>('all');
  const [liveFlow, setLiveFlow] = useState(true);
  const [showHeatmap, setShowHeatmap] = useState(true);
  const [selectedNodeId, setSelectedNodeId] = useState<string>('vdev-primary');
  const [flowTick, setFlowTick] = useState(0);
  const [liveMetrics, setLiveMetrics] = useState<LiveSystemMetricsPayload | null>(null);
  const [activeDiskModal, setActiveDiskModal] = useState<DiskModalTarget | null>(null);
  const [clearedDiskErrors, setClearedDiskErrors] = useState<Record<string, boolean>>({});
  const [runningSmartTests, setRunningSmartTests] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!activeDiskModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveDiskModal(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeDiskModal]);

  useEffect(() => {
    if (initialPoolId && state.pools.some((p) => p.id === initialPoolId)) {
      setSelectedPoolId(initialPoolId);
      setSelectedNodeId('vdev-primary');
      setActiveDiskModal(null);
    }
  }, [initialPoolId, state.pools]);

  const telemetryBus = useLiveTelemetryBus(liveFlow && isLiveHost ? 'live-host' : 'preview', 3500, 36);

  useEffect(() => {
    if (!liveFlow) return;
    if (isLiveHost) {
      const currentPt = telemetryBus.current ?? telemetryBus.history[telemetryBus.history.length - 1];
      if (!currentPt) return;
      setLiveMetrics({
        ok: true,
        collectedAt: telemetryBus.collectedAt ?? new Date().toISOString(),
        current: currentPt,
        memoryUsedPct: telemetryBus.memoryUsedPct ?? 0,
        history: telemetryBus.history,
      });
      return;
    }
    const timer = window.setInterval(() => {
      setFlowTick((t) => (t + 1) % 1000);
    }, 2400);
    return () => window.clearInterval(timer);
  }, [liveFlow, isLiveHost, telemetryBus.collectedAt, telemetryBus.current, telemetryBus.history, telemetryBus.memoryUsedPct]);

  const activePool: StoragePool | undefined =
    state.pools.find((p) => p.id === selectedPoolId) ?? state.pools[0];

  const poolSpecialVdevs = useMemo(() => {
    if (!activePool) return [];
    return state.zfsSpecialVdevs.filter((v) => v.poolName === activePool.name);
  }, [state.zfsSpecialVdevs, activePool]);

  const slogVdev = poolSpecialVdevs.find((v) => v.vdevType === 'SLOG (ZIL)');
  const l2arcVdev = poolSpecialVdevs.find((v) => v.vdevType === 'L2ARC (Cache)');
  const metadataVdev = poolSpecialVdevs.find((v) => v.vdevType === 'Special Metadata');
  const spareVdev = poolSpecialVdevs.find((v) => v.vdevType === 'Hot Spare');
  const draidVdev = poolSpecialVdevs.find((v) => v.vdevType === 'dRAID');

  const liveStats = useMemo(() => {
    if (!activePool) {
      return { readIops: 0, writeIops: 0, readMBs: 0, writeMBs: 0, arcHit: 0, l2arcHit: 0 };
    }
    if (isLiveHost) {
      const cur = liveMetrics?.current;
      return {
        readIops: cur?.readIops ?? activePool.readIops ?? 0,
        writeIops: cur?.writeIops ?? activePool.writeIops ?? 0,
        readMBs: cur?.readMBs ?? 0,
        writeMBs: cur?.writeMBs ?? 0,
        arcHit: cur?.zfsArc?.arcHitPct ?? 0,
        l2arcHit: cur?.zfsArc?.l2arcHitPct ?? 0,
      };
    }
    const wave = Math.sin(flowTick * 0.85) * 0.06;
    const readIops = Math.round(activePool.readIops * (1 + wave));
    const writeIops = Math.round(activePool.writeIops * (1 - wave * 0.7));
    const readMBs = Math.max(45, Math.round((readIops * 32) / 1024));
    const writeMBs = Math.max(28, Math.round((writeIops * 32) / 1024));
    const arcHit = Number(
      Math.min(99.5, Math.max(82, (activePool.arcHitRatio ?? 94.5) + Math.sin(flowTick * 0.6) * 0.4)).toFixed(1)
    );
    const l2arcHit = Number((31.4 + Math.cos(flowTick * 0.5) * 1.2).toFixed(1));
    return { readIops, writeIops, readMBs, writeMBs, arcHit, l2arcHit };
  }, [activePool, flowTick, isLiveHost, liveMetrics]);

  const getHeatColor = (intensity: number): string => {
    if (intensity >= 0.8) return '#ef4444';
    if (intensity >= 0.58) return '#f59e0b';
    if (intensity >= 0.32) return '#10b981';
    return '#0ea5e9';
  };

  const memberDrives = useMemo(() => {
    if (!activePool) return [];
    const sensors = state.lmSensors?.sensors ?? [];
    const driveCount = Math.max(1, activePool.devices.length);
    const isScrubbing = activePool.status === 'SCRUBBING';
    const recentHist = isLiveHost ? (liveMetrics?.history ?? []).slice(-10) : [];

    return activePool.devices.map((devPath, idx) => {
      const disk = state.disks.find((d) => d.devicePath === devPath);
      const sensor = sensors.find((s) => s.deviceRef === devPath);
      const liveNvmeTemp = liveMetrics?.current?.nvmeTemps?.[devPath];
      const tempC = liveNvmeTemp ?? sensor?.currentC ?? disk?.temperatureC ?? 0;
      const cache = getDriveCachingStatus(disk, 'data');
      const isNvme = Boolean(disk?.interfaceType.startsWith('NVMe'));
      const maxBusMBs = isNvme ? 2400 : 230;

      let readMBs = 0;
      let writeMBs = 0;
      let totalMBs = 0;
      let loadPct = 0;
      let heatCells: number[];

      if (isLiveHost) {
        readMBs = Number((liveStats.readMBs / driveCount).toFixed(1));
        writeMBs = Number((liveStats.writeMBs / driveCount).toFixed(1));
        totalMBs = Number((readMBs + writeMBs).toFixed(1));
        loadPct = Math.min(100, Math.round((totalMBs / maxBusMBs) * 100));
        const padded = Array.from({ length: 10 }, (_, cellIdx) => {
          const histIdx = cellIdx - (10 - recentHist.length);
          if (histIdx < 0) return 0.04;
          const pt = recentHist[histIdx];
          const sampleMBs = ((pt.readMBs || 0) + (pt.writeMBs || 0)) / driveCount;
          return Math.min(1, Math.max(0.04, sampleMBs / maxBusMBs));
        });
        heatCells = padded;
      } else {
        const phase = idx * 1.45 + activePool.name.length * 0.7;
        const readShare = (liveStats.readMBs / driveCount) * (isNvme ? 1.85 : 1.15);
        const writeShare = (liveStats.writeMBs / driveCount) * (isNvme ? 1.65 : 1.05);
        const burstWave = 0.82 + 0.34 * (0.5 + 0.5 * Math.sin(flowTick * 0.75 + phase));
        const writeWave = 0.78 + 0.38 * (0.5 + 0.5 * Math.cos(flowTick * 0.62 + phase * 1.3));
        const scrubBoost = isScrubbing ? 1.45 : 1;
        readMBs = Math.max(
          isNvme ? 65 : 18,
          Math.round(readShare * burstWave * scrubBoost * (idx % 2 === 0 ? 1.12 : 0.92))
        );
        writeMBs = Math.max(
          isNvme ? 40 : 12,
          Math.round(writeShare * writeWave * (idx % 3 === 1 ? 1.18 : 0.94))
        );
        totalMBs = readMBs + writeMBs;
        loadPct = Math.min(98, Math.max(8, Math.round((totalMBs / maxBusMBs) * 100)));
        heatCells = Array.from({ length: 10 }, (_, cellIdx) => {
          const t = flowTick - (9 - cellIdx);
          const hRead = 0.82 + 0.34 * (0.5 + 0.5 * Math.sin(t * 0.75 + phase));
          const hWrite = 0.78 + 0.38 * (0.5 + 0.5 * Math.cos(t * 0.62 + phase * 1.3));
          const sampleMBs =
            readShare * hRead * scrubBoost * (idx % 2 === 0 ? 1.12 : 0.92) +
            writeShare * hWrite * (idx % 3 === 1 ? 1.18 : 0.94);
          return Math.min(1, Math.max(0.1, sampleMBs / maxBusMBs));
        });
      }

      const currentHeat = heatCells[heatCells.length - 1];
      const dominantOp: 'read' | 'write' | 'mixed' =
        flowFilter === 'read'
          ? 'read'
          : flowFilter === 'write'
          ? 'write'
          : readMBs > writeMBs * 1.35
          ? 'read'
          : writeMBs > readMBs * 1.25
          ? 'write'
          : 'mixed';

      const pulseDurationSec = Number(Math.max(0.45, 1.55 - (loadPct / 100) * 1.05).toFixed(2));
      const ledColor =
        disk?.healthStatus === 'FEHLER'
          ? '#ef4444'
          : dominantOp === 'write'
          ? '#f59e0b'
          : dominantOp === 'read'
          ? '#38bdf8'
          : '#10b981';

      return {
        nodeId: `drive-${idx}`,
        devicePath: devPath,
        disk,
        tempC,
        cache,
        isNvme,
        readMBs,
        writeMBs,
        totalMBs,
        loadPct,
        heatCells,
        currentHeat,
        heatColor: getHeatColor(currentHeat),
        dominantOp,
        pulseDurationSec,
        ledColor,
      };
    });
  }, [activePool, state.disks, state.lmSensors, liveStats, flowTick, flowFilter, isLiveHost, liveMetrics]);

  const nodeCatalog = useMemo<Record<string, TopologyNodeDetails>>(() => {
    if (!activePool) return {};
    const map: Record<string, TopologyNodeDetails> = {};
    const activeSmb = state.smbShares.reduce((sum, s) => sum + (s.enabled ? s.activeClients : 0), 0);
    const activeNfs = state.nfsExports.reduce((sum, e) => sum + (e.enabled ? e.activeMounts : 0), 0);
    const usedPct = Math.min(100, Math.round((activePool.usedGb / activePool.totalGb) * 100));

    map['host-io'] = {
      id: 'host-io',
      title: `Host & Clients → ${activePool.mountpoint}`,
      subtitle: `${state.hostname} · SMB3 Multichannel, NFSv4.2 & Lokaler I/O`,
      tier: 'Host / Protokolle',
      status: 'ONLINE',
      cachePolicy: 'Kernel VFS + Zero-Copy Socket Buffers',
      metrics: [
        { label: 'Lese-IOPS / Durchsatz', value: `${liveStats.readIops.toLocaleString('de-DE')} IOPS · ${liveStats.readMBs} MB/s`, tone: 'accent' },
        { label: 'Schreib-IOPS / Durchsatz', value: `${liveStats.writeIops.toLocaleString('de-DE')} IOPS · ${liveStats.writeMBs} MB/s`, tone: 'warn' },
        { label: 'Aktive Protokoll-Clients', value: `${activeSmb} SMB · ${activeNfs} NFS`, tone: 'good' },
        { label: 'Mount-Optionen', value: activePool.mountOptions },
      ],
      description:
        'Eingehende Lese- und Schreibanforderungen der NAS-Protokolle und VMs werden zunächst über den RAM-/Cache-Layer geroutet, bevor synchrone Transaktionen ins Intent-Log (SLOG/Journal) und asynchrone Blöcke ins Data-VDEV geschrieben werden.',
    };

    if (activePool.fsType === 'ZFS') {
      map['cache-ram'] = {
        id: 'cache-ram',
        title: 'ZFS ARC (Adaptive Replacement Cache)',
        subtitle: 'Flüchtiger RAM-Lese- & TXG-Schreibpuffer',
        tier: 'Caching-Layer',
        status: 'ONLINE',
        cachePolicy: 'MRU / MFU Dual-List RAM Cache (lz4-komprimiert)',
        metrics: [
          { label: 'ARC Hit-Rate', value: `${liveStats.arcHit}%`, tone: 'good' },
          { label: 'Cache-Treffer Durchsatz', value: `${Math.round(liveStats.readMBs * (liveStats.arcHit / 100))} MB/s direkt aus RAM`, tone: 'accent' },
          { label: 'TXG Commit-Intervall', value: '5 Sek. (zfs_txg_timeout)' },
          { label: 'Deduplizierung', value: activePool.dedup ? 'Aktiv (DDT im RAM)' : 'Deaktiviert (empfohlen)' },
        ],
        description:
          'Über 90 % aller Lesezugriffe werden direkt aus dem schnellen Hauptspeicher bedient, ohne mechanische HDDs zu belasten. Verdrängte Blöcke speisen den NVMe-L2ARC.',
      };
    } else if (activePool.fsType === 'Btrfs') {
      map['cache-ram'] = {
        id: 'cache-ram',
        title: 'Linux Page Cache & space_cache=v2',
        subtitle: 'CoW Write-Back Puffer + ZSTD:3 Pipeline',
        tier: 'Caching-Layer',
        status: 'ONLINE',
        cachePolicy: 'Page Cache + Free-Space-Tree (v2) + Async Discard',
        metrics: [
          { label: 'Kompression', value: activePool.compression.toUpperCase(), tone: 'accent' },
          { label: 'Lese-Durchsatz', value: `${liveStats.readMBs} MB/s`, tone: 'good' },
          { label: 'Write-Back Flush', value: '30 Sek. Commit / CoW Extent' },
          { label: 'TRIM / Discard', value: 'discard=async (NVMe optimiert)' },
        ],
        description:
          'Btrfs bündelt Schreibvorgänge im Kernel Page Cache, komprimiert Extents inline via ZSTD und schreibt Copy-on-Write mit Prüfsummen auf den NVMe-Mirror.',
      };
    } else {
      map['cache-ram'] = {
        id: 'cache-ram',
        title: 'XFS Journal (logbufs=8) & Page Cache',
        subtitle: 'Parallele Allocation Groups (AG) + Reflink CRC',
        tier: 'Caching-Layer',
        status: 'ONLINE',
        cachePolicy: 'In-Memory Log Buffers (8 × 256 KB) + Direct I/O Support',
        metrics: [
          { label: 'Log-Puffer', value: '8 × 256 KB (logbufs=8)', tone: 'accent' },
          { label: 'Lese- / Schreib-IOPS', value: `${liveStats.readIops.toLocaleString('de-DE')} / ${liveStats.writeIops.toLocaleString('de-DE')}`, tone: 'good' },
          { label: 'Reflink & CRC', value: 'Aktiv (reflink=1, inode64)' },
          { label: 'Latenzprofil', value: '< 0.25 ms (VM-Scratch optimiert)' },
        ],
        description:
          'XFS verarbeitet parallele VM-Queues über unabhängige Allocation Groups direkt mit geringstem Metadata-Overhead und schnellem Ring-Journal.',
      };
    }

    const addSpecialNode = (id: string, vdev: ZfsSpecialVdev, role: 'slog' | 'l2arc' | 'special' | 'spare') => {
      const cacheInfo = getDriveCachingStatus(undefined, role);
      map[id] = {
        id,
        title: `${vdev.vdevType}`,
        subtitle: vdev.devices.join(' + '),
        tier: role === 'spare' ? 'VDEV-Layout' : 'Caching-Layer',
        status: vdev.status === 'AVAIL' ? 'AVAIL' : 'ONLINE',
        cachePolicy: cacheInfo.detail,
        metrics: [
          { label: 'Zugeordneter Pool', value: vdev.poolName, tone: 'accent' },
          { label: 'Kapazität', value: `${vdev.capacityGb >= 1000 ? `${(vdev.capacityGb / 1000).toFixed(1)} TB` : `${vdev.capacityGb} GB`}` },
          { label: 'Status', value: vdev.status, tone: vdev.status === 'ONLINE' ? 'good' : 'default' },
          {
            label: role === 'l2arc' ? 'L2ARC Hit-Rate' : role === 'slog' ? 'Sync-Latenz' : 'Funktion',
            value:
              role === 'l2arc'
                ? `${liveStats.l2arcHit}% (Persistent)`
                : role === 'slog'
                ? '0.08 ms (PLP NVMe)'
                : role === 'special'
                ? 'Metadaten + <= 64K Blöcke'
                : 'Auto-Resilver (zfs-zed)',
            tone: 'good',
          },
        ],
        description: vdev.note,
      };
    };

    if (slogVdev) addSpecialNode('vdev-slog', slogVdev, 'slog');
    if (l2arcVdev) addSpecialNode('vdev-l2arc', l2arcVdev, 'l2arc');
    if (metadataVdev) addSpecialNode('vdev-meta', metadataVdev, 'special');
    if (spareVdev) addSpecialNode('vdev-spare', spareVdev, 'spare');

    const parityText = activePool.topology.includes('RAIDZ2')
      ? '2 Paritäts-Laufwerke (2 Ausfälle toleriert)'
      : activePool.topology.includes('RAIDZ1')
      ? '1 Paritäts-Laufwerk (1 Ausfall toleriert)'
      : activePool.topology.includes('Mirror') || activePool.topology.includes('RAID1')
      ? 'Gespiegelt (1 Ausfall toleriert)'
      : activePool.topology.includes('dRAID')
      ? 'Declustered Parity (beschleunigter Rebuild)'
      : 'Single-VDEV (keine lokale Parität)';

    map['vdev-primary'] = {
      id: 'vdev-primary',
      title: `Data-VDEV · ${activePool.name}`,
      subtitle: `${activePool.fsType} · ${activePool.topology}`,
      tier: 'VDEV-Layout',
      status: activePool.status === 'SCRUBBING' ? 'SCRUBBING' : activePool.status === 'DEGRADED' ? 'WARNUNG' : 'ONLINE',
      cachePolicy:
        activePool.fsType === 'ZFS'
          ? `TXG-Write-Aggregation · Kompression ${activePool.compression.toUpperCase()}`
          : activePool.fsType === 'Btrfs'
          ? `CoW Extent Allocation · Kompression ${activePool.compression.toUpperCase()}`
          : 'Allocation Groups · Reflink CRC32C',
      metrics: [
        { label: 'Kapazität / Belegung', value: `${(activePool.usedGb / 1000).toFixed(2)} / ${(activePool.totalGb / 1000).toFixed(1)} TB (${usedPct}%)`, tone: usedPct > 85 ? 'warn' : 'accent' },
        { label: 'Redundanz-Schutz', value: parityText, tone: parityText.includes('keine') ? 'warn' : 'good' },
        { label: 'Laufwerke im VDEV', value: `${activePool.devices.length} physische Geräte` },
        { label: 'Letzter Scrub / Check', value: activePool.lastScrub },
      ],
      description: draidVdev
        ? `Primäres Daten-VDEV gekoppelt mit ${draidVdev.vdevType} (${draidVdev.devices.join(', ')}). Prüfsummen werden bei jedem Lesezugriff verifiziert.`
        : `Primäres Daten-VDEV des Pools "${activePool.name}". Alle Datenblöcke werden gemäß ${activePool.topology} über die ${activePool.devices.length} Mitgliedslaufwerke verteilt.`,
    };

    memberDrives.forEach((m) => {
      const wearPct = m.disk?.nvmeLog?.percentageUsed;
      const sparePct = m.disk?.nvmeLog?.availableSparePct;
      map[m.nodeId] = {
        id: m.nodeId,
        title: `${m.devicePath} · ${m.disk?.model ?? 'Physisches Laufwerk'}`,
        subtitle: `${m.disk?.interfaceType ?? 'Blockgerät'} · SN ${m.disk?.serial ?? '—'}`,
        tier: 'Physisches Laufwerk',
        status: m.disk?.healthStatus === 'PASSED' ? 'ONLINE' : 'WARNUNG',
        cachePolicy: m.cache.detail,
        metrics: [
          {
            label: 'Live I/O Durchsatz (R / W)',
            value: `R ${m.readMBs} · W ${m.writeMBs} MB/s (${m.loadPct}% Last)`,
            tone: m.loadPct >= 75 ? 'warn' : 'accent',
          },
          { label: 'Temperatur / SMART', value: `${m.tempC} °C · ${m.disk?.healthStatus ?? 'PASSED'}`, tone: m.tempC >= 55 || m.disk?.healthStatus !== 'PASSED' ? 'warn' : 'good' },
          {
            label: wearPct !== undefined ? 'NVMe Wear / Spare' : 'Betriebsstunden',
            value:
              wearPct !== undefined
                ? `${wearPct}% Wear · ${sparePct ?? 100}% Spare`
                : `${m.disk?.powerOnHours.toLocaleString('de-DE') ?? '—'} Std.`,
            tone: wearPct !== undefined && wearPct >= 12 ? 'warn' : 'default',
          },
          { label: 'Drive Caching', value: m.cache.shortLabel, tone: 'accent' },
        ],
        description: `Mitglied des Data-VDEVs "${activePool.name}" (${activePool.topology}). Aktive I/O-Auslastung: ${m.loadPct}% (${m.totalMBs} MB/s gesamt). Letzter SMART-Selbsttest: ${m.disk?.lastSelfTest ?? 'Unbekannt'}.`,
      };
    });

    return map;
  }, [activePool, state, liveStats, slogVdev, l2arcVdev, metadataVdev, spareVdev, draidVdev, memberDrives]);

  if (!activePool) {
    return null;
  }

  const inspectedNode = nodeCatalog[selectedNodeId] ?? nodeCatalog['vdev-primary'];

  // Compute SVG layout coordinates cleanly so all nodes fit without clipping or overlap
  const cacheNodes: Array<{
    id: string;
    label: string;
    sublabel: string;
    badge: string;
    kind: 'ram' | 'slog' | 'l2arc' | 'meta';
    y: number;
  }> = [];

  const rawCacheItems: Array<Omit<(typeof cacheNodes)[number], 'y'>> = [
    {
      id: 'cache-ram',
      label:
        activePool.fsType === 'ZFS'
          ? 'RAM ARC Cache'
          : activePool.fsType === 'Btrfs'
          ? 'Page Cache + CoW'
          : 'XFS Journal (AG)',
      sublabel:
        activePool.fsType === 'ZFS'
          ? `Hit-Rate ${liveStats.arcHit}% · TXG 5s`
          : activePool.fsType === 'Btrfs'
          ? `space_cache=v2 · ${activePool.compression.toUpperCase()}`
          : 'logbufs=8 · Reflink CRC',
      badge: activePool.fsType === 'ZFS' ? 'READ/WRITE RAM' : 'KERNEL CACHE',
      kind: 'ram',
    },
  ];

  if (slogVdev) {
    rawCacheItems.push({
      id: 'vdev-slog',
      label: 'SLOG (ZIL)',
      sublabel: `${slogVdev.capacityGb} GB · Sync < 0.1 ms`,
      badge: 'SYNC WRITE · PLP',
      kind: 'slog',
    });
  }
  if (l2arcVdev) {
    rawCacheItems.push({
      id: 'vdev-l2arc',
      label: 'L2ARC (NVMe)',
      sublabel: `${l2arcVdev.capacityGb} GB · Hit ${liveStats.l2arcHit}%`,
      badge: 'PERSISTENT READ',
      kind: 'l2arc',
    });
  }
  if (metadataVdev) {
    rawCacheItems.push({
      id: 'vdev-meta',
      label: 'Special Metadata',
      sublabel: `${metadataVdev.capacityGb} GB · <= 64K Mirror`,
      badge: 'META ACCEL',
      kind: 'meta',
    });
  }

  const driveRowCount = Math.max(memberDrives.length + (spareVdev ? 1 : 0), rawCacheItems.length, 2);
  const svgWidth = 1072;
  const rowStep = 94;
  const svgHeight = Math.max(360, driveRowCount * rowStep + 80);
  const centerY = svgHeight / 2;

  const cacheBlockH = 64;
  const cacheGap = 14;
  const totalCacheH = rawCacheItems.length * cacheBlockH + (rawCacheItems.length - 1) * cacheGap;
  const cacheStartY = Math.max(46, (svgHeight - totalCacheH) / 2);
  rawCacheItems.forEach((item, idx) => {
    cacheNodes.push({
      ...item,
      y: cacheStartY + idx * (cacheBlockH + cacheGap),
    });
  });

  const driveBlockH = 78;
  const driveGap = 12;
  const totalDrives = memberDrives.length + (spareVdev ? 1 : 0);
  const totalDriveH = totalDrives * driveBlockH + Math.max(0, totalDrives - 1) * driveGap;
  const driveStartY = Math.max(44, (svgHeight - totalDriveH) / 2);

  const vdevBoxH = 114;
  const vdevBoxY = spareVdev ? Math.max(54, centerY - vdevBoxH / 2 - 28) : centerY - vdevBoxH / 2;
  const spareBoxH = 56;
  const spareBoxY = vdevBoxY + vdevBoxH + 22;

  const hostBoxX = 22;
  const hostBoxW = 176;
  const hostBoxH = 112;
  const hostBoxY = centerY - hostBoxH / 2;

  const cacheBoxX = 262;
  const cacheBoxW = 204;

  const vdevBoxX = 532;
  const vdevBoxW = 212;

  const driveBoxX = 808;
  const driveBoxW = 242;

  const showRead = flowFilter === 'all' || flowFilter === 'read';
  const showWrite = flowFilter === 'all' || flowFilter === 'write';
  const showCache = flowFilter === 'all' || flowFilter === 'cache';

  const makeCurve = (x1: number, y1: number, x2: number, y2: number) => {
    const midX = (x1 + x2) / 2;
    return `M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2} ${y2}`;
  };

  const studioActivePool = state.pools.find((p) => p.id === selectedPoolId) ?? state.pools[0];
  const degradedPoolCount = state.pools.filter((p) => p.status !== 'ONLINE').length;

  return (
    <div className="space-y-5">
      <DualViewStudioBanner
        title="ZFS-Topologie & Live-Datenfluss-Studio"
        subtitle="Interaktive VDEV-, Cache-Tier- und Laufwerkskarte mit Scrub-Steuerung und CLI-Diagnose."
        versionTag="v3.6.0 Norda Kardelo"
        mode={studioMode}
        onModeChange={setStudioMode}
        onNotify={onNotify}
        reportFilename={`arctis-zfs-topology-${studioActivePool?.name || 'pools'}.txt`}
        buildReportText={() =>
          [
            `ArctisOS ZFS-Topologie-Bericht`,
            `Aktiver Pool: ${studioActivePool?.name || 'keiner'} (${studioActivePool?.topology || '-'})`,
            `Pools gesamt: ${state.pools.length} · Degradiert: ${degradedPoolCount}`,
            `Laufwerke gesamt: ${state.disks.length} · Wärmekarte: ${showHeatmap ? 'aktiv' : 'aus'}`,
          ].join('\n')
        }
        kpis={[
          {
            label: 'Aktiver Pool',
            value: studioActivePool ? studioActivePool.name : '—',
            sublabel: studioActivePool ? `${studioActivePool.topology} · ${studioActivePool.fsType}` : 'Kein Pool',
            tone: degradedPoolCount > 0 ? 'warn' : 'ok',
          },
          {
            label: 'Pool-Status',
            value: `${state.pools.length - degradedPoolCount}/${state.pools.length} ONLINE`,
            sublabel: degradedPoolCount > 0 ? `${degradedPoolCount} Pool(s) prüfen` : 'Volle Redundanz',
            tone: degradedPoolCount > 0 ? 'crit' : 'ok',
          },
          {
            label: 'Physische Laufwerke',
            value: `${state.disks.length}`,
            sublabel: `Heatmap ${showHeatmap ? 'aktiv' : 'aus'} · Datenfluss ${liveFlow ? 'Live' : 'Pause'}`,
          },
          {
            label: 'Datenfluss-Filter',
            value: flowFilter.toUpperCase(),
            sublabel: 'Klick auf VDEV oder Disk für Details',
          },
        ]}
        templates={[
          {
            id: 'topo-scrub-now',
            title: 'Pool-Scrub starten',
            description: `Prüft alle Prüfsummen und Blöcke auf Pool „${studioActivePool?.name || 'tank'}“.`,
            actionLabel: 'Scrub auslösen',
            onApply: () => {
              if (studioActivePool) onTriggerScrub(studioActivePool.id);
              onNotify(`ZFS-Scrub für Pool „${studioActivePool?.name || 'tank'}“ angefordert.`);
            },
          },
          {
            id: 'topo-cache-focus',
            title: 'Cache- & Heatmap-Fokus',
            description: 'Blendet L2ARC/SLOG-Datenfluss samt Laufwerks-Temperatur-Heatmap ein.',
            actionLabel: 'Fokus setzen',
            onApply: () => {
              setFlowFilter('cache');
              setShowHeatmap(true);
              setLiveFlow(true);
              onNotify('Topologie auf Cache-Datenfluss & Temperatur-Heatmap fokussiert.');
            },
          },
          {
            id: 'topo-add-vdev',
            title: 'VDEV / Cache erweitern',
            description: 'Öffnet den Assistenten für Hot-Spare, SLOG, L2ARC oder Special-VDEV.',
            actionLabel: 'VDEV hinzufügen',
            onApply: () => {
              if (studioActivePool) onOpenAddVdev(studioActivePool.name);
            },
          },
        ]}
        expertChecks={[
          {
            id: 'zpool-status-v',
            title: 'Vollständige VDEV- & Fehler-Topologie prüfen',
            description: 'Listet alle VDEVs, Spares, Cache-Tiers sowie Read/Write/Checksum-Fehler auf.',
            command: `zpool status -v ${studioActivePool?.name || 'tank'}`,
          },
          {
            id: 'zpool-iostat-v',
            title: 'Live-IOPS & Bandbreite je VDEV messen',
            description: 'Zeigt 2-Sekunden-Intervall-I/O pro Daten-, SLOG- und L2ARC-VDEV.',
            command: `zpool iostat -v ${studioActivePool?.name || 'tank'} 2`,
          },
          {
            id: 'zpool-scrub-cli',
            title: 'Prüfsummen-Scrub direkt auslösen',
            description: 'Startet einen Online-Scrub zur Bit-Rot-Erkennung und Selbstheilung.',
            command: `sudo zpool scrub ${studioActivePool?.name || 'tank'}`,
          },
        ]}
      />

      {/* Top Bar: Pool Switcher + Flow Filter + Live Toggle */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 dark:border-white/[0.09] flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Layers className="w-4 h-4 mt-0.5 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                Interaktive Speicher-Topologie &amp; Live-Datenfluss
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Klicken Sie auf beliebige VDEVs, Cache-Tiers oder Laufwerke für Cache-Status und Live-Metriken.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowHeatmap((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                showHeatmap
                  ? 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                  : 'border-slate-200 dark:border-white/[0.14] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/[0.07]'
              }`}
            >
              <Flame className="w-3.5 h-3.5" />
              {showHeatmap ? 'I/O Heat-Map: Ein' : 'I/O Heat-Map: Aus'}
            </button>
            <button
              type="button"
              onClick={() => setLiveFlow((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.07] whitespace-nowrap shrink-0"
            >
              {liveFlow ? <Pause className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" /> : <Play className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />}
              {liveFlow ? 'Flow pausieren' : 'Flow fortsetzen'}
            </button>
            {activePool.fsType === 'ZFS' && (
              <button
                type="button"
                onClick={() => onOpenAddVdev(activePool.name)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.07] whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                Sonder-VDEV ergänzen
              </button>
            )}
            <button
              type="button"
              onClick={() => onTriggerScrub(activePool.id)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.07] whitespace-nowrap shrink-0"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${activePool.status === 'SCRUBBING' ? 'animate-spin text-[#0067C0] dark:text-[#4CC2FF]' : ''}`}
              />
              Scrub / Check
            </button>
          </div>
        </div>

        {/* Pool Selector & Flow Filter Controls */}
        <div className="px-6 py-3 bg-slate-50/70 dark:bg-[#050505] border-b border-slate-100 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            {state.pools.map((pool) => {
              const active = pool.id === activePool.id;
              return (
                <button
                  key={pool.id}
                  type="button"
                  onClick={() => {
                    setSelectedPoolId(pool.id);
                    setSelectedNodeId('vdev-primary');
                  }}
                  className={`px-3 py-1.5 rounded-md border font-mono transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/10 dark:bg-[#4CC2FF]/15 text-[#0067C0] dark:text-[#4CC2FF] font-semibold'
                      : 'border-slate-200 dark:border-white/[0.09] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {pool.name} ({pool.fsType})
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-1 p-0.5 bg-slate-200/70 dark:bg-[#141414] rounded-lg">
            {(
              [
                { id: 'all', label: 'Alle Flüsse' },
                { id: 'read', label: 'Lesen (Read)' },
                { id: 'write', label: 'Schreiben (Write)' },
                { id: 'cache', label: 'Cache & Meta' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFlowFilter(opt.id)}
                className={`px-2.5 py-1 rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  flowFilter === opt.id
                    ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 font-semibold shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Graphical SVG Topology Canvas */}
        <div className="p-4 sm:p-6 overflow-x-auto bg-slate-50/40 dark:bg-[#020202]">
          <svg
            viewBox={`0 0 ${svgWidth} ${svgHeight}`}
            className="w-full min-w-[840px] h-auto select-none"
            role="img"
            aria-label={`Interaktive Topologie-Karte für Pool ${activePool.name}`}
          >
            <defs>
              <style>{`
                @keyframes arctisFlowForward {
                  from { stroke-dashoffset: 28; }
                  to { stroke-dashoffset: 0; }
                }
                @keyframes arctisFlowReverse {
                  from { stroke-dashoffset: 0; }
                  to { stroke-dashoffset: 28; }
                }
                @keyframes arctisLedPulse {
                  0%, 100% { opacity: 0.35; }
                  35% { opacity: 1; }
                  65% { opacity: 0.85; }
                }
                @keyframes arctisLedHalo {
                  0% { opacity: 0.65; transform: scale(1); }
                  70% { opacity: 0; transform: scale(2.2); }
                  100% { opacity: 0; transform: scale(2.2); }
                }
                .flow-fwd {
                  animation: arctisFlowForward 1.35s linear infinite;
                }
                .flow-rev {
                  animation: arctisFlowReverse 1.5s linear infinite;
                }
                .led-pulse {
                  animation-name: arctisLedPulse;
                  animation-timing-function: ease-in-out;
                  animation-iteration-count: infinite;
                }
                .led-halo {
                  animation-name: arctisLedHalo;
                  animation-timing-function: cubic-bezier(0.22, 1, 0.36, 1);
                  animation-iteration-count: infinite;
                  transform-box: fill-box;
                  transform-origin: center;
                }
                .flow-paused {
                  animation-play-state: paused !important;
                }
              `}</style>
              {memberDrives.map((drive) => (
                <linearGradient
                  key={`grad-heat-${drive.nodeId}`}
                  id={`grad-heat-${drive.nodeId}`}
                  x1="0%"
                  y1="0%"
                  x2="100%"
                  y2="0%"
                >
                  <stop offset="0%" stopColor={drive.heatColor} stopOpacity={Math.min(0.24, 0.08 + drive.currentHeat * 0.16)} />
                  <stop offset="55%" stopColor={drive.heatColor} stopOpacity={Math.min(0.11, 0.03 + drive.currentHeat * 0.08)} />
                  <stop offset="100%" stopColor={drive.heatColor} stopOpacity="0.01" />
                </linearGradient>
              ))}
            </defs>

            {/* Subtle Column Tier Headers */}
            <text x={hostBoxX} y={22} className="fill-slate-400 dark:fill-slate-500 text-[10px] font-semibold uppercase tracking-wider">
              1 · Host &amp; Protokolle
            </text>
            <text x={cacheBoxX} y={22} className="fill-slate-400 dark:fill-slate-500 text-[10px] font-semibold uppercase tracking-wider">
              2 · Caching &amp; Beschleuniger
            </text>
            <text x={vdevBoxX} y={22} className="fill-slate-400 dark:fill-slate-500 text-[10px] font-semibold uppercase tracking-wider">
              3 · VDEV &amp; Redundanz
            </text>
            <text x={driveBoxX} y={22} className="fill-slate-400 dark:fill-slate-500 text-[10px] font-semibold uppercase tracking-wider">
              4 · Laufwerke · LED &amp; I/O Heat-Map
            </text>

            {/* Tier Column Divider Guides */}
            {[232, 504, 778].map((x) => (
              <line
                key={x}
                x1={x}
                y1={32}
                x2={x}
                y2={svgHeight - 16}
                className="stroke-slate-200/80 dark:stroke-white/[0.06]"
                strokeDasharray="3 5"
                strokeWidth="1"
              />
            ))}

            {/* CONNECTIONS: Host <-> Cache Layer */}
            {cacheNodes.map((cNode) => {
              const targetY = cNode.y + cacheBlockH / 2;
              const isWritePath = cNode.kind === 'slog';
              const isMetaPath = cNode.kind === 'meta';
              const isReadPath = cNode.kind === 'l2arc';

              const strokeColor = isWritePath
                ? '#f59e0b'
                : isMetaPath
                ? '#10b981'
                : '#1793D1';

              const active =
                (isWritePath && (showWrite || showCache)) ||
                (isMetaPath && showCache) ||
                (isReadPath && (showRead || showCache)) ||
                (cNode.kind === 'ram' && (showRead || showWrite || showCache));

              const pathD = makeCurve(hostBoxX + hostBoxW, centerY, cacheBoxX, targetY);

              return (
                <g key={`link-host-${cNode.id}`} opacity={active ? 1 : 0.16}>
                  <path d={pathD} fill="none" stroke={strokeColor} strokeOpacity="0.22" strokeWidth="4" />
                  <path
                    d={pathD}
                    fill="none"
                    stroke={strokeColor}
                    strokeWidth="2"
                    strokeDasharray="6 8"
                    className={`${isReadPath ? 'flow-rev' : 'flow-fwd'} ${!liveFlow ? 'flow-paused' : ''}`}
                  />
                </g>
              );
            })}

            {/* CONNECTIONS: Cache Layer <-> Primary Data VDEV */}
            {cacheNodes.map((cNode) => {
              const sourceY = cNode.y + cacheBlockH / 2;
              const vdevMidY = vdevBoxY + vdevBoxH / 2;
              const isWritePath = cNode.kind === 'slog';
              const isMetaPath = cNode.kind === 'meta';
              const strokeColor = isWritePath
                ? '#f59e0b'
                : isMetaPath
                ? '#10b981'
                : '#1793D1';

              const active =
                (isWritePath && (showWrite || showCache)) ||
                (isMetaPath && showCache) ||
                (cNode.kind === 'l2arc' && (showRead || showCache)) ||
                (cNode.kind === 'ram' && (showRead || showWrite || showCache));

              const pathD = makeCurve(cacheBoxX + cacheBoxW, sourceY, vdevBoxX, vdevMidY);

              return (
                <g key={`link-cache-${cNode.id}`} opacity={active ? 1 : 0.16}>
                  <path d={pathD} fill="none" stroke={strokeColor} strokeOpacity="0.2" strokeWidth="4" />
                  <path
                    d={pathD}
                    fill="none"
                    stroke={strokeColor}
                    strokeWidth="2"
                    strokeDasharray="6 8"
                    className={`${cNode.kind === 'l2arc' ? 'flow-rev' : 'flow-fwd'} ${!liveFlow ? 'flow-paused' : ''}`}
                  />
                </g>
              );
            })}

            {/* CONNECTIONS: Primary Data VDEV <-> Member Drives */}
            {memberDrives.map((drive, idx) => {
              const targetY = driveStartY + idx * (driveBlockH + driveGap) + driveBlockH / 2;
              const vdevMidY = vdevBoxY + vdevBoxH / 2;
              const readPathD = makeCurve(vdevBoxX + vdevBoxW, vdevMidY - 8, driveBoxX, targetY - 5);
              const writePathD = makeCurve(vdevBoxX + vdevBoxW, vdevMidY + 8, driveBoxX, targetY + 5);
              const driveWarn = drive.disk?.healthStatus !== 'PASSED';

              return (
                <g key={`link-drive-${drive.nodeId}`}>
                  <g opacity={showRead ? 1 : 0.14}>
                    <path
                      d={readPathD}
                      fill="none"
                      stroke={driveWarn ? '#f59e0b' : '#1793D1'}
                      strokeOpacity="0.22"
                      strokeWidth="3.5"
                    />
                    <path
                      d={readPathD}
                      fill="none"
                      stroke={driveWarn ? '#f59e0b' : '#1793D1'}
                      strokeWidth="1.8"
                      strokeDasharray="5 9"
                      className={`flow-rev ${!liveFlow ? 'flow-paused' : ''}`}
                    />
                  </g>
                  <g opacity={showWrite ? 1 : 0.14}>
                    <path
                      d={writePathD}
                      fill="none"
                      stroke="#f59e0b"
                      strokeOpacity="0.18"
                      strokeWidth="3"
                    />
                    <path
                      d={writePathD}
                      fill="none"
                      stroke="#f59e0b"
                      strokeWidth="1.6"
                      strokeDasharray="5 9"
                      className={`flow-fwd ${!liveFlow ? 'flow-paused' : ''}`}
                    />
                  </g>
                </g>
              );
            })}

            {/* CONNECTION: Hot Spare VDEV -> Primary VDEV & Spare Drive */}
            {spareVdev && (
              <g opacity={flowFilter === 'all' ? 0.85 : 0.25}>
                <line
                  x1={vdevBoxX + vdevBoxW / 2}
                  y1={vdevBoxY + vdevBoxH}
                  x2={vdevBoxX + vdevBoxW / 2}
                  y2={spareBoxY}
                  className="stroke-slate-400 dark:stroke-slate-600"
                  strokeDasharray="4 4"
                  strokeWidth="1.5"
                />
                <path
                  d={makeCurve(
                    vdevBoxX + vdevBoxW,
                    spareBoxY + spareBoxH / 2,
                    driveBoxX,
                    driveStartY + memberDrives.length * (driveBlockH + driveGap) + driveBlockH / 2
                  )}
                  fill="none"
                  className="stroke-slate-400 dark:stroke-slate-600"
                  strokeDasharray="4 5"
                  strokeWidth="1.5"
                />
              </g>
            )}

            {/* NODE: Tier 1 — Host / Protocols */}
            <g
              onClick={() => setSelectedNodeId('host-io')}
              className="cursor-pointer"
              role="button"
              tabIndex={0}
            >
              <rect
                x={hostBoxX}
                y={hostBoxY}
                width={hostBoxW}
                height={hostBoxH}
                rx="10"
                className={`fill-white dark:fill-[#0A0A0A] transition-colors ${
                  selectedNodeId === 'host-io'
                    ? 'stroke-[#0067C0] dark:stroke-[#4CC2FF]'
                    : 'stroke-slate-300 dark:stroke-white/[0.15]'
                }`}
                strokeWidth={selectedNodeId === 'host-io' ? '2.2' : '1.2'}
              />
              <text x={hostBoxX + 14} y={hostBoxY + 24} className="fill-[#0067C0] dark:fill-[#4CC2FF] text-[10px] font-mono font-semibold">
                HOST I/O · {activePool.fsType}
              </text>
              <text x={hostBoxX + 14} y={hostBoxY + 44} className="fill-slate-900 dark:fill-slate-100 text-[13px] font-semibold">
                {activePool.mountpoint}
              </text>
              <text x={hostBoxX + 14} y={hostBoxY + 66} className="fill-slate-600 dark:fill-slate-300 text-[11px] font-mono">
                R: {liveStats.readMBs} MB/s ({liveStats.readIops.toLocaleString('de-DE')})
              </text>
              <text x={hostBoxX + 14} y={hostBoxY + 84} className="fill-amber-700 dark:fill-amber-400 text-[11px] font-mono">
                W: {liveStats.writeMBs} MB/s ({liveStats.writeIops.toLocaleString('de-DE')})
              </text>
              <text x={hostBoxX + 14} y={hostBoxY + 101} className="fill-slate-400 dark:fill-slate-500 text-[10px] font-mono">
                SMB3 · NFSv4.2 · KVM
              </text>
            </g>

            {/* NODES: Tier 2 — Caching & Special Accelerator Layer */}
            {cacheNodes.map((cNode) => {
              const isSelected = selectedNodeId === cNode.id;
              const accentClass =
                cNode.kind === 'slog'
                  ? 'fill-amber-600 dark:fill-amber-400'
                  : cNode.kind === 'meta'
                  ? 'fill-emerald-600 dark:fill-emerald-400'
                  : 'fill-[#0067C0] dark:fill-[#4CC2FF]';

              return (
                <g
                  key={cNode.id}
                  onClick={() => setSelectedNodeId(cNode.id)}
                  className="cursor-pointer"
                  role="button"
                  tabIndex={0}
                >
                  <rect
                    x={cacheBoxX}
                    y={cNode.y}
                    width={cacheBoxW}
                    height={cacheBlockH}
                    rx="9"
                    className={`fill-white dark:fill-[#0A0A0A] ${
                      isSelected
                        ? 'stroke-[#0067C0] dark:stroke-[#4CC2FF]'
                        : 'stroke-slate-300 dark:stroke-white/[0.15]'
                    }`}
                    strokeWidth={isSelected ? '2.2' : '1.2'}
                  />
                  {/* Cache Tier Activity LED */}
                  <g>
                    <circle
                      cx={cacheBoxX + cacheBoxW - 14}
                      cy={cNode.y + 15}
                      r="3.2"
                      fill={
                        cNode.kind === 'slog'
                          ? '#f59e0b'
                          : cNode.kind === 'meta'
                          ? '#10b981'
                          : '#38bdf8'
                      }
                      className={`led-halo ${!liveFlow ? 'flow-paused' : ''}`}
                      style={{
                        animationDuration: cNode.kind === 'slog' ? '0.85s' : '1.15s',
                      }}
                    />
                    <circle
                      cx={cacheBoxX + cacheBoxW - 14}
                      cy={cNode.y + 15}
                      r="3.2"
                      fill={
                        cNode.kind === 'slog'
                          ? '#f59e0b'
                          : cNode.kind === 'meta'
                          ? '#10b981'
                          : '#38bdf8'
                      }
                      className={`led-pulse ${!liveFlow ? 'flow-paused' : ''}`}
                      style={{
                        animationDuration: cNode.kind === 'slog' ? '0.85s' : '1.15s',
                      }}
                    />
                  </g>
                  <text x={cacheBoxX + 12} y={cNode.y + 18} className={`${accentClass} text-[9.5px] font-mono font-semibold`}>
                    {cNode.badge}
                  </text>
                  <text x={cacheBoxX + 12} y={cNode.y + 36} className="fill-slate-900 dark:fill-slate-100 text-[12px] font-semibold">
                    {cNode.label}
                  </text>
                  <text x={cacheBoxX + 12} y={cNode.y + 52} className="fill-slate-500 dark:fill-slate-400 text-[10.5px] font-mono">
                    {cNode.sublabel}
                  </text>
                </g>
              );
            })}

            {/* NODE: Tier 3 — Primary Data VDEV */}
            <g
              onClick={() => setSelectedNodeId('vdev-primary')}
              className="cursor-pointer"
              role="button"
              tabIndex={0}
            >
              <rect
                x={vdevBoxX}
                y={vdevBoxY}
                width={vdevBoxW}
                height={vdevBoxH}
                rx="10"
                className={`fill-white dark:fill-[#0A0A0A] ${
                  selectedNodeId === 'vdev-primary'
                    ? 'stroke-[#0067C0] dark:stroke-[#4CC2FF]'
                    : 'stroke-slate-300 dark:stroke-white/[0.15]'
                }`}
                strokeWidth={selectedNodeId === 'vdev-primary' ? '2.2' : '1.2'}
              />
              <text x={vdevBoxX + 14} y={vdevBoxY + 22} className="fill-emerald-700 dark:fill-emerald-400 text-[10px] font-mono font-semibold">
                DATA VDEV · {activePool.status}
              </text>
              <text x={vdevBoxX + 14} y={vdevBoxY + 42} className="fill-slate-900 dark:fill-slate-100 text-[13.5px] font-semibold">
                {activePool.name} ({activePool.fsType})
              </text>
              <text x={vdevBoxX + 14} y={vdevBoxY + 60} className="fill-slate-600 dark:fill-slate-300 text-[10.5px] font-mono">
                {activePool.topology.length > 28 ? `${activePool.topology.slice(0, 27)}…` : activePool.topology}
              </text>
              <text x={vdevBoxX + 14} y={vdevBoxY + 78} className="fill-slate-500 dark:fill-slate-400 text-[10.5px] font-mono">
                Kompression: {activePool.compression.toUpperCase()} · {activePool.devices.length} Drives
              </text>
              {/* Mini capacity bar inside SVG node */}
              <rect
                x={vdevBoxX + 14}
                y={vdevBoxY + 90}
                width={vdevBoxW - 28}
                height="6"
                rx="3"
                className="fill-slate-100 dark:fill-[#1A1A1A]"
              />
              <rect
                x={vdevBoxX + 14}
                y={vdevBoxY + 90}
                width={Math.max(8, ((vdevBoxW - 28) * Math.min(100, (activePool.usedGb / activePool.totalGb) * 100)) / 100)}
                height="6"
                rx="3"
                fill="#1793D1"
              />
            </g>

            {/* NODE: Tier 3b — Optional Hot Spare VDEV */}
            {spareVdev && (
              <g
                onClick={() => setSelectedNodeId('vdev-spare')}
                className="cursor-pointer"
                role="button"
                tabIndex={0}
              >
                <rect
                  x={vdevBoxX}
                  y={spareBoxY}
                  width={vdevBoxW}
                  height={spareBoxH}
                  rx="9"
                  strokeDasharray={selectedNodeId === 'vdev-spare' ? undefined : '4 3'}
                  className={`fill-white dark:fill-[#0A0A0A] ${
                    selectedNodeId === 'vdev-spare'
                      ? 'stroke-[#0067C0] dark:stroke-[#4CC2FF]'
                      : 'stroke-slate-300 dark:stroke-white/[0.18]'
                  }`}
                  strokeWidth={selectedNodeId === 'vdev-spare' ? '2' : '1.2'}
                />
                <text x={vdevBoxX + 14} y={spareBoxY + 19} className="fill-slate-500 dark:fill-slate-400 text-[9.5px] font-mono font-semibold">
                  HOT SPARE · {spareVdev.status}
                </text>
                <text x={vdevBoxX + 14} y={spareBoxY + 37} className="fill-slate-800 dark:fill-slate-200 text-[11.5px] font-semibold">
                  Auto-Failover (zfs-zed)
                </text>
                <text x={vdevBoxX + 14} y={spareBoxY + 50} className="fill-slate-500 dark:fill-slate-400 text-[10px] font-mono">
                  {(spareVdev.capacityGb / 1000).toFixed(0)} TB bereit
                </text>
              </g>
            )}

            {/* NODES: Tier 4 — Member Physical Drives with Pulsing Activity LEDs & I/O Heat-Map */}
            {memberDrives.map((drive, idx) => {
              const y = driveStartY + idx * (driveBlockH + driveGap);
              const isSelected = selectedNodeId === drive.nodeId;
              const isWarn = drive.disk?.healthStatus !== 'PASSED';
              const isErr = drive.disk?.healthStatus === 'FEHLER';
              const ledDelay = `${((idx * 0.23) % 0.9).toFixed(2)}s`;
              const heatStartX = driveBoxX + 24;
              const heatCellW = 14.5;
              const heatCellGap = 2.5;

              return (
                <g
                  key={drive.nodeId}
                  onClick={() => {
                    setSelectedNodeId(drive.nodeId);
                    setActiveDiskModal({
                      devicePath: drive.devicePath,
                      role: 'data',
                      disk: drive.disk,
                      tempC: drive.tempC,
                      cache: drive.cache,
                    });
                  }}
                  className="cursor-pointer group"
                  role="button"
                  tabIndex={0}
                >
                  {/* Base Card */}
                  <rect
                    x={driveBoxX}
                    y={y}
                    width={driveBoxW}
                    height={driveBlockH}
                    rx="9"
                    className={`fill-white dark:fill-[#0A0A0A] transition-colors ${
                      isSelected
                        ? 'stroke-[#0067C0] dark:stroke-[#4CC2FF]'
                        : isWarn
                        ? 'stroke-amber-400 dark:stroke-amber-500/60'
                        : 'stroke-slate-300 dark:stroke-white/[0.15]'
                    }`}
                    strokeWidth={isSelected ? '2.2' : '1.2'}
                  />

                  {/* Subtle Thermal/Throughput Heat-Map Wash Overlay */}
                  {showHeatmap && (
                    <rect
                      x={driveBoxX + 1}
                      y={y + 1}
                      width={driveBoxW - 2}
                      height={driveBlockH - 2}
                      rx="8"
                      fill={`url(#grad-heat-${drive.nodeId})`}
                      pointerEvents="none"
                    />
                  )}

                  {/* Hardware Drive-Bay Dual LED Bezel (Left Edge) */}
                  <g pointerEvents="none">
                    {/* LED 1: Power / Health Status */}
                    <circle
                      cx={driveBoxX + 12}
                      cy={y + 16}
                      r="2.6"
                      fill={isErr ? '#ef4444' : isWarn ? '#f59e0b' : '#10b981'}
                      className={isWarn ? `led-pulse ${!liveFlow ? 'flow-paused' : ''}` : undefined}
                      style={isWarn ? { animationDuration: '1.1s' } : undefined}
                    />
                    {/* LED 2: Live I/O Activity LED + Expanding Halo Ring */}
                    <circle
                      cx={driveBoxX + 12}
                      cy={y + 30}
                      r="3.2"
                      fill={drive.ledColor}
                      className={`led-halo ${!liveFlow ? 'flow-paused' : ''}`}
                      style={{
                        animationDuration: `${drive.pulseDurationSec}s`,
                        animationDelay: ledDelay,
                      }}
                    />
                    <circle
                      cx={driveBoxX + 12}
                      cy={y + 30}
                      r="3.2"
                      fill={drive.ledColor}
                      className={`led-pulse ${!liveFlow ? 'flow-paused' : ''}`}
                      style={{
                        animationDuration: `${drive.pulseDurationSec}s`,
                        animationDelay: ledDelay,
                      }}
                    />
                    <text
                      x={driveBoxX + 12}
                      y={y + 42}
                      textAnchor="middle"
                      className="fill-slate-400 dark:fill-slate-500 text-[6.5px] font-mono font-semibold"
                    >
                      ACT
                    </text>
                  </g>

                  {/* Row 1: Device Path + Temp / Health */}
                  <text x={driveBoxX + 24} y={y + 18} className="fill-slate-900 dark:fill-slate-100 text-[11.5px] font-mono font-semibold">
                    {drive.devicePath}
                  </text>
                  <text
                    x={driveBoxX + driveBoxW - 10}
                    y={y + 18}
                    textAnchor="end"
                    className={`text-[10px] font-mono font-semibold ${
                      isWarn
                        ? 'fill-amber-600 dark:fill-amber-400'
                        : 'fill-emerald-700 dark:fill-emerald-400'
                    }`}
                  >
                    {drive.tempC} °C · {drive.disk?.healthStatus ?? 'PASSED'}
                  </text>

                  {/* Row 2: Live Per-Disk Throughput (R / W MB/s) & Bus */}
                  <text x={driveBoxX + 24} y={y + 33} className="fill-slate-600 dark:fill-slate-300 text-[10px] font-mono">
                    R {drive.readMBs} · W {drive.writeMBs} MB/s
                  </text>
                  <text x={driveBoxX + driveBoxW - 10} y={y + 33} textAnchor="end" className="fill-slate-400 dark:fill-slate-500 text-[9.5px] font-mono">
                    {drive.isNvme ? 'NVMe' : 'SATA/SAS'} · {drive.disk ? `${(drive.disk.capacityGb / 1000).toFixed(1)}TB` : '—'}
                  </text>

                  {/* Row 3: 10-Interval I/O Throughput Heat-Map Strip */}
                  {showHeatmap ? (
                    <g>
                      {drive.heatCells.map((intensity, cellIdx) => {
                        const cellX = heatStartX + cellIdx * (heatCellW + heatCellGap);
                        const cellColor = getHeatColor(intensity);
                        const opacity = Number((0.28 + intensity * 0.72).toFixed(2));
                        return (
                          <rect
                            key={`hm-${drive.nodeId}-${cellIdx}`}
                            x={cellX}
                            y={y + 42}
                            width={heatCellW}
                            height="9"
                            rx="2"
                            fill={cellColor}
                            fillOpacity={opacity}
                          />
                        );
                      })}
                      <text
                        x={driveBoxX + driveBoxW - 10}
                        y={y + 50}
                        textAnchor="end"
                        fill={drive.heatColor}
                        className="text-[9.5px] font-mono font-semibold"
                      >
                        {drive.loadPct}%
                      </text>
                    </g>
                  ) : (
                    <text x={driveBoxX + 24} y={y + 50} className="fill-slate-400 dark:fill-slate-500 text-[9.5px] font-mono">
                      I/O Auslastung: {drive.loadPct}% ({drive.totalMBs} MB/s)
                    </text>
                  )}

                  {/* Row 4: Drive Cache Policy + SMART Trigger */}
                  <text x={driveBoxX + 24} y={y + 68} className="fill-[#0067C0] dark:fill-[#4CC2FF] text-[9.5px] font-mono">
                    Cache: {drive.cache.shortLabel}
                  </text>
                  <text x={driveBoxX + driveBoxW - 10} y={y + 68} textAnchor="end" className="fill-slate-400 dark:fill-slate-500 text-[9.5px] font-mono">
                    SMART ↗
                  </text>
                </g>
              );
            })}

            {/* NODE: Tier 4b — Hot Spare Physical Drive */}
            {spareVdev && (
              <g
                onClick={() => {
                  const devLabel = spareVdev.devices[0]?.split(' ')[0] ?? '/dev/sde';
                  const spareDisk = state.disks.find((d) => d.devicePath === devLabel);
                  const sensor = (state.lmSensors?.sensors ?? []).find((s) => s.deviceRef === devLabel);
                  setSelectedNodeId('vdev-spare');
                  setActiveDiskModal({
                    devicePath: devLabel,
                    role: 'spare',
                    disk: spareDisk,
                    tempC: sensor?.currentC ?? spareDisk?.temperatureC ?? 29,
                    cache: getDriveCachingStatus(spareDisk, 'spare'),
                  });
                }}
                className="cursor-pointer"
                role="button"
                tabIndex={0}
              >
                {(() => {
                  const y = driveStartY + memberDrives.length * (driveBlockH + driveGap);
                  const isSelected = selectedNodeId === 'vdev-spare';
                  const devLabel = spareVdev.devices[0]?.split(' ')[0] ?? '/dev/sde';
                  const heatStartX = driveBoxX + 24;
                  const heatCellW = 14.5;
                  const heatCellGap = 2.5;
                  return (
                    <>
                      <rect
                        x={driveBoxX}
                        y={y}
                        width={driveBoxW}
                        height={driveBlockH}
                        rx="9"
                        strokeDasharray="4 3"
                        className={`fill-white dark:fill-[#0A0A0A] ${
                          isSelected
                            ? 'stroke-[#0067C0] dark:stroke-[#4CC2FF]'
                            : 'stroke-slate-300 dark:stroke-white/[0.18]'
                        }`}
                        strokeWidth={isSelected ? '2' : '1.2'}
                      />
                      {/* Standby Slow-Breathing LED */}
                      <circle
                        cx={driveBoxX + 12}
                        cy={y + 16}
                        r="2.6"
                        fill="#10b981"
                        opacity="0.55"
                      />
                      <circle
                        cx={driveBoxX + 12}
                        cy={y + 30}
                        r="2.8"
                        fill="#64748b"
                        className={`led-pulse ${!liveFlow ? 'flow-paused' : ''}`}
                        style={{ animationDuration: '3.2s' }}
                      />
                      <text
                        x={driveBoxX + 12}
                        y={y + 42}
                        textAnchor="middle"
                        className="fill-slate-400 dark:fill-slate-600 text-[6.5px] font-mono"
                      >
                        IDLE
                      </text>
                      <text x={driveBoxX + 24} y={y + 18} className="fill-slate-700 dark:fill-slate-300 text-[11.5px] font-mono font-semibold">
                        {devLabel}
                      </text>
                      <text x={driveBoxX + driveBoxW - 10} y={y + 18} textAnchor="end" className="fill-slate-500 dark:fill-slate-400 text-[10px] font-mono font-semibold">
                        HOT SPARE
                      </text>
                      <text x={driveBoxX + 24} y={y + 33} className="fill-slate-500 dark:fill-slate-400 text-[10px] font-mono">
                        0 MB/s · {(spareVdev.capacityGb / 1000).toFixed(0)} TB Standby
                      </text>
                      {showHeatmap &&
                        Array.from({ length: 10 }, (_, cellIdx) => (
                          <rect
                            key={`hm-spare-${cellIdx}`}
                            x={heatStartX + cellIdx * (heatCellW + heatCellGap)}
                            y={y + 42}
                            width={heatCellW}
                            height="9"
                            rx="2"
                            className="fill-slate-200 dark:fill-white/[0.08]"
                          />
                        ))}
                      {showHeatmap && (
                        <text x={driveBoxX + driveBoxW - 10} y={y + 50} textAnchor="end" className="fill-slate-400 dark:fill-slate-500 text-[9.5px] font-mono">
                          0%
                        </text>
                      )}
                      <text x={driveBoxX + 24} y={y + 68} className="fill-slate-400 dark:fill-slate-500 text-[9.5px] font-mono">
                        Cache: Standby · Idle
                      </text>
                      <text x={driveBoxX + driveBoxW - 10} y={y + 68} textAnchor="end" className="fill-slate-400 dark:fill-slate-500 text-[9.5px] font-mono">
                        SMART ↗
                      </text>
                    </>
                  );
                })()}
              </g>
            )}
          </svg>

          {/* Compact Legend Bar: Flow Paths + LED Indicators + Heat-Map Scale */}
          <div className="mt-3 pt-3 border-t border-slate-200/70 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3 text-[11px] text-slate-500 dark:text-slate-400">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#38bdf8] inline-block" />
                LED Lesen (ARC / VDEV)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-amber-500 inline-block" />
                LED Schreiben (SLOG / TXG)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" />
                LED Mix / Metadaten
              </span>
              {showHeatmap && (
                <span className="inline-flex items-center gap-1.5">
                  <span className="text-slate-400 dark:text-slate-500">Heat-Map:</span>
                  <span className="inline-flex items-center gap-0.5" title="I/O Auslastung: Kühl (<32%) → Mittel → Warm → Spitze (>=80%)">
                    <span className="w-3 h-2 rounded-[2px] bg-[#0ea5e9] inline-block" />
                    <span className="w-3 h-2 rounded-[2px] bg-[#10b981] inline-block" />
                    <span className="w-3 h-2 rounded-[2px] bg-[#f59e0b] inline-block" />
                    <span className="w-3 h-2 rounded-[2px] bg-[#ef4444] inline-block" />
                  </span>
                  <span className="font-mono text-[10px]">0→100%</span>
                </span>
              )}
            </div>
            <span className="font-mono tabular-nums">
              Pool {activePool.name} · {memberDrives.length} Datenlaufwerke · {poolSpecialVdevs.length} Sonder-VDEVs
            </span>
          </div>
        </div>

        {/* Interactive Node Inspector Drawer */}
        {inspectedNode && (
          <div className="px-6 py-5 border-t border-slate-200 dark:border-white/[0.09] bg-white dark:bg-[#0A0A0A]">
            <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-100 dark:border-white/[0.08]">
              <div className="flex items-start gap-3">
                {inspectedNode.tier === 'Host / Protokolle' ? (
                  <Server className="w-4 h-4 mt-0.5 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />
                ) : inspectedNode.tier === 'Caching-Layer' ? (
                  <Zap className="w-4 h-4 mt-0.5 text-amber-600 dark:text-amber-400 shrink-0" />
                ) : inspectedNode.tier === 'VDEV-Layout' ? (
                  <Database className="w-4 h-4 mt-0.5 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />
                ) : (
                  <HardDrive className="w-4 h-4 mt-0.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                )}
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 font-mono">
                      {inspectedNode.title}
                    </h3>
                    <span className="text-slate-300 dark:text-slate-700">·</span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">{inspectedNode.tier}</span>
                    <span className="text-slate-300 dark:text-slate-700">·</span>
                    <span
                      className={`inline-flex items-center gap-1 text-xs font-semibold ${
                        inspectedNode.status === 'ONLINE'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : inspectedNode.status === 'WARNUNG'
                          ? 'text-amber-600 dark:text-amber-400'
                          : inspectedNode.status === 'SCRUBBING'
                          ? 'text-[#0067C0] dark:text-[#4CC2FF]'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {inspectedNode.status === 'WARNUNG' ? (
                        <AlertTriangle className="w-3.5 h-3.5" />
                      ) : (
                        <ShieldCheck className="w-3.5 h-3.5" />
                      )}
                      {inspectedNode.status}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono">
                    {inspectedNode.subtitle}
                  </p>
                </div>
              </div>

              <div className="text-xs text-right">
                <div className="text-slate-400 dark:text-slate-500">Caching-Status</div>
                <div className="font-mono font-medium text-slate-800 dark:text-slate-200 mt-0.5 flex items-center gap-1.5">
                  <Cpu className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                  {inspectedNode.cachePolicy}
                </div>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
              {inspectedNode.metrics.map((metric) => (
                <div key={metric.label}>
                  <div className="text-slate-500 dark:text-slate-400">{metric.label}</div>
                  <div
                    className={`mt-0.5 font-mono tabular-nums font-medium truncate ${
                      metric.tone === 'good'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : metric.tone === 'warn'
                        ? 'text-amber-600 dark:text-amber-400'
                        : metric.tone === 'accent'
                        ? 'text-[#0067C0] dark:text-[#4CC2FF]'
                        : 'text-slate-900 dark:text-slate-100'
                    }`}
                    title={metric.value}
                  >
                    {metric.value}
                  </div>
                </div>
              ))}
            </div>

            <p className="mt-3 pt-3 border-t border-slate-100 dark:border-white/[0.07] text-xs text-slate-600 dark:text-slate-400 flex items-center gap-2">
              <Activity className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />
              <span>{inspectedNode.description}</span>
            </p>
          </div>
        )}
      </section>

      {/* Detailed Disk Popover Modal: SMART Metrics & ZFS Error Counts */}
      {activeDiskModal && (() => {
        const disk = activeDiskModal.disk;
        const isCleared = Boolean(clearedDiskErrors[activeDiskModal.devicePath]);
        const errCounts = computeZfsDiskErrorCounts(disk, isCleared);
        const totalPoolErrors = errCounts.read + errCounts.write + errCounts.cksum;
        const isTesting = Boolean(runningSmartTests[activeDiskModal.devicePath]);
        const nvmeLog = disk?.nvmeLog;
        const wearPct = nvmeLog?.percentageUsed ?? 0;
        const remainingLifePct = Math.max(0, 100 - wearPct);

        return (
          <div
            className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => setActiveDiskModal(null)}
            role="dialog"
            aria-modal="true"
            aria-label={`Laufwerksdetails ${activeDiskModal.devicePath}`}
          >
            <div
              className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.12] rounded-xl max-w-2xl w-full max-h-[88vh] flex flex-col overflow-hidden shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Modal Header */}
              <div className="px-6 py-4 border-b border-slate-100 dark:border-white/[0.09] flex items-start justify-between gap-4">
                <div className="flex items-start gap-3 min-w-0">
                  <HardDrive className="w-5 h-5 mt-0.5 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-semibold font-mono text-slate-900 dark:text-slate-50">
                        {activeDiskModal.devicePath}
                      </h3>
                      <span className="text-slate-300 dark:text-slate-700">·</span>
                      <span className="text-xs font-mono text-slate-600 dark:text-slate-300">
                        Pool {activePool.name} ({activeDiskModal.role === 'spare' ? 'Hot Spare' : activePool.fsType})
                      </span>
                      <span className="text-slate-300 dark:text-slate-700">·</span>
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-semibold ${
                          disk?.healthStatus === 'FEHLER'
                            ? 'text-rose-600 dark:text-rose-400'
                            : disk?.healthStatus === 'WARNUNG'
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {disk?.healthStatus === 'PASSED' || !disk ? (
                          <ShieldCheck className="w-3.5 h-3.5" />
                        ) : (
                          <AlertTriangle className="w-3.5 h-3.5" />
                        )}
                        {disk?.healthStatus ?? 'PASSED'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono truncate">
                      {disk?.model ?? 'Physisches Blockgerät'} · SN {disk?.serial ?? '—'} · FW {disk?.firmware ?? '—'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveDiskModal(null)}
                  className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-md"
                  aria-label="Dialog schließen"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Scrollable Content */}
              <div className="p-6 space-y-5 overflow-y-auto text-xs">
                {/* Identity & Temperature Summary Strip */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pb-4 border-b border-slate-100 dark:border-white/[0.08]">
                  <div>
                    <div className="text-slate-500 dark:text-slate-400">Temperatur</div>
                    <div className="mt-0.5 font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1">
                      <Thermometer className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                      {activeDiskModal.tempC} °C
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 dark:text-slate-400">Kapazität &amp; Bus</div>
                    <div className="mt-0.5 font-mono tabular-nums text-slate-900 dark:text-slate-100">
                      {disk ? `${(disk.capacityGb / 1000).toFixed(2)} TB` : '—'} · {disk?.rpm ?? 'SSD'}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 dark:text-slate-400">Betriebsstunden</div>
                    <div className="mt-0.5 font-mono tabular-nums text-slate-900 dark:text-slate-100">
                      {disk ? `${disk.powerOnHours.toLocaleString('de-DE')} Std.` : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 dark:text-slate-400">Drive Caching</div>
                    <div className="mt-0.5 font-mono text-[#0067C0] dark:text-[#4CC2FF] font-medium">
                      {activeDiskModal.cache.shortLabel}
                    </div>
                  </div>
                </div>

                {/* ZFS / Pool Error Counters (zpool status READ / WRITE / CKSUM) */}
                <div className="rounded-lg border border-slate-200 dark:border-white/[0.09] bg-slate-50/70 dark:bg-[#050505] p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Database className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {activePool.fsType === 'ZFS'
                          ? 'ZFS Fehlerzähler (zpool status)'
                          : `${activePool.fsType} I/O- & Prüfsummen-Fehlerzähler`}
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span
                        className={`font-mono font-semibold ${
                          totalPoolErrors > 0
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        Status: {errCounts.stateLabel}
                      </span>
                      {totalPoolErrors > 0 && activePool.fsType === 'ZFS' && (
                        <button
                          type="button"
                          onClick={async () => {
                            if (isLiveHost) {
                              try {
                                const res = await executeHostAction(adminToken, 'zpool_clear', {
                                  poolName: activePool.name,
                                  devicePath: activeDiskModal.devicePath,
                                });
                                onNotify(res.message);
                                if (res.ok) {
                                  setClearedDiskErrors((prev) => ({ ...prev, [activeDiskModal.devicePath]: true }));
                                }
                              } catch (err) {
                                if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
                                  onRequireAuth?.();
                                } else {
                                  onNotify(err instanceof Error ? err.message : 'zpool clear fehlgeschlagen.');
                                }
                              }
                              return;
                            }
                            setClearedDiskErrors((prev) => ({ ...prev, [activeDiskModal.devicePath]: true }));
                            onNotify(`zpool clear ${activePool.name} ${activeDiskModal.devicePath} ausgeführt — Fehlerzähler zurückgesetzt (Vorschau).`);
                          }}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0067C0] dark:text-[#4CC2FF] hover:underline"
                        >
                          <RotateCcw className="w-3 h-3" />
                          zpool clear
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-3">
                    <div className="p-3 rounded-md bg-white dark:bg-[#0A0A0A] border border-slate-200/80 dark:border-white/[0.08]">
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">READ</div>
                      <div
                        className={`mt-1 text-xl font-semibold font-mono tabular-nums ${
                          errCounts.read > 0
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {errCounts.read}
                      </div>
                      <div className="text-[10px] text-slate-400 dark:text-slate-500 mt-0.5">Lesefehler</div>
                    </div>

                    <div className="p-3 rounded-md bg-white dark:bg-[#0A0A0A] border border-slate-200/80 dark:border-white/[0.08]">
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">WRITE</div>
                      <div
                        className={`mt-1 text-xl font-semibold font-mono tabular-nums ${
                          errCounts.write > 0
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {errCounts.write}
                      </div>
                      <div className="text-[10px] text-slate-400 dark:text-slate-500 mt-0.5">Schreibfehler</div>
                    </div>

                    <div className="p-3 rounded-md bg-white dark:bg-[#0A0A0A] border border-slate-200/80 dark:border-white/[0.08]">
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">CKSUM</div>
                      <div
                        className={`mt-1 text-xl font-semibold font-mono tabular-nums ${
                          errCounts.cksum > 0
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {errCounts.cksum}
                      </div>
                      <div className="text-[10px] text-slate-400 dark:text-slate-500 mt-0.5">
                        {errCounts.cksum > 0 ? 'CRC/Prüfsummenfehler' : 'Prüfsummenfehler'}
                      </div>
                    </div>
                  </div>

                  {errCounts.reallocated > 0 && (
                    <p className="text-[11px] text-amber-700 dark:text-amber-400 font-mono">
                      Hinweis: {errCounts.reallocated} wiederzugewiesene Sektoren (SMART ID 5) · {errCounts.crcErrors} UDMA-CRC-Ereignis(se) erkannt. SATA-Kabel/Backplane und Scrub-Ergebnisse beobachten.
                    </p>
                  )}
                </div>

                {/* SMART Metrics Section: NVMe Health Log OR SATA/SAS Attributes Table */}
                {nvmeLog ? (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        NVMe SMART / Health Information Log (nvme-cli)
                      </span>
                      <span className="font-mono text-slate-500 dark:text-slate-400">
                        {nvmeLog.pcieLinkStatus ?? 'PCIe Gen4 x4'}
                      </span>
                    </div>

                    {/* Wear-Level Bar */}
                    <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.09] bg-slate-50/50 dark:bg-[#050505]">
                      <div className="flex items-baseline justify-between tabular-nums">
                        <span className="text-slate-600 dark:text-slate-300">
                          NAND-Restlebensdauer:{' '}
                          <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                            {remainingLifePct}%
                          </span>
                        </span>
                        <span className="font-mono text-slate-500 dark:text-slate-400">
                          {wearPct}% Wear · {nvmeLog.dataUnitsWrittenTb.toFixed(1)} / {nvmeLog.ratedTbwTb ?? 2400} TBW
                        </span>
                      </div>
                      <div className="mt-2 h-2 w-full bg-slate-200/80 dark:bg-[#141414] rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            wearPct >= 80
                              ? 'bg-rose-500'
                              : wearPct >= 12
                              ? 'bg-amber-500'
                              : 'bg-emerald-500'
                          }`}
                          style={{ width: `${remainingLifePct}%` }}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono tabular-nums">
                      <div className="p-2.5 rounded-md border border-slate-100 dark:border-white/[0.08]">
                        <div className="text-[10px] font-sans text-slate-500 dark:text-slate-400">Available Spare</div>
                        <div className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                          {nvmeLog.availableSparePct}% (Min {nvmeLog.availableSpareThresholdPct}%)
                        </div>
                      </div>
                      <div className="p-2.5 rounded-md border border-slate-100 dark:border-white/[0.08]">
                        <div className="text-[10px] font-sans text-slate-500 dark:text-slate-400">Media Errors</div>
                        <div
                          className={`mt-0.5 font-semibold ${
                            nvmeLog.mediaErrors > 0
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-emerald-700 dark:text-emerald-400'
                          }`}
                        >
                          {nvmeLog.mediaErrors} · Crit {nvmeLog.criticalWarning}
                        </div>
                      </div>
                      <div className="p-2.5 rounded-md border border-slate-100 dark:border-white/[0.08]">
                        <div className="text-[10px] font-sans text-slate-500 dark:text-slate-400">Thermal Throttling</div>
                        <div
                          className={`mt-0.5 font-semibold ${
                            (nvmeLog.thermalMgmtT1Count ?? 0) > 0 || (nvmeLog.warningCompositeTempMin ?? 0) > 0
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-slate-900 dark:text-slate-100'
                          }`}
                        >
                          T1: {nvmeLog.thermalMgmtT1Count ?? 0}× · {nvmeLog.warningCompositeTempMin ?? 0} min
                        </div>
                      </div>
                      <div className="p-2.5 rounded-md border border-slate-100 dark:border-white/[0.08]">
                        <div className="text-[10px] font-sans text-slate-500 dark:text-slate-400">Restlaufzeit-Prognose</div>
                        <div className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                          ~{nvmeLog.estimatedRemainingLifeMonths ?? 60} Mon. (WAF {(nvmeLog.nandWriteAmplification ?? 1.3).toFixed(2)}×)
                        </div>
                      </div>
                      <div className="p-2.5 rounded-md border border-slate-100 dark:border-white/[0.08]">
                        <div className="text-[10px] font-sans text-slate-500 dark:text-slate-400">Gelesen / Geschrieben</div>
                        <div className="mt-0.5 text-slate-800 dark:text-slate-200">
                          {nvmeLog.dataUnitsReadTb.toFixed(1)} / {nvmeLog.dataUnitsWrittenTb.toFixed(1)} TB
                        </div>
                      </div>
                      <div className="p-2.5 rounded-md border border-slate-100 dark:border-white/[0.08]">
                        <div className="text-[10px] font-sans text-slate-500 dark:text-slate-400">Power Cycles / Unsafe</div>
                        <div className="mt-0.5 text-slate-800 dark:text-slate-200">
                          {nvmeLog.powerCycles} / {nvmeLog.unsafeShutdowns}
                        </div>
                      </div>
                      <div className="p-2.5 rounded-md border border-slate-100 dark:border-white/[0.08]">
                        <div className="text-[10px] font-sans text-slate-500 dark:text-slate-400">Error Log Einträge</div>
                        <div className="mt-0.5 text-slate-800 dark:text-slate-200">
                          {nvmeLog.errorLogEntries ?? 0}
                        </div>
                      </div>
                      <div className="p-2.5 rounded-md border border-slate-100 dark:border-white/[0.08]">
                        <div className="text-[10px] font-sans text-slate-500 dark:text-slate-400">Letzter Selbsttest</div>
                        <div className="mt-0.5 text-slate-800 dark:text-slate-200 truncate" title={disk?.lastSelfTest}>
                          {disk?.lastSelfTest ?? '—'}
                        </div>
                      </div>
                    </div>
                  </div>
                ) : disk && disk.smartAttributes.length > 0 ? (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        SMART-Attribute (smartctl -A {disk.devicePath})
                      </span>
                      <span className="font-mono text-slate-500 dark:text-slate-400">
                        Letzter Test: {disk.lastSelfTest}
                      </span>
                    </div>
                    <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-white/[0.09]">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 dark:bg-[#050505] text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-white/[0.08]">
                          <tr>
                            <th className="py-2 px-3 font-medium">ID</th>
                            <th className="py-2 px-3 font-medium">Attribut</th>
                            <th className="py-2 px-3 font-medium text-right">Wert</th>
                            <th className="py-2 px-3 font-medium text-right">Worst</th>
                            <th className="py-2 px-3 font-medium text-right">Thresh</th>
                            <th className="py-2 px-3 font-medium text-right">Rohwert</th>
                            <th className="py-2 px-3 font-medium text-right">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06] font-mono tabular-nums">
                          {disk.smartAttributes.map((attr) => (
                            <tr
                              key={attr.id}
                              className={
                                attr.status === 'CRIT'
                                  ? 'bg-rose-50/70 dark:bg-rose-950/25'
                                  : attr.status === 'WARN'
                                  ? 'bg-amber-50/70 dark:bg-amber-950/20'
                                  : ''
                              }
                            >
                              <td className="py-2 px-3 text-slate-500 dark:text-slate-400">{attr.id}</td>
                              <td className="py-2 px-3 font-sans font-medium text-slate-900 dark:text-slate-100">
                                {attr.name}
                              </td>
                              <td className="py-2 px-3 text-right text-slate-700 dark:text-slate-300">{attr.value}</td>
                              <td className="py-2 px-3 text-right text-slate-500 dark:text-slate-400">{attr.worst}</td>
                              <td className="py-2 px-3 text-right text-slate-500 dark:text-slate-400">{attr.thresh}</td>
                              <td className="py-2 px-3 text-right font-semibold text-slate-900 dark:text-slate-100">
                                {attr.rawValue}
                              </td>
                              <td
                                className={`py-2 px-3 text-right font-semibold ${
                                  attr.status === 'CRIT'
                                    ? 'text-rose-600 dark:text-rose-400'
                                    : attr.status === 'WARN'
                                    ? 'text-amber-600 dark:text-amber-400'
                                    : 'text-emerald-700 dark:text-emerald-400'
                                }`}
                              >
                                {attr.status}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ) : (
                  <p className="text-slate-500 dark:text-slate-400">
                    Keine detaillierten SMART-Tabelleneinträge für dieses Blockgerät vorhanden.
                  </p>
                )}

                <div className="pt-2 text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                  Caching-Richtlinie: {activeDiskModal.cache.detail}
                </div>
              </div>

              {/* Modal Footer */}
              <div className="px-6 py-3.5 border-t border-slate-100 dark:border-white/[0.09] bg-slate-50/70 dark:bg-[#050505] flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  disabled={isTesting}
                  onClick={async () => {
                    const dev = activeDiskModal.devicePath;
                    setRunningSmartTests((prev) => ({ ...prev, [dev]: true }));
                    if (isLiveHost) {
                      try {
                        const res = await executeHostAction(adminToken, 'smart_selftest', {
                          devicePath: dev,
                          testType: 'short',
                        });
                        onNotify(res.message);
                      } catch (err) {
                        if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
                          onRequireAuth?.();
                        } else {
                          onNotify(err instanceof Error ? err.message : `smartctl -t short ${dev} fehlgeschlagen.`);
                        }
                      } finally {
                        setRunningSmartTests((prev) => ({ ...prev, [dev]: false }));
                      }
                      return;
                    }
                    onNotify(`smartctl -t short ${dev} gestartet (Vorschau · Dauer ca. 2 Minuten)...`);
                    window.setTimeout(() => {
                      setRunningSmartTests((prev) => ({ ...prev, [dev]: false }));
                      onNotify(`SMART-Kurztest auf ${dev} abgeschlossen (Vorschau · Status: ${disk?.healthStatus ?? 'PASSED'}).`);
                    }, 2000);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-white/[0.07] disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isTesting ? 'animate-spin text-[#0067C0] dark:text-[#4CC2FF]' : ''}`} />
                  {isTesting ? 'SMART-Kurztest läuft...' : 'SMART-Kurztest starten'}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveDiskModal(null)}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg"
                >
                  Schließen
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
