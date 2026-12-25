import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Download,
  Lock,
  Power,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Trash2,
  Wrench,
  XCircle,
} from 'lucide-react';
import {
  executeHostAction,
  fetchLivePacmanStatus,
  fetchLiveUpgradeStatus,
  LiveBootFailbackStatus,
  LiveConnectionMode,
  LivePacmanStatus,
  LivePrePacmanSnapshot,
  LiveUpgradeJob,
  startLivePacmanUpgrade,
} from '../../utils/liveHostClient';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface PacmanLiveUpgradePanelProps {
  connectionMode: LiveConnectionMode;
  adminToken: string | null;
  onRequireAuth: () => void;
  onNotify: (msg: string) => void;
  onRefreshLiveHost?: () => void;
  initialViewMode?: DualViewMode;
}

const DEFAULT_BOOT_FAILBACK: LiveBootFailbackStatus = {
  supported: true,
  grubAvailable: true,
  rootFsType: 'btrfs',
  guardInstalled: true,
  grubEntryExists: true,
  confirmServiceEnabled: true,
  status: 'idle',
  armed: false,
  bootAttempts: 0,
  failbackTriggered: false,
  bootedIntoFailback: false,
  bootedFailbackSnapshot: null,
  snapshotName: 'pre-pacman-20261211-041200',
  grubEntryTitle: 'ArctisOS Boot-Failback (pre-pacman-20261211-041200)',
  cloneTarget: '/.snapshots/failback-pre-pacman-20261211-041200',
  armedAt: null,
  confirmedAt: '2026-12-11T04:18:00Z',
  failbackTriggeredAt: null,
  note: 'GRUB One-Shot Boot-Wächter & arctis-boot-confirm.service einsatzbereit.',
  kernelBackup: {
    snapshotName: 'pre-pacman-20261211-041200',
    kernelFile: 'vmlinuz-linux-lts',
    initrdFiles: ['intel-ucode.img', 'amd-ucode.img', 'initramfs-linux-lts.img'],
    kernelRelease: '6.18.67-1-lts',
    createdAt: '2026-12-11T04:12:00Z',
  },
};

const PREVIEW_PACMAN_STATUS: LivePacmanStatus = {
  ok: true,
  checkedAt: new Date().toISOString(),
  runningKernel: '6.18.67-1-lts',
  installedKernels: ['6.18.67-1-lts'],
  rebootRequired: false,
  rootFs: {
    fsType: 'btrfs',
    source: '/dev/sda2[/@]',
    supported: true,
    zfsDataset: null,
  },
  pendingPackages: [
    { name: 'linux-lts', currentVersion: '6.18.67-1', newVersion: '6.18.68-1', requiresReboot: true },
    { name: 'samba', currentVersion: '4.21.2-1', newVersion: '4.21.3-1', requiresReboot: false },
    { name: 'btrfs-progs', currentVersion: '6.12-1', newVersion: '6.12.1-1', requiresReboot: false },
    { name: 'openssh', currentVersion: '9.9p1-2', newVersion: '9.9p2-1', requiresReboot: false },
  ],
  preSnapshots: [
    {
      id: 'preview-snap-1',
      name: 'pre-pacman-20261211-041200',
      fsType: 'btrfs',
      target: '/.snapshots/pre-pacman-20261211-041200',
      createdAt: '2026-12-11 04:12:00',
      usedMb: 42,
    },
  ],
  bootFailback: DEFAULT_BOOT_FAILBACK,
  upgradeJob: {
    running: false,
    phase: 'idle',
    preSnapshotName: null,
    preSnapshotFs: null,
    preSnapshotPath: null,
    bootFailbackArmed: false,
    startedAt: null,
    finishedAt: null,
    exitCode: null,
    rebootRequired: false,
    logs: [],
  },
};

const EMPTY_LIVE_PACMAN_STATUS: LivePacmanStatus = {
  ok: true,
  checkedAt: '',
  runningKernel: 'Lade Host-Kernel...',
  installedKernels: [],
  rebootRequired: false,
  rootFs: {
    fsType: 'btrfs',
    source: '',
    supported: false,
    zfsDataset: null,
  },
  pendingPackages: [],
  preSnapshots: [],
  bootFailback: {
    supported: false,
    grubAvailable: false,
    rootFsType: 'unknown',
    guardInstalled: false,
    grubEntryExists: false,
    confirmServiceEnabled: false,
    status: 'idle',
    armed: false,
    bootAttempts: 0,
    failbackTriggered: false,
    bootedIntoFailback: false,
    bootedFailbackSnapshot: null,
    snapshotName: null,
    grubEntryTitle: null,
    cloneTarget: null,
    armedAt: null,
    confirmedAt: null,
    failbackTriggeredAt: null,
    note: null,
    kernelBackup: null,
  },
  upgradeJob: {
    running: false,
    phase: 'idle',
    preSnapshotName: null,
    preSnapshotFs: null,
    preSnapshotPath: null,
    bootFailbackArmed: false,
    startedAt: null,
    finishedAt: null,
    exitCode: null,
    rebootRequired: false,
    logs: [],
  },
  totalInstalledCount: 0,
  keyPackages: [],
  pacmanLogTail: [],
  activeMirrors: [],
};

