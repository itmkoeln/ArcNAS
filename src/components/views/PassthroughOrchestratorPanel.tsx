import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { LiveHostPendingCard, useLiveDataState } from '../LiveHostPendingCard';
import {
  CheckCircle2,
  Cpu,
  HardDrive,
  Lock,
  RefreshCw,
  Server,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Wrench,
  Square,
} from 'lucide-react';
import {
  fetchLivePassthroughStatus,
  LiveConnectionMode,
  PassthroughGpuConflict,
  PassthroughOrchestratorStatus,
  runLivePassthroughAction,
} from '../../utils/liveHostClient';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface PassthroughOrchestratorPanelProps {
  connectionMode?: LiveConnectionMode;
  adminToken?: string | null;
  onRequireAuth?: () => void;
  onNotify: (msg: string) => void;
  initialViewMode?: DualViewMode;
}

const PREVIEW_PASSTHROUGH_STATUS: PassthroughOrchestratorStatus = {
  ok: true,
  checkedAt: new Date().toISOString(),
  cpuVendor: 'intel',
  hasKvm: true,
  iommuKernelEnabled: true,
  iommuPtEnabled: true,
  acsOverrideEnabled: false,
  vfioPciLoaded: true,
  vfioIommuLoaded: true,
  configuredVfioIds: ['10de:2484', '10de:228b'],
  totalGroups: 3,
  kvmVms: ['ubuntu-ai-worker', 'win11-workstation'],
  gpuConflicts: [
    { node: 'renderD128', path: '/dev/dri/renderD128', pid: 2419, command: 'ffmpeg', container: 'jellyfin' },
  ],
  groups: [
    {
      groupId: 12,
      isolationStatus: 'Sauber isoliert',
      devices: [
        {
          pciSlot: '0000:01:00.0',
          vendorDeviceId: '10de:2484',
          name: 'VGA compatible controller: NVIDIA GeForce RTX 3070 [10de:2484]',
          deviceClass: 'GPU',
          currentDriver: 'vfio-pci',
          vfioBound: true,
          configuredInModprobe: true,
          hostProtected: false,
        },
        {
          pciSlot: '0000:01:00.1',
          vendorDeviceId: '10de:228b',
          name: 'Audio device: NVIDIA GA104 High Definition Audio [10de:228b]',
          deviceClass: 'Audio (GPU/HD)',
          currentDriver: 'vfio-pci',
          vfioBound: true,
          configuredInModprobe: true,
          hostProtected: false,
        },
      ],
    },
    {
      groupId: 15,
      isolationStatus: 'Sauber isoliert',
      devices: [
        {
          pciSlot: '0000:04:00.0',
          vendorDeviceId: '1000:0097',
          name: 'Serial Attached SCSI controller: Broadcom / LSI SAS3008 HBA [1000:0097]',
          deviceClass: 'HBA / Storage',
          currentDriver: 'mpt3sas',
          vfioBound: false,
          configuredInModprobe: false,
          hostProtected: false,
        },
      ],
    },
    {
      groupId: 8,
      isolationStatus: 'Host-geschützt',
      devices: [
        {
          pciSlot: '0000:00:1f.6',
          vendorDeviceId: '8086:15fb',
          name: 'Ethernet controller: Intel I225-V 2.5GbE [8086:15fb]',
          deviceClass: 'Netzwerk (NIC)',
          currentDriver: 'igc',
          vfioBound: false,
          configuredInModprobe: false,
          hostProtected: true,
        },
      ],
    },
  ],
};

