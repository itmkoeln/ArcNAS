import React, { useCallback, useEffect, useState } from 'react';
import { LiveHostPendingCard, useLiveDataState } from '../LiveHostPendingCard';
import {
  CheckCircle2,
  Cpu,
  Download,
  HardDrive,
  Play,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import {
  fetchLiveHardwareDriversStatus,
  runLiveHardwareDriversAction,
  type HardwareDriversStatusResponse,
  type LiveConnectionMode,
} from '../../utils/liveHostClient';
import { HARDWARE_DRIVER_PACKS } from '../../data/hardwareDriverCatalog';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface HardwareDriverCenterPanelProps {
  connectionMode?: LiveConnectionMode;
  adminToken: string | null;
  onRequireAuth?: () => void;
  onNotify: (msg: string) => void;
  initialViewMode?: DualViewMode;
}

const PREVIEW_HARDWARE_DRIVERS: HardwareDriversStatusResponse = {
  ok: true,
  checkedAt: new Date().toISOString(),
  pacmanAvailable: true,
  modprobeConfPresent: true,
  modulesLoadConfPresent: true,
  detectedDevices: [
    {
      pciSlot: '0000:00:00.0',
      deviceClass: 'Host bridge',
      name: 'Intel Raptor Lake / PCH Chipsatz Host Bridge',
      category: 'chipset',
      family: 'intel-chipset',
      activeDriver: 'skl_uncore',
    },
    {
      pciSlot: '0000:00:1f.4',
      deviceClass: 'SMBus',
      name: 'Intel PCH SMBus Controller',
      category: 'chipset',
      family: 'intel-chipset',
      activeDriver: 'i801_smbus',
    },
    {
      pciSlot: '0000:00:02.0',
      deviceClass: 'VGA compatible controller',
      name: 'Intel Arc / UHD Graphics (QuickSync & AV1)',
      category: 'gpu',
      family: 'intel-arc-gpu',
      activeDriver: 'xe',
    },
  ],
  packs: HARDWARE_DRIVER_PACKS.map((p) => {
    const isPreviewInstalled =
      p.id === 'intel-chipset' ||
      p.id === 'amd-chipset' ||
      p.id === 'nforce-chipset' ||
      p.id === 'intel-hd-gpu' ||
      p.id === 'intel-arc-gpu' ||
      p.id === 'amd-gpu';
    return {
      id: p.id,
      category: p.category,
      vendor: p.vendor,
      title: p.title,
      archPackages: p.archPackages,
      installedPackages: isPreviewInstalled ? p.archPackages : [],
      missingPackages: isPreviewInstalled ? [] : p.archPackages,
      kernelModules: p.kernelModules,
      loadedModules:
        p.id === 'intel-chipset'
          ? ['ahci', 'mei_me', 'i2c_i801', 'coretemp', 'igc']
          : p.id === 'intel-arc-gpu'
          ? ['xe', 'i915']
          : [],
      hardwareDetected: p.id === 'intel-chipset' || p.id === 'intel-arc-gpu',
      ready: isPreviewInstalled,
    };
  }),
};

export const HardwareDriverCenterPanel: React.FC<HardwareDriverCenterPanelProps> = ({
  connectionMode = 'preview',
  adminToken,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const isLive = connectionMode === 'live-host';
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const [status, setStatus] = useLiveDataState<HardwareDriversStatusResponse>(isLive, PREVIEW_HARDWARE_DRIVERS);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadStatus = useCallback(async () => {
    if (!isLive || !adminToken) return;
    setLoading(true);
    setError(null);
    try {
      const data = await fetchLiveHardwareDriversStatus(adminToken);
      setStatus(data);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
      } else {
        setError(err instanceof Error ? err.message : 'Hardware-Treiber konnten nicht geladen werden.');
      }
    } finally {
      setLoading(false);
    }
  }, [isLive, adminToken, onRequireAuth]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const handleInstallPack = async (packId: string, title: string) => {
    if (!isLive) {
      setStatus((prev) => ({
        ...prev,
        packs: prev.packs.map((p) =>
          p.id === packId
            ? { ...p, installedPackages: p.archPackages, missingPackages: [], ready: true }
            : p
        ),
      }));
      onNotify(`Treiber-Paket „${title}“ für den Host vorgemerkt (Vorschau-Modus).`);
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusyId(packId);
    setError(null);
    try {
      const res = await runLiveHardwareDriversAction(adminToken, {
        action: 'install_pack',
        packId,
      });
      if (res.status) setStatus(res.status);
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
      } else {
        setError(err instanceof Error ? err.message : 'Treiber-Installation fehlgeschlagen.');
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleLoadModule = async (moduleName: string) => {
    if (!isLive) {
      setStatus((prev) => ({
        ...prev,
        packs: prev.packs.map((p) =>
          p.kernelModules.includes(moduleName) && !p.loadedModules.includes(moduleName)
            ? { ...p, loadedModules: [...p.loadedModules, moduleName] }
            : p
        ),
      }));
      onNotify(`Kernel-Modul „${moduleName}“ geladen (Vorschau-Modus).`);
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusyId(`mod:${moduleName}`);
    setError(null);
    try {
      const res = await runLiveHardwareDriversAction(adminToken, {
        action: 'load_module',
        moduleName,
      });
      if (res.status) setStatus(res.status);
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
      } else {
        setError(err instanceof Error ? err.message : `Kernel-Modul ${moduleName} konnte nicht geladen werden.`);
      }
    } finally {
      setBusyId(null);
    }
  };

  const chipsetPacks = (status?.packs || []).filter((p) => p.category === 'chipset');
  const gpuPacks = (status?.packs || []).filter((p) => p.category === 'gpu');
  const readyCount = (status?.packs || []).filter((p) => p.ready).length;

  const renderPackRow = (pack: HardwareDriversStatusResponse['packs'][number]) => {
    const spec = HARDWARE_DRIVER_PACKS.find((s) => s.id === pack.id);
    const isBusy = busyId === pack.id;
    return (
      <div
        key={pack.id}
        className="px-5 py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b last:border-b-0 border-slate-100 dark:border-white/[0.06]"
      >
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
            <span className="font-semibold text-slate-900 dark:text-white">{pack.title}</span>
            <span className="text-slate-400">·</span>
            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
              {pack.vendor}
            </span>
            {pack.hardwareDetected && (
              <>
                <span className="text-slate-400">·</span>
                <span className="text-[11px] font-semibold text-[#0067C0] dark:text-[#4CC2FF]">
                  Hardware erkannt
                </span>
              </>
            )}
            <span className="text-slate-400">·</span>
            <span
              className={`text-[11px] font-medium tabular-nums ${
                pack.ready
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-amber-600 dark:text-amber-400'
              }`}
            >
              {pack.ready
                ? `Bereit (${pack.installedPackages.length}/${pack.archPackages.length} Pakete)`
                : `${pack.missingPackages.length} Paket(e) fehlen`}
            </span>
          </div>
          {spec && (
            <p className="text-[11px] text-slate-500 dark:text-slate-400">{spec.subtitle}</p>
          )}
          <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 break-all">
            Pakete: {pack.archPackages.join(' · ')}
          </div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-mono text-slate-500 dark:text-slate-400">
            <span>Module:</span>
            {pack.kernelModules.slice(0, 7).map((mod) => {
              const loaded = pack.loadedModules.includes(mod);
              return (
                <button
                  key={mod}
                  type="button"
                  disabled={busyId !== null}
                  onClick={() => void handleLoadModule(mod)}
                  title={loaded ? `Modul ${mod} ist aktiv` : `modprobe ${mod} ausführen`}
                  className={`inline-flex items-center gap-1 underline-offset-2 hover:underline ${
                    loaded
                      ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                      : 'text-slate-600 dark:text-slate-300 hover:text-[#0067C0] dark:hover:text-[#4CC2FF]'
                  }`}
                >
                  {loaded ? <CheckCircle2 className="w-3 h-3" /> : <Play className="w-2.5 h-2.5" />}
                  {mod}
                </button>
              );
            })}
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={busyId !== null}
            onClick={() => void handleInstallPack(pack.id, pack.title)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-50 ${
              pack.ready
                ? 'border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.05]'
                : 'bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] text-white'
            }`}
          >
            <Download className="w-3.5 h-3.5" />
            {isBusy ? 'Installiert...' : pack.ready ? 'Prüfen / Reparieren' : 'Installieren'}
          </button>
        </div>
      </div>
    );
  };

  if (!status) {
    return (
      <LiveHostPendingCard
        loading={loading}
        needsAuth={isLive && !adminToken}
        onRequireAuth={onRequireAuth}
        onRetry={() => void loadStatus()}
      />
    );
  }

  const readyPackCount = status.packs.filter((p) => p.ready).length;
  const loadedModuleCount = status.packs.reduce((acc, p) => acc + p.loadedModules.length, 0);

  return (
    <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl overflow-hidden">
      <div className="p-4 border-b border-slate-200 dark:border-white/[0.08]">
        <DualViewStudioBanner
          title="Chipsatz- & GPU-Treiber-Zentrale Studio"
          subtitle="Automatische PCI-Hardware-Erkennung, Arch-Treiberpakete, DKMS & modprobe-Verwaltung."
          versionTag="v3.8.0 Arktika Lanio"
          mode={studioMode}
          onModeChange={setStudioMode}
          onNotify={onNotify}
          reportFilename="arctisos-hardware-drivers-report.txt"
          buildReportText={() =>
            [
              `ArctisOS Chipsatz- & GPU-Treiberbericht`,
              `Erkannte PCI-Geräte: ${status.detectedDevices.length} · Bereite Pakete: ${readyPackCount}/${status.packs.length} · Geladene Module: ${loadedModuleCount}`,
              ...status.detectedDevices.map(
                (d) => `  ${d.pciSlot} [${d.deviceClass}] ${d.name} -> Treiber: ${d.activeDriver || 'ungebunden'}`
              ),
            ].join('\n')
          }
          kpis={[
            { label: 'PCI-Geräte', value: `${status.detectedDevices.length}`, sublabel: 'Chipsatz & GPU' },
            { label: 'Bereite Treiberpakete', value: `${readyPackCount} / ${status.packs.length}`, sublabel: 'Arch / DKMS', tone: readyPackCount > 0 ? 'ok' : 'warn' },
            { label: 'Aktive Kernelmodule', value: `${loadedModuleCount}`, sublabel: status.modulesLoadConfPresent ? 'Persistiert' : 'Temporär' },
            { label: 'Pacman-Backend', value: status.pacmanAvailable ? 'Bereit' : 'Offline', sublabel: status.modprobeConfPresent ? 'modprobe.d aktiv' : 'Standard', tone: status.pacmanAvailable ? 'ok' : 'warn' },
          ]}
          templates={[
            {
              id: 'drv-intel-qsv',
              title: 'Intel QuickSync & Arc Stack',
              description: 'Prüft und aktiviert Intel-Chipsatz- sowie i915/xe-GPU-Pakete für Hardware-Transcoding.',
              actionLabel: 'Intel-Paket prüfen',
              onApply: () => void handleInstallPack('intel-arc-gpu', 'Intel Arc / UHD GPU'),
            },
            {
              id: 'drv-amd-gpu',
              title: 'AMD Chipsatz & AMDGPU VA-API',
              description: 'Stellt AMDGPU- und Chipsatz-Treiber inkl. Sensoren für Ryzen-/EPYC-NAS bereit.',
              actionLabel: 'AMD-Paket prüfen',
              onApply: () => void handleInstallPack('amd-gpu', 'AMD Radeon / AMDGPU'),
            },
            {
              id: 'drv-refresh-pci',
              title: 'Live-PCI-Inventar neu einlesen',
              description: 'Fragt lspci, lsmod und installierte Arch-Treiberpakete direkt vom Host ab.',
              actionLabel: 'Hardware neu scannen',
              onApply: () => {
                void loadStatus();
                onNotify('PCI-Hardware- & Treiberstatus aktualisiert.');
              },
            },
          ]}
          expertChecks={[
            {
              id: 'drv-lspci',
              title: 'PCI-Geräte & aktive Kernel-Treiber anzeigen',
              description: 'Listet Grafik-, Netzwerk- und Storage-Controller inkl. gebundenem Modul.',
              command: 'lspci -nnk | grep -A 3 -E "VGA|3D|Ethernet|SATA"',
            },
            {
              id: 'drv-lsmod',
              title: 'Geladene Grafik- & Storage-Module prüfen',
              description: 'Verifiziert aktive Kernel-Module für Intel, AMD, NVIDIA und AHCI.',
              command: 'lsmod | grep -E "i915|xe|amdgpu|nvidia|ahci"',
            },
            {
              id: 'drv-dkms',
              title: 'DKMS-Build-Zustand aller Kernelmodule prüfen',
              description: 'Kontrolliert Out-of-Tree-Treiber (ZFS, NVIDIA, Realtek) für den aktiven Kernel.',
              command: 'dkms status',
            },
          ]}
        />
      </div>
      <div className="px-5 py-4 border-b border-slate-200 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Cpu className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Chipsatz- &amp; GPU-Treiber-Zentrale (Intel · AMD · NVIDIA nForce · Arc · nvdriver)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Live-Erkennung per <span className="font-mono">lspci</span> &amp; 1-Klick-Installation für Arch Linux inkl. <span className="font-mono">modprobe.d</span> und DKMS.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {readyCount}/{status.packs.length} Pakete bereit · {status.detectedDevices.length} PCI-Geräte
          </span>
          <button
            type="button"
            disabled={loading || busyId !== null}
            onClick={() => void loadStatus()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.05] disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Neu scannen
          </button>
        </div>
      </div>

      {error && (
        <div className="mx-5 mt-4 rounded-lg border border-rose-300 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-800 dark:text-rose-200 flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {status.detectedDevices.length > 0 && (
        <div className="px-5 py-3 border-b border-slate-100 dark:border-white/[0.06] bg-slate-50/70 dark:bg-[#050505]">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
            Erkannte Chipsätze &amp; Grafik-Controller
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {status.detectedDevices.slice(0, 8).map((dev) => (
              <div
                key={`${dev.pciSlot}-${dev.name}`}
                className="flex items-center justify-between gap-2 text-xs px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0A0A0A]"
              >
                <div className="min-w-0">
                  <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                    {dev.name}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    {dev.pciSlot} · {dev.deviceClass}
                  </div>
                </div>
                <span className="font-mono text-[11px] text-emerald-600 dark:text-emerald-400 shrink-0">
                  {dev.activeDriver || 'kein Treiber'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="divide-y divide-slate-200 dark:divide-white/[0.08]">
        <div>
          <div className="px-5 py-2.5 bg-slate-50/60 dark:bg-[#080808] flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            <HardDrive className="w-3.5 h-3.5" />
            Mainboard- &amp; Plattform-Chipsätze (Intel · AMD · NVIDIA nForce)
          </div>
          <div>{chipsetPacks.map(renderPackRow)}</div>
        </div>
        <div>
          <div className="px-5 py-2.5 bg-slate-50/60 dark:bg-[#080808] flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            <Cpu className="w-3.5 h-3.5" />
            Grafikkarten &amp; Hardware-Beschleunigung (AMD · Intel HD · Intel Arc · NVIDIA nvdriver)
          </div>
          <div>{gpuPacks.map(renderPackRow)}</div>
        </div>
      </div>
    </section>
  );
};
