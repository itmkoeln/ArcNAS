import React, { useCallback, useEffect, useState } from 'react';
import { LiveHostPendingCard, useLiveDataState } from '../LiveHostPendingCard';
import {
  AlertTriangle,
  CheckCircle2,
  FlaskConical,
  Layers,
  Plus,
  RefreshCw,
  ShieldCheck,
  ShieldAlert,
  Trash2,
  XCircle,
  Cpu,
  HardDrive,
  Play,
  Wrench,
  Activity,
} from 'lucide-react';
import {
  BootLifecycleStatus,
  BootloaderAuditStatus,
  BootWatchdogStatus,
  fetchLiveBootLifecycleStatus,
  fetchLiveBootloaderAudit,
  fetchLiveBootWatchdog,
  LiveConnectionMode,
  runLiveBootLifecycleAction,
  runLiveBootloaderAction,
  runLiveBootWatchdogAction,
} from '../../utils/liveHostClient';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface BootLifecyclePanelProps {
  connectionMode?: LiveConnectionMode;
  adminToken?: string | null;
  onRequireAuth?: () => void;
  onNotify: (msg: string) => void;
  initialViewMode?: DualViewMode;
}

const PREVIEW_BOOT_LIFECYCLE: BootLifecycleStatus = {
  ok: true,
  checkedAt: new Date().toISOString(),
  hostname: 'arctis-nas',
  runningKernel: '6.12.4-arch1-1',
  rootFs: { supported: true, fsType: 'btrfs', source: '/dev/nvme0n1p2[/@]' },
  failbackState: {
    status: 'confirmed',
    armed: false,
    snapshotName: 'arctis-pre-pacman-20261218-031500',
    cloneTarget: '/.snapshots/failback-arctis-pre-pacman-20261218-031500',
    bootAttempts: 0,
    failbackTriggered: false,
    kernelFile: 'vmlinuz-linux',
    initrdCount: 2,
  },
  environments: [
    {
      id: 'active-root',
      name: 'Aktives Root-System (@)',
      target: '/dev/nvme0n1p2[/@]',
      fsType: 'btrfs',
      kernelVersion: '6.12.4-arch1-1',
      createdAt: 'Laufendes System',
      activeNow: true,
      armedForFailback: false,
      deletable: false,
      kind: 'active',
    },
    {
      id: 'btrfs-arctis-pre-pacman-20261218-031500',
      name: 'arctis-pre-pacman-20261218-031500',
      target: '/.snapshots/arctis-pre-pacman-20261218-031500',
      fsType: 'btrfs',
      kernelVersion: '6.12.4-arch1-1',
      createdAt: '2026-12-18 03:15',
      activeNow: false,
      armedForFailback: false,
      deletable: true,
      kind: 'pre-update',
    },
    {
      id: 'btrfs-arctis-be-stable-baseline-20261210',
      name: 'arctis-be-stable-baseline-20261210',
      target: '/.snapshots/arctis-be-stable-baseline-20261210',
      fsType: 'btrfs',
      kernelVersion: '6.12.1-arch1-1',
      createdAt: '2026-12-10 21:00',
      activeNow: false,
      armedForFailback: false,
      deletable: true,
      kind: 'manual-be',
    },
  ],
  dryRun: {
    checkedAt: new Date().toISOString(),
    targetSnapshot: 'arctis-pre-pacman-20261218-031500',
    ready: true,
    okCount: 7,
    failCount: 0,
    total: 7,
    steps: [
      { id: 'root_fs', title: 'Root-Dateisystem & UUID', status: 'ok', detail: 'Root-Typ: BTRFS · UUID verifiziert.' },
      { id: 'snapshot_target', title: 'Failback-Snapshot & Subvolume-Auflösung', status: 'ok', detail: 'Subvol-Pfad eindeutig aufgelöst (/@snapshots/arctis-pre-pacman-20261218-031500).' },
      { id: 'boot_assets', title: 'Kernel- & Initramfs-Sicherung (/boot/arctis-failback)', status: 'ok', detail: 'Kernel vmlinuz-linux (14.2 MB) + intel-ucode.img, initramfs-linux.img verifiziert.' },
      { id: 'grub_scripts', title: 'GRUB Slot-42 & Wächter-Skripte', status: 'ok', detail: '08_arctis_failback_guard aktiv · 42_arctis_boot_failback vorhanden · kein Legacy-09 Konflikt.' },
      { id: 'grub_cfg', title: 'GRUB-Menü (/boot/grub/grub.cfg)', status: 'ok', detail: 'ArctisOS Boot-Failback Wächter-Logik & Einträge verifiziert.' },
      { id: 'grubenv', title: 'GRUB-Umgebungsblock (grubenv)', status: 'ok', detail: 'grubenv lesbar (4 Einträge).' },
      { id: 'confirm_unit', title: 'Boot-Bestätigungsdienst (arctis-boot-confirm.service)', status: 'ok', detail: 'arctis-boot-confirm.service aktiviert.' },
    ],
  },
};

