import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  FileCode2,
  Filter,
  HardDrive,
  History,
  Lock,
  Package,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  Server,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Trash2,
  Unlock,
} from 'lucide-react';
import { BootEnvironment, NasState, NavSectionId } from '../../types/nas';
import { LiveConnectionMode } from '../../utils/liveHostClient';
import { PacmanLiveUpgradePanel } from './PacmanLiveUpgradePanel';
import { PreFlightGuardPanel } from './PreFlightGuardPanel';
import { LiveArchPackageKernelPanel } from './LiveArchPackageKernelPanel';
import { LiveWebuiUpdaterPanel } from './LiveWebuiUpdaterPanel';
import { ArchUpgradeGuardPanel } from './ArchUpgradeGuardPanel';

interface PacmanUpdatesViewProps {
  state: NasState;
  onUpdateKernel: (kernel: string) => void;
  onAddBootEnvironment: (env: BootEnvironment) => void;
  onNavigate: (section: NavSectionId) => void;
  onNotify: (message: string) => void;
  connectionMode?: LiveConnectionMode;
  adminToken?: string | null;
  onRequireAuth?: () => void;
  onRefreshLiveHost?: () => void;
}

type PacmanRepo = 'core' | 'extra' | 'archzfs';

interface PacmanPackageUpdate {
  id: string;
  name: string;
  repo: PacmanRepo;
  currentVersion: string;
  newVersion: string;
  downloadMb: number;
  installedDeltaMb: number;
  description: string;
  securityAdvisory?: string;
  requiresReboot?: boolean;
  triggersDkms?: boolean;
  category: 'Kernel & Storage' | 'Netzwerk & Sicherheit' | 'Dienste & Container' | 'System & Tools';
}

interface PacmanUpdateHistoryEntry {
  id: string;
  timestamp: string;
  command: string;
  packagesCount: number;
  packagesSummary: string[];
  preSnapshotName: string | null;
  durationSec: number;
  status: 'Erfolgreich' | 'Warnung';
  note: string;
}

interface PacmanSettingsState {
  parallelDownloads: 1 | 3 | 5 | 10;
  autoCheckSchedule: 'hourly' | '6h' | 'daily' | 'disabled';
  mirrorCountries: 'DE' | 'DE,AT,CH' | 'EU';
  createPreSnapshot: boolean;
  verifyZfsDkms: boolean;
  keepCacheVersions: 1 | 2 | 3;
  ignorePkgs: string[];
}

interface PersistedPacmanState {
  pendingUpdates: PacmanPackageUpdate[];
  history: PacmanUpdateHistoryEntry[];
  settings: PacmanSettingsState;
  lastSyncAt: string;
  cacheSizeMb: number;
  orphanPackages: string[];
  rebootRequired: boolean;
  pendingKernelVersion: string | null;
}

const PACMAN_STORAGE_KEY = 'arctisos_pacman_updates_v1';

const INITIAL_PENDING_UPDATES: PacmanPackageUpdate[] = [
  {
    id: 'pkg-linux',
    name: 'linux',
    repo: 'core',
    currentVersion: '6.12.4.arch1-1',
    newVersion: '6.12.7.arch1-1',
    downloadMb: 138.4,
    installedDeltaMb: 1.8,
    description: 'Arch Linux Mainline Kernel und Kernmodule',
    securityAdvisory: 'CVE-2026-1042 (io_uring / netfilter)',
    requiresReboot: true,
    triggersDkms: true,
    category: 'Kernel & Storage',
  },
  {
    id: 'pkg-linux-headers',
    name: 'linux-headers',
    repo: 'core',
    currentVersion: '6.12.4.arch1-1',
    newVersion: '6.12.7.arch1-1',
    downloadMb: 44.2,
    installedDeltaMb: 0.4,
    description: 'Kernel-Header und Skripte für DKMS-Modulbau (ZFS / NIC)',
    requiresReboot: true,
    triggersDkms: true,
    category: 'Kernel & Storage',
  },
  {
    id: 'pkg-zfs-dkms',
    name: 'zfs-dkms',
    repo: 'archzfs',
    currentVersion: '2.2.7-1',
    newVersion: '2.2.7-2',
    downloadMb: 18.6,
    installedDeltaMb: 0.2,
    description: 'OpenZFS Kernel-Module (DKMS, kompatibel mit Linux 6.12)',
    triggersDkms: true,
    category: 'Kernel & Storage',
  },
  {
    id: 'pkg-zfs-utils',
    name: 'zfs-utils',
    repo: 'archzfs',
    currentVersion: '2.2.7-1',
    newVersion: '2.2.7-2',
    downloadMb: 4.9,
    installedDeltaMb: 0.1,
    description: 'OpenZFS Userspace Werkzeuge (zpool, zfs, zed)',
    category: 'Kernel & Storage',
  },
  {
    id: 'pkg-systemd',
    name: 'systemd',
    repo: 'core',
    currentVersion: '257.1-1',
    newVersion: '257.2-1',
    downloadMb: 9.8,
    installedDeltaMb: 0.3,
    description: 'System- und Dienstemanager inkl. systemd-networkd & journald',
    securityAdvisory: 'ASA-202612-03',
    requiresReboot: true,
    category: 'System & Tools',
  },
  {
    id: 'pkg-openssh',
    name: 'openssh',
    repo: 'core',
    currentVersion: '9.9p1-2',
    newVersion: '9.9p2-1',
    downloadMb: 1.4,
    installedDeltaMb: 0.05,
    description: 'OpenSSH Server & SFTP-Subsystem mit ML-KEM-768 PQC KEX',
    securityAdvisory: 'ASA-202612-05',
    category: 'Netzwerk & Sicherheit',
  },
  {
    id: 'pkg-samba',
    name: 'samba',
    repo: 'extra',
    currentVersion: '4.21.2-1',
    newVersion: '4.21.3-1',
    downloadMb: 11.2,
    installedDeltaMb: 0.3,
    description: 'SMB3 Multichannel & Active Directory Dateidienst',
    securityAdvisory: 'CVE-2026-0891 (SMB3 Signing)',
    category: 'Dienste & Container',
  },
  {
    id: 'pkg-nginx',
    name: 'nginx',
    repo: 'extra',
    currentVersion: '1.26.2-2',
    newVersion: '1.26.3-1',
    downloadMb: 0.9,
    installedDeltaMb: 0.02,
    description: 'WebGUI Reverse-Proxy & WebDAV / ACME HTTP-01 Server',
    securityAdvisory: 'ASA-202612-07',
    category: 'Netzwerk & Sicherheit',
  },
  {
    id: 'pkg-docker',
    name: 'docker',
    repo: 'extra',
    currentVersion: '1:27.4.0-1',
    newVersion: '1:27.4.1-1',
    downloadMb: 31.5,
    installedDeltaMb: 0.7,
    description: 'Container-Runtime für Stacks, Portainer & LXDE-Container',
    category: 'Dienste & Container',
  },
  {
    id: 'pkg-smartmontools',
    name: 'smartmontools',
    repo: 'extra',
    currentVersion: '7.4-2',
    newVersion: '7.4-3',
    downloadMb: 0.7,
    installedDeltaMb: 0.05,
    description: 'Aktualisierte NVMe/SATA Laufwerksdatenbank (drivedb.h)',
    category: 'Kernel & Storage',
  },
  {
    id: 'pkg-nvme-cli',
    name: 'nvme-cli',
    repo: 'extra',
    currentVersion: '2.11-1',
    newVersion: '2.11-2',
    downloadMb: 1.1,
    installedDeltaMb: 0.04,
    description: 'NVMe Management-CLI für Log Page 0x02 & Telemetrie',
    category: 'Kernel & Storage',
  },
  {
    id: 'pkg-wireguard-tools',
    name: 'wireguard-tools',
    repo: 'extra',
    currentVersion: '1.0.20210914-2',
    newVersion: '1.0.20210914-3',
    downloadMb: 0.2,
    installedDeltaMb: 0.01,
    description: 'WireGuard Userspace Steuerung (wg, wg-quick)',
    category: 'Netzwerk & Sicherheit',
  },
  {
    id: 'pkg-lm-sensors',
    name: 'lm_sensors',
    repo: 'extra',
    currentVersion: '1:3.6.0.r41.g31d1f125-3',
    newVersion: '1:3.6.0.r41.g31d1f125-4',
    downloadMb: 0.3,
    installedDeltaMb: 0.01,
    description: 'Hardware-Sensoren, PWM-Lüftersteuerung & hwmon Tools',
    category: 'System & Tools',
  },
];

