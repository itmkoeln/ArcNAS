import React, { useCallback, useEffect, useState } from 'react';
import {
  ShieldCheck,
  RefreshCw,
  Clock,
  Save,
  Play,
  RotateCcw,
  AlertTriangle,
  CheckCircle2,
  Package,
  Layers,
  Bell,
  Cpu,
  Camera,
  Send,
  Network,
  Wrench,
  ShieldAlert,
  Compass,
  Terminal,
  Copy,
  Check,
} from 'lucide-react';
import {
  createLiveMaintenancePilotSnapshot,
  fetchLiveMaintenancePilotStatus,
  fetchLiveMaintenanceRiskCheck,
  LiveConnectionMode,
  MaintenancePilotStatus,
  notifyLiveMaintenancePilotKernel,
  PacmanUpdateRiskResponse,
  rollbackLiveMaintenancePilot,
  runLiveMaintenancePilot,
  saveLiveMaintenancePilotConfig,
  validateLiveMaintenancePilotNics,
} from '../../utils/liveHostClient';

interface MaintenancePilotPanelProps {
  connectionMode: LiveConnectionMode;
  adminToken: string | null;
  onRequireAuth?: () => void;
  onNotify: (msg: string) => void;
  initialViewMode?: 'guided' | 'expert';
}

const PREVIEW_RISK_REPORT: PacmanUpdateRiskResponse = {
  ok: true,
  checkedAt: new Date().toISOString(),
  runningKernel: '6.12.10-1-lts',
  pacmanAvailable: true,
  counts: { total: 4, critical: 2, high: 2, low: 0 },
  riskLevel: 'critical',
  riskScore: 100,
  rebootRequired: true,
  preSnapshotRecommended: true,
  summary: '2 kritische Kern-/Kernel-Pakete erkannt — Pre-Snapshot vor pacman -Syu dringend empfohlen.',
  packages: [
    {
      pkg: 'linux-lts',
      current: '6.12.10-1',
      next: '6.12.11-1',
      isKernelPackage: true,
      risk: 'critical',
      needsReboot: true,
      serviceHint: 'Neustart / Pre-Kernel-Snapshot',
      reason: 'Kernel-, Boot-, Dateisystem- oder Basis-Bibliothek — Vorab-Snapshot & geplanter Neustart dringend empfohlen.',
    },
    {
      pkg: 'zfs-dkms',
      current: '2.2.6-1',
      next: '2.2.7-1',
      isKernelPackage: true,
      risk: 'critical',
      needsReboot: true,
      serviceHint: 'Neustart / Pre-Kernel-Snapshot',
      reason: 'ZFS Kernel-Modul (DKMS) — nach Update Modulbau & Neustart-Freigabe prüfen.',
    },
    {
      pkg: 'docker',
      current: '1:27.4.0-1',
      next: '1:27.4.1-1',
      isKernelPackage: false,
      risk: 'high',
      needsReboot: false,
      serviceHint: 'Dienst-Neustart prüfen',
      reason: 'Kritischer NAS-, Netzwerk-, Sicherheits- oder Container-Dienst — kurze Dienstunterbrechung möglich.',
    },
    {
      pkg: 'samba',
      current: '4.21.2-1',
      next: '4.21.3-1',
      isKernelPackage: false,
      risk: 'high',
      needsReboot: false,
      serviceHint: 'Dienst-Neustart prüfen',
      reason: 'SMB-Dateifreigabedienst — aktive Netzlaufwerke können kurz neu verbinden.',
    },
  ],
};