const PREVIEW_BOOTLOADER_AUDIT: BootloaderAuditStatus = {
  ok: true,
  checkedAt: new Date().toISOString(),
  runningKernel: '6.12.4-arch1-1',
  bootloader: 'systemd-boot',
  defaultEntry: 'arctisos-linux.conf',
  timeoutSec: 5,
  espFreeMb: 742,
  espUsedPct: 26,
  efiBootCurrent: '0002',
  entries: [
    {
      id: 'arctisos-linux.conf',
      title: 'ArctisOS NAS (Linux 6.12)',
      linux: '/vmlinuz-linux',
      initrd: '/initramfs-linux.img',
      optionsPreview: 'root=UUID=eb7fa663 rootflags=subvol=@ rw quiet',
      isDefault: true,
    },
    {
      id: 'arctisos-linux-lts.conf',
      title: 'ArctisOS NAS (Linux LTS Fallback)',
      linux: '/vmlinuz-linux-lts',
      initrd: '/initramfs-linux-lts.img',
      optionsPreview: 'root=UUID=eb7fa663 rootflags=subvol=@ rw',
      isDefault: false,
    },
  ],
  kernels: [
    { name: 'vmlinuz-linux', kind: 'kernel', sizeMb: 14.2, modifiedAt: new Date().toISOString() },
    { name: 'initramfs-linux.img', kind: 'initramfs', sizeMb: 46.8, modifiedAt: new Date().toISOString() },
    { name: 'vmlinuz-linux-lts', kind: 'kernel', sizeMb: 13.6, modifiedAt: new Date().toISOString() },
    { name: 'initramfs-linux-lts.img', kind: 'initramfs', sizeMb: 44.1, modifiedAt: new Date().toISOString() },
  ],
  mkinitcpioHooks: ['base', 'udev', 'autodetect', 'microcode', 'modconf', 'kms', 'keyboard', 'block', 'zfs', 'filesystems', 'fsck'],
  mkinitcpioModules: ['btrfs', 'nvme', 'virtio_scsi'],
  pendingUpdatesCount: 6,
  criticalUpdatesCount: 3,
  pendingPackages: [
    { name: 'linux', current: '6.12.4.arch1-1', target: '6.12.7.arch1-1', critical: true },
    { name: 'zfs-dkms', current: '2.2.7-1', target: '2.2.7-2', critical: true },
    { name: 'systemd', current: '257.1-1', target: '257.2-1', critical: true },
  ],
};

const PREVIEW_WATCHDOG: BootWatchdogStatus = {
  ok: true,
  checkedAt: new Date().toISOString(),
  enabled: true,
  graceSec: 90,
  checkWebUi: true,
  checkNetwork: true,
  checkStorage: true,
  autoRebootOnFail: false,
  lastRunAt: new Date(Date.now() - 3600_000).toISOString(),
  lastResult: 'healthy',
  unitInstalled: true,
  unitEnabled: true,
  recentLog: ['2026-12-18T11:20:04 arctis-boot-watchdog: Boot-Health OK — aktives Boot-Environment bestätigt.'],
};