const INITIAL_HISTORY: PacmanUpdateHistoryEntry[] = [
  {
    id: 'hist-1',
    timestamp: '02.12.2026 03:18',
    command: 'pacman -Syu --noconfirm',
    packagesCount: 19,
    packagesSummary: [
      'linux (6.12.1.arch1-1 -> 6.12.4.arch1-1)',
      'zfs-dkms (2.2.6-2 -> 2.2.7-1)',
      'zfs-utils (2.2.6-2 -> 2.2.7-1)',
      'openssl (3.4.0-1 -> 3.4.0-2)',
      'btrfs-progs (6.11-1 -> 6.12-1)',
    ],
    preSnapshotName: 'arctis-pre-pacman-20261202-0315',
    durationSec: 64,
    status: 'Erfolgreich',
    note: 'DKMS-Build (zfs/2.2.7) & mkinitcpio -P ohne Fehler abgeschlossen.',
  },
  {
    id: 'hist-2',
    timestamp: '19.11.2026 22:04',
    command: 'pacman -Syu --noconfirm',
    packagesCount: 11,
    packagesSummary: [
      'samba (4.21.1-1 -> 4.21.2-1)',
      'docker-compose (2.30.3-1 -> 2.31.0-1)',
      'rclone (1.68.1-1 -> 1.68.2-1)',
      'tailscale (1.76.6-1 -> 1.78.1-1)',
    ],
    preSnapshotName: 'arctis-pre-pacman-20261119-2202',
    durationSec: 28,
    status: 'Erfolgreich',
    note: 'Dienste smbd & tailscaled sauber neu geladen.',
  },
];

const DEFAULT_SETTINGS: PacmanSettingsState = {
  parallelDownloads: 5,
  autoCheckSchedule: 'daily',
  mirrorCountries: 'DE,AT,CH',
  createPreSnapshot: true,
  verifyZfsDkms: true,
  keepCacheVersions: 2,
  ignorePkgs: [],
};

const DEFAULT_PERSISTED: PersistedPacmanState = {
  pendingUpdates: INITIAL_PENDING_UPDATES,
  history: INITIAL_HISTORY,
  settings: DEFAULT_SETTINGS,
  lastSyncAt: 'Heute, 04:30 Uhr',
  cacheSizeMb: 1842,
  orphanPackages: ['liburing-docs', 'python-legacy-cgi', 'go-tools-old'],
  rebootRequired: false,
  pendingKernelVersion: null,
};

function loadPacmanState(): PersistedPacmanState {
  try {
    const raw = window.localStorage.getItem(PACMAN_STORAGE_KEY);
    if (!raw) return DEFAULT_PERSISTED;
    const parsed = JSON.parse(raw) as Partial<PersistedPacmanState>;
    return {
      ...DEFAULT_PERSISTED,
      ...parsed,
      settings: {
        ...DEFAULT_SETTINGS,
        ...(parsed.settings ?? {}),
      },
    };
  } catch {
    return DEFAULT_PERSISTED;
  }
}

function formatNowDe(): string {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const yyyy = now.getFullYear();
  const hh = String(now.getHours()).padStart(2, '0');
  const min = String(now.getMinutes()).padStart(2, '0');
  return `${dd}.${mm}.${yyyy} ${hh}:${min}`;
}

function formatSnapshotStamp(): string {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const min = String(now.getMinutes()).padStart(2, '0');
  return `${yyyy}${mm}${dd}-${hh}${min}`;
}

