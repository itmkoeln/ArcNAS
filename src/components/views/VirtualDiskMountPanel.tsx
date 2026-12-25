import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FolderOpen,
  HardDrive,
  Layers,
  Lock,
  Pencil,
  RefreshCw,
  ShieldAlert,
  Unplug,
} from 'lucide-react';
import {
  DiscoveredVirtualDiskImage,
  VirtualDiskMountRecord,
  VirtualDiskStatus,
} from '../../types/nas';
import {
  fetchLiveVirtualDiskStatus,
  LiveConnectionMode,
  mountLiveVirtualDisk,
  unmountLiveVirtualDisk,
} from '../../utils/liveHostClient';
import { DsmQnapWizard, DsmWizardStep, WizardSummaryGrid } from '../DsmQnapWizard';
import { DualViewStudioBanner, type DualViewMode } from '../DualViewStudioKit';

const VDISK_WIZARD_STEPS: DsmWizardStep[] = [
  {
    id: 'image',
    title: 'VM-Image auswählen',
    subtitle: 'Hyper-V (.vhdx) oder VMware (.vmdk) Pfad wählen',
  },
  {
    id: 'access',
    title: 'Zugriff & Partition',
    subtitle: 'Lesen/Schreiben (RW) oder Nur-Lesen (RO) konfigurieren',
  },
  {
    id: 'summary',
    title: 'Zusammenfassung',
    subtitle: 'Sicherheitshinweise prüfen & über qemu-nbd einhängen',
  },
];

