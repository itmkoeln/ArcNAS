import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Cpu,
  FileCheck2,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { NasState } from '../types/nas';
import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import { appendEvidenceRecord } from '../utils/evidenceVaultStore';
import {
  fetchLiveVfioStudioStatus,
  runLiveEvidenceVaultAction,
  runLiveVfioStudioAction,
} from '../utils/liveHostClient';
import {
  DEFAULT_IOMMU_DEVICES,
  evaluateVfioPlan,
  type IommuPciDevice,
} from '../utils/vfioPassthroughEngine';

interface VfioPassthroughStudioModalProps {
  open: boolean;
  onClose: () => void;
  nasState: NasState;
  connectionMode: 'demo' | 'live-host';
  adminToken: string | null;
  onNotify?: (message: string) => void;
}

export const VfioPassthroughStudioModal: React.FC<VfioPassthroughStudioModalProps> = ({
  open,
  onClose,
  nasState,
  connectionMode,
  adminToken,
  onNotify,
}) => {
  const [devices, setDevices] = useState<IommuPciDevice[]>(DEFAULT_IOMMU_DEVICES);
  const [cpuVendor, setCpuVendor] = useState<'intel' | 'amd'>('intel');
  const [iommuMode, setIommuMode] = useState<'iommu=pt' | 'iommu=force'>('iommu=pt');
  const [busy, setBusy] = useState(false);
  const [liveInfo, setLiveInfo] = useState<{ iommuDirDetected: boolean; livePciCount: number } | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const plan = useMemo(
    () => evaluateVfioPlan(devices, cpuVendor, iommuMode, nasState.hostname),
    [devices, cpuVendor, iommuMode, nasState.hostname]
  );

  useEffect(() => {
    if (!open || connectionMode !== 'live-host' || !adminToken) return;
    let cancelled = false;
    setBusy(true);
    fetchLiveVfioStudioStatus(adminToken)
      .then((res) => {
        if (cancelled) return;
        setLiveInfo({ iommuDirDetected: res.iommuDirDetected, livePciCount: res.livePciCount });
        setIommuMode(res.iommuMode);
      })
      .catch(() => {
        if (!cancelled) setLiveInfo(null);
      })
      .finally(() => {
        if (!cancelled) setBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, connectionMode, adminToken]);

  if (!open) return null;

  const toggleMode = async (dev: IommuPciDevice) => {
    setErrorMsg(null);
    setFeedback(null);
    const nextMode = dev.mode === 'vfio-exclusive' ? 'container-shared' : 'vfio-exclusive';
    if (dev.isPrimaryHostBoot && nextMode === 'vfio-exclusive') {
      setErrorMsg(`Host-Schutz aktiv: ${dev.label} (${dev.pciAddress}) ist ein primäres Boot-Gerät und bleibt geschützt.`);
      return;
    }
    setDevices((prev) =>
      prev.map((item) => (item.pciAddress === dev.pciAddress ? { ...item, mode: nextMode } : item))
    );
    if (connectionMode === 'live-host' && adminToken) {
      setBusy(true);
      try {
        const res = await runLiveVfioStudioAction(adminToken, {
          action: 'stage_vfio_binding',
          pciAddress: dev.pciAddress,
          pciId: dev.pciId,
          label: dev.label,
          mode: nextMode,
          targetVm: dev.targetVm,
          isPrimaryHostBoot: dev.isPrimaryHostBoot,
          iommuMode,
        });
        const msg = String(res.message || `VFIO-Profil für ${dev.pciAddress} aktualisiert.`);
        setFeedback(msg);
        onNotify?.(msg);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'VFIO-Bindung konnte nicht gespeichert werden.');
      } finally {
        setBusy(false);
      }
    } else {
      setFeedback(`Modus für ${dev.pciAddress} auf „${nextMode === 'vfio-exclusive' ? 'Exklusiv VFIO (KVM)' : 'Container-Shared'}“ gesetzt.`);
    }
  };

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setFeedback('Kernel-Parameter & modprobe-Konfiguration kopiert.');
    } catch {
      setFeedback('Konfiguration bereit zur Übernahme.');
    }
  };

  const handleArchiveVault = async () => {
    const filename = `vfio-iommu-plan-${nasState.hostname}.txt`;
    appendEvidenceRecord({
      kind: 'vfio-studio',
      title: `IOMMU & VFIO-Passthrough Plan (${nasState.hostname})`,
      hostname: nasState.hostname,
      actor: 'admin',
      filename,
      summary: `${plan.vfioIds.length} VFIO-IDs · ${plan.warnings.length} Warnungen`,
      contentText: plan.reportText,
      source: connectionMode === 'live-host' ? 'live-host' : 'local',
    });
    if (connectionMode === 'live-host' && adminToken) {
      try {
        await runLiveEvidenceVaultAction(adminToken, {
          action: 'record',
          kind: 'vfio-studio',
          title: `IOMMU & VFIO-Passthrough Plan (${nasState.hostname})`,
          hostname: nasState.hostname,
          filename,
          summary: `${plan.vfioIds.length} VFIO-IDs · ${plan.kernelParams}`,
          contentText: plan.reportText,
          sha256: plan.sha256,
        });
      } catch {
        // Local archive already succeeded
      }
    }
    const msg = `VFIO-Prüfbericht (${plan.sha256.slice(0, 12)}…) im SHA-256 Tresor archiviert.`;
    setFeedback(msg);
    onNotify?.(msg);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="IOMMU- & VFIO-GPU/HBA-Passthrough-Studio für KVM"
    >
      <div className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-slate-800 bg-slate-950 text-slate-100 shadow-2xl">
        <div className="flex items-center justify-between gap-4 border-b border-slate-800 px-6 py-4">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-slate-50">
              IOMMU- &amp; VFIO-GPU/HBA-Passthrough-Studio für KVM
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              <span>ArctisOS v{ARCTIS_CURRENT_VERSION} ({ARCTIS_CURRENT_CODENAME})</span>
              <span aria-hidden="true"> · </span>
              <span>PCIe-Gruppen-Isolation, Container-Shared vs. Exklusiv-VFIO &amp; Boot-Schutz</span>
              {liveInfo && (
                <>
                  <span aria-hidden="true"> · </span>
                  <span className="font-mono tabular-nums">
                    IOMMU: {liveInfo.iommuDirDetected ? 'Aktiv' : 'Simuliert'} ({liveInfo.livePciCount} PCI)
                  </span>
                </>
              )}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleArchiveVault}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <FileCheck2 className="h-3.5 w-3.5" />
              SHA-256 archivieren
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Dialog schließen"
              className="rounded-lg border border-slate-800 p-2 text-slate-400 hover:bg-slate-900 hover:text-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex flex-1 flex-col gap-5 overflow-y-auto p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-400">Plattform-IOMMU:</span>
              <div className="flex items-center gap-1 rounded-lg bg-slate-900 p-1">
                {(['intel', 'amd'] as const).map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setCpuVendor(v)}
                    className={`rounded-md px-3 py-1 text-xs font-medium whitespace-nowrap shrink-0 ${
                      cpuVendor === v ? 'bg-slate-800 text-slate-50' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {v === 'intel' ? 'Intel VT-d' : 'AMD-Vi'}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1 rounded-lg bg-slate-900 p-1">
                {(['iommu=pt', 'iommu=force'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setIommuMode(m)}
                    className={`rounded-md px-3 py-1 font-mono text-xs whitespace-nowrap shrink-0 ${
                      iommuMode === m ? 'bg-slate-800 text-slate-50' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>
            <div className="inline-flex items-center gap-2 text-xs text-emerald-300">
              <ShieldCheck className="h-4 w-4" />
              <span>Primärer Host-Boot-Schutz aktiv</span>
            </div>
          </div>

          {errorMsg && (
            <div className="flex items-center gap-2 rounded-lg border border-rose-800/70 bg-rose-950/40 px-3 py-2 text-xs text-rose-200">
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
              <span>{errorMsg}</span>
            </div>
          )}
          {feedback && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-800/70 bg-emerald-950/40 px-3 py-2 text-xs text-emerald-200">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
              <span>{feedback}</span>
            </div>
          )}
          {plan.warnings.length > 0 && (
            <div className="space-y-1 rounded-lg border border-amber-800/70 bg-amber-950/30 p-3 text-xs text-amber-200">
              {plan.warnings.map((w, idx) => (
                <div key={idx} className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                  <span>{w}</span>
                </div>
              ))}
            </div>
          )}

          <div className="overflow-x-auto rounded-lg border border-slate-800">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 bg-slate-900/70 text-slate-400">
                <tr>
                  <th className="px-3 py-2.5 font-medium">Gruppe</th>
                  <th className="px-3 py-2.5 font-medium">PCIe / ID</th>
                  <th className="px-3 py-2.5 font-medium">Gerät</th>
                  <th className="px-3 py-2.5 font-medium">Status</th>
                  <th className="px-3 py-2.5 text-right font-medium">Zuordnung</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {devices.map((dev) => (
                  <tr key={dev.pciAddress} className="hover:bg-slate-900/40">
                    <td className="px-3 py-2.5 font-mono tabular-nums text-slate-300">
                      G{String(dev.iommuGroup).padStart(2, '0')}
                    </td>
                    <td className="px-3 py-2.5 font-mono tabular-nums text-slate-300">
                      <div>{dev.pciAddress}</div>
                      <div className="text-slate-500">{dev.pciId}</div>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-medium text-slate-100">{dev.label}</div>
                      <div className="text-slate-500">
                        {dev.deviceClass} · Treiber: {dev.driverInUse}
                        {dev.isPrimaryHostBoot ? ' · Host-Boot geschützt' : ''}
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      <span
                        className={
                          dev.mode === 'vfio-exclusive'
                            ? 'font-medium text-amber-300'
                            : 'font-medium text-emerald-300'
                        }
                      >
                        {dev.mode === 'vfio-exclusive' ? 'Exklusiv VFIO (KVM)' : 'Container / Host-Shared'}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => toggleMode(dev)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
                      >
                        {busy ? <RefreshCw className="h-3 w-3 animate-spin" /> : <Cpu className="h-3 w-3" />}
                        {dev.mode === 'vfio-exclusive' ? 'Für Container freigeben' : 'An KVM-VFIO binden'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-300">Kernel-Bootparameter &amp; mkinitcpio</span>
                <button
                  type="button"
                  onClick={() => handleCopy(`${plan.kernelParams}\n${plan.mkinitcpioModules}`)}
                  className="inline-flex items-center gap-1 text-xs text-sky-400 hover:text-sky-300"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Kopieren
                </button>
              </div>
              <pre className="overflow-x-auto rounded-lg border border-slate-800 bg-black/60 p-3 font-mono text-xs text-slate-200">
                {`${plan.kernelParams}\n\n# /etc/mkinitcpio.conf\n${plan.mkinitcpioModules}`}
              </pre>
            </div>
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-300">modprobe-Konfiguration</span>
                <span className="font-mono text-xs tabular-nums text-slate-500">
                  SHA-256: {plan.sha256.slice(0, 14)}…
                </span>
              </div>
              <pre className="overflow-x-auto rounded-lg border border-slate-800 bg-black/60 p-3 font-mono text-xs text-slate-200">
                {plan.modprobeConf}
              </pre>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
