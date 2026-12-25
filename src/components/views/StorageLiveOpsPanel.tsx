import React, { useCallback, useEffect, useState } from 'react';
import { LiveHostPendingCard, useLiveArrayState, useLiveDataState } from '../LiveHostPendingCard';
import {
  Activity,
  CheckCircle2,
  Clock,
  Database,
  HardDrive,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Wrench,
  Camera,
  Plus,
  RotateCcw,
  Trash2,
  Thermometer,
} from 'lucide-react';
import {
  fetchLiveStorageDatasets,
  fetchLiveStorageDiskHealth,
  fetchLiveStorageOpsStatus,
  fetchLiveStorageTimers,
  LiveConnectionMode,
  runLiveStorageDatasetAction,
  runLiveStorageOpsAction,
  runLiveStorageSmartSelfTest,
  runLiveStorageTimerAction,
  StorageDatasetsSnapshotData,
  StorageDiskHealthStatus,
  StorageLiveOpsStatus,
  StorageMaintenanceTimerItem,
} from '../../utils/liveHostClient';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface StorageLiveOpsPanelProps {
  connectionMode?: LiveConnectionMode;
  adminToken?: string | null;
  onRequireAuth?: () => void;
  onNotify: (msg: string) => void;
  initialViewMode?: DualViewMode;
}

const PREVIEW_STORAGE_OPS: StorageLiveOpsStatus = {
  ok: true,
  checkedAt: new Date().toISOString(),
  zfsArcUsedMb: 6420,
  zfsArcMaxMb: 16384,
  zfsPools: [
    {
      name: 'tank',
      size: '32.7T',
      alloc: '14.2T',
      free: '18.5T',
      frag: '8%',
      cap: '43%',
      health: 'ONLINE',
      scanSummary: 'scrub repaired 0B in 03:14:22 with 0 errors',
      vdevs: [
        { device: '/dev/disk/by-id/ata-WDC_WD120EFBX-01', state: 'ONLINE', readErr: 0, writeErr: 0, cksumErr: 0 },
        { device: '/dev/disk/by-id/ata-WDC_WD120EFBX-02', state: 'ONLINE', readErr: 0, writeErr: 0, cksumErr: 0 },
      ],
    },
  ],
  btrfsMounts: [
    {
      mountpoint: '/',
      device: '/dev/nvme0n1p2',
      usedPct: 24,
      availMb: 184320,
      deviceErrors: 0,
      scrubSummary: 'Status: finished (0 errors)',
    },
    {
      mountpoint: '/srv/nvme-fast',
      device: '/dev/nvme1n1p1',
      usedPct: 38,
      availMb: 1184000,
      deviceErrors: 0,
      scrubSummary: 'Status: finished (0 errors)',
    },
  ],
  mdArrays: [],
  spareCandidates: [
    { path: '/dev/sde', name: 'sde', size: '10.9T', model: 'WDC WD120EFBX Cold-Spare' },
  ],
  fstrimTimer: {
    enabled: true,
    active: true,
  },
};

const PREVIEW_MAINTENANCE_TIMERS: StorageMaintenanceTimerItem[] = [
  {
    unit: 'fstrim.timer',
    label: 'Wöchentlicher SSD / NVMe TRIM',
    schedule: 'Wöchentlich (Montag 00:00)',
    category: 'SSD-Lebensdauer',
    builtin: true,
    installed: true,
    enabled: true,
    active: true,
    nextElapse: 'Mon 00:00',
  },
  {
    unit: 'arctis-zfs-scrub.timer',
    label: 'Monatlicher OpenZFS Pool-Scrub',
    schedule: 'Monatlich (1. des Monats 02:30)',
    category: 'ZFS-Integrität',
    builtin: false,
    installed: true,
    enabled: true,
    active: true,
    nextElapse: '01. Monat 02:30',
  },
  {
    unit: 'arctis-btrfs-scrub.timer',
    label: 'Monatlicher Btrfs Dateisystem-Scrub',
    schedule: 'Monatlich (1. des Monats 03:30)',
    category: 'Btrfs-Integrität',
    builtin: false,
    installed: false,
    enabled: false,
    active: false,
    nextElapse: null,
  },
  {
    unit: 'arctis-preflight-health.timer',
    label: 'Täglicher Boot- & Storage-Pre-Flight-Check',
    schedule: 'Täglich (04:15)',
    category: 'Selbstprüfung',
    builtin: false,
    installed: true,
    enabled: true,
    active: true,
    nextElapse: 'Morgen 04:15',
  },
];

const PREVIEW_DATASETS: StorageDatasetsSnapshotData = {
  ok: true,
  checkedAt: new Date().toISOString(),
  zfsAvailable: true,
  btrfsAvailable: true,
  zfsDatasets: [
    { name: 'tank', used: '14.2T', avail: '18.5T', refer: '192K', mountpoint: '/srv/tank', compression: 'zstd', quota: 'none', recordsize: '128K', atime: 'off' },
    { name: 'tank/medien', used: '9.8T', avail: '18.5T', refer: '9.8T', mountpoint: '/srv/tank/medien', compression: 'lz4', quota: '16T', recordsize: '1M', atime: 'off' },
    { name: 'tank/backups', used: '4.1T', avail: '5.9T', refer: '3.9T', mountpoint: '/srv/tank/backups', compression: 'zstd', quota: '10T', recordsize: '128K', atime: 'off' },
  ],
  zfsSnapshots: [
    { name: 'tank/backups@daily-20261218', dataset: 'tank/backups', label: 'daily-20261218', used: '128M', refer: '3.9T', creation: 'Fri Dec 18 03:00 2026' },
    { name: 'tank/medien@weekly-20261214', dataset: 'tank/medien', label: 'weekly-20261214', used: '64M', refer: '9.8T', creation: 'Mon Dec 14 02:00 2026' },
  ],
  btrfsSubvolumes: [
    { mountpoint: '/', id: 256, gen: 14820, parentId: 5, path: '@' },
    { mountpoint: '/', id: 257, gen: 14815, parentId: 5, path: '@home' },
    { mountpoint: '/srv/nvme-fast', id: 262, gen: 9812, parentId: 5, path: '@docker-volumes' },
  ],
};

