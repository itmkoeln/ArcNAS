import React, { useEffect, useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import {
  Layers,
  Wrench,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Copy,
  Check,
  Download,
  Plus,
  Trash2,
  Play,
  RefreshCw,
  HardDrive,
  ShieldCheck,
  Terminal,
  ChevronRight,
  ChevronLeft,
  Sliders,
  LifeBuoy,
  Sparkles,
  Cpu,
  Gauge,
} from 'lucide-react';
import { NasState, StoragePool } from '../../types/nas';
import {
  BTRFS_RAID_PROFILES,
  BTRFS_SUBVOLUME_PRESETS,
  BtrfsPresetKey,
  BtrfsRaidProfile,
  BtrfsSubvolumeSpec,
  BtrfsWizardConfig,
  BtrfsWorkloadProfile,
  calculateBtrfsDetailedCapacity,
  computeOptimalBtrfsMountOptions,
  detectBtrfsMediaClass,
  evaluateBtrfsDiagnostics,
  generateBtrfsEmergencyRecoveryCommands,
  generateBtrfsFstabSnippet,
  generateBtrfsRepairScript,
  generateBtrfsWizardScript,
} from '../../utils/btrfsGenerators';
import {
  executeHostAction,
  LiveBtrfsDiagnosticsResult,
  LiveConnectionMode,
} from '../../utils/liveHostClient';

interface BtrfsWizardDiagnosticsPanelProps {
  state: NasState;
  onAddPool: (pool: StoragePool) => void;
  onTriggerScrub: (poolId: string) => void;
  onNotify: (msg: string) => void;
  connectionMode?: LiveConnectionMode;
  adminToken?: string | null;
  onRequireAuth?: () => void;
  initialViewMode?: 'guided' | 'expert';
}

const BTRFS_EXPERT_CHECKLIST = [
  'Metadaten auf produktiven Multi-Disk-Pools stets mindestens mit RAID1 (ab 3 Disks RAID1C3) betreiben — niemals RAID0 für Metadaten.',
  'Für VM-Images (qcow2/raw) und Datenbanken auf Btrfs frühzeitig NoCoW (chattr +C) im leeren Zielordner setzen, um Fragmentierung zu vermeiden.',
  'Vor jedem btrfs balance zuerst einen btrfs scrub durchführen, damit defekte Blöcke nicht unbemerkt umgeschrieben werden.',
  'Balance immer gezielt mit Filtern (-dusage=50 -musage=25) starten, statt einen vollen Pool ungefiltert neu zu schreiben.',
  'Nach jedem Laufwerkstausch oder Stromausfall btrfs device stats prüfen — alle Fehlerzähler sollten dauerhaft auf 0 stehen.',
];

const BTRFS_EXPERT_CLI = [
  {
    id: 'btrfs-scrub',
    label: 'Integritäts-Scrub mit Fortschritt starten',
    cmd: 'sudo btrfs scrub start -B -d /mnt/btrfs',
  },
  {
    id: 'btrfs-balance',
    label: 'Schonendes Chunk-Balance (-dusage=50 -musage=25)',
    cmd: 'sudo btrfs balance start -dusage=50 -musage=25 /mnt/btrfs',
  },
  {
    id: 'btrfs-dev-stats',
    label: 'Geräte-I/O- & Prüfsummen-Fehlerzähler auslesen',
    cmd: 'sudo btrfs device stats /mnt/btrfs',
  },
  {
    id: 'btrfs-subvol',
    label: 'Subvolume- & Snapshot-Baum inkl. UUID anzeigen',
    cmd: 'sudo btrfs subvolume list -p -u /mnt/btrfs',
  },
];

type PanelMode = 'wizard' | 'diagnostics';
type WizardStep = 1 | 2 | 3 | 4;

const PRIMARY_GRAPHICAL_RAIDS: Array<{
  id: 'raid0' | 'raid1' | 'raid10';
  title: string;
  subtitle: string;
  minDisks: number;
  highlight: string;
}> = [
  {
    id: 'raid0',
    title: 'RAID 0 · Striping',
    subtitle: 'Max. Durchsatz · 100% Netto',
    minDisks: 2,
    highlight: '0 Ausfälle (Scratch / Cache)',
  },
  {
    id: 'raid1',
    title: 'RAID 1 · Spiegelung',
    subtitle: 'Produktiv-Empfehlung · 50% Netto',
    minDisks: 2,
    highlight: '1 Disk Ausfall · Mischgrößen',
  },
  {
    id: 'raid10',
    title: 'RAID 10 · Stripe + Mirror',
    subtitle: 'Hohe IOPS + Schutz · 50% Netto',
    minDisks: 4,
    highlight: '1–2 Disks · ab 4 Laufwerken',
  },
];

const WORKLOAD_PROFILES: Array<{
  id: BtrfsWorkloadProfile;
  label: string;
  hint: string;
}> = [
  { id: 'nas-general', label: 'NAS Allgemein (SMB/NFS)', hint: 'Ausgewogene Kompression & Latenz' },
  { id: 'k3s-docker', label: 'K3s & Docker Container', hint: 'zstd:1 + commit=60 + NoCoW' },
  { id: 'vm-databases', label: 'VM-Images & Datenbanken', hint: 'lz4 + NoCoW (chattr +C)' },
  { id: 'archive-backup', label: 'Archiv & Backup', hint: 'zstd:6 max. Platzersparnis' },
];

const RaidBlockDiagram: React.FC<{ profile: 'raid0' | 'raid1' | 'raid10'; active: boolean }> = ({
  profile,
  active,
}) => {
  const diskStroke = active ? '#0078D4' : '#64748B';
  if (profile === 'raid0') {
    return (
      <svg viewBox="0 0 180 62" className="w-full h-14" aria-hidden="true">
        {[
          { x: 10, label: 'Disk 1', b1: 'A1', b2: 'B1' },
          { x: 96, label: 'Disk 2', b1: 'A2', b2: 'B2' },
        ].map((d) => (
          <g key={d.label} transform={`translate(${d.x}, 4)`}>
            <rect
              x="0"
              y="0"
              width="74"
              height="52"
              rx="6"
              fill="none"
              stroke={diskStroke}
              strokeOpacity={active ? 0.85 : 0.4}
              strokeWidth="1.2"
            />
            <text
              x="37"
              y="12"
              textAnchor="middle"
              className="fill-slate-500 dark:fill-slate-400"
              fontSize="8.5"
              fontFamily="ui-monospace, monospace"
            >
              {d.label}
            </text>
            <rect x="6" y="17" width="62" height="13" rx="3" fill="#0078D4" fillOpacity="0.88" />
            <text
              x="37"
              y="26.5"
              textAnchor="middle"
              fill="#FFFFFF"
              fontSize="8.5"
              fontWeight="600"
              fontFamily="ui-monospace, monospace"
            >
              {d.b1} (Stripe)
            </text>
            <rect x="6" y="34" width="62" height="13" rx="3" fill="#0EA5E9" fillOpacity="0.82" />
            <text
              x="37"
              y="43.5"
              textAnchor="middle"
              fill="#FFFFFF"
              fontSize="8.5"
              fontWeight="600"
              fontFamily="ui-monospace, monospace"
            >
              {d.b2} (Stripe)
            </text>
          </g>
        ))}
      </svg>
    );
  }

  if (profile === 'raid1') {
    return (
      <svg viewBox="0 0 180 62" className="w-full h-14" aria-hidden="true">
        {[
          { x: 10, label: 'Disk 1', fill1: '#0078D4', fill2: '#0078D4', tag: 'Daten' },
          { x: 96, label: 'Disk 2', fill1: '#10B981', fill2: '#10B981', tag: 'Kopie' },
        ].map((d) => (
          <g key={d.label} transform={`translate(${d.x}, 4)`}>
            <rect
              x="0"
              y="0"
              width="74"
              height="52"
              rx="6"
              fill="none"
              stroke={diskStroke}
              strokeOpacity={active ? 0.85 : 0.4}
              strokeWidth="1.2"
            />
            <text
              x="37"
              y="12"
              textAnchor="middle"
              className="fill-slate-500 dark:fill-slate-400"
              fontSize="8.5"
              fontFamily="ui-monospace, monospace"
            >
              {d.label}
            </text>
            <rect x="6" y="17" width="62" height="13" rx="3" fill={d.fill1} fillOpacity="0.88" />
            <text
              x="37"
              y="26.5"
              textAnchor="middle"
              fill="#FFFFFF"
              fontSize="8.5"
              fontWeight="600"
              fontFamily="ui-monospace, monospace"
            >
              A1 · {d.tag}
            </text>
            <rect x="6" y="34" width="62" height="13" rx="3" fill={d.fill2} fillOpacity="0.72" />
            <text
              x="37"
              y="43.5"
              textAnchor="middle"
              fill="#FFFFFF"
              fontSize="8.5"
              fontWeight="600"
              fontFamily="ui-monospace, monospace"
            >
              A2 · {d.tag}
            </text>
          </g>
        ))}
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 180 62" className="w-full h-14" aria-hidden="true">
      {[
        { x: 4, label: 'D1', b1: 'A1', b2: 'B1', fill: '#0078D4' },
        { x: 48, label: 'D2', b1: 'A1', b2: 'B1', fill: '#10B981' },
        { x: 92, label: 'D3', b1: 'A2', b2: 'B2', fill: '#0078D4' },
        { x: 136, label: 'D4', b1: 'A2', b2: 'B2', fill: '#10B981' },
      ].map((d) => (
        <g key={d.label} transform={`translate(${d.x}, 4)`}>
          <rect
            x="0"
            y="0"
            width="40"
            height="52"
            rx="5"
            fill="none"
            stroke={diskStroke}
            strokeOpacity={active ? 0.85 : 0.4}
            strokeWidth="1.1"
          />
          <text
            x="20"
            y="12"
            textAnchor="middle"
            className="fill-slate-500 dark:fill-slate-400"
            fontSize="8"
            fontFamily="ui-monospace, monospace"
          >
            {d.label}
          </text>
          <rect x="4" y="17" width="32" height="13" rx="2.5" fill={d.fill} fillOpacity="0.88" />
          <text
            x="20"
            y="26.5"
            textAnchor="middle"
            fill="#FFFFFF"
            fontSize="8.5"
            fontWeight="600"
            fontFamily="ui-monospace, monospace"
          >
            {d.b1}
          </text>
          <rect x="4" y="34" width="32" height="13" rx="2.5" fill={d.fill} fillOpacity="0.68" />
          <text
            x="20"
            y="43.5"
            textAnchor="middle"
            fill="#FFFFFF"
            fontSize="8.5"
            fontWeight="600"
            fontFamily="ui-monospace, monospace"
          >
            {d.b2}
          </text>
        </g>
      ))}
    </svg>
  );
};

interface CompareTooltipProps {
  active?: boolean;
  payload?: Array<{ name?: string; value?: number; color?: string }>;
  label?: string;
}

const CapacityCompareTooltip: React.FC<CompareTooltipProps> = ({ active, payload, label }) => {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="bg-white/98 dark:bg-[#0D0D0D]/98 border border-slate-200 dark:border-white/[0.15] rounded-lg px-3 py-2 shadow-xl text-[11px] font-mono min-w-[185px]">
      <div className="font-semibold text-slate-900 dark:text-white pb-1 mb-1 border-b border-slate-100 dark:border-white/[0.08]">
        {label}
      </div>
      <div className="space-y-1">
        {payload.map((entry, idx) => (
          <div key={`${entry.name}-${idx}`} className="flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
              <span
                className="w-2 h-2 rounded-xs shrink-0"
                style={{ backgroundColor: entry.color }}
              />
              {entry.name}
            </span>
            <span className="font-semibold tabular-nums text-slate-900 dark:text-white">
              {Number(entry.value ?? 0).toFixed(2)} TB
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};

export const BtrfsWizardDiagnosticsPanel: React.FC<BtrfsWizardDiagnosticsPanelProps> = ({
  state,
  onAddPool,
  onTriggerScrub,
  onNotify,
  connectionMode = 'preview',
  adminToken = null,
  onRequireAuth,
  initialViewMode = 'guided',
}) => {
  const isLiveHost = connectionMode === 'live-host';
  const btrfsPools = useMemo(
    () => state.pools.filter((p) => p.fsType === 'Btrfs'),
    [state.pools]
  );

  const [viewMode, setViewMode] = useState<'guided' | 'expert'>(initialViewMode);
  const [mode, setMode] = useState<PanelMode>('wizard');
  const [wizardStep, setWizardStep] = useState<WizardStep>(1);

  const rootPoolDevices = useMemo(
    () =>
      new Set(
        state.pools
          .filter((p) => p.mountpoint === '/' || p.name === 'ARCTIS_ROOT')
          .flatMap((p) => p.devices)
      ),
    [state.pools]
  );
  const selectableDisks = useMemo(
    () =>
      state.disks.filter(
        (d) =>
          !d.isBootDisk &&
          !rootPoolDevices.has(d.devicePath) &&
          d.poolName !== 'ARCTIS_ROOT' &&
          d.poolName !== 'System (/)'
      ),
    [state.disks, rootPoolDevices]
  );

  // Wizard State
  const [poolLabel, setPoolLabel] = useState<string>('arctis-btrfs');
  const [baseMountpoint, setBaseMountpoint] = useState<string>('/srv/arctis-btrfs');
  const [selectedDevices, setSelectedDevices] = useState<string[]>(() => {
    const nonBoot = state.disks.filter(
      (d) => !d.isBootDisk && d.poolName !== 'ARCTIS_ROOT' && d.poolName !== 'System (/)'
    );
    const free = nonBoot.filter((d) => !d.poolName || d.poolName === 'Frei').slice(0, 2);
    if (free.length > 0) return free.map((d) => d.devicePath);
    return nonBoot.slice(0, Math.min(2, nonBoot.length)).map((d) => d.devicePath);
  });
  const [customDeviceInput, setCustomDeviceInput] = useState<string>('');
  const [dataProfile, setDataProfile] = useState<BtrfsRaidProfile>('raid1');
  const [metadataProfile, setMetadataProfile] = useState<BtrfsRaidProfile>('raid1');
  const [activePreset, setActivePreset] = useState<BtrfsPresetKey>('arctis-root-k3s');
  const [subvolumes, setSubvolumes] = useState<BtrfsSubvolumeSpec[]>(
    BTRFS_SUBVOLUME_PRESETS['arctis-root-k3s'].subvolumes
  );
  const [newSubvolName, setNewSubvolName] = useState<string>('@custom');
  const [newSubvolMount, setNewSubvolMount] = useState<string>('/srv/custom');
  const [newSubvolNocow, setNewSubvolNocow] = useState<boolean>(false);

  // Interactive Capacity Simulator Mode (Real NAS Disks vs What-If Sliders)
  const [calcSource, setCalcSource] = useState<'nas-disks' | 'simulator'>('nas-disks');
  const [simDiskCount, setSimDiskCount] = useState<number>(4);
  const [simDiskSizeTb, setSimDiskSizeTb] = useState<number>(4);

  // Auto Mount-Option Optimization State
  const [workloadProfile, setWorkloadProfile] = useState<BtrfsWorkloadProfile>('nas-general');
  const [autoOptimizeMounts, setAutoOptimizeMounts] = useState<boolean>(true);
  const [noatime, setNoatime] = useState<boolean>(true);
  const [spaceCacheV2, setSpaceCacheV2] = useState<boolean>(true);
  const [discardAsync, setDiscardAsync] = useState<boolean>(true);
  const [ssdFlag, setSsdFlag] = useState<boolean>(true);
  const [autodefrag, setAutodefrag] = useState<boolean>(false);
  const [stripSubvolId, setStripSubvolId] = useState<boolean>(true);
  const [configureSnapper, setConfigureSnapper] = useState<boolean>(true);
  const [commitIntervalSec, setCommitIntervalSec] = useState<number>(30);
  const [defaultCompression, setDefaultCompression] = useState<
    'zstd:1' | 'zstd:3' | 'zstd:6' | 'lz4' | 'none'
  >('zstd:3');

  // Diagnostics State
  const [diagTargetKey, setDiagTargetKey] = useState<string>('__root__');
  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [lastScanTime, setLastScanTime] = useState<string>('Bereit · Manuelle Prüfung');
  const [liveDiagResult, setLiveDiagResult] = useState<LiveBtrfsDiagnosticsResult | null>(null);
  const [liveDiagError, setLiveDiagError] = useState<string | null>(null);
  const [resolvedCheckIds, setResolvedCheckIds] = useState<Record<string, boolean>>({});
  const [selectedRepairIds, setSelectedRepairIds] = useState<string[]>([
    'btrfs-subvol-fstab',
    'btrfs-k3s-nocow',
    'btrfs-webui-firstboot',
  ]);
  const [expandedCheckId, setExpandedCheckId] = useState<string | null>('btrfs-k3s-nocow');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showEmergencyBlock, setShowEmergencyBlock] = useState<boolean>(false);

  // Detect Media Class & Auto-Recommended Mount Options
  const detectedMediaClass = useMemo(
    () => detectBtrfsMediaClass(selectedDevices, state.disks),
    [selectedDevices, state.disks]
  );

  const autoMountRec = useMemo(
    () =>
      computeOptimalBtrfsMountOptions({
        mediaClass: detectedMediaClass,
        dataProfile,
        workload: workloadProfile,
      }),
    [detectedMediaClass, dataProfile, workloadProfile]
  );

  // Automatically sync mount flags whenever Auto-Optimize is active
  useEffect(() => {
    if (!autoOptimizeMounts) return;
    setNoatime(autoMountRec.noatime);
    setSpaceCacheV2(autoMountRec.spaceCacheV2);
    setDiscardAsync(autoMountRec.discardAsync);
    setSsdFlag(autoMountRec.ssdFlag);
    setAutodefrag(autoMountRec.autodefrag);
    setStripSubvolId(autoMountRec.stripSubvolId);
    setCommitIntervalSec(autoMountRec.commitIntervalSec);
    setDefaultCompression(autoMountRec.defaultCompression);
  }, [autoOptimizeMounts, autoMountRec]);

  const diagTarget = useMemo(() => {
    if (diagTargetKey === '__root__') {
      return {
        label: 'ARCTIS_ROOT (System-Root)',
        mount: '/',
        device: state.disks[0]?.devicePath ? `${state.disks[0].devicePath}p3` : '/dev/nvme0n1p3',
        poolId: null as string | null,
      };
    }
    const found = btrfsPools.find((p) => p.id === diagTargetKey);
    if (found) {
      return {
        label: found.name,
        mount: found.mountpoint,
        device: found.devices[0] ?? '/dev/sdb1',
        poolId: found.id,
      };
    }
    const rootBtrfs = btrfsPools.find((p) => p.mountpoint === '/');
    return {
      label: rootBtrfs ? `${rootBtrfs.name} (System-Root)` : 'ARCTIS_ROOT (System-Root)',
      mount: '/',
      device: rootBtrfs?.devices[0] ?? state.disks[0]?.devicePath ?? '/dev/nvme0n1',
      poolId: rootBtrfs?.id ?? (null as string | null),
    };
  }, [diagTargetKey, btrfsPools, state.disks]);

  const rawChecks = useMemo(
    () =>
      evaluateBtrfsDiagnostics(
        state,
        diagTarget.label,
        diagTarget.mount,
        diagTarget.device
      ),
    [state, diagTarget]
  );

  const diagnosticChecks = useMemo(
    () =>
      rawChecks.map((c) =>
        resolvedCheckIds[c.id]
          ? {
              ...c,
              status: 'OK' as const,
              summary: `Verifiziert behoben · ${c.fixSummary}`,
            }
          : c
      ),
    [rawChecks, resolvedCheckIds]
  );

  const critCount = diagnosticChecks.filter((c) => c.status === 'KRITISCH').length;
  const warnCount = diagnosticChecks.filter((c) => c.status === 'WARNUNG').length;
  const okCount = diagnosticChecks.filter((c) => c.status === 'OK').length;

  // Wizard Calculations
  const dataMeta =
    BTRFS_RAID_PROFILES.find((p) => p.id === dataProfile) ?? BTRFS_RAID_PROFILES[3];
  const metaMeta =
    BTRFS_RAID_PROFILES.find((p) => p.id === metadataProfile) ?? BTRFS_RAID_PROFILES[3];

  const selectedDiskCapacities = useMemo(() => {
    return selectedDevices.map((devPath) => {
      const found = state.disks.find((d) => d.devicePath === devPath);
      return found ? found.capacityGb : 2000;
    });
  }, [selectedDevices, state.disks]);

  const activeCalcCapacities = useMemo(() => {
    if (calcSource === 'simulator') {
      return Array.from({ length: simDiskCount }, () => simDiskSizeTb * 1000);
    }
    return selectedDiskCapacities;
  }, [calcSource, simDiskCount, simDiskSizeTb, selectedDiskCapacities]);

  const detailedCapacity = useMemo(
    () => calculateBtrfsDetailedCapacity(activeCalcCapacities, dataProfile),
    [activeCalcCapacities, dataProfile]
  );

  const realDiskCapacity = useMemo(
    () => calculateBtrfsDetailedCapacity(selectedDiskCapacities, dataProfile),
    [selectedDiskCapacities, dataProfile]
  );

  const comparisonChartData = useMemo(() => {
    const compareProfiles: BtrfsRaidProfile[] = ['raid0', 'raid1', 'raid10', 'raid1c3', 'raid5'];
    return compareProfiles.map((prof) => {
      const cap = calculateBtrfsDetailedCapacity(activeCalcCapacities, prof);
      return {
        profileId: prof,
        name: prof.toUpperCase(),
        usableTb: Number((cap.usableGb / 1000).toFixed(2)),
        redundancyTb: Number((cap.redundancyGb / 1000).toFixed(2)),
        mismatchTb: Number((cap.unallocatedMismatchGb / 1000).toFixed(2)),
        valid: cap.valid,
      };
    });
  }, [activeCalcCapacities]);

  const minDisksRequired = Math.max(dataMeta.minDisks, metaMeta.minDisks);
  const hasEnoughDisks = selectedDevices.length >= minDisksRequired;
  const hasUnsafeRaid56Meta = metadataProfile === 'raid5' || metadataProfile === 'raid6';
  const hasRaid56DataWarning = dataProfile === 'raid5' || dataProfile === 'raid6';

  const wizardConfig: BtrfsWizardConfig = useMemo(
    () => ({
      poolLabel,
      baseMountpoint,
      devices: selectedDevices,
      dataProfile,
      metadataProfile,
      subvolumes,
      noatime,
      spaceCacheV2,
      discardAsync,
      autodefrag,
      stripSubvolId,
      configureSnapper,
      ssdFlag,
      commitIntervalSec,
      defaultCompression,
    }),
    [
      poolLabel,
      baseMountpoint,
      selectedDevices,
      dataProfile,
      metadataProfile,
      subvolumes,
      noatime,
      spaceCacheV2,
      discardAsync,
      autodefrag,
      stripSubvolId,
      configureSnapper,
      ssdFlag,
      commitIntervalSec,
      defaultCompression,
    ]
  );

  const generatedWizardScript = useMemo(
    () => generateBtrfsWizardScript(wizardConfig),
    [wizardConfig]
  );
  const generatedFstab = useMemo(
    () => generateBtrfsFstabSnippet(wizardConfig),
    [wizardConfig]
  );
  const generatedRepairScript = useMemo(
    () =>
      generateBtrfsRepairScript(
        rawChecks,
        selectedRepairIds,
        diagTarget.mount,
        diagTarget.device
      ),
    [rawChecks, selectedRepairIds, diagTarget]
  );
  const emergencyCommands = useMemo(
    () => generateBtrfsEmergencyRecoveryCommands(diagTarget.device),
    [diagTarget.device]
  );

  const handleCopy = (id: string, text: string, label: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedId(id);
    onNotify(`${label} in die Zwischenablage kopiert.`);
    window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
  };

  const handleDownloadText = (filename: string, content: string) => {
    const blob = new Blob([content], { type: 'text/x-shellscript;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    onNotify(`Skript "${filename}" heruntergeladen.`);
  };

  const toggleDevice = (devPath: string) => {
    setSelectedDevices((prev) =>
      prev.includes(devPath)
        ? prev.filter((d) => d !== devPath)
        : [...prev, devPath]
    );
  };

  const handleAutoFillDisks = (targetCount: number) => {
    const missing = targetCount - selectedDevices.length;
    if (missing <= 0) return;
    const candidates = selectableDisks
      .map((d) => d.devicePath)
      .filter((p) => !selectedDevices.includes(p))
      .slice(0, missing);
    if (candidates.length > 0) {
      setSelectedDevices((prev) => [...prev, ...candidates]);
      onNotify(`${candidates.length} weitere Laufwerke automatisch für ${dataProfile.toUpperCase()} ergänzt.`);
    }
  };

  const handleAddCustomDevice = () => {
    const clean = customDeviceInput.trim();
    if (!clean) return;
    if (!selectedDevices.includes(clean)) {
      setSelectedDevices((prev) => [...prev, clean]);
    }
    setCustomDeviceInput('');
  };

  const handleApplyPreset = (key: BtrfsPresetKey) => {
    setActivePreset(key);
    setSubvolumes(BTRFS_SUBVOLUME_PRESETS[key].subvolumes.map((s) => ({ ...s })));
    onNotify(`Btrfs Subvolume-Preset "${BTRFS_SUBVOLUME_PRESETS[key].label}" geladen.`);
  };

  const handleApplyCompressionToAllSubvols = () => {
    setSubvolumes((prev) =>
      prev.map((sv) => (sv.nocow ? sv : { ...sv, compression: defaultCompression }))
    );
    onNotify(`Kompression "${defaultCompression}" auf alle Standard-Subvolumes übernommen.`);
  };

  const handleAddSubvolume = () => {
    const cleanName = newSubvolName.trim().startsWith('@')
      ? newSubvolName.trim()
      : `@${newSubvolName.trim()}`;
    if (!cleanName || cleanName === '@' || !newSubvolMount.trim()) return;
    setSubvolumes((prev) => [
      ...prev,
      {
        id: `sv-${Date.now()}`,
        name: cleanName,
        mountpoint: newSubvolMount.trim(),
        compression: newSubvolNocow ? 'none' : defaultCompression,
        nocow: newSubvolNocow,
        snapperEnabled: !newSubvolNocow,
        purpose: newSubvolNocow ? 'Benutzerdefiniert (NoCoW)' : 'Benutzerdefiniertes Subvolume',
      },
    ]);
    setNewSubvolName('@daten');
    setNewSubvolMount('/srv/daten');
    setNewSubvolNocow(false);
  };

  const handleCreateBtrfsPoolInState = () => {
    if (!hasEnoughDisks) {
      onNotify(
        `Für Data=${dataProfile.toUpperCase()} / Metadata=${metadataProfile.toUpperCase()} werden mindestens ${minDisksRequired} Laufwerke benötigt.`
      );
      return;
    }
    const cleanName =
      poolLabel
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9-_]/g, '-') || 'btrfs-pool';
    const compressionMode: StoragePool['compression'] = defaultCompression.startsWith('zstd')
      ? 'zstd'
      : defaultCompression === 'lz4'
        ? 'lz4'
        : 'off';

    const mountOpts = [
      noatime ? 'noatime' : null,
      spaceCacheV2 ? 'space_cache=v2' : null,
      ssdFlag ? 'ssd' : null,
      discardAsync ? 'discard=async' : null,
      autodefrag ? 'autodefrag' : null,
      defaultCompression !== 'none' ? `compress=${defaultCompression}` : null,
      commitIntervalSec !== 30 ? `commit=${commitIntervalSec}` : null,
    ]
      .filter(Boolean)
      .join(',');

    onAddPool({
      id: `pool-btrfs-${Date.now()}`,
      name: cleanName,
      fsType: 'Btrfs',
      topology: `Btrfs Data:${dataProfile.toUpperCase()} / Meta:${metadataProfile.toUpperCase()} (${subvolumes.length} Subvolumes)`,
      mountpoint: baseMountpoint.trim() || `/srv/${cleanName}`,
      status: 'ONLINE',
      totalGb: Math.max(100, realDiskCapacity.usableGb || realDiskCapacity.rawGb),
      usedGb: 4,
      compression: compressionMode,
      dedup: false,
      atime: !noatime,
      devices: selectedDevices,
      lastScrub: 'Gerade per Assistent eingerichtet',
      readIops: dataProfile === 'raid10' ? 4800 : dataProfile === 'raid0' ? 5400 : 2400,
      writeIops: dataProfile === 'raid10' ? 2800 : dataProfile === 'raid0' ? 4900 : 1450,
      mountOptions: mountOpts || 'noatime,space_cache=v2',
    });

    onNotify(
      `Btrfs-Pool "${cleanName}" (${dataProfile.toUpperCase()} · ${subvolumes.length} Subvolumes · ${mountOpts}) angelegt.`
    );
  };

  const handleRunDiagnostics = async () => {
    setIsScanning(true);
    setResolvedCheckIds({});
    setLiveDiagError(null);

    if (isLiveHost) {
      try {
        const res = await executeHostAction(adminToken, 'btrfs_diagnostics', {
          mountpoint: diagTarget.mount,
        });
        if (res.diagnostics) {
          setLiveDiagResult(res.diagnostics);
        }
        setLastScanTime(
          `Live-Kernel geprüft um ${new Date().toLocaleTimeString('de-DE', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          })}`
        );
        onNotify(res.message);
      } catch (err) {
        if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
          onRequireAuth?.();
          onNotify('Bitte als Administrator anmelden, um die Live-Btrfs-Diagnose auszuführen.');
        } else {
          const msg = err instanceof Error ? err.message : 'Live-Btrfs-Diagnose fehlgeschlagen.';
          setLiveDiagError(msg);
          onNotify(`Btrfs-Diagnose: ${msg}`);
        }
      } finally {
        setIsScanning(false);
      }
      return;
    }

    window.setTimeout(() => {
      setIsScanning(false);
      setLastScanTime(
        `Geprüft um ${new Date().toLocaleTimeString('de-DE', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })}`
      );
      const needsFix = rawChecks
        .filter((c) => c.status !== 'OK')
        .map((c) => c.id);
      if (needsFix.length > 0) setSelectedRepairIds(needsFix);
      onNotify(
        `Btrfs-Diagnose für ${diagTarget.label} abgeschlossen (${rawChecks.length} Prüfmodule).`
      );
    }, 650);
  };

  const handleApplySelectedFixes = async () => {
    if (selectedRepairIds.length === 0) {
      onNotify('Bitte mindestens einen Diagnose-Fix auswählen.');
      return;
    }
    if (connectionMode === 'live-host') {
      try {
        const res = await executeHostAction(adminToken, 'btrfs_repair_action', {
          mountpoint: diagTarget.mount,
          fixIds: selectedRepairIds,
        });
        onNotify(res.message);
        if (!res.ok) return;
        const nextResolved: Record<string, boolean> = { ...resolvedCheckIds };
        selectedRepairIds.forEach((id) => {
          nextResolved[id] = true;
        });
        setResolvedCheckIds(nextResolved);
      } catch (err) {
        if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
          onRequireAuth?.();
        } else {
          onNotify(err instanceof Error ? err.message : 'Btrfs-Reparatur fehlgeschlagen.');
        }
      }
      return;
    }
    const nextResolved: Record<string, boolean> = { ...resolvedCheckIds };
    selectedRepairIds.forEach((id) => {
      nextResolved[id] = true;
    });
    setResolvedCheckIds(nextResolved);
    if (diagTarget.poolId && selectedRepairIds.includes('btrfs-raid-integrity')) {
      onTriggerScrub(diagTarget.poolId);
    }
    onNotify(
      `${selectedRepairIds.length} Btrfs-Reparaturmaßnahmen verifiziert & Skript "arctis-btrfs-repair.sh" aktualisiert (Vorschau).`
    );
  };

  const toggleRepairSelection = (id: string) => {
    setSelectedRepairIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const activeMountPreviewString = [
    noatime ? 'noatime' : null,
    spaceCacheV2 ? 'space_cache=v2' : null,
    ssdFlag ? 'ssd' : null,
    discardAsync ? 'discard=async' : null,
    autodefrag ? 'autodefrag' : null,
    defaultCompression !== 'none' ? `compress=${defaultCompression}` : null,
    commitIntervalSec !== 30 ? `commit=${commitIntervalSec}` : null,
  ]
    .filter(Boolean)
    .join(',');

  const usableSharePct =
    detailedCapacity.rawGb > 0
      ? Math.max(0, (detailedCapacity.usableGb / detailedCapacity.rawGb) * 100)
      : 0;
  const redundancySharePct =
    detailedCapacity.rawGb > 0
      ? Math.max(0, (detailedCapacity.redundancyGb / detailedCapacity.rawGb) * 100)
      : 0;
  const metaSharePct =
    detailedCapacity.rawGb > 0
      ? Math.max(0, (detailedCapacity.metadataReserveGb / detailedCapacity.rawGb) * 100)
      : 0;
  const mismatchSharePct =
    detailedCapacity.rawGb > 0
      ? Math.max(0, (detailedCapacity.unallocatedMismatchGb / detailedCapacity.rawGb) * 100)
      : 0;

  return (
    <div className="space-y-6">
      {/* Top Mode & KPI Header Card */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 dark:border-white/[0.08] flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-[#0077e6] dark:text-[#4CC2FF] shrink-0" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                Btrfs Subvolumes, RAID-Assistent &amp; Installations-Diagnose
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-mono tabular-nums">
              {btrfsPools.length} aktive Btrfs-Pools · {autoMountRec.mediaLabel} · Auto-Mount-Tuning{' '}
              {autoOptimizeMounts ? 'aktiv' : 'manuell'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start lg:self-auto">
            <div className="inline-flex rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#050505] p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('guided')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  viewMode === 'guided'
                    ? 'bg-white dark:bg-[#171717] text-slate-900 dark:text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5 text-[#0077e6] dark:text-[#4CC2FF]" />
                Geführter Assistent
              </button>
              <button
                type="button"
                onClick={() => setViewMode('expert')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  viewMode === 'expert'
                    ? 'bg-white dark:bg-[#171717] text-slate-900 dark:text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <Terminal className="w-3.5 h-3.5 text-[#0077e6] dark:text-[#4CC2FF]" />
                Experten-Checkliste
              </button>
            </div>

            {viewMode === 'guided' && (
              <div className="inline-flex rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#050505] p-0.5">
                <button
                  type="button"
                  onClick={() => setMode('wizard')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    mode === 'wizard'
                      ? 'bg-white dark:bg-[#171717] text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <Sliders className="w-3.5 h-3.5 text-[#0077e6] dark:text-[#4CC2FF]" />
                  Einrichtungsassistent (RAID &amp; Subvolumes)
                </button>
                <button
                  type="button"
                  onClick={() => setMode('diagnostics')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    mode === 'diagnostics'
                      ? 'bg-white dark:bg-[#171717] text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <Wrench className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                  Diagnose &amp; Reparatur ({critCount + warnCount})
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-slate-100 dark:divide-white/[0.08]">
          <div className="px-6 py-3.5">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Gewähltes RAID-Profil
            </div>
            <div className="mt-1 text-xl font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
              {dataProfile.toUpperCase()} / {metadataProfile.toUpperCase()}
            </div>
            <div className="mt-0.5 text-[11px] font-mono text-slate-500 dark:text-slate-400">
              Ausfallschutz: {detailedCapacity.maxFailuresLabel}
            </div>
          </div>

          <div className="px-6 py-3.5">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Nutzbare Kapazität (Netto)
            </div>
            <div className="mt-1 text-xl font-mono font-semibold tabular-nums text-[#0067C0] dark:text-[#4CC2FF]">
              {(detailedCapacity.usableGb / 1000).toFixed(2)} TB
            </div>
            <div className="mt-0.5 text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
              Brutto {(detailedCapacity.rawGb / 1000).toFixed(2)} TB · Effizienz {detailedCapacity.efficiencyPct}%
            </div>
          </div>

          <div className="px-6 py-3.5">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Durchsatz-Skalierung
            </div>
            <div className="mt-1 text-xl font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
              {detailedCapacity.readScaleLabel.split(' ')[0]} R · {detailedCapacity.writeScaleLabel.split(' ')[0]} W
            </div>
            <div className="mt-0.5 text-[11px] font-mono text-slate-500 dark:text-slate-400">
              {activeCalcCapacities.length} Disks · {calcSource === 'simulator' ? 'Simulator' : 'NAS-Bestand'}
            </div>
          </div>

          <div className="px-6 py-3.5">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Optimierte Mount-Optionen
            </div>
            <div className="mt-1 text-sm font-mono font-semibold text-emerald-700 dark:text-emerald-400 truncate">
              {defaultCompression} · {discardAsync ? 'discard=async' : 'HDD-Mode'}
            </div>
            <div className="mt-0.5 text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
              {activeMountPreviewString}
            </div>
          </div>
        </div>
      </section>

      {/* ==================== MODE B: 4-STEP SETUP WIZARD ==================== */}
      {mode === 'wizard' && (
        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
          {/* Stepper Bar */}
          <div className="px-6 py-3.5 border-b border-slate-100 dark:border-white/[0.08] bg-slate-50/60 dark:bg-[#050505] flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  { step: 1, title: '1. Grafisches RAID & Kapazität' },
                  { step: 2, title: '2. Subvolume-Layout' },
                  { step: 3, title: '3. Auto-Mount-Optimierung' },
                  {
                    step: 4,
                    title:
                      connectionMode === 'live-host'
                        ? '4. Prüfen & Anlegen'
                        : '4. Skript & Anlegen',
                  },
                ] as Array<{ step: WizardStep; title: string }>
              ).map((item) => (
                <button
                  key={item.step}
                  type="button"
                  onClick={() => setWizardStep(item.step)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                    wizardStep === item.step
                      ? 'bg-[#0067C0] dark:bg-[#0078D4] text-white'
                      : wizardStep > item.step
                        ? 'text-emerald-700 dark:text-emerald-400 hover:bg-slate-200/60 dark:hover:bg-white/[0.06]'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-white/[0.06]'
                  }`}
                >
                  {item.title}
                </button>
              ))}
            </div>

            <div className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
              Schritt {wizardStep} / 4 · {selectedDevices.length} NAS-Disks · {subvolumes.length} Subvolumes
            </div>
          </div>

          <div className="p-6 space-y-6">
            {/* STEP 1: Graphical RAID Selector (RAID0/1/10) + Interactive Capacity Calculator */}
            {wizardStep === 1 && (
              <div className="space-y-6">
                {/* Pool Label & Mountpoint */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="btrfs-pool-label"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      Btrfs Dateisystem-Label / Pool-Name
                    </label>
                    <input
                      id="btrfs-pool-label"
                      type="text"
                      value={poolLabel}
                      onChange={(e) => setPoolLabel(e.target.value)}
                      placeholder="arctis-btrfs"
                      className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-[#111111] border border-slate-200 dark:border-white/[0.12] rounded-lg text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="btrfs-base-mount"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      Basis-Mountpunkt (für Daten-Pools)
                    </label>
                    <input
                      id="btrfs-base-mount"
                      type="text"
                      value={baseMountpoint}
                      onChange={(e) => setBaseMountpoint(e.target.value)}
                      placeholder="/srv/arctis-btrfs"
                      className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-[#111111] border border-slate-200 dark:border-white/[0.12] rounded-lg text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>

                {/* Primary Graphical RAID0 / RAID1 / RAID10 Selector Cards */}
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                        Grafische RAID-Profil-Auswahl (RAID0 · RAID1 · RAID10)
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Wähle das Daten-Layout — Metadaten-Redundanz und Mount-Optionen werden automatisch abgestimmt.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      <span className="text-slate-500 dark:text-slate-400 mr-1">Weitere Profile:</span>
                      {(['single', 'raid1c3', 'raid5', 'raid6'] as BtrfsRaidProfile[]).map((extra) => {
                        const active = dataProfile === extra;
                        const profMeta = BTRFS_RAID_PROFILES.find((p) => p.id === extra)!;
                        return (
                          <button
                            key={extra}
                            type="button"
                            onClick={() => {
                              setDataProfile(extra);
                              setMetadataProfile(profMeta.recommendedMeta);
                            }}
                            className={`px-2.5 py-1 text-xs font-mono rounded-md border transition-colors ${
                              active
                                ? 'border-[#0078D4] bg-[#0078D4] text-white'
                                : 'border-slate-200 dark:border-white/[0.12] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/[0.06]'
                            }`}
                          >
                            {extra.toUpperCase()}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {PRIMARY_GRAPHICAL_RAIDS.map((card) => {
                      const active = dataProfile === card.id;
                      const profMeta = BTRFS_RAID_PROFILES.find((p) => p.id === card.id)!;
                      const previewCap = calculateBtrfsDetailedCapacity(activeCalcCapacities, card.id);
                      const ready = activeCalcCapacities.length >= card.minDisks;

                      return (
                        <button
                          key={card.id}
                          type="button"
                          onClick={() => {
                            setDataProfile(card.id);
                            setMetadataProfile(profMeta.recommendedMeta);
                          }}
                          className={`p-4 rounded-xl border text-left transition-colors flex flex-col justify-between gap-3 ${
                            active
                              ? 'border-[#0078D4] bg-[#0078D4]/[0.07] dark:bg-[#4CC2FF]/[0.09]'
                              : 'border-slate-200 dark:border-white/[0.09] hover:border-slate-300 dark:hover:border-white/[0.18] bg-white dark:bg-[#0A0A0A]'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="text-sm font-semibold text-slate-900 dark:text-white">
                                {card.title}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                {card.subtitle}
                              </div>
                            </div>
                            <span
                              className={`text-[11px] font-mono font-semibold shrink-0 ${
                                ready
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-amber-600 dark:text-amber-400'
                              }`}
                            >
                              {ready ? 'Bereit' : `Min. ${card.minDisks} Disks`}
                            </span>
                          </div>

                          <div className="py-1 px-2 rounded-lg bg-slate-50/90 dark:bg-[#050505] border border-slate-100 dark:border-white/[0.07]">
                            <RaidBlockDiagram profile={card.id} active={active} />
                          </div>

                          <div className="flex items-center justify-between text-[11px] font-mono tabular-nums pt-1 border-t border-slate-100 dark:border-white/[0.07]">
                            <span className="text-slate-500 dark:text-slate-400">
                              {card.highlight}
                            </span>
                            <span className="font-semibold text-slate-900 dark:text-white">
                              {previewCap.valid
                                ? `${(previewCap.usableGb / 1000).toFixed(2)} TB`
                                : '—'}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Metadata RAID Profile inline selector */}
                  <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-lg bg-slate-50/70 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.08]">
                    <div className="text-xs text-slate-700 dark:text-slate-300">
                      <span className="font-semibold">Metadaten-Profil (-m):</span>{' '}
                      <span className="text-slate-500 dark:text-slate-400">
                        Empfohlen für {dataProfile.toUpperCase()}:{' '}
                        <span className="font-mono text-slate-800 dark:text-slate-200">
                          {dataMeta.recommendedMeta.toUpperCase()}
                        </span>
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(['dup', 'raid1', 'raid1c3', 'raid10', 'single'] as BtrfsRaidProfile[]).map(
                        (mProf) => (
                          <button
                            key={`meta-${mProf}`}
                            type="button"
                            onClick={() => setMetadataProfile(mProf)}
                            className={`px-2.5 py-1 text-xs font-mono rounded-md border transition-colors ${
                              metadataProfile === mProf
                                ? 'border-[#0078D4] bg-[#0078D4] text-white'
                                : 'border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0A0A0A] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06]'
                            }`}
                          >
                            {mProf.toUpperCase()}
                          </button>
                        )
                      )}
                    </div>
                  </div>
                </div>

                {/* Interactive Capacity Calculator & Visual Breakdown */}
                <div className="border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-slate-100 dark:border-white/[0.08] bg-slate-50/60 dark:bg-[#050505] flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <Gauge className="w-4 h-4 text-[#0077e6] dark:text-[#4CC2FF]" />
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                        Interaktive Kapazitätsberechnung &amp; Profil-Vergleich
                      </h3>
                    </div>

                    <div className="inline-flex rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0A0A0A] p-0.5">
                      <button
                        type="button"
                        onClick={() => setCalcSource('nas-disks')}
                        className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                          calcSource === 'nas-disks'
                            ? 'bg-[#0067C0] dark:bg-[#0078D4] text-white'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                        }`}
                      >
                        Ausgewählte NAS-Disks ({selectedDevices.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setCalcSource('simulator')}
                        className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                          calcSource === 'simulator'
                            ? 'bg-[#0067C0] dark:bg-[#0078D4] text-white'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                        }`}
                      >
                        Was-wäre-wenn Simulator
                      </button>
                    </div>
                  </div>

                  <div className="p-5 space-y-5">
                    {calcSource === 'simulator' && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pb-4 border-b border-slate-100 dark:border-white/[0.08]">
                        <div>
                          <div className="flex items-center justify-between text-xs mb-1.5">
                            <span className="font-medium text-slate-700 dark:text-slate-300">
                              Anzahl Laufwerke (Simulator)
                            </span>
                            <span className="font-mono font-semibold tabular-nums text-[#0067C0] dark:text-[#4CC2FF]">
                              {simDiskCount} Laufwerke
                            </span>
                          </div>
                          <input
                            type="range"
                            min={1}
                            max={12}
                            step={1}
                            value={simDiskCount}
                            onChange={(e) => setSimDiskCount(Number(e.target.value))}
                            className="w-full accent-[#0078D4]"
                          />
                          <div className="flex justify-between text-[10px] font-mono text-slate-400 mt-1">
                            <span>1 Disk</span>
                            <span>4 Disks (RAID10)</span>
                            <span>8 Disks</span>
                            <span>12 Disks</span>
                          </div>
                        </div>

                        <div>
                          <div className="flex items-center justify-between text-xs mb-1.5">
                            <span className="font-medium text-slate-700 dark:text-slate-300">
                              Kapazität pro Laufwerk
                            </span>
                            <span className="font-mono font-semibold tabular-nums text-[#0067C0] dark:text-[#4CC2FF]">
                              {simDiskSizeTb} TB je Disk
                            </span>
                          </div>
                          <input
                            type="range"
                            min={1}
                            max={20}
                            step={1}
                            value={simDiskSizeTb}
                            onChange={(e) => setSimDiskSizeTb(Number(e.target.value))}
                            className="w-full accent-[#0078D4]"
                          />
                          <div className="flex justify-between text-[10px] font-mono text-slate-400 mt-1">
                            <span>1 TB</span>
                            <span>4 TB</span>
                            <span>12 TB</span>
                            <span>20 TB</span>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Proportional Allocation Bar for Selected RAID Profile */}
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums">
                        <span className="font-semibold text-slate-900 dark:text-white">
                          Speicheraufteilung für {dataProfile.toUpperCase()} ({(detailedCapacity.rawGb / 1000).toFixed(2)} TB Brutto)
                        </span>
                        <span className="text-slate-500 dark:text-slate-400">
                          Netto {(detailedCapacity.usableGb / 1000).toFixed(2)} TB ({detailedCapacity.efficiencyPct}%) · Redundanz{' '}
                          {(detailedCapacity.redundancyGb / 1000).toFixed(2)} TB · Metadaten{' '}
                          {(detailedCapacity.metadataReserveGb / 1000).toFixed(2)} TB
                          {detailedCapacity.unallocatedMismatchGb > 0
                            ? ` · Ungenutzt ${(detailedCapacity.unallocatedMismatchGb / 1000).toFixed(2)} TB`
                            : ''}
                        </span>
                      </div>

                      <div className="h-5 w-full rounded-md overflow-hidden bg-slate-100 dark:bg-white/[0.06] flex">
                        {usableSharePct > 0 && (
                          <div
                            style={{ width: `${usableSharePct}%` }}
                            className="bg-[#0078D4] transition-all duration-300"
                            title={`Nutzbar (Netto): ${(detailedCapacity.usableGb / 1000).toFixed(2)} TB`}
                          />
                        )}
                        {redundancySharePct > 0 && (
                          <div
                            style={{ width: `${redundancySharePct}%` }}
                            className="bg-emerald-500 transition-all duration-300"
                            title={`Spiegelung / Parität: ${(detailedCapacity.redundancyGb / 1000).toFixed(2)} TB`}
                          />
                        )}
                        {metaSharePct > 0 && (
                          <div
                            style={{ width: `${Math.max(1.5, metaSharePct)}%` }}
                            className="bg-slate-500 transition-all duration-300"
                            title={`Metadaten-Reserve: ${(detailedCapacity.metadataReserveGb / 1000).toFixed(2)} TB`}
                          />
                        )}
                        {mismatchSharePct > 0 && (
                          <div
                            style={{ width: `${mismatchSharePct}%` }}
                            className="bg-amber-500 transition-all duration-300"
                            title={`Ungenutzt bei ungleichen Diskgrößen: ${(detailedCapacity.unallocatedMismatchGb / 1000).toFixed(2)} TB`}
                          />
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-4 text-[11px] font-mono text-slate-600 dark:text-slate-400">
                        <span className="inline-flex items-center gap-1.5">
                          <span className="w-2.5 h-2.5 rounded-xs bg-[#0078D4]" />
                          Nutzbar (Netto)
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500" />
                          Redundanz / Spiegelung
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <span className="w-2.5 h-2.5 rounded-xs bg-slate-500" />
                          Metadaten (~2,5%)
                        </span>
                        {detailedCapacity.unallocatedMismatchGb > 0 && (
                          <span className="inline-flex items-center gap-1.5 text-amber-600 dark:text-amber-400">
                            <span className="w-2.5 h-2.5 rounded-xs bg-amber-500" />
                            Ungenutzt (Mischgrößen)
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Recharts Comparative Capacity BarChart across RAID0 / RAID1 / RAID10 / RAID1C3 / RAID5 */}
                    <div className="h-[195px] w-full pt-2">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={comparisonChartData}
                          margin={{ top: 6, right: 12, left: 0, bottom: 2 }}
                          onClick={(chartState) => {
                            const clickedLabel = chartState?.activeLabel;
                            if (typeof clickedLabel === 'string') {
                              const target = clickedLabel.toLowerCase() as BtrfsRaidProfile;
                              const meta = BTRFS_RAID_PROFILES.find((p) => p.id === target);
                              if (meta) {
                                setDataProfile(target);
                                setMetadataProfile(meta.recommendedMeta);
                              }
                            }
                          }}
                        >
                          <CartesianGrid
                            strokeDasharray="3 3"
                            stroke="rgba(148,163,184,0.2)"
                            vertical={false}
                          />
                          <XAxis
                            dataKey="name"
                            tick={{ fill: '#94A3B8', fontSize: 11, fontFamily: 'ui-monospace, monospace' }}
                            tickLine={false}
                            axisLine={false}
                          />
                          <YAxis
                            unit=" TB"
                            width={52}
                            tick={{ fill: '#94A3B8', fontSize: 11, fontFamily: 'ui-monospace, monospace' }}
                            tickLine={false}
                            axisLine={false}
                          />
                          <Tooltip content={<CapacityCompareTooltip />} />
                          <Bar
                            dataKey="usableTb"
                            name="Nutzbar (Netto)"
                            stackId="cap"
                            fill="#0078D4"
                            radius={[0, 0, 0, 0]}
                            className="cursor-pointer"
                          />
                          <Bar
                            dataKey="redundancyTb"
                            name="Redundanz"
                            stackId="cap"
                            fill="#10B981"
                            radius={[0, 0, 0, 0]}
                            className="cursor-pointer"
                          />
                          <Bar
                            dataKey="mismatchTb"
                            name="Ungenutzt"
                            stackId="cap"
                            fill="#F59E0B"
                            radius={[4, 4, 0, 0]}
                            className="cursor-pointer"
                          />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                </div>

                {/* Validation / Write-Hole Warnings */}
                {(!hasEnoughDisks || hasUnsafeRaid56Meta || hasRaid56DataWarning) && (
                  <div className="px-4 py-3 rounded-lg border border-amber-500/40 bg-amber-500/8 text-xs text-amber-800 dark:text-amber-300 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <div>
                        {!hasEnoughDisks && (
                          <div>
                            Zu wenige NAS-Laufwerke ausgewählt: Für Data={dataProfile.toUpperCase()} / Metadata={metadataProfile.toUpperCase()} sind mindestens{' '}
                            <strong>{minDisksRequired} Laufwerke</strong> erforderlich (aktuell {selectedDevices.length}).
                          </div>
                        )}
                        {hasUnsafeRaid56Meta && (
                          <div>
                            Kritische Warnung: Metadaten dürfen unter Btrfs wegen des RAID5/6 Write-Hole-Risikos nicht auf {metadataProfile.toUpperCase()} liegen.
                          </div>
                        )}
                        {hasRaid56DataWarning && !hasUnsafeRaid56Meta && (
                          <div>
                            Hinweis zu Btrfs {dataProfile.toUpperCase()}: Metadaten sind sicher auf {metadataProfile.toUpperCase()} konfiguriert. Für maximale Stabilität bleibt RAID1/RAID10 empfohlen.
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {!hasEnoughDisks && state.disks.length >= minDisksRequired && (
                        <button
                          type="button"
                          onClick={() => handleAutoFillDisks(minDisksRequired)}
                          className="px-3 py-1.5 text-xs font-semibold rounded-md bg-[#0078D4] text-white hover:bg-[#00549e] whitespace-nowrap"
                        >
                          Auf {minDisksRequired} Laufwerke ergänzen
                        </button>
                      )}
                      {(hasUnsafeRaid56Meta || hasRaid56DataWarning) && (
                        <button
                          type="button"
                          onClick={() => {
                            const safeMeta: BtrfsRaidProfile =
                              selectedDevices.length >= 3 ? 'raid1c3' : 'raid1';
                            setDataProfile('raid1');
                            setMetadataProfile(safeMeta);
                            onNotify(
                              `Auf sicheres Btrfs-Profil Data=RAID1 / Metadata=${safeMeta.toUpperCase()} gewechselt.`
                            );
                          }}
                          className="px-3 py-1.5 text-xs font-semibold rounded-md bg-amber-600 text-white hover:bg-amber-700 whitespace-nowrap"
                        >
                          Auf sicheres RAID1 wechseln
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {/* Disk Selection Grid */}
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Mitgliedslaufwerke auswählen ({selectedDevices.length} aktiv · Medienklasse:{' '}
                      {autoMountRec.mediaLabel})
                    </h3>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={customDeviceInput}
                        onChange={(e) => setCustomDeviceInput(e.target.value)}
                        placeholder="/dev/nvme0n1p3"
                        className="px-2.5 py-1 text-xs font-mono bg-white dark:bg-[#111111] border border-slate-200 dark:border-white/[0.12] rounded-md text-slate-900 dark:text-slate-100 w-40"
                      />
                      <button
                        type="button"
                        onClick={handleAddCustomDevice}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium border border-slate-200 dark:border-white/[0.12] rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Gerät
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {selectableDisks.map((disk) => {
                      const checked = selectedDevices.includes(disk.devicePath);
                      return (
                        <button
                          key={disk.id}
                          type="button"
                          onClick={() => toggleDevice(disk.devicePath)}
                          className={`p-3 rounded-lg border text-left transition-colors flex items-start justify-between gap-2 ${
                            checked
                              ? 'border-[#0078D4] bg-[#0078D4]/8 dark:bg-[#4CC2FF]/10'
                              : 'border-slate-200 dark:border-white/[0.09] hover:bg-slate-50 dark:hover:bg-white/[0.04]'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 text-xs font-mono font-semibold text-slate-900 dark:text-slate-100">
                              <HardDrive className="w-3.5 h-3.5 text-[#0077e6] dark:text-[#4CC2FF] shrink-0" />
                              {disk.devicePath}
                            </div>
                            <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {disk.model}
                            </div>
                            <div className="mt-1 text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                              {(disk.capacityGb / 1000).toFixed(1)} TB · {disk.interfaceType.split(' ')[0]} ·{' '}
                              {disk.poolName ?? 'Frei'}
                            </div>
                          </div>
                          <span
                            className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                              checked
                                ? 'bg-[#0078D4] border-[#0078D4] text-white'
                                : 'border-slate-300 dark:border-white/25'
                            }`}
                          >
                            {checked && <Check className="w-3 h-3" />}
                          </span>
                        </button>
                      );
                    })}
                    {selectedDevices
                      .filter((dev) => !state.disks.some((d) => d.devicePath === dev))
                      .map((customDev) => (
                        <button
                          key={customDev}
                          type="button"
                          onClick={() => toggleDevice(customDev)}
                          className="p-3 rounded-lg border border-[#0078D4] bg-[#0078D4]/8 dark:bg-[#4CC2FF]/10 text-left flex items-start justify-between gap-2"
                        >
                          <div>
                            <div className="text-xs font-mono font-semibold text-slate-900 dark:text-slate-100">
                              {customDev}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              Benutzerdefinierte Partition
                            </div>
                          </div>
                          <Check className="w-4 h-4 text-[#0078D4]" />
                        </button>
                      ))}
                  </div>
                </div>
              </div>
            )}

            {/* STEP 2: Subvolume Layout & NoCoW */}
            {wizardStep === 2 && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Subvolume-Architektur &amp; NoCoW-Richtlinien
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Für Docker, K3s und VM-Images sollte <span className="font-mono">NoCoW (chattr +C)</span> vor dem ersten Schreiben gesetzt werden.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(Object.keys(BTRFS_SUBVOLUME_PRESETS) as BtrfsPresetKey[]).map((key) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => handleApplyPreset(key)}
                        className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                          activePreset === key
                            ? 'border-[#0078D4] bg-[#0078D4]/10 text-[#0067C0] dark:text-[#4CC2FF]'
                            : 'border-slate-200 dark:border-white/[0.1] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/[0.04]'
                        }`}
                      >
                        {BTRFS_SUBVOLUME_PRESETS[key].label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="overflow-x-auto border border-slate-200 dark:border-white/[0.09] rounded-lg">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 dark:bg-[#050505] text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-white/[0.09]">
                      <tr>
                        <th className="py-2.5 px-4 font-medium">Subvolume</th>
                        <th className="py-2.5 px-4 font-medium">Mountpunkt</th>
                        <th className="py-2.5 px-4 font-medium">Kompression</th>
                        <th className="py-2.5 px-4 font-medium">NoCoW (+C)</th>
                        <th className="py-2.5 px-4 font-medium">Snapper</th>
                        <th className="py-2.5 px-4 font-medium">Zweck</th>
                        <th className="py-2.5 px-4 font-medium text-right">Aktion</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-white/[0.07]">
                      {subvolumes.map((sv) => (
                        <tr key={sv.id}>
                          <td className="py-2.5 px-4 font-mono font-semibold text-slate-900 dark:text-slate-100">
                            {sv.name}
                          </td>
                          <td className="py-2.5 px-4 font-mono text-slate-700 dark:text-slate-300">
                            {sv.mountpoint}
                          </td>
                          <td className="py-2.5 px-4">
                            <select
                              value={sv.nocow ? 'none' : sv.compression}
                              disabled={sv.nocow}
                              onChange={(e) =>
                                setSubvolumes((prev) =>
                                  prev.map((item) =>
                                    item.id === sv.id
                                      ? {
                                          ...item,
                                          compression: e.target
                                            .value as BtrfsSubvolumeSpec['compression'],
                                        }
                                      : item
                                  )
                                )
                              }
                              className="px-2 py-1 text-xs font-mono bg-white dark:bg-[#111111] border border-slate-200 dark:border-white/[0.12] rounded text-slate-800 dark:text-slate-200 disabled:opacity-50"
                            >
                              <option value="zstd:1">zstd:1</option>
                              <option value="zstd:3">zstd:3</option>
                              <option value="zstd:6">zstd:6</option>
                              <option value="lz4">lz4</option>
                              <option value="none">aus</option>
                            </select>
                          </td>
                          <td className="py-2.5 px-4">
                            <input
                              type="checkbox"
                              checked={sv.nocow}
                              onChange={(e) =>
                                setSubvolumes((prev) =>
                                  prev.map((item) =>
                                    item.id === sv.id
                                      ? {
                                          ...item,
                                          nocow: e.target.checked,
                                          compression: e.target.checked
                                            ? 'none'
                                            : defaultCompression,
                                        }
                                      : item
                                  )
                                )
                              }
                              className="w-4 h-4 accent-[#0078D4]"
                            />
                          </td>
                          <td className="py-2.5 px-4">
                            <input
                              type="checkbox"
                              checked={sv.snapperEnabled}
                              onChange={(e) =>
                                setSubvolumes((prev) =>
                                  prev.map((item) =>
                                    item.id === sv.id
                                      ? { ...item, snapperEnabled: e.target.checked }
                                      : item
                                  )
                                )
                              }
                              className="w-4 h-4 accent-[#0078D4]"
                            />
                          </td>
                          <td className="py-2.5 px-4 text-slate-500 dark:text-slate-400">
                            {sv.purpose}
                          </td>
                          <td className="py-2.5 px-4 text-right">
                            <button
                              type="button"
                              onClick={() =>
                                setSubvolumes((prev) =>
                                  prev.length > 1
                                    ? prev.filter((item) => item.id !== sv.id)
                                    : prev
                                )
                              }
                              disabled={subvolumes.length <= 1}
                              className="p-1 text-slate-400 hover:text-red-500 disabled:opacity-30"
                              title="Subvolume entfernen"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Add Subvolume Row */}
                <div className="flex flex-wrap items-end gap-3 pt-1">
                  <div>
                    <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                      Neues Subvolume
                    </label>
                    <input
                      type="text"
                      value={newSubvolName}
                      onChange={(e) => setNewSubvolName(e.target.value)}
                      placeholder="@media"
                      className="px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-[#111111] border border-slate-200 dark:border-white/[0.12] rounded-lg text-slate-900 dark:text-slate-100 w-36"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                      Mountpunkt
                    </label>
                    <input
                      type="text"
                      value={newSubvolMount}
                      onChange={(e) => setNewSubvolMount(e.target.value)}
                      placeholder="/srv/media"
                      className="px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-[#111111] border border-slate-200 dark:border-white/[0.12] rounded-lg text-slate-900 dark:text-slate-100 w-48"
                    />
                  </div>
                  <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 pb-2">
                    <input
                      type="checkbox"
                      checked={newSubvolNocow}
                      onChange={(e) => setNewSubvolNocow(e.target.checked)}
                      className="w-4 h-4 accent-[#0078D4]"
                    />
                    NoCoW (chattr +C)
                  </label>
                  <button
                    type="button"
                    onClick={handleAddSubvolume}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-white/[0.06] rounded-lg"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Subvolume hinzufügen
                  </button>
                </div>
              </div>
            )}

            {/* STEP 3: Automatic Hardware & Workload Mount-Option Optimization */}
            {wizardStep === 3 && (
              <div className="space-y-5">
                {/* Auto-Optimizer Hero Box */}
                <div className="p-4 rounded-xl border border-[#0078D4]/35 bg-[#0078D4]/[0.05] dark:bg-[#4CC2FF]/[0.06] space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <Sparkles className="w-4 h-4 text-[#0077e6] dark:text-[#4CC2FF] shrink-0 mt-0.5" />
                      <div>
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                          Automatische Mount-Optionen-Optimierung
                        </h3>
                        <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 font-mono">
                          Erkannte Hardware: {autoMountRec.mediaLabel} · RAID: {dataProfile.toUpperCase()}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-800 dark:text-slate-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={autoOptimizeMounts}
                          onChange={(e) => setAutoOptimizeMounts(e.target.checked)}
                          className="w-4 h-4 accent-[#0078D4]"
                        />
                        Auto-Optimierung aktiv
                      </label>
                      <button
                        type="button"
                        onClick={handleApplyCompressionToAllSubvols}
                        className="px-3 py-1.5 text-xs font-medium border border-[#0078D4]/40 text-[#0067C0] dark:text-[#4CC2FF] hover:bg-[#0078D4]/10 rounded-lg whitespace-nowrap"
                      >
                        {defaultCompression} auf Subvolumes anwenden
                      </button>
                    </div>
                  </div>

                  {/* Workload Profile Selector */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                    {WORKLOAD_PROFILES.map((wl) => {
                      const active = workloadProfile === wl.id;
                      return (
                        <button
                          key={wl.id}
                          type="button"
                          onClick={() => {
                            setWorkloadProfile(wl.id);
                            setAutoOptimizeMounts(true);
                          }}
                          className={`p-3 rounded-lg border text-left transition-colors ${
                            active
                              ? 'border-[#0078D4] bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-white'
                              : 'border-slate-200 dark:border-white/[0.1] bg-white/60 dark:bg-[#0A0A0A]/60 text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-[#0A0A0A]'
                          }`}
                        >
                          <div className="text-xs font-semibold flex items-center gap-1.5">
                            <Cpu className="w-3.5 h-3.5 text-[#0077e6] dark:text-[#4CC2FF] shrink-0" />
                            {wl.label}
                          </div>
                          <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                            {wl.hint}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Rationale & Live Resulting Mount Options */}
                  <div className="space-y-2 pt-2 border-t border-slate-200/70 dark:border-white/[0.08]">
                    <div className="text-xs font-mono text-slate-800 dark:text-slate-100 bg-white dark:bg-[#050505] border border-slate-200 dark:border-white/[0.1] rounded-lg px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                      <span className="break-all">
                        mount -t btrfs -o <strong className="text-[#0067C0] dark:text-[#4CC2FF]">{activeMountPreviewString}</strong>,subvol=@
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopy('mount-opts', activeMountPreviewString, 'Mount-Optionen')
                        }
                        className="inline-flex items-center gap-1 text-[11px] text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white shrink-0"
                      >
                        {copiedId === 'mount-opts' ? (
                          <Check className="w-3.5 h-3.5 text-emerald-500" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        Kopieren
                      </button>
                    </div>
                    <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
                      {autoMountRec.reasons.map((reason) => (
                        <li key={reason} className="flex items-start gap-2">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                          <span>{reason}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                {/* Fine-grained Manual Overrides */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {[
                    {
                      checked: noatime,
                      set: (v: boolean) => {
                        setAutoOptimizeMounts(false);
                        setNoatime(v);
                      },
                      title: 'noatime (Empfohlen)',
                      desc: 'Verhindert unnötige Metadaten-Schreibvorgänge bei jedem Lesezugriff (schont NVMe/SSD TBW).',
                    },
                    {
                      checked: spaceCacheV2,
                      set: (v: boolean) => {
                        setAutoOptimizeMounts(false);
                        setSpaceCacheV2(v);
                      },
                      title: 'space_cache=v2 (Free-Space-Tree)',
                      desc: 'Schnelleres Mounten großer Btrfs-Volumes und deutlich geringere Fragmentierung.',
                    },
                    {
                      checked: ssdFlag,
                      set: (v: boolean) => {
                        setAutoOptimizeMounts(false);
                        setSsdFlag(v);
                      },
                      title: 'ssd (Flash-Allokator)',
                      desc: 'Optimiert Block-Allokation und Cluster-Größe für NVMe & SATA-SSDs.',
                    },
                    {
                      checked: discardAsync,
                      set: (v: boolean) => {
                        setAutoOptimizeMounts(false);
                        setDiscardAsync(v);
                      },
                      title: 'discard=async (NVMe / SSD TRIM)',
                      desc: 'Asynchrones TRIM im Hintergrund ohne Latenzspitzen bei Löschvorgängen (Kernel ≥ 5.6).',
                    },
                    {
                      checked: stripSubvolId,
                      set: (v: boolean) => {
                        setAutoOptimizeMounts(false);
                        setStripSubvolId(v);
                      },
                      title: 'subvolid= aus /etc/fstab entfernen',
                      desc: 'Kritisch für Snapper-Rollbacks: Bindet Mounts an den Namen (subvol=@) statt an feste IDs.',
                    },
                    {
                      checked: autodefrag,
                      set: (v: boolean) => {
                        setAutoOptimizeMounts(false);
                        setAutodefrag(v);
                      },
                      title: 'autodefrag (für HDD-Spindeln)',
                      desc: 'Defragmentiert kleine Schreibvorgänge automatisch — auf NVMe/NoCoW meist deaktiviert.',
                    },
                    {
                      checked: configureSnapper,
                      set: setConfigureSnapper,
                      title: 'Snapper Timeline- & Cleanup-Timer aktivieren',
                      desc: 'Aktiviert snapper-timeline.timer & snapper-cleanup.timer automatisch nach dem Einrichten.',
                    },
                  ].map((opt) => (
                    <label
                      key={opt.title}
                      className="flex items-start gap-3 p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.09] cursor-pointer hover:bg-slate-50/70 dark:hover:bg-white/[0.03]"
                    >
                      <input
                        type="checkbox"
                        checked={opt.checked}
                        onChange={(e) => opt.set(e.target.checked)}
                        className="mt-0.5 w-4 h-4 accent-[#0078D4] shrink-0"
                      />
                      <div>
                        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {opt.title}
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                          {opt.desc}
                        </div>
                      </div>
                    </label>
                  ))}

                  {/* Compression & Commit Interval Selectors */}
                  <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.09] grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-900 dark:text-slate-100 mb-1">
                        Standard-Kompression
                      </label>
                      <select
                        value={defaultCompression}
                        onChange={(e) => {
                          setAutoOptimizeMounts(false);
                          setDefaultCompression(
                            e.target.value as 'zstd:1' | 'zstd:3' | 'zstd:6' | 'lz4' | 'none'
                          );
                        }}
                        className="w-full px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-[#111111] border border-slate-200 dark:border-white/[0.12] rounded-md text-slate-900 dark:text-slate-100"
                      >
                        <option value="zstd:1">zstd:1 (NVMe Fast)</option>
                        <option value="zstd:3">zstd:3 (Standard)</option>
                        <option value="zstd:6">zstd:6 (Archiv)</option>
                        <option value="lz4">lz4 (Ultra-Low Latency)</option>
                        <option value="none">Keine</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-900 dark:text-slate-100 mb-1">
                        Commit-Intervall
                      </label>
                      <select
                        value={commitIntervalSec}
                        onChange={(e) => {
                          setAutoOptimizeMounts(false);
                          setCommitIntervalSec(Number(e.target.value));
                        }}
                        className="w-full px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-[#111111] border border-slate-200 dark:border-white/[0.12] rounded-md text-slate-900 dark:text-slate-100"
                      >
                        <option value={30}>30 s (Standard)</option>
                        <option value={60}>60 s (K3s / VM)</option>
                        <option value={120}>120 s (Archiv / USV)</option>
                      </select>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* STEP 4: Script Preview, fstab & Create Pool */}
            {wizardStep === 4 && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {connectionMode === 'live-host'
                        ? 'Fertige Btrfs-Konfiguration prüfen & anlegen'
                        : 'Fertige Btrfs-Konfiguration & Ausführungs-Skript'}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono">
                      Label: {poolLabel} · Data: {dataProfile.toUpperCase()} · Metadata:{' '}
                      {metadataProfile.toUpperCase()} · {selectedDevices.length} Laufwerke ·{' '}
                      {activeMountPreviewString}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {connectionMode !== 'live-host' && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            handleCopy(
                              'wizard-script',
                              generatedWizardScript,
                              'Btrfs Einrichtungs-Skript'
                            )
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.12] rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
                        >
                          {copiedId === 'wizard-script' ? (
                            <Check className="w-3.5 h-3.5 text-emerald-500" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          Skript kopieren
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleDownloadText('arctis-btrfs-setup.sh', generatedWizardScript)
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.12] rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
                        >
                          <Download className="w-3.5 h-3.5" />
                          .sh herunterladen
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={handleCreateBtrfsPoolInState}
                      disabled={!hasEnoughDisks}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg disabled:opacity-50"
                    >
                      <Play className="w-3.5 h-3.5" />
                      Btrfs-Pool in ArctisOS anlegen
                    </button>
                  </div>
                </div>

                {connectionMode !== 'live-host' && (
                  <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                    <div className="border border-slate-200 dark:border-white/[0.09] rounded-lg overflow-hidden">
                      <div className="px-4 py-2 bg-slate-50 dark:bg-[#050505] border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between text-xs font-mono text-slate-600 dark:text-slate-300">
                        <span>arctis-btrfs-setup.sh</span>
                        <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                      </div>
                      <pre className="p-4 text-[11px] font-mono text-slate-800 dark:text-slate-200 bg-white dark:bg-[#080808] max-h-[340px] overflow-auto leading-relaxed">
                        {generatedWizardScript}
                      </pre>
                    </div>

                    <div className="border border-slate-200 dark:border-white/[0.09] rounded-lg overflow-hidden">
                      <div className="px-4 py-2 bg-slate-50 dark:bg-[#050505] border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between text-xs font-mono text-slate-600 dark:text-slate-300">
                        <span>/etc/fstab (Snapper-sicher, ohne subvolid)</span>
                        <button
                          type="button"
                          onClick={() =>
                            handleCopy('wizard-fstab', generatedFstab, '/etc/fstab Snippet')
                          }
                          className="inline-flex items-center gap-1 text-[11px] hover:text-slate-900 dark:hover:text-white"
                        >
                          {copiedId === 'wizard-fstab' ? (
                            <Check className="w-3 h-3 text-emerald-500" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          Kopieren
                        </button>
                      </div>
                      <pre className="p-4 text-[11px] font-mono text-slate-800 dark:text-slate-200 bg-white dark:bg-[#080808] max-h-[340px] overflow-auto leading-relaxed">
                        {generatedFstab}
                      </pre>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Wizard Navigation Footer */}
            <div className="pt-4 border-t border-slate-100 dark:border-white/[0.08] flex items-center justify-between">
              <button
                type="button"
                onClick={() => setWizardStep((s) => (s > 1 ? ((s - 1) as WizardStep) : s))}
                disabled={wizardStep === 1}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.12] rounded-lg text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/[0.05] disabled:opacity-40"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Zurück
              </button>

              {wizardStep < 4 ? (
                <button
                  type="button"
                  onClick={() => setWizardStep((s) => (s < 4 ? ((s + 1) as WizardStep) : s))}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg"
                >
                  Weiter
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setMode('diagnostics')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.12] rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
                >
                  <Wrench className="w-3.5 h-3.5" />
                  Zur Btrfs-Diagnose wechseln
                </button>
              )}
            </div>
          </div>
        </section>
      )}

      {/* ==================== MODE A: DIAGNOSTICS & REPAIR CENTER ==================== */}
      {mode === 'diagnostics' && (
        <div className="space-y-6">
          <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
            {/* Diagnostics Control Bar */}
            <div className="px-6 py-4 border-b border-slate-100 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-3">
                <div>
                  <label
                    htmlFor="btrfs-diag-target"
                    className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1"
                  >
                    Ziel-Dateisystem für Btrfs-Prüfung
                  </label>
                  <select
                    id="btrfs-diag-target"
                    value={diagTargetKey}
                    onChange={(e) => setDiagTargetKey(e.target.value)}
                    className="px-3 py-1.5 text-xs font-mono bg-slate-50 dark:bg-[#111111] border border-slate-200 dark:border-white/[0.12] rounded-lg text-slate-900 dark:text-slate-100"
                  >
                    <option value="__root__">System-Root / (ARCTIS_ROOT · Btrfs-on-Root)</option>
                    {btrfsPools.map((pool) => (
                      <option key={pool.id} value={pool.id}>
                        Pool: {pool.name} ({pool.mountpoint} · {pool.topology})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="text-xs font-mono text-slate-500 dark:text-slate-400 pt-4">
                  Gerät: {diagTarget.device} · {lastScanTime}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleRunDiagnostics}
                  disabled={isScanning}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg disabled:opacity-60 whitespace-nowrap"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isScanning ? 'animate-spin' : ''}`} />
                  {isScanning ? 'Prüfe Btrfs-Layout...' : 'Diagnose starten'}
                </button>
                <button
                  type="button"
                  onClick={handleApplySelectedFixes}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/15 rounded-lg whitespace-nowrap"
                >
                  <Check className="w-3.5 h-3.5" />
                  Ausgewählte Fixes anwenden ({selectedRepairIds.length})
                </button>
                <button
                  type="button"
                  onClick={() => setShowEmergencyBlock((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] rounded-lg whitespace-nowrap"
                >
                  <LifeBuoy className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                  Degraded Rescue
                </button>
              </div>
            </div>

            {isLiveHost && (liveDiagError || liveDiagResult) && (
              <div className="px-6 py-4 border-b border-slate-100 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#050505] space-y-3">
                {liveDiagError && (
                  <div className="text-xs text-red-600 dark:text-red-400 font-medium">
                    Live-Kernel-Diagnose Fehler: {liveDiagError}
                  </div>
                )}
                {liveDiagResult && (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        Echte Arch-Host Btrfs-Diagnose ({liveDiagResult.mountpoint})
                      </div>
                      <span className="text-[11px] font-mono text-slate-500">
                        I/O-Fehler gesamt: {liveDiagResult.totalIoErrors} ·{' '}
                        {new Date(liveDiagResult.checkedAt).toLocaleTimeString('de-DE')}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      {liveDiagResult.checks.map((chk) => (
                        <div
                          key={chk.id}
                          className="p-3 rounded-lg bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] text-xs space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-slate-900 dark:text-slate-100">
                              {chk.title}
                            </span>
                            <span
                              className={`font-mono font-semibold text-[11px] ${
                                chk.status === 'CRITICAL'
                                  ? 'text-red-600 dark:text-red-400'
                                  : chk.status === 'WARNING'
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-emerald-600 dark:text-emerald-400'
                              }`}
                            >
                              {chk.status}
                            </span>
                          </div>
                          <div className="text-slate-600 dark:text-slate-300">{chk.finding}</div>
                          <div className="text-[11px] font-mono text-slate-500">{chk.command}</div>
                        </div>
                      ))}
                    </div>
                    <details className="text-xs">
                      <summary className="cursor-pointer font-medium text-[#0067C0] dark:text-[#4CC2FF]">
                        Rohe Kernel-Ausgaben anzeigen (device stats · filesystem df · scrub status)
                      </summary>
                      <pre className="mt-2 p-3 rounded-lg bg-slate-950 text-slate-200 font-mono text-[11px] overflow-x-auto max-h-60 whitespace-pre-wrap">
                        {[
                          `# btrfs device stats ${liveDiagResult.mountpoint}`,
                          liveDiagResult.raw.deviceStats || '(keine Ausgabe)',
                          '',
                          `# btrfs filesystem df ${liveDiagResult.mountpoint}`,
                          liveDiagResult.raw.filesystemDf || '(keine Ausgabe)',
                          '',
                          `# btrfs scrub status ${liveDiagResult.mountpoint}`,
                          liveDiagResult.raw.scrubStatus || '(keine Ausgabe)',
                        ].join('\n')}
                      </pre>
                    </details>
                  </div>
                )}
              </div>
            )}

            {/* Diagnostic Checks List */}
            <div className="divide-y divide-slate-100 dark:divide-white/[0.08]">
              {diagnosticChecks.map((check) => {
                const isSelected = selectedRepairIds.includes(check.id);
                const isExpanded = expandedCheckId === check.id;
                const statusMeta =
                  check.status === 'KRITISCH'
                    ? {
                        icon: <XCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />,
                        text: 'Kritisch',
                        textClass: 'text-red-600 dark:text-red-400',
                      }
                    : check.status === 'WARNUNG'
                      ? {
                          icon: (
                            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                          ),
                          text: 'Warnung',
                          textClass: 'text-amber-600 dark:text-amber-400',
                        }
                      : {
                          icon: (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          ),
                          text: 'OK',
                          textClass: 'text-emerald-700 dark:text-emerald-400',
                        };

                return (
                  <div key={check.id} className="px-6 py-4">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleRepairSelection(check.id)}
                          aria-label={`${check.title} in Reparatur-Skript aufnehmen`}
                          className="mt-1 w-4 h-4 rounded border-slate-300 dark:border-white/20 accent-[#0078D4] shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            {statusMeta.icon}
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedCheckId(isExpanded ? null : check.id)
                              }
                              className="text-sm font-semibold text-slate-900 dark:text-slate-100 hover:text-[#0067C0] dark:hover:text-[#4CC2FF] text-left"
                            >
                              {check.title}
                            </button>
                            <span className={`text-xs font-mono font-semibold ${statusMeta.textClass}`}>
                              {statusMeta.text}
                            </span>
                            <span className="text-xs text-slate-400 dark:text-slate-500">·</span>
                            <span className="text-xs text-slate-500 dark:text-slate-400">
                              {check.category}
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                            {check.summary}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 pl-7 sm:pl-0">
                        <button
                          type="button"
                          onClick={() =>
                            handleCopy(`inspect-${check.id}`, check.inspectCmd, 'Prüfbefehl')
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-mono border border-slate-200 dark:border-white/[0.12] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/[0.06] rounded-md"
                        >
                          {copiedId === `inspect-${check.id}` ? (
                            <Check className="w-3 h-3 text-emerald-500" />
                          ) : (
                            <Terminal className="w-3 h-3" />
                          )}
                          Prüfbefehl
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedCheckId(isExpanded ? null : check.id)
                          }
                          className="px-2.5 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                        >
                          {isExpanded ? 'Ausblenden' : 'Details'}
                        </button>
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="mt-3 ml-7 pt-3 border-t border-slate-100 dark:border-white/[0.07] space-y-2.5 text-xs">
                        <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                          {check.detail}
                        </p>
                        {connectionMode !== 'live-host' && (
                          <div className="font-mono text-[11px] bg-slate-50 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.09] rounded-lg p-3 overflow-x-auto text-slate-800 dark:text-slate-200">
                            <div className="text-[10px] text-slate-500 dark:text-slate-400 mb-1">
                              # Diagnose-Befehl (SSH / Root-Shell):
                            </div>
                            <div>{check.inspectCmd}</div>
                            <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-2.5 mb-1">
                              # Automatischer Reparatur-Block:
                            </div>
                            <pre className="whitespace-pre-wrap">{check.fixSnippet}</pre>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* Optional Emergency Read-Only Degraded Recovery Panel */}
          {showEmergencyBlock && (
            <section className="bg-white dark:bg-[#0A0A0A] border border-amber-500/35 rounded-xl overflow-hidden">
              <div className="px-6 py-3.5 border-b border-slate-100 dark:border-white/[0.08] flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <LifeBuoy className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Notfall-Wiederherstellung (Degraded Read-Only Mount &amp; Disk-Tausch)
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    handleCopy('btrfs-rescue', emergencyCommands, 'Rescue-Befehle')
                  }
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium border border-slate-200 dark:border-white/[0.12] rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
                >
                  {copiedId === 'btrfs-rescue' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  Kopieren
                </button>
              </div>
              <pre className="px-6 py-4 text-xs font-mono text-slate-800 dark:text-slate-200 bg-slate-50/70 dark:bg-[#050505] overflow-x-auto leading-relaxed">
                {emergencyCommands}
              </pre>
            </section>
          )}

          {/* Generated Repair Script Output (Mockup/Preview only) */}
          {connectionMode !== 'live-host' && (
            <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-100 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                    Generiertes Btrfs-Reparatur-Skript (arctis-btrfs-repair.sh)
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono">
                    Enthält {selectedRepairIds.length} ausgewählte Fixes · direkt per SSH auf dem NAS ausführbar
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      handleCopy(
                        'repair-script',
                        generatedRepairScript,
                        'Btrfs-Reparatur-Skript'
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] rounded-lg"
                  >
                    {copiedId === 'repair-script' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-500" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    Kopieren
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handleDownloadText('arctis-btrfs-repair.sh', generatedRepairScript)
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg"
                  >
                    <Download className="w-3.5 h-3.5" />
                    arctis-btrfs-repair.sh herunterladen
                  </button>
                </div>
              </div>
              <pre className="px-6 py-4 text-xs font-mono text-slate-800 dark:text-slate-200 bg-slate-50/70 dark:bg-[#050505] max-h-[340px] overflow-auto leading-relaxed">
                {generatedRepairScript}
              </pre>
            </section>
          )}
        </div>
      )}

      {/* v3.3.0 Guided 1-Klick Pflegeprofile OR Expert Checklist */}
      {viewMode === 'expert' ? (
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-3">
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              Experten-Checkliste: Btrfs Scrub, Balance &amp; Subvolume-Pflege
            </div>
            <ul className="space-y-2.5 text-xs text-slate-700 dark:text-slate-300">
              {BTRFS_EXPERT_CHECKLIST.map((item, idx) => (
                <li key={idx} className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-3">
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Terminal className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              Arch Linux CLI-Referenz (`btrfs scrub`, `balance`, `device stats`)
            </div>
            <div className="space-y-2.5">
              {BTRFS_EXPERT_CLI.map((entry) => (
                <div
                  key={entry.id}
                  className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#050505] space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-slate-700 dark:text-slate-300">{entry.label}</span>
                    <button
                      type="button"
                      onClick={() => handleCopy(entry.id, entry.cmd, entry.label)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-200 dark:border-white/15 text-[11px] text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-white/10"
                    >
                      {copiedId === entry.id ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                      {copiedId === entry.id ? 'Kopiert' : 'Kopieren'}
                    </button>
                  </div>
                  <code className="block text-[11px] font-mono text-slate-900 dark:text-slate-100 break-all">
                    {entry.cmd}
                  </code>
                </div>
              ))}
            </div>
          </div>
        </section>
      ) : (
        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs">
            <div className="font-semibold text-slate-900 dark:text-slate-100">
              1-Klick Btrfs-Pflegeprofile (Scrub, Schonend-Balance &amp; Subvolume-Diagnose)
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              Wiederkehrende Btrfs-Wartung direkt auf bestehenden Pools ausführen oder in die Diagnose springen.
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const targetPool = btrfsPools[0];
                if (targetPool) {
                  onTriggerScrub(targetPool.id);
                } else {
                  setMode('diagnostics');
                  onNotify('Kein Btrfs-Pool im Bestand — Btrfs-Diagnoseansicht geöffnet.');
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/15 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.05]"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              Voll-Scrub starten
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('diagnostics');
                onNotify('Schonend-Balance-Profil (-dusage=50 -musage=25) in der Btrfs-Diagnose bereitgestellt.');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/15 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.05]"
            >
              <Wrench className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
              Schonend-Balance (-dusage=50)
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('wizard');
                setWizardStep(2);
                onNotify('Subvolume- & Snapshot-Vorlagen im Schritt 2 geöffnet.');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/15 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.05]"
            >
              <Layers className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
              Subvolume-Check
            </button>
          </div>
        </section>
      )}
    </div>
  );
};
