import React, { useEffect, useMemo, useState } from 'react';
import { Sun, Zap, ShieldCheck, X } from 'lucide-react';
import { NasState } from '../types/nas';
import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import {
  DEFAULT_ENERGY_PV_POLICY,
  EnergyPvPolicy,
  buildEnergyPvEvidenceReport,
  evaluateEnergyPvSavings,
  generateEnergySpindownScript,
} from '../utils/energyPvAutopilotEngine';
import { fetchLiveEnergyPvStatus, runLiveEnergyPvAction } from '../utils/liveHostClient';
import { appendEvidenceRecord } from '../utils/evidenceVaultStore';

interface EnergyPvAutopilotModalProps {
  open: boolean;
  onClose: () => void;
  nasState: NasState;
  connectionMode: 'demo' | 'live-host';
  adminToken: string | null;
  onNotify?: (msg: string) => void;
}

export const EnergyPvAutopilotModal: React.FC<EnergyPvAutopilotModalProps> = ({
  open,
  onClose,
  nasState,
  connectionMode,
  adminToken,
  onNotify,
}) => {
  const [policy, setPolicy] = useState<EnergyPvPolicy>(DEFAULT_ENERGY_PV_POLICY);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!open || connectionMode !== 'live-host' || !adminToken) return;
    let active = true;
    fetchLiveEnergyPvStatus(adminToken)
      .then((res) => {
        if (active && res?.ok && res.policy) setPolicy(res.policy);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [open, connectionMode, adminToken]);

  const hddCount = Math.max(
    1,
    (nasState.disks || []).filter(
      (d) => d.interfaceType !== 'NVMe PCIe 4.0 x4' && !/ssd|nvme/i.test(d.rpm || '')
    ).length || 4
  );
  const projection = useMemo(() => evaluateEnergyPvSavings(policy, hddCount), [policy, hddCount]);
  const scriptText = useMemo(() => generateEnergySpindownScript(policy), [policy]);

  if (!open) return null;

  const handleSave = async () => {
    setBusy(true);
    try {
      const report = buildEnergyPvEvidenceReport(nasState.hostname, policy, projection);
      if (connectionMode === 'live-host' && adminToken) {
        const res = await runLiveEnergyPvAction(adminToken, { action: 'save_energy_policy', ...policy });
        setFeedback(String(res?.message || 'Energie- & PV-Profil gesichert.'));
      } else {
        setFeedback(`Energieprofil (${policy.cpuGovernor}, Spindown ${policy.spindownMinutes} min, PV ≥ ${policy.pvSurplusThresholdW} W) übernommen.`);
      }
      appendEvidenceRecord({
        kind: 'energy-pv',
        title: `Energie- & PV-Steuerung (${projection.optimizedWatts} W)`,
        hostname: nasState.hostname,
        actor: connectionMode === 'live-host' ? 'admin@live-host' : 'admin@demo',
        filename: report.filename,
        summary: `Ersparnis ${projection.annualSavedKwh} kWh/Jahr (${projection.annualSavedEur} EUR)`,
        contentText: report.text,
        source: connectionMode === 'live-host' ? 'live-host' : 'local',
      });
      onNotify?.('Energie-, Spindown- & PV-Profil im Nachweis-Tresor gesichert.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Speichern fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Energie-, HDD-Spindown- und PV-Laststeuerung"
    >
      <div className="w-full max-w-5xl max-h-[90vh] flex flex-col bg-white dark:bg-[#050507] border border-slate-200 dark:border-white/[0.14] rounded-2xl overflow-hidden shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#08080A]">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#111114] flex items-center justify-center">
              <Sun className="w-4.5 h-4.5 text-slate-900 dark:text-white" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Energie-, HDD-Spindown- &amp; PV-Laststeuerung
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                v{ARCTIS_CURRENT_VERSION} ({ARCTIS_CURRENT_CODENAME}) · hdparm, NVMe APST, CPU-Governor &amp; Solar-Überschuss
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleSave}
              disabled={busy}
              className="px-3.5 py-2 rounded-lg text-xs font-medium bg-slate-900 dark:bg-white text-white dark:text-black hover:opacity-90 whitespace-nowrap inline-flex items-center gap-1.5"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              {busy ? 'Speichere...' : 'Profil sichern & archivieren'}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Schließen"
              className="p-2 rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-600 dark:text-slate-300"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 px-5 py-3 border-b border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#030305]">
          <div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Optimierte Last</div>
            <div className="text-lg font-semibold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
              {projection.optimizedWatts} W
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Einsparung</div>
            <div className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
              -{projection.savedWatts} W
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Jahresersparnis</div>
            <div className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
              {projection.annualSavedEur} EUR
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">PV-Überschuss live</div>
            <div className="text-lg font-semibold font-mono tabular-nums text-sky-600 dark:text-sky-400">
              {policy.currentPvSurplusW} W
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 grid grid-cols-1 lg:grid-cols-2 gap-5 bg-white dark:bg-[#000000]">
          <div className="space-y-4">
            <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#08080A] space-y-3">
              <div className="text-xs font-semibold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5" /> Laufwerke, CPU &amp; Solar-Überschuss
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">HDD-Spindown (Min.)</label>
                  <input
                    type="number"
                    min={0}
                    max={240}
                    value={policy.spindownMinutes}
                    onChange={(e) => setPolicy({ ...policy, spindownMinutes: Number(e.target.value) || 0 })}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0E0E12] text-xs font-mono tabular-nums text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">CPU-Governor</label>
                  <select
                    value={policy.cpuGovernor}
                    onChange={(e) => setPolicy({ ...policy, cpuGovernor: e.target.value as EnergyPvPolicy['cpuGovernor'] })}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0E0E12] text-xs text-slate-900 dark:text-white"
                  >
                    <option value="powersave">powersave (Stromspar)</option>
                    <option value="schedutil">schedutil (Ausgewogen)</option>
                    <option value="ondemand">ondemand</option>
                    <option value="performance">performance</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">PV-Schwelle (Watt)</label>
                  <input
                    type="number"
                    min={50}
                    max={15000}
                    value={policy.pvSurplusThresholdW}
                    onChange={(e) => setPolicy({ ...policy, pvSurplusThresholdW: Number(e.target.value) || 350 })}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0E0E12] text-xs font-mono tabular-nums text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Stromtarif (EUR/kWh)</label>
                  <input
                    type="number"
                    step={0.01}
                    min={0.05}
                    max={2}
                    value={policy.tariffEurPerKwh}
                    onChange={(e) => setPolicy({ ...policy, tariffEurPerKwh: Number(e.target.value) || 0.32 })}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0E0E12] text-xs font-mono tabular-nums text-slate-900 dark:text-white"
                  />
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={policy.nvmeApstEnabled}
                  onChange={(e) => setPolicy({ ...policy, nvmeApstEnabled: e.target.checked })}
                />
                NVMe APST Energiesparzustände aktivieren
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={policy.deferScrubUntilPv}
                  onChange={(e) => setPolicy({ ...policy, deferScrubUntilPv: e.target.checked })}
                />
                ZFS-Scrubs &amp; Cloud-Sync bei PV-Überschuss bevorzugen
              </label>
            </div>
            <div className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#08080A] text-xs text-slate-700 dark:text-slate-300">
              {projection.pvStatusLabel}
            </div>
          </div>

          <div className="space-y-3">
            <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#08080A]">
              <div className="text-xs font-semibold text-slate-900 dark:text-white mb-2">
                Generiertes Arch-Host Energie-Skript (cpupower + hdparm)
              </div>
              <pre className="p-3 rounded-lg bg-slate-900 text-slate-100 text-[11px] font-mono overflow-x-auto whitespace-pre-wrap">
                {scriptText}
              </pre>
            </div>
            {feedback && (
              <div className="p-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-xs text-emerald-700 dark:text-emerald-300">
                {feedback}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