const PREVIEW_DISK_HEALTH: StorageDiskHealthStatus = {
  ok: true,
  checkedAt: new Date().toISOString(),
  smartctlAvailable: true,
  disks: [
    { name: 'nvme0n1', device: '/dev/nvme0n1', model: 'Samsung 990 PRO 2TB', serial: 'S73UNJ0W401122', size: '1.8T', kind: 'NVMe', transport: 'nvme', smartPassed: true, tempC: 39, powerOnHours: 4120, wearPct: 3, reallocatedSectors: null },
    { name: 'sda', device: '/dev/sda', model: 'Seagate IronWolf Pro 16TB', serial: 'ZR51A8K2', size: '14.6T', kind: 'HDD', transport: 'sata', smartPassed: true, tempC: 34, powerOnHours: 11240, wearPct: null, reallocatedSectors: 0 },
    { name: 'sdb', device: '/dev/sdb', model: 'Seagate IronWolf Pro 16TB', serial: 'ZR51A9M7', size: '14.6T', kind: 'HDD', transport: 'sata', smartPassed: true, tempC: 35, powerOnHours: 11238, wearPct: null, reallocatedSectors: 0 },
  ],
};

export const StorageLiveOpsPanel: React.FC<StorageLiveOpsPanelProps> = ({
  connectionMode = 'preview',
  adminToken = null,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const isLive = connectionMode === 'live-host';
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const [opsTab, setOpsTab] = useState<'pools' | 'datasets' | 'smart'>('pools');
  const [status, setStatus] = useLiveDataState<StorageLiveOpsStatus>(isLive, PREVIEW_STORAGE_OPS);
  const [timers, setTimers] = useLiveArrayState<StorageMaintenanceTimerItem>(isLive, PREVIEW_MAINTENANCE_TIMERS);
  const [datasetsData, setDatasetsData] = useLiveDataState<StorageDatasetsSnapshotData>(isLive, PREVIEW_DATASETS);
  const [diskHealth, setDiskHealth] = useLiveDataState<StorageDiskHealthStatus>(isLive, PREVIEW_DISK_HEALTH);
  const [newDatasetPath, setNewDatasetPath] = useState('');
  const [newDatasetComp, setNewDatasetComp] = useState<'zstd' | 'lz4' | 'off'>('zstd');
  const [newDatasetQuota, setNewDatasetQuota] = useState('none');
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadStatus = useCallback(async () => {
    if (!isLive || !adminToken) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const [data, timerRes, dsRes, healthRes] = await Promise.all([
        fetchLiveStorageOpsStatus(adminToken),
        fetchLiveStorageTimers(adminToken).catch(() => null),
        fetchLiveStorageDatasets(adminToken).catch(() => null),
        fetchLiveStorageDiskHealth(adminToken).catch(() => null),
      ]);
      setStatus(data);
      if (timerRes?.timers) setTimers(timerRes.timers);
      if (dsRes) setDatasetsData(dsRes);
      if (healthRes) setDiskHealth(healthRes);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Live-Speicherstatus konnte nicht geladen werden.');
      }
    } finally {
      setLoading(false);
    }
  }, [isLive, adminToken, onRequireAuth]);

  useEffect(() => {
    if (isLive && adminToken) {
      void loadStatus();
    }
  }, [isLive, adminToken, loadStatus]);

  const runDatasetOp = async (
    key: string,
    payload: Record<string, unknown>,
    previewMessage: string
  ) => {
    if (!isLive) {
      if (payload.action === 'zfs_create_dataset' && typeof payload.dataset === 'string') {
        setDatasetsData((prev) => ({
          ...prev,
          zfsDatasets: [
            ...prev.zfsDatasets,
            {
              name: String(payload.dataset),
              used: '192K',
              avail: '18.5T',
              refer: '192K',
              mountpoint: `/srv/${payload.dataset}`,
              compression: String(payload.compression || 'zstd'),
              quota: String(payload.quota || 'none'),
              recordsize: '128K',
              atime: 'off',
            },
          ],
        }));
      } else if (payload.action === 'zfs_create_snapshot' && typeof payload.dataset === 'string') {
        const lbl = String(payload.label || `manual-${Date.now().toString().slice(-4)}`);
        setDatasetsData((prev) => ({
          ...prev,
          zfsSnapshots: [
            {
              name: `${payload.dataset}@${lbl}`,
              dataset: String(payload.dataset),
              label: lbl,
              used: '0B',
              refer: '192K',
              creation: 'Gerade eben',
            },
            ...prev.zfsSnapshots,
          ],
        }));
      } else if (payload.action === 'zfs_destroy_snapshot' && typeof payload.snapshot === 'string') {
        setDatasetsData((prev) => ({
          ...prev,
          zfsSnapshots: prev.zfsSnapshots.filter((s) => s.name !== payload.snapshot),
        }));
      }
      onNotify(`${previewMessage} (Vorschau-Modus)`);
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusyKey(key);
    setErrorMsg(null);
    try {
      const res = await runLiveStorageDatasetAction(adminToken, payload);
      if (res.data) setDatasetsData(res.data);
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && (err.message === 'AUTH_REQUIRED' || err.message === 'ROOT_CONTEXT_REQUIRED')) {
        onRequireAuth?.();
      }
      setErrorMsg(err instanceof Error ? err.message : 'Dataset-Aktion fehlgeschlagen.');
    } finally {
      setBusyKey(null);
    }
  };

  const triggerSmartTest = async (diskName: string, mode: 'short' | 'long') => {
    if (!isLive) {
      onNotify(`SMART ${mode === 'long' ? 'Langtest' : 'Kurztest'} für /dev/${diskName} gestartet (Vorschau-Modus).`);
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusyKey(`smart:${diskName}:${mode}`);
    setErrorMsg(null);
    try {
      const res = await runLiveStorageSmartSelfTest(adminToken, diskName, mode);
      if (res.health) setDiskHealth(res.health);
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && (err.message === 'AUTH_REQUIRED' || err.message === 'ROOT_CONTEXT_REQUIRED')) {
        onRequireAuth?.();
      }
      setErrorMsg(err instanceof Error ? err.message : 'SMART-Selbsttest fehlgeschlagen.');
    } finally {
      setBusyKey(null);
    }
  };

  const toggleTimer = async (item: StorageMaintenanceTimerItem) => {
    const nextMode: 'enable' | 'disable' = item.enabled ? 'disable' : 'enable';
    if (!isLive) {
      setTimers((prev) =>
        prev.map((t) =>
          t.unit === item.unit
            ? { ...t, installed: true, enabled: nextMode === 'enable', active: nextMode === 'enable' }
            : t
        )
      );
      onNotify(
        `${item.label} (${item.unit}) ${nextMode === 'enable' ? 'aktiviert' : 'deaktiviert'} (Vorschau-Modus).`
      );
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusyKey(`timer:${item.unit}`);
    setErrorMsg(null);
    try {
      const res = await runLiveStorageTimerAction(adminToken, item.unit, nextMode);
      if (res.status?.timers) setTimers(res.status.timers);
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && (err.message === 'AUTH_REQUIRED' || err.message === 'ROOT_CONTEXT_REQUIRED')) {
        onRequireAuth?.();
      }
      setErrorMsg(err instanceof Error ? err.message : 'Timer-Aktion fehlgeschlagen.');
    } finally {
      setBusyKey(null);
    }
  };

  const [expandedPoolRepair, setExpandedPoolRepair] = useState<string | null>(null);
  const [replaceOldDev, setReplaceOldDev] = useState<string>('');
  const [replaceNewDev, setReplaceNewDev] = useState<string>('');
  const [replaceConfirmPool, setReplaceConfirmPool] = useState<string>('');
  const [editingQuotaDs, setEditingQuotaDs] = useState<string | null>(null);
  const [editingQuotaVal, setEditingQuotaVal] = useState<string>('none');
  const [deletingDs, setDeletingDs] = useState<string | null>(null);
  const [deleteDsConfirm, setDeleteDsConfirm] = useState<string>('');

  const runAction = async (
    key: string,
    action: string,
    target: string,
    previewMsg: string,
    extraPayload: Record<string, unknown> = {}
  ) => {
    if (!isLive) {
      onNotify(`${previewMsg} (Vorschau-Modus)`);
      if (action === 'zfs_replace_disk') {
        setReplaceConfirmPool('');
      }
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusyKey(key);
    setErrorMsg(null);
    try {
      const res = await runLiveStorageOpsAction(adminToken, { action, target, ...extraPayload });
      if (res.status) setStatus(res.status);
      if (action === 'zfs_replace_disk') setReplaceConfirmPool('');
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && (err.message === 'AUTH_REQUIRED' || err.message === 'ROOT_CONTEXT_REQUIRED')) {
        onRequireAuth?.();
      }
      setErrorMsg(err instanceof Error ? err.message : 'Wartungsaktion fehlgeschlagen.');
    } finally {
      setBusyKey(null);
    }
  };

  if (!status || !datasetsData || !diskHealth) {
    return (
      <LiveHostPendingCard
        loading={loading}
        needsAuth={isLive && !adminToken}
        error={errorMsg}
        onRequireAuth={onRequireAuth}
        onRetry={() => void loadStatus()}
      />
    );
  }

  const hasAnyEngine =
    status.zfsPools.length > 0 || status.btrfsMounts.length > 0 || status.mdArrays.length > 0;

  const activeTimersCount = timers.filter((t) => t.enabled).length;

  return (
    <div className="space-y-5">
      <DualViewStudioBanner
        title="Storage Live-Ops & Wartungs-Studio (ZFS · Btrfs · TRIM)"
        subtitle="Online-Scrubs, Btrfs-Balance, ZFS-Datasets/Snapshots, NVMe-TRIM und automatisierte Wartungs-Timer."
        versionTag="v3.6.0 Norda Kardelo"
        mode={studioMode}
        onModeChange={setStudioMode}
        onNotify={onNotify}
        reportFilename="arctis-storage-live-ops.txt"
        buildReportText={() =>
          [
            `ArctisOS Storage Live-Ops Bericht`,
            `ZFS-Pools: ${status.zfsPools.length} · Btrfs-Mounts: ${status.btrfsMounts.length} · mdadm: ${status.mdArrays.length}`,
            `ZFS ARC: ${status.zfsArcUsedMb} / ${status.zfsArcMaxMb} MB`,
            `Aktive Wartungs-Timer: ${activeTimersCount}/${timers.length} · fstrim.timer: ${status.fstrimTimer.enabled ? 'Aktiv' : 'Aus'}`,
          ].join('\n')
        }
        kpis={[
          {
            label: 'Speicher-Engines',
            value: `${status.zfsPools.length} ZFS · ${status.btrfsMounts.length} Btrfs`,
            sublabel: `${status.mdArrays.length} mdadm · ${status.spareCandidates?.length ?? 0} Spare(s)`,
            tone: hasAnyEngine ? 'ok' : 'warn',
          },
          {
            label: 'ZFS ARC Belegung',
            value: `${Math.round((status.zfsArcUsedMb / Math.max(1, status.zfsArcMaxMb)) * 100)}%`,
            sublabel: `${status.zfsArcUsedMb} / ${status.zfsArcMaxMb} MB`,
          },
          {
            label: 'Wartungs-Timer',
            value: `${activeTimersCount} / ${timers.length}`,
            sublabel: `fstrim.timer ${status.fstrimTimer.enabled ? 'aktiv' : 'aus'}`,
            tone: activeTimersCount > 0 ? 'ok' : 'warn',
          },
          {
            label: 'Datasets & Snaps',
            value: `${datasetsData?.zfsDatasets.length ?? 0} / ${datasetsData?.zfsSnapshots.length ?? 0}`,
            sublabel: `${diskHealth?.disks.length ?? 0} SMART-Laufwerke`,
          },
        ]}
        templates={[
          {
            id: 'storage-ops-pools',
            title: 'Pool-Wartung & Scrub-Timer prüfen',
            description: 'Zeigt ZFS/Btrfs-Pools, Scrub-Historie und fstrim/Scrub-Timer.',
            actionLabel: 'Pools zeigen',
            onApply: () => {
              setOpsTab('pools');
              onNotify('Storage Live-Ops auf Pool-Wartung & Timer gestellt.');
            },
          },
          {
            id: 'storage-ops-datasets',
            title: 'ZFS-Datasets & Snapshots verwalten',
            description: 'Wechselt auf Kompression (zstd/lz4), Quotas und Snapshot-Verwaltung.',
            actionLabel: 'Datasets öffnen',
            onApply: () => {
              setOpsTab('datasets');
              onNotify('ZFS-Dataset- & Snapshot-Verwaltung geöffnet.');
            },
          },
          {
            id: 'storage-ops-smart',
            title: 'Live-Laufwerksgesundheit prüfen',
            description: 'Wechselt auf smartctl-Livewerte für alle NVMe- und SATA-Platten.',
            actionLabel: 'SMART zeigen',
            onApply: () => setOpsTab('smart'),
          },
        ]}
        expertChecks={[
          {
            id: 'storage-zpool-trim',
            title: 'ZFS SSD/NVMe Online-TRIM anstoßen',
            description: 'Gibt gelöschte Blöcke auf NVMe/SSD-VDEVs sauber an den Controller zurück.',
            command: 'sudo zpool trim tank && zpool status -t tank',
          },
          {
            id: 'storage-btrfs-scrub',
            title: 'Btrfs Dateisystem-Integrität & Device-Stats prüfen',
            description: 'Prüft Prüfsummen und zeigt kumulierte I/O- & Korruptionszähler.',
            command: 'sudo btrfs device stats / && sudo btrfs scrub status /',
          },
          {
            id: 'storage-timers-list',
            title: 'Aktive Storage-Wartungs-Timer verifizieren',
            description: 'Zeigt nächste Ausführungszeiten von fstrim und ArctisOS-Scrub-Timern.',
            command: 'systemctl list-timers fstrim.timer arctis-* --all --no-pager',
          },
        ]}
      />

      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-white/[0.08]">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#0067C0]/10 dark:bg-[#4CC2FF]/12 text-[#0067C0] dark:text-[#4CC2FF] flex items-center justify-center">
            <Wrench className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Live Pool-Wartung &amp; Engine-Diagnose (ZFS · Btrfs · mdadm · TRIM)
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Echte Host-Operationen für Scrub, schonendes Btrfs-Balance, ZFS-TRIM, RAID-Paritätsprüfung und automatischen SSD-TRIM.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {status.zfsArcMaxMb > 0 && (
            <span className="font-mono text-[11px] px-2.5 py-1 rounded-md bg-slate-100 dark:bg-white/[0.06] text-slate-700 dark:text-slate-300">
              ZFS ARC: {(status.zfsArcUsedMb / 1024).toFixed(1)} / {(status.zfsArcMaxMb / 1024).toFixed(1)} GiB
            </span>
          )}
          <button
            type="button"
            disabled={busyKey !== null || status.fstrimTimer.enabled}
            onClick={() =>
              void runAction('fstrim', 'enable_fstrim_timer', 'fstrim.timer', 'Wöchentlicher SSD-TRIM (fstrim.timer) aktiviert.')
            }
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded-md border ${
              status.fstrimTimer.enabled
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                : 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20'
            }`}
          >
            <Sparkles className="w-3 h-3" />
            {status.fstrimTimer.enabled ? 'fstrim.timer aktiv' : 'Auto-TRIM aktivieren'}
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadStatus()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
          >
            <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
            Prüfen
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="px-3.5 py-2 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-700 dark:text-rose-300">
          {errorMsg}
        </div>
      )}

      {/* Cockpit Sub-Tabs: Pools/Timer | Live Datasets & Snapshots | SMART Disk Health */}
      <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-white/[0.05] rounded-lg">
        {(
          [
            { id: 'pools', label: 'Pools, Scrub & Timer' },
            {
              id: 'datasets',
              label: `Live Datasets & Snapshots (${datasetsData.zfsDatasets.length + datasetsData.btrfsSubvolumes.length})`,
            },
            { id: 'smart', label: `SMART-Health & Laufwerke (${diskHealth.disks.length})` },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setOpsTab(t.id)}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              opsTab === t.id
                ? 'bg-white dark:bg-[#0A0A0A] text-[#0067C0] dark:text-[#4CC2FF] shadow-2xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {opsTab === 'datasets' ? (
        <div className="space-y-4">
          {/* Quick Create ZFS Dataset */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const ds = newDatasetPath.trim();
              if (!ds) return;
              void runDatasetOp(
                'create-ds',
                { action: 'zfs_create_dataset', dataset: ds, compression: newDatasetComp, quota: newDatasetQuota.trim() || 'none' },
                `ZFS-Dataset "${ds}" erstellt`
              ).then(() => setNewDatasetPath(''));
            }}
            className="flex flex-wrap items-center gap-2 p-3 rounded-lg bg-slate-50 dark:bg-white/[0.03] border border-slate-200/80 dark:border-white/[0.08]"
          >
            <input
              type="text"
              value={newDatasetPath}
              onChange={(e) => setNewDatasetPath(e.target.value)}
              placeholder="Neues ZFS-Dataset (z. B. tank/projekte)"
              className="flex-1 min-w-[200px] px-3 py-1.5 text-xs font-mono rounded-md bg-white dark:bg-[#050505] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white"
            />
            <select
              value={newDatasetComp}
              onChange={(e) => setNewDatasetComp(e.target.value as 'zstd' | 'lz4' | 'off')}
              className="px-2.5 py-1.5 text-xs font-mono rounded-md bg-white dark:bg-[#050505] border border-slate-200 dark:border-white/[0.12] text-slate-800 dark:text-slate-200"
            >
              <option value="zstd">zstd</option>
              <option value="lz4">lz4</option>
              <option value="off">off</option>
            </select>
            <input
              type="text"
              value={newDatasetQuota}
              onChange={(e) => setNewDatasetQuota(e.target.value)}
              placeholder="Quota (none, 500G, 4T)"
              className="w-36 px-2.5 py-1.5 text-xs font-mono rounded-md bg-white dark:bg-[#050505] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white"
            />
            <button
              type="submit"
              disabled={!newDatasetPath.trim() || busyKey !== null}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] text-white disabled:opacity-50 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Dataset anlegen
            </button>
          </form>

          {/* ZFS Datasets Table */}
          {datasetsData.zfsDatasets.length > 0 && (
            <div className="overflow-x-auto">
              <div className="text-xs font-semibold text-slate-900 dark:text-white mb-2">
                Live OpenZFS Datasets ({datasetsData.zfsDatasets.length})
              </div>
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 dark:border-white/[0.08] text-[11px] text-slate-500">
                  <tr>
                    <th className="py-2 pr-3 font-medium">Dataset</th>
                    <th className="py-2 px-3 font-medium text-right">Belegt / Frei</th>
                    <th className="py-2 px-3 font-medium">Kompression</th>
                    <th className="py-2 px-3 font-medium">Quota · Recordsize</th>
                    <th className="py-2 pl-3 font-medium text-right">Live-Aktion</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/[0.07]">
                  {datasetsData.zfsDatasets.map((ds) => (
                    <tr key={ds.name} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02]">
                      <td className="py-2 pr-3 font-mono font-semibold text-slate-900 dark:text-white">
                        <div>{ds.name}</div>
                        <div className="text-[11px] font-normal text-slate-500">{ds.mountpoint}</div>
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {ds.used} / {ds.avail}
                      </td>
                      <td className="py-2 px-3 font-mono text-slate-600 dark:text-slate-300">
                        {ds.compression}
                      </td>
                      <td className="py-2 px-3 font-mono tabular-nums text-slate-500">
                        {editingQuotaDs === ds.name ? (
                          <div className="inline-flex items-center gap-1">
                            <input
                              type="text"
                              value={editingQuotaVal}
                              onChange={(e) => setEditingQuotaVal(e.target.value)}
                              placeholder="none / 2T"
                              className="w-20 px-1.5 py-0.5 text-[11px] font-mono rounded bg-white dark:bg-[#050505] border border-slate-300 dark:border-white/[0.16] text-slate-900 dark:text-white"
                            />
                            <button
                              type="button"
                              disabled={busyKey !== null}
                              onClick={() => {
                                void runDatasetOp(
                                  `quota:${ds.name}`,
                                  {
                                    action: 'zfs_set_property',
                                    dataset: ds.name,
                                    property: 'quota',
                                    value: editingQuotaVal.trim() || 'none',
                                  },
                                  `Quota für ${ds.name} auf ${editingQuotaVal.trim() || 'none'} gesetzt`
                                );
                                setEditingQuotaDs(null);
                              }}
                              className="px-1.5 py-0.5 text-[10px] font-semibold bg-[#0067C0] text-white rounded"
                            >
                              OK
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingQuotaDs(ds.name);
                              setEditingQuotaVal(ds.quota);
                            }}
                            title="Klicken zum Bearbeiten des Quotas"
                            className="hover:text-[#0067C0] underline decoration-dotted"
                          >
                            {ds.quota}
                          </button>
                        )}{' '}
                        · {ds.recordsize}
                      </td>
                      <td className="py-2 pl-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busyKey !== null}
                            onClick={() =>
                              void runDatasetOp(
                                `snap:${ds.name}`,
                                { action: 'zfs_create_snapshot', dataset: ds.name, label: `live-${Date.now().toString().slice(-6)}` },
                                `Live-Snapshot für ${ds.name} erstellt`
                              )
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium border border-slate-200 dark:border-white/[0.14] rounded-md text-slate-700 dark:text-slate-200 hover:border-[#0067C0] whitespace-nowrap"
                          >
                            <Camera className="w-3 h-3" />
                            Snapshot
                          </button>
                          <button
                            type="button"
                            disabled={busyKey !== null}
                            onClick={() =>
                              void runDatasetOp(
                                `comp:${ds.name}`,
                                {
                                  action: 'zfs_set_property',
                                  dataset: ds.name,
                                  property: 'compression',
                                  value: ds.compression === 'zstd' ? 'lz4' : 'zstd',
                                },
                                `Kompression auf ${ds.name} umgeschaltet`
                              )
                            }
                            className="px-2 py-1 text-[11px] font-mono border border-slate-200 dark:border-white/[0.14] rounded-md text-slate-600 dark:text-slate-300 hover:border-[#0067C0]"
                          >
                            → {ds.compression === 'zstd' ? 'lz4' : 'zstd'}
                          </button>
                          {ds.name.includes('/') && (
                            <button
                              type="button"
                              disabled={busyKey !== null}
                              onClick={() => {
                                setDeletingDs(deletingDs === ds.name ? null : ds.name);
                                setDeleteDsConfirm('');
                              }}
                              title="ZFS-Dataset löschen (mit Bestätigung)"
                              className="p-1 text-slate-400 hover:text-rose-500"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {deletingDs && (
                <div className="mt-2 p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-rose-700 dark:text-rose-300">
                    Dataset <span className="font-mono font-semibold">{deletingDs}</span> unwiderruflich löschen?
                  </span>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={deleteDsConfirm}
                      onChange={(e) => setDeleteDsConfirm(e.target.value)}
                      placeholder={deletingDs}
                      className="w-40 px-2 py-1 text-xs font-mono rounded bg-white dark:bg-[#050505] border border-rose-300 dark:border-rose-700 text-slate-900 dark:text-white"
                    />
                    <button
                      type="button"
                      disabled={busyKey !== null || deleteDsConfirm.trim() !== deletingDs}
                      onClick={() => {
                        void runDatasetOp(
                          `del-ds:${deletingDs}`,
                          { action: 'zfs_destroy_dataset', dataset: deletingDs, confirmDataset: deleteDsConfirm.trim() },
                          `ZFS-Dataset ${deletingDs} gelöscht`
                        );
                        setDeletingDs(null);
                        setDeleteDsConfirm('');
                      }}
                      className="px-2.5 py-1 text-xs font-semibold rounded bg-rose-600 hover:bg-rose-700 text-white disabled:opacity-40"
                    >
                      Löschen
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Live ZFS Snapshots with Pre-Flight-Gated Rollback */}
          {datasetsData.zfsSnapshots.length > 0 && (
            <div className="pt-3 border-t border-slate-100 dark:border-white/[0.08] space-y-2">
              <div className="text-xs font-semibold text-slate-900 dark:text-white">
                Live ZFS-Snapshots ({datasetsData.zfsSnapshots.length}) — Rollback durch Pre-Flight-Gate geschützt
              </div>
              <div className="divide-y divide-slate-100 dark:divide-white/[0.07] border-t border-slate-100 dark:border-white/[0.07]">
                {datasetsData.zfsSnapshots.slice(0, 12).map((snap) => (
                  <div key={snap.name} className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-mono font-medium text-slate-900 dark:text-white truncate">{snap.name}</div>
                      <div className="text-[11px] font-mono tabular-nums text-slate-500">
                        Belegt: {snap.used} · Refer: {snap.refer} · {snap.creation}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={busyKey !== null}
                        onClick={() =>
                          void runDatasetOp(
                            `rb:${snap.name}`,
                            { action: 'zfs_rollback_snapshot', snapshot: snap.name },
                            `Pre-Flight-geprüfter Rollback auf ${snap.name} ausgeführt`
                          )
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium border border-amber-400/50 text-amber-700 dark:text-amber-300 rounded-md hover:bg-amber-500/10"
                      >
                        <RotateCcw className="w-3 h-3" />
                        Rollback
                      </button>
                      <button
                        type="button"
                        disabled={busyKey !== null}
                        onClick={() =>
                          void runDatasetOp(
                            `rm:${snap.name}`,
                            { action: 'zfs_destroy_snapshot', snapshot: snap.name },
                            `Snapshot ${snap.name} entfernt`
                          )
                        }
                        className="p-1.5 text-slate-400 hover:text-rose-500"
                        title="Snapshot löschen"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Btrfs Subvolumes */}
          {datasetsData.btrfsSubvolumes.length > 0 && (
            <div className="pt-3 border-t border-slate-100 dark:border-white/[0.08] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-900 dark:text-white">
                  Live Btrfs Subvolumes ({datasetsData.btrfsSubvolumes.length})
                </span>
                {status.btrfsMounts[0] && (
                  <button
                    type="button"
                    disabled={busyKey !== null}
                    onClick={() =>
                      void runDatasetOp(
                        'btrfs-snap',
                        {
                          action: 'btrfs_create_snapshot',
                          mountpoint: status.btrfsMounts[0].mountpoint,
                          label: `ro-${Date.now().toString().slice(-6)}`,
                        },
                        `Read-only Btrfs-Snapshot für ${status.btrfsMounts[0].mountpoint} erstellt`
                      )
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium border border-slate-200 dark:border-white/[0.14] rounded-md text-slate-700 dark:text-slate-200 hover:border-[#0067C0]"
                  >
                    <Camera className="w-3 h-3" />
                    Read-Only Btrfs Snapshot
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {datasetsData.btrfsSubvolumes.slice(0, 9).map((sub) => {
                  const isManagedSnap = sub.path.includes('.snapshots/');
                  return (
                    <div
                      key={`${sub.mountpoint}:${sub.id}`}
                      className="px-3 py-2 rounded-lg border border-slate-200/80 dark:border-white/[0.08] text-xs font-mono space-y-1.5"
                    >
                      <div className="font-semibold text-slate-900 dark:text-white truncate">{sub.path}</div>
                      <div className="text-[11px] text-slate-500 tabular-nums">
                        {sub.mountpoint} · ID {sub.id} · Gen {sub.gen}
                      </div>
                      {isManagedSnap && (
                        <div className="flex items-center gap-1.5 pt-1">
                          <button
                            type="button"
                            disabled={busyKey !== null}
                            onClick={() =>
                              void runDatasetOp(
                                `btrfs-rb:${sub.id}`,
                                {
                                  action: 'btrfs_rollback_snapshot',
                                  mountpoint: sub.mountpoint,
                                  subvolPath: sub.path,
                                },
                                `Btrfs-Rollback-Kopie für ${sub.path} erzeugt`
                              )
                            }
                            className="px-2 py-0.5 text-[10.5px] font-sans font-medium border border-amber-400/50 text-amber-700 dark:text-amber-300 rounded hover:bg-amber-500/10"
                          >
                            Rollback-Kopie
                          </button>
                          <button
                            type="button"
                            disabled={busyKey !== null}
                            onClick={() =>
                              void runDatasetOp(
                                `btrfs-del:${sub.id}`,
                                {
                                  action: 'btrfs_delete_snapshot',
                                  mountpoint: sub.mountpoint,
                                  subvolPath: sub.path,
                                },
                                `Btrfs-Snapshot ${sub.path} gelöscht`
                              )
                            }
                            className="px-2 py-0.5 text-[10.5px] font-sans font-medium border border-rose-400/40 text-rose-600 dark:text-rose-400 rounded hover:bg-rose-500/10"
                          >
                            Löschen
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      ) : opsTab === 'smart' ? (
        <div className="space-y-3">
          {diskHealth.disks.length === 0 ? (
            <div className="text-xs text-slate-500 py-3">
              Keine physischen Block-Laufwerke per lsblk/smartctl erkannt.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 dark:border-white/[0.08] text-[11px] text-slate-500">
                  <tr>
                    <th className="py-2 pr-3 font-medium">Laufwerk &amp; Modell</th>
                    <th className="py-2 px-3 font-medium">Typ · Größe</th>
                    <th className="py-2 px-3 font-medium">SMART-Status</th>
                    <th className="py-2 px-3 font-medium text-right">Temp · POH · Verschleiß</th>
                    <th className="py-2 pl-3 font-medium text-right">Selbsttest</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/[0.07]">
                  {diskHealth.disks.map((d) => (
                    <tr key={d.name} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02]">
                      <td className="py-2.5 pr-3">
                        <div className="font-mono font-semibold text-slate-900 dark:text-white">
                          {d.device} <span className="font-sans font-normal text-slate-600 dark:text-slate-300">· {d.model}</span>
                        </div>
                        <div className="text-[11px] font-mono text-slate-500">SN: {d.serial}</div>
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {d.kind} · {d.size}
                      </td>
                      <td className="py-2.5 px-3 font-semibold">
                        {d.smartPassed === true ? (
                          <span className="text-emerald-600 dark:text-emerald-400">PASSED</span>
                        ) : d.smartPassed === false ? (
                          <span className="text-rose-600 dark:text-rose-400">FAILED</span>
                        ) : (
                          <span className="text-slate-400">n/a</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        <span className="inline-flex items-center gap-1">
                          <Thermometer className="w-3 h-3 text-slate-400" />
                          {d.tempC !== null ? `${d.tempC} °C` : '—'}
                        </span>
                        {' · '}
                        {d.powerOnHours !== null ? `${d.powerOnHours} h` : '—'}
                        {d.wearPct !== null ? ` · Wear ${d.wearPct}%` : ''}
                        {d.reallocatedSectors !== null ? ` · Realloc ${d.reallocatedSectors}` : ''}
                      </td>
                      <td className="py-2.5 pl-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busyKey !== null}
                            onClick={() => void triggerSmartTest(d.name, 'short')}
                            className="px-2.5 py-1 text-[11px] font-medium border border-slate-200 dark:border-white/[0.14] rounded-md text-slate-700 dark:text-slate-200 hover:border-[#0067C0] whitespace-nowrap"
                          >
                            Kurztest
                          </button>
                          <button
                            type="button"
                            disabled={busyKey !== null}
                            onClick={() => void triggerSmartTest(d.name, 'long')}
                            className="px-2.5 py-1 text-[11px] font-medium border border-slate-200 dark:border-white/[0.14] rounded-md text-slate-700 dark:text-slate-200 hover:border-[#0067C0] whitespace-nowrap"
                          >
                            Langtest
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
      <>
      {!hasAnyEngine ? (
        <div className="text-xs text-slate-500 py-3">
          Auf diesem Host wurden aktuell keine ZFS-, Btrfs- oder mdadm-Verbünde erkannt.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {/* ZFS Live Cards */}
          {status.zfsPools.map((pool) => (
            <div
              key={`zfs-${pool.name}`}
              className="p-3.5 rounded-lg bg-slate-50/80 dark:bg-[#111111] border border-slate-200/80 dark:border-white/[0.07] space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Database className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />
                  <span className="font-mono text-xs font-semibold text-slate-900 dark:text-white truncate">
                    ZFS: {pool.name}
                  </span>
                </div>
                <span
                  className={`font-mono text-[10.5px] font-semibold px-2 py-0.5 rounded ${
                    pool.health === 'ONLINE'
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                  }`}
                >
                  {pool.health} · {pool.cap}
                </span>
              </div>
              <div className="text-[11px] font-mono text-slate-600 dark:text-slate-400">
                Größe {pool.size} · Belegt {pool.alloc} · Frei {pool.free} · Frag {pool.frag}
              </div>
              <div className="text-[11px] text-slate-500 truncate">{pool.scanSummary}</div>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={busyKey !== null}
                  onClick={() =>
                    void runAction(`zfs-scrub-${pool.name}`, 'zfs_scrub', pool.name, `ZFS Scrub für "${pool.name}" gestartet.`)
                  }
                  className="px-2.5 py-1 text-[11px] font-semibold rounded-md bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] text-white disabled:opacity-50"
                >
                  {busyKey === `zfs-scrub-${pool.name}` ? 'Starte...' : 'zpool scrub'}
                </button>
                <button
                  type="button"
                  disabled={busyKey !== null}
                  onClick={() =>
                    void runAction(`zfs-trim-${pool.name}`, 'zfs_trim', pool.name, `ZFS TRIM für "${pool.name}" gestartet.`)
                  }
                  className="px-2.5 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-white/[0.06] disabled:opacity-50"
                >
                  zpool trim
                </button>
                <button
                  type="button"
                  disabled={busyKey !== null}
                  onClick={() =>
                    void runAction(`zfs-clear-${pool.name}`, 'zfs_clear', pool.name, `Fehlerzähler für "${pool.name}" zurückgesetzt.`)
                  }
                  className="px-2.5 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-white/[0.06] disabled:opacity-50"
                >
                  zpool clear
                </button>
                {pool.vdevs && pool.vdevs.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const next = expandedPoolRepair === pool.name ? null : pool.name;
                      setExpandedPoolRepair(next);
                      if (next && pool.vdevs?.[0]) {
                        setReplaceOldDev(pool.vdevs[0].device);
                        setReplaceNewDev(status.spareCandidates?.[0]?.path || '');
                      }
                    }}
                    className="px-2.5 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:border-[#0067C0]"
                  >
                    {expandedPoolRepair === pool.name ? 'Platten ausblenden' : `Platten / Replace (${pool.vdevs.length})`}
                  </button>
                )}
              </div>

              {expandedPoolRepair === pool.name && pool.vdevs && pool.vdevs.length > 0 && (
                <div className="pt-2.5 mt-2 border-t border-slate-200/70 dark:border-white/[0.08] space-y-2.5">
                  <div className="space-y-1">
                    {pool.vdevs.map((v) => (
                      <div key={v.device} className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
                        <span className="truncate text-slate-800 dark:text-slate-200">{v.device}</span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className={v.state === 'ONLINE' ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}>
                            {v.state} ({v.readErr}/{v.writeErr}/{v.cksumErr})
                          </span>
                          <button
                            type="button"
                            disabled={busyKey !== null}
                            onClick={() =>
                              void runAction(
                                `vdev-${v.device}`,
                                v.state === 'OFFLINE' ? 'zfs_device_online' : 'zfs_device_offline',
                                pool.name,
                                `Gerät ${v.device} umgeschaltet.`,
                                { device: v.device }
                              )
                            }
                            className="px-1.5 py-0.5 text-[10px] font-sans border border-slate-200 dark:border-white/[0.14] rounded hover:border-[#0067C0]"
                          >
                            {v.state === 'OFFLINE' ? 'Online' : 'Offline'}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="p-2.5 rounded-md bg-white dark:bg-[#060606] border border-slate-200/80 dark:border-white/[0.08] space-y-2">
                    <div className="text-[11px] font-semibold text-slate-800 dark:text-slate-200">
                      Live Plattentausch (zpool replace)
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                      <select
                        value={replaceOldDev}
                        onChange={(e) => setReplaceOldDev(e.target.value)}
                        className="px-2 py-1 text-[11px] font-mono rounded bg-slate-50 dark:bg-[#111] border border-slate-200 dark:border-white/[0.12] text-slate-800 dark:text-slate-200"
                      >
                        {pool.vdevs.map((v) => (
                          <option key={v.device} value={v.device}>
                            Alt: {v.device}
                          </option>
                        ))}
                      </select>
                      <select
                        value={replaceNewDev}
                        onChange={(e) => setReplaceNewDev(e.target.value)}
                        className="px-2 py-1 text-[11px] font-mono rounded bg-slate-50 dark:bg-[#111] border border-slate-200 dark:border-white/[0.12] text-slate-800 dark:text-slate-200"
                      >
                        <option value="">Ersatzplatte wählen...</option>
                        {(status.spareCandidates || []).map((c) => (
                          <option key={c.path} value={c.path}>
                            Neu: {c.path} ({c.size} · {c.model})
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={replaceConfirmPool}
                        onChange={(e) => setReplaceConfirmPool(e.target.value)}
                        placeholder={`Pool "${pool.name}" bestätigen`}
                        className="px-2 py-1 text-[11px] font-mono rounded bg-slate-50 dark:bg-[#111] border border-slate-200 dark:border-white/[0.12] text-slate-800 dark:text-slate-200"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={busyKey !== null || !replaceOldDev || !replaceNewDev || replaceConfirmPool.trim() !== pool.name}
                      onClick={() =>
                        void runAction(
                          `zfs-replace-${pool.name}`,
                          'zfs_replace_disk',
                          pool.name,
                          `zpool replace ${replaceOldDev} → ${replaceNewDev} gestartet.`,
                          { oldDevice: replaceOldDev, newDevice: replaceNewDev, confirmPool: replaceConfirmPool.trim() }
                        )
                      }
                      className="px-2.5 py-1 text-[11px] font-semibold rounded bg-amber-600 hover:bg-amber-700 text-white disabled:opacity-40"
                    >
                      zpool replace starten
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}

          {/* Btrfs Live Cards */}
          {status.btrfsMounts.map((mnt) => (
            <div
              key={`btrfs-${mnt.mountpoint}`}
              className="p-3.5 rounded-lg bg-slate-50/80 dark:bg-[#111111] border border-slate-200/80 dark:border-white/[0.07] space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <HardDrive className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span className="font-mono text-xs font-semibold text-slate-900 dark:text-white truncate">
                    Btrfs: {mnt.mountpoint}
                  </span>
                </div>
                <span
                  className={`font-mono text-[10.5px] font-semibold px-2 py-0.5 rounded inline-flex items-center gap-1 ${
                    mnt.deviceErrors === 0
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                  }`}
                >
                  {mnt.deviceErrors === 0 ? <CheckCircle2 className="w-3 h-3" /> : <ShieldAlert className="w-3 h-3" />}
                  {mnt.deviceErrors === 0 ? `OK · ${mnt.usedPct}%` : `${mnt.deviceErrors} Fehler`}
                </span>
              </div>
              <div className="text-[11px] font-mono text-slate-600 dark:text-slate-400">
                Gerät {mnt.device} · Frei {(mnt.availMb / 1024).toFixed(1)} GiB
              </div>
              <div className="text-[11px] text-slate-500 truncate">{mnt.scrubSummary}</div>
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={busyKey !== null}
                  onClick={() =>
                    void runAction(
                      `btrfs-scrub-${mnt.mountpoint}`,
                      'btrfs_scrub',
                      mnt.mountpoint,
                      `Btrfs Scrub für ${mnt.mountpoint} gestartet.`
                    )
                  }
                  className="px-2.5 py-1 text-[11px] font-semibold rounded-md bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] text-white disabled:opacity-50"
                >
                  {busyKey === `btrfs-scrub-${mnt.mountpoint}` ? 'Starte...' : 'btrfs scrub'}
                </button>
                <button
                  type="button"
                  disabled={busyKey !== null}
                  onClick={() =>
                    void runAction(
                      `btrfs-bal-${mnt.mountpoint}`,
                      'btrfs_balance_safe',
                      mnt.mountpoint,
                      `Schonendes Btrfs-Balance (-dusage=50) für ${mnt.mountpoint} gestartet.`
                    )
                  }
                  className="px-2.5 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-white/[0.06] disabled:opacity-50"
                >
                  Balance (schonend 50%)
                </button>
              </div>
            </div>
          ))}

          {/* mdadm Live Cards */}
          {status.mdArrays.map((arr) => (
            <div
              key={`md-${arr.name}`}
              className="p-3.5 rounded-lg bg-slate-50/80 dark:bg-[#111111] border border-slate-200/80 dark:border-white/[0.07] space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Activity className="w-4 h-4 text-amber-500 shrink-0" />
                  <span className="font-mono text-xs font-semibold text-slate-900 dark:text-white truncate">
                    mdadm: {arr.devicePath} ({arr.level})
                  </span>
                </div>
                <span
                  className={`font-mono text-[10.5px] font-semibold px-2 py-0.5 rounded ${
                    arr.degraded
                      ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                      : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  }`}
                >
                  {arr.state}
                </span>
              </div>
              <div className="text-[11px] font-mono text-slate-600 dark:text-slate-400">
                Status: {arr.syncProgress} · Laufwerke: {arr.members.join(', ')}
              </div>
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={busyKey !== null}
                  onClick={() =>
                    void runAction(`md-check-${arr.name}`, 'mdadm_check', arr.name, `Paritätsprüfung für ${arr.devicePath} gestartet.`)
                  }
                  className="px-2.5 py-1 text-[11px] font-semibold rounded-md bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] text-white disabled:opacity-50"
                >
                  Paritätsprüfung (check)
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Automatisierte Systemd-Wartungs-Timer (v2.74.0) */}
      <div className="pt-4 border-t border-slate-100 dark:border-white/[0.08] space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
            Automatisierte Systemd-Wartungspläne (Scrub, TRIM &amp; Pre-Flight)
          </div>
          <span className="text-[11px] font-mono tabular-nums text-slate-500">
            {timers.filter((t) => t.enabled).length}/{timers.length} aktiv
          </span>
        </div>
        <div className="divide-y divide-slate-100 dark:divide-white/[0.07] border-t border-slate-100 dark:border-white/[0.07]">
          {timers.map((tm) => (
            <div
              key={tm.unit}
              className="py-2 flex flex-wrap items-center justify-between gap-3 text-xs"
            >
              <div className="min-w-0">
                <div className="font-medium text-slate-900 dark:text-white flex flex-wrap items-center gap-1.5">
                  <span>{tm.label}</span>
                  <span className="text-slate-400">·</span>
                  <span className="font-mono text-[11px] text-slate-500">{tm.unit}</span>
                </div>
                <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                  {tm.schedule} · Status: {tm.enabled ? 'Aktiviert' : 'Deaktiviert'}
                  {tm.nextElapse ? ` · Nächster Lauf: ${tm.nextElapse}` : ''}
                </div>
              </div>
              <button
                type="button"
                disabled={busyKey !== null}
                onClick={() => void toggleTimer(tm)}
                className={`px-3 py-1 text-xs font-medium rounded-md border whitespace-nowrap shrink-0 transition-colors disabled:opacity-50 ${
                  tm.enabled
                    ? 'border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/30'
                    : 'border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:border-[#0067C0]'
                }`}
              >
                {tm.enabled ? 'Deaktivieren' : 'Aktivieren'}
              </button>
            </div>
          ))}
        </div>
      </div>
      </>
      )}
      </section>
    </div>
  );
};