const PREVIEW_MAINT_STATUS: MaintenancePilotStatus = {
  ok: true,
  runningKernel: '6.12.10-1-lts',
  targetKernel: '6.12.11-1-lts',
  installedKernels: ['6.12.11-1-lts', '6.12.10-1-lts'],
  rebootPending: true,
  nicValidation: {
    checkedAt: new Date(Date.now() - 900_000).toISOString(),
    runningKernel: '6.12.10-1-lts',
    targetKernel: '6.12.11-1-lts',
    installedKernels: ['6.12.11-1-lts', '6.12.10-1-lts'],
    rebootPending: true,
    hasModulesTree: true,
    dkmsAvailable: true,
    rebootSafe: true,
    counts: { total: 12, ok: 10, warn: 0, error: 0, activeOnHost: 3 },
    missingActiveModules: [],
    blockingReasons: [],
    summary: 'Ziel-Kernel 6.12.11-1-lts: 10/12 2.5G/10G-Module verifiziert (3 aktiv am Host) — Neustart freigegeben.',
    modules: [
      {
        moduleName: 'mlx5_core',
        vendor: 'Mellanox / NVIDIA',
        speed: '10–100G',
        label: 'ConnectX-4 / 5 / 6 / 7',
        dkms: false,
        activeOnHost: true,
        interfaces: ['enp4s0f0', 'enp4s0f1'],
        autoloadConfigured: true,
        presentInTargetKernel: true,
        dkmsStatus: 'Mainline',
        firmwareMissingCount: 0,
        status: 'OK',
        detail: 'Modul im Ziel-Kernel 6.12.11-1-lts verifiziert.',
      },
      {
        moduleName: 'igc',
        vendor: 'Intel',
        speed: '2.5G',
        label: 'Intel I225 / I226 / Killer E3100',
        dkms: false,
        activeOnHost: true,
        interfaces: ['enp7s0'],
        autoloadConfigured: true,
        presentInTargetKernel: true,
        dkmsStatus: 'Mainline',
        firmwareMissingCount: 0,
        status: 'OK',
        detail: 'Modul im Ziel-Kernel 6.12.11-1-lts verifiziert.',
      },
      {
        moduleName: 'ixgbe',
        vendor: 'Intel',
        speed: '10G',
        label: 'Intel 82599 / X520 / X540 / X550 / X552 / X553 / E610 NBASE-T',
        dkms: false,
        activeOnHost: true,
        interfaces: ['enp9s0'],
        autoloadConfigured: true,
        presentInTargetKernel: true,
        dkmsStatus: 'Mainline',
        firmwareMissingCount: 0,
        status: 'OK',
        detail: 'Modul im Ziel-Kernel 6.12.11-1-lts verifiziert.',
      },
      {
        moduleName: 'r8125',
        vendor: 'Realtek',
        speed: '2.5G',
        label: 'Realtek RTL8125 / B(G) / D / K / BP / CP / Killer E3000 (DKMS)',
        dkms: true,
        activeOnHost: false,
        interfaces: [],
        autoloadConfigured: true,
        presentInTargetKernel: true,
        dkmsStatus: 'installed',
        firmwareMissingCount: 0,
        status: 'OK',
        detail: 'DKMS Modul im Ziel-Kernel 6.12.11-1-lts verifiziert.',
      },
      {
        moduleName: 'atlantic',
        vendor: 'Marvell / Aquantia',
        speed: '2.5–10G',
        label: 'AQtion AQC100–AQC116C & TP-Link TX401',
        dkms: false,
        activeOnHost: false,
        interfaces: [],
        autoloadConfigured: true,
        presentInTargetKernel: true,
        dkmsStatus: 'Mainline',
        firmwareMissingCount: 0,
        status: 'OK',
        detail: 'Modul im Ziel-Kernel 6.12.11-1-lts verifiziert.',
      },
      {
        moduleName: 'r8169',
        vendor: 'Realtek',
        speed: '1–10G',
        label: 'Realtek Mainline Universal (RTL8125/8126/8127/8111/8168)',
        dkms: false,
        activeOnHost: false,
        interfaces: [],
        autoloadConfigured: true,
        presentInTargetKernel: true,
        dkmsStatus: 'Mainline',
        firmwareMissingCount: 0,
        status: 'OK',
        detail: 'Modul im Ziel-Kernel 6.12.11-1-lts verifiziert.',
      },
      {
        moduleName: 'r8152',
        vendor: 'Realtek USB',
        speed: '2.5–10G',
        label: 'Realtek USB RTL8156 / BG / 8157 / 8159',
        dkms: false,
        activeOnHost: false,
        interfaces: [],
        autoloadConfigured: true,
        presentInTargetKernel: true,
        dkmsStatus: 'Mainline',
        firmwareMissingCount: 0,
        status: 'OK',
        detail: 'Modul im Ziel-Kernel 6.12.11-1-lts verifiziert.',
      },
      {
        moduleName: 'bnxt_en',
        vendor: 'Broadcom',
        speed: '10–100G',
        label: 'NetXtreme-E BCM57412 / 57416 / 57414 / 57504',
        dkms: false,
        activeOnHost: false,
        interfaces: [],
        autoloadConfigured: true,
        presentInTargetKernel: true,
        dkmsStatus: 'Mainline',
        firmwareMissingCount: 0,
        status: 'OK',
        detail: 'Modul im Ziel-Kernel 6.12.11-1-lts verifiziert.',
      },
      {
        moduleName: 'cxgb4',
        vendor: 'Chelsio',
        speed: '10–100G',
        label: 'Terminator T4 / T5 / T6 Unified Wire',
        dkms: false,
        activeOnHost: false,
        interfaces: [],
        autoloadConfigured: true,
        presentInTargetKernel: true,
        dkmsStatus: 'Mainline',
        firmwareMissingCount: 0,
        status: 'OK',
        detail: 'Modul im Ziel-Kernel 6.12.11-1-lts verifiziert.',
      },
      {
        moduleName: 'qede',
        vendor: 'QLogic / Marvell',
        speed: '10–100G',
        label: 'FastLinQ QL41000 / QL45000',
        dkms: false,
        activeOnHost: false,
        interfaces: [],
        autoloadConfigured: true,
        presentInTargetKernel: true,
        dkmsStatus: 'Mainline',
        firmwareMissingCount: 0,
        status: 'OK',
        detail: 'Modul im Ziel-Kernel 6.12.11-1-lts verifiziert (inkl. qed).',
      },
      {
        moduleName: 'r8126',
        vendor: 'Realtek',
        speed: '5G',
        label: 'Realtek RTL8126 / RTL8126A NBASE-T (DKMS)',
        dkms: true,
        activeOnHost: false,
        interfaces: [],
        autoloadConfigured: false,
        presentInTargetKernel: false,
        dkmsStatus: 'nicht installiert',
        firmwareMissingCount: 0,
        status: 'OPTIONAL',
        detail: 'Optionales DKMS-Modul (r8126-dkms nicht installiert).',
      },
      {
        moduleName: 'r8127',
        vendor: 'Realtek',
        speed: '10G',
        label: 'Realtek RTL8127 / AT / ATF NBASE-T & SFP+ (DKMS)',
        dkms: true,
        activeOnHost: false,
        interfaces: [],
        autoloadConfigured: false,
        presentInTargetKernel: false,
        dkmsStatus: 'nicht installiert',
        firmwareMissingCount: 0,
        status: 'OPTIONAL',
        detail: 'Optionales DKMS-Modul (r8127-dkms nicht installiert).',
      },
    ],
  },
  pendingCount: 3,
  pendingPackages: [
    { pkg: 'linux-lts', current: '6.12.10-1', next: '6.12.11-1', isKernelPackage: true },
    { pkg: 'openssl', current: '3.4.0-1', next: '3.4.1-1', isKernelPackage: false },
    { pkg: 'samba', current: '4.21.2-1', next: '4.21.3-1', isKernelPackage: false },
  ],
  kernelUpdates: [{ pkg: 'linux-lts', current: '6.12.10-1', next: '6.12.11-1', isKernelPackage: true }],
  hasKernelUpdate: true,
  activePushChannels: ['ntfy', 'telegram'],
  dockerImages: [
    { container: 'immich-server', image: 'ghcr.io/immich-app/immich-server:release' },
    { container: 'jellyfin', image: 'jellyfin/jellyfin:latest' },
  ],
  safetySnapshots: [
    {
      name: 'tank@arctis-prekernel-2026-12-16T02-15-00',
      creation: 'Mi 16. Dez 02:15',
      used: '112M',
      kind: 'prekernel',
      backend: 'zfs',
    },
    {
      name: 'tank@arctis-preupdate-2026-12-14T03-30-00',
      creation: 'So 14. Dez 03:30',
      used: '184M',
      kind: 'preupdate',
      backend: 'zfs',
    },
  ],
  zfsDatasets: ['tank', 'tank/daten', 'nvme-fast'],
  tools: { pacman: true, checkupdates: true, zfs: true, btrfs: true, snapper: false, docker: true, msmtp: true, dkms: true, modinfo: true },
  timerInstalled: true,
  timerActive: true,
  precheckTimerActive: true,
  config: {
    autoInstallEnabled: true,
    dayOfWeek: 'Sun',
    windowTime: '03:30',
    autoSnapshotBeforeUpdate: true,
    autoSnapshotBeforeKernelUpdate: true,
    requirePreKernelSnapshotBeforeApply: true,
    snapshotBackend: 'auto',
    snapshotRetentionCount: 7,
    notifyBeforeKernelUpdate: true,
    holdKernelUntilNotified: true,
    kernelPreNotifyLeadHours: 6,
    notifyEmail: 'admin@heimnetz.local',
    notifyChannels: { push: true, email: true, wall: true },
    validateNicModulesBeforeReboot: true,
    blockRebootOnNicFailure: true,
    autoRebuildDkmsOnFailure: true,
    includeArchPackages: true,
    includeDockerImages: true,
    targetZfsDataset: 'tank',
    lastCheckedAt: new Date(Date.now() - 3600_000).toISOString(),
    lastRunAt: new Date(Date.now() - 172800_000).toISOString(),
    lastKernelAlertAt: new Date(Date.now() - 1800_000).toISOString(),
    lastKernelAlertSignature: 'linux-lts:6.12.11-1',
    lastKernelAlertSummary: 'Kernel-Vorwarnung zugestellt über: Push:ntfy, E-Mail:admin@heimnetz.local',
    lastNicValidationAt: new Date(Date.now() - 900_000).toISOString(),
    lastNicValidationSummary: 'Ziel-Kernel 6.12.11-1-lts: 10/12 2.5G/10G-Module verifiziert (3 aktiv am Host) — Neustart freigegeben.',
    history: [
      {
        id: 'mpilot-prev-2',
        finishedAt: new Date(Date.now() - 1800_000).toISOString(),
        durationSec: 2,
        status: 'WARNUNG',
        snapshot: 'tank@arctis-prekernel-2026-12-16T02-15-00',
        packagesChecked: 1,
        summary: 'Kernel-Update erkannt (linux-lts) · Vorab-Snapshot erstellt & Vorwarnung per Push/E-Mail zugestellt.',
      },
      {
        id: 'mpilot-prev-1',
        finishedAt: new Date(Date.now() - 172800_000).toISOString(),
        durationSec: 42,
        status: 'OK',
        snapshot: 'tank@arctis-preupdate-2026-12-14T03-30-00',
        packagesChecked: 8,
        summary: 'Rettungsnetz-Snapshot erstellt · 8 Arch-Pakete & 2 Docker-Images aktualisiert.',
      },
    ],
  },
};