function downloadTextFile(filename: string, content: string) {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export const PacmanUpdatesView: React.FC<PacmanUpdatesViewProps> = ({
  state,
  onUpdateKernel,
  onAddBootEnvironment,
  onNavigate,
  onNotify,
  connectionMode = 'preview',
  adminToken = null,
  onRequireAuth,
  onRefreshLiveHost,
}) => {
  const [pacmanState, setPacmanState] = useState<PersistedPacmanState>(loadPacmanState);
  const [activeTab, setActiveTab] = useState<'updates' | 'history' | 'settings'>('updates');
  const [repoFilter, setRepoFilter] = useState<'all' | PacmanRepo>('all');
  const [securityOnly, setSecurityOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    loadPacmanState()
      .pendingUpdates.filter((p) => !loadPacmanState().settings.ignorePkgs.includes(p.name))
      .map((p) => p.id)
  );
  const [expandedHistoryId, setExpandedHistoryId] = useState<string | null>(null);
  const [newIgnorePkgInput, setNewIgnorePkgInput] = useState('');
  const [runningTask, setRunningTask] = useState<
    null | 'sync' | 'upgrade' | 'paccache' | 'orphans' | 'reflector'
  >(null);
  const [taskProgressPct, setTaskProgressPct] = useState(0);
  const [terminalLines, setTerminalLines] = useState<string[]>([
    `[arctis-pacman] Bereit auf ${state.hostname} (Pacman 7.0.0 · libalpm 15.0.0)`,
    `[arctis-pacman] Aktivierte Repositories: [core], [extra], [archzfs]`,
    `[arctis-pacman] Kernel aktiv: ${state.archKernel}`,
  ]);

  const terminalEndRef = useRef<HTMLDivElement>(null);
  const timersRef = useRef<number[]>([]);

  useEffect(() => {
    try {
      window.localStorage.setItem(PACMAN_STORAGE_KEY, JSON.stringify(pacmanState));
    } catch {
      // Ignore quota errors
    }
  }, [pacmanState]);

  useEffect(() => {
    terminalEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [terminalLines]);

  useEffect(() => {
    return () => {
      timersRef.current.forEach((id) => window.clearTimeout(id));
      timersRef.current = [];
    };
  }, []);

  const appendLog = (line: string) => {
    setTerminalLines((prev) => [...prev.slice(-140), line]);
  };

  const runScriptedSteps = (
    task: NonNullable<typeof runningTask>,
    steps: Array<{ delayMs: number; pct: number; line: string }>,
    onComplete: () => void
  ) => {
    if (runningTask) return;
    setRunningTask(task);
    setTaskProgressPct(4);
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];

    steps.forEach((step) => {
      const id = window.setTimeout(() => {
        setTaskProgressPct(step.pct);
        appendLog(step.line);
      }, step.delayMs);
      timersRef.current.push(id);
    });

    const totalMs = (steps[steps.length - 1]?.delayMs ?? 400) + 320;
    const finishId = window.setTimeout(() => {
      setTaskProgressPct(100);
      setRunningTask(null);
      onComplete();
    }, totalMs);
    timersRef.current.push(finishId);
  };

  const { pendingUpdates, history, settings, lastSyncAt, cacheSizeMb, orphanPackages, rebootRequired } =
    pacmanState;

  const actionableUpdates = useMemo(
    () => pendingUpdates.filter((p) => !settings.ignorePkgs.includes(p.name)),
    [pendingUpdates, settings.ignorePkgs]
  );

  const selectedPackages = useMemo(
    () =>
      actionableUpdates.filter((p) => selectedIds.includes(p.id)),
    [actionableUpdates, selectedIds]
  );

  const securityCount = useMemo(
    () => actionableUpdates.filter((p) => Boolean(p.securityAdvisory)).length,
    [actionableUpdates]
  );

  const totalDownloadMb = useMemo(
    () => selectedPackages.reduce((sum, p) => sum + p.downloadMb, 0),
    [selectedPackages]
  );

  const filteredUpdates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return pendingUpdates.filter((pkg) => {
      if (repoFilter !== 'all' && pkg.repo !== repoFilter) return false;
      if (securityOnly && !pkg.securityAdvisory) return false;
      if (
        q &&
        !pkg.name.toLowerCase().includes(q) &&
        !pkg.description.toLowerCase().includes(q) &&
        !pkg.repo.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [pendingUpdates, repoFilter, securityOnly, searchQuery]);

  const isPartialUpgradeSelection =
    selectedPackages.length > 0 && selectedPackages.length < actionableUpdates.length;

  const zfsKernelPairWarning = useMemo(() => {
    const hasLinux = selectedPackages.some((p) => p.name === 'linux');
    const hasZfsPending = pendingUpdates.some((p) => p.name === 'zfs-dkms');
    const hasZfsSelected = selectedPackages.some((p) => p.name === 'zfs-dkms');
    return hasLinux && hasZfsPending && !hasZfsSelected;
  }, [selectedPackages, pendingUpdates]);

  const handleToggleSelectAll = () => {
    const visibleActionable = filteredUpdates.filter(
      (p) => !settings.ignorePkgs.includes(p.name)
    );
    const allSelected =
      visibleActionable.length > 0 &&
      visibleActionable.every((p) => selectedIds.includes(p.id));
    if (allSelected) {
      setSelectedIds((prev) =>
        prev.filter((id) => !visibleActionable.some((v) => v.id === id))
      );
    } else {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        visibleActionable.forEach((v) => next.add(v.id));
        return Array.from(next);
      });
    }
  };

  const handleTogglePkgSelection = (pkgId: string) => {
    setSelectedIds((prev) =>
      prev.includes(pkgId) ? prev.filter((id) => id !== pkgId) : [...prev, pkgId]
    );
  };

  const handleToggleIgnorePkg = (pkgName: string) => {
    const currentlyIgnored = settings.ignorePkgs.includes(pkgName);
    const nextIgnored = currentlyIgnored
      ? settings.ignorePkgs.filter((name) => name !== pkgName)
      : [...settings.ignorePkgs, pkgName];

    setPacmanState((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        ignorePkgs: nextIgnored,
      },
    }));

    const matchingPkg = pendingUpdates.find((p) => p.name === pkgName);
    if (matchingPkg) {
      setSelectedIds((prev) =>
        currentlyIgnored
          ? Array.from(new Set([...prev, matchingPkg.id]))
          : prev.filter((id) => id !== matchingPkg.id)
      );
    }

    onNotify(
      currentlyIgnored
        ? `Paket „${pkgName}“ aus IgnorePkg entfernt.`
        : `Paket „${pkgName}“ zu IgnorePkg hinzugefügt (wird bei Updates zurückgehalten).`
    );
  };

  const handleSyncDatabases = () => {
    const stamp = formatNowDe();
    const currentlyEmpty = pendingUpdates.length === 0;
    const steps: Array<{ delayMs: number; pct: number; line: string }> = [
      { delayMs: 120, pct: 15, line: `$ sudo pacman -Sy --noconfirm && checkupdates` },
      { delayMs: 360, pct: 38, line: `:: Synchronisiere Paketdatenbanken...` },
      { delayMs: 620, pct: 58, line: ` core wird heruntergeladen... (116,4 KiB)` },
      { delayMs: 880, pct: 76, line: ` extra wird heruntergeladen... (7,8 MiB)` },
      { delayMs: 1120, pct: 92, line: ` archzfs wird heruntergeladen... (14,2 KiB)` },
      {
        delayMs: 1380,
        pct: 100,
        line: currentlyEmpty
          ? `:: Keine neuen Pakete in [core], [extra] oder [archzfs] gefunden. System ist aktuell.`
          : `:: ${actionableUpdates.length} Paket-Updates verfügbar (${securityCount} Sicherheits-Updates).`,
      },
    ];

    runScriptedSteps('sync', steps, () => {
      setPacmanState((prev) => ({
        ...prev,
        lastSyncAt: stamp,
      }));
      onNotify(
        currentlyEmpty
          ? 'Paketdatenbanken synchronisiert — ArctisOS ist auf dem neuesten Stand.'
          : `Paketdatenbanken synchronisiert — ${actionableUpdates.length} Updates bereit.`
      );
    });
  };

  const handleRunSystemUpgrade = (forceAllActionable = false) => {
    const targets = forceAllActionable ? actionableUpdates : selectedPackages;
    if (targets.length === 0) {
      onNotify('Keine Pakete für das Upgrade ausgewählt.');
      return;
    }

    if (forceAllActionable) {
      setSelectedIds(actionableUpdates.map((p) => p.id));
    }

    const snapStamp = formatSnapshotStamp();
    const preSnapshotName = settings.createPreSnapshot
      ? `arctis-pre-pacman-${snapStamp}`
      : null;

    const upgradesKernel = targets.find((p) => p.name === 'linux');
    const upgradesZfs = targets.find((p) => p.name === 'zfs-dkms');
    const triggersDkms = targets.some((p) => p.triggersDkms);
    const needsReboot = targets.some((p) => p.requiresReboot);
    const totalMb = targets.reduce((sum, p) => sum + p.downloadMb, 0);

    const ignoreFlag =
      settings.ignorePkgs.length > 0 ? ` --ignore ${settings.ignorePkgs.join(',')}` : '';
    const isFull = targets.length === actionableUpdates.length;
    const cmdLine = isFull
      ? `sudo pacman -Syu --noconfirm${ignoreFlag}`
      : `sudo pacman -S --needed --noconfirm ${targets.map((p) => p.name).join(' ')}`;

    const steps: Array<{ delayMs: number; pct: number; line: string }> = [];
    let t = 120;

    if (preSnapshotName) {
      steps.push({
        delayMs: t,
        pct: 8,
        line: `[Boot-Environment] Erstelle Pre-Update Snapshot: zfs snapshot zroot/ROOT/arctis@${preSnapshotName}`,
      });
      t += 320;
      steps.push({
        delayMs: t,
        pct: 15,
        line: `[Boot-Environment] Snapshot ${preSnapshotName} erfolgreich in ZFSBootMenu registriert.`,
      });
      t += 280;
    }

    steps.push({
      delayMs: t,
      pct: 22,
      line: `$ ${cmdLine}`,
    });
    t += 280;

    steps.push({
      delayMs: t,
      pct: 32,
      line: `:: Starte vollständige Systemaktualisierung (${targets.length} Pakete, ${totalMb.toFixed(1)} MiB Download, ParallelDownloads=${settings.parallelDownloads})...`,
    });
    t += 340;

    steps.push({
      delayMs: t,
      pct: 46,
      line: `:: Prüfe Schlüssel im Schlüsselbund & Paketintegrität (PGP SHA-256)... OK`,
    });
    t += 320;

    const previewNames = targets.slice(0, 6);
    previewNames.forEach((pkg, idx) => {
      steps.push({
        delayMs: t,
        pct: 52 + idx * 4,
        line: `(${idx + 1}/${targets.length}) Aktualisiere ${pkg.name} (${pkg.currentVersion} -> ${pkg.newVersion})...`,
      });
      t += 210;
    });

    if (targets.length > previewNames.length) {
      steps.push({
        delayMs: t,
        pct: 78,
        line: `(${targets.length}/${targets.length}) Weitere ${targets.length - previewNames.length} Pakete erfolgreich entpackt und aktualisiert.`,
      });
      t += 250;
    }

    if (triggersDkms && settings.verifyZfsDkms) {
      const targetKernelShort = upgradesKernel
        ? upgradesKernel.newVersion.replace('.arch1', '-arch1')
        : state.archKernel.split(' ')[0];
      steps.push({
        delayMs: t,
        pct: 85,
        line: `[ALPM Hook] 70-dkms-install.hook: Baue zfs/${upgradesZfs?.newVersion.split('-')[0] ?? '2.2.7'} für Kernel ${targetKernelShort}... OK`,
      });
      t += 340;
      steps.push({
        delayMs: t,
        pct: 92,
        line: `[ALPM Hook] 90-mkinitcpio-install.hook: Erzeuge initramfs-linux.img & Fallback-Image... OK`,
      });
      t += 300;
    }

    steps.push({
      delayMs: t,
      pct: 97,
      line: `[ALPM Hook] Dienste geprüft (smbd, sshd, nginx, dockerd, smartd).`,
    });
    t += 240;

    steps.push({
      delayMs: t,
      pct: 100,
      line: needsReboot
        ? `:: Systemaktualisierung abgeschlossen. Hinweis: Kernel/systemd aktualisiert — geplanter Neustart empfohlen.`
        : `:: Systemaktualisierung erfolgreich abgeschlossen (0 Fehler).`,
    });

    runScriptedSteps('upgrade', steps, () => {
      const upgradedIds = new Set(targets.map((p) => p.id));
      const newKernelLabel = upgradesKernel
        ? `${upgradesKernel.newVersion.replace('.arch1', '-arch1')} (zfs-dkms ${
            upgradesZfs ? upgradesZfs.newVersion.split('-')[0] : '2.2.7'
          })`
        : null;

      if (preSnapshotName) {
        onAddBootEnvironment({
          id: `be-pacman-${Date.now()}`,
          name: preSnapshotName,
          datasetOrSubvol: `zroot/ROOT/arctis@${preSnapshotName}`,
          fsType: 'ZFS',
          kernelVersion: state.archKernel.split(' ')[0],
          createdAt: formatNowDe(),
          sizeMb: Math.round(420 + totalMb * 0.6),
          activeNow: false,
          activeNextBoot: false,
          protected: true,
          note: `Automatischer Pre-Update Snapshot vor pacman -Syu (${targets.length} Pakete)`,
        });
      }

      if (newKernelLabel) {
        onUpdateKernel(newKernelLabel);
      }

      const historyEntry: PacmanUpdateHistoryEntry = {
        id: `hist-${Date.now()}`,
        timestamp: formatNowDe(),
        command: cmdLine,
        packagesCount: targets.length,
        packagesSummary: targets.map(
          (p) => `${p.name} (${p.currentVersion} -> ${p.newVersion})`
        ),
        preSnapshotName,
        durationSec: Math.max(12, Math.round(targets.length * 4.5 + (triggersDkms ? 24 : 0))),
        status: 'Erfolgreich',
        note: triggersDkms
          ? 'OpenZFS DKMS-Module & initramfs erfolgreich neu gebaut.'
          : 'Alle Pakete verifiziert und Dienste ohne Unterbrechung neu geladen.',
      };

      setPacmanState((prev) => ({
        ...prev,
        pendingUpdates: prev.pendingUpdates.filter((p) => !upgradedIds.has(p.id)),
        history: [historyEntry, ...prev.history],
        cacheSizeMb: Math.round(prev.cacheSizeMb + totalMb),
        lastSyncAt: formatNowDe(),
        rebootRequired: prev.rebootRequired || needsReboot,
        pendingKernelVersion: newKernelLabel ?? prev.pendingKernelVersion,
      }));

      setSelectedIds((prev) => prev.filter((id) => !upgradedIds.has(id)));

      onNotify(
        preSnapshotName
          ? `${targets.length} Pakete via Pacman aktualisiert (Boot-Snapshot ${preSnapshotName} gesichert).`
          : `${targets.length} Pakete erfolgreich via Pacman aktualisiert.`
      );
    });
  };

  const handleCleanCache = () => {
    const freedMb = Math.max(0, cacheSizeMb - 340);
    if (freedMb <= 40) {
      onNotify('Pacman Paket-Cache ist bereits optimal bereinigt.');
      return;
    }
    runScriptedSteps(
      'paccache',
      [
        {
          delayMs: 120,
          pct: 25,
          line: `$ sudo paccache -rk${settings.keepCacheVersions} && sudo paccache -ruk0`,
        },
        {
          delayMs: 520,
          pct: 70,
          line: `==> Prüfe /var/cache/pacman/pkg (behalte letzte ${settings.keepCacheVersions} Versionen pro Paket)...`,
        },
        {
          delayMs: 920,
          pct: 100,
          line: `==> finished: ${Math.round(freedMb / 14)} Pakete entfernt (${freedMb} MiB freigegeben).`,
        },
      ],
      () => {
        setPacmanState((prev) => ({ ...prev, cacheSizeMb: 340 }));
        onNotify(`Pacman Paket-Cache bereinigt (${freedMb} MiB freigegeben).`);
      }
    );
  };

  const handleRemoveOrphans = () => {
    if (orphanPackages.length === 0) {
      onNotify('Keine verwaisten Pakete (pacman -Qtdq) vorhanden.');
      return;
    }
    const list = orphanPackages.join(' ');
    runScriptedSteps(
      'orphans',
      [
        { delayMs: 120, pct: 30, line: `$ sudo pacman -Rns --noconfirm $(pacman -Qtdq)` },
        { delayMs: 480, pct: 70, line: `:: Entferne verwaiste Abhängigkeiten: ${list}` },
        { delayMs: 880, pct: 100, line: `:: ${orphanPackages.length} verwaiste Pakete sauber entfernt.` },
      ],
      () => {
        setPacmanState((prev) => ({ ...prev, orphanPackages: [] }));
        onNotify(`${orphanPackages.length} verwaiste Pakete entfernt.`);
      }
    );
  };

  const handleOptimizeMirrors = () => {
    runScriptedSteps(
      'reflector',
      [
        {
          delayMs: 120,
          pct: 20,
          line: `$ sudo reflector --country ${settings.mirrorCountries} --protocol https --latest 12 --sort rate --save /etc/pacman.d/mirrorlist`,
        },
        { delayMs: 520, pct: 60, line: `:: Teste Latenz & Durchsatz für HTTPS-Spiegelserver (${settings.mirrorCountries})...` },
        {
          delayMs: 960,
          pct: 100,
          line: `:: /etc/pacman.d/mirrorlist aktualisiert (Top Mirror: mirror.hetzner.com · 114,8 MiB/s).`,
        },
      ],
      () => {
        onNotify(`Arch-Mirrorlist (${settings.mirrorCountries}) mit Reflector optimiert.`);
      }
    );
  };

  const handleSimulateNewWave = () => {
    setPacmanState((prev) => ({
      ...prev,
      pendingUpdates: INITIAL_PENDING_UPDATES,
      orphanPackages: ['liburing-docs', 'python-legacy-cgi'],
      lastSyncAt: formatNowDe(),
    }));
    setSelectedIds(
      INITIAL_PENDING_UPDATES.filter((p) => !settings.ignorePkgs.includes(p.name)).map((p) => p.id)
    );
    appendLog(`[arctis-pacman] Repository-Prüfung: ${INITIAL_PENDING_UPDATES.length} neue Paketversionen geladen.`);
    onNotify('Beispiel-Update-Welle zum Testen erneut geladen.');
  };

  const handleAddIgnorePkg = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newIgnorePkgInput.trim().toLowerCase().replace(/[^a-z0-9@._+-]/g, '');
    if (!cleaned) return;
    if (settings.ignorePkgs.includes(cleaned)) {
      onNotify(`„${cleaned}“ ist bereits in IgnorePkg eingetragen.`);
      return;
    }
    setPacmanState((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        ignorePkgs: [...prev.settings.ignorePkgs, cleaned],
      },
    }));
    setNewIgnorePkgInput('');
    onNotify(`„${cleaned}“ zu IgnorePkg hinzugefügt.`);
  };

  const generatedUpdateScript = useMemo(() => {
    const ignoreLine =
      settings.ignorePkgs.length > 0
        ? `IgnorePkg = ${settings.ignorePkgs.join(' ')}`
        : '# IgnorePkg =';
    return `#!/usr/bin/env bash
# ArctisOS NAS — Sicheres Pacman System-Update mit Pre-Update Snapshot & Boot-Failback
# Host: ${state.hostname}
set -euo pipefail

STAMP="$(date +%Y%m%d-%H%M%S)"
SNAP_NAME="pre-pacman-\${STAMP}"

echo "[1/6] Synchronisiere Mirrorlist & Paketdatenbanken..."
reflector --country "${settings.mirrorCountries}" --protocol https --latest 10 --sort rate --save /etc/pacman.d/mirrorlist || true
pacman -Sy

${
  settings.createPreSnapshot
    ? `echo "[2/6] Erstelle ZFS/Btrfs Pre-Update Snapshot (\${SNAP_NAME}) & sichere /boot Kernel/Initramfs..."
mkdir -p /boot/arctis-failback
cp -f /boot/vmlinuz-* /boot/initramfs-*.img /boot/*-ucode.img /boot/arctis-failback/ 2>/dev/null || true
if command -v zfs >/dev/null 2>&1 && findmnt -n -o FSTYPE / | grep -qx zfs; then
  ROOT_DS="$(findmnt -n -o SOURCE /)"
  zfs snapshot "\${ROOT_DS}@\${SNAP_NAME}"
elif command -v btrfs >/dev/null 2>&1 && findmnt -n -o FSTYPE / | grep -qx btrfs; then
  mkdir -p /.snapshots
  btrfs subvolume snapshot -r / "/.snapshots/\${SNAP_NAME}"
fi`
    : 'echo "[2/6] Pre-Update Snapshot übersprungen (deaktiviert)."'
}

echo "[3/6] Führe vollständiges Arch Linux Upgrade aus (ParallelDownloads = ${settings.parallelDownloads})..."
# /etc/pacman.conf -> ${ignoreLine}
pacman -Syu --noconfirm${
      settings.ignorePkgs.length > 0 ? ` --ignore "${settings.ignorePkgs.join(',')}"` : ''
    }

${
  settings.verifyZfsDkms
    ? `echo "[4/6] Verifiziere OpenZFS DKMS-Module & Initramfs..."
dkms status || true
mkinitcpio -P`
    : 'echo "[4/6] DKMS-Prüfung übersprungen."'
}

${
  settings.createPreSnapshot
    ? `echo "[5/6] Schalte GRUB Boot-Failback-Wächter scharf (automatischer Rückfall bei Bootfehler)..."
if command -v grub-editenv >/dev/null 2>&1 && [[ -d /boot/grub ]]; then
  grub-editenv /boot/grub/grubenv set arctis_boot_armed=1 arctis_boot_attempts=0 arctis_failback_triggered=0 "arctis_failback_entry=ArctisOS Boot-Failback (\${SNAP_NAME})" "arctis_failback_snap=\${SNAP_NAME}"
  systemctl enable arctis-boot-confirm.service 2>/dev/null || true
fi`
    : 'echo "[5/6] Boot-Failback übersprungen (kein Pre-Update Snapshot aktiv)."'
}

echo "[6/6] Bereinige Pacman-Cache (behalte ${settings.keepCacheVersions} Versionen)..."
paccache -rk${settings.keepCacheVersions}
paccache -ruk0

echo "ArctisOS Pacman-Update erfolgreich abgeschlossen (Boot-Failback bereit)."
`;
  }, [state.hostname, settings]);

  const generatedSystemdTimer = useMemo(() => {
    const onCal =
      settings.autoCheckSchedule === 'hourly'
        ? 'hourly'
        : settings.autoCheckSchedule === '6h'
        ? '00/6:00:00'
        : settings.autoCheckSchedule === 'daily'
        ? '*-*-* 03:30:00'
        : '# Deaktiviert';
    return `# /etc/systemd/system/arctis-pacman-check.timer
[Unit]
Description=ArctisOS Pacman Update-Prüfung (checkupdates)

[Timer]
OnCalendar=${onCal}
RandomizedDelaySec=15m
Persistent=true

[Install]
WantedBy=timers.target`;
  }, [settings.autoCheckSchedule]);

  const handleCopyText = async (label: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onNotify(`${label} in die Zwischenablage kopiert.`);
    } catch {
      onNotify('Kopieren fehlgeschlagen — bitte manuell markieren.');
    }
  };

  if (connectionMode !== 'preview') {
    return (
      <div className="space-y-6">
        {/* Real Live Arch Linux 1-Click Update + Pre-Update Snapshot & Rollback */}
        <PacmanLiveUpgradePanel
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={() => onRequireAuth?.()}
          onNotify={onNotify}
          onRefreshLiveHost={onRefreshLiveHost}
        />

        {/* v2.89.0 Live Arch Paket- & Kernel-Manager mit Pre-Snapshot */}
        <LiveArchPackageKernelPanel
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={onRequireAuth}
          onNotify={onNotify}
        />

        {/* Live Pre-Flight-Check & 1-Klick Selbstheilung vor Updates */}
        <PreFlightGuardPanel
          connectionMode={connectionMode}
          adminToken={adminToken}
          hostname={state.hostname}
          defaultScope="update_boot"
          onRequireAuth={onRequireAuth}
          onNotify={onNotify}
          onRefreshLiveHost={onRefreshLiveHost}
        />

        {/* v2.85.0 1-Klick Live-WebGUI-Updater per .tar.gz-Upload mit automatischem Rollback */}
        <LiveWebuiUpdaterPanel
          connectionMode={connectionMode || 'live-host'}
          adminToken={adminToken ?? null}
          onRequireAuth={onRequireAuth}
          onNotify={onNotify}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Real Live Arch Linux 1-Click Update + Pre-Update Snapshot & Rollback */}
      <PacmanLiveUpgradePanel
        connectionMode={connectionMode}
        adminToken={adminToken}
        onRequireAuth={() => onRequireAuth?.()}
        onNotify={onNotify}
        onRefreshLiveHost={onRefreshLiveHost}
      />

      {/* Top 4-KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.1]">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Ausstehende Updates</span>
            <Package className="w-4 h-4 text-[#0077e6] dark:text-[#4CC2FF]" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-semibold tracking-tight tabular-nums text-slate-950 dark:text-white">
              {actionableUpdates.length}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {actionableUpdates.length === 0
                ? 'System aktuell'
                : `${securityCount} Sicherheit · ${totalDownloadMb.toFixed(1)} MiB`}
            </span>
          </div>
          {settings.ignorePkgs.length > 0 && (
            <div className="mt-1.5 text-[11px] font-mono text-amber-600 dark:text-amber-400">
              {settings.ignorePkgs.length} Paket(e) in IgnorePkg zurückgehalten
            </div>
          )}
        </div>

        <div className="p-4 rounded-xl bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.1]">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Arch Kernel &amp; OpenZFS</span>
            <ShieldCheck className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="mt-2 text-sm font-mono font-semibold text-slate-950 dark:text-white truncate">
            {state.archKernel.split(' ')[0]}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 truncate">
            {state.archKernel.includes('zfs-dkms')
              ? state.archKernel.slice(state.archKernel.indexOf('('))
              : 'zfs-dkms kompatibel'}
          </div>
        </div>

        <div className="p-4 rounded-xl bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.1]">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Pacman Cache &amp; Waisen</span>
            <HardDrive className="w-4 h-4 text-slate-500 dark:text-slate-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-semibold tracking-tight tabular-nums text-slate-950 dark:text-white">
              {(cacheSizeMb / 1024).toFixed(2)} GB
            </span>
            <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
              · {orphanPackages.length} Waisen
            </span>
          </div>
          <div className="mt-1 text-[11px] font-mono text-slate-500 dark:text-slate-400">
            /var/cache/pacman/pkg (behalte {settings.keepCacheVersions})
          </div>
        </div>

        <div className="p-4 rounded-xl bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.1]">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Status &amp; letzter Sync</span>
            <Clock className="w-4 h-4 text-slate-500 dark:text-slate-400" />
          </div>
          <div className="mt-2 flex items-center gap-2">
            {rebootRequired ? (
              <span className="text-sm font-semibold text-amber-600 dark:text-amber-400">
                Neustart empfohlen
              </span>
            ) : actionableUpdates.length > 0 ? (
              <span className="text-sm font-semibold text-[#0077e6] dark:text-[#4CC2FF]">
                Updates verfügbar
              </span>
            ) : (
              <span className="text-sm font-semibold text-emerald-600 dark:text-emerald-400">
                Vollständig aktuell
              </span>
            )}
          </div>
          <div className="mt-1 text-xs font-mono text-slate-500 dark:text-slate-400">
            Sync: {lastSyncAt}
          </div>
        </div>
      </div>

      {/* Reboot Required Notice */}
      {rebootRequired && (
        <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
            <div className="text-xs">
              <div className="font-semibold text-slate-950 dark:text-white">
                Kernel- oder systemd-Aktualisierung aktiv — Systemneustart empfohlen
              </div>
              <p className="mt-0.5 text-slate-600 dark:text-slate-300">
                Das neue Kernel-Image ({state.archKernel}) sowie die neu kompilierten OpenZFS
                DKMS-Module werden beim nächsten Neustart über ZFSBootMenu/GRUB geladen.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('snapshots')}
              className="px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-300 dark:border-white/[0.15] text-slate-800 dark:text-slate-100 hover:bg-white/60 dark:hover:bg-white/[0.08] transition-colors"
            >
              Boot-Environments prüfen
            </button>
            <button
              type="button"
              onClick={() => {
                setPacmanState((prev) => ({ ...prev, rebootRequired: false }));
                appendLog(
                  `[systemd] Geplanter Neustart für Wartungsfenster vorgemerkt (shutdown -r +5).`
                );
                onNotify('Neustart-Hinweis bestätigt — Wartungsfenster vorgemerkt.');
              }}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-500 hover:bg-amber-600 text-slate-950 transition-colors"
            >
              Wartungs-Neustart vormerken
            </button>
          </div>
        </div>
      )}

      {/* Live Pre-Flight-Check & 1-Klick Selbstheilung vor Updates */}
      <PreFlightGuardPanel
        connectionMode={connectionMode}
        adminToken={adminToken}
        hostname={state.hostname}
        defaultScope="update_boot"
        onRequireAuth={onRequireAuth}
        onNotify={onNotify}
        onRefreshLiveHost={onRefreshLiveHost}
      />

      {/* v3.4.0 Dual-View Arch-Update-Schutzschild & ZFS-DKMS-Vorprüfung */}
      <ArchUpgradeGuardPanel
        connectionMode={connectionMode}
        adminToken={adminToken}
        onRequireAuth={onRequireAuth}
        onNotify={onNotify}
      />

      {/* v2.89.0 Live Arch Paket- & Kernel-Manager mit Pre-Snapshot */}
      <LiveArchPackageKernelPanel
        connectionMode={connectionMode}
        adminToken={adminToken}
        onRequireAuth={onRequireAuth}
        onNotify={onNotify}
      />

      {/* v2.85.0 1-Klick Live-WebGUI-Updater per .tar.gz-Upload mit automatischem Rollback */}
      <LiveWebuiUpdaterPanel
        connectionMode={connectionMode || 'preview'}
        adminToken={adminToken ?? null}
        onRequireAuth={onRequireAuth}
        onNotify={onNotify}
      />

      {/* Pre-Update Safety Options Bar */}
      <div className="p-3.5 rounded-xl bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.1] flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
          <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
          <span>Update-Schutzoptionen (Pre-Snapshot &amp; DKMS)</span>
        </div>
        <div className="flex flex-wrap items-center gap-4 text-xs">
          <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-200">
            <input
              type="checkbox"
              checked={settings.createPreSnapshot}
              onChange={(e) =>
                setPacmanState((prev) => ({
                  ...prev,
                  settings: { ...prev.settings, createPreSnapshot: e.target.checked },
                }))
              }
              className="rounded border-slate-300 dark:border-white/20 text-[#0077e6] focus:ring-[#0077e6]"
            />
            <span>Pre-Update ZFS/Btrfs Boot-Snapshot</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-200">
            <input
              type="checkbox"
              checked={settings.verifyZfsDkms}
              onChange={(e) =>
                setPacmanState((prev) => ({
                  ...prev,
                  settings: { ...prev.settings, verifyZfsDkms: e.target.checked },
                }))
              }
              className="rounded border-slate-300 dark:border-white/20 text-[#0077e6] focus:ring-[#0077e6]"
            />
            <span>ZFS DKMS &amp; mkinitcpio -P prüfen</span>
          </label>
        </div>
      </div>

      {/* Tab Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-white/[0.1] pb-3">
        <div className="flex items-center gap-1.5">
          {[
            {
              id: 'updates' as const,
              label: `Verfügbare Updates (${actionableUpdates.length})`,
              icon: Package,
            },
            {
              id: 'history' as const,
              label: `Update-Verlauf (${history.length})`,
              icon: History,
            },
            {
              id: 'settings' as const,
              label: 'Pacman-Konfiguration & Automation',
              icon: Settings2,
            },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-[#0077e6] text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/[0.07]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Primary Action Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={runningTask !== null}
            onClick={handleSyncDatabases}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-white dark:bg-[#0F0F0F] border border-slate-300 dark:border-white/[0.14] text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-white/[0.06] disabled:opacity-50 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${runningTask === 'sync' ? 'animate-spin' : ''}`} />
            <span>Datenbanken sync (pacman -Sy)</span>
          </button>

          <button
            type="button"
            disabled={runningTask !== null || actionableUpdates.length === 0}
            onClick={() => handleRunSystemUpgrade(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-[#0077e6] hover:bg-[#0062bd] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] text-white disabled:opacity-45 transition-colors"
          >
            <Play className="w-3.5 h-3.5" />
            <span>
              Vollständiges Upgrade (pacman -Syu)
            </span>
          </button>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* TAB 1: VERFÜGBARE UPDATES + LIVE PACMAN KONSOLE                       */}
      {/* ===================================================================== */}
      {activeTab === 'updates' && (
        <div className="space-y-5">
          {/* Partial-upgrade or ZFS-Kernel pairing warnings */}
          {zfsKernelPairWarning && (
            <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2.5 text-red-700 dark:text-red-300">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>
                  <strong>ZFS-Sicherheitswarnung:</strong> <code className="font-mono">linux</code>{' '}
                  ist ausgewählt, aber <code className="font-mono">zfs-dkms</code> nicht. Bitte
                  beide Pakete gemeinsam aktualisieren, um den ZFS-Pool beim Booten nicht zu gefährden.
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedIds(actionableUpdates.map((p) => p.id))}
                className="px-2.5 py-1 rounded-md bg-red-600 text-white font-semibold shrink-0 hover:bg-red-700"
              >
                Alle auswählen
              </button>
            </div>
          )}

          {isPartialUpgradeSelection && !zfsKernelPairWarning && (
            <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/25 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  Arch Linux unterstützt offiziell nur vollständige Upgrades (
                  <code className="font-mono">pacman -Syu</code>). Du hast aktuell{' '}
                  <strong className="tabular-nums">
                    {selectedPackages.length} von {actionableUpdates.length}
                  </strong>{' '}
                  Paketen markiert.
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={runningTask !== null}
                  onClick={() => handleRunSystemUpgrade(false)}
                  className="px-3 py-1.5 rounded-lg border border-amber-500/40 text-amber-800 dark:text-amber-200 font-semibold hover:bg-amber-500/15"
                >
                  Nur Auswahl installieren ({selectedPackages.length})
                </button>
              </div>
            </div>
          )}

          {/* Filter & Maintenance Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Paket oder Beschreibung filtern..."
                  className="pl-8 pr-3 py-1.5 w-60 rounded-lg text-xs bg-white dark:bg-[#0A0A0A] border border-slate-300 dark:border-white/[0.14] text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-[#0077e6]"
                />
              </div>

              <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0A0A0A] p-0.5 text-xs">
                {(['all', 'core', 'extra', 'archzfs'] as const).map((repo) => (
                  <button
                    key={repo}
                    type="button"
                    onClick={() => setRepoFilter(repo)}
                    className={`px-2.5 py-1 rounded-md font-mono text-[11px] transition-colors ${
                      repoFilter === repo
                        ? 'bg-[#0077e6] text-white font-semibold'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white'
                    }`}
                  >
                    {repo === 'all' ? 'Alle Repos' : `[${repo}]`}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setSecurityOnly((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs border transition-colors ${
                  securityOnly
                    ? 'bg-red-500/12 border-red-500/40 text-red-700 dark:text-red-300 font-semibold'
                    : 'bg-white dark:bg-[#0A0A0A] border-slate-200 dark:border-white/[0.12] text-slate-600 dark:text-slate-300'
                }`}
              >
                <Filter className="w-3 h-3" />
                <span>Nur Sicherheit ({securityCount})</span>
              </button>
            </div>

            {/* Maintenance Quick Actions */}
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <button
                type="button"
                disabled={runningTask !== null}
                onClick={handleCleanCache}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-300 hover:border-slate-400 dark:hover:border-white/25 disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5 text-slate-500" />
                <span>Cache leeren (paccache)</span>
              </button>
              <button
                type="button"
                disabled={runningTask !== null || orphanPackages.length === 0}
                onClick={handleRemoveOrphans}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-300 hover:border-slate-400 dark:hover:border-white/25 disabled:opacity-45"
              >
                <RotateCcw className="w-3.5 h-3.5 text-slate-500" />
                <span>Waisen entfernen ({orphanPackages.length})</span>
              </button>
              <button
                type="button"
                disabled={runningTask !== null}
                onClick={handleOptimizeMirrors}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-300 hover:border-slate-400 dark:hover:border-white/25 disabled:opacity-50"
              >
                <Server className="w-3.5 h-3.5 text-slate-500" />
                <span>Mirrors (reflector)</span>
              </button>
            </div>
          </div>

          {/* Pending Packages Table */}
          <div className="rounded-xl bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.1] overflow-hidden">
            {pendingUpdates.length === 0 ? (
              <div className="p-10 text-center space-y-3">
                <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto" />
                <div className="text-sm font-semibold text-slate-900 dark:text-white">
                  Alle Arch Linux Pakete sind auf dem neuesten Stand
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                  Keine ausstehenden Aktualisierungen in [core], [extra] oder [archzfs]. Letzte
                  Prüfung: {lastSyncAt}.
                </p>
                <div className="pt-2 flex items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={handleSyncDatabases}
                    disabled={runningTask !== null}
                    className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#0077e6] text-white hover:bg-[#0062bd]"
                  >
                    Erneut prüfen (pacman -Sy)
                  </button>
                  <button
                    type="button"
                    onClick={handleSimulateNewWave}
                    className="px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-300 dark:border-white/[0.14] text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
                  >
                    Neue Update-Welle simulieren
                  </button>
                </div>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-white/[0.02] text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 pl-4 pr-2 w-9">
                        <input
                          type="checkbox"
                          aria-label="Alle sichtbaren Pakete auswählen"
                          checked={
                            filteredUpdates.filter((p) => !settings.ignorePkgs.includes(p.name))
                              .length > 0 &&
                            filteredUpdates
                              .filter((p) => !settings.ignorePkgs.includes(p.name))
                              .every((p) => selectedIds.includes(p.id))
                          }
                          onChange={handleToggleSelectAll}
                          className="rounded border-slate-300 dark:border-white/25 text-[#0077e6]"
                        />
                      </th>
                      <th className="py-2.5 px-3 font-semibold">Paket &amp; Beschreibung</th>
                      <th className="py-2.5 px-3 font-semibold">Repository</th>
                      <th className="py-2.5 px-3 font-semibold">Version (Installiert → Neu)</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Download</th>
                      <th className="py-2.5 px-3 font-semibold">Hinweise</th>
                      <th className="py-2.5 pl-3 pr-4 font-semibold text-right">IgnorePkg</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                    {filteredUpdates.map((pkg) => {
                      const isIgnored = settings.ignorePkgs.includes(pkg.name);
                      const isSelected = !isIgnored && selectedIds.includes(pkg.id);
                      return (
                        <tr
                          key={pkg.id}
                          className={`transition-colors ${
                            isIgnored
                              ? 'opacity-55 bg-slate-50/60 dark:bg-white/[0.01]'
                              : 'hover:bg-slate-50 dark:hover:bg-white/[0.03]'
                          }`}
                        >
                          <td className="py-3 pl-4 pr-2 align-top">
                            <input
                              type="checkbox"
                              disabled={isIgnored || runningTask !== null}
                              checked={isSelected}
                              onChange={() => handleTogglePkgSelection(pkg.id)}
                              aria-label={`${pkg.name} auswählen`}
                              className="mt-0.5 rounded border-slate-300 dark:border-white/25 text-[#0077e6] disabled:opacity-40"
                            />
                          </td>
                          <td className="py-3 px-3 align-top">
                            <div className="font-mono font-semibold text-slate-950 dark:text-white">
                              {pkg.name}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                              {pkg.description}
                            </div>
                          </td>
                          <td className="py-3 px-3 align-top font-mono text-[11px]">
                            <span
                              className={
                                pkg.repo === 'archzfs'
                                  ? 'text-[#0077e6] dark:text-[#4CC2FF] font-semibold'
                                  : pkg.repo === 'core'
                                  ? 'text-slate-900 dark:text-slate-100 font-semibold'
                                  : 'text-slate-500 dark:text-slate-400'
                              }
                            >
                              [{pkg.repo}]
                            </span>
                          </td>
                          <td className="py-3 px-3 align-top font-mono text-[11px] whitespace-nowrap">
                            <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                              {pkg.currentVersion}
                            </span>
                            <ArrowRight className="w-3 h-3 inline mx-1.5 text-slate-400" />
                            <span className="text-emerald-600 dark:text-emerald-400 font-semibold tabular-nums">
                              {pkg.newVersion}
                            </span>
                          </td>
                          <td className="py-3 px-3 align-top text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                            {pkg.downloadMb.toFixed(1)} MiB
                          </td>
                          <td className="py-3 px-3 align-top text-[11px] whitespace-nowrap">
                            <div className="flex flex-col gap-0.5">
                              {pkg.securityAdvisory && (
                                <span className="font-semibold text-red-600 dark:text-red-400">
                                  Sicherheit · {pkg.securityAdvisory}
                                </span>
                              )}
                              {(pkg.requiresReboot || pkg.triggersDkms) && (
                                <span className="text-amber-600 dark:text-amber-400 font-mono">
                                  {[
                                    pkg.triggersDkms ? 'DKMS Rebuild' : null,
                                    pkg.requiresReboot ? 'Neustart' : null,
                                  ]
                                    .filter(Boolean)
                                    .join(' · ')}
                                </span>
                              )}
                              {!pkg.securityAdvisory && !pkg.requiresReboot && !pkg.triggersDkms && (
                                <span className="text-slate-400 dark:text-slate-500">Standard</span>
                              )}
                            </div>
                          </td>
                          <td className="py-3 pl-3 pr-4 align-top text-right whitespace-nowrap">
                            <button
                              type="button"
                              disabled={runningTask !== null}
                              onClick={() => handleToggleIgnorePkg(pkg.name)}
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium transition-colors ${
                                isIgnored
                                  ? 'text-amber-700 dark:text-amber-300 bg-amber-500/12 hover:bg-amber-500/20'
                                  : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/[0.08] hover:text-slate-900 dark:hover:text-white'
                              }`}
                            >
                              {isIgnored ? (
                                <>
                                  <Unlock className="w-3 h-3" />
                                  <span>Freigeben</span>
                                </>
                              ) : (
                                <>
                                  <Lock className="w-3 h-3" />
                                  <span>Zurückhalten</span>
                                </>
                              )}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Live Pacman Terminal Output */}
          <div className="rounded-xl bg-[#050505] border border-slate-800 dark:border-white/[0.12] overflow-hidden">
            <div className="px-4 py-2.5 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-2 bg-[#0B0B0B]">
              <div className="flex items-center gap-2 text-xs font-mono text-slate-200">
                <Terminal className="w-3.5 h-3.5 text-[#4CC2FF]" />
                <span>Pacman Live-Konsole (/var/log/pacman.log)</span>
                {runningTask && (
                  <span className="text-[11px] text-[#4CC2FF] tabular-nums">
                    · Ausführung läuft ({taskProgressPct}%)
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleCopyText('Pacman-Protokoll', terminalLines.join('\n'))}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] text-slate-300 hover:bg-white/[0.08]"
                >
                  <Copy className="w-3 h-3" />
                  <span>Log kopieren</span>
                </button>
                <button
                  type="button"
                  disabled={runningTask !== null}
                  onClick={() =>
                    setTerminalLines([
                      `[arctis-pacman] Konsole geleert (${formatNowDe()}) · Bereit.`,
                    ])
                  }
                  className="px-2 py-1 rounded text-[11px] text-slate-400 hover:text-white hover:bg-white/[0.08] disabled:opacity-40"
                >
                  Leeren
                </button>
              </div>
            </div>

            {runningTask && (
              <div className="h-1 w-full bg-white/[0.08] overflow-hidden">
                <div
                  className="h-full bg-[#4CC2FF] transition-all duration-300"
                  style={{ width: `${taskProgressPct}%` }}
                />
              </div>
            )}

            <div className="p-4 h-52 overflow-y-auto font-mono text-[11px] leading-relaxed text-slate-300 space-y-1">
              {terminalLines.map((line, i) => (
                <div
                  key={`${i}-${line.slice(0, 18)}`}
                  className={
                    line.startsWith('$ ')
                      ? 'text-[#4CC2FF] font-semibold'
                      : line.startsWith('[Boot-Environment]')
                      ? 'text-emerald-400'
                      : line.startsWith('[ALPM Hook]')
                      ? 'text-amber-300'
                      : 'text-slate-300'
                  }
                >
                  {line}
                </div>
              ))}
              <div ref={terminalEndRef} />
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 2: UPDATE-VERLAUF                                                 */}
      {/* ===================================================================== */}
      {activeTab === 'history' && (
        <div className="space-y-3">
          {history.map((entry) => {
            const expanded = expandedHistoryId === entry.id;
            return (
              <div
                key={entry.id}
                className="rounded-xl bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.1] overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => setExpandedHistoryId(expanded ? null : entry.id)}
                  className="w-full p-4 text-left flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-white/[0.03] transition-colors"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                      <span className="font-mono font-semibold text-slate-950 dark:text-white">
                        {entry.command}
                      </span>
                      <span className="text-slate-400">·</span>
                      <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {entry.packagesCount} Pakete
                      </span>
                      <span className="text-slate-400">·</span>
                      <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        Dauer {entry.durationSec}s
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 pl-6">
                      {entry.note}
                      {entry.preSnapshotName && (
                        <span className="ml-2 font-mono text-[#0077e6] dark:text-[#4CC2FF]">
                          · Snapshot: {entry.preSnapshotName}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                    {entry.timestamp}
                  </div>
                </button>

                {expanded && (
                  <div className="px-4 pb-4 pt-2 border-t border-slate-100 dark:border-white/[0.07] bg-slate-50/70 dark:bg-white/[0.02]">
                    <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-2">
                      Aktualisierte Pakete:
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-1.5 font-mono text-[11px] text-slate-700 dark:text-slate-300">
                      {entry.packagesSummary.map((item) => (
                        <div key={item} className="truncate">
                          • {item}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 3: PACMAN-KONFIGURATION & AUTOMATION                              */}
      {/* ===================================================================== */}
      {activeTab === 'settings' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Left Column: Pacman Policy & IgnorePkg */}
          <div className="space-y-5">
            <div className="p-5 rounded-xl bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.1] space-y-4">
              <div className="text-sm font-semibold text-slate-950 dark:text-white">
                /etc/pacman.conf &amp; Mirror-Richtlinie
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div>
                  <label className="block text-slate-500 dark:text-slate-400 mb-1.5">
                    ParallelDownloads
                  </label>
                  <select
                    value={settings.parallelDownloads}
                    onChange={(e) =>
                      setPacmanState((prev) => ({
                        ...prev,
                        settings: {
                          ...prev.settings,
                          parallelDownloads: Number(e.target.value) as 1 | 3 | 5 | 10,
                        },
                      }))
                    }
                    className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#111] border border-slate-300 dark:border-white/[0.14] text-slate-900 dark:text-white font-mono"
                  >
                    <option value={1}>1 (Sequenziell)</option>
                    <option value={3}>3 Streams</option>
                    <option value={5}>5 Streams (Empfohlen)</option>
                    <option value={10}>10 Streams (10G Uplink)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-500 dark:text-slate-400 mb-1.5">
                    Cache-Aufbewahrung (paccache -rk)
                  </label>
                  <select
                    value={settings.keepCacheVersions}
                    onChange={(e) =>
                      setPacmanState((prev) => ({
                        ...prev,
                        settings: {
                          ...prev.settings,
                          keepCacheVersions: Number(e.target.value) as 1 | 2 | 3,
                        },
                      }))
                    }
                    className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#111] border border-slate-300 dark:border-white/[0.14] text-slate-900 dark:text-white font-mono"
                  >
                    <option value={1}>Letzte 1 Version behalten</option>
                    <option value={2}>Letzte 2 Versionen (Standard)</option>
                    <option value={3}>Letzte 3 Versionen behalten</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-500 dark:text-slate-400 mb-1.5">
                    Automatische Update-Prüfung (Timer)
                  </label>
                  <select
                    value={settings.autoCheckSchedule}
                    onChange={(e) =>
                      setPacmanState((prev) => ({
                        ...prev,
                        settings: {
                          ...prev.settings,
                          autoCheckSchedule: e.target.value as PacmanSettingsState['autoCheckSchedule'],
                        },
                      }))
                    }
                    className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#111] border border-slate-300 dark:border-white/[0.14] text-slate-900 dark:text-white"
                  >
                    <option value="hourly">Stündlich (checkupdates)</option>
                    <option value="6h">Alle 6 Stunden</option>
                    <option value="daily">Täglich 03:30 Uhr</option>
                    <option value="disabled">Deaktiviert (Nur manuell)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-500 dark:text-slate-400 mb-1.5">
                    Reflector Spiegel-Region
                  </label>
                  <select
                    value={settings.mirrorCountries}
                    onChange={(e) =>
                      setPacmanState((prev) => ({
                        ...prev,
                        settings: {
                          ...prev.settings,
                          mirrorCountries: e.target.value as PacmanSettingsState['mirrorCountries'],
                        },
                      }))
                    }
                    className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#111] border border-slate-300 dark:border-white/[0.14] text-slate-900 dark:text-white font-mono"
                  >
                    <option value="DE">Deutschland (DE)</option>
                    <option value="DE,AT,CH">DACH (DE, AT, CH)</option>
                    <option value="EU">Europa (EU HTTPS)</option>
                  </select>
                </div>
              </div>
            </div>

            {/* IgnorePkg Management */}
            <div className="p-5 rounded-xl bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.1] space-y-3">
              <div>
                <div className="text-sm font-semibold text-slate-950 dark:text-white">
                  Zurückgehaltene Pakete (IgnorePkg)
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Pakete auf dieser Liste werden bei <code className="font-mono">pacman -Syu</code>{' '}
                  automatisch übersprungen (z. B. bei gepinnter Kernel/ZFS-Version).
                </p>
              </div>

              <form onSubmit={handleAddIgnorePkg} className="flex items-center gap-2">
                <input
                  type="text"
                  value={newIgnorePkgInput}
                  onChange={(e) => setNewIgnorePkgInput(e.target.value)}
                  placeholder="Paketname (z. B. linux-lts oder zfs-dkms)"
                  className="flex-1 px-3 py-2 rounded-lg text-xs font-mono bg-slate-50 dark:bg-[#111] border border-slate-300 dark:border-white/[0.14] text-slate-900 dark:text-white focus:outline-none focus:border-[#0077e6]"
                />
                <button
                  type="submit"
                  className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#0077e6] text-white hover:bg-[#0062bd]"
                >
                  Hinzufügen
                </button>
              </form>

              {settings.ignorePkgs.length === 0 ? (
                <div className="text-xs text-slate-400 dark:text-slate-500 py-2">
                  Keine Pakete blockiert — alle Repositories folgen dem aktuellen Arch Rolling Release.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-white/[0.06] border border-slate-200 dark:border-white/[0.08] rounded-lg overflow-hidden">
                  {settings.ignorePkgs.map((pkg) => (
                    <div
                      key={pkg}
                      className="px-3 py-2 flex items-center justify-between text-xs font-mono"
                    >
                      <span className="text-slate-900 dark:text-slate-100">{pkg}</span>
                      <button
                        type="button"
                        onClick={() => handleToggleIgnorePkg(pkg)}
                        className="text-[11px] text-red-600 dark:text-red-400 hover:underline font-sans"
                      >
                        Entfernen
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Generated Scripts & systemd Timer (Mockup/Preview only) */}
          <div className="space-y-5">
            <div className="rounded-xl bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.1] overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-950 dark:text-white">
                  <FileCode2 className="w-4 h-4 text-[#0077e6] dark:text-[#4CC2FF]" />
                  <span className="font-mono">arctis-pacman-update.sh</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      handleCopyText('arctis-pacman-update.sh', generatedUpdateScript)
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium border border-slate-300 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
                  >
                    <Copy className="w-3 h-3" />
                    <span>Kopieren</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      downloadTextFile('arctis-pacman-update.sh', generatedUpdateScript);
                      onNotify('Skript arctis-pacman-update.sh heruntergeladen.');
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-[#0077e6] text-white hover:bg-[#0062bd]"
                  >
                    <Download className="w-3 h-3" />
                    <span>Download .sh</span>
                  </button>
                </div>
              </div>
              <pre className="p-4 bg-[#050505] text-slate-200 font-mono text-[11px] leading-relaxed overflow-x-auto max-h-72">
                {generatedUpdateScript}
              </pre>
            </div>

            <div className="rounded-xl bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.1] overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-2">
                <span className="text-xs font-mono font-semibold text-slate-950 dark:text-white">
                  /etc/systemd/system/arctis-pacman-check.timer
                </span>
                <button
                  type="button"
                  onClick={() => handleCopyText('systemd Timer', generatedSystemdTimer)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium border border-slate-300 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
                >
                  <Copy className="w-3 h-3" />
                  <span>Kopieren</span>
                </button>
              </div>
              <pre className="p-4 bg-[#050505] text-slate-200 font-mono text-[11px] leading-relaxed overflow-x-auto">
                {generatedSystemdTimer}
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