export const PacmanLiveUpgradePanel: React.FC<PacmanLiveUpgradePanelProps> = ({
  connectionMode,
  adminToken,
  onRequireAuth,
  onNotify,
  onRefreshLiveHost,
  initialViewMode = 'guided',
}) => {
  const isLive = connectionMode === 'live-host';
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const [status, setStatus] = useState<LivePacmanStatus>(() =>
    isLive ? EMPTY_LIVE_PACMAN_STATUS : PREVIEW_PACMAN_STATUS
  );
  const [job, setJob] = useState<LiveUpgradeJob>(() =>
    isLive ? EMPTY_LIVE_PACMAN_STATUS.upgradeJob : PREVIEW_PACMAN_STATUS.upgradeJob
  );
  const [loading, setLoading] = useState(isLive);
  const [syncingDb, setSyncingDb] = useState(false);
  const [creatingSnap, setCreatingSnap] = useState(false);
  const [rollbackBusyId, setRollbackBusyId] = useState<string | null>(null);
  const [failbackBusy, setFailbackBusy] = useState<string | null>(null);
  const [createPreSnapshot, setCreatePreSnapshot] = useState(true);
  const [autoBootFailback, setAutoBootFailback] = useState(true);
  const [autoHealPreFlight, setAutoHealPreFlight] = useState(true);
  const [setBtrfsDefault, setSetBtrfsDefault] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [maintBusy, setMaintBusy] = useState<string | null>(null);
  const [pendingPower, setPendingPower] = useState<'reboot' | 'poweroff' | null>(null);
  const logEndRef = useRef<HTMLDivElement | null>(null);

  const bootFailback: LiveBootFailbackStatus = status.bootFailback ?? {
    ...DEFAULT_BOOT_FAILBACK,
    supported: status.rootFs.supported,
    rootFsType: status.rootFs.fsType,
    guardInstalled: false,
    grubEntryExists: false,
    confirmServiceEnabled: false,
    status: 'idle',
    armed: false,
    snapshotName: null,
    grubEntryTitle: null,
    cloneTarget: null,
    kernelBackup: null,
    note: null,
  };

  const handleAuthOrError = useCallback(
    (err: unknown, fallbackMsg: string) => {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth();
        return;
      }
      if (err instanceof Error && err.message === 'ROOT_CONTEXT_REQUIRED') {
        setErrorMsg('Diese Aktion erfordert den Root-Kontext (sudo -i). Bitte in der Admin-Sitzung aktivieren.');
        onRequireAuth();
        return;
      }
      setErrorMsg(err instanceof Error ? err.message : fallbackMsg);
    },
    [onRequireAuth]
  );

  const loadLiveStatus = useCallback(async () => {
    if (!isLive) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await fetchLivePacmanStatus();
      setStatus(data);
      setJob(data.upgradeJob);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Host-Status nicht erreichbar.');
    } finally {
      setLoading(false);
    }
  }, [isLive]);

  useEffect(() => {
    if (isLive) {
      setStatus(EMPTY_LIVE_PACMAN_STATUS);
      setJob(EMPTY_LIVE_PACMAN_STATUS.upgradeJob);
      void loadLiveStatus();
    } else {
      setStatus(PREVIEW_PACMAN_STATUS);
      setJob(PREVIEW_PACMAN_STATUS.upgradeJob);
    }
  }, [isLive, loadLiveStatus]);

  // Poll /api/system/upgrade-status every 1.5s while a real pacman -Syu job is running
  useEffect(() => {
    if (!isLive || !job.running) return;
    const timer = window.setInterval(async () => {
      try {
        const nextJob = await fetchLiveUpgradeStatus();
        setJob(nextJob);
        if (!nextJob.running) {
          void loadLiveStatus();
          onRefreshLiveHost?.();
          onNotify(
            nextJob.exitCode === 0
              ? nextJob.bootFailbackArmed
                ? '1-Klick Arch Linux Update abgeschlossen & Boot-Failback scharfgeschaltet.'
                : '1-Klick Arch Linux Update erfolgreich abgeschlossen.'
              : `Pacman-Update mit Exit-Code ${nextJob.exitCode} beendet.`
          );
        }
      } catch {
        // Ignore transient network hiccup during upgrade
      }
    }, 1500);
    return () => window.clearInterval(timer);
  }, [isLive, job.running, loadLiveStatus, onNotify, onRefreshLiveHost]);

  useEffect(() => {
    if (job.logs.length > 0) {
      logEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [job.logs.length]);

  const handleSyncDb = async () => {
    if (!isLive) {
      onNotify('Vorschau-Modus: Auf einem echten Arch-Host synchronisiert dies pacman -Sy.');
      return;
    }
    setSyncingDb(true);
    setErrorMsg(null);
    try {
      const res = await executeHostAction(adminToken, 'pacman_sync_db', {});
      onNotify(res.message);
      await loadLiveStatus();
    } catch (err) {
      handleAuthOrError(err, 'Sync fehlgeschlagen.');
    } finally {
      setSyncingDb(false);
    }
  };

  const handleManualPreSnapshot = async () => {
    if (!isLive) {
      const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
      const formatted = `${stamp.slice(0, 8)}-${stamp.slice(8, 14)}`;
      const fake: LivePrePacmanSnapshot = {
        id: `preview-${Date.now()}`,
        name: `pre-pacman-${formatted}`,
        fsType: 'btrfs',
        target: `/.snapshots/pre-pacman-${formatted}`,
        createdAt: new Date().toISOString().slice(0, 19).replace('T', ' '),
        usedMb: 0,
      };
      setStatus((prev) => ({ ...prev, preSnapshots: [fake, ...prev.preSnapshots] }));
      onNotify(`Vorschau: Pre-Update Snapshot ${fake.name} + /boot Kernel-Sicherung erstellt.`);
      return;
    }
    setCreatingSnap(true);
    setErrorMsg(null);
    try {
      const res = await executeHostAction(adminToken, 'create_pre_update_snapshot', {});
      onNotify(res.message);
      await loadLiveStatus();
      onRefreshLiveHost?.();
    } catch (err) {
      handleAuthOrError(err, 'Snapshot fehlgeschlagen.');
    } finally {
      setCreatingSnap(false);
    }
  };

  const handleOneClickUpgrade = async () => {
    if (job.running) return;
    setErrorMsg(null);
    const effectiveFailback = createPreSnapshot && autoBootFailback;

    if (!isLive) {
      const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
      const snapName = `pre-pacman-${stamp.slice(0, 8)}-${stamp.slice(8, 14)}`;
      setJob({
        running: false,
        phase: 'completed',
        preSnapshotName: createPreSnapshot ? snapName : null,
        preSnapshotFs: createPreSnapshot ? 'btrfs' : null,
        preSnapshotPath: createPreSnapshot ? `/.snapshots/${snapName}` : null,
        bootFailbackArmed: effectiveFailback,
        startedAt: new Date().toISOString(),
        finishedAt: new Date().toISOString(),
        exitCode: 0,
        rebootRequired: status.pendingPackages.some((p) => p.requiresReboot),
        logs: [
          '[Vorschau] Auf einem echten Arch-Linux Host führt dieser Knopf aus:',
          ...(createPreSnapshot
            ? [
                `[1/3] btrfs subvolume snapshot -r / /.snapshots/${snapName}`,
                ...(effectiveFailback
                  ? ['      Kernel- & Initramfs-Sicherung nach /boot/arctis-failback/ kopiert.']
                  : []),
              ]
            : ['[1/3] Pre-Update Snapshot übersprungen']),
          '[2/3] /usr/bin/pacman -Syu --noconfirm',
          ':: Paketdatenbanken werden synchronisiert ...',
          ':: Vollständige Systemaktualisierung wird gestartet ...',
          ...(effectiveFailback
            ? [
                `[3/3] GRUB Boot-Failback scharfgeschaltet -> "ArctisOS Boot-Failback (${snapName})"`,
                '      grub-editenv /boot/grub/grubenv set arctis_boot_armed=1 arctis_boot_attempts=0',
              ]
            : []),
          '[ArctisOS] Vorschau abgeschlossen (0 Fehler).',
        ],
      });
      if (createPreSnapshot) {
        setStatus((prev) => ({
          ...prev,
          pendingPackages: [],
          rebootRequired: prev.pendingPackages.some((p) => p.requiresReboot),
          preSnapshots: [
            {
              id: `preview-${Date.now()}`,
              name: snapName,
              fsType: 'btrfs',
              target: `/.snapshots/${snapName}`,
              createdAt: new Date().toISOString().slice(0, 19).replace('T', ' '),
              usedMb: 0,
            },
            ...prev.preSnapshots,
          ],
          bootFailback: effectiveFailback
            ? {
                ...(prev.bootFailback ?? DEFAULT_BOOT_FAILBACK),
                status: 'armed',
                armed: true,
                bootAttempts: 0,
                failbackTriggered: false,
                bootedIntoFailback: false,
                snapshotName: snapName,
                grubEntryTitle: `ArctisOS Boot-Failback (${snapName})`,
                cloneTarget: `/.snapshots/failback-${snapName}`,
                armedAt: new Date().toISOString(),
                note: 'Boot-Failback scharfgeschaltet — wartet auf gesunden Neustart (arctis-boot-confirm.service).',
              }
            : prev.bootFailback,
        }));
      }
      onNotify(
        effectiveFailback
          ? 'Vorschau abgeschlossen: Pre-Update Snapshot & Boot-Failback scharfgeschaltet.'
          : 'Vorschau-Lauf abgeschlossen (im Live-Host-Betrieb läuft echtes pacman -Syu).'
      );
      return;
    }

    try {
      const startedJob = await startLivePacmanUpgrade(
        adminToken,
        createPreSnapshot,
        effectiveFailback,
        autoHealPreFlight
      );
      setJob(startedJob);
      onNotify(
        effectiveFailback
          ? 'Pre-Update Snapshot, Boot-Failback & pacman -Syu auf dem Arch-Host gestartet.'
          : createPreSnapshot
          ? 'Pre-Update Snapshot & pacman -Syu auf dem Arch-Host gestartet.'
          : 'pacman -Syu auf dem Arch-Host gestartet.'
      );
    } catch (err) {
      handleAuthOrError(err, '1-Klick-Update fehlgeschlagen.');
    }
  };

  const handleArmFailback = async (snap: LivePrePacmanSnapshot) => {
    if (!isLive) {
      setStatus((prev) => ({
        ...prev,
        bootFailback: {
          ...(prev.bootFailback ?? DEFAULT_BOOT_FAILBACK),
          status: 'armed',
          armed: true,
          bootAttempts: 0,
          failbackTriggered: false,
          bootedIntoFailback: false,
          snapshotName: snap.name,
          grubEntryTitle: `ArctisOS Boot-Failback (${snap.name})`,
          cloneTarget:
            snap.fsType === 'btrfs'
              ? `/.snapshots/failback-${snap.name}`
              : `zroot/ROOT/failback-${snap.name}`,
          armedAt: new Date().toISOString(),
          note: `Boot-Failback für ${snap.name} scharfgeschaltet.`,
        },
      }));
      onNotify(`Vorschau: Boot-Failback für ${snap.name} scharfgeschaltet.`);
      return;
    }
    setFailbackBusy(`arm-${snap.id}`);
    setErrorMsg(null);
    try {
      const res = await executeHostAction(adminToken, 'arm_boot_failback', {
        snapshotName: snap.name,
      });
      onNotify(res.message);
      await loadLiveStatus();
    } catch (err) {
      handleAuthOrError(err, 'Boot-Failback konnte nicht scharfgeschaltet werden.');
    } finally {
      setFailbackBusy(null);
    }
  };

  const handleFailbackControl = async (
    key: string,
    action: 'install_boot_failback_guard' | 'confirm_boot_healthy' | 'disarm_boot_failback',
    params: Record<string, unknown> = {}
  ) => {
    if (!isLive) {
      setStatus((prev) => {
        const cur = prev.bootFailback ?? DEFAULT_BOOT_FAILBACK;
        if (action === 'install_boot_failback_guard') {
          return {
            ...prev,
            bootFailback: {
              ...cur,
              guardInstalled: true,
              confirmServiceEnabled: true,
              note: 'GRUB-Wächter & arctis-boot-confirm.service installiert.',
            },
          };
        }
        return {
          ...prev,
          bootFailback: {
            ...cur,
            status: action === 'confirm_boot_healthy' ? 'confirmed' : 'idle',
            armed: false,
            bootAttempts: 0,
            failbackTriggered: false,
            bootedIntoFailback: false,
            confirmedAt: action === 'confirm_boot_healthy' ? new Date().toISOString() : cur.confirmedAt,
            note:
              action === 'confirm_boot_healthy'
                ? 'Systemstart manuell als gesund bestätigt — Failback-Wächter entschärft.'
                : 'Boot-Failback-Wächter entschärft.',
          },
        };
      });
      onNotify(`Vorschau: Aktion "${action}" ausgeführt.`);
      return;
    }

    setFailbackBusy(key);
    setErrorMsg(null);
    try {
      const res = await executeHostAction(adminToken, action, params);
      onNotify(res.message);
      await loadLiveStatus();
      onRefreshLiveHost?.();
    } catch (err) {
      handleAuthOrError(err, 'Boot-Failback-Aktion fehlgeschlagen.');
    } finally {
      setFailbackBusy(null);
    }
  };

  const handleRollback = async (snap: LivePrePacmanSnapshot) => {
    if (!isLive) {
      onNotify(
        snap.fsType === 'btrfs'
          ? `Vorschau: Erstellt beschreibbaren Klon /.snapshots/rollback-${snap.name}.`
          : `Vorschau: Führt zfs rollback -r ${snap.target} aus.`
      );
      return;
    }
    setRollbackBusyId(snap.id);
    setErrorMsg(null);
    try {
      const res = await executeHostAction(adminToken, 'rollback_pre_snapshot', {
        snapshotName: snap.name,
        fsType: snap.fsType,
        setDefault: snap.fsType === 'btrfs' ? setBtrfsDefault : false,
      });
      onNotify(res.message);
      await loadLiveStatus();
    } catch (err) {
      handleAuthOrError(err, 'Rollback fehlgeschlagen.');
    } finally {
      setRollbackBusyId(null);
    }
  };

  const handleMaintenanceAction = async (
    key: string,
    action: string,
    params: Record<string, unknown> = {}
  ) => {
    if (!isLive) {
      onNotify(`Vorschau-Modus: Auf einem echten Arch-Host wird "${action}" direkt ausgeführt.`);
      setPendingPower(null);
      return;
    }
    setMaintBusy(key);
    setErrorMsg(null);
    try {
      const res = await executeHostAction(adminToken, action, params);
      onNotify(res.message);
      setPendingPower(null);
      if (action !== 'system_power') {
        await loadLiveStatus();
      }
    } catch (err) {
      handleAuthOrError(err, 'Wartungsaktion fehlgeschlagen.');
    } finally {
      setMaintBusy(null);
    }
  };

  const pendingCount = status.pendingPackages.length;
  const rootFsLabel = status.rootFs.fsType.toUpperCase();

  const failbackBadge =
    bootFailback.status === 'failback_active'
      ? {
          label: 'FAILBACK AKTIV (Pre-Update Snapshot gebootet)',
          cls: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30',
        }
      : bootFailback.status === 'armed'
      ? {
          label: `Scharfgeschaltet (Versuche: ${bootFailback.bootAttempts}/1)`,
          cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
        }
      : bootFailback.status === 'confirmed'
      ? {
          label: 'Boot bestätigt (gesund)',
          cls: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
        }
      : {
          label: bootFailback.guardInstalled ? 'Bereit (inaktiv)' : 'Wächter nicht installiert',
          cls: 'bg-slate-200/70 dark:bg-white/[0.08] text-slate-600 dark:text-slate-300 border-slate-300/60 dark:border-white/[0.1]',
        };

  const kernelUpdatesCount = status.pendingPackages.filter((p) => p.requiresReboot).length;

  return (
    <div className="space-y-5">
      <DualViewStudioBanner
        title="Arch Pacman Live-Upgrade & Rollback-Studio"
        subtitle="Gesichertes pacman -Syu mit automatischem Btrfs/ZFS Pre-Snapshot, GRUB Boot-Failback und Live-Protokoll."
        versionTag="v3.6.0 Norda Kardelo"
        mode={studioMode}
        onModeChange={setStudioMode}
        onNotify={onNotify}
        reportFilename="arctis-pacman-upgrade-plan.txt"
        buildReportText={() =>
          [
            `ArctisOS Pacman Live-Upgrade Bericht`,
            `Laufender Kernel: ${status.runningKernel} · Root-FS: ${status.rootFs.fsType.toUpperCase()}`,
            `Ausstehende Pakete: ${status.pendingPackages.length} (davon Reboot/Kernel: ${kernelUpdatesCount})`,
            `Pre-Snapshot: ${createPreSnapshot ? 'Aktiv' : 'Aus'} · Auto Boot-Failback: ${autoBootFailback ? 'Aktiv' : 'Aus'}`,
            `Vorhandene Pre-Snapshots: ${status.preSnapshots.length}`,
          ].join('\n')
        }
        kpis={[
          {
            label: 'Ausstehende Updates',
            value: `${status.pendingPackages.length}`,
            sublabel: kernelUpdatesCount > 0 ? `${kernelUpdatesCount} mit Neustart-Bedarf` : 'Kein Kernel-Wechsel',
            tone: kernelUpdatesCount > 0 ? 'warn' : 'ok',
          },
          {
            label: 'Pre-Snapshot Schutz',
            value: createPreSnapshot ? 'Aktiv' : 'Aus',
            sublabel: `${status.preSnapshots.length} Rollback-Punkt(e) bereit`,
            tone: createPreSnapshot ? 'ok' : 'warn',
          },
          {
            label: 'GRUB Boot-Failback',
            value: autoBootFailback ? 'Automatisch' : 'Manuell',
            sublabel: bootFailback.guardInstalled ? 'Slot-42 Wächter installiert' : 'Prüfen',
            tone: bootFailback.guardInstalled ? 'ok' : 'warn',
          },
          {
            label: 'Aktiver Kernel',
            value: status.runningKernel,
            sublabel: status.rebootRequired ? 'Neustart ausstehend' : 'Aktuell gebootet',
            tone: status.rebootRequired ? 'warn' : 'ok',
          },
        ]}
        templates={[
          {
            id: 'pacman-max-safety',
            title: 'Maximales Update-Sicherheitsprofil',
            description: 'Aktiviert Pre-Snapshot, GRUB One-Shot Failback und Pre-Flight Auto-Heal.',
            actionLabel: 'Schutz aktivieren',
            onApply: () => {
              setCreatePreSnapshot(true);
              setAutoBootFailback(true);
              setAutoHealPreFlight(true);
              onNotify('Pacman-Sicherheitsprofil (Pre-Snapshot + Failback + Pre-Flight) aktiviert.');
            },
          },
          {
            id: 'pacman-sync-db',
            title: 'Paketdatenbank abgleichen',
            description: 'Prüft aktuelle Arch-Repositories auf neue Sicherheits- & Kernel-Pakete.',
            actionLabel: 'Jetzt prüfen',
            onApply: () => {
              void handleSyncDb();
            },
          },
          {
            id: 'pacman-manual-snap',
            title: 'Manuellen Pre-Snapshot anlegen',
            description: 'Erstellt sofort einen sauberen Wiederherstellungspunkt vor Änderungen.',
            actionLabel: 'Snapshot anlegen',
            onApply: () => {
              void handleManualPreSnapshot();
            },
          },
        ]}
        expertChecks={[
          {
            id: 'pacman-checkupdates',
            title: 'Ausstehende Updates ohne Teil-Upgrade prüfen',
            description: 'Nutzt checkupdates aus pacman-contrib (sicher ohne /var/lib/pacman-Mutation).',
            command: 'checkupdates',
          },
          {
            id: 'pacman-keyring-sync',
            title: 'Arch Linux Keyring vor Groß-Upgrade aktualisieren',
            description: 'Verhindert PGP-Signaturfehler bei älteren Mirror-Ständen.',
            command: 'sudo pacman -Sy --needed archlinux-keyring && sudo pacman -Su',
          },
          {
            id: 'pacman-pacnew-check',
            title: 'Offene .pacnew/.pacsave Konfigurationsdateien finden',
            description: 'Zeigt geänderte Standardkonfigurationen nach System-Upgrades.',
            command: 'sudo pacdiff -o',
          },
        ]}
      />

      <div className="rounded-xl bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.1] overflow-hidden">
      {/* Header */}
      <div className="px-5 py-4 border-b border-slate-200 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-[#0067C0]/10 dark:bg-[#4CC2FF]/10 text-[#0067C0] dark:text-[#4CC2FF] flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                1-Klick System-Update, Pre-Snapshot &amp; Boot-Failback
              </h2>
              <span
                className={`text-[11px] font-mono font-medium px-2 py-0.5 rounded ${
                  isLive
                    ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                    : 'bg-slate-100 dark:bg-white/[0.06] text-slate-600 dark:text-slate-400'
                }`}
              >
                {isLive ? 'Live Arch-Host' : 'Vorschau-Modus'}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Erstellt vor <code className="font-mono">pacman -Syu</code> automatisch einen schreibgeschützten{' '}
              <span className="font-mono font-medium text-slate-700 dark:text-slate-300">{rootFsLabel}</span>-Snapshot,
              sichert Kernel/Initramfs und schaltet das automatische GRUB Boot-Failback scharf.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={handleSyncDb}
            disabled={syncingDb || job.running}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncingDb || loading ? 'animate-spin' : ''}`} />
            pacman -Sy prüfen
          </button>

          <button
            type="button"
            onClick={handleManualPreSnapshot}
            disabled={creatingSnap || job.running || !status.rootFs.supported}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] disabled:opacity-50"
          >
            <Camera className="w-3.5 h-3.5" />
            Nur Pre-Snapshot
          </button>

          <button
            type="button"
            onClick={handleOneClickUpgrade}
            disabled={job.running}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] disabled:opacity-50"
          >
            {job.running ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Download className="w-3.5 h-3.5" />
            )}
            {job.running
              ? job.phase === 'snapshot'
                ? 'Erstelle Snapshot...'
                : 'pacman -Syu läuft...'
              : createPreSnapshot && status.rootFs.supported
              ? autoBootFailback
                ? 'Snapshot + Failback + Update starten'
                : 'Snapshot + 1-Klick-Update starten'
              : '1-Klick-Update (pacman -Syu)'}
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="p-5 space-y-4">
        {/* Prominent alert if system automatically booted into Pre-Update Snapshot after a boot failure */}
        {bootFailback.status === 'failback_active' && (
          <div className="p-4 rounded-lg bg-rose-500/10 border border-rose-500/35 flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <ShieldAlert className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-rose-800 dark:text-rose-200">
                  Automatisches Boot-Failback ausgelöst — System läuft im Pre-Update-Snapshot!
                </div>
                <p className="text-xs text-rose-700/90 dark:text-rose-300/90 mt-1">
                  Der reguläre Boot nach dem letzten Pacman-Update ist fehlgeschlagen. GRUB hat automatisch den
                  Snapshot{' '}
                  <code className="font-mono font-semibold">
                    {bootFailback.bootedFailbackSnapshot || bootFailback.snapshotName || 'pre-pacman'}
                  </code>{' '}
                  mit gesichertem Kernel/Initramfs gebootet. Du kannst diesen Stand unten dauerhaft übernehmen oder
                  den Wächter nach Fehlerbehebung entschärfen.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={failbackBusy !== null}
                onClick={() => void handleFailbackControl('confirm', 'confirm_boot_healthy')}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50"
              >
                {failbackBusy === 'confirm' ? 'Bestätige...' : 'Wächter entschärfen'}
              </button>
            </div>
          </div>
        )}

        {/* Status strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#111111] border border-slate-200/80 dark:border-white/[0.07]">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Ausstehende Pakete (pacman -Qu)</div>
            <div className="mt-1 text-lg font-semibold tabular-nums text-slate-900 dark:text-white">
              {pendingCount}
              <span className="ml-1.5 text-xs font-normal text-slate-500 dark:text-slate-400">
                {pendingCount === 0 ? 'System aktuell' : 'Pakete bereit'}
              </span>
            </div>
          </div>

          <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#111111] border border-slate-200/80 dark:border-white/[0.07]">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Root-Dateisystem &amp; Schutz</div>
            <div className="mt-1 flex items-center gap-2">
              <span className="text-sm font-mono font-semibold text-slate-900 dark:text-white">
                {rootFsLabel}
              </span>
              <span
                className={`text-[11px] font-medium ${
                  status.rootFs.supported
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-amber-600 dark:text-amber-400'
                }`}
              >
                {status.rootFs.supported ? 'Snapshot-fähig' : 'Kein Btrfs/ZFS Root'}
              </span>
            </div>
          </div>

          <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#111111] border border-slate-200/80 dark:border-white/[0.07]">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Aktiver Linux-Kernel</div>
            <div className="mt-1 text-sm font-mono font-semibold text-slate-900 dark:text-white truncate">
              {status.runningKernel}
            </div>
          </div>

          <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#111111] border border-slate-200/80 dark:border-white/[0.07]">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Neustart-Status</div>
            <div className="mt-1 text-sm font-semibold">
              {status.rebootRequired || job.rebootRequired ? (
                <span className="inline-flex items-center gap-1.5 text-amber-600 dark:text-amber-400">
                  <AlertTriangle className="w-4 h-4" />
                  Neustart empfohlen
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="w-4 h-4" />
                  Kein Neustart nötig
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Boot-Failback Guard Status Card */}
        <div className="p-4 rounded-lg bg-slate-50 dark:bg-[#111111] border border-slate-200 dark:border-white/[0.09] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <ShieldCheck className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              <span className="text-xs font-semibold text-slate-900 dark:text-white">
                Automatischer Boot-Failback-Wächter (GRUB One-Shot + systemd)
              </span>
              <span className={`text-[11px] font-mono font-medium px-2 py-0.5 rounded border ${failbackBadge.cls}`}>
                {failbackBadge.label}
              </span>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {(!bootFailback.guardInstalled || !bootFailback.confirmServiceEnabled) && (
                <button
                  type="button"
                  disabled={failbackBusy !== null || job.running}
                  onClick={() => void handleFailbackControl('install', 'install_boot_failback_guard')}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded-md border border-[#0067C0]/40 text-[#0067C0] dark:text-[#4CC2FF] hover:bg-[#0067C0]/10 disabled:opacity-50"
                >
                  <Wrench className="w-3 h-3" />
                  {failbackBusy === 'install' ? 'Installiere...' : 'Wächter installieren'}
                </button>
              )}
              {(bootFailback.armed || bootFailback.bootedIntoFailback) && (
                <>
                  <button
                    type="button"
                    disabled={failbackBusy !== null || job.running}
                    onClick={() => void handleFailbackControl('confirm', 'confirm_boot_healthy')}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold rounded-md bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-3 h-3" />
                    {failbackBusy === 'confirm' ? 'Bestätige...' : 'Boot als gesund bestätigen'}
                  </button>
                  <button
                    type="button"
                    disabled={failbackBusy !== null || job.running}
                    onClick={() =>
                      void handleFailbackControl('disarm', 'disarm_boot_failback', { removeGrubEntry: false })
                    }
                    className="px-2.5 py-1 text-[11px] font-medium rounded-md border border-slate-300 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] disabled:opacity-50"
                  >
                    {failbackBusy === 'disarm' ? 'Entschärfe...' : 'Entschärfen'}
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-[11px]">
            <div className="px-3 py-2 rounded bg-white dark:bg-[#0A0A0A] border border-slate-200/70 dark:border-white/[0.06]">
              <div className="text-slate-500 dark:text-slate-400">Failback-Ziel-Snapshot</div>
              <div className="font-mono font-medium text-slate-800 dark:text-slate-100 truncate mt-0.5">
                {bootFailback.snapshotName || 'Noch keiner scharfgeschaltet'}
              </div>
            </div>
            <div className="px-3 py-2 rounded bg-white dark:bg-[#0A0A0A] border border-slate-200/70 dark:border-white/[0.06]">
              <div className="text-slate-500 dark:text-slate-400">/boot/arctis-failback Kernel-Sicherung</div>
              <div className="font-mono font-medium text-slate-800 dark:text-slate-100 truncate mt-0.5">
                {bootFailback.kernelBackup
                  ? `${bootFailback.kernelBackup.kernelFile} (${bootFailback.kernelBackup.initrdFiles.length} Initrd)`
                  : 'Wird vor pacman -Syu erstellt'}
              </div>
            </div>
            <div className="px-3 py-2 rounded bg-white dark:bg-[#0A0A0A] border border-slate-200/70 dark:border-white/[0.06]">
              <div className="text-slate-500 dark:text-slate-400">Wächter-Komponenten</div>
              <div className="font-mono font-medium text-slate-800 dark:text-slate-100 truncate mt-0.5">
                GRUB: {bootFailback.guardInstalled ? 'aktiv' : 'fehlt'} · Confirm-Unit:{' '}
                {bootFailback.confirmServiceEnabled ? 'enabled' : 'aus'}
              </div>
            </div>
          </div>

          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
            Funktionsweise: Vor <code className="font-mono">pacman -Syu</code> werden der Root-Snapshot und der
            lauffähige Kernel samt Initramfs (<code className="font-mono">/boot/arctis-failback</code>) gesichert.
            Schlägt der Neustart nach dem Update fehl (z.B. Kernel-Panic mit <code className="font-mono">panic=15</code>{' '}
            oder fehlerhaftes Initramfs/systemd), zählt GRUB den One-Shot-Zähler hoch und startet beim Folgestart
            automatisch den Pre-Update-Snapshot. Bei erfolgreichem Start entschärft{' '}
            <code className="font-mono">arctis-boot-confirm.service</code> den Wächter automatisch.
          </p>
        </div>

        {/* Toggles & Auth Note */}
        <div className="flex flex-wrap items-start justify-between gap-3 px-3.5 py-3 rounded-lg bg-slate-50 dark:bg-[#111111] border border-slate-200/80 dark:border-white/[0.07] text-xs">
          <div className="space-y-2">
            <label className="flex items-center gap-2.5 cursor-pointer text-slate-700 dark:text-slate-200">
              <input
                type="checkbox"
                checked={createPreSnapshot}
                onChange={(e) => setCreatePreSnapshot(e.target.checked)}
                disabled={job.running || !status.rootFs.supported}
                className="accent-[#0067C0] dark:accent-[#4CC2FF]"
              />
              <span>
                Automatischen Read-Only Pre-Update Snapshot (
                <code className="font-mono text-[11px]">
                  {status.rootFs.fsType === 'zfs'
                    ? `${status.rootFs.zfsDataset || 'zroot/ROOT'}@pre-pacman-*`
                    : '/.snapshots/pre-pacman-*'}
                </code>
                ) vor dem Upgrade anlegen
              </span>
            </label>

            <label
              className={`flex items-center gap-2.5 text-slate-700 dark:text-slate-200 ${
                !createPreSnapshot || !status.rootFs.supported ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
              }`}
            >
              <input
                type="checkbox"
                checked={createPreSnapshot && autoBootFailback}
                onChange={(e) => setAutoBootFailback(e.target.checked)}
                disabled={job.running || !createPreSnapshot || !status.rootFs.supported}
                className="accent-[#0067C0] dark:accent-[#4CC2FF]"
              />
              <span>
                Automatisches <strong>Boot-Failback bei Startfehler</strong> nach dem Pacman-Update aktivieren
                (sichert <code className="font-mono text-[11px]">/boot</code> Kernel/Initramfs &amp; schaltet GRUB
                Failback-Eintrag scharf)
              </span>
            </label>

            <label className="flex items-center gap-2.5 cursor-pointer text-slate-700 dark:text-slate-200">
              <input
                type="checkbox"
                checked={autoHealPreFlight}
                onChange={(e) => setAutoHealPreFlight(e.target.checked)}
                disabled={job.running}
                className="accent-[#0067C0] dark:accent-[#4CC2FF]"
              />
              <span>
                <strong>Pre-Flight-Gate &amp; Selbstheilung:</strong> Sichere Probleme (z. B. verwaiste{' '}
                <code className="font-mono text-[11px]">db.lck</code>, Legacy-GRUB, DNS) vor{' '}
                <code className="font-mono text-[11px]">pacman -Syu</code> automatisch heilen &amp; bei kritischen Blockern stoppen
              </span>
            </label>
          </div>

          {isLive && !adminToken && (
            <button
              type="button"
              onClick={onRequireAuth}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0067C0] dark:text-[#4CC2FF] hover:underline shrink-0"
            >
              <Lock className="w-3.5 h-3.5" />
              Admin anmelden für Echtzeit-Upgrade
            </button>
          )}
        </div>

        {errorMsg && (
          <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-700 dark:text-rose-300">
            <XCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Two-column layout: Live pending packages + Pre-Update Snapshots / Rollback / Failback */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Pending packages from real host */}
          <div className="rounded-lg border border-slate-200 dark:border-white/[0.08] overflow-hidden">
            <div className="px-3.5 py-2.5 bg-slate-50 dark:bg-[#111111] border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-800 dark:text-slate-100">
                Ausstehende Arch-Pakete ({pendingCount})
              </span>
              <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                pacman -Qu
              </span>
            </div>
            {pendingCount === 0 ? (
              <div className="p-4 text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                Alle installierten Pakete sind auf dem neuesten Stand.
              </div>
            ) : (
              <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 dark:divide-white/[0.06]">
                {status.pendingPackages.map((pkg) => (
                  <div
                    key={pkg.name}
                    className="px-3.5 py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono font-medium text-slate-900 dark:text-slate-100 truncate">
                        {pkg.name}
                      </span>
                      {pkg.requiresReboot && (
                        <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-700 dark:text-amber-400 shrink-0">
                          Neustart
                        </span>
                      )}
                    </div>
                    <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 shrink-0 tabular-nums">
                      {pkg.currentVersion} →{' '}
                      <span className="text-[#0067C0] dark:text-[#4CC2FF]">{pkg.newVersion}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Pre-Update Snapshots & Rollback */}
          <div className="rounded-lg border border-slate-200 dark:border-white/[0.08] overflow-hidden">
            <div className="px-3.5 py-2.5 bg-slate-50 dark:bg-[#111111] border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-800 dark:text-slate-100">
                Pre-Update Snapshots &amp; Boot-Failback ({status.preSnapshots.length})
              </span>
              {status.rootFs.fsType === 'btrfs' && (
                <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={setBtrfsDefault}
                    onChange={(e) => setSetBtrfsDefault(e.target.checked)}
                    className="accent-[#0067C0] dark:accent-[#4CC2FF]"
                  />
                  Als Default-Subvol setzen
                </label>
              )}
            </div>
            {status.preSnapshots.length === 0 ? (
              <div className="p-4 text-xs text-slate-500 dark:text-slate-400">
                Noch keine <code className="font-mono">pre-pacman-*</code> Snapshots vorhanden. Beim nächsten
                1-Klick-Update wird automatisch ein Wiederherstellungspunkt inkl. Boot-Failback erzeugt.
              </div>
            ) : (
              <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 dark:divide-white/[0.06]">
                {status.preSnapshots.map((snap) => {
                  const isArmedTarget = bootFailback.armed && bootFailback.snapshotName === snap.name;
                  return (
                    <div
                      key={snap.id}
                      className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono font-medium text-slate-900 dark:text-slate-100 truncate">
                            {snap.name}
                          </span>
                          {isArmedTarget && (
                            <span className="text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300">
                              Failback scharf
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono truncate">
                          {snap.fsType.toUpperCase()} · {snap.createdAt}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleArmFailback(snap)}
                          disabled={failbackBusy !== null || job.running}
                          title="Diesen Snapshot als automatisches GRUB Boot-Failback scharfschalten"
                          className="inline-flex items-center gap-1 px-2 py-1.5 text-[11px] font-medium rounded-md border border-[#0067C0]/35 text-[#0067C0] dark:text-[#4CC2FF] hover:bg-[#0067C0]/10 disabled:opacity-50"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" />
                          {failbackBusy === `arm-${snap.id}` ? 'Schalte...' : 'Boot-Failback'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleRollback(snap)}
                          disabled={rollbackBusyId === snap.id || job.running}
                          className="inline-flex items-center gap-1 px-2 py-1.5 text-[11px] font-medium rounded-md border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.08] disabled:opacity-50"
                        >
                          <RotateCcw
                            className={`w-3.5 h-3.5 ${rollbackBusyId === snap.id ? 'animate-spin' : ''}`}
                          />
                          {snap.fsType === 'btrfs' ? 'Rollback-Klon' : 'ZFS Rollback'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Real Arch Linux Host Inventory: Key Packages, Active Mirrors & /var/log/pacman.log */}
        {isLive && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-lg border border-slate-200 dark:border-white/[0.08] overflow-hidden">
              <div className="px-3.5 py-2.5 bg-slate-50 dark:bg-[#111111] border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-800 dark:text-slate-100">
                  Installierte Kernpakete ({status.totalInstalledCount ?? 0} gesamt)
                </span>
                <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  pacman -Q
                </span>
              </div>
              {status.keyPackages && status.keyPackages.length > 0 ? (
                <div className="p-3 grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px] font-mono max-h-48 overflow-y-auto">
                  {status.keyPackages.map((kp) => (
                    <div
                      key={kp.name}
                      className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-slate-50 dark:bg-white/[0.03] border border-slate-100 dark:border-white/[0.05]"
                    >
                      <span className="text-slate-800 dark:text-slate-200 truncate">{kp.name}</span>
                      <span className="text-slate-500 dark:text-slate-400 shrink-0">{kp.version}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-3.5 text-xs text-slate-500 dark:text-slate-400">
                  {loading ? 'Lese installierte Pakete vom Arch-Host...' : 'Keine Paketliste verfügbar.'}
                </div>
              )}
              {status.activeMirrors && status.activeMirrors.length > 0 && (
                <div className="px-3.5 py-2 border-t border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#0D0D0D] text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                  Aktive Mirrors: {status.activeMirrors.slice(0, 3).join(' · ')}
                </div>
              )}
            </div>

            <div className="rounded-lg border border-slate-200 dark:border-white/[0.08] overflow-hidden">
              <div className="px-3.5 py-2.5 bg-slate-50 dark:bg-[#111111] border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-800 dark:text-slate-100">
                  Letzte Pacman-Transaktionen
                </span>
                <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  /var/log/pacman.log
                </span>
              </div>
              {status.pacmanLogTail && status.pacmanLogTail.length > 0 ? (
                <div className="p-3 max-h-56 overflow-y-auto font-mono text-[10px] leading-relaxed text-slate-700 dark:text-slate-300 space-y-0.5">
                  {status.pacmanLogTail.map((line, i) => (
                    <div key={`${i}-${line.slice(0, 20)}`} className="break-all">
                      {line}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-3.5 text-xs text-slate-500 dark:text-slate-400">
                  {loading ? 'Lese /var/log/pacman.log...' : 'Noch keine Einträge in /var/log/pacman.log.'}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Live Pacman Output Console */}
        {job.logs.length > 0 && (
          <div className="rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-950 text-slate-200 overflow-hidden">
            <div className="px-3.5 py-2 border-b border-white/[0.08] flex items-center justify-between text-[11px] font-mono">
              <span className="inline-flex items-center gap-2 text-slate-300">
                <Terminal className="w-3.5 h-3.5 text-[#4CC2FF]" />
                Live-Protokoll · Phase: {job.phase}
                {job.preSnapshotName ? ` · Snapshot: ${job.preSnapshotName}` : ''}
              </span>
              {job.exitCode !== null && (
                <span
                  className={
                    job.exitCode === 0 ? 'text-emerald-400 font-semibold' : 'text-rose-400 font-semibold'
                  }
                >
                  Exit {job.exitCode}
                </span>
              )}
            </div>
            <div className="p-3 max-h-56 overflow-y-auto font-mono text-[11px] leading-relaxed space-y-0.5">
              {job.logs.map((line, i) => (
                <div key={`${i}-${line.slice(0, 16)}`} className="whitespace-pre-wrap break-words">
                  {line}
                </div>
              ))}
              <div ref={logEndRef} />
            </div>
          </div>
        )}

        {/* System-Wartung & Host-Power Strip */}
        <div className="pt-3 border-t border-slate-200 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-slate-700 dark:text-slate-300">
              Pacman-Wartung:
            </span>
            <button
              type="button"
              disabled={maintBusy !== null || job.running}
              onClick={() => void handleMaintenanceAction('cache', 'pacman_clean_cache', { keepVersions: 2 })}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {maintBusy === 'cache' ? 'Bereinige...' : 'paccache leeren'}
            </button>
            <button
              type="button"
              disabled={maintBusy !== null || job.running}
              onClick={() => void handleMaintenanceAction('orphans', 'pacman_remove_orphans', {})}
              className="px-2.5 py-1.5 font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] disabled:opacity-50"
            >
              {maintBusy === 'orphans' ? 'Entferne...' : 'Waisen entfernen (-Qtdq)'}
            </button>
            <button
              type="button"
              disabled={maintBusy !== null || job.running}
              onClick={() => void handleMaintenanceAction('reflector', 'pacman_reflector', { countries: 'DE,AT,CH' })}
              className="px-2.5 py-1.5 font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] disabled:opacity-50"
            >
              {maintBusy === 'reflector' ? 'Optimiere...' : 'Mirrorlist optimieren (DE/AT/CH)'}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {pendingPower ? (
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-rose-500/10 border border-rose-500/30">
                <span className="font-semibold text-rose-700 dark:text-rose-300">
                  Host wirklich {pendingPower === 'reboot' ? 'neu starten' : 'herunterfahren'}?
                </span>
                <button
                  type="button"
                  disabled={maintBusy !== null}
                  onClick={() => void handleMaintenanceAction('power', 'system_power', { mode: pendingPower })}
                  className="px-2.5 py-1 font-semibold rounded bg-rose-600 hover:bg-rose-700 text-white"
                >
                  Ja, ausführen
                </button>
                <button
                  type="button"
                  onClick={() => setPendingPower(null)}
                  className="px-2 py-1 rounded border border-slate-300 dark:border-white/[0.15] text-slate-700 dark:text-slate-200"
                >
                  Abbrechen
                </button>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  disabled={job.running}
                  onClick={() => setPendingPower('reboot')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 font-medium rounded-lg border border-amber-500/35 text-amber-700 dark:text-amber-400 hover:bg-amber-500/10 disabled:opacity-50"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Host neu starten
                </button>
                <button
                  type="button"
                  disabled={job.running}
                  onClick={() => setPendingPower('poweroff')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 font-medium rounded-lg border border-rose-500/35 text-rose-700 dark:text-rose-400 hover:bg-rose-500/10 disabled:opacity-50"
                >
                  <Power className="w-3.5 h-3.5" />
                  Herunterfahren
                </button>
              </>
            )}
          </div>
        </div>
        </div>
      </div>
    </div>
  );
};
