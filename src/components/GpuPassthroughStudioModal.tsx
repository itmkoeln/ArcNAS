import React, { useEffect, useMemo, useState } from 'react';
import { Cpu, ShieldCheck, Save, X, Film } from 'lucide-react';
import { NasState } from '../types/nas';
import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import {
  DEFAULT_GPU_DEVICES,
  GpuAssignmentMode,
  GpuPassthroughDevice,
  buildGpuPassthroughEvidenceReport,
  evaluateGpuPassthrough,
  generateGpuRuntimeSnippet,
} from '../utils/gpuPassthroughEngine';
import {
  fetchLiveGpuPassthroughStatus,
  runLiveGpuPassthroughAction,
} from '../utils/liveHostClient';
import { appendEvidenceRecord } from '../utils/evidenceVaultStore';

interface GpuPassthroughStudioModalProps {
  open: boolean;
  onClose: () => void;
  nasState: NasState;
  connectionMode: 'demo' | 'live-host';
  adminToken: string | null;
  onNotify?: (msg: string) => void;
}

export const GpuPassthroughStudioModal: React.FC<GpuPassthroughStudioModalProps> = ({
  open,
  onClose,
  nasState,
  connectionMode,
  adminToken,
  onNotify,
}) => {
  const [devices, setDevices] = useState<GpuPassthroughDevice[]>(DEFAULT_GPU_DEVICES);
  const [sriovVfs, setSriovVfs] = useState(2);
  const [selectedPci, setSelectedPci] = useState<string>(DEFAULT_GPU_DEVICES[0].pciAddress);
  const [editMode, setEditMode] = useState<GpuAssignmentMode>(DEFAULT_GPU_DEVICES[0].mode);
  const [editTarget, setEditTarget] = useState<string>(DEFAULT_GPU_DEVICES[0].assignedTarget);
  const [editStreams, setEditStreams] = useState<number>(DEFAULT_GPU_DEVICES[0].maxTranscodeStreams);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!open || connectionMode !== 'live-host' || !adminToken) return;
    let active = true;
    fetchLiveGpuPassthroughStatus(adminToken)
      .then((res) => {
        if (!active || !res?.ok) return;
        if (Array.isArray(res.devices) && res.devices.length > 0) {
          setDevices(res.devices);
          setSelectedPci(res.devices[0].pciAddress);
          setEditMode(res.devices[0].mode);
          setEditTarget(res.devices[0].assignedTarget);
          setEditStreams(res.devices[0].maxTranscodeStreams);
        }
        if (typeof res.sriovVfs === 'number') setSriovVfs(res.sriovVfs);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [open, connectionMode, adminToken]);

  const summary = useMemo(() => evaluateGpuPassthrough(devices), [devices]);
  const snippet = useMemo(() => generateGpuRuntimeSnippet(devices), [devices]);

  if (!open) return null;

  const handleSelectDevice = (d: GpuPassthroughDevice) => {
    setSelectedPci(d.pciAddress);
    setEditMode(d.mode);
    setEditTarget(d.assignedTarget);
    setEditStreams(d.maxTranscodeStreams);
  };

  const handleSaveAssignment = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      if (connectionMode === 'live-host' && adminToken) {
        const res = await runLiveGpuPassthroughAction(adminToken, {
          action: 'update_gpu_assignment',
          pciAddress: selectedPci,
          mode: editMode,
          assignedTarget: editTarget,
          maxTranscodeStreams: editStreams,
        });
        if (Array.isArray(res.devices)) setDevices(res.devices as GpuPassthroughDevice[]);
        const msg = String(res.message || `GPU ${selectedPci} aktualisiert.`);
        setFeedback(msg);
        onNotify?.(msg);
      } else {
        setDevices((prev) =>
          prev.map((d) =>
            d.pciAddress === selectedPci
              ? { ...d, mode: editMode, assignedTarget: editTarget, maxTranscodeStreams: editStreams }
              : d
          )
        );
        const msg = `GPU ${selectedPci} im Vorschau-Modus auf „${editMode}“ (${editTarget}) umgestellt.`;
        setFeedback(msg);
        onNotify?.(msg);
      }
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'GPU-Zuweisung fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  };

  const handleArchiveReport = async () => {
    const report = buildGpuPassthroughEvidenceReport(nasState.hostname, devices, sriovVfs);
    appendEvidenceRecord({
      kind: 'gpu-passthrough-studio',
      title: `GPU-Transcoding & Passthrough (${nasState.hostname})`,
      hostname: nasState.hostname,
      actor: 'admin',
      filename: report.filename,
      summary: `${summary.totalGpus} GPUs · ${summary.totalMaxStreams} parallele Streams · ${summary.vfioBoundCount} VFIO-KVM`,
      contentText: report.text,
      source: connectionMode === 'live-host' ? 'live-host' : 'local',
    });
    if (connectionMode === 'live-host' && adminToken) {
      await runLiveGpuPassthroughAction(adminToken, { action: 'gpu_report' }).catch(() => {});
    }
    const msg = `GPU-Passthrough-Nachweis archiviert (${report.sha256.slice(0, 12)}…).`;
    setFeedback(msg);
    onNotify?.(msg);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="GPU-Transcoding- und Hardware-Passthrough-Studio"
    >
      <div className="w-full max-w-5xl max-h-[90vh] flex flex-col rounded-xl border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#000000] text-slate-900 dark:text-slate-100 overflow-hidden">
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-slate-200 dark:border-white/[0.1]">
          <div className="min-w-0">
            <h2 className="text-base font-semibold tracking-tight text-slate-900 dark:text-white truncate">
              GPU-Transcoding- &amp; Hardware-Passthrough-Studio
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              ArctisOS NAS v{ARCTIS_CURRENT_VERSION} ({ARCTIS_CURRENT_CODENAME}) · {nasState.hostname} · Intel QuickSync VA-API, NVIDIA NVENC, VFIO-KVM &amp; SR-IOV
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleArchiveReport}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.14] text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] whitespace-nowrap"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              SHA-256 Nachweis
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Schließen"
              className="p-2 min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {feedback && (
            <div className="px-4 py-2.5 rounded-lg border border-sky-500/30 bg-sky-500/10 text-xs text-sky-900 dark:text-sky-200">
              {feedback}
            </div>
          )}

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/70 dark:bg-[#0A0A0D]">
              <div className="text-xs text-slate-500 dark:text-slate-400">Erkannte GPUs</div>
              <div className="text-xl font-semibold font-mono tabular-nums mt-1">{summary.totalGpus}</div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Host-Medien: {summary.hostMediaCount}</div>
            </div>
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/70 dark:bg-[#0A0A0D]">
              <div className="text-xs text-slate-500 dark:text-slate-400">Parallele 4K-Streams</div>
              <div className="text-xl font-semibold font-mono tabular-nums mt-1 text-emerald-600 dark:text-emerald-400">
                {summary.totalMaxStreams}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">VA-API &amp; NVENC Hardware</div>
            </div>
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/70 dark:bg-[#0A0A0D]">
              <div className="text-xs text-slate-500 dark:text-slate-400">VFIO-KVM exklusiv</div>
              <div className="text-xl font-semibold font-mono tabular-nums mt-1">{summary.vfioBoundCount}</div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">SR-IOV vGPUs: {sriovVfs}</div>
            </div>
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/70 dark:bg-[#0A0A0D]">
              <div className="text-xs text-slate-500 dark:text-slate-400">Max. GPU-Temperatur</div>
              <div className="text-xl font-semibold font-mono tabular-nums mt-1">{summary.maxTempC} °C</div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Thermisch im Normalbereich</div>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-white/[0.1] overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-[#0B0B0E] text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-white/[0.08]">
                <tr>
                  <th className="px-4 py-2.5 font-medium">PCIe &amp; GPU</th>
                  <th className="px-4 py-2.5 font-medium">IOMMU / Treiber</th>
                  <th className="px-4 py-2.5 font-medium">Modus</th>
                  <th className="px-4 py-2.5 font-medium">Ziel-App / VM</th>
                  <th className="px-4 py-2.5 font-medium text-right">Streams / Temp.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-white/[0.06]">
                {devices.map((d) => {
                  const active = d.pciAddress === selectedPci;
                  return (
                    <tr
                      key={d.id}
                      onClick={() => handleSelectDevice(d)}
                      className={`cursor-pointer transition-colors ${
                        active ? 'bg-sky-500/10' : 'hover:bg-slate-50/70 dark:hover:bg-white/[0.02]'
                      }`}
                    >
                      <td className="px-4 py-3">
                        <div className="font-mono font-medium text-slate-900 dark:text-white">{d.pciAddress}</div>
                        <div className="text-slate-500 dark:text-slate-400">{d.model}</div>
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums">
                        Gruppe {d.iommuGroup} · {d.driver}
                      </td>
                      <td className="px-4 py-3 font-mono">{d.mode}</td>
                      <td className="px-4 py-3">{d.assignedTarget}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        {d.maxTranscodeStreams}× · {d.tempC} °C
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="p-4 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/50 dark:bg-[#08080B] space-y-3">
              <div className="flex items-center gap-2 text-sm font-medium">
                <Film className="w-4 h-4 text-sky-500" />
                Zuweisung für {selectedPci}
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <label className="block col-span-2">
                  <span className="text-slate-600 dark:text-slate-400">Betriebsmodus</span>
                  <select
                    value={editMode}
                    onChange={(e) => setEditMode(e.target.value as GpuAssignmentMode)}
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D0D10] text-xs"
                  >
                    <option value="host-vaapi">Host VA-API / Intel QuickSync (Container)</option>
                    <option value="nvenc-container">NVIDIA NVENC Container Toolkit</option>
                    <option value="vfio-kvm">VFIO-PCI Exklusiv-Passthrough (KVM-VM)</option>
                    <option value="sriov-vgpu">SR-IOV vGPU-Partitionierung</option>
                  </select>
                </label>
                <label className="block">
                  <span className="text-slate-600 dark:text-slate-400">Ziel-Container / VM</span>
                  <input
                    type="text"
                    value={editTarget}
                    onChange={(e) => setEditTarget(e.target.value)}
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D0D10] text-xs"
                  />
                </label>
                <label className="block">
                  <span className="text-slate-600 dark:text-slate-400">Max. Transcode-Streams</span>
                  <input
                    type="number"
                    min={1}
                    max={32}
                    value={editStreams}
                    onChange={(e) => setEditStreams(Math.max(1, Math.min(32, Number(e.target.value) || 1)))}
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D0D10] font-mono tabular-nums text-xs"
                  />
                </label>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={handleSaveAssignment}
                className="w-full min-h-[40px] px-4 py-2 rounded-lg bg-[#0067C0] dark:bg-[#0078D4] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 hover:opacity-95 disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                {busy ? 'Übernehme Zuweisung…' : 'GPU-Zuweisung anwenden'}
              </button>
            </div>

            <div className="p-4 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/50 dark:bg-[#08080B] space-y-2">
              <div className="flex items-center gap-2 text-sm font-medium">
                <Cpu className="w-4 h-4 text-sky-500" />
                Docker-/VFIO-Konfigurationsvorschau
              </div>
              <pre className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#030305] text-[11px] font-mono text-slate-800 dark:text-slate-200 overflow-x-auto whitespace-pre-wrap leading-relaxed">
                {snippet}
              </pre>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