export const PassthroughOrchestratorPanel: React.FC<PassthroughOrchestratorPanelProps> = ({
  connectionMode = 'preview',
  adminToken = null,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const isLive = connectionMode === 'live-host';
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const [status, setStatus] = useLiveDataState<PassthroughOrchestratorStatus>(isLive, PREVIEW_PASSTHROUGH_STATUS);
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [blockedInfo, setBlockedInfo] = useState<{
    reason: string;
    message: string;
    conflicts: PassthroughGpuConflict[];
    retryPayload: Record<string, unknown>;
  } | null>(null);
  const [filterMode, setFilterMode] = useState<'all' | 'passthrough' | 'bound'>('passthrough');
  const [selectedVmBySlot, setSelectedVmBySlot] = useState<Record<string, string>>({});

  const loadStatus = useCallback(async () => {
    if (!isLive || !adminToken) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await fetchLivePassthroughStatus(adminToken);
      setStatus(data);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'IOMMU-/VFIO-Status konnte nicht geladen werden.');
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

  const executeAction = async (
    key: string,
    payload: Record<string, unknown>,
    previewFallback: () => void
  ) => {
    if (!isLive) {
      if (payload.action === 'stop_gpu_container' && typeof payload.container === 'string') {
        setStatus((prev) => ({
          ...prev,
          gpuConflicts: (prev.gpuConflicts || []).filter((c) => c.container !== payload.container),
        }));
        setBlockedInfo(null);
        onNotify(`Blockierender Container "${payload.container}" gestoppt (Vorschau).`);
        return;
      }
      setBlockedInfo(null);
      previewFallback();
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusyKey(key);
    setErrorMsg(null);
    setBlockedInfo(null);
    try {
      const res = await runLivePassthroughAction(adminToken, payload);
      if (res.status) setStatus(res.status);
      if (res.blocked) {
        setBlockedInfo({
          reason: res.reason || 'BLOCKED',
          message: res.message,
          conflicts: res.conflicts || res.status?.gpuConflicts || [],
          retryPayload: payload,
        });
      }
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && (err.message === 'AUTH_REQUIRED' || err.message === 'ROOT_CONTEXT_REQUIRED')) {
        onRequireAuth?.();
      }
      setErrorMsg(err instanceof Error ? err.message : 'Passthrough-Aktion fehlgeschlagen.');
    } finally {
      setBusyKey(null);
    }
  };

  const visibleGroups = useMemo(() => {
    return (status?.groups || []).filter((g) => {
      if (filterMode === 'all') return true;
      if (filterMode === 'bound') return g.devices.some((d) => d.vfioBound);
      return g.devices.some((d) => d.deviceClass !== 'PCI Bridge');
    });
  }, [status, filterMode]);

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

  const vfioBoundDevices = status.groups.reduce(
    (acc, g) => acc + g.devices.filter((d) => d.vfioBound).length,
    0
  );

  return (
    <div className="space-y-4">
      <DualViewStudioBanner
        title="IOMMU & VFIO Hardware-Passthrough Studio"
        subtitle="PCIe-Gruppenanalyse, Host-Geräteschutz, vfio-pci-Bindung & direkte KVM-VM-Zuweisung."
        versionTag="v3.8.0 Arktika Lanio"
        mode={studioMode}
        onModeChange={setStudioMode}
        onNotify={onNotify}
        reportFilename="arctisos-iommu-vfio-report.txt"
        buildReportText={() =>
          [
            `ArctisOS IOMMU / VFIO Passthrough Bericht`,
            `CPU: ${status.cpuVendor} · IOMMU: ${status.iommuKernelEnabled ? 'Aktiv' : 'Aus'} · vfio-pci: ${status.vfioPciLoaded ? 'Geladen' : 'Nicht geladen'} · Gruppen: ${status.totalGroups}`,
            `VFIO-gebundene Geräte: ${vfioBoundDevices} · GPU-Konflikte: ${status.gpuConflicts?.length ?? 0}`,
            ...status.groups.map(
              (g) =>
                `  Gruppe ${g.groupId} [${g.isolationStatus}]: ${g.devices.map((d) => `${d.pciSlot} (${d.currentDriver})`).join(', ')}`
            ),
          ].join('\n')
        }
        kpis={[
          { label: 'IOMMU-Status', value: status.iommuKernelEnabled ? 'Aktiv' : 'Aus', sublabel: `CPU: ${status.cpuVendor.toUpperCase()}`, tone: status.iommuKernelEnabled ? 'ok' : 'warn' },
          { label: 'VFIO gebunden', value: `${vfioBoundDevices}`, sublabel: `${status.configuredVfioIds.length} PCI-IDs` },
          { label: 'IOMMU-Gruppen', value: `${status.totalGroups}`, sublabel: `${status.kvmVms.length} KVM-VMs` },
          { label: 'GPU-Konflikte', value: `${status.gpuConflicts?.length ?? 0}`, sublabel: (status.gpuConflicts?.length ?? 0) > 0 ? 'Container aktiv' : 'Konfliktfrei', tone: (status.gpuConflicts?.length ?? 0) > 0 ? 'warn' : 'ok' },
        ]}
        templates={[
          {
            id: 'vfio-filter-pass',
            title: 'Passthrough-Kandidaten filtern',
            description: 'Zeigt gezielt GPUs, HBAs und USB-Controller, die sauber isoliert durchgereicht werden können.',
            actionLabel: 'Kandidaten anzeigen',
            onApply: () => {
              setFilterMode('passthrough');
              onNotify('Filter auf Passthrough-fähige PCIe-Geräte gesetzt.');
            },
          },
          {
            id: 'vfio-filter-bound',
            title: 'Aktive VFIO-Bindungen prüfen',
            description: 'Blendet alle aktuell an vfio-pci gebundenen Geräte für schnelle VM-Zuordnung ein.',
            actionLabel: 'VFIO-Geräte filtern',
            onApply: () => {
              setFilterMode('bound');
              onNotify('Filter auf aktiv an vfio-pci gebundene Geräte gesetzt.');
            },
          },
          {
            id: 'vfio-rescan',
            title: 'IOMMU-Topologie neu einlesen',
            description: 'Aktualisiert /sys/kernel/iommu_groups, aktive Render-Node-Konflikte und KVM-Domains.',
            actionLabel: 'Live-Scan starten',
            onApply: () => {
              void loadStatus();
              onNotify('IOMMU-Gruppen & VFIO-Status aktualisiert.');
            },
          },
        ]}
        expertChecks={[
          {
            id: 'vfio-groups',
            title: 'Alle IOMMU-Gruppen auflisten',
            description: 'Zeigt die exakte Hardware-Isolation jedes PCIe-Slots im Kernel.',
            command: 'find /sys/kernel/iommu_groups/ -type l | sort -V',
          },
          {
            id: 'vfio-lspci',
            title: 'GPU- & Audio-Bindung an vfio-pci prüfen',
            description: 'Verifiziert, dass alle Funktionen einer Steckkarte denselben VFIO-Treiber nutzen.',
            command: 'lspci -nnk -d 10de:',
          },
          {
            id: 'vfio-modprobe',
            title: 'Persistente modprobe-VFIO-IDs kontrollieren',
            description: 'Prüft die hinterlegten Vendor:Device-IDs für den frühen Initramfs-Start.',
            command: 'cat /etc/modprobe.d/vfio.conf',
          },
        ]}
      />

      {/* Live IOMMU / VFIO Orchestrator Header */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#0067C0]/10 dark:bg-[#4CC2FF]/12 text-[#0067C0] dark:text-[#4CC2FF] flex items-center justify-center shrink-0">
              <Cpu className="w-4.5 h-4.5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Live IOMMU / VFIO Hardware-Passthrough Orchestrator
                </h2>
                <span className="font-mono text-[10.5px] px-2 py-0.5 rounded bg-slate-100 dark:bg-white/[0.07] text-slate-600 dark:text-slate-300">
                  {status.cpuVendor === 'amd' ? 'AMD-Vi' : 'Intel VT-d'} · {status.totalGroups} IOMMU-Gruppen
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Liest echte <code className="font-mono">/sys/kernel/iommu_groups</code> aus, schützt Boot-Controller &amp; Primär-NIC vor versehentlicher Trennung und bindet GPU/HBA/NICs direkt per <code className="font-mono">vfio-pci</code> und <code className="font-mono">virsh</code> an KVM-VMs.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {!status.iommuKernelEnabled && (
              <button
                type="button"
                disabled={busyKey !== null}
                onClick={() =>
                  void executeAction('iommu-grub', { action: 'apply_kernel_iommu' }, () => {
                    setStatus((prev) => ({ ...prev, iommuKernelEnabled: true, iommuPtEnabled: true }));
                    onNotify('GRUB IOMMU-Parameter gesetzt (Vorschau).');
                  })
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-amber-600 hover:bg-amber-700 text-white disabled:opacity-50"
              >
                <Wrench className="w-3.5 h-3.5" />
                {busyKey === 'iommu-grub' ? 'Schreibe GRUB...' : 'IOMMU in GRUB aktivieren'}
              </button>
            )}
            {!status.vfioPciLoaded && (
              <button
                type="button"
                disabled={busyKey !== null}
                onClick={() =>
                  void executeAction('load-vfio', { action: 'load_vfio_modules' }, () => {
                    setStatus((prev) => ({ ...prev, vfioPciLoaded: true, vfioIommuLoaded: true }));
                    onNotify('vfio_pci Kernel-Module geladen (Vorschau).');
                  })
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] text-white disabled:opacity-50"
              >
                vfio_pci laden
              </button>
            )}
            <button
              type="button"
              disabled={busyKey !== null}
              onClick={() =>
                void executeAction('mkinitcpio', { action: 'rebuild_initramfs' }, () => {
                  onNotify('Initramfs (mkinitcpio -P) mit VFIO-Konfiguration neu erstellt (Vorschau).');
                })
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] disabled:opacity-50"
            >
              <Terminal className="w-3.5 h-3.5" />
              {busyKey === 'mkinitcpio' ? 'Baue Initramfs...' : 'mkinitcpio -P'}
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => void loadStatus()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Neu scannen
            </button>
          </div>
        </div>

        {/* v2.76.0 Live GPU Conflict Guard & Pre-Flight Blocker Banner */}
        {(blockedInfo || (status.gpuConflicts && status.gpuConflicts.length > 0)) && (
          <div className="p-3.5 rounded-lg border border-amber-400/50 bg-amber-50/70 dark:bg-amber-950/25 space-y-2.5 text-xs">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold text-amber-900 dark:text-amber-200">
                    {blockedInfo
                      ? blockedInfo.reason === 'GPU_CONFLICT'
                        ? 'VFIO-Bindung durch GPU-Konflikt-Guard blockiert'
                        : 'Aktion durch Pre-Flight-Gate blockiert'
                      : 'Aktive GPU-Belegung erkannt (GPU-Konflikt-Guard aktiv)'}
                  </div>
                  <p className="text-[11px] text-amber-800 dark:text-amber-300/90 mt-0.5">
                    {blockedInfo
                      ? blockedInfo.message
                      : 'Mindestens ein Prozess oder Container nutzt aktuell /dev/dri. Stoppen Sie betroffene Container vor einer GPU-VFIO-Bindung.'}
                  </p>
                </div>
              </div>
              {blockedInfo && (
                <button
                  type="button"
                  disabled={busyKey !== null}
                  onClick={() =>
                    void executeAction(
                      'vfio-force',
                      { ...blockedInfo.retryPayload, forceOverride: true },
                      () => onNotify('Aktion erzwungen (Vorschau).')
                    )
                  }
                  className="px-2.5 py-1 text-[11px] font-semibold rounded-md border border-amber-600/60 text-amber-900 dark:text-amber-200 hover:bg-amber-500/15 whitespace-nowrap shrink-0"
                >
                  Trotzdem erzwingen
                </button>
              )}
            </div>

            {(blockedInfo?.conflicts?.length ? blockedInfo.conflicts : status.gpuConflicts || []).length > 0 && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {(blockedInfo?.conflicts?.length ? blockedInfo.conflicts : status.gpuConflicts || []).map((c) => (
                  <div
                    key={`${c.node}:${c.pid}`}
                    className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md bg-white/80 dark:bg-black/40 border border-amber-300/50 dark:border-amber-700/40 font-mono text-[11px] text-slate-800 dark:text-slate-200"
                  >
                    <span>
                      {c.node} · {c.container ? `Container ${c.container}` : `${c.command} (PID ${c.pid})`}
                    </span>
                    {c.container && (
                      <button
                        type="button"
                        disabled={busyKey !== null}
                        onClick={() =>
                          void executeAction(
                            `stop-gpu:${c.container}`,
                            { action: 'stop_gpu_container', container: c.container },
                            () => onNotify(`Container "${c.container}" gestoppt.`)
                          )
                        }
                        className="inline-flex items-center gap-1 px-2 py-0.5 font-sans text-[10.5px] font-semibold rounded bg-amber-600 hover:bg-amber-700 text-white"
                      >
                        <Square className="w-2.5 h-2.5" />
                        Container stoppen
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Status Grid */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#111111] border border-slate-200/80 dark:border-white/[0.07]">
            <div className="text-[11px] text-slate-500">KVM Hardware-Beschleunigung</div>
            <div className={`font-mono font-semibold mt-0.5 flex items-center gap-1.5 ${status.hasKvm ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'}`}>
              {status.hasKvm ? <CheckCircle2 className="w-3.5 h-3.5" /> : <ShieldAlert className="w-3.5 h-3.5" />}
              {status.hasKvm ? '/dev/kvm aktiv' : '/dev/kvm fehlt'}
            </div>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#111111] border border-slate-200/80 dark:border-white/[0.07]">
            <div className="text-[11px] text-slate-500">Kernel IOMMU Flags</div>
            <div className={`font-mono font-semibold mt-0.5 ${status.iommuKernelEnabled ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
              {status.iommuKernelEnabled ? `${status.cpuVendor}_iommu=on${status.iommuPtEnabled ? ' iommu=pt' : ''}` : 'Nicht in /proc/cmdline'}
            </div>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#111111] border border-slate-200/80 dark:border-white/[0.07]">
            <div className="text-[11px] text-slate-500">vfio-pci Modul</div>
            <div className={`font-mono font-semibold mt-0.5 ${status.vfioPciLoaded ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
              {status.vfioPciLoaded ? 'Geladen (aktiv)' : 'Nicht geladen'}
            </div>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#111111] border border-slate-200/80 dark:border-white/[0.07]">
            <div className="text-[11px] text-slate-500">Gebundene PCI-IDs (/etc/modprobe.d)</div>
            <div className="font-mono font-semibold mt-0.5 text-slate-900 dark:text-white truncate">
              {status.configuredVfioIds.length > 0 ? status.configuredVfioIds.join(', ') : 'Keine'}
            </div>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="flex items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#121212] rounded-lg text-xs">
            {(
              [
                { id: 'passthrough', label: 'Passthrough-Geräte (ohne Bridges)' },
                { id: 'bound', label: `VFIO-gebunden (${status.configuredVfioIds.length})` },
                { id: 'all', label: `Alle Gruppen (${status.totalGroups})` },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilterMode(f.id)}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                  filterMode === f.id
                    ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
          <span className="text-[11px] font-mono text-slate-500">
            {status.kvmVms.length} KVM VM(s) erkannt
          </span>
        </div>

        {errorMsg && (
          <div className="px-3.5 py-2 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-700 dark:text-rose-300">
            {errorMsg}
          </div>
        )}
      </section>

      {/* IOMMU Groups List */}
      {visibleGroups.length === 0 ? (
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 text-xs text-slate-500 text-center">
          Keine IOMMU-Gruppen für den gewählten Filter gefunden. Prüfe, ob VT-d / AMD-Vi im BIOS und in GRUB aktiviert ist.
        </div>
      ) : (
        <div className="space-y-3">
          {visibleGroups.map((group) => (
            <section
              key={group.groupId}
              className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden"
            >
              <div className="px-4 py-2.5 bg-slate-50/90 dark:bg-[#111111] border-b border-slate-100 dark:border-white/[0.07] flex items-center justify-between text-xs">
                <div className="flex items-center gap-2 font-mono font-semibold text-slate-900 dark:text-white">
                  <HardDrive className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                  <span>IOMMU Gruppe {group.groupId}</span>
                </div>
                <span
                  className={`font-mono text-[10.5px] font-semibold px-2 py-0.5 rounded ${
                    group.isolationStatus === 'Sauber isoliert'
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : group.isolationStatus === 'Host-geschützt'
                      ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                      : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                  }`}
                >
                  {group.isolationStatus}
                </span>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                {group.devices.map((dev) => {
                  const chosenVm = selectedVmBySlot[dev.pciSlot] || status.kvmVms[0] || '';
                  return (
                    <div
                      key={dev.pciSlot}
                      className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-[11px] font-semibold text-[#0067C0] dark:text-[#4CC2FF]">
                            {dev.pciSlot}
                          </span>
                          <span className="font-mono text-[10.5px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/[0.07] text-slate-600 dark:text-slate-300">
                            {dev.vendorDeviceId}
                          </span>
                          <span className="text-[10.5px] font-medium text-slate-500">{dev.deviceClass}</span>
                          {dev.hostProtected && (
                            <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-rose-600 dark:text-rose-400">
                              <Lock className="w-3 h-3" />
                              Host-geschützt
                            </span>
                          )}
                        </div>
                        <div className="font-medium text-slate-900 dark:text-white mt-0.5 truncate">
                          {dev.name}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                          Aktiver Treiber: <span className="text-slate-700 dark:text-slate-300">{dev.currentDriver}</span>
                          {dev.configuredInModprobe ? ' · in /etc/modprobe.d/arctis-vfio.conf eingetragen' : ''}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 flex-wrap shrink-0">
                        <button
                          type="button"
                          disabled={dev.hostProtected || busyKey !== null}
                          onClick={() =>
                            void executeAction(
                              `bind-${dev.vendorDeviceId}`,
                              { action: 'toggle_vfio_bind', vendorDeviceId: dev.vendorDeviceId },
                              () => {
                                setStatus((prev) => {
                                  const exists = prev.configuredVfioIds.includes(dev.vendorDeviceId);
                                  const nextIds = exists
                                    ? prev.configuredVfioIds.filter((id) => id !== dev.vendorDeviceId)
                                    : [...prev.configuredVfioIds, dev.vendorDeviceId];
                                  return {
                                    ...prev,
                                    configuredVfioIds: nextIds,
                                    groups: prev.groups.map((gg) => ({
                                      ...gg,
                                      devices: gg.devices.map((dd) =>
                                        dd.vendorDeviceId === dev.vendorDeviceId
                                          ? { ...dd, vfioBound: !exists, configuredInModprobe: !exists, currentDriver: !exists ? 'vfio-pci' : 'host-driver' }
                                          : dd
                                      ),
                                    })),
                                  };
                                });
                                onNotify(`VFIO-Bindung für ${dev.vendorDeviceId} umgeschaltet (Vorschau).`);
                              }
                            )
                          }
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold rounded-md border disabled:opacity-40 ${
                            dev.vfioBound
                              ? 'border-emerald-500/40 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                              : 'border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:border-[#0067C0]'
                          }`}
                        >
                          <ShieldCheck className="w-3.5 h-3.5" />
                          {dev.vfioBound ? 'An vfio-pci gebunden' : 'An vfio-pci binden'}
                        </button>

                        {!dev.hostProtected && status.kvmVms.length > 0 && (
                          <div className="flex items-center gap-1">
                            <select
                              value={chosenVm}
                              onChange={(e) =>
                                setSelectedVmBySlot((prev) => ({ ...prev, [dev.pciSlot]: e.target.value }))
                              }
                              className="px-2 py-1.5 text-[11px] font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-md text-slate-800 dark:text-slate-200"
                            >
                              {status.kvmVms.map((vm) => (
                                <option key={vm} value={vm}>
                                  {vm}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              disabled={!chosenVm || busyKey !== null}
                              onClick={() =>
                                void executeAction(
                                  `attach-${dev.pciSlot}`,
                                  { action: 'attach_vm_hostdev', vmName: chosenVm, pciSlot: dev.pciSlot },
                                  () => {
                                    onNotify(`PCIe ${dev.pciSlot} an KVM VM "${chosenVm}" durchgereicht (Vorschau).`);
                                  }
                                )
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold rounded-md bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] text-white disabled:opacity-50"
                            >
                              <Server className="w-3 h-3" />
                              An VM binden
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
};
