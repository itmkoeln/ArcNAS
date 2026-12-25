import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  Film,
  HardDrive,
  Layers,
  Plus,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Terminal,
  Trash2,
} from 'lucide-react';
import { GpuCenterStatus, GpuDeviceRecord, GpuTranscodeProfile } from '../../types/nas';
import {
  fetchLiveGpuCenterStatus,
  LiveConnectionMode,
  runLiveGpuCenterAction,
} from '../../utils/liveHostClient';
import { DsmQnapWizard, WizardSummaryGrid } from '../DsmQnapWizard';
import { HardwareDriverCenterPanel } from './HardwareDriverCenterPanel';

interface GpuTranscodingCenterPanelProps {
  token: string | null;
  connectionMode?: LiveConnectionMode;
  onNotify: (msg: string) => void;
  onRequireAuth?: () => void;
  initialViewMode?: 'guided' | 'expert';
}

const APP_PRESETS: Array<{ name: string; accel: 'qsv' | 'vaapi' | 'nvenc'; sessions: number; detail: string }> = [
  { name: 'Jellyfin', accel: 'vaapi', sessions: 6, detail: '4K HDR -> SDR Tone-Mapping über /dev/dri' },
  { name: 'Immich ML & Video', accel: 'qsv', sessions: 4, detail: 'Intel QuickSync Video + OpenVINO ML' },
  { name: 'Plex Media Server', accel: 'qsv', sessions: 6, detail: 'Hardware-QSV + /dev/dri/renderD128' },
  { name: 'Frigate Detektor', accel: 'vaapi', sessions: 4, detail: 'Kamera-Streams mit geringer CPU-Last' },
  { name: 'Tdarr Transcoder', accel: 'nvenc', sessions: 8, detail: 'NVIDIA NVENC Stapel-Konvertierung' },
];

const PREVIEW_GPU_STATUS: GpuCenterStatus = {
  ok: true,
  iommuEnabled: true,
  renderNodes: ['/dev/dri/renderD128'],
  tools: {
    lspci: true,
    nvidiaSmi: false,
    vainfo: true,
    ffmpeg: true,
  },
  gpus: [
    {
      pciSlot: '0000:00:02.0',
      vendor: 'intel',
      model: 'Intel UHD Graphics 770 (Alder/Raptor Lake iGPU)',
      driver: 'i915',
      renderNode: '/dev/dri/renderD128',
      vramTotalMb: 4096,
      vramUsedMb: 312,
      gpuUtilPct: 14,
      tempC: 41,
      assignedMode: 'docker-shared',
      vfioBound: false,
      codecs: ['H.264', 'HEVC 10-Bit', 'VP9', 'AV1 Decode', 'OpenCL Tone-Mapping'],
    },
  ],
  profiles: [
    {
      id: 'gpu-prof-jellyfin',
      appName: 'Jellyfin',
      pciSlot: '0000:00:02.0',
      hwAccel: 'vaapi',
      maxSessions: 6,
      toneMapping: true,
      composeSnippet: `services:
  jellyfin:
    image: jellyfin/jellyfin:latest
    devices:
      - /dev/dri/renderD128:/dev/dri/renderD128
    group_add:
      - "render"
      - "video"
    environment:
      - LIBVA_DRIVER_NAME=iHD
      - JELLYFIN_FFmpeg__probesize=50000000`,
    },
    {
      id: 'gpu-prof-immich',
      appName: 'Immich ML & Video',
      pciSlot: '0000:00:02.0',
      hwAccel: 'qsv',
      maxSessions: 4,
      toneMapping: true,
      composeSnippet: `services:
  immich-server:
    devices:
      - /dev/dri:/dev/dri
    group_add:
      - "render"
      - "video"
  immich-machine-learning:
    image: ghcr.io/immich-app/immich-machine-learning:release-openvino
    devices:
      - /dev/dri:/dev/dri`,
    },
  ],
};

