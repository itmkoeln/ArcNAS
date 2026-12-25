import React, { useEffect, useState } from 'react';
import {
  Plus,
  RefreshCw,
  HardDrive,
  Layers,
  X,
  Check,
  Zap,
  Database,
  Trash2,
  ShieldCheck,
  GitFork,
  Wrench,
  Sliders,
  Gauge,
  PieChart,
  Users,
  Usb,
  Archive,
  Activity,
  FileLock2,
  Cloud,
  TrendingUp,
} from 'lucide-react';
import {
  BitwardenCliConfig,
  FilesystemType,
  ForeignImportJob,
  ForeignMountDevice,
  IscsiTarget,
  MdRaidArray,
  MergerFsPool,
  NasState,
  SmbShare,
  SnapRaidConfig,
  StoragePool,
  VeraCryptContainer,
  ZfsEncryptedDataset,
  ZfsSpecialVdev,
} from '../../types/nas';
import { VeraCryptBitwardenPanel } from './VeraCryptBitwardenPanel';
import { ForeignMountImportPanel } from './ForeignMountImportPanel';
import { StorageTopologyMapPanel } from './StorageTopologyMapPanel';
import { ZfsArcL2arcMonitorWidget } from './ZfsArcL2arcMonitorWidget';
import { IscsiTargetPanel } from './IscsiTargetPanel';
import { ZfsEncryptionBitwardenPanel } from './ZfsEncryptionBitwardenPanel';
import { BtrfsWizardDiagnosticsPanel } from './BtrfsWizardDiagnosticsPanel';
import { StorageQuotaAnalyzerPanel } from './StorageQuotaAnalyzerPanel';
import { SpeedtestPanel } from './SpeedtestPanel';
import { StorageDuplicateAnalyzerPanel } from './StorageDuplicateAnalyzerPanel';
import { FamilyBudgetPanel } from './FamilyBudgetPanel';
import { BitrotGuardPanel } from './BitrotGuardPanel';
import { UsbIpPanel } from './UsbIpPanel';
import { VirtualDiskMountPanel } from './VirtualDiskMountPanel';
import { IsoMountPanel } from './IsoMountPanel';
import { SsdCacheTieringPanel } from './SsdCacheTieringPanel';
import { LtoLtfsArchivePanel } from './LtoLtfsArchivePanel';
import { ColdDataIlmPanel } from './ColdDataIlmPanel';
import { IoLatencyProfilerPanel } from './IoLatencyProfilerPanel';
import { StorageIoArcProfilerPanel } from './StorageIoArcProfilerPanel';
import { WormCompliancePanel } from './WormCompliancePanel';
import { HybridCloudMountPanel } from './HybridCloudMountPanel';
import { StorageForecastPanel } from './StorageForecastPanel';
import { PreFlightGuardPanel } from './PreFlightGuardPanel';
import { LiveSpaceDedupePanel } from './LiveSpaceDedupePanel';
import { LiveZfsBtrfsPoolManagerPanel } from './LiveZfsBtrfsPoolManagerPanel';
import { LiveStorageSpecialtiesPanel } from './LiveStorageSpecialtiesPanel';
import { StorageLiveOpsPanel } from './StorageLiveOpsPanel';
import { ZfsEncryptionTpm2Panel } from './ZfsEncryptionTpm2Panel';
import { useExperienceMode } from '../../context/ExperienceModeContext';
import { DiskReplaceWizardPanel } from './DiskReplaceWizardPanel';
import { ZfsSysctlSmbTuningPanel } from './ZfsSysctlSmbTuningPanel';
import { StorageBenchArcPanel } from './StorageBenchArcPanel';
import { IoProcessSmbDetectivePanel } from './IoProcessSmbDetectivePanel';
import { LiveConnectionMode } from '../../utils/liveHostClient';
import { DsmQnapWizard, DsmWizardStep, WizardSummaryGrid } from '../DsmQnapWizard';

type StorageSectionTab =
  | 'pools'
  | 'disk-replace'
  | 'dataset-tuning'
  | 'treemap'
  | 'zfs-crypt'
  | 'speedtest'
  | 'family-budget'
  | 'bitrot-guard'
  | 'quotas-analyzer'
  | 'btrfs-assistant'
  | 'topology'
  | 'zfs-vdevs'
  | 'iscsi'
  | 'usbip'
  | 'mdraid'
  | 'mergerfs'
  | 'veracrypt'
  | 'foreign-import'
  | 'virtual-disks'
  | 'iso-mounts'
  | 'ssd-tiering'
  | 'lto-ltfs'
  | 'ilm-mover'
  | 'io-profiler'
  | 'worm-vault'
  | 'hybrid-mount'
  | 'storage-forecast';

type StorageDomainId = 'core' | 'security' | 'analytics' | 'san' | 'archive';

const STORAGE_DOMAINS: Array<{
  id: StorageDomainId;
  label: string;
  tabs: StorageSectionTab[];
}> = [
  {
    id: 'core',
    label: 'Pools & Dateisysteme',
    tabs: ['pools', 'disk-replace', 'dataset-tuning', 'btrfs-assistant', 'topology', 'zfs-vdevs', 'mdraid', 'mergerfs'],
  },
  {
    id: 'security',
    label: 'Sicherheit & Tresore',
    tabs: ['zfs-crypt', 'veracrypt', 'worm-vault', 'bitrot-guard'],
  },
  {
    id: 'analytics',
    label: 'Analyse & Prognose',
    tabs: ['treemap', 'storage-forecast', 'quotas-analyzer', 'family-budget', 'speedtest', 'io-profiler'],
  },
  {
    id: 'san',
    label: 'SAN, Mounts & Cache',
    tabs: ['iscsi', 'ssd-tiering', 'foreign-import', 'virtual-disks', 'iso-mounts', 'usbip'],
  },
  {
    id: 'archive',
    label: 'Archiv & Hybrid-Cloud',
    tabs: ['hybrid-mount', 'ilm-mover', 'lto-ltfs'],
  },
];

const VALID_STORAGE_TABS = new Set<string>(STORAGE_DOMAINS.flatMap((d) => d.tabs));

function resolveStorageSubTab(raw: string | null): StorageSectionTab | null {
  if (!raw) return null;
  if (raw === 'duplicate-analyzer') return 'treemap';
  if (raw === 'zfs-encryption') return 'zfs-crypt';
  if (VALID_STORAGE_TABS.has(raw)) return raw as StorageSectionTab;
  return null;
}

function getDomainForTab(tab: StorageSectionTab): StorageDomainId {
  return STORAGE_DOMAINS.find((d) => d.tabs.includes(tab))?.id ?? 'core';
}

const CREATE_POOL_WIZARD_STEPS: DsmWizardStep[] = [
  { id: 'basics', title: 'Name & Dateisystem', subtitle: 'Pool-Bezeichnung und ZFS / Btrfs / XFS wählen' },
  { id: 'disks', title: 'Laufwerke auswählen', subtitle: 'Freie Datenlaufwerke für den Pool zuweisen' },
  { id: 'raid', title: 'RAID & Kompression', subtitle: 'Topologie und Inline-Kompression festlegen' },
  { id: 'summary', title: 'Zusammenfassung', subtitle: 'Konfiguration prüfen und Speicherpool erstellen' },
];

interface StoragePoolsViewProps {
  state: NasState;
  onAddPool: (pool: StoragePool) => void;
  onTriggerScrub: (poolId: string) => void;
  onToggleCompression: (poolId: string, compression: StoragePool['compression']) => void;
  onUpdateZfsSpecialVdevs: (vdevs: ZfsSpecialVdev[]) => void;
  onUpdateMdRaidArrays: (arrays: MdRaidArray[]) => void;
  onUpdateMergerFsPools: (pools: MergerFsPool[]) => void;
  onUpdateSnapRaid: (cfg: SnapRaidConfig) => void;
  onUpdateIscsiTargets: (targets: IscsiTarget[]) => void;
  onUpdateZfsEncryptedDatasets: (datasets: ZfsEncryptedDataset[]) => void;
  onUpdateBitwardenCli: (cfg: BitwardenCliConfig) => void;
  onUpdateVeraCryptContainers: (containers: VeraCryptContainer[]) => void;
  onUpdateForeignMounts: (devices: ForeignMountDevice[]) => void;
  onCompleteImportJob: (job: ForeignImportJob, deviceId: string, unmountAfter: boolean) => void;
  onAddSmbShare: (share: SmbShare) => void;
  onNotify: (msg: string) => void;
  connectionMode?: LiveConnectionMode;
  adminToken?: string | null;
  onRequireAuth?: () => void;
  onRefreshLiveHost?: () => void;
  initialSubTab?: string | null;
}

function formatCapacityGb(gb: number): string {
  if (!Number.isFinite(gb) || gb <= 0) return '0 GB';
  if (gb < 1000) {
    return `${gb >= 100 ? Math.round(gb) : Number(gb.toFixed(1))} GB`;
  }
  return `${(gb / 1000).toFixed(2)} TB`;
}