interface VirtualDiskMountPanelProps {
  connectionMode?: LiveConnectionMode;
  adminToken?: string | null;
  onRequireAuth?: () => void;
  onNotify: (msg: string) => void;
  initialViewMode?: DualViewMode;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val >= 100 ? Math.round(val) : val.toFixed(1)} ${units[idx]}`;
}

const PREVIEW_VIRTUAL_DISK_MOUNTS: VirtualDiskMountRecord[] = [
  {
    id: 'vdisk-prev-vhdx',
    imagePath: '/srv/tank/vms/win2022-dc01.vhdx',
    format: 'vhdx',
    nbdDevice: '/dev/nbd0',
    mode: 'rw',
    mountBase: '/mnt/virtual-disks/win2022-dc01',
    mountedAt: new Date(Date.now() - 42 * 60 * 1000).toISOString(),
    sizeBytes: 38 * 1024 ** 3,
    virtualSizeBytes: 120 * 1024 ** 3,
    partitions: [
      {
        device: '/dev/nbd0p2',
        fstype: 'ntfs',
        label: 'Windows_C',
        sizeBytes: 119 * 1024 ** 3,
        mountpoint: '/mnt/virtual-disks/win2022-dc01/nbd0p2',
        mode: 'rw',
      },
    ],
  },
  {
    id: 'vdisk-prev-vmdk',
    imagePath: '/srv/tank/vms/esxi-app-srv.vmdk',
    format: 'vmdk',
    nbdDevice: '/dev/nbd1',
    mode: 'rw',
    mountBase: '/mnt/virtual-disks/esxi-app-srv',
    mountedAt: new Date(Date.now() - 15 * 60 * 1000).toISOString(),
    sizeBytes: 24 * 1024 ** 3,
    virtualSizeBytes: 80 * 1024 ** 3,
    partitions: [
      {
        device: '/dev/nbd1p1',
        fstype: 'ext4',
        label: 'app-root',
        sizeBytes: 79 * 1024 ** 3,
        mountpoint: '/mnt/virtual-disks/esxi-app-srv/nbd1p1',
        mode: 'rw',
      },
    ],
  },
];

const PREVIEW_DISCOVERED_IMAGES: DiscoveredVirtualDiskImage[] = [
  {
    path: '/srv/tank/vms/win2022-dc01.vhdx',
    name: 'win2022-dc01.vhdx',
    format: 'vhdx',
    sizeBytes: 38 * 1024 ** 3,
    mtimeIso: new Date(Date.now() - 3 * 3600 * 1000).toISOString(),
    mounted: true,
  },
  {
    path: '/srv/tank/vms/esxi-app-srv.vmdk',
    name: 'esxi-app-srv.vmdk',
    format: 'vmdk',
    sizeBytes: 24 * 1024 ** 3,
    mtimeIso: new Date(Date.now() - 8 * 3600 * 1000).toISOString(),
    mounted: true,
  },
  {
    path: '/srv/tank/backups/hyperv-fileserver-data.vhdx',
    name: 'hyperv-fileserver-data.vhdx',
    format: 'vhdx',
    sizeBytes: 142 * 1024 ** 3,
    mtimeIso: new Date(Date.now() - 26 * 3600 * 1000).toISOString(),
    mounted: false,
  },
  {
    path: '/var/lib/libvirt/images/debian-erp-disk0.vmdk',
    name: 'debian-erp-disk0.vmdk',
    format: 'vmdk',
    sizeBytes: 19 * 1024 ** 3,
    mtimeIso: new Date(Date.now() - 50 * 3600 * 1000).toISOString(),
    mounted: false,
  },
];

export const VirtualDiskMountPanel: React.FC<VirtualDiskMountPanelProps> = ({
  connectionMode = 'preview',
  adminToken = null,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const [viewMode, setViewMode] = useState<DualViewMode>(initialViewMode);
  const isLiveHost = connectionMode === 'live-host';
  const [loading, setLoading] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [status, setStatus] = useState<VirtualDiskStatus>(() => ({
    ok: true,
    mountRoot: '/mnt/virtual-disks',
    tools: {
      qemuNbd: !isLiveHost,
      qemuImg: !isLiveHost,
      nbdModuleLoaded: !isLiveHost,
      ntfs3g: !isLiveHost,
    },
    mounts: isLiveHost ? [] : PREVIEW_VIRTUAL_DISK_MOUNTS,
    discoveredImages: isLiveHost ? [] : PREVIEW_DISCOVERED_IMAGES,
  }));

  const [imagePath, setImagePath] = useState(
    isLiveHost ? '' : '/srv/tank/backups/hyperv-fileserver-data.vhdx'
  );
  const [mountMode, setMountMode] = useState<'rw' | 'ro'>('rw');
  const [partitionSelection, setPartitionSelection] = useState<'auto' | '1' | '2' | '3' | '4'>('auto');
  const [wizardStep, setWizardStep] = useState(0);

  const refreshStatus = useCallback(async () => {
    if (!isLiveHost) return;
    setLoading(true);
    setError(null);
    try {
      const next = await fetchLiveVirtualDiskStatus(adminToken);
      setStatus(next);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
        setError('Admin-Anmeldung erforderlich, um VHDX/VMDK-Mounts vom Host zu laden.');
      } else {
        setError(err instanceof Error ? err.message : 'Status konnte nicht geladen werden.');
      }
    } finally {
      setLoading(false);
    }
  }, [adminToken, isLiveHost, onRequireAuth]);

  useEffect(() => {
    if (isLiveHost) {
      void refreshStatus();
    }
  }, [isLiveHost, refreshStatus]);

  const handleMount = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const targetPath = imagePath.trim();
    if (!targetPath) {
      onNotify('Bitte einen gültigen Pfad zu einer .vhdx- oder .vmdk-Datei angeben.');
      return;
    }
    const lower = targetPath.toLowerCase();
    if (!lower.endsWith('.vhdx') && !lower.endsWith('.vmdk')) {
      onNotify('Es werden ausschließlich .vhdx- (Hyper-V) und .vmdk- (VMware) Images unterstützt.');
      return;
    }

    if (!isLiveHost) {
      if (status.mounts.some((m) => m.imagePath === targetPath)) {
        onNotify('Dieses Image ist bereits eingehängt (Doppel-Mount-Schutz aktiv).');
        return;
      }
      const nextIdx = status.mounts.length + 2;
      const fileName = targetPath.split('/').pop() || 'disk.vhdx';
      const slug = fileName.replace(/\.(vhdx|vmdk)$/i, '').replace(/[^a-zA-Z0-9._-]/g, '_');
      const fmt: 'vhdx' | 'vmdk' = lower.endsWith('.vhdx') ? 'vhdx' : 'vmdk';
      const partNum = partitionSelection === 'auto' ? '1' : partitionSelection;
      const created: VirtualDiskMountRecord = {
        id: `vdisk-${Date.now()}`,
        imagePath: targetPath,
        format: fmt,
        nbdDevice: `/dev/nbd${nextIdx}`,
        mode: mountMode,
        mountBase: `/mnt/virtual-disks/${slug}`,
        mountedAt: new Date().toISOString(),
        sizeBytes: 42 * 1024 ** 3,
        virtualSizeBytes: 100 * 1024 ** 3,
        partitions: [
          {
            device: `/dev/nbd${nextIdx}p${partNum}`,
            fstype: fmt === 'vhdx' ? 'ntfs' : 'ext4',
            label: slug.slice(0, 14),
            sizeBytes: 99 * 1024 ** 3,
            mountpoint: `/mnt/virtual-disks/${slug}/nbd${nextIdx}p${partNum}`,
            mode: mountMode,
          },
        ],
      };
      setStatus((prev) => ({
        ...prev,
        mounts: [created, ...prev.mounts],
        discoveredImages: prev.discoveredImages.map((img) =>
          img.path === targetPath ? { ...img, mounted: true } : img
        ),
      }));
      setWizardStep(0);
      onNotify(
        `${fileName} (${fmt.toUpperCase()}) im Modus ${mountMode.toUpperCase()} unter ${created.mountBase} eingehängt.`
      );
      return;
    }

    setBusyAction('mount');
    setError(null);
    try {
      const res = await mountLiveVirtualDisk(adminToken, {
        imagePath: targetPath,
        readOnly: mountMode === 'ro',
        partition: partitionSelection,
      });
      onNotify(res.message);
      setWizardStep(0);
      await refreshStatus();
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
      } else {
        const msg = err instanceof Error ? err.message : 'VHDX/VMDK-Mount fehlgeschlagen.';
        setError(msg);
        onNotify(msg);
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleUnmount = async (mount: VirtualDiskMountRecord) => {
    if (!isLiveHost) {
      setStatus((prev) => ({
        ...prev,
        mounts: prev.mounts.filter((m) => m.id !== mount.id),
        discoveredImages: prev.discoveredImages.map((img) =>
          img.path === mount.imagePath ? { ...img, mounted: false } : img
        ),
      }));
      onNotify(`Synchronisiert, ausgehängt und ${mount.nbdDevice} getrennt.`);
      return;
    }

    setBusyAction(mount.id);
    setError(null);
    try {
      const res = await unmountLiveVirtualDisk(adminToken, {
        id: mount.id,
        nbdDevice: mount.nbdDevice,
        imagePath: mount.imagePath,
      });
      onNotify(res.message);
      await refreshStatus();
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
      } else {
        const msg = err instanceof Error ? err.message : 'Aushängen fehlgeschlagen.';
        setError(msg);
        onNotify(msg);
      }
    } finally {
      setBusyAction(null);
    }
  };

  const rwCount = status.mounts.filter((m) => m.mode === 'rw').length;
  const roCount = status.mounts.filter((m) => m.mode === 'ro').length;

  return (
    <div className="space-y-6">
      <DualViewStudioBanner
        title="Virtuelle Laufwerke (VHDX / VMDK) & qemu-nbd Studio"
        subtitle="Forensisches Einbinden von Hyper-V- und VMware-Images über /dev/nbd mit RO/RW-Schutz & Partitionserkennung"
        versionTag="v3.10.0 Norda Tetrao"
        mode={viewMode}
        onModeChange={setViewMode}
        kpis={[
          {
            label: 'Aktive Mounts',
            value: String(status.mounts.length),
            sublabel: `${rwCount} RW · ${roCount} RO`,
            tone: 'ok',
          },
          {
            label: 'Erkannte Images',
            value: String(status.discoveredImages.length),
            sublabel: '.vhdx & .vmdk',
          },
          {
            label: 'qemu-nbd Modul',
            value: status.tools.nbdModuleLoaded ? 'Geladen' : 'Prüfen',
            sublabel: status.mountRoot,
            tone: status.tools.nbdModuleLoaded ? 'ok' : 'warn',
          },
          {
            label: 'Zugriffsmodus',
            value: mountMode.toUpperCase(),
            sublabel: `Partition: ${partitionSelection}`,
          },
        ]}
        templates={[
          {
            id: 'tpl-vdisk-ro-forensic',
            title: 'Forensischer Nur-Lesen-Mount (RO)',
            description: 'Setzt sicheren Read-Only-Modus zum schreibgeschützten Dateizugriff auf VM-Backups.',
            actionLabel: 'RO-Modus setzen',
            onApply: () => {
              setMountMode('ro');
              setPartitionSelection('auto');
              setWizardStep(1);
              onNotify('Forensischer Read-Only-Modus (RO) gewählt.');
            },
          },
          {
            id: 'tpl-vdisk-rw-repair',
            title: 'Reparatur-Mount (RW)',
            description: 'Ermöglicht Schreibzugriff auf abgekoppelte Offline-VM-Images.',
            actionLabel: 'RW-Modus setzen',
            onApply: () => {
              setMountMode('rw');
              setWizardStep(0);
              onNotify('Schreib-/Lese-Modus (RW) für Offline-Images aktiviert.');
            },
          },
          {
            id: 'tpl-vdisk-rescan',
            title: 'Image-Bestand neu scannen',
            description: 'Prüft aktive /dev/nbd-Zuordnungen und verfügbare .vhdx/.vmdk-Dateien.',
            actionLabel: 'Neu scannen',
            onApply: () => {
              void refreshStatus();
              onNotify('VHDX/VMDK-Bestandsprüfung aktualisiert.');
            },
          },
        ]}
        expertChecks={[
          {
            id: 'cli-nbd-module',
            title: 'Kernel-Modul nbd & aktive /dev/nbd-Geräte prüfen',
            description: 'Verifiziert geladenes nbd-Modul und aktuell belegte Block-Devices.',
            command: 'lsmod | grep nbd && lsblk -o NAME,SIZE,FSTYPE,MOUNTPOINTS /dev/nbd* 2>/dev/null || true',
          },
          {
            id: 'cli-qemu-info',
            title: 'VHDX/VMDK-Image-Metadaten mit qemu-img inspizieren',
            description: 'Zeigt virtuelle Größe, tatsächliche Belegung und Backing-Chain.',
            command: `qemu-img info "${imagePath || '/srv/tank/vms/win2022-dc01.vhdx'}" 2>/dev/null || true`,
          },
          {
            id: 'cli-nbd-mounts',
            title: 'Eingehängte virtuelle Dateisysteme prüfen',
            description: 'Listet alle aktiven Mountpoints unter /mnt/virtual-disks.',
            command: 'findmnt -R /mnt/virtual-disks 2>/dev/null || echo "Keine aktiven Mounts"',
          },
        ]}
        reportFilename="arctisos-virtual-disk-mounts.txt"
        buildReportText={() =>
          [
            'ArctisOS v3.10.0 Norda Tetrao — Virtual Disk (VHDX/VMDK) Mount Audit',
            `Aktive Mounts: ${status.mounts.length} (${rwCount} RW, ${roCount} RO) | Erkannte Images: ${status.discoveredImages.length}`,
            ...status.mounts.map((m) => `- ${m.nbdDevice} (${m.format}/${m.mode}) ${m.imagePath} -> ${m.mountBase}`),
          ].join('\n')
        }
        onNotify={onNotify}
      />
      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Aktive VHDX / VMDK Mounts</span>
            <Layers className="w-4 h-4 text-[#0077e6] dark:text-[#4CC2FF]" />
          </div>
          <div className="mt-1.5 text-2xl font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
            {status.mounts.length}
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono">
            {rwCount} RW (Lesen/Schreiben) · {roCount} RO
          </p>
        </div>

        <div className="p-4 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>qemu-nbd &amp; Kernel nbd</span>
            <HardDrive className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="mt-1.5 text-lg font-mono font-semibold text-slate-900 dark:text-white">
            {status.tools.qemuNbd ? 'BEREIT' : 'FEHLT'}
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono">
            nbd: {status.tools.nbdModuleLoaded ? 'geladen' : 'bei Bedarf'} · ntfs-3g:{' '}
            {status.tools.ntfs3g ? 'OK' : 'Kernel ntfs3'}
          </p>
        </div>

        <div className="p-4 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Gefundene VM-Images</span>
            <FolderOpen className="w-4 h-4 text-sky-600 dark:text-sky-400" />
          </div>
          <div className="mt-1.5 text-2xl font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
            {status.discoveredImages.length}
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Hyper-V (.vhdx) &amp; VMware (.vmdk)
          </p>
        </div>

        <div className="p-4 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Mount-Basisverzeichnis</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="mt-1.5 text-sm font-mono font-semibold text-slate-900 dark:text-white truncate">
            {status.mountRoot}
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            NTFS · ext4 · XFS (nouuid) · Btrfs · exFAT
          </p>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-500/30 text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {isLiveHost && !status.tools.qemuNbd && (
        <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-[#141008] border border-amber-200 dark:border-amber-500/30 text-xs text-amber-800 dark:text-amber-300">
          Für VHDX/VMDK-Mounts wird <span className="font-mono font-semibold">qemu-nbd</span> benötigt:{' '}
          <span className="font-mono">pacman -S qemu-img ntfs-3g</span> (oder <span className="font-mono">qemu-full</span>).
        </div>
      )}

      {/* DSM / QNAP Style Step-by-Step Virtual Disk Mount Wizard */}
      <DsmQnapWizard
        variant="inline"
        title="Virtuelle Festplatte einhängen — Assistent (VHDX & VMDK)"
        subtitle="Bindet Hyper-V (.vhdx) und VMware (.vmdk) Images über qemu-nbd schrittweise als RW- oder RO-Dateisystem ein."
        icon={<HardDrive className="w-5 h-5" />}
        steps={VDISK_WIZARD_STEPS}
        currentStep={wizardStep}
        onStepChange={setWizardStep}
        canProceed={/\.(vhdx|vmdk)$/i.test(imagePath.trim())}
        busy={busyAction === 'mount'}
        submitLabel={mountMode === 'rw' ? 'RW (Lesen & Schreiben) einhängen' : 'RO (Nur Lesen) einhängen'}
        busyLabel="Verbinde qemu-nbd & hänge ein…"
        onSubmit={() => void handleMount()}
        footerHint={
          <span>
            Mount-Basis: <strong className="font-mono text-slate-700 dark:text-slate-200">{status.mountRoot}</strong>
          </span>
        }
      >
        {wizardStep === 0 && (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-end gap-2">
              <div className="flex-1 min-w-[260px]">
                <label className="block text-slate-600 dark:text-slate-300 font-medium mb-1">
                  Pfad zur .vhdx- oder .vmdk-Datei
                </label>
                <input
                  type="text"
                  value={imagePath}
                  onChange={(e) => setImagePath(e.target.value)}
                  placeholder="/srv/tank/vms/server-disk.vhdx"
                  className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#111111] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-white"
                />
              </div>
              <button
                type="button"
                onClick={() => void refreshStatus()}
                disabled={loading || !isLiveHost}
                className="inline-flex items-center gap-1.5 px-3 py-2 font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                Images &amp; NBD scannen
              </button>
            </div>

            {status.discoveredImages.length > 0 && (
              <div className="space-y-2">
                <div className="font-semibold text-slate-700 dark:text-slate-200">
                  Erkannte .vhdx / .vmdk Images auf NAS-Pools &amp; libvirt (Klick übernimmt Pfad)
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-1">
                  {status.discoveredImages.map((img) => (
                    <button
                      key={img.path}
                      type="button"
                      onClick={() => setImagePath(img.path)}
                      className={`text-left px-3 py-2.5 rounded-lg border transition-colors flex items-center justify-between gap-2 ${
                        imagePath === img.path
                          ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/8 dark:bg-[#4CC2FF]/12'
                          : 'border-slate-200 dark:border-white/[0.09] hover:bg-slate-50 dark:hover:bg-white/[0.03]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-mono font-semibold text-slate-900 dark:text-white truncate">
                          {img.name}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500 truncate">{img.path}</div>
                      </div>
                      <div className="text-right shrink-0 font-mono text-[11px]">
                        <div className="text-slate-700 dark:text-slate-200">
                          {img.format.toUpperCase()} · {formatBytes(img.sizeBytes)}
                        </div>
                        <div
                          className={
                            img.mounted
                              ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                              : 'text-slate-400'
                          }
                        >
                          {img.mounted ? 'EINGEHÄNGT' : 'Bereit'}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {wizardStep === 1 && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setMountMode('rw')}
                className={`p-4 text-left rounded-xl border transition-colors flex items-start gap-3 ${
                  mountMode === 'rw'
                    ? 'border-emerald-600 dark:border-emerald-400 bg-emerald-50/70 dark:bg-emerald-950/25'
                    : 'border-slate-200 dark:border-white/[0.09] hover:bg-slate-50 dark:hover:bg-white/[0.03]'
                }`}
              >
                <Pencil className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold text-slate-900 dark:text-white text-sm">
                    Lesen &amp; Schreiben (RW)
                  </div>
                  <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                    Vollständiger Schreibzugriff direkt im virtuellen Laufwerk (NTFS, ext4, XFS, Btrfs, exFAT). VM muss ausgeschaltet sein.
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setMountMode('ro')}
                className={`p-4 text-left rounded-xl border transition-colors flex items-start gap-3 ${
                  mountMode === 'ro'
                    ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/8 dark:bg-[#4CC2FF]/12'
                    : 'border-slate-200 dark:border-white/[0.09] hover:bg-slate-50 dark:hover:bg-white/[0.03]'
                }`}
              >
                <Lock className="w-5 h-5 text-[#0067C0] dark:text-[#4CC2FF] shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold text-slate-900 dark:text-white text-sm">
                    Nur Lesen (RO)
                  </div>
                  <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                    Schreibgeschützter Datenabruf für forensische Prüfung, Datei-Wiederherstellung oder Backup-Kontrolle.
                  </p>
                </div>
              </button>
            </div>

            <div>
              <label className="block text-slate-600 dark:text-slate-300 font-medium mb-1">
                Partitions-Auswahl
              </label>
              <select
                value={partitionSelection}
                onChange={(e) =>
                  setPartitionSelection(e.target.value as 'auto' | '1' | '2' | '3' | '4')
                }
                className="w-full sm:w-72 px-3 py-2 bg-slate-50 dark:bg-[#111111] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-white"
              >
                <option value="auto">Alle Partitionen automatisch erkennen</option>
                <option value="1">Nur Partition 1 einhängen</option>
                <option value="2">Nur Partition 2 einhängen</option>
                <option value="3">Nur Partition 3 einhängen</option>
                <option value="4">Nur Partition 4 einhängen</option>
              </select>
            </div>
          </div>
        )}

        {wizardStep === 2 && (
          <div className="space-y-4 text-xs">
            <WizardSummaryGrid
              title="Zusammenfassung — Virtuelle Festplatte einhängen"
              items={[
                { label: 'VM-Festplatten-Image', value: imagePath.trim(), mono: true },
                {
                  label: 'Format',
                  value: imagePath.toLowerCase().endsWith('.vmdk') ? 'VMware VMDK' : 'Hyper-V VHDX',
                },
                {
                  label: 'Zugriffsmodus',
                  value: mountMode === 'rw' ? 'Lesen & Schreiben (RW)' : 'Schreibgeschützt (RO)',
                },
                {
                  label: 'Partitions-Filter',
                  value:
                    partitionSelection === 'auto'
                      ? 'Automatisch alle Dateisystem-Partitionen'
                      : `Nur Partition ${partitionSelection}`,
                },
                {
                  label: 'Ziel-Basisordner',
                  value: `${status.mountRoot}/${(imagePath.split('/').pop() || 'disk').replace(/\.(vhdx|vmdk)$/i, '')}`,
                  mono: true,
                },
              ]}
            />
            <div className="p-3.5 rounded-lg bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200/80 dark:border-amber-500/25 text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
              <span>
                <strong>Wichtiger Hinweis für RW-Mounts:</strong> Stellen Sie sicher, dass die zugehörige VM vollständig ausgeschaltet ist. Vor dem erneuten Starten der VM stets über <strong>„Sync &amp; Sicher aushängen“</strong> trennen.
              </span>
            </div>
          </div>
        )}
      </DsmQnapWizard>

      {/* Active Mounts Table */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 dark:border-white/[0.08] flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Aktive VHDX / VMDK Einhängungen ({status.mounts.length})
          </h3>
          <span className="text-xs font-mono text-slate-500">
            sync → umount → qemu-nbd --disconnect
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-[#050505] text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-white/[0.08]">
              <tr>
                <th className="py-3 px-6 font-medium">Image &amp; Format</th>
                <th className="py-3 px-4 font-medium">NBD-Gerät &amp; Modus</th>
                <th className="py-3 px-4 font-medium">Eingehängte Partitionen &amp; Mountpoints</th>
                <th className="py-3 px-6 font-medium text-right">Aktion</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/[0.07]">
              {status.mounts.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-8 px-6 text-center text-slate-500 dark:text-slate-400">
                    Derzeit sind keine VHDX- oder VMDK-Images über <span className="font-mono">qemu-nbd</span> eingehängt.
                  </td>
                </tr>
              ) : (
                status.mounts.map((mount) => (
                  <tr key={mount.id} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02]">
                    <td className="py-3.5 px-6 align-top">
                      <div className="font-mono font-semibold text-slate-900 dark:text-white break-all">
                        {mount.imagePath.split('/').pop()}
                      </div>
                      <div className="font-mono text-[11px] text-slate-500 break-all mt-0.5">
                        {mount.imagePath}
                      </div>
                      <div className="font-mono text-[11px] text-slate-400 mt-0.5">
                        {mount.format.toUpperCase()} · Datei {formatBytes(mount.sizeBytes)}
                        {mount.virtualSizeBytes > 0
                          ? ` / Virtuell ${formatBytes(mount.virtualSizeBytes)}`
                          : ''}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 align-top font-mono">
                      <div className="text-slate-900 dark:text-white font-semibold">
                        {mount.nbdDevice}
                      </div>
                      <div
                        className={`mt-1 font-semibold ${
                          mount.mode === 'rw'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-sky-600 dark:text-sky-400'
                        }`}
                      >
                        {mount.mode === 'rw' ? 'RW (Lesen & Schreiben)' : 'RO (Schreibgeschützt)'}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 align-top">
                      <div className="space-y-1.5">
                        {mount.partitions.length === 0 ? (
                          <span className="font-mono text-slate-400">
                            Block-Gerät verbunden ({mount.nbdDevice})
                          </span>
                        ) : (
                          mount.partitions.map((p) => (
                            <div
                              key={p.device}
                              className="font-mono text-[11px] text-slate-700 dark:text-slate-200"
                            >
                              <span className="font-semibold text-slate-900 dark:text-white">
                                {p.mountpoint || p.device}
                              </span>{' '}
                              <span className="text-slate-400">
                                ({p.fstype || 'raw'}
                                {p.label ? ` · ${p.label}` : ''}
                                {p.sizeBytes > 0 ? ` · ${formatBytes(p.sizeBytes)}` : ''})
                              </span>
                            </div>
                          ))
                        )}
                      </div>
                    </td>
                    <td className="py-3.5 px-6 align-top text-right whitespace-nowrap">
                      <button
                        type="button"
                        disabled={busyAction === mount.id}
                        onClick={() => void handleUnmount(mount)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-500/35 text-red-600 dark:text-red-400 hover:bg-red-500/10 font-medium disabled:opacity-50"
                      >
                        <Unplug className="w-3.5 h-3.5" />
                        {busyAction === mount.id ? 'Trenne…' : 'Sync & Sicher aushängen'}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