const GPU_EXPERT_CHECKLIST = [
  {
    id: 'gpu-pci',
    title: 'Kernel-Treiber für iGPU/dGPU aktiv (i915, xe, amdgpu, nvidia)',
    detail: 'Mit lspci -nnk prüfen, dass der richtige Kernel-Treiber gebunden ist und kein vfio-pci blockiert.',
  },
  {
    id: 'gpu-dri',
    title: 'Render-Node /dev/dri/renderD128 & Gruppen video/render prüfen',
    detail: 'Container benötigen device-Mapping /dev/dri und passende Gruppen-IDs (render, video).',
  },
  {
    id: 'gpu-va',
    title: 'Intel Media Driver (iHD) / Mesa VA-API / OpenCL installiert',
    detail: 'Auf Arch Linux: intel-media-driver + intel-compute-runtime für 4K HDR-Tone-Mapping.',
  },
  {
    id: 'gpu-vainfo',
    title: 'Codec-Profile per vainfo oder nvidia-smi verifizieren',
    detail: 'Sicherstellen, dass VAProfileHEVCMain10 und VAEntrypointEncSlice verfügbar sind.',
  },
  {
    id: 'gpu-monitor',
    title: 'Hardware-Auslastung beim Test-Stream beobachten',
    detail: 'intel_gpu_top oder nvidia-smi dmon zeigt Video-Engine-Last statt 100 % CPU-Auslastung.',
  },
];

function buildPreviewCompose(appName: string, hwAccel: 'qsv' | 'vaapi' | 'nvenc' | 'none', renderNode: string): string {
  const slug = appName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'media-app';
  if (hwAccel === 'nvenc') {
    return `services:
  ${slug}:
    deploy:
      resources:
        reservations:
          devices:
            - driver: nvidia
              count: 1
              capabilities: [gpu, video]
    environment:
      - NVIDIA_VISIBLE_DEVICES=all
      - NVIDIA_DRIVER_CAPABILITIES=compute,video,utility`;
  }
  return `services:
  ${slug}:
    devices:
      - ${renderNode || '/dev/dri/renderD128'}:${renderNode || '/dev/dri/renderD128'}
    group_add:
      - "render"
      - "video"
    environment:
      - LIBVA_DRIVER_NAME=iHD`;
}