export const BootLifecyclePanel: React.FC<BootLifecyclePanelProps> = ({
  connectionMode = 'preview',
  adminToken = null,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const isLive = connectionMode === 'live-host';
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const [status, setStatus] = useLiveDataState<BootLifecycleStatus>(isLive, PREVIEW_BOOT_LIFECYCLE);
  const [bootAudit, setBootAudit] = useLiveDataState<BootloaderAuditStatus>(isLive, PREVIEW_BOOTLOADER_AUDIT);
  const [watchdog, setWatchdog] = useLiveDataState<BootWatchdogStatus>(isLive, PREVIEW_WATCHDOG);
  const [bootActionOutput, setBootActionOutput] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [newBeLabel, setNewBeLabel] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showDryRunDetails, setShowDryRunDetails] = useState(true);

  const loadStatus = useCallback(async () => {
    if (!isLive || !adminToken) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const [data, audit, wd] = await Promise.all([
        fetchLiveBootLifecycleStatus(adminToken),
        fetchLiveBootloaderAudit(adminToken).catch(() => null),
        fetchLiveBootWatchdog(adminToken).catch(() => null),
      ]);
      setStatus(data);
      if (audit) setBootAudit(audit);
      if (wd) setWatchdog(wd);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Boot-Environments konnten nicht geladen werden.');
      }
    } finally {
      setLoading(false);
    }
  }, [isLive, adminToken, onRequireAuth]);

  const executeWatchdogAction = async (
    key: string,
    payload: Record<string, unknown>,
    previewPatch?: Partial<BootWatchdogStatus>,
    previewMessage?: string
  ) => {
    if (!isLive) {
      if (previewPatch) setWatchdog((prev) => ({ ...prev, ...previewPatch }));
      onNotify(previewMessage || 'Post-Reboot Watchdog aktualisiert (Vorschau).');
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusyKey(key);
    setErrorMsg(null);
    try {
      const res = await runLiveBootWatchdogAction(adminToken, payload);
      if (res.watchdog) setWatchdog(res.watchdog);
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && (err.message === 'AUTH_REQUIRED' || err.message === 'ROOT_CONTEXT_REQUIRED')) {
        onRequireAuth?.();
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Boot-Watchdog-Aktion fehlgeschlagen.');
      }
    } finally {
      setBusyKey(null);
    }
  };

  const executeBootloaderAction = async (
    key: string,
    payload: Record<string, unknown>,
    previewMessage: string
  ) => {
    if (!isLive) {
      if (payload.action === 'set_default_entry' && typeof payload.entryId === 'string') {
        setBootAudit((prev) => ({
          ...prev,
          defaultEntry: String(payload.entryId),
          entries: prev.entries.map((e) => ({ ...e, isDefault: e.id === payload.entryId })),
        }));
      }
      onNotify(previewMessage);
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusyKey(key);
    setErrorMsg(null);
    setBootActionOutput(null);
    try {
      const res = await runLiveBootloaderAction(adminToken, payload);
      if (res.audit) setBootAudit(res.audit);
      if (res.bootStatus) setStatus(res.bootStatus);
      if (res.output) setBootActionOutput(res.output);
      if (res.blocked) {
        setErrorMsg(res.message);
      }
      onNotify(res.message || previewMessage);
    } catch (err) {
      if (err instanceof Error && (err.message === 'AUTH_REQUIRED' || err.message === 'ROOT_CONTEXT_REQUIRED')) {
        onRequireAuth?.();
      } else {
        const msg = err instanceof Error ? err.message : 'Bootloader-Aktion fehlgeschlagen.';
        setErrorMsg(msg);
        onNotify(msg);
      }
    } finally {
      setBusyKey(null);
    }
  };

  useEffect(() => {
    if (isLive && adminToken) {
      void loadStatus();
    }
  }, [isLive, adminToken, loadStatus]);

  const executeAction = async (
    key: string,
    payload: Record<string, unknown>,
    previewHandler: () => void
  ) => {
    if (!isLive) {
      previewHandler();
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusyKey(key);
    setErrorMsg(null);
    try {
      const res = await runLiveBootLifecycleAction(adminToken, payload);
      if (res.status) setStatus(res.status);
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && (err.message === 'AUTH_REQUIRED' || err.message === 'ROOT_CONTEXT_REQUIRED')) {
        onRequireAuth?.();
      }
      setErrorMsg(err instanceof Error ? err.message : 'Boot-Lifecycle-Aktion fehlgeschlagen.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleCreateBe = async (e: React.FormEvent) => {
    e.preventDefault();
    const label = newBeLabel.trim() || 'baseline';
    await executeAction(
      'create_be',
      { action: 'create_be', label, backupKernel: true },
      () => {
        const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
        const snapName = `arctis-be-${label.toLowerCase().replace(/[^a-z0-9_-]+/g, '-')}-${stamp}`;
        setStatus((prev) => ({
          ...prev,
          environments: [
            prev.environments[0],
            {
              id: `preview-${Date.now()}`,
              name: snapName,
              target: `/.snapshots/${snapName}`,
              fsType: prev.rootFs.fsType,
              kernelVersion: prev.runningKernel,
              createdAt: 'Gerade eben',
              activeNow: false,
              armedForFailback: false,
              deletable: true,
              kind: 'manual-be',
            },
            ...prev.environments.slice(1),
          ],
        }));
        onNotify(`Boot-Environment "${snapName}" mit Kernel-Sicherung angelegt (Vorschau).`);
      }
    );
    setNewBeLabel('');
  };

  if (!status || !bootAudit || !watchdog) {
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

  return (
    <div className="space-y-5">
      <DualViewStudioBanner
        title="Boot-Lifecycle, Failback & Watchdog-Studio"
        subtitle="Btrfs/ZFS Boot-Environments, GRUB Slot-42 Auto-Failback, mkinitcpio-Hooks und Boot-Watchdog."
        versionTag="v3.6.0 Norda Kardelo"
        mode={studioMode}
        onModeChange={setStudioMode}
        onNotify={onNotify}
        reportFilename={`arctis-boot-lifecycle-${status.hostname}.txt`}
        buildReportText={() =>
          [
            `ArctisOS Boot-Lifecycle & Failback Audit`,
            `Host: ${status.hostname} · Laufender Kernel: ${status.runningKernel}`,
            `Root-FS: ${status.rootFs.fsType.toUpperCase()} (${status.rootFs.source})`,
            `Failback-Status: ${status.failbackState.status} · Armed: ${status.failbackState.armed ? 'Ja' : 'Nein'}`,
            `Boot-Environments: ${status.environments.length} · Dry-Run: ${status.dryRun.okCount}/${status.dryRun.total} OK`,
          ].join('\n')
        }
        kpis={[
          {
            label: 'Laufender Kernel',
            value: status.runningKernel,
            sublabel: `${status.rootFs.fsType.toUpperCase()} Root-System`,
            tone: 'ok',
          },
          {
            label: 'Failback-Bereitschaft',
            value: `${status.dryRun.okCount}/${status.dryRun.total} OK`,
            sublabel: status.failbackState.armed ? 'Failback scharfgeschaltet' : 'Bestätigt & bereit',
            tone: status.dryRun.failCount > 0 ? 'crit' : 'ok',
          },
          {
            label: 'Boot-Environments',
            value: `${status.environments.length}`,
            sublabel: `${bootAudit?.bootloader || 'Bootloader'} · ESP ${bootAudit?.espFreeMb ?? 0} MB frei`,
          },
          {
            label: 'Boot-Watchdog',
            value: watchdog?.enabled ? 'Aktiv' : 'Aus',
            sublabel: watchdog ? `Grace ${watchdog.graceSec}s · ${watchdog.lastResult}` : 'Nicht geladen',
            tone: watchdog?.enabled ? 'ok' : 'warn',
          },
        ]}
        templates={[
          {
            id: 'boot-be-label-preset',
            title: 'Pre-Upgrade Boot-Environment vorbereiten',
            description: 'Trägt ein datiertes Baseline-Label für den nächsten Snapshot ein.',
            actionLabel: 'Label setzen',
            onApply: () => {
              const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
              setNewBeLabel(`stable-baseline-${stamp}`);
              onNotify(`Boot-Environment-Label „stable-baseline-${stamp}“ vorbereitet.`);
            },
          },
          {
            id: 'boot-toggle-dryrun',
            title: 'Failback-Checkliste ein-/ausblenden',
            description: 'Zeigt alle 7 GRUB/Initramfs-Prüfpunkte im Detail.',
            actionLabel: showDryRunDetails ? 'Kompakt' : 'Details zeigen',
            onApply: () => setShowDryRunDetails((v) => !v),
          },
          {
            id: 'boot-refresh-audit',
            title: 'Bootloader- & Kernel-Audit aktualisieren',
            description: 'Liest Boot-Environments, ESP-Platz und mkinitcpio-Hooks neu ein.',
            actionLabel: 'Neu prüfen',
            onApply: () => {
              void loadStatus();
              onNotify('Boot-Lifecycle- und Bootloader-Audit aktualisiert.');
            },
          },
        ]}
        expertChecks={[
          {
            id: 'boot-mkinitcpio-check',
            title: 'Initramfs-Images für alle Kernel neu erzeugen',
            description: 'Stellt sicher, dass ZFS/Btrfs/NVMe-Hooks sauber in allen initramfs stecken.',
            command: 'sudo mkinitcpio -P',
          },
          {
            id: 'boot-grub-check',
            title: 'GRUB-Konfiguration & Slot-42 Failback prüfen',
            description: 'Generiert /boot/grub/grub.cfg neu und verifiziert den Boot-Confirm-Dienst.',
            command: 'sudo grub-mkconfig -o /boot/grub/grub.cfg && systemctl is-enabled arctis-boot-confirm.service',
          },
          {
            id: 'boot-esp-df',
            title: 'EFI-Systempartition & Kernel-Größen prüfen',
            description: 'Verhindert fehlgeschlagene Kernel-Updates durch volle /boot-Partition.',
            command: 'df -h /boot && ls -lh /boot/vmlinuz-* /boot/initramfs-*.img',
          },
        ]}
      />

      {/* Header & Create BE Bar */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#0067C0]/10 dark:bg-[#4CC2FF]/12 text-[#0067C0] dark:text-[#4CC2FF] flex items-center justify-center shrink-0">
              <Layers className="w-4.5 h-4.5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Live Boot-Environments &amp; GRUB Slot-42 Failback-Cockpit
                </h2>
                <span className="font-mono text-[10.5px] px-2 py-0.5 rounded bg-slate-100 dark:bg-white/[0.07] text-slate-600 dark:text-slate-300">
                  {status.rootFs.fsType.toUpperCase()} · Kernel {status.runningKernel}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Verwaltet echte Root-Snapshots auf dem Host, schaltet GRUB Slot-42 Failback inkl. Kernel-Sicherung scharf und verifiziert die Boot-Fähigkeit per 7-Punkte-Dry-Run.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              disabled={busyKey !== null}
              onClick={() =>
                void executeAction('dry_run', { action: 'dry_run_verify' }, () => {
                  setShowDryRunDetails(true);
                  onNotify('7-Punkte Failback Dry-Run bestanden (Vorschau).');
                })
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-50"
            >
              <FlaskConical className="w-3.5 h-3.5" />
              {busyKey === 'dry_run' ? 'Prüfe...' : 'Failback Dry-Run starten'}
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => void loadStatus()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Aktualisieren
            </button>
          </div>
        </div>

        {/* Create new BE form */}
        <form onSubmit={handleCreateBe} className="flex flex-wrap items-center gap-2.5 pt-3 border-t border-slate-100 dark:border-white/[0.07]">
          <input
            type="text"
            value={newBeLabel}
            onChange={(e) => setNewBeLabel(e.target.value)}
            placeholder="Name für neues Boot-Environment (z. B. vor-kernel-upgrade)..."
            className="flex-1 min-w-[240px] px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-[#121212] border border-slate-200 dark:border-white/[0.12] rounded-lg text-slate-900 dark:text-white"
          />
          <button
            type="submit"
            disabled={busyKey !== null || !status.rootFs.supported}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] rounded-lg disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" />
            {busyKey === 'create_be' ? 'Erstelle...' : 'Boot-Environment + Kernel sichern'}
          </button>
          {status.failbackState.armed && (
            <button
              type="button"
              disabled={busyKey !== null}
              onClick={() =>
                void executeAction('confirm_boot', { action: 'confirm_boot' }, () => {
                  setStatus((prev) => ({
                    ...prev,
                    failbackState: { ...prev.failbackState, armed: false, status: 'confirmed' },
                    environments: prev.environments.map((e) => ({ ...e, armedForFailback: false, deletable: !e.activeNow })),
                  }));
                  onNotify('Aktueller Boot bestätigt und GRUB-Wächter entschärft (Vorschau).');
                })
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              Boot als gesund bestätigen
            </button>
          )}
        </form>

        {errorMsg && (
          <div className="px-3.5 py-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-700 dark:text-rose-300">
            {errorMsg}
          </div>
        )}
      </section>

      {/* 7-Point Failback Dry-Run Verification Matrix */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
        <div
          onClick={() => setShowDryRunDetails((v) => !v)}
          className="px-5 py-3.5 border-b border-slate-100 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2 cursor-pointer hover:bg-slate-50/70 dark:hover:bg-white/[0.03]"
        >
          <div className="flex items-center gap-2.5">
            {status.dryRun.ready ? (
              <ShieldCheck className="w-4 h-4 text-emerald-500" />
            ) : (
              <ShieldAlert className="w-4 h-4 text-amber-500" />
            )}
            <span className="text-xs font-semibold text-slate-900 dark:text-white">
              7-Punkte Failback-Integritätsprüfung (Dry-Run)
            </span>
            <span
              className={`font-mono text-[10.5px] px-2 py-0.5 rounded font-semibold ${
                status.dryRun.ready
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
              }`}
            >
              {status.dryRun.okCount}/{status.dryRun.total} OK
              {status.dryRun.failCount > 0 ? ` · ${status.dryRun.failCount} Kritisch` : ''}
            </span>
          </div>
          <span className="text-[11px] font-mono text-slate-500">
            Ziel: {status.dryRun.targetSnapshot || 'noch kein Snapshot'} · {showDryRunDetails ? 'Einklappen' : 'Details'}
          </span>
        </div>

        {showDryRunDetails && (
          <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
            {status.dryRun.steps.map((step) => (
              <div key={step.id} className="px-5 py-2.5 flex items-start justify-between gap-3 text-xs">
                <div className="flex items-start gap-2.5 min-w-0">
                  {step.status === 'ok' ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                  ) : step.status === 'warn' ? (
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                  ) : (
                    <XCircle className="w-3.5 h-3.5 text-rose-500 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-800 dark:text-slate-100">{step.title}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono break-all">
                      {step.detail}
                    </div>
                  </div>
                </div>
                <span className="font-mono text-[10px] uppercase shrink-0 text-slate-400">
                  {step.status}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Live Boot Environments Table */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 dark:border-white/[0.08] flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-900 dark:text-white">
            Erkannte Boot-Environments ({status.environments.length})
          </span>
          <span className="text-[11px] font-mono text-slate-500">
            Failback-Status: {status.failbackState.armed ? `Scharf (${status.failbackState.snapshotName})` : status.failbackState.status}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-white/[0.08] text-slate-500 font-mono text-[11px]">
                <th className="py-2.5 px-5">Boot-Environment</th>
                <th className="py-2.5 px-4">Kernel &amp; FS</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4">Erstellt</th>
                <th className="py-2.5 px-5 text-right">Aktionen</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/[0.07]">
              {status.environments.map((be) => (
                <tr key={be.id} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.04]">
                  <td className="py-3 px-5">
                    <div className="font-mono font-semibold text-slate-900 dark:text-white">{be.name}</div>
                    <div className="text-[11px] font-mono text-slate-500">{be.target}</div>
                  </td>
                  <td className="py-3 px-4 font-mono text-slate-700 dark:text-slate-300">
                    <div>{be.kernelVersion}</div>
                    <div className="text-[11px] text-[#0067C0] dark:text-[#4CC2FF] uppercase">{be.fsType}</div>
                  </td>
                  <td className="py-3 px-4 font-mono">
                    {be.activeNow ? (
                      <span className="text-emerald-600 dark:text-emerald-400 font-semibold">Aktiv (Läuft)</span>
                    ) : be.armedForFailback ? (
                      <span className="text-amber-600 dark:text-amber-400 font-semibold">GRUB Slot-42 Scharf</span>
                    ) : (
                      <span className="text-slate-500">Bereit</span>
                    )}
                  </td>
                  <td className="py-3 px-4 font-mono text-slate-500">{be.createdAt}</td>
                  <td className="py-3 px-5 text-right">
                    <div className="inline-flex items-center gap-2">
                      {!be.activeNow && !be.armedForFailback && (
                        <button
                          type="button"
                          disabled={busyKey !== null}
                          onClick={() =>
                            void executeAction(
                              `arm-${be.name}`,
                              { action: 'arm_failback_be', snapshotName: be.name },
                              () => {
                                setStatus((prev) => ({
                                  ...prev,
                                  failbackState: { ...prev.failbackState, armed: true, status: 'armed', snapshotName: be.name },
                                  environments: prev.environments.map((e) => ({
                                    ...e,
                                    armedForFailback: e.name === be.name,
                                    deletable: !e.activeNow && e.name !== be.name,
                                  })),
                                }));
                                onNotify(`GRUB Slot-42 Failback für "${be.name}" scharfgeschaltet (Vorschau).`);
                              }
                            )
                          }
                          className="px-2.5 py-1 text-[11px] font-semibold border border-[#0067C0]/40 dark:border-[#4CC2FF]/40 text-[#0067C0] dark:text-[#4CC2FF] hover:bg-[#0067C0]/10 rounded-md disabled:opacity-50"
                        >
                          {busyKey === `arm-${be.name}` ? 'Aktiviere...' : 'Als Slot-42 Failback aktivieren'}
                        </button>
                      )}
                      {!be.activeNow && (
                        <button
                          type="button"
                          disabled={!be.deletable || busyKey !== null}
                          onClick={() =>
                            void executeAction(
                              `del-${be.name}`,
                              { action: 'delete_be', snapshotName: be.name },
                              () => {
                                setStatus((prev) => ({
                                  ...prev,
                                  environments: prev.environments.filter((e) => e.name !== be.name),
                                }));
                                onNotify(`Boot-Environment "${be.name}" gelöscht (Vorschau).`);
                              }
                            )
                          }
                          title={be.deletable ? 'Boot-Environment entfernen' : 'Aktives/scharfgeschaltetes BE geschützt'}
                          className="p-1.5 text-slate-400 hover:text-rose-500 disabled:opacity-30"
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
        </div>
      </section>

      {/* v2.75.0 Live Bootloader-, Kernel-, Initramfs-Audit & Atomic Safe-Upgrade Pipeline */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Cpu className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              Live Bootloader-, Kernel- &amp; Initramfs-Audit
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
              Bootloader: {bootAudit.bootloader} · Kernel: {bootAudit.runningKernel} · ESP frei:{' '}
              {bootAudit.espFreeMb !== null ? `${bootAudit.espFreeMb} MB (${bootAudit.espUsedPct ?? 0}% belegt)` : 'n/a'}
              {bootAudit.efiBootCurrent ? ` · EFI BootCurrent ${bootAudit.efiBootCurrent}` : ''}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busyKey !== null}
              onClick={() =>
                void executeBootloaderAction(
                  'prepare-safe-upgrade',
                  { action: 'prepare_safe_upgrade' },
                  'Atomic Safe-Upgrade Pipeline abgeschlossen: Pre-Flight OK, Pre-Update-BE angelegt & Failback verifiziert (Vorschau).'
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] text-white whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <Play className="w-3.5 h-3.5" />
              {busyKey === 'prepare-safe-upgrade' ? 'Bereite vor...' : 'Atomic Safe-Upgrade vorbereiten'}
            </button>
            <button
              type="button"
              disabled={busyKey !== null}
              onClick={() =>
                void executeBootloaderAction(
                  'rebuild-mkinitcpio',
                  { action: 'rebuild_mkinitcpio' },
                  'Initramfs mit mkinitcpio -P erfolgreich neu gebaut (Vorschau).'
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:border-[#0067C0] whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <Wrench className="w-3.5 h-3.5" />
              {busyKey === 'rebuild-mkinitcpio' ? 'Baue Initramfs...' : 'mkinitcpio -P ausführen'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Boot Entries */}
          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Bootloader-Einträge ({bootAudit.entries.length})
            </div>
            {bootAudit.entries.length === 0 ? (
              <div className="text-xs text-slate-500">Keine Boot-Einträge in /boot erkannt.</div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-white/[0.07] border-t border-slate-100 dark:border-white/[0.07]">
                {bootAudit.entries.map((entry) => (
                  <div key={entry.id} className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-medium text-slate-900 dark:text-white flex items-center gap-1.5">
                        <span className="truncate">{entry.title}</span>
                        {entry.isDefault && (
                          <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                            · Standard
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 truncate">
                        {entry.id} {entry.linux ? `· ${entry.linux}` : ''}
                      </div>
                    </div>
                    {bootAudit.bootloader === 'systemd-boot' && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        {!entry.isDefault && (
                          <button
                            type="button"
                            disabled={busyKey !== null}
                            onClick={() =>
                              void executeBootloaderAction(
                                `def-${entry.id}`,
                                { action: 'set_default_entry', entryId: entry.id },
                                `Standard-Boot-Eintrag auf ${entry.id} gesetzt.`
                              )
                            }
                            className="px-2 py-1 text-[11px] font-medium border border-slate-200 dark:border-white/[0.14] rounded text-slate-700 dark:text-slate-200 hover:border-[#0067C0]"
                          >
                            Standard
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busyKey !== null}
                          onClick={() =>
                            void executeBootloaderAction(
                              `once-${entry.id}`,
                              { action: 'set_oneshot_entry', entryId: entry.id },
                              `Einmaliger nächster Boot auf ${entry.id} vorgemerkt.`
                            )
                          }
                          className="px-2 py-1 text-[11px] font-medium border border-slate-200 dark:border-white/[0.14] rounded text-slate-700 dark:text-slate-200 hover:border-[#0067C0]"
                        >
                          Einmalig booten
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* mkinitcpio & Pending Kernel Risk */}
          <div className="space-y-3">
            <div>
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                /etc/mkinitcpio.conf Hooks &amp; Module
              </div>
              <div className="mt-1 font-mono text-[11px] text-slate-600 dark:text-slate-300 break-words">
                HOOKS: {bootAudit.mkinitcpioHooks.length > 0 ? bootAudit.mkinitcpioHooks.join(' · ') : 'nicht lesbar'}
              </div>
              <div className="mt-0.5 font-mono text-[11px] text-slate-500 break-words">
                MODULES: {bootAudit.mkinitcpioModules.length > 0 ? bootAudit.mkinitcpioModules.join(' · ') : '(leer)'}
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100 dark:border-white/[0.07]">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                  <HardDrive className="w-3.5 h-3.5 text-slate-400" />
                  Ausstehende Arch-Updates
                </span>
                <span className="font-mono tabular-nums text-[11px] text-slate-600 dark:text-slate-300">
                  {bootAudit.pendingUpdatesCount} gesamt · {bootAudit.criticalUpdatesCount} Kernel/ZFS-kritisch
                </span>
              </div>
              {bootAudit.pendingPackages.length > 0 && (
                <div className="mt-1.5 text-[11px] font-mono text-slate-500 dark:text-slate-400 space-y-0.5">
                  {bootAudit.pendingPackages.slice(0, 5).map((pkg) => (
                    <div key={pkg.name} className="flex items-center justify-between gap-2">
                      <span className={pkg.critical ? 'text-amber-600 dark:text-amber-400 font-semibold' : ''}>
                        {pkg.name}
                      </span>
                      <span className="tabular-nums">
                        {pkg.current} → {pkg.target}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {bootActionOutput && (
          <pre className="p-3 rounded-lg bg-slate-950 text-slate-200 text-[11px] font-mono overflow-x-auto max-h-44 whitespace-pre-wrap">
            {bootActionOutput}
          </pre>
        )}
      </section>

      {/* v2.76.0 Post-Reboot Boot-Health Watchdog (arctis-boot-watchdog.service) */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              Post-Reboot Boot-Health Watchdog (Systemd-Automatik)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Prüft nach jedem Systemstart automatisch Netzwerk-Route, WebUI und Pools — bestätigt ein gesundes Update automatisch oder startet optional ins scharfgeschaltete Failback-BE zurück.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busyKey !== null}
              onClick={() =>
                void executeWatchdogAction(
                  'wd-test',
                  { action: 'test_check' },
                  { lastRunAt: new Date().toISOString(), lastResult: 'healthy' },
                  'Watchdog-Selbsttest bestanden: Netzwerk, WebUI & Boot-Pre-Flight sind gesund.'
                )
              }
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:border-[#0067C0] disabled:opacity-50"
            >
              Selbsttest jetzt
            </button>
            <button
              type="button"
              disabled={busyKey !== null}
              onClick={() =>
                void executeWatchdogAction(
                  'wd-toggle',
                  {
                    action: watchdog.enabled ? 'disable' : 'enable',
                    graceSec: watchdog.graceSec,
                    checkWebUi: watchdog.checkWebUi,
                    checkNetwork: watchdog.checkNetwork,
                    checkStorage: watchdog.checkStorage,
                    autoRebootOnFail: watchdog.autoRebootOnFail,
                  },
                  { enabled: !watchdog.enabled, unitEnabled: !watchdog.enabled, unitInstalled: true },
                  watchdog.enabled ? 'Post-Reboot Watchdog deaktiviert.' : 'Post-Reboot Watchdog aktiviert.'
                )
              }
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg text-white disabled:opacity-50 ${
                watchdog.enabled
                  ? 'bg-slate-700 hover:bg-slate-800 dark:bg-white/[0.16] dark:hover:bg-white/[0.24]'
                  : 'bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4]'
              }`}
            >
              {watchdog.enabled ? 'Watchdog deaktivieren' : 'Watchdog aktivieren'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <label className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-slate-200/80 dark:border-white/[0.08]">
            <span className="text-slate-700 dark:text-slate-300">Wartezeit nach Boot (Sek.)</span>
            <input
              type="number"
              min={30}
              max={300}
              value={watchdog.graceSec}
              onChange={(e) =>
                setWatchdog((prev) => ({
                  ...prev,
                  graceSec: Math.max(30, Math.min(300, Number(e.target.value) || 90)),
                }))
              }
              className="w-20 px-2 py-1 text-right font-mono rounded bg-white dark:bg-[#050505] border border-slate-200 dark:border-white/[0.14] text-slate-900 dark:text-white"
            />
          </label>

          <label className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-slate-200/80 dark:border-white/[0.08] cursor-pointer">
            <span className="text-slate-700 dark:text-slate-300">Auto-Reboot bei Fehlschlag</span>
            <input
              type="checkbox"
              checked={watchdog.autoRebootOnFail}
              onChange={(e) =>
                void executeWatchdogAction(
                  'wd-cfg-reboot',
                  { action: 'configure', ...watchdog, autoRebootOnFail: e.target.checked },
                  { autoRebootOnFail: e.target.checked },
                  `Auto-Reboot bei Boot-Fehlschlag ${e.target.checked ? 'aktiviert' : 'deaktiviert'}.`
                )
              }
              className="accent-[#0067C0]"
            />
          </label>

          <div className="px-3 py-2 rounded-lg border border-slate-200/80 dark:border-white/[0.08] flex items-center justify-between">
            <span className="text-slate-500">Systemd-Status</span>
            <span className="font-mono font-semibold text-slate-900 dark:text-white">
              {watchdog.unitEnabled ? 'aktiv' : 'standby'}
              {watchdog.lastResult ? ` · ${watchdog.lastResult}` : ''}
            </span>
          </div>
        </div>
      </section>
    </div>
  );
};