export const StoragePoolsView: React.FC<StoragePoolsViewProps> = ({
  state,
  onAddPool,
  onTriggerScrub,
  onToggleCompression,
  onUpdateZfsSpecialVdevs,
  onUpdateMdRaidArrays,
  onUpdateMergerFsPools,
  onUpdateSnapRaid,
  onUpdateIscsiTargets,
  onUpdateZfsEncryptedDatasets,
  onUpdateBitwardenCli,
  onUpdateVeraCryptContainers,
  onUpdateForeignMounts,
  onCompleteImportJob,
  onAddSmbShare,
  onNotify,
  connectionMode = 'preview',
  adminToken = null,
  onRequireAuth,
  onRefreshLiveHost,
  initialSubTab = null,
}) => {
  const [sectionTab, setSectionTab] = useState<StorageSectionTab>(
    () => resolveStorageSubTab(initialSubTab) ?? 'pools'
  );
  const [treemapSubMode, setTreemapSubMode] = useState<'treemap' | 'analyzer'>(() =>
    initialSubTab === 'duplicate-analyzer' ? 'analyzer' : 'treemap'
  );
  const [zfsCryptSubMode, setZfsCryptSubMode] = useState<'tpm2' | 'bitwarden'>(() =>
    initialSubTab === 'zfs-encryption' ? 'bitwarden' : 'tpm2'
  );

  useEffect(() => {
    const resolved = resolveStorageSubTab(initialSubTab);
    if (resolved) {
      setSectionTab(resolved);
      if (initialSubTab === 'duplicate-analyzer') setTreemapSubMode('analyzer');
      if (initialSubTab === 'treemap') setTreemapSubMode('treemap');
      if (initialSubTab === 'zfs-encryption') setZfsCryptSubMode('bitwarden');
      if (initialSubTab === 'zfs-crypt') setZfsCryptSubMode('tpm2');
    }
  }, [initialSubTab]);

  const { isDailyMode, setExperienceMode } = useExperienceMode();
  const activeDomain = getDomainForTab(sectionTab);
  const dailyStorageTabs: StorageSectionTab[] = [
    'pools',
    'disk-replace',
    'treemap',
    'btrfs-assistant',
    'foreign-import',
  ];
  const visibleDailyStorageTabs: StorageSectionTab[] = dailyStorageTabs.includes(sectionTab)
    ? dailyStorageTabs
    : [...dailyStorageTabs, sectionTab];
  const hiddenStorageTabCount = Math.max(
    0,
    STORAGE_DOMAINS.reduce((acc, d) => acc + d.tabs.length, 0) - visibleDailyStorageTabs.length
  );
  const [topologyFocusPoolId, setTopologyFocusPoolId] = useState<string | null>(null);
  const [fsFilter, setFsFilter] = useState<'ALLE' | FilesystemType>('ALLE');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [poolWizardStep, setPoolWizardStep] = useState(0);
  const [showVdevModal, setShowVdevModal] = useState(false);
  const [showMdModal, setShowMdModal] = useState(false);

  // New Pool form (never hardcode phantom mock paths like /dev/sde)
  const [newName, setNewName] = useState('');
  const [newFs, setNewFs] = useState<FilesystemType>('Btrfs');
  const [newTopology, setNewTopology] = useState('Mirror (RAID1)');
  const [newCompression, setNewCompression] = useState<StoragePool['compression']>('zstd');
  const [selectedDiskPaths, setSelectedDiskPaths] = useState<string[]>([]);

  // New ZFS Special VDEV form
  const [vdevPool, setVdevPool] = useState(() => state.pools.find((p) => p.fsType === 'ZFS')?.name || state.pools[0]?.name || '');
  const [vdevType, setVdevType] = useState<ZfsSpecialVdev['vdevType']>('SLOG (ZIL)');
  const [vdevDevice, setVdevDevice] = useState('');
  const [vdevCapGb, setVdevCapGb] = useState(400);

  // New mdadm RAID form
  const [mdName, setMdName] = useState('data-raid5');
  const [mdLevel, setMdLevel] = useState<MdRaidArray['level']>('RAID5');
  const [mdFs, setMdFs] = useState<MdRaidArray['filesystem']>('XFS');
  const [mdDevices, setMdDevices] = useState('');

  const rootPoolDevices = new Set(
    state.pools
      .filter((p) => p.mountpoint === '/' || p.name === 'ARCTIS_ROOT')
      .flatMap((p) => p.devices)
  );
  const isBootDisk = (d: NasState['disks'][number]) =>
    Boolean(d.isBootDisk) ||
    rootPoolDevices.has(d.devicePath) ||
    d.poolName === 'ARCTIS_ROOT' ||
    d.poolName === 'System (/)';

  const freeDisks = state.disks.filter((d) => !isBootDisk(d) && (!d.poolName || d.poolName === 'Frei'));
  const nonBootAssignedDisks = state.disks.filter(
    (d) => !isBootDisk(d) && Boolean(d.poolName) && d.poolName !== 'Frei'
  );
  const filteredPools =
    fsFilter === 'ALLE' ? state.pools : state.pools.filter((p) => p.fsType === fsFilter);

  const getTopologyOptionsForFs = (fs: FilesystemType): string[] => {
    if (fs === 'Btrfs') {
      return [
        'Single Disk',
        'RAID0 (Stripe)',
        'RAID1 (Mirror)',
        'RAID1C3 (3-fach)',
        'RAID1C4 (4-fach)',
        'RAID10 (Stripe+Mirror)',
        'RAID5 (1 Parität · Metadaten RAID1C3)',
        'RAID6 (2 Paritäten · Metadaten RAID1C3)',
      ];
    }
    if (fs === 'XFS') {
      return [
        'Single Disk',
        'RAID0 (mdadm Stripe)',
        'RAID1 (mdadm Mirror)',
        'RAID5 (mdadm 1 Parität)',
        'RAID6 (mdadm 2 Paritäten)',
        'RAID10 (mdadm Stripe+Mirror)',
      ];
    }
    return [
      'Single Disk',
      'Mirror (RAID1)',
      'RAID10 (Striped Mirrors)',
      'RAIDZ1 (1 Parität)',
      'RAIDZ2 (2 Paritäten)',
      'RAIDZ3 (3 Paritäten)',
      'dRAID2 (Declustered)',
    ];
  };

  const openCreatePoolModal = () => {
    const availablePaths = freeDisks.map((d) => d.devicePath);
    setSelectedDiskPaths(availablePaths);
    const defaultTopo =
      newFs === 'XFS'
        ? 'Single Disk'
        : newFs === 'Btrfs'
        ? availablePaths.length >= 2
          ? 'RAID1 (Mirror)'
          : 'Single Disk'
        : availablePaths.length >= 2
        ? 'Mirror (RAID1)'
        : 'Single Disk';
    setNewTopology(defaultTopo);
    setShowCreateModal(true);
  };

  const handleCreate = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!newName.trim()) return;
    const cleanName = newName.trim().toLowerCase().replace(/[^a-z0-9-_]/g, '-');
    const validFreePaths = new Set(freeDisks.map((d) => d.devicePath));
    const chosenDisks = Array.from(new Set(selectedDiskPaths.filter((p) => validFreePaths.has(p))));
    if (chosenDisks.length === 0) {
      onNotify('Bitte mindestens ein freies, nicht zugewiesenes Laufwerk auswählen.');
      return;
    }
    const totalGb = chosenDisks.reduce((sum, path) => {
      const d = state.disks.find((disk) => disk.devicePath === path);
      return sum + (d ? d.capacityGb : 0);
    }, 0);

    const mountOptionsMap: Record<FilesystemType, string> = {
      ZFS: `xattr=sa,acltype=posixacl,compression=${newCompression}`,
      Btrfs: `noatime,compress=${newCompression === 'off' ? 'no' : newCompression},space_cache=v2`,
      XFS: 'noatime,nodiratime,inode64,reflink=1',
    };

    onAddPool({
      id: `pool-${Date.now()}`,
      name: cleanName,
      fsType: newFs,
      topology: newTopology,
      mountpoint: `/srv/${cleanName}`,
      status: 'ONLINE',
      totalGb,
      usedGb: 12,
      compression: newFs === 'XFS' ? 'off' : newCompression,
      dedup: false,
      atime: false,
      devices: chosenDisks,
      lastScrub: 'Gerade erstellt',
      readIops: 1200,
      writeIops: 840,
      arcHitRatio: newFs === 'ZFS' ? 94.0 : undefined,
      mountOptions: mountOptionsMap[newFs],
    });
    setNewName('');
    setShowCreateModal(false);
  };

  const handleAddVdev = (e: React.FormEvent) => {
    e.preventDefault();
    if (!vdevDevice.trim()) return;
    const next: ZfsSpecialVdev = {
      id: `zvdev-${Date.now()}`,
      poolName: vdevPool,
      vdevType,
      devices: vdevDevice.split(',').map((s) => s.trim()).filter(Boolean),
      status: vdevType === 'Hot Spare' ? 'AVAIL' : 'ONLINE',
      capacityGb: vdevCapGb,
      note:
        vdevType === 'SLOG (ZIL)'
          ? 'Separates Intent-Log für synchrone Schreibvorgänge'
          : vdevType === 'L2ARC (Cache)'
          ? 'Erweiterter Lese-Cache auf NVMe'
          : vdevType === 'Special Metadata'
          ? 'Metadaten & kleine Blöcke beschleunigt'
          : vdevType === 'dRAID'
          ? 'Verteilte Parität mit schnellem Declustered Rebuild'
          : 'Bereitschaftslaufwerk für sofortiges Resilvering',
    };
    onUpdateZfsSpecialVdevs([next, ...state.zfsSpecialVdevs]);
    setShowVdevModal(false);
    onNotify(`ZFS Sonder-VDEV (${vdevType}) zu Pool "${vdevPool}" hinzugefügt.`);
  };

  const handleAddMdRaid = (e: React.FormEvent) => {
    e.preventDefault();
    if (!mdName.trim()) return;
    const devs = mdDevices.split(',').map((s) => s.trim()).filter(Boolean);
    if (devs.length < 2) {
      onNotify('Bitte mindestens zwei freie Blockgeräte (kommagetrennt) für mdadm RAID angeben.');
      return;
    }
    const idx = state.mdRaidArrays.length;
    const next: MdRaidArray = {
      id: `md-${Date.now()}`,
      devicePath: `/dev/md${idx}`,
      name: mdName.trim(),
      level: mdLevel,
      devices: devs,
      filesystem: mdFs,
      mountpoint: `/srv/${mdName.trim()}`,
      state: 'clean',
      capacityGb: Math.max(2000, devs.length * 4000),
      chunkSizeKb: 512,
    };
    onUpdateMdRaidArrays([next, ...state.mdRaidArrays]);
    setShowMdModal(false);
    onNotify(`mdadm ${mdLevel} Array ${next.devicePath} (${mdFs}) angelegt.`);
  };

  const handleSnapRaidAction = (action: 'sync' | 'scrub') => {
    onUpdateSnapRaid({
      ...state.snapRaid,
      status: action === 'sync' ? 'Sync läuft' : 'Scrub läuft',
    });
    if (connectionMode === 'live-host') {
      return;
    }
    onNotify(action === 'sync' ? 'SnapRAID Paritäts-Sync gestartet...' : 'SnapRAID Bit-Rot Scrub gestartet...');
    window.setTimeout(() => {
      const nowStr = `Heute ${new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}`;
      onUpdateSnapRaid({
        ...state.snapRaid,
        status: 'Synchron',
        lastSync: action === 'sync' ? `${nowStr} (0 Fehler)` : state.snapRaid.lastSync,
        lastScrub: action === 'scrub' ? `${nowStr} (${state.snapRaid.scrubPercent}% geprüft, 0 Bit-Rot)` : state.snapRaid.lastScrub,
      });
    }, 1800);
  };

  return (
    <div className="space-y-6">
      {/* 2-stufige Storage-Navigation: Im Alltags-Modus schlank auf 5 Kern-Tabs fokussiert */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {!isDailyMode ? (
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-[#111111] rounded-lg border border-slate-200/70 dark:border-white/[0.08]">
              {STORAGE_DOMAINS.map((domain) => {
                const isActive = activeDomain === domain.id;
                return (
                  <button
                    key={domain.id}
                    type="button"
                    onClick={() => setSectionTab(domain.tabs[0])}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                      isActive
                        ? 'bg-[#0077e6] text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/[0.07]'
                    }`}
                  >
                    <span>{domain.label}</span>
                    <span className={`font-mono text-[10px] ${isActive ? 'text-white/80' : 'text-slate-400'}`}>
                      {domain.tabs.length}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Alltags-Ansicht · Kernfunktionen für Speicher &amp; Laufwerke
            </div>
          )}

          <div className="flex items-center gap-2">
            {sectionTab === 'pools' && (
              <button
                type="button"
                onClick={openCreatePoolModal}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                Pool / Volume erstellen
              </button>
            )}
            {sectionTab === 'zfs-vdevs' && (
              <button
                type="button"
                onClick={() => {
                  if (!vdevDevice && freeDisks[0]) setVdevDevice(freeDisks[0].devicePath);
                  setShowVdevModal(true);
                }}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                Sonder-VDEV hinzufügen
              </button>
            )}
            {sectionTab === 'mdraid' && (
              <button
                type="button"
                onClick={() => {
                  if (!mdDevices && freeDisks.length > 0) {
                    setMdDevices(freeDisks.map((d) => d.devicePath).join(', '));
                  }
                  setShowMdModal(true);
                }}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                mdadm RAID erstellen
              </button>
            )}
          </div>
        </div>

        {/* Fokus-Unterleiste */}
        <div className="flex flex-wrap items-center gap-1.5 pb-1 border-b border-slate-200 dark:border-white/[0.08]">
          {(isDailyMode
            ? visibleDailyStorageTabs
            : STORAGE_DOMAINS.find((d) => d.id === activeDomain)?.tabs ?? []
          ).map((tabId) => {
            const tabMeta: Record<StorageSectionTab, { label: string; icon?: React.ReactNode }> = {
              pools: { label: `ZFS, Btrfs & XFS (${state.pools.length})`, icon: <HardDrive className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" /> },
              'disk-replace': { label: 'Platte tauschen', icon: <RefreshCw className="w-3.5 h-3.5 text-amber-500" /> },
              'dataset-tuning': { label: 'ZFS & Sysctl-Tuning', icon: <Sliders className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> },
              'btrfs-assistant': { label: 'Btrfs Assistent & Diagnose', icon: <Wrench className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" /> },
              topology: { label: 'Topologie-Karte', icon: <GitFork className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" /> },
              'zfs-vdevs': { label: `ZFS Sonder-VDEVs (${state.zfsSpecialVdevs.length})`, icon: <Layers className="w-3.5 h-3.5 text-sky-500" /> },
              mdraid: { label: `Software-RAID / mdadm (${state.mdRaidArrays.length})`, icon: <Database className="w-3.5 h-3.5 text-slate-500" /> },
              mergerfs: { label: 'MergerFS & SnapRAID', icon: <Layers className="w-3.5 h-3.5 text-indigo-500" /> },
              'zfs-crypt': { label: `ZFS-Verschlüsselung & TPM2 (${state.zfsEncryptedDatasets.length})`, icon: <FileLock2 className="w-3.5 h-3.5 text-emerald-500" /> },
              veracrypt: { label: `VeraCrypt & Bitwarden (${state.veraCryptContainers.length})`, icon: <FileLock2 className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" /> },
              'worm-vault': { label: 'WORM / GoBD-Tresor', icon: <FileLock2 className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" /> },
              'bitrot-guard': { label: 'Bit-Rot-Wächter', icon: <ShieldCheck className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" /> },
              treemap: { label: 'Treemap & Duplikate', icon: <PieChart className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" /> },
              'storage-forecast': { label: 'Kapazitäts- & SSD-Prognose', icon: <TrendingUp className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> },
              'quotas-analyzer': { label: 'Aufräumhilfe & Limits', icon: <Sliders className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" /> },
              'family-budget': { label: 'Speicher-Budget', icon: <Users className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> },
              speedtest: { label: 'NAS- & LAN-Speedtest', icon: <Gauge className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> },
              'io-profiler': { label: 'Echtzeit-I/O-Profiler', icon: <Activity className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" /> },
              iscsi: { label: `iSCSI SAN / LUNs (${state.iscsiTargets.length})`, icon: <HardDrive className="w-3.5 h-3.5 text-sky-500" /> },
              'ssd-tiering': { label: 'SSD-Cache & Qtier', icon: <Zap className="w-3.5 h-3.5 text-amber-500" /> },
              'foreign-import': { label: `Fremd-Laufwerke RO (${state.foreignMounts.length})`, icon: <HardDrive className="w-3.5 h-3.5 text-slate-500" /> },
              'virtual-disks': { label: 'VHDX / VMDK Mounts' },
              'iso-mounts': { label: 'ISO / CUE / BIN Mounts' },
              usbip: { label: 'USB-over-IP', icon: <Usb className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" /> },
              'hybrid-mount': { label: 'Hybrid-Cloud Mount', icon: <Cloud className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" /> },
              'ilm-mover': { label: 'Cold-Data ILM', icon: <Archive className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" /> },
              'lto-ltfs': { label: 'LTO-Band & LTFS', icon: <Archive className="w-3.5 h-3.5 text-slate-500" /> },
            };
            const meta = tabMeta[tabId];
            const active = sectionTab === tabId;
            return (
              <button
                key={tabId}
                type="button"
                onClick={() => setSectionTab(tabId)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                  active
                    ? 'bg-white dark:bg-[#121212] text-slate-950 dark:text-white border border-slate-200 dark:border-white/[0.14] shadow-2xs font-semibold'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/[0.06] hover:text-slate-900 dark:hover:text-slate-200 border border-transparent'
                }`}
              >
                {meta.icon}
                <span>{meta.label}</span>
              </button>
            );
          })}
          {isDailyMode && hiddenStorageTabCount > 0 && (
            <button
              type="button"
              onClick={() => setExperienceMode('expert')}
              className="px-2.5 py-1.5 text-xs font-medium rounded-md border border-dashed border-slate-300 dark:border-white/[0.16] text-slate-600 dark:text-slate-300 hover:border-[#0067C0] hover:text-[#0067C0] dark:hover:text-[#4CC2FF] transition-colors whitespace-nowrap shrink-0"
            >
              + {hiddenStorageTabCount} Experten-Tabs
            </button>
          )}
        </div>
      </div>

      {/* TAB 0a0: GEFÜHRTER LAUFWERKSTAUSCH- & RESILVER-ASSISTENT (v2.81.0) */}
      {sectionTab === 'disk-replace' && (
        <DiskReplaceWizardPanel
          liveConnected={connectionMode === 'live-host'}
          liveAuthToken={adminToken}
          onAddLog={(_type, _src, msg) => onNotify(msg)}
        />
      )}

      {/* TAB 0a0b: ZFS-DATASET-, KERNEL-SYSCTL- & SMB-TUNING (v2.82.0) */}
      {sectionTab === 'dataset-tuning' && (
        <ZfsSysctlSmbTuningPanel
          liveConnected={connectionMode === 'live-host'}
          liveAuthToken={adminToken}
          onAddLog={(_type, _src, msg) => onNotify(msg)}
        />
      )}

      {/* TAB 0a1: KONSOLIDIERTE SPEICHERPLATZ-TREEMAP & DUPLIKAT-ANALYSE */}
      {sectionTab === 'treemap' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-[#111111] rounded-lg w-fit">
            <button
              type="button"
              onClick={() => setTreemapSubMode('treemap')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                treemapSubMode === 'treemap'
                  ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-white shadow-xs font-semibold'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Interaktive Treemap &amp; SHA-256 Duplikate
            </button>
            <button
              type="button"
              onClick={() => setTreemapSubMode('analyzer')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                treemapSubMode === 'analyzer'
                  ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-white shadow-xs font-semibold'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Freigaben-Speicheranalysator
            </button>
          </div>
          {treemapSubMode === 'treemap' ? (
            <LiveSpaceDedupePanel
              connectionMode={connectionMode}
              adminToken={adminToken}
              availableRoots={[
                ...state.smbShares.map((s) => s.path),
                ...state.pools.filter((p) => p.mountpoint && p.mountpoint !== '/').map((p) => p.mountpoint),
              ].filter((p, idx, arr) => Boolean(p) && arr.indexOf(p) === idx)}
              onRequireAuth={() => onRequireAuth?.()}
              onNotify={onNotify}
            />
          ) : (
            <StorageDuplicateAnalyzerPanel
              availableRoots={[
                ...state.smbShares.map((s) => ({ path: s.path, label: s.name })),
                ...state.pools.filter((p) => p.mountpoint && p.mountpoint !== '/').map((p) => ({ path: p.mountpoint, label: p.name })),
              ].filter((item, idx, arr) => item.path && arr.findIndex((x) => x.path === item.path) === idx)}
              connectionMode={connectionMode}
              adminToken={adminToken}
              onRequireAuth={() => onRequireAuth?.()}
              onNotify={onNotify}
            />
          )}
        </div>
      )}

      {/* TAB 0a2: KONSOLIDIERTE ZFS-VERSCHLÜSSELUNG (LIVE TPM2 + BITWARDEN KEYSTORE) */}
      {sectionTab === 'zfs-crypt' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-[#111111] rounded-lg w-fit">
            <button
              type="button"
              onClick={() => setZfsCryptSubMode('tpm2')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                zfsCryptSubMode === 'tpm2'
                  ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-white shadow-xs font-semibold'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Live ZFS-Crypt &amp; TPM2-Unlock
            </button>
            <button
              type="button"
              onClick={() => setZfsCryptSubMode('bitwarden')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                zfsCryptSubMode === 'bitwarden'
                  ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-white shadow-xs font-semibold'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Bitwarden / Vaultwarden Keystore ({state.zfsEncryptedDatasets.length})
            </button>
          </div>
          {zfsCryptSubMode === 'tpm2' ? (
            <ZfsEncryptionTpm2Panel
              liveConnected={connectionMode === 'live-host'}
              liveAuthToken={adminToken}
              onAddLog={(_type, _src, msg) => onNotify(msg)}
            />
          ) : connectionMode === 'live-host' ? (
            <LiveStorageSpecialtiesPanel
              connectionMode={connectionMode}
              authToken={adminToken}
              initialSection="bitwarden"
              onRequireAuth={onRequireAuth}
            />
          ) : (
            <ZfsEncryptionBitwardenPanel
              state={state}
              onUpdateBitwardenCli={onUpdateBitwardenCli}
              onUpdateEncryptedDatasets={onUpdateZfsEncryptedDatasets}
              onNotify={onNotify}
              connectionMode={connectionMode}
              adminToken={adminToken}
              onRequireAuth={onRequireAuth}
              onRefreshLiveHost={onRefreshLiveHost}
            />
          )}
        </div>
      )}

      {/* TAB 0b: SICHERER FIO-STORAGE-BENCHMARK, LIVE ZFS ARC-ANALYSE & SPEEDTEST */}
      {sectionTab === 'speedtest' && (
        <div className="space-y-6">
          <StorageBenchArcPanel
            connectionMode={connectionMode}
            adminToken={adminToken}
            onRequireAuth={onRequireAuth}
            onNotify={onNotify}
          />
          <SpeedtestPanel
            state={state}
            connectionMode={connectionMode}
            adminToken={adminToken}
            onRequireAuth={onRequireAuth}
            onNotify={onNotify}
          />
        </div>
      )}

      {/* TAB 0d: FAMILIEN-SPEICHERLIMITS & KONTINGENTE (SPEICHER-BUDGET) */}
      {sectionTab === 'family-budget' && (
        <FamilyBudgetPanel
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={onRequireAuth}
          onNotify={onNotify}
        />
      )}

      {/* TAB 0e: BIT-ROT-WÄCHTER & SELBSTHEILUNG (ARCHIV-PRÜFER) */}
      {sectionTab === 'bitrot-guard' && (
        <BitrotGuardPanel
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={onRequireAuth}
          onNotify={onNotify}
        />
      )}

      {/* TAB 0f: COLD-DATA-LIFECYCLE-MOVER (ILM) */}
      {sectionTab === 'ilm-mover' && (
        <ColdDataIlmPanel
          token={adminToken}
          poolMounts={state.pools
            .filter((p) => p.mountpoint && p.mountpoint !== '/')
            .map((p) => p.mountpoint)}
          onNotify={onNotify}
        />
      )}

      {/* TAB 0g: ECHTZEIT-I/O- & LATENZ-PROFILER + ZFS ARC-TUNER */}
      {sectionTab === 'io-profiler' && (
        <div className="space-y-6">
          <IoProcessSmbDetectivePanel
            connectionMode={connectionMode}
            adminToken={adminToken}
            onRequireAuth={onRequireAuth}
            onNotify={onNotify}
          />
          <StorageIoArcProfilerPanel
            connectionMode={connectionMode}
            adminToken={adminToken}
            onRequireAuth={onRequireAuth}
            onNotify={onNotify}
          />
          <IoLatencyProfilerPanel token={adminToken} />
        </div>
      )}

      {/* TAB 0h: WORM- & GoBD-COMPLIANCE-TRESOR */}
      {sectionTab === 'worm-vault' && (
        <WormCompliancePanel
          token={adminToken}
          connectionMode={connectionMode}
          onNotify={onNotify}
          onRequireAuth={onRequireAuth}
        />
      )}

      {/* TAB 0i: HYBRID-CLOUD-MOUNT-GATEWAY */}
      {sectionTab === 'hybrid-mount' && (
        <HybridCloudMountPanel
          token={adminToken}
          connectionMode={connectionMode}
          onNotify={onNotify}
          onRequireAuth={onRequireAuth}
        />
      )}

      {/* TAB 0j: KAPAZITÄTS- & SSD-LEBENSDAUER-PROGNOSE + RAID-PLANER */}
      {sectionTab === 'storage-forecast' && (
        <StorageForecastPanel
          token={adminToken}
          connectionMode={connectionMode}
          onNotify={onNotify}
          onRequireAuth={onRequireAuth}
        />
      )}

      {/* TAB 1: STANDARD POOLS */}
      {sectionTab === 'pools' && (
        <>
          <PreFlightGuardPanel
            connectionMode={connectionMode}
            adminToken={adminToken}
            hostname={state.hostname}
            defaultScope="storage"
            compact
            onRequireAuth={onRequireAuth}
            onNotify={onNotify}
            onRefreshLiveHost={onRefreshLiveHost}
          />

          <StorageLiveOpsPanel
            connectionMode={connectionMode}
            adminToken={adminToken}
            onRequireAuth={onRequireAuth}
            onNotify={onNotify}
          />

          <LiveZfsBtrfsPoolManagerPanel
            isLiveMode={connectionMode === 'live-host'}
            liveAuthToken={adminToken ?? null}
            onLog={onNotify}
          />

          <div className="flex items-center gap-1.5 text-xs">
            {(['ALLE', 'ZFS', 'Btrfs', 'XFS'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFsFilter(tab)}
                className={`px-3 py-1 rounded-md border transition-colors ${
                  fsFilter === tab
                    ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/10 dark:bg-[#4CC2FF]/15 text-[#0067C0] dark:text-[#4CC2FF] font-semibold'
                    : 'border-slate-200 dark:border-white/[0.09] text-slate-600 dark:text-slate-400'
                }`}
              >
                {tab === 'ALLE' ? 'Alle Dateisysteme' : tab}
              </button>
            ))}
          </div>

          {(fsFilter === 'ALLE' || fsFilter === 'ZFS') && (
            <>
              <ZfsArcL2arcMonitorWidget
                state={state}
                onOpenAddVdev={(poolName) => {
                  setVdevPool(poolName);
                  setVdevType('L2ARC (Cache)');
                  setShowVdevModal(true);
                }}
                onNotify={onNotify}
                connectionMode={connectionMode}
                adminToken={adminToken}
                onRequireAuth={onRequireAuth}
              />
              <StorageIoArcProfilerPanel
                connectionMode={connectionMode}
                adminToken={adminToken}
                onRequireAuth={onRequireAuth}
                onNotify={onNotify}
              />
            </>
          )}

          <div className="space-y-4">
            {filteredPools.map((pool) => {
              const pct = Math.min(100, Math.round((pool.usedGb / Math.max(1, pool.totalGb)) * 100));
              const statusStr = String(pool.status);
              const isScrubbing = statusStr === 'SCRUBBING';
              const isOnline = statusStr === 'ONLINE';
              const isCritical = statusStr === 'FAULTED' || statusStr === 'OFFLINE';

              const topBarGradient = isScrubbing
                ? 'from-[#0067C0] via-[#4CC2FF] to-cyan-400 animate-pulse'
                : isOnline
                ? 'from-emerald-500 via-teal-400 to-[#4CC2FF]'
                : isCritical
                ? 'from-rose-600 via-red-500 to-orange-500'
                : 'from-amber-500 via-orange-400 to-amber-300';

              const statusDotColor = isScrubbing
                ? 'bg-[#4CC2FF]'
                : isOnline
                ? 'bg-emerald-500'
                : isCritical
                ? 'bg-rose-500'
                : 'bg-amber-500';

              const statusTextClass = isScrubbing
                ? 'bg-gradient-to-r from-[#0067C0] to-cyan-500 dark:from-[#4CC2FF] dark:to-cyan-300 bg-clip-text text-transparent font-semibold'
                : isOnline
                ? 'bg-gradient-to-r from-emerald-600 to-teal-500 dark:from-emerald-400 dark:to-teal-300 bg-clip-text text-transparent font-semibold'
                : isCritical
                ? 'bg-gradient-to-r from-rose-600 to-red-500 dark:from-rose-400 dark:to-orange-400 bg-clip-text text-transparent font-semibold'
                : 'bg-gradient-to-r from-amber-600 to-orange-500 dark:from-amber-400 dark:to-orange-300 bg-clip-text text-transparent font-semibold';

              const capacityBarGradient =
                pct >= 92
                  ? 'from-rose-600 via-red-500 to-orange-500'
                  : pct >= 80
                  ? 'from-amber-500 via-orange-500 to-amber-400'
                  : isScrubbing
                  ? 'from-[#0067C0] via-[#4CC2FF] to-cyan-400'
                  : 'from-[#0067C0] via-sky-500 to-cyan-400 dark:from-[#0078D4] dark:via-[#4CC2FF] dark:to-cyan-300';

              return (
                <div
                  key={pool.id}
                  className={`relative overflow-hidden bg-white dark:bg-[#0A0A0A] rounded-xl p-6 border transition-all duration-300 ${
                    isScrubbing
                      ? 'border-[#0067C0]/55 dark:border-[#4CC2FF]/50 shadow-[0_0_24px_-8px_rgba(76,194,255,0.45)]'
                      : isCritical
                      ? 'border-rose-500/45 dark:border-rose-500/40'
                      : 'border-slate-200 dark:border-white/[0.09] hover:border-slate-300 dark:hover:border-white/[0.16]'
                  }`}
                >
                  {/* Top Gradient Health Indicator Bar */}
                  <div
                    className={`absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r ${topBarGradient}`}
                  />

                  {/* Subtle radial glow while actively scrubbing */}
                  {isScrubbing && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute -top-12 right-6 h-32 w-56 rounded-full bg-[#4CC2FF]/10 blur-2xl animate-pulse"
                    />
                  )}

                  <div className="relative flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2.5">
                        <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                          {pool.name}
                        </h3>
                        <span className="text-xs font-mono font-semibold text-[#0067C0] dark:text-[#4CC2FF]">
                          {pool.fsType}
                        </span>
                        <span className="text-slate-300 dark:text-slate-700">·</span>
                        <span className="inline-flex items-center gap-2 text-xs">
                          <span className="relative flex h-2.5 w-2.5">
                            {isScrubbing && (
                              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#4CC2FF] opacity-75" />
                            )}
                            <span
                              className={`relative inline-flex rounded-full h-2.5 w-2.5 ${statusDotColor} ${
                                isOnline ? 'shadow-[0_0_8px_rgba(16,185,129,0.55)]' : ''
                              }`}
                            />
                          </span>
                          <span className={statusTextClass}>{pool.status}</span>
                        </span>
                        {isScrubbing && (
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#0067C0] dark:text-[#4CC2FF] bg-gradient-to-r from-[#0067C0]/12 to-cyan-500/12 dark:from-[#4CC2FF]/15 dark:to-cyan-400/10 border border-[#0067C0]/25 dark:border-[#4CC2FF]/30 px-2.5 py-0.5 rounded-full animate-pulse">
                            Datenprüfung (Scrub) läuft
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono">
                        {pool.mountpoint} · {pool.topology} · Geräte: {pool.devices.join(', ')}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {pool.fsType !== 'XFS' && (
                        <select
                          aria-label={`Kompression für ${pool.name}`}
                          value={pool.compression}
                          onChange={(e) =>
                            onToggleCompression(pool.id, e.target.value as StoragePool['compression'])
                          }
                          className="px-3 py-1.5 text-xs font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-800 dark:text-slate-200"
                        >
                          <option value="zstd">Kompression: ZSTD</option>
                          <option value="lz4">Kompression: LZ4</option>
                          <option value="off">Kompression: Aus</option>
                        </select>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setTopologyFocusPoolId(pool.id);
                          setSectionTab('topology');
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.07] rounded-lg transition-colors whitespace-nowrap shrink-0"
                      >
                        <GitFork className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                        Topologie
                      </button>
                      <button
                        type="button"
                        onClick={() => onTriggerScrub(pool.id)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                          isScrubbing
                            ? 'border-[#0067C0]/45 dark:border-[#4CC2FF]/45 bg-[#0067C0]/10 dark:bg-[#4CC2FF]/15 text-[#0067C0] dark:text-[#4CC2FF]'
                            : 'border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.07]'
                        }`}
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${isScrubbing ? 'animate-spin text-[#0067C0] dark:text-[#4CC2FF]' : ''}`}
                        />
                        {isScrubbing
                          ? 'Scrub aktiv…'
                          : pool.fsType === 'XFS'
                          ? 'xfs_repair Prüfung'
                          : pool.fsType === 'Btrfs'
                          ? 'Btrfs Scrub & Balance'
                          : 'ZFS Scrub starten'}
                      </button>
                    </div>
                  </div>

                  <div className="relative mt-5">
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="text-slate-600 dark:text-slate-400">
                        Kapazitätsbelegung
                        {isScrubbing && (
                          <span className="ml-2 text-[#0067C0] dark:text-[#4CC2FF] font-medium">
                            · Prüfsummen werden verifiziert
                          </span>
                        )}
                      </span>
                      <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                        {formatCapacityGb(pool.usedGb)} belegt / {formatCapacityGb(pool.totalGb)} gesamt ({pct}%)
                      </span>
                    </div>
                    <div className="h-2.5 w-full bg-slate-100 dark:bg-[#141414] rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full bg-gradient-to-r ${capacityBarGradient} transition-all duration-500 ${
                          isScrubbing ? 'animate-pulse' : ''
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>

                  <div className="mt-5 pt-4 border-t border-slate-100 dark:border-white/[0.09] grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                    <div>
                      <div className="text-slate-500 dark:text-slate-400">Lese-/Schreib-IOPS</div>
                      <div className="mt-0.5 font-mono tabular-nums text-slate-900 dark:text-slate-100 font-medium">
                        {pool.readIops.toLocaleString('de-DE')} / {pool.writeIops.toLocaleString('de-DE')}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500 dark:text-slate-400">Letzte Integritätsprüfung</div>
                      <div className="mt-0.5 font-mono tabular-nums text-slate-900 dark:text-slate-100">
                        {pool.lastScrub}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500 dark:text-slate-400">
                        {pool.fsType === 'ZFS' ? 'ARC Cache Hit-Rate' : 'Dateisystem-Feature'}
                      </div>
                      <div className="mt-0.5 font-mono tabular-nums text-slate-900 dark:text-slate-100">
                        {pool.fsType === 'ZFS'
                          ? `${pool.arcHitRatio ?? 95.2}% · Dedup ${pool.dedup ? 'An' : 'Aus'}`
                          : pool.fsType === 'Btrfs'
                          ? 'CoW · Subvolumes · Checksums'
                          : 'Reflink CRC · AG Parallel I/O'}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500 dark:text-slate-400">Mount-Optionen</div>
                      <div className="mt-0.5 font-mono text-slate-700 dark:text-slate-300 truncate" title={pool.mountOptions}>
                        {pool.mountOptions}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <HardDrive className="w-5 h-5 text-slate-400 shrink-0" />
              <div>
                <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  Freie, nicht zugewiesene Laufwerke ({freeDisks.length})
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                  {freeDisks.length > 0
                    ? freeDisks.map((d) => `${d.devicePath} (${d.model} · ${formatCapacityGb(d.capacityGb)})`).join(' · ')
                    : 'Alle physischen Laufwerke sind aktuell aktiven Pools zugeordnet.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={openCreatePoolModal}
              disabled={freeDisks.length === 0}
              className="text-xs font-semibold text-[#0067C0] dark:text-[#4CC2FF] hover:underline whitespace-nowrap shrink-0 disabled:opacity-40 disabled:no-underline"
            >
              Als neuen Pool einbinden
            </button>
          </div>
        </>
      )}

      {/* TAB 1a: BTRFS SUBVOLUMES, RAID ASSISTANT & DIAGNOSTICS */}
      {sectionTab === 'btrfs-assistant' && (
        <BtrfsWizardDiagnosticsPanel
          state={state}
          onAddPool={(pool) => {
            onAddPool(pool);
            setSectionTab('pools');
          }}
          onTriggerScrub={onTriggerScrub}
          onNotify={onNotify}
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={onRequireAuth}
        />
      )}

      {/* TAB 1b: INTERACTIVE GRAPHICAL TOPOLOGY MAP */}
      {sectionTab === 'topology' && (
        <StorageTopologyMapPanel
          state={state}
          initialPoolId={topologyFocusPoolId}
          onTriggerScrub={onTriggerScrub}
          onOpenAddVdev={(poolName) => {
            setVdevPool(poolName);
            setShowVdevModal(true);
          }}
          onNotify={onNotify}
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={onRequireAuth}
        />
      )}

      {/* TAB 2: ZFS SPECIAL VDEVS */}
      {sectionTab === 'zfs-vdevs' &&
        (connectionMode === 'live-host' ? (
          <LiveStorageSpecialtiesPanel
            connectionMode={connectionMode}
            authToken={adminToken}
            initialSection="zfs-vdevs"
            onRequireAuth={onRequireAuth}
          />
        ) : (
        <div className="space-y-4">
          <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6">
            <div className="flex items-center gap-2 pb-4 border-b border-slate-100 dark:border-white/[0.09]">
              <Zap className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                  ZFS Sonder-VDEVs (SLOG · L2ARC · Special Metadata · Hot Spare · dRAID)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Beschleunigen synchrone NFS/ESXi-Schreibvorgänge, kleine Dateien und Metadaten-Lookups auf NVMe-Tiers.
                </p>
              </div>
            </div>

            <div className="mt-4 divide-y divide-slate-100 dark:divide-white/[0.07]">
              {state.zfsSpecialVdevs.map((v) => (
                <div key={v.id} className="py-3.5 flex flex-wrap items-center justify-between gap-4 text-xs">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold text-[#0067C0] dark:text-[#4CC2FF]">
                        {v.vdevType}
                      </span>
                      <span className="text-slate-400">→ Pool</span>
                      <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                        {v.poolName}
                      </span>
                      <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                        · {v.status}
                      </span>
                    </div>
                    <div className="mt-1 font-mono text-slate-600 dark:text-slate-300">
                      {v.devices.join(' + ')} ({v.capacityGb} GB)
                    </div>
                    <div className="mt-0.5 text-slate-500 dark:text-slate-400">{v.note}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onUpdateZfsSpecialVdevs(state.zfsSpecialVdevs.filter((item) => item.id !== v.id));
                      onNotify(`ZFS Sonder-VDEV ${v.vdevType} aus ${v.poolName} entfernt.`);
                    }}
                    className="p-1.5 text-slate-400 hover:text-red-500 rounded-md"
                    title="VDEV entfernen"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </section>
        </div>
      ))}

      {/* TAB 3: SOFTWARE-RAID (MDADM) */}
      {sectionTab === 'mdraid' &&
        (connectionMode === 'live-host' ? (
          <LiveStorageSpecialtiesPanel
            connectionMode={connectionMode}
            authToken={adminToken}
            initialSection="mdadm"
            onRequireAuth={onRequireAuth}
          />
        ) : (
        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 dark:border-white/[0.09] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Database className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                Linux Kernel Software-RAID (mdadm · /etc/mdadm.conf)
              </h2>
            </div>
            <span className="text-xs font-mono text-slate-500">mdmonitor.service</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-[#050505] text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-white/[0.09]">
                <tr>
                  <th className="py-2.5 px-6 font-medium">Array &amp; Mount</th>
                  <th className="py-2.5 px-4 font-medium">Level &amp; Dateisystem</th>
                  <th className="py-2.5 px-4 font-medium">Mitglieds-Laufwerke</th>
                  <th className="py-2.5 px-4 font-medium text-right">Kapazität</th>
                  <th className="py-2.5 px-6 font-medium text-right">Status &amp; Aktion</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/[0.07]">
                {state.mdRaidArrays.map((arr) => (
                  <tr key={arr.id} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.04]">
                    <td className="py-3 px-6">
                      <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                        {arr.devicePath} ({arr.name})
                      </div>
                      <div className="font-mono text-slate-500">{arr.mountpoint}</div>
                    </td>
                    <td className="py-3 px-4 font-mono">
                      <span className="font-semibold text-[#0067C0] dark:text-[#4CC2FF]">{arr.level}</span> · {arr.filesystem} ({arr.chunkSizeKb}K)
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-600 dark:text-slate-300">
                      {arr.devices.join(', ')}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">
                      {(arr.capacityGb / 1000).toFixed(1)} TB
                    </td>
                    <td className="py-3 px-6 text-right">
                      <div className="inline-flex items-center gap-3">
                        <span className="font-semibold text-emerald-700 dark:text-emerald-400">{arr.state}</span>
                        <button
                          type="button"
                          onClick={() => onNotify(`mdadm --action=check auf ${arr.devicePath} gestartet.`)}
                          className="px-2.5 py-1 border border-slate-200 dark:border-white/[0.14] rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.07]"
                        >
                          Prüfen
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}

      {/* TAB 4: MERGERFS & SNAPRAID */}
      {sectionTab === 'mergerfs' &&
        (connectionMode === 'live-host' ? (
          <LiveStorageSpecialtiesPanel
            connectionMode={connectionMode}
            authToken={adminToken}
            initialSection="mergerfs"
            onRequireAuth={onRequireAuth}
          />
        ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* MergerFS */}
          <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-white/[0.09]">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                  MergerFS Union-Pools (JBOD Pooling)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Fasst unterschiedlich große Laufwerke transparent unter einem Mountpoint zusammen.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  const idx = state.mergerFsPools.length + 1;
                  onUpdateMergerFsPools([
                    ...state.mergerFsPools,
                    {
                      id: `mfs-${Date.now()}`,
                      name: `archive-union-${idx}`,
                      mountpoint: `/srv/mergerfs/archive-${idx}`,
                      branches: ['/mnt/disk-cold-1', '/mnt/disk-cold-2'],
                      createPolicy: 'mfs',
                      minFreeSpaceGb: 100,
                      moveOnEnospc: true,
                      enabled: true,
                    },
                  ]);
                  onNotify(`MergerFS Pool archive-union-${idx} erstellt.`);
                }}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] rounded-lg"
              >
                + Pool
              </button>
            </div>

            <div className="space-y-3">
              {state.mergerFsPools.map((pool) => (
                <div
                  key={pool.id}
                  className="p-4 rounded-lg bg-slate-50 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.09] text-xs space-y-2.5"
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                        {pool.name}
                      </span>
                      <span className="ml-2 font-mono text-slate-500">→ {pool.mountpoint}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateMergerFsPools(
                          state.mergerFsPools.map((p) => (p.id === pool.id ? { ...p, enabled: !p.enabled } : p))
                        )
                      }
                      className={`font-semibold ${pool.enabled ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}`}
                    >
                      {pool.enabled ? 'Gemountet' : 'Ausgehängt'}
                    </button>
                  </div>
                  <div className="font-mono text-slate-600 dark:text-slate-300">
                    Zweige: {pool.branches.join(' : ')}
                  </div>
                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">Create-Policy</label>
                      <select
                        value={pool.createPolicy}
                        onChange={(e) =>
                          onUpdateMergerFsPools(
                            state.mergerFsPools.map((p) =>
                              p.id === pool.id
                                ? { ...p, createPolicy: e.target.value as MergerFsPool['createPolicy'] }
                                : p
                            )
                          )
                        }
                        className="w-full px-2.5 py-1.5 font-mono bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-md"
                      >
                        <option value="epmfs">epmfs (Existing Path, Most Free)</option>
                        <option value="mfs">mfs (Most Free Space)</option>
                        <option value="lfs">lfs (Least Free Space)</option>
                        <option value="ff">ff (First Found)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">Min. Freier Platz (GB)</label>
                      <input
                        type="number"
                        value={pool.minFreeSpaceGb}
                        onChange={(e) =>
                          onUpdateMergerFsPools(
                            state.mergerFsPools.map((p) =>
                              p.id === pool.id ? { ...p, minFreeSpaceGb: Number(e.target.value) } : p
                            )
                          )
                        }
                        className="w-full px-2.5 py-1.5 font-mono bg-white dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-md"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* SnapRAID */}
          <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-white/[0.09]">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                    SnapRAID Parität &amp; Bit-Rot-Schutz
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Snapshot-RAID für MergerFS-Arrays (bis zu 6 Paritätslaufwerke).
                  </p>
                </div>
              </div>
              <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                {state.snapRaid.status}
              </span>
            </div>

            <div className="space-y-2.5 text-xs">
              <div>
                <div className="text-slate-500 mb-1">Paritätsdateien ({state.snapRaid.parityDisks.length}-fach Schutz)</div>
                <div className="font-mono text-slate-800 dark:text-slate-200 bg-slate-50 dark:bg-[#050505] p-2.5 rounded-lg border border-slate-200 dark:border-white/[0.09]">
                  {state.snapRaid.parityDisks.join('\n')}
                </div>
              </div>
              <div>
                <div className="text-slate-500 mb-1">Geschützte Daten-Laufwerke</div>
                <div className="font-mono text-slate-700 dark:text-slate-300">
                  {state.snapRaid.dataDisks.map((d) => `${d.name}=${d.mountpoint}`).join(' · ')}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <div className="text-slate-500">Letzter Sync</div>
                  <div className="font-mono text-slate-800 dark:text-slate-200 mt-0.5">{state.snapRaid.lastSync}</div>
                </div>
                <div>
                  <div className="text-slate-500">Letzter Scrub</div>
                  <div className="font-mono text-slate-800 dark:text-slate-200 mt-0.5">{state.snapRaid.lastScrub}</div>
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-white/[0.09] flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => handleSnapRaidAction('sync')}
                className="flex-1 px-3 py-2 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] rounded-lg"
              >
                snapraid sync starten
              </button>
              <button
                type="button"
                onClick={() => handleSnapRaidAction('scrub')}
                className="flex-1 px-3 py-2 text-xs font-medium border border-slate-200 dark:border-white/[0.14] text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-white/[0.07] rounded-lg"
              >
                snapraid scrub ({state.snapRaid.scrubPercent}%)
              </button>
            </div>
          </section>
        </div>
      ))}

      {/* TAB 5: VERACRYPT + BITWARDEN CLI */}
      {sectionTab === 'veracrypt' && (
        <VeraCryptBitwardenPanel
          state={state}
          onUpdateBitwardenCli={onUpdateBitwardenCli}
          onUpdateVeraCryptContainers={onUpdateVeraCryptContainers}
          onAddSmbShare={onAddSmbShare}
          onNotify={onNotify}
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={onRequireAuth}
          onRefreshLiveHost={onRefreshLiveHost}
        />
      )}

      {/* TAB 6: FOREIGN FILESYSTEMS READ-ONLY MOUNT & IMPORT WIZARD */}
      {sectionTab === 'foreign-import' && (
        <ForeignMountImportPanel
          state={state}
          onUpdateForeignMounts={onUpdateForeignMounts}
          onCompleteImportJob={onCompleteImportJob}
          onNotify={onNotify}
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={onRequireAuth}
          onRefreshLiveHost={onRefreshLiveHost}
        />
      )}

      {/* TAB 6b: VHDX & VMDK READ-WRITE MOUNT (qemu-nbd) */}
      {sectionTab === 'virtual-disks' && (
        <VirtualDiskMountPanel
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={onRequireAuth}
          onNotify={onNotify}
        />
      )}

      {/* TAB 6c: ISO MOUNTS ALS LAUFWERK ODER ORDNER UNTERHALB EINES SHARES */}
      {sectionTab === 'iso-mounts' && (
        <IsoMountPanel
          state={state}
          onAddSmbShare={onAddSmbShare}
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={onRequireAuth}
          onNotify={onNotify}
        />
      )}

      {/* TAB 6d: SSD-CACHE & AUTO-TIERING (QNAP QTIER / SYNOLOGY SSD-CACHE) */}
      {sectionTab === 'ssd-tiering' && (
        <SsdCacheTieringPanel
          state={state}
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={onRequireAuth}
          onNotify={onNotify}
        />
      )}

      {/* TAB 6e: LTO-BAND & LTFS-ARCHIV-MANAGER */}
      {sectionTab === 'lto-ltfs' && (
        <LtoLtfsArchivePanel
          state={state}
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={onRequireAuth}
          onNotify={onNotify}
        />
      )}


      {/* TAB 8: iSCSI TARGET / SAN LUN MANAGER (targetcli-fb + Optical/SAS-LTO PSCSI) */}
      {sectionTab === 'iscsi' && (
        <IscsiTargetPanel
          state={state}
          onUpdateTargets={onUpdateIscsiTargets}
          onNotify={onNotify}
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={onRequireAuth}
        />
      )}

      {/* TAB 8b: USB-OVER-IP (usbip / usbipd) */}
      {sectionTab === 'usbip' && (
        <UsbIpPanel
          onNotify={onNotify}
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={onRequireAuth}
          hostIpFallback={state.networkInterfaces[0]?.ipv4?.split('/')[0] || '10.11.0.212'}
        />
      )}

      {/* TAB 9: STORAGE QUOTAS & SPACE ANALYZER */}
      {sectionTab === 'quotas-analyzer' && (
        <StorageQuotaAnalyzerPanel
          state={state}
          onNotify={onNotify}
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={onRequireAuth}
        />
      )}

      {/* DSM / QNAP Style Wizard: Create Pool */}
      {showCreateModal && (() => {
        const chosenFreeDisks = freeDisks.filter((d) => selectedDiskPaths.includes(d.devicePath));
        const totalSelectedGb = chosenFreeDisks.reduce((sum, d) => sum + d.capacityGb, 0);
        const canProceedPoolStep =
          poolWizardStep === 0
            ? newName.trim().length > 0
            : poolWizardStep === 1
            ? chosenFreeDisks.length > 0
            : newName.trim().length > 0 && chosenFreeDisks.length > 0;

        return (
          <DsmQnapWizard
            variant="modal"
            title="Speicherpool-Erstellungsassistent"
            subtitle="Führt schrittweise durch Dateisystem-Wahl, Laufwerkszuweisung, RAID-Topologie und Kompression."
            icon={<Layers className="w-5 h-5" />}
            steps={CREATE_POOL_WIZARD_STEPS}
            currentStep={poolWizardStep}
            onStepChange={setPoolWizardStep}
            canProceed={canProceedPoolStep}
            submitLabel="Speicherpool anlegen"
            onClose={() => {
              setShowCreateModal(false);
              setPoolWizardStep(0);
            }}
            onSubmit={() => {
              handleCreate();
              setPoolWizardStep(0);
            }}
            footerHint={
              <span>
                Gewählte Laufwerke: <strong className="font-mono">{chosenFreeDisks.length}</strong> ({formatCapacityGb(totalSelectedGb)})
              </span>
            }
          >
            {poolWizardStep === 0 && (
              <div className="space-y-4 text-xs">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Pool-Name
                  </label>
                  <input
                    type="text"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="z. B. tank-data oder archive-cold"
                    className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Dateisystem auswählen
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {(
                      [
                        {
                          id: 'ZFS' as FilesystemType,
                          title: 'OpenZFS (DKMS)',
                          desc: 'RAIDZ, ARC/L2ARC, Snapshots, Replikation & Prüfsummen',
                        },
                        {
                          id: 'Btrfs' as FilesystemType,
                          title: 'Btrfs (CoW)',
                          desc: 'Subvolumes, Snapper, flexibles RAID1 & ZSTD',
                        },
                        {
                          id: 'XFS' as FilesystemType,
                          title: 'XFS (High-Throughput)',
                          desc: 'Hoher linearer Durchsatz + Reflink-Klone',
                        },
                      ]
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setNewFs(opt.id);
                          const nextOpts = getTopologyOptionsForFs(opt.id);
                          const preferred =
                            opt.id === 'XFS'
                              ? 'Single Disk'
                              : opt.id === 'Btrfs'
                              ? selectedDiskPaths.length >= 2
                                ? 'RAID1 (Mirror)'
                                : 'Single Disk'
                              : selectedDiskPaths.length >= 2
                              ? 'Mirror (RAID1)'
                              : 'Single Disk';
                          setNewTopology(nextOpts.includes(preferred) ? preferred : nextOpts[0]);
                        }}
                        className={`p-3.5 rounded-xl border text-left transition-colors ${
                          newFs === opt.id
                            ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/8 dark:bg-[#4CC2FF]/12'
                            : 'border-slate-200 dark:border-white/[0.09] hover:bg-slate-50 dark:hover:bg-white/[0.03]'
                        }`}
                      >
                        <div className="font-semibold text-slate-900 dark:text-white">{opt.title}</div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">{opt.desc}</p>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {poolWizardStep === 1 && (
              <div className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                  <span>Verfügbare Datenlaufwerke (System-/Boot-Laufwerk geschützt &amp; ausgeblendet)</span>
                  <span className="font-mono tabular-nums">
                    {chosenFreeDisks.length} ausgewählt
                  </span>
                </div>
                <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
                  {[...freeDisks, ...nonBootAssignedDisks].length === 0 ? (
                    <div className="px-3 py-4 text-center text-slate-500 dark:text-slate-400 rounded-lg border border-dashed border-slate-200 dark:border-white/[0.12]">
                      Keine freien Datenlaufwerke verfügbar (System-/Boot-Laufwerk ist geschützt).
                    </div>
                  ) : (
                    [...freeDisks, ...nonBootAssignedDisks].map((disk) => {
                      const isAssigned = Boolean(disk.poolName) && disk.poolName !== 'Frei';
                      const checked = !isAssigned && selectedDiskPaths.includes(disk.devicePath);
                      return (
                        <button
                          key={disk.id}
                          type="button"
                          disabled={isAssigned}
                          onClick={() =>
                            setSelectedDiskPaths((prev) =>
                              checked ? prev.filter((p) => p !== disk.devicePath) : [...prev, disk.devicePath]
                            )
                          }
                          className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg border text-left transition-colors ${
                            isAssigned
                              ? 'border-slate-200/70 dark:border-white/[0.06] bg-slate-50/70 dark:bg-white/[0.02] text-slate-400 dark:text-slate-500 cursor-not-allowed'
                              : checked
                              ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/8 dark:bg-[#4CC2FF]/12 text-slate-900 dark:text-slate-100'
                              : 'border-slate-200 dark:border-white/[0.09] text-slate-600 dark:text-slate-400 hover:border-slate-300 dark:hover:border-white/[0.2]'
                          }`}
                        >
                          <span className="font-mono truncate pr-2">
                            {disk.devicePath} — {disk.model}
                            {isAssigned ? ` (Belegt: ${disk.poolName})` : ''}
                          </span>
                          <span className="flex items-center gap-2 font-mono tabular-nums shrink-0">
                            {formatCapacityGb(disk.capacityGb)}
                            {checked && <Check className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {poolWizardStep === 2 && (
              <div className="space-y-4 text-xs">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    RAID-Topologie für {newFs}
                  </label>
                  <select
                    value={newTopology}
                    onChange={(e) => setNewTopology(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  >
                    {getTopologyOptionsForFs(newFs).map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
                {newFs !== 'XFS' && (
                  <div>
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Inline-Kompression
                    </label>
                    <div className="flex items-center gap-2">
                      {(['zstd', 'lz4', 'off'] as const).map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setNewCompression(c)}
                          className={`px-3.5 py-2 text-xs font-mono rounded-lg border ${
                            newCompression === c
                              ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/10 dark:bg-[#4CC2FF]/15 text-[#0067C0] dark:text-[#4CC2FF] font-semibold'
                              : 'border-slate-200 dark:border-white/[0.14] text-slate-500'
                          }`}
                        >
                          {c.toUpperCase()}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {poolWizardStep === 3 && (
              <div className="space-y-3 text-xs">
                <WizardSummaryGrid
                  title="Zusammenfassung — Neuer Speicherpool"
                  items={[
                    { label: 'Pool-Name', value: newName.trim(), mono: true },
                    { label: 'Dateisystem', value: newFs },
                    { label: 'RAID-Topologie', value: newTopology },
                    {
                      label: 'Kompression',
                      value: newFs === 'XFS' ? 'Nicht unterstützt (XFS)' : newCompression.toUpperCase(),
                      mono: true,
                    },
                    {
                      label: 'Zugewiesene Laufwerke',
                      value: chosenFreeDisks.map((d) => `${d.devicePath} (${formatCapacityGb(d.capacityGb)})`).join(', '),
                      mono: true,
                    },
                  ]}
                />
                <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/25 border border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-300">
                  Hinweis: Auf den ausgewählten Datenlaufwerken wird ein neues {newFs}-Dateisystem angelegt. Das System-/Boot-Laufwerk bleibt unangetastet.
                </div>
              </div>
            )}
          </DsmQnapWizard>
        );
      })()}

      {/* Modal: Add ZFS Special VDEV */}
      {showVdevModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl max-w-md w-full p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-white/[0.09]">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                ZFS Sonder-VDEV hinzufügen
              </h3>
              <button type="button" onClick={() => setShowVdevModal(false)} className="p-1 text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAddVdev} className="mt-4 space-y-3.5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-500 mb-1">Ziel-Pool</label>
                  <input
                    type="text"
                    value={vdevPool}
                    onChange={(e) => setVdevPool(e.target.value)}
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">VDEV-Klasse</label>
                  <select
                    value={vdevType}
                    onChange={(e) => setVdevType(e.target.value as ZfsSpecialVdev['vdevType'])}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  >
                    <option value="SLOG (ZIL)">SLOG (ZIL Write Log)</option>
                    <option value="L2ARC (Cache)">L2ARC (Read Cache)</option>
                    <option value="Special Metadata">Special Metadata VDEV</option>
                    <option value="Hot Spare">Hot Spare</option>
                    <option value="dRAID">dRAID Spare/Data</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Gerät(e) (kommagetrennt)</label>
                <input
                  type="text"
                  required
                  value={vdevDevice}
                  onChange={(e) => setVdevDevice(e.target.value)}
                  className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Kapazität (GB)</label>
                <input
                  type="number"
                  value={vdevCapGb}
                  onChange={(e) => setVdevCapGb(Number(e.target.value))}
                  className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button type="button" onClick={() => setShowVdevModal(false)} className="px-4 py-2 text-slate-500">Abbrechen</button>
                <button type="submit" className="px-4 py-2 font-semibold text-white bg-[#0067C0] dark:bg-[#0078D4] rounded-lg">
                  zpool add ausführen
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Create mdadm RAID */}
      {showMdModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl max-w-md w-full p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-white/[0.09]">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                Neues Software-RAID (mdadm) erstellen
              </h3>
              <button type="button" onClick={() => setShowMdModal(false)} className="p-1 text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAddMdRaid} className="mt-4 space-y-3.5 text-xs">
              <div>
                <label className="block text-slate-500 mb-1">Array-Name</label>
                <input
                  type="text"
                  required
                  value={mdName}
                  onChange={(e) => setMdName(e.target.value)}
                  className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-500 mb-1">RAID-Level</label>
                  <select
                    value={mdLevel}
                    onChange={(e) => setMdLevel(e.target.value as MdRaidArray['level'])}
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  >
                    <option value="RAID0">RAID 0 (Stripe)</option>
                    <option value="RAID1">RAID 1 (Mirror)</option>
                    <option value="RAID5">RAID 5 (1 Parität)</option>
                    <option value="RAID6">RAID 6 (2 Paritäten)</option>
                    <option value="RAID10">RAID 10</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Dateisystem</label>
                  <select
                    value={mdFs}
                    onChange={(e) => setMdFs(e.target.value as MdRaidArray['filesystem'])}
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  >
                    <option value="XFS">XFS</option>
                    <option value="ext4">ext4</option>
                    <option value="Btrfs">Btrfs</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Partitionen (kommagetrennt)</label>
                <input
                  type="text"
                  required
                  value={mdDevices}
                  onChange={(e) => setMdDevices(e.target.value)}
                  className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button type="button" onClick={() => setShowMdModal(false)} className="px-4 py-2 text-slate-500">Abbrechen</button>
                <button type="submit" className="px-4 py-2 font-semibold text-white bg-[#0067C0] dark:bg-[#0078D4] rounded-lg">
                  mdadm --create
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