const DAY_LABELS: Record<string, string> = {
  Daily: 'Täglich',
  Mon: 'Montag',
  Tue: 'Dienstag',
  Wed: 'Mittwoch',
  Thu: 'Donnerstag',
  Fri: 'Freitag',
  Sat: 'Samstag',
  Sun: 'Sonntag',
};

const SNAP_BACKEND_LABELS: Record<'auto' | 'zfs' | 'btrfs' | 'snapper', string> = {
  auto: 'Automatisch (ZFS → Snapper → Btrfs)',
  zfs: 'ZFS Snapshot (@arctis-*)',
  snapper: 'Snapper (Btrfs Pre-Snapshot)',
  btrfs: 'Btrfs Read-Only (/.snapshots)',
};

export const MaintenancePilotPanel: React.FC<MaintenancePilotPanelProps> = ({
  connectionMode,
  adminToken,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const isLive = connectionMode === 'live-host';
  const [viewMode, setViewMode] = useState<'guided' | 'expert'>(initialViewMode);
  const [status, setStatus] = useState<MaintenancePilotStatus | null>(isLive ? null : PREVIEW_MAINT_STATUS);
  const [riskReport, setRiskReport] = useState<PacmanUpdateRiskResponse | null>(isLive ? null : PREVIEW_RISK_REPORT);
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);
  const [loading, setLoading] = useState(isLive);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Schedule & Snapshot policy state
  const [autoInstallEnabled, setAutoInstallEnabled] = useState(false);
  const [dayOfWeek, setDayOfWeek] = useState('Sun');
  const [windowTime, setWindowTime] = useState('03:30');
  const [autoSnapshot, setAutoSnapshot] = useState(true);
  const [autoKernelSnapshot, setAutoKernelSnapshot] = useState(true);
  const [requirePreKernelSnap, setRequirePreKernelSnap] = useState(true);
  const [snapshotBackend, setSnapshotBackend] = useState<'auto' | 'zfs' | 'btrfs' | 'snapper'>('auto');
  const [snapshotRetentionCount, setSnapshotRetentionCount] = useState(7);
  const [includeArch, setIncludeArch] = useState(true);
  const [includeDocker, setIncludeDocker] = useState(true);
  const [targetZfsDataset, setTargetZfsDataset] = useState('');

  // Kernel Pre-Notification state
  const [notifyBeforeKernelUpdate, setNotifyBeforeKernelUpdate] = useState(true);
  const [holdKernelUntilNotified, setHoldKernelUntilNotified] = useState(true);
  const [kernelPreNotifyLeadHours, setKernelPreNotifyLeadHours] = useState(6);
  const [notifyEmail, setNotifyEmail] = useState('');
  const [notifyPush, setNotifyPush] = useState(true);
  const [notifyEmailEnabled, setNotifyEmailEnabled] = useState(true);
  const [notifyWall, setNotifyWall] = useState(true);

  // Pre-Reboot 2.5G/10G NIC Validation state
  const [validateNicBeforeReboot, setValidateNicBeforeReboot] = useState(true);
  const [blockRebootOnNicFailure, setBlockRebootOnNicFailure] = useState(true);
  const [autoRebuildDkmsOnFailure, setAutoRebuildDkmsOnFailure] = useState(true);
  const [selectedTargetKernel, setSelectedTargetKernel] = useState('');
  const [nicFilter, setNicFilter] = useState<'all' | 'active' | 'dkms' | 'issues'>('all');

  // Rollback confirm
  const [rollbackTarget, setRollbackTarget] = useState<string | null>(null);
  const [rollbackPhrase, setRollbackPhrase] = useState('');

  const syncFormFromStatus = (data: MaintenancePilotStatus) => {
    setAutoInstallEnabled(data.config.autoInstallEnabled);
    setDayOfWeek(data.config.dayOfWeek);
    setWindowTime(data.config.windowTime);
    setAutoSnapshot(data.config.autoSnapshotBeforeUpdate);
    setAutoKernelSnapshot(data.config.autoSnapshotBeforeKernelUpdate !== false);
    setRequirePreKernelSnap(data.config.requirePreKernelSnapshotBeforeApply !== false);
    setSnapshotBackend(data.config.snapshotBackend || 'auto');
    setSnapshotRetentionCount(data.config.snapshotRetentionCount || 7);
    setIncludeArch(data.config.includeArchPackages);
    setIncludeDocker(data.config.includeDockerImages);
    setTargetZfsDataset(data.config.targetZfsDataset || data.zfsDatasets[0] || '');

    setNotifyBeforeKernelUpdate(data.config.notifyBeforeKernelUpdate !== false);
    setHoldKernelUntilNotified(data.config.holdKernelUntilNotified !== false);
    setKernelPreNotifyLeadHours(data.config.kernelPreNotifyLeadHours || 6);
    setNotifyEmail(data.config.notifyEmail || '');
    setNotifyPush(data.config.notifyChannels?.push !== false);
    setNotifyEmailEnabled(data.config.notifyChannels?.email !== false);
    setNotifyWall(data.config.notifyChannels?.wall !== false);

    setValidateNicBeforeReboot(data.config.validateNicModulesBeforeReboot !== false);
    setBlockRebootOnNicFailure(data.config.blockRebootOnNicFailure !== false);
    setAutoRebuildDkmsOnFailure(data.config.autoRebuildDkmsOnFailure !== false);
    setSelectedTargetKernel(data.nicValidation?.targetKernel || data.targetKernel || data.runningKernel || '');
  };

  const loadRiskCheck = useCallback(async () => {
    if (!isLive) {
      setRiskReport({ ...PREVIEW_RISK_REPORT, checkedAt: new Date().toISOString() });
      onNotify('Vorschau: Arch-Paket-Risikocheck abgeschlossen (2 kritisch · 2 hoch).');
      return;
    }
    setBusy(true);
    try {
      const report = await fetchLiveMaintenanceRiskCheck(adminToken);
      setRiskReport(report);
      onNotify(report.summary);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth?.();
      else onNotify(err instanceof Error ? err.message : 'Paket-Risikocheck fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  }, [isLive, adminToken, onNotify, onRequireAuth]);

  const loadStatus = useCallback(async () => {
    if (!isLive) return;
    setLoading(true);
    setError(null);
    try {
      const [data, risk] = await Promise.all([
        fetchLiveMaintenancePilotStatus(adminToken),
        fetchLiveMaintenanceRiskCheck(adminToken).catch(() => null),
      ]);
      setStatus(data);
      if (risk) setRiskReport(risk);
      syncFormFromStatus(data);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
        setError('Anmeldung erforderlich für den Wartungs-Lotsen.');
      } else {
        setError(err instanceof Error ? err.message : 'Status konnte nicht geladen werden.');
      }
    } finally {
      setLoading(false);
    }
  }, [isLive, adminToken, onRequireAuth]);

  const copyCommand = (cmd: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(cmd);
    }
    setCopiedCmd(cmd);
    onNotify('Wartungsbefehl in die Zwischenablage kopiert.');
    setTimeout(() => setCopiedCmd(null), 1800);
  };

  useEffect(() => {
    if (isLive) void loadStatus();
    else syncFormFromStatus(PREVIEW_MAINT_STATUS);
  }, [isLive, loadStatus]);

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      autoInstallEnabled,
      dayOfWeek,
      windowTime,
      autoSnapshotBeforeUpdate: autoSnapshot,
      autoSnapshotBeforeKernelUpdate: autoKernelSnapshot,
      requirePreKernelSnapshotBeforeApply: requirePreKernelSnap,
      snapshotBackend,
      snapshotRetentionCount,
      notifyBeforeKernelUpdate,
      holdKernelUntilNotified,
      kernelPreNotifyLeadHours,
      notifyEmail: notifyEmail.trim(),
      notifyChannels: {
        push: notifyPush,
        email: notifyEmailEnabled,
        wall: notifyWall,
      },
      validateNicModulesBeforeReboot: validateNicBeforeReboot,
      blockRebootOnNicFailure,
      autoRebuildDkmsOnFailure,
      includeArchPackages: includeArch,
      includeDockerImages: includeDocker,
      targetZfsDataset,
    };

    if (!isLive) {
      setStatus((prev) =>
        prev
          ? {
              ...prev,
              timerActive: autoInstallEnabled,
              precheckTimerActive: notifyBeforeKernelUpdate,
              config: {
                ...prev.config,
                ...payload,
              },
            }
          : prev
      );
      onNotify(
        `Vorschau: Wartungsfenster (${DAY_LABELS[dayOfWeek] || dayOfWeek} · ${windowTime} Uhr), Vorab-Snapshots & Kernel-Warnungen gespeichert.`
      );
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const res = await saveLiveMaintenancePilotConfig(adminToken, payload);
      setStatus(res.status);
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth?.();
      else setError(err instanceof Error ? err.message : 'Wartungsfenster konnte nicht gespeichert werden.');
    } finally {
      setBusy(false);
    }
  };

  const handleRun = async (applyNow: boolean) => {
    if (!isLive) {
      onNotify(
        applyNow
          ? 'Vorschau: Vorab-Kernel-Snapshot, Benachrichtigung & Update-Lauf simuliert abgeschlossen.'
          : 'Vorschau: Sicherheits-Prüfung abgeschlossen (3 Updates, davon 1 Kernel-Update).'
      );
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await runLiveMaintenancePilot(adminToken, { applyNow, dryRun: !applyNow });
      setStatus(res.status);
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth?.();
      else {
        const msg = err instanceof Error ? err.message : 'Update-Lauf fehlgeschlagen.';
        setError(msg);
        onNotify(msg);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCreatePreSnapshot = async (kind: 'prekernel' | 'preupdate') => {
    if (!isLive) {
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const ds = targetZfsDataset || 'tank';
      const snapName = `${ds}@arctis-${kind}-${stamp}`;
      setStatus((prev) =>
        prev
          ? {
              ...prev,
              safetySnapshots: [
                { name: snapName, creation: 'Gerade eben', used: '0B', kind, backend: 'zfs' },
                ...prev.safetySnapshots,
              ],
              config: {
                ...prev.config,
                history: [
                  {
                    id: `mpilot-snap-${Date.now()}`,
                    finishedAt: new Date().toISOString(),
                    durationSec: 1,
                    status: 'SNAPSHOT',
                    snapshot: snapName,
                    packagesChecked: 0,
                    summary: `Vorschau: ${kind === 'prekernel' ? 'Vorab-Kernel-Snapshot' : 'Rettungsnetz-Snapshot'} erstellt (${snapName}).`,
                  },
                  ...prev.config.history,
                ],
              },
            }
          : prev
      );
      onNotify(`Vorschau: Vorab-Snapshot ${snapName} erstellt.`);
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const res = await createLiveMaintenancePilotSnapshot(adminToken, { kind });
      setStatus(res.status);
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth?.();
      else {
        const msg = err instanceof Error ? err.message : 'Vorab-Snapshot fehlgeschlagen.';
        setError(msg);
        onNotify(msg);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSendKernelAlert = async (isTest: boolean) => {
    if (!isLive) {
      const nowIso = new Date().toISOString();
      const summary = isTest
        ? 'Vorschau: Test-Warnung über Push (ntfy/telegram) & E-Mail simuliert zugestellt.'
        : 'Vorschau: Kernel-Update-Vorwarnung (linux-lts 6.12.10-1 → 6.12.11-1) zugestellt.';
      setStatus((prev) =>
        prev
          ? {
              ...prev,
              config: {
                ...prev.config,
                lastKernelAlertAt: nowIso,
                lastKernelAlertSummary: summary,
                history: [
                  {
                    id: `mpilot-alert-${Date.now()}`,
                    finishedAt: nowIso,
                    durationSec: 1,
                    status: 'WARNUNG',
                    snapshot: prev.safetySnapshots[0]?.name || null,
                    packagesChecked: prev.kernelUpdates.length,
                    summary,
                  },
                  ...prev.config.history,
                ],
              },
            }
          : prev
      );
      onNotify(summary);
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const res = await notifyLiveMaintenancePilotKernel(adminToken, {
        test: isTest,
        createPreSnapshot: !isTest && autoKernelSnapshot,
      });
      setStatus(res.status);
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth?.();
      else {
        const msg = err instanceof Error ? err.message : 'Kernel-Benachrichtigung fehlgeschlagen.';
        setError(msg);
        onNotify(msg);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleValidateNics = async (attemptDkmsRebuild: boolean) => {
    const targetK = selectedTargetKernel || status?.nicValidation?.targetKernel || status?.runningKernel || '';
    if (!isLive) {
      const nowIso = new Date().toISOString();
      const msg = attemptDkmsRebuild
        ? `Vorschau: DKMS-Rebuild & 2.5G/10G-NIC-Validierung für Ziel-Kernel ${targetK} erfolgreich — Neustart freigegeben.`
        : `Vorschau: 2.5G/10G-NIC-Vorabvalidierung für Ziel-Kernel ${targetK} abgeschlossen — alle aktiven NIC-Module verifiziert.`;
      setStatus((prev) =>
        prev
          ? {
              ...prev,
              nicValidation: prev.nicValidation
                ? { ...prev.nicValidation, checkedAt: nowIso, targetKernel: targetK }
                : prev.nicValidation,
              config: {
                ...prev.config,
                lastNicValidationAt: nowIso,
                lastNicValidationSummary: msg,
                history: [
                  {
                    id: `mpilot-nicval-${Date.now()}`,
                    finishedAt: nowIso,
                    durationSec: 1,
                    status: 'OK',
                    snapshot: null,
                    packagesChecked: prev.nicValidation?.counts.total ?? 12,
                    summary: msg,
                  },
                  ...prev.config.history,
                ],
              },
            }
          : prev
      );
      onNotify(msg);
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const res = await validateLiveMaintenancePilotNics(adminToken, {
        targetKernel: targetK || undefined,
        attemptDkmsRebuild,
        notifyOnFailure: true,
      });
      setStatus(res.status);
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth?.();
      else {
        const msg = err instanceof Error ? err.message : 'NIC-Validierung fehlgeschlagen.';
        setError(msg);
        onNotify(msg);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRollback = async () => {
    if (!rollbackTarget) return;
    if (rollbackPhrase.trim().toUpperCase() !== 'ZURUECKROLLEN') {
      onNotify('Bitte exakt "ZURUECKROLLEN" zur Bestätigung eingeben.');
      return;
    }
    if (!isLive) {
      onNotify(`Vorschau: Rollback auf ${rollbackTarget} simuliert.`);
      setRollbackTarget(null);
      setRollbackPhrase('');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await rollbackLiveMaintenancePilot(adminToken, {
        snapshot: rollbackTarget,
        confirmPhrase: rollbackPhrase.trim(),
      });
      setStatus(res.status);
      setRollbackTarget(null);
      setRollbackPhrase('');
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth?.();
      else setError(err instanceof Error ? err.message : 'Rollback fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  };

  const kernelCount = status?.kernelUpdates?.length ?? 0;

  return (
    <div className="space-y-6">
      {/* Header & KPI Overview */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Wartungsfenster &amp; Sicherheits-Lotse („Auto-Update mit Rettungsnetz“)
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Erkennt Kernel- &amp; System-Updates frühzeitig, legt automatisch geschützte Vorab-Snapshots (ZFS, Snapper oder Btrfs) an und warnt vor Kernel-Updates per Push, E-Mail &amp; Terminal.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-slate-200 dark:border-white/[0.12] p-0.5 bg-slate-50 dark:bg-[#141414]">
              <button
                type="button"
                onClick={() => setViewMode('guided')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                  viewMode === 'guided'
                    ? 'bg-[#0067C0] dark:bg-[#0078D4] text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Compass className="w-3.5 h-3.5" />
                Ansicht 1: Geführter Update-Pilot
              </button>
              <button
                type="button"
                onClick={() => setViewMode('expert')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                  viewMode === 'expert'
                    ? 'bg-[#0067C0] dark:bg-[#0078D4] text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Terminal className="w-3.5 h-3.5" />
                Ansicht 2: Experten-Checkliste
              </button>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => void loadRiskCheck()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] rounded-lg disabled:opacity-50"
            >
              <ShieldAlert className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              Paket-Risikocheck
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleRun(false)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] rounded-lg disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${busy || loading ? 'animate-spin' : ''}`} />
              Jetzt prüfen
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleCreatePreSnapshot(kernelCount > 0 ? 'prekernel' : 'preupdate')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-emerald-300 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-500/10 rounded-lg disabled:opacity-50"
            >
              <Camera className="w-3.5 h-3.5" />
              Vorab-Snapshot
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleRun(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg disabled:opacity-50"
            >
              <Play className="w-3.5 h-3.5" />
              Mit Rettungsnetz updaten
            </button>
          </div>
        </div>

        {/* Dedicated Kernel-Update Pre-Warning Banner */}
        {status?.hasKernelUpdate && (
          <div className="p-4 rounded-xl border border-amber-300 dark:border-amber-500/40 bg-amber-50/80 dark:bg-amber-500/10 flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3 min-w-0">
              <Cpu className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-1 min-w-0">
                <div className="text-xs font-semibold text-amber-900 dark:text-amber-200">
                  Kernel- / Boot-Update erkannt ({kernelCount} Paket{kernelCount === 1 ? '' : 'e'}) · Laufender Kernel:{' '}
                  <span className="font-mono">{status.runningKernel || 'Arch Linux'}</span>
                </div>
                <div className="text-[11px] font-mono text-amber-800 dark:text-amber-300/90 flex flex-wrap gap-x-3 gap-y-0.5">
                  {status.kernelUpdates.map((k) => (
                    <span key={k.pkg}>
                      {k.pkg}: {k.current} → {k.next}
                    </span>
                  ))}
                </div>
                <div className="text-[11px] text-amber-800/80 dark:text-amber-300/80">
                  {status.config.autoSnapshotBeforeKernelUpdate
                    ? 'Automatischer Vorab-Kernel-Snapshot (@arctis-prekernel-*) ist vor der Installation aktiv.'
                    : 'Achtung: Automatischer Vorab-Kernel-Snapshot ist derzeit deaktiviert.'}
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleCreatePreSnapshot('prekernel')}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium border border-amber-400/70 dark:border-amber-400/40 text-amber-900 dark:text-amber-200 hover:bg-amber-100/80 dark:hover:bg-amber-500/20 rounded-lg disabled:opacity-50"
              >
                <Camera className="w-3 h-3" />
                Pre-Kernel-Snapshot
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSendKernelAlert(false)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold bg-amber-600 hover:bg-amber-700 text-white rounded-lg disabled:opacity-50"
              >
                <Send className="w-3 h-3" />
                Vorwarnung jetzt senden
              </button>
            </div>
          </div>
        )}

        {error && (
          <div className="flex items-start gap-2.5 p-3 rounded-lg border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 text-xs text-rose-700 dark:text-rose-300">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02]">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Ausstehende Arch-Pakete</div>
            <div className="flex items-baseline gap-2 mt-0.5">
              <span className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
                {status?.pendingCount ?? 0}
              </span>
              {kernelCount > 0 && (
                <span className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                  davon {kernelCount} Kernel
                </span>
              )}
            </div>
          </div>
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02]">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Vorab-Snapshots</div>
            <div className="flex items-baseline gap-2 mt-0.5">
              <span className="text-lg font-semibold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                {status?.safetySnapshots.length ?? 0}
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                max. {status?.config.snapshotRetentionCount ?? 7} behalten
              </span>
            </div>
          </div>
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02]">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Kernel-Vorwarnung</div>
            <div className="text-xs font-semibold mt-1.5 text-slate-800 dark:text-slate-100">
              {status?.config.notifyBeforeKernelUpdate
                ? `Aktiv · ${status.config.kernelPreNotifyLeadHours} Std. Vorlauf`
                : 'Deaktiviert'}
            </div>
          </div>
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02]">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Nacht-Wartungsfenster</div>
            <div className="text-xs font-semibold mt-1.5 text-slate-800 dark:text-slate-100">
              {status?.config.autoInstallEnabled
                ? `${DAY_LABELS[status.config.dayOfWeek] || status.config.dayOfWeek} · ${status.config.windowTime} Uhr`
                : 'Nur manuell'}
            </div>
          </div>
        </div>
      </section>

      {/* Arch Package Risk-Check Card (v2.97.0) */}
      {riskReport && (
        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2">
                <ShieldAlert
                  className={`w-4 h-4 ${
                    riskReport.riskLevel === 'critical'
                      ? 'text-rose-600 dark:text-rose-400'
                      : riskReport.riskLevel === 'high'
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Arch-Paket-Risikocheck &amp; Neustart-Bewertung
                </h3>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">{riskReport.summary}</p>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums">
              <span className="text-rose-600 dark:text-rose-400 font-semibold">
                Kritisch: {riskReport.counts.critical}
              </span>
              <span className="text-slate-400">·</span>
              <span className="text-amber-600 dark:text-amber-400 font-semibold">
                Hoch: {riskReport.counts.high}
              </span>
              <span className="text-slate-400">·</span>
              <span className="text-emerald-600 dark:text-emerald-400">
                Niedrig: {riskReport.counts.low}
              </span>
              <span className="text-slate-400">·</span>
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                {riskReport.rebootRequired ? 'Neustart erforderlich' : 'Kein Neustart nötig'}
              </span>
            </div>
          </div>

          {riskReport.packages.length > 0 && (
            <div className="divide-y divide-slate-100 dark:divide-white/[0.06] text-xs max-h-56 overflow-y-auto">
              {riskReport.packages.slice(0, 20).map((item) => (
                <div key={item.pkg} className="py-2 flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-mono font-semibold text-slate-900 dark:text-white">
                      {item.pkg}{' '}
                      <span className="font-normal text-slate-500">
                        {item.current} → {item.next}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">{item.reason}</div>
                  </div>
                  <span
                    className={`font-mono text-[11px] font-semibold shrink-0 ${
                      item.risk === 'critical'
                        ? 'text-rose-600 dark:text-rose-400'
                        : item.risk === 'high'
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {item.risk === 'critical' ? 'KRITISCH' : item.risk === 'high' ? 'HOCH' : 'NIEDRIG'}
                    {item.serviceHint ? ` · ${item.serviceHint}` : ''}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {viewMode === 'expert' ? (
        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white inline-flex items-center gap-2">
              <Terminal className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              Experten-Checkliste &amp; Direkte pacman- / Pre-Snapshot-Befehle
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Empfohlene Schrittfolge für sichere Arch-Linux-Systemupdates mit ZFS/Btrfs-Rettungsnetz und DKMS-Verifikation.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
            {[
              '1. Ausstehende Pakete & Arch-News vor pacman -Syu prüfen',
              '2. Vorab-Snapshot (ZFS @arctis-prekernel oder Btrfs/Snapper) anlegen',
              '3. Nach Kernel-/ZFS-Update mkinitcpio & DKMS-Status verifizieren',
              '4. 2.5G/10G-NIC-Module im Ziel-Kernel prüfen, erst dann neu starten',
            ].map((step) => (
              <div
                key={step}
                className="flex items-start gap-2 p-2.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/50 dark:bg-white/[0.02]"
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                <span className="text-slate-700 dark:text-slate-200">{step}</span>
              </div>
            ))}
          </div>
          <div className="space-y-2.5">
            {[
              {
                label: 'Alle ausstehenden Arch-Updates ohne Installation prüfen',
                cmd: 'checkupdates || pacman -Qu',
              },
              {
                label: 'ZFS Pre-Update-Snapshot erstellen (oder Btrfs Snapshot)',
                cmd: `sudo zfs snapshot ${targetZfsDataset || 'tank'}@arctis-preupdate-$(date +%Y%m%d-%H%M)`,
              },
              {
                label: 'Arch-System aktualisieren & Initramfs/DKMS prüfen',
                cmd: 'sudo pacman -Syu && sudo dkms status && sudo mkinitcpio -P',
              },
              {
                label: 'Nach Kernel-Update laufenden vs. installierten Kernel vergleichen',
                cmd: 'uname -r && pacman -Q linux-lts linux zfs-dkms',
              },
            ].map((entry) => (
              <div
                key={entry.label}
                className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#111111] flex flex-wrap items-center justify-between gap-2"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="text-xs font-medium text-slate-800 dark:text-slate-200">{entry.label}</div>
                  <code className="block font-mono text-[11px] text-[#0067C0] dark:text-[#4CC2FF] break-all">
                    {entry.cmd}
                  </code>
                </div>
                <button
                  type="button"
                  onClick={() => copyCommand(entry.cmd)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium border border-slate-200 dark:border-white/[0.14] hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                >
                  {copiedCmd === entry.cmd ? (
                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  Kopieren
                </button>
              </div>
            ))}
          </div>
        </section>
      ) : (
        <>
      {/* Schedule, Pre-Snapshot & Kernel Notification Policy Form */}
      <form onSubmit={handleSaveConfig} className="space-y-6">
        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-5">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Wartungsfenster &amp; Automatische Vorab-Snapshots
            </h3>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 gap-4">
            <label className="block space-y-1 text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-300">Wochentag</span>
              <select
                value={dayOfWeek}
                onChange={(e) => setDayOfWeek(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.14] bg-slate-50 dark:bg-[#141414] text-slate-900 dark:text-white"
              >
                {Object.entries(DAY_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1 text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-300">Uhrzeit (Nachtfenster)</span>
              <input
                type="time"
                value={windowTime}
                onChange={(e) => setWindowTime(e.target.value)}
                className="w-full px-3 py-2 rounded-lg font-mono border border-slate-200 dark:border-white/[0.14] bg-slate-50 dark:bg-[#141414] text-slate-900 dark:text-white"
              />
            </label>

            <label className="block space-y-1 text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-300">Snapshot-Backend</span>
              <select
                value={snapshotBackend}
                onChange={(e) => setSnapshotBackend(e.target.value as 'auto' | 'zfs' | 'btrfs' | 'snapper')}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.14] bg-slate-50 dark:bg-[#141414] text-slate-900 dark:text-white"
              >
                {Object.entries(SNAP_BACKEND_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1 text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-300">ZFS-Dataset</span>
              <input
                type="text"
                list="arctis-mpilot-zfs"
                value={targetZfsDataset}
                onChange={(e) => setTargetZfsDataset(e.target.value)}
                placeholder="Automatisch (erster Pool)"
                className="w-full px-3 py-2 rounded-lg font-mono border border-slate-200 dark:border-white/[0.14] bg-slate-50 dark:bg-[#141414] text-slate-900 dark:text-white"
              />
              <datalist id="arctis-mpilot-zfs">
                {(status?.zfsDatasets || []).map((ds) => (
                  <option key={ds} value={ds} />
                ))}
              </datalist>
            </label>

            <label className="block space-y-1 text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-300">Aufbewahrung (Anzahl)</span>
              <input
                type="number"
                min={2}
                max={30}
                value={snapshotRetentionCount}
                onChange={(e) => setSnapshotRetentionCount(Math.max(2, Math.min(30, Number(e.target.value) || 7)))}
                className="w-full px-3 py-2 rounded-lg font-mono border border-slate-200 dark:border-white/[0.14] bg-slate-50 dark:bg-[#141414] text-slate-900 dark:text-white"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-1 text-xs text-slate-700 dark:text-slate-300">
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={autoInstallEnabled}
                onChange={(e) => setAutoInstallEnabled(e.target.checked)}
              />
              Automatische Installation im Wartungsfenster (systemd-Timer)
            </label>
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={autoSnapshot}
                onChange={(e) => setAutoSnapshot(e.target.checked)}
              />
              Vor jedem Update automatisch Vorab-Snapshot erstellen
            </label>
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={autoKernelSnapshot}
                onChange={(e) => setAutoKernelSnapshot(e.target.checked)}
              />
              Dedizierten Pre-Kernel-Snapshot (@arctis-prekernel-*) vor Kernel-Updates erzwingen
            </label>
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={requirePreKernelSnap}
                onChange={(e) => setRequirePreKernelSnap(e.target.checked)}
              />
              Kernel-Update abbrechen, falls Vorab-Snapshot fehlschlägt (Sicherheitssperre)
            </label>
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={includeArch}
                onChange={(e) => setIncludeArch(e.target.checked)}
              />
              Arch-Systempakete aktualisieren
            </label>
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={includeDocker}
                onChange={(e) => setIncludeDocker(e.target.checked)}
              />
              Laufende Docker-Images aktualisieren
            </label>
          </div>
        </section>

        {/* Kernel Update Notifications Section */}
        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Benachrichtigungen vor Kernel- &amp; Boot-Updates
              </h3>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSendKernelAlert(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] rounded-lg disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                Test-Warnung senden
              </button>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                Regeln speichern
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <label className="block space-y-1 text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-300">Vorlaufzeit vor Auto-Installation</span>
              <select
                value={kernelPreNotifyLeadHours}
                onChange={(e) => setKernelPreNotifyLeadHours(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.14] bg-slate-50 dark:bg-[#141414] text-slate-900 dark:text-white"
              >
                <option value={1}>1 Stunde vorher warnen</option>
                <option value={3}>3 Stunden vorher warnen</option>
                <option value={6}>6 Stunden vorher warnen (Standard)</option>
                <option value={12}>12 Stunden vorher warnen</option>
                <option value={24}>24 Stunden vorher warnen</option>
              </select>
            </label>

            <label className="block space-y-1 text-xs md:col-span-2">
              <span className="font-medium text-slate-700 dark:text-slate-300">
                E-Mail-Empfänger für Kernel-Warnungen (optional — sonst Standard-Alert-E-Mail)
              </span>
              <input
                type="email"
                value={notifyEmail}
                onChange={(e) => setNotifyEmail(e.target.value)}
                placeholder="admin@beispiel.de"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.14] bg-slate-50 dark:bg-[#141414] text-slate-900 dark:text-white"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs text-slate-700 dark:text-slate-300">
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={notifyBeforeKernelUpdate}
                onChange={(e) => setNotifyBeforeKernelUpdate(e.target.checked)}
              />
              Automatisch vor Kernel-, Firmware- &amp; ZFS-Updates benachrichtigen (alle 6 Std. Vorprüfung)
            </label>
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={holdKernelUntilNotified}
                onChange={(e) => setHoldKernelUntilNotified(e.target.checked)}
              />
              Geplantes Kernel-Update erst nach Ablauf der Vorlaufzeit automatisch installieren
            </label>
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={validateNicBeforeReboot}
                onChange={(e) => setValidateNicBeforeReboot(e.target.checked)}
              />
              Vor Neustart automatisch alle 2.5G/5G/10G-NIC-Kernel-Module validieren
            </label>
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={blockRebootOnNicFailure}
                onChange={(e) => setBlockRebootOnNicFailure(e.target.checked)}
              />
              Neustart sperren &amp; alarmieren, falls ein aktives 2.5G/10G-Modul im Ziel-Kernel fehlt
            </label>
            <label className="inline-flex items-center gap-2 md:col-span-2">
              <input
                type="checkbox"
                checked={autoRebuildDkmsOnFailure}
                onChange={(e) => setAutoRebuildDkmsOnFailure(e.target.checked)}
              />
              Fehlende DKMS-Treiber (r8125 / r8126 / r8127 / r8152-dkms) vor Neustart automatisch neu kompilieren (dkms autoinstall)
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-5 pt-2 border-t border-slate-100 dark:border-white/[0.06] text-xs text-slate-700 dark:text-slate-300">
            <span className="font-medium text-slate-500 dark:text-slate-400">Benachrichtigungskanäle:</span>
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={notifyPush} onChange={(e) => setNotifyPush(e.target.checked)} />
              Push (Telegram / Discord / ntfy / Pushover
              {(status?.activePushChannels || []).length > 0
                ? ` · aktiv: ${status?.activePushChannels.join(', ')}`
                : ''}
              )
            </label>
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={notifyEmailEnabled}
                onChange={(e) => setNotifyEmailEnabled(e.target.checked)}
              />
              E-Mail (msmtp)
            </label>
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={notifyWall} onChange={(e) => setNotifyWall(e.target.checked)} />
              SSH-/TTY-Warnbanner (wall)
            </label>
          </div>

          {status?.config.lastKernelAlertAt && (
            <div className="text-[11px] text-slate-500 dark:text-slate-400 pt-1">
              Letzte Kernel-Warnung ({new Date(status.config.lastKernelAlertAt).toLocaleString('de-DE')}):{' '}
              <span className="text-slate-700 dark:text-slate-300">{status.config.lastKernelAlertSummary}</span>
            </div>
          )}
        </section>
      </form>

      {/* Pre-Reboot 2.5G/5G/10G NIC Kernel-Module Validation Section */}
      {status?.nicValidation && (
        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Network className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Vorab-Validierung: 2.5G / 5G / 10G+ NIC-Kernel-Module vor Neustart
                </h3>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Prüft für Intel, Realtek (PCIe/USB/DKMS), Aquantia/Marvell, TP-Link TX401, Mellanox, Broadcom, Chelsio, Solarflare, QLogic &amp; Emulex, ob Kernel-Modul, DKMS-Build, Firmware und softdep-Regeln im Ziel-Kernel vorhanden sind.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {(status.nicValidation.installedKernels || []).length > 0 && (
                <select
                  value={selectedTargetKernel || status.nicValidation.targetKernel}
                  onChange={(e) => setSelectedTargetKernel(e.target.value)}
                  className="px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-white/[0.14] bg-slate-50 dark:bg-[#141414] text-slate-900 dark:text-white"
                  title="Ziel-Kernel für Modulprüfung"
                >
                  {status.nicValidation.installedKernels.map((k) => (
                    <option key={k} value={k}>
                      Ziel-Kernel: {k}
                    </option>
                  ))}
                </select>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleValidateNics(false)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] rounded-lg disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
                Jetzt prüfen
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleValidateNics(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg disabled:opacity-50"
              >
                <Wrench className="w-3.5 h-3.5" />
                DKMS reparieren &amp; prüfen
              </button>
            </div>
          </div>

          {/* Reboot Safety Traffic Light Banner */}
          <div
            className={`p-3.5 rounded-lg border flex flex-wrap items-center justify-between gap-3 text-xs ${
              status.nicValidation.rebootSafe
                ? 'border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-500/10 text-emerald-900 dark:text-emerald-200'
                : 'border-rose-300 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-500/15 text-rose-900 dark:text-rose-200'
            }`}
          >
            <div className="flex items-start gap-2.5 min-w-0">
              {status.nicValidation.rebootSafe ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <ShieldAlert className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              )}
              <div className="space-y-0.5 min-w-0">
                <div className="font-semibold">
                  {status.nicValidation.rebootSafe
                    ? 'Neustart-Freigabe erteilt — Netzwerk-Erreichbarkeit im Ziel-Kernel verifiziert'
                    : 'NEUSTART GESPERRT — Fehlendes 2.5G/10G-NIC-Modul im Ziel-Kernel erkannt!'}
                </div>
                <div className="text-[11px] opacity-90">{status.nicValidation.summary}</div>
              </div>
            </div>
            <div className="flex items-center gap-2 font-mono text-[11px] shrink-0">
              <span>Aktiv: {status.nicValidation.runningKernel}</span>
              <span>→</span>
              <span className="font-semibold">Ziel: {status.nicValidation.targetKernel}</span>
            </div>
          </div>

          {/* Filter Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: `Alle (${status.nicValidation.counts.total})` },
                  { id: 'active', label: `Aktiv am Host (${status.nicValidation.counts.activeOnHost})` },
                  { id: 'dkms', label: 'DKMS-Module' },
                  {
                    id: 'issues',
                    label: `Warnung / Fehler (${status.nicValidation.counts.warn + status.nicValidation.counts.error})`,
                  },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setNicFilter(f.id)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors ${
                    nicFilter === f.id
                      ? 'bg-[#0067C0] text-white border-[#0067C0] dark:bg-[#0078D4] dark:border-[#0078D4]'
                      : 'border-slate-200 dark:border-white/[0.12] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/[0.05]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <span className="text-[11px] text-slate-400">
              Geprüft: {new Date(status.nicValidation.checkedAt).toLocaleString('de-DE')}
            </span>
          </div>

          {/* Module Table */}
          <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-white/[0.06] text-xs">
            {status.nicValidation.modules
              .filter((m) => {
                if (nicFilter === 'active') return m.activeOnHost || m.autoloadConfigured;
                if (nicFilter === 'dkms') return m.dkms;
                if (nicFilter === 'issues') return m.status === 'FEHLER' || m.status === 'WARNUNG';
                return true;
              })
              .map((m) => (
                <div key={m.moduleName} className="py-2.5 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono font-semibold text-slate-900 dark:text-white">{m.moduleName}</span>
                      <span className="px-1.5 py-0.5 text-[10px] font-mono rounded bg-slate-100 dark:bg-white/[0.07] text-slate-700 dark:text-slate-300">
                        {m.speed}
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">{m.vendor}</span>
                      {m.activeOnHost && (
                        <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-[#0067C0]/10 dark:bg-[#4CC2FF]/15 text-[#0067C0] dark:text-[#4CC2FF]">
                          Aktiv ({m.interfaces.join(', ')})
                        </span>
                      )}
                      {m.dkms && (
                        <span className="px-1.5 py-0.5 text-[10px] font-medium rounded bg-purple-100 dark:bg-purple-500/20 text-purple-800 dark:text-purple-300">
                          DKMS: {m.dkmsStatus}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {m.label} · {m.detail}
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 text-[10px] font-semibold rounded shrink-0 ${
                      m.status === 'OK'
                        ? 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300'
                        : m.status === 'FEHLER'
                        ? 'bg-rose-100 dark:bg-rose-500/25 text-rose-800 dark:text-rose-300'
                        : m.status === 'WARNUNG'
                        ? 'bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300'
                        : 'bg-slate-100 dark:bg-white/[0.06] text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {m.status}
                  </span>
                </div>
              ))}
          </div>
        </section>
      )}

      {/* Pending Packages + Safety Snapshots Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-100">
              <Package className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              Verfügbare System-Updates ({status?.pendingCount ?? 0})
            </div>
            {status?.runningKernel && (
              <span className="text-[11px] font-mono text-slate-400">Kernel {status.runningKernel}</span>
            )}
          </div>
          {(status?.pendingPackages || []).length === 0 ? (
            <div className="py-6 text-center text-xs text-emerald-600 dark:text-emerald-400">
              Alle installierten Systempakete sind auf dem neuesten Stand.
            </div>
          ) : (
            <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-white/[0.06] text-xs font-mono">
              {(status?.pendingPackages || []).slice(0, 35).map((p) => (
                <div key={p.pkg} className="py-2 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-semibold text-slate-900 dark:text-white truncate">{p.pkg}</span>
                    {p.isKernelPackage && (
                      <span className="px-1.5 py-0.5 text-[10px] font-sans font-semibold rounded bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 shrink-0">
                        Kernel/Boot
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] text-slate-500 shrink-0">
                    {p.current} → <span className="text-[#0067C0] dark:text-[#4CC2FF]">{p.next}</span>
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-100">
              <Layers className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              Vorab- &amp; Rettungsnetz-Snapshots (1-Klick-Zurückrollen)
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleCreatePreSnapshot('prekernel')}
              className="text-[11px] font-medium text-[#0067C0] dark:text-[#4CC2FF] hover:underline disabled:opacity-50"
            >
              + Pre-Kernel-Snapshot
            </button>
          </div>
          {(status?.safetySnapshots || []).length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-500">
              Noch keine Vorab-Snapshots vorhanden. Werden vor Updates oder Kernel-Aktualisierungen automatisch angelegt.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-white/[0.06] text-xs">
              {(status?.safetySnapshots || []).map((s) => {
                const isPreKernel = s.kind === 'prekernel' || s.name.includes('prekernel');
                const canZfsRollback = !s.name.startsWith('btrfs:') && !s.name.startsWith('snapper:');
                return (
                  <div key={s.name} className="py-2.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-[11px] font-semibold text-slate-900 dark:text-white truncate">
                            {s.name}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 text-[10px] font-semibold rounded shrink-0 ${
                              isPreKernel
                                ? 'bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300'
                                : 'bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300'
                            }`}
                          >
                            {isPreKernel ? 'Pre-Kernel' : 'Pre-Update'}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {s.creation} · belegt {s.used}
                        </div>
                      </div>
                      {canZfsRollback && (
                        <button
                          type="button"
                          onClick={() => {
                            setRollbackTarget(rollbackTarget === s.name ? null : s.name);
                            setRollbackPhrase('');
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium border border-amber-300 dark:border-amber-500/40 text-amber-700 dark:text-amber-300 rounded-md hover:bg-amber-50 dark:hover:bg-amber-500/10 shrink-0"
                        >
                          <RotateCcw className="w-3 h-3" />
                          Zurückrollen
                        </button>
                      )}
                    </div>
                    {rollbackTarget === s.name && (
                      <div className="flex items-center gap-2 pt-1">
                        <input
                          type="text"
                          value={rollbackPhrase}
                          onChange={(e) => setRollbackPhrase(e.target.value)}
                          placeholder="ZURUECKROLLEN eintippen"
                          className="flex-1 px-2.5 py-1 text-xs font-mono rounded-md border border-amber-300 dark:border-amber-500/40 bg-slate-50 dark:bg-[#141414] text-slate-900 dark:text-white"
                        />
                        <button
                          type="button"
                          disabled={busy || rollbackPhrase.trim().toUpperCase() !== 'ZURUECKROLLEN'}
                          onClick={() => void handleRollback()}
                          className="px-3 py-1 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-md disabled:opacity-40"
                        >
                          Ausführen
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* History */}
      {(status?.config.history || []).length > 0 && (
        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Wartungs- &amp; Benachrichtigungs-Protokoll
          </h3>
          <div className="divide-y divide-slate-100 dark:divide-white/[0.06] text-xs">
            {(status?.config.history || []).slice(0, 10).map((h) => (
              <div key={h.id} className="py-2.5 flex items-start justify-between gap-3">
                <div className="flex items-start gap-2 min-w-0">
                  {h.status === 'FEHLER' ? (
                    <AlertTriangle className="w-3.5 h-3.5 text-rose-500 shrink-0 mt-0.5" />
                  ) : h.status === 'WARNUNG' ? (
                    <Bell className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                  ) : h.status === 'SNAPSHOT' ? (
                    <Camera className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF] shrink-0 mt-0.5" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <div className="font-medium text-slate-800 dark:text-slate-100">{h.summary}</div>
                    {h.snapshot && <div className="text-[11px] font-mono text-slate-400">Snapshot: {h.snapshot}</div>}
                  </div>
                </div>
                <span className="text-[11px] font-mono text-slate-400 shrink-0">
                  {new Date(h.finishedAt).toLocaleString('de-DE')}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
        </>
      )}
    </div>
  );
};