export const GpuTranscodingCenterPanel: React.FC<GpuTranscodingCenterPanelProps> = ({
  token,
  connectionMode = 'preview',
  onNotify,
  onRequireAuth,
  initialViewMode = 'guided',
}) => {
  const isLive = connectionMode === 'live-host';
  const [viewMode, setViewMode] = useState<'guided' | 'expert'>(initialViewMode);
  const [status, setStatus] = useState<GpuCenterStatus | null>(isLive ? null : PREVIEW_GPU_STATUS);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expandedSnippetId, setExpandedSnippetId] = useState<string | null>(
    isLive ? null : PREVIEW_GPU_STATUS.profiles[0]?.id ?? null
  );
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>({
    'gpu-pci': true,
    'gpu-dri': true,
    'gpu-va': true,
  });

  // 3-Step DSM/QNAP Transcoding Profile Wizard
  const [showWizard, setShowWizard] = useState(false);
  const [wizStep, setWizStep] = useState(0);
  const [wAppName, setWAppName] = useState('Jellyfin');
  const [wPciSlot, setWPciSlot] = useState('0000:00:02.0');
  const [wHwAccel, setWHwAccel] = useState<'qsv' | 'vaapi' | 'nvenc' | 'none'>('vaapi');
  const [wMaxSessions, setWMaxSessions] = useState(6);
  const [wToneMapping, setWToneMapping] = useState(true);

  const loadStatus = useCallback(async () => {
    if (!isLive) {
      setStatus(PREVIEW_GPU_STATUS);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await fetchLiveGpuCenterStatus(token);
      setStatus(data);
      if (data.gpus.length > 0) {
        setWPciSlot((prev) => (prev === '0000:00:02.0' ? data.gpus[0].pciSlot : prev));
      }
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
      } else {
        setError(err instanceof Error ? err.message : 'GPU-Center konnte nicht geladen werden.');
      }
    } finally {
      setLoading(false);
    }
  }, [isLive, token, onRequireAuth]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const runAction = async (payload: Record<string, unknown>, fallbackMsg: string) => {
    if (!isLive) {
      if (payload.action === 'assign-mode') {
        const slot = String(payload.pciSlot || '');
        const mode = payload.mode as GpuDeviceRecord['assignedMode'];
        setStatus((prev) =>
          prev
            ? {
                ...prev,
                gpus: prev.gpus.map((g) => (g.pciSlot === slot ? { ...g, assignedMode: mode } : g)),
              }
            : prev
        );
      } else if (payload.action === 'save-profile') {
        const app = String(payload.appName || 'App');
        const accel = (payload.hwAccel as 'qsv' | 'vaapi' | 'nvenc' | 'none') || 'vaapi';
        const newProf: GpuTranscodeProfile = {
          id: `gpu-prof-${Date.now()}`,
          appName: app,
          pciSlot: String(payload.pciSlot || '0000:00:02.0'),
          hwAccel: accel,
          maxSessions: Number(payload.maxSessions || 6),
          toneMapping: Boolean(payload.toneMapping),
          composeSnippet: buildPreviewCompose(app, accel, status?.renderNodes[0] || '/dev/dri/renderD128'),
        };
        setStatus((prev) =>
          prev
            ? {
                ...prev,
                profiles: [newProf, ...prev.profiles.filter((p) => p.appName !== app)],
              }
            : prev
        );
        setExpandedSnippetId(newProf.id);
      } else if (payload.action === 'delete-profile') {
        const id = String(payload.id || '');
        setStatus((prev) =>
          prev ? { ...prev, profiles: prev.profiles.filter((p) => p.id !== id) } : prev
        );
      }
      onNotify(`${fallbackMsg} (Vorschau-Modus)`);
      return true;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await runLiveGpuCenterAction(token, payload);
      if (res.status) setStatus(res.status);
      else await loadStatus();
      onNotify(res.message || fallbackMsg);
      return true;
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
      } else {
        setError(err instanceof Error ? err.message : 'GPU-Aktion fehlgeschlagen.');
      }
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleCreateProfile = async () => {
    const ok = await runAction(
      {
        action: 'save-profile',
        appName: wAppName.trim(),
        pciSlot: wPciSlot.trim(),
        hwAccel: wHwAccel,
        maxSessions: wMaxSessions,
        toneMapping: wToneMapping,
      },
      `Transcoding-Profil für ${wAppName} erstellt.`
    );
    if (ok) {
      setShowWizard(false);
      setWizStep(0);
    }
  };

  const handleQuickApplyPreset = async (preset: (typeof APP_PRESETS)[number]) => {
    setWAppName(preset.name);
    setWHwAccel(preset.accel);
    setWMaxSessions(preset.sessions);
    await runAction(
      {
        action: 'save-profile',
        appName: preset.name,
        pciSlot: gpus[0]?.pciSlot || wPciSlot,
        hwAccel: preset.accel,
        maxSessions: preset.sessions,
        toneMapping: true,
      },
      `1-Klick Transcoding-Profil für ${preset.name} (${preset.accel.toUpperCase()}) gespeichert.`
    );
  };

  const handleCopyText = (key: string, text: string, label: string) => {
    if (navigator.clipboard) {
      void navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
      onNotify(`${label} in die Zwischenablage kopiert.`);
    }
  };

  const gpus: GpuDeviceRecord[] = status?.gpus || [];
  const profiles: GpuTranscodeProfile[] = status?.profiles || [];
  const renderNodes = status?.renderNodes || [];
  const primaryRenderNode = renderNodes[0] || '/dev/dri/renderD128';
  const checkedCount = GPU_EXPERT_CHECKLIST.filter((i) => checkedItems[i.id]).length;

  const vendorBadge = (vendor: GpuDeviceRecord['vendor']) => {
    if (vendor === 'intel') return 'Intel QSV / VA-API';
    if (vendor === 'nvidia') return 'NVIDIA NVENC';
    if (vendor === 'amd') return 'AMD VA-API / ROCm';
    return 'PCI GPU';
  };

  const modeLabel = (mode: GpuDeviceRecord['assignedMode']) => {
    if (mode === 'host-transcode') return 'Host-Transcoding';
    if (mode === 'docker-shared') return 'Docker-Sharing (/dev/dri)';
    return 'VFIO VM-Passthrough';
  };

  const expertCliCommands = [
    {
      id: 'gpu-cmd-lspci',
      label: 'GPU & geladenen Kernel-Treiber prüfen',
      cmd: 'lspci -nnk | grep -A3 -E "VGA|3D|Display"',
    },
    {
      id: 'gpu-cmd-vainfo',
      label: 'Intel QSV / VA-API Hardware-Codecs verifizieren',
      cmd: `LIBVA_DRIVER_NAME=iHD vainfo --display drm --device ${primaryRenderNode}`,
    },
    {
      id: 'gpu-cmd-groups',
      label: 'DRI Render-Node & Gruppenrechte für Docker prüfen',
      cmd: `ls -la /dev/dri && sudo usermod -aG video,render $USER`,
    },
    {
      id: 'gpu-cmd-monitor',
      label: 'Live GPU-Transcoding-Last beobachten (Intel / NVIDIA)',
      cmd: 'sudo intel_gpu_top   # bzw. nvidia-smi dmon -s pucm',
    },
  ];

  return (
    <div className="space-y-5">
      {/* Header + Dual-View Switch */}
      <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-[#0067C0]/10 dark:bg-[#4CC2FF]/12 border border-[#0067C0]/20 dark:border-[#4CC2FF]/25 flex items-center justify-center text-[#0067C0] dark:text-[#4CC2FF] shrink-0">
            <Film className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              GPU-Transcoding-Studio (Intel QuickSync, NVENC, VA-API) für Jellyfin &amp; Immich
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Intel HD/Arc QuickSync (QSV/AV1), AMD Radeon VA-API, NVIDIA NVENC sowie Chipsatz- &amp; Render-Node-Steuerung im Dual-View.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div
            role="tablist"
            aria-label="Ansichtsmodus GPU-Transcoding-Studio"
            className="inline-flex rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] p-0.5 text-xs"
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'guided'}
              onClick={() => setViewMode('guided')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium transition-colors ${
                viewMode === 'guided'
                  ? 'bg-white dark:bg-[#1F1F1F] text-slate-900 dark:text-white border border-slate-200/80 dark:border-white/[0.12]'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
              Geführter Assistent
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'expert'}
              onClick={() => setViewMode('expert')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium transition-colors ${
                viewMode === 'expert'
                  ? 'bg-white dark:bg-[#1F1F1F] text-slate-900 dark:text-white border border-slate-200/80 dark:border-white/[0.12]'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <Terminal className="w-3.5 h-3.5 text-slate-500 dark:text-slate-300" />
              Experten-Checkliste
            </button>
          </div>
          <button
            type="button"
            disabled={loading || busy}
            onClick={() => void runAction({ action: 'probe-gpus' }, 'GPU-Hardware-Scan abgeschlossen.')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.05] disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Hardware scannen
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setWizStep(0);
              setShowWizard(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] text-white disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" />
            App-Profil anlegen
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-300 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-xs text-rose-800 dark:text-rose-200 flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Erkannte GPUs</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {gpus.length}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            {status?.tools.lspci ? 'PCI-Scan aktiv' : 'Live-Host erforderlich'}
          </div>
        </div>
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">DRI Render-Nodes</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {renderNodes.length}
          </div>
          <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate mt-0.5">
            {renderNodes.length > 0 ? renderNodes.join(', ') : '/dev/dri/renderD*'}
          </div>
        </div>
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">IOMMU / VFIO</div>
          <div className="mt-1 text-xl font-bold text-slate-900 dark:text-white">
            {status?.iommuEnabled ? 'Aktiv' : 'Inaktiv'}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            {status?.iommuEnabled ? 'Passthrough bereit' : 'BIOS VT-d / AMD-Vi prüfen'}
          </div>
        </div>
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">App-Profile</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {profiles.length}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            {status?.tools.ffmpeg ? 'FFmpeg & Compose bereit' : 'Container-Snippets bereit'}
          </div>
        </div>
      </div>

      {viewMode === 'guided' ? (
        <div className="space-y-5">
          {/* 1-Klick App-Schnellprofile */}
          <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  1-Klick Hardware-Transcoding-Profile für Jellyfin, Immich &amp; Plex
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Erzeugt sofort einsatzbereite `/dev/dri`- bzw. NVENC-Compose-Blöcke inkl. HDR-Tone-Mapping.
                </p>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {APP_PRESETS.slice(0, 4).map((preset) => (
                <button
                  key={preset.name}
                  type="button"
                  disabled={busy}
                  onClick={() => void handleQuickApplyPreset(preset)}
                  className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.09] hover:border-[#0067C0] dark:hover:border-[#4CC2FF] text-left transition-colors"
                >
                  <div className="text-xs font-semibold text-slate-900 dark:text-white flex items-center justify-between gap-1">
                    <span>{preset.name}</span>
                    <span className="font-mono text-[10px] uppercase text-[#0067C0] dark:text-[#4CC2FF]">
                      {preset.accel}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    {preset.detail}
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Detected GPUs */}
          <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Cpu className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Verbaute Grafikkarten &amp; iGPUs
                </h3>
              </div>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Zuweisung pro PCI-Slot steuerbar
              </span>
            </div>

            {gpus.length === 0 ? (
              <div className="p-8 text-center">
                <HardDrive className="w-8 h-8 mx-auto text-slate-300 dark:text-slate-600 mb-2" />
                <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  Keine dedizierte GPU oder iGPU über lspci gefunden.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-white/[0.07]">
                {gpus.map((gpu) => (
                  <div key={gpu.pciSlot} className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded bg-slate-100 dark:bg-white/[0.08] text-slate-700 dark:text-slate-200">
                          {gpu.pciSlot}
                        </span>
                        <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {gpu.model}
                        </span>
                        <span className="text-[11px] font-medium text-[#0067C0] dark:text-[#4CC2FF]">
                          {vendorBadge(gpu.vendor)}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                        <span>Treiber: <strong className="font-mono text-slate-700 dark:text-slate-200">{gpu.driver}</strong></span>
                        {gpu.renderNode && (
                          <span>Node: <strong className="font-mono text-slate-700 dark:text-slate-200">{gpu.renderNode}</strong></span>
                        )}
                        {gpu.vramTotalMb > 0 && (
                          <span className="font-mono tabular-nums">
                            VRAM: {gpu.vramUsedMb} / {gpu.vramTotalMb} MB ({gpu.gpuUtilPct}%)
                          </span>
                        )}
                        {gpu.tempC !== null && (
                          <span className="font-mono tabular-nums">Temp: {gpu.tempC} °C</span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Hardware-Codecs: <span className="text-slate-700 dark:text-slate-300">{gpu.codecs.join(' · ')}</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {(['docker-shared', 'host-transcode', 'vfio-vm'] as const).map((mode) => {
                        const active = gpu.assignedMode === mode;
                        return (
                          <button
                            key={mode}
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void runAction(
                                { action: 'assign-mode', pciSlot: gpu.pciSlot, mode },
                                `GPU ${gpu.pciSlot} auf ${modeLabel(mode)} umgestellt.`
                              )
                            }
                            className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                              active
                                ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/10 dark:bg-[#4CC2FF]/15 text-[#0067C0] dark:text-[#4CC2FF]'
                                : 'border-slate-200 dark:border-white/[0.1] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/[0.05]'
                            }`}
                          >
                            {modeLabel(mode)}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Transcoding App Profiles */}
          <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Container-Transcoding-Profile &amp; Compose-Vorlagen
                </h3>
              </div>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Für Jellyfin, Plex, Immich &amp; eigene Stacks
              </span>
            </div>

            {profiles.length === 0 ? (
              <div className="p-8 text-center">
                <Sparkles className="w-7 h-7 mx-auto text-slate-300 dark:text-slate-600 mb-2" />
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Noch keine App-Profile hinterlegt. Nutze „App-Profil anlegen“, um fertige GPU-Passthrough-Snippets für Docker Compose zu erzeugen.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-white/[0.07]">
                {profiles.map((prof) => {
                  const isExpanded = expandedSnippetId === prof.id;
                  return (
                    <div key={prof.id} className="p-4 sm:p-5 space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-semibold text-slate-900 dark:text-white">
                              {prof.appName}
                            </span>
                            <span className="font-mono text-[11px] font-semibold uppercase text-emerald-700 dark:text-emerald-300">
                              {prof.hwAccel}
                            </span>
                            {prof.toneMapping && (
                              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                · HDR-Tone-Mapping
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono">
                            PCI {prof.pciSlot} · Max. {prof.maxSessions} parallele Streams
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setExpandedSnippetId(isExpanded ? null : prof.id)}
                            className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.05]"
                          >
                            {isExpanded ? 'YAML ausblenden' : 'Compose YAML'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCopyText(`prof-${prof.id}`, prof.composeSnippet, `Compose-Snippet für „${prof.appName}“`)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.05]"
                          >
                            {copiedKey === `prof-${prof.id}` ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                            {copiedKey === `prof-${prof.id}` ? 'Kopiert' : 'Kopieren'}
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void runAction(
                                { action: 'delete-profile', id: prof.id },
                                `Profil „${prof.appName}“ gelöscht.`
                              )
                            }
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10"
                            aria-label="Profil entfernen"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                      {isExpanded && (
                        <pre className="p-3.5 rounded-lg bg-slate-950 text-slate-100 font-mono text-[11.5px] overflow-x-auto border border-slate-800">
                          {prof.composeSnippet}
                        </pre>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Live Chipsatz- & GPU-Treiber-Zentrale */}
          <HardwareDriverCenterPanel
            connectionMode={connectionMode}
            adminToken={token}
            onRequireAuth={onRequireAuth}
            onNotify={onNotify}
          />
        </div>
      ) : (
        /* Ansicht 2: Experten-Checkliste */
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-900 dark:text-white">
                GPU-Treiber &amp; /dev/dri Experten-Checkliste
              </span>
              <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {checkedCount}/{GPU_EXPERT_CHECKLIST.length} geprüft
              </span>
            </div>
            <div className="space-y-2">
              {GPU_EXPERT_CHECKLIST.map((item) => (
                <label
                  key={item.id}
                  className="flex items-start gap-2.5 p-2.5 rounded-lg border border-slate-200 dark:border-white/[0.07] bg-slate-50/50 dark:bg-[#111111] cursor-pointer text-xs"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(checkedItems[item.id])}
                    onChange={(e) =>
                      setCheckedItems((prev) => ({ ...prev, [item.id]: e.target.checked }))
                    }
                    className="mt-0.5 accent-[#0067C0]"
                  />
                  <div>
                    <div className="font-semibold text-slate-800 dark:text-slate-100">{item.title}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{item.detail}</div>
                  </div>
                </label>
              ))}
            </div>
          </div>

          <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl p-5 space-y-3">
            <div className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Terminal className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
              Arch-Linux QSV / VA-API / NVENC Diagnosebefehle
            </div>
            <div className="space-y-2.5">
              {expertCliCommands.map((item) => (
                <div
                  key={item.id}
                  className="rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#050505] p-3 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                      {item.label}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopyText(item.id, item.cmd, item.label)}
                      className="inline-flex items-center gap-1 text-[11px] text-[#0067C0] dark:text-[#4CC2FF] hover:underline shrink-0"
                    >
                      {copiedKey === item.id ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      {copiedKey === item.id ? 'Kopiert' : 'Kopieren'}
                    </button>
                  </div>
                  <pre className="text-[11px] font-mono text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-all">
                    {item.cmd}
                  </pre>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 3-Step DSM/QNAP Transcoding Profile Wizard */}
      {showWizard && (
        <DsmQnapWizard
          variant="modal"
          title="Hardware-Transcoding-Assistent"
          subtitle="App auswählen, GPU & Engine festlegen und fertige Container-Durchreichung erzeugen"
          icon={<Film className="w-4 h-4" />}
          currentStep={wizStep}
          onStepChange={setWizStep}
          onClose={() => setShowWizard(false)}
          onSubmit={handleCreateProfile}
          submitLabel="Profil speichern"
          busy={busy}
          steps={[
            {
              id: 'app',
              title: 'Medien- oder KI-App',
              subtitle: 'Vorlage oder eigenen Namen wählen',
              canProceed: wAppName.trim().length >= 2,
              content: (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {APP_PRESETS.map((preset) => {
                      const selected = wAppName === preset.name;
                      return (
                        <button
                          key={preset.name}
                          type="button"
                          onClick={() => {
                            setWAppName(preset.name);
                            setWHwAccel(preset.accel);
                            setWMaxSessions(preset.sessions);
                          }}
                          className={`p-3 rounded-lg border text-left transition-colors ${
                            selected
                              ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/10 dark:bg-[#4CC2FF]/12'
                              : 'border-slate-200 dark:border-white/[0.1] hover:bg-slate-50 dark:hover:bg-white/[0.04]'
                          }`}
                        >
                          <div className="text-xs font-semibold text-slate-900 dark:text-white flex items-center justify-between">
                            <span>{preset.name}</span>
                            {selected && <CheckCircle2 className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            Empfohlen: {preset.accel.toUpperCase()} · {preset.sessions} Streams
                          </div>
                        </button>
                      );
                    })}
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Profil- / App-Name
                    </label>
                    <input
                      type="text"
                      value={wAppName}
                      onChange={(e) => setWAppName(e.target.value)}
                      placeholder="z. B. Jellyfin Wohnzimmer"
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D1016] text-slate-900 dark:text-white"
                    />
                  </div>
                </div>
              ),
            },
            {
              id: 'engine',
              title: 'GPU & Beschleunigung',
              subtitle: 'PCI-Slot, Codec-Engine & Stream-Limit',
              canProceed: /^[0-9a-fA-F]{4}:[0-9a-fA-F]{2}:[0-9a-fA-F]{2}\.[0-7]$/.test(wPciSlot.trim()),
              content: (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Ziel-GPU (PCI-Slot)
                      </label>
                      {gpus.length > 0 ? (
                        <select
                          value={wPciSlot}
                          onChange={(e) => setWPciSlot(e.target.value)}
                          className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D1016] text-slate-900 dark:text-white"
                        >
                          {gpus.map((g) => (
                            <option key={g.pciSlot} value={g.pciSlot}>
                              {g.pciSlot} — {g.model}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type="text"
                          value={wPciSlot}
                          onChange={(e) => setWPciSlot(e.target.value)}
                          placeholder="0000:00:02.0"
                          className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D1016] text-slate-900 dark:text-white"
                        />
                      )}
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Transcoding-Engine
                      </label>
                      <select
                        value={wHwAccel}
                        onChange={(e) => setWHwAccel(e.target.value as 'qsv' | 'vaapi' | 'nvenc' | 'none')}
                        className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D1016] text-slate-900 dark:text-white"
                      >
                        <option value="qsv">Intel QuickSync Video (QSV)</option>
                        <option value="vaapi">VA-API (Intel / AMD Open-Source)</option>
                        <option value="nvenc">NVIDIA NVENC / CUDA</option>
                        <option value="none">Nur CPU-Software</option>
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Max. parallele Transcoding-Sitzungen
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={32}
                        value={wMaxSessions}
                        onChange={(e) => setWMaxSessions(Math.max(1, Math.min(32, Number(e.target.value) || 4)))}
                        className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D1016] text-slate-900 dark:text-white"
                      />
                    </div>
                    <label className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-200 pt-4 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={wToneMapping}
                        onChange={(e) => setWToneMapping(e.target.checked)}
                        className="rounded border-slate-300 text-[#0067C0]"
                      />
                      Hardware-HDR-zu-SDR-Tone-Mapping aktivieren
                    </label>
                  </div>
                </div>
              ),
            },
            {
              id: 'summary',
              title: 'Zusammenfassung',
              subtitle: 'Compose-Konfiguration prüfen',
              content: (
                <WizardSummaryGrid
                  items={[
                    { label: 'App / Profil', value: wAppName },
                    { label: 'PCI-Slot', value: wPciSlot, mono: true },
                    { label: 'Beschleunigung', value: wHwAccel.toUpperCase(), mono: true },
                    { label: 'Stream-Limit', value: `${wMaxSessions} gleichzeitige Sitzungen` },
                    { label: 'HDR Tone-Mapping', value: wToneMapping ? 'Aktiviert' : 'Deaktiviert' },
                    {
                      label: 'Durchreichung',
                      value: wHwAccel === 'nvenc' ? 'NVIDIA Container Toolkit (capabilities: gpu, video)' : '/dev/dri:/dev/dri + Gruppen video/render',
                      mono: true,
                    },
                  ]}
                />
              ),
            },
          ]}
        />
      )}
    </div>
  );
};
