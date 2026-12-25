import React, { useEffect, useMemo, useState } from 'react';
import { Cpu, HardDrive, ShieldCheck, X, Save, AlertTriangle } from 'lucide-react';
import { NasState } from '../types/nas';
import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import {
  DEFAULT_NVME_DEVICES,
  DEFAULT_ZFS_ARC_TUNING,
  NvmeHealthDevice,
  ZfsArcTuningProfile,
  buildHwNvmeZfsEvidenceReport,
  evaluateNvmePcieAudit,
  generateZfsModprobeConfig,
} from '../utils/hwNvmeZfsEngine';
import { fetchLiveHwNvmeZfsStatus, runLiveHwNvmeZfsAction } from '../utils/liveHostClient';
import { appendEvidenceRecord } from '../utils/evidenceVaultStore';

interface HwNvmeZfsDiagnosticsModalProps {
  open: boolean;
  onClose: () => void;
  nasState: NasState;
  connectionMode: 'demo' | 'live-host';
  adminToken: string | null;
  onNotify?: (msg: string) => void;
}

export const HwNvmeZfsDiagnosticsModal: React.FC<HwNvmeZfsDiagnosticsModalProps> = ({
  open,
  onClose,
  nasState,
  connectionMode,
  adminToken,
  onNotify,
}) => {
  const [devices, setDevices] = useState<NvmeHealthDevice[]>(DEFAULT_NVME_DEVICES);
  const [tuning, setTuning] = useState<ZfsArcTuningProfile>(DEFAULT_ZFS_ARC_TUNING);
  const [arcHitRatioPct, setArcHitRatioPct] = useState<number>(96.4);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!open || connectionMode !== 'live-host' || !adminToken) return;
    let active = true;
    fetchLiveHwNvmeZfsStatus(adminToken)
      .then((res) => {
        if (!active || !res?.ok) return;
        if (Array.isArray(res.nvmeDevices) && res.nvmeDevices.length > 0) setDevices(res.nvmeDevices);
        if (res.tuning) setTuning(res.tuning);
        if (typeof res.arcHitRatioPct === 'number') setArcHitRatioPct(res.arcHitRatioPct);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [open, connectionMode, adminToken]);

  const audit = useMemo(() => evaluateNvmePcieAudit(devices), [devices]);
  const zfsConfText = useMemo(() => generateZfsModprobeConfig(tuning), [tuning]);

  if (!open) return null;

  const handleSaveTuning = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      if (connectionMode === 'live-host' && adminToken) {
        const res = await runLiveHwNvmeZfsAction(adminToken, {
          action: 'save_zfs_arc_tuning',
          ...tuning,
        });
        const msg = String(res.message || 'ZFS-ARC-Tuning auf dem Live-Host gespeichert.');
        setFeedback(msg);
        onNotify?.(msg);
      } else {
        const msg = `ZFS-ARC-Profil (${tuning.arcMinGb}–${tuning.arcMaxGb} GiB, primarycache=${tuning.primarycache}) lokal validiert.`;
        setFeedback(msg);
        onNotify?.(msg);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ZFS-ARC-Tuning konnte nicht gespeichert werden.';
      setFeedback(msg);
    } finally {
      setBusy(false);
    }
  };

  const handleArchiveReport = async () => {
    const report = buildHwNvmeZfsEvidenceReport(nasState.hostname, devices, tuning, arcHitRatioPct);
    appendEvidenceRecord({
      kind: 'hw-nvme-zfs',
      title: `NVMe SMART, PCIe & ZFS-ARC Diagnose (${nasState.hostname})`,
      hostname: nasState.hostname,
      actor: 'admin',
      filename: report.filename,
      summary: `${audit.totalNvme} NVMe · ${audit.degradedPcieLinks} PCIe-Engpässe · ARC ${tuning.arcMinGb}–${tuning.arcMaxGb} GiB`,
      contentText: report.text,
      source: connectionMode === 'live-host' ? 'live-host' : 'local',
    });
    if (connectionMode === 'live-host' && adminToken) {
      await runLiveHwNvmeZfsAction(adminToken, { action: 'hw_report' }).catch(() => {});
    }
    const msg = `Diagnosebericht im SHA-256 Nachweis-Tresor gesichert (${report.sha256.slice(0, 12)}…).`;
    setFeedback(msg);
    onNotify?.(msg);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="NVMe-SMART-, PCIe-Lane- und ZFS-ARC-Tiefendiagnose"
    >
      <div className="w-full max-w-5xl max-h-[90vh] flex flex-col rounded-xl border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#000000] text-slate-900 dark:text-slate-100 overflow-hidden">
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-slate-200 dark:border-white/[0.1]">
          <div className="min-w-0">
            <h2 className="text-base font-semibold tracking-tight text-slate-900 dark:text-white truncate">
              NVMe-SMART-, PCIe-Lane- &amp; ZFS-ARC-Tiefendiagnose
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              ArctisOS NAS v{ARCTIS_CURRENT_VERSION} ({ARCTIS_CURRENT_CODENAME}) · {nasState.hostname} · TBW-Wear, PCIe-Link-Audit &amp; ARC-Tuning
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleArchiveReport}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.14] text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] whitespace-nowrap"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              SHA-256 Nachweis
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Schließen"
              className="p-2 rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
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

          {/* 4-column KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/70 dark:bg-[#0A0A0D]">
              <div className="text-xs text-slate-500 dark:text-slate-400">NVMe-Laufwerke</div>
              <div className="text-xl font-semibold font-mono tabular-nums mt-1 text-slate-900 dark:text-white">
                {audit.totalNvme}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                Ø {audit.avgTempC} °C · Max. Wear {audit.maxWearPct} %
              </div>
            </div>
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/70 dark:bg-[#0A0A0D]">
              <div className="text-xs text-slate-500 dark:text-slate-400">PCIe-Link-Engpässe</div>
              <div className="text-xl font-semibold font-mono tabular-nums mt-1 text-slate-900 dark:text-white">
                {audit.degradedPcieLinks}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                {audit.degradedPcieLinks > 0 ? 'Lane-/Gen-Drosselung erkannt' : 'Alle Links auf Nennbreite'}
              </div>
            </div>
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/70 dark:bg-[#0A0A0D]">
              <div className="text-xs text-slate-500 dark:text-slate-400">ZFS ARC Hit-Ratio</div>
              <div className="text-xl font-semibold font-mono tabular-nums mt-1 text-emerald-600 dark:text-emerald-400">
                {arcHitRatioPct.toFixed(1)} %
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                Fenster {tuning.arcMinGb}–{tuning.arcMaxGb} GiB
              </div>
            </div>
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/70 dark:bg-[#0A0A0D]">
              <div className="text-xs text-slate-500 dark:text-slate-400">TBW-Restlaufzeit (Min.)</div>
              <div className="text-xl font-semibold font-mono tabular-nums mt-1 text-slate-900 dark:text-white">
                ~{audit.estimatedYearsLeftMin} J.
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Prognose nach SMART Wear
              </div>
            </div>
          </div>

          {/* NVMe & PCIe-Lane Table */}
          <div className="rounded-lg border border-slate-200 dark:border-white/[0.1] overflow-x-auto">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-medium">
                <HardDrive className="w-4 h-4 text-sky-500" />
                NVMe SMART-Wear &amp; PCIe-Link-Audit
              </div>
              <span className="text-xs text-slate-500 dark:text-slate-400">lspci -vv &amp; nvme smart-log</span>
            </div>
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-[#0B0B0E] text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-white/[0.08]">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Gerät &amp; Modell</th>
                  <th className="px-4 py-2.5 font-medium">PCIe Link (Ist / Max)</th>
                  <th className="px-4 py-2.5 font-medium text-right">Wear</th>
                  <th className="px-4 py-2.5 font-medium text-right">TBW (Geschrieben / Nenn)</th>
                  <th className="px-4 py-2.5 font-medium text-right">Temp.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-white/[0.06]">
                {devices.map((dev) => {
                  const degraded = dev.pcieLinkCurrent !== dev.pcieLinkMax;
                  return (
                    <tr key={dev.device} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02]">
                      <td className="px-4 py-3">
                        <div className="font-mono font-medium text-slate-900 dark:text-white">{dev.device}</div>
                        <div className="text-slate-500 dark:text-slate-400">{dev.model}</div>
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums">
                        <span className={degraded ? 'text-amber-600 dark:text-amber-400 inline-flex items-center gap-1' : 'text-emerald-600 dark:text-emerald-400'}>
                          {degraded && <AlertTriangle className="w-3.5 h-3.5" />}
                          {dev.pcieLinkCurrent} / {dev.pcieLinkMax}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">{dev.wearPct} %</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        {dev.tbwWrittenTb.toFixed(1)} / {dev.tbwRatedTb} TB
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">{dev.tempC} °C</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* ZFS ARC & L2ARC Tuning */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="p-4 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/50 dark:bg-[#08080B] space-y-3.5">
              <div className="flex items-center gap-2 text-sm font-medium">
                <Cpu className="w-4 h-4 text-sky-500" />
                ZFS ARC &amp; L2ARC Parameter
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="block text-xs">
                  <span className="text-slate-600 dark:text-slate-400">ARC Min (GiB)</span>
                  <input
                    type="number"
                    min={1}
                    max={256}
                    value={tuning.arcMinGb}
                    onChange={(e) => setTuning((p) => ({ ...p, arcMinGb: Number(e.target.value) || 1 }))}
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D0D10] font-mono tabular-nums text-xs"
                  />
                </label>
                <label className="block text-xs">
                  <span className="text-slate-600 dark:text-slate-400">ARC Max (GiB)</span>
                  <input
                    type="number"
                    min={1}
                    max={256}
                    value={tuning.arcMaxGb}
                    onChange={(e) => setTuning((p) => ({ ...p, arcMaxGb: Number(e.target.value) || 4 }))}
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D0D10] font-mono tabular-nums text-xs"
                  />
                </label>
                <label className="block text-xs">
                  <span className="text-slate-600 dark:text-slate-400">primarycache</span>
                  <select
                    value={tuning.primarycache}
                    onChange={(e) =>
                      setTuning((p) => ({ ...p, primarycache: e.target.value as ZfsArcTuningProfile['primarycache'] }))
                    }
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D0D10] font-mono text-xs"
                  >
                    <option value="all">all (Daten + Metadaten)</option>
                    <option value="metadata">metadata (RAM-schonend)</option>
                    <option value="none">none (Direkt-I/O)</option>
                  </select>
                </label>
                <label className="block text-xs">
                  <span className="text-slate-600 dark:text-slate-400">L2ARC Write Max (MiB/s)</span>
                  <input
                    type="number"
                    min={8}
                    max={512}
                    value={tuning.l2arcWriteMaxMb}
                    onChange={(e) => setTuning((p) => ({ ...p, l2arcWriteMaxMb: Number(e.target.value) || 32 }))}
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D0D10] font-mono tabular-nums text-xs"
                  />
                </label>
              </div>
              <div className="flex flex-wrap items-center gap-4 text-xs pt-1">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={tuning.l2arcNoprefetch}
                    onChange={(e) => setTuning((p) => ({ ...p, l2arcNoprefetch: e.target.checked }))}
                  />
                  <span>L2ARC Noprefetch (schont NVMe TBW)</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={tuning.prefetchEnabled}
                    onChange={(e) => setTuning((p) => ({ ...p, prefetchEnabled: e.target.checked }))}
                  />
                  <span>Sequenzieller ZFS-Prefetch</span>
                </label>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={handleSaveTuning}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-black text-xs font-medium hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5" />
                {busy ? 'Speichere…' : 'ZFS-ARC-Tuning speichern'}
              </button>
            </div>

            <div className="p-4 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/50 dark:bg-[#08080B] flex flex-col">
              <div className="text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">
                Generierte /etc/modprobe.d/zfs.conf
              </div>
              <pre className="flex-1 p-3 rounded-lg bg-slate-900 dark:bg-[#020204] text-slate-100 text-[11px] font-mono overflow-x-auto leading-relaxed">
                {zfsConfText}
              </pre>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
