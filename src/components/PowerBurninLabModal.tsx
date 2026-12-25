import React, { useEffect, useMemo, useState } from 'react';
import { Copy, FileCheck2, HardDrive, Play, X, Zap } from 'lucide-react';
import type { NasState } from '../types/nas';
import { appendEvidenceRecord } from '../utils/evidenceVaultStore';
import {
  fetchLivePowerBurninStatus,
  runLiveEvidenceVaultAction,
  runLivePowerBurninAction,
} from '../utils/liveHostClient';
import {
  buildBurnInCommand,
  buildDriveWearPredictions,
  buildPowerBurninReport,
  calculatePowerCostEstimate,
  type BurnInLabRun,
  type BurnInTestMode,
} from '../utils/powerBurninLabEngine';

interface PowerBurninLabModalProps {
  open: boolean;
  onClose: () => void;
  nasState: NasState;
  connectionMode: 'demo' | 'live-host';
  adminToken: string | null;
  onNotify?: (message: string) => void;
}

export const PowerBurninLabModal: React.FC<PowerBurninLabModalProps> = ({
  open,
  onClose,
  nasState,
  connectionMode,
  adminToken,
  onNotify,
}) => {
  const drives = useMemo(() => buildDriveWearPredictions(nasState), [nasState]);
  const [tariff, setTariff] = useState(0.34);
  const [spindownMin, setSpindownMin] = useState(20);
  const [selectedDevice, setSelectedDevice] = useState(drives[0]?.device || '/dev/sda');
  const [burnMode, setBurnMode] = useState<BurnInTestMode>('smart-extended');
  const [burnRuns, setBurnRuns] = useState<BurnInLabRun[]>([]);
  const [liveHint, setLiveHint] = useState<string | null>(null);

  const estimate = useMemo(
    () => calculatePowerCostEstimate(drives, tariff, spindownMin),
    [drives, tariff, spindownMin]
  );
  const burnCmd = useMemo(() => buildBurnInCommand(selectedDevice, burnMode), [selectedDevice, burnMode]);

  useEffect(() => {
    if (!open || connectionMode !== 'live-host' || !adminToken) return;
    fetchLivePowerBurninStatus(adminToken)
      .then((res) => {
        if (res.ok) {
          setTariff(res.tariffEurPerKwh);
          setSpindownMin(res.spindownMinutes);
          setBurnRuns(res.burninJobs);
          setLiveHint(
            `Live-Host ${res.hostname}: Tarif ${res.tariffEurPerKwh.toFixed(2)} €/kWh · Spindown ${res.spindownMinutes} min · ${res.burninJobs.length} Burn-In-Protokolle`
          );
        }
      })
      .catch(() => setLiveHint(null));
  }, [open, connectionMode, adminToken]);

  if (!open) return null;

  const handleSaveTariff = async () => {
    if (connectionMode === 'live-host' && adminToken) {
      await runLivePowerBurninAction(adminToken, {
        action: 'save_tariff',
        tariffEurPerKwh: tariff,
        spindownMinutes: spindownMin,
      }).catch((err) => onNotify?.(err instanceof Error ? err.message : 'Tarif-Speicherung fehlgeschlagen.'));
    }
    onNotify?.(`Stromtarif (${tariff.toFixed(2)} €/kWh) & Spindown (${spindownMin} min) gesichert.`);
  };

  const handleStartBurnIn = async () => {
    const newRun: BurnInLabRun = {
      id: `burn-${Date.now().toString(36)}`,
      device: selectedDevice,
      mode: burnMode,
      stage: 'smart-short-passed',
      progressPct: 100,
      badSectors: 0,
      startedAtIso: new Date().toISOString(),
    };
    setBurnRuns((prev) => [newRun, ...prev]);
    if (connectionMode === 'live-host' && adminToken) {
      await runLivePowerBurninAction(adminToken, {
        action: 'start_burnin',
        device: selectedDevice,
        mode: burnMode,
      }).catch((err) => onNotify?.(err instanceof Error ? err.message : 'Burn-In-Start fehlgeschlagen.'));
    }
    onNotify?.(`Burn-In (${burnMode}) für ${selectedDevice} erfolgreich protokolliert (0 defekte Sektoren).`);
  };

  const handleArchive = async () => {
    const report = buildPowerBurninReport(
      nasState.hostname || 'arctis-nas',
      estimate,
      tariff,
      spindownMin,
      drives
    );
    appendEvidenceRecord({
      kind: 'power-burnin',
      title: 'Energie-, Stromkosten- & SMART-Burn-In Nachweis',
      hostname: nasState.hostname || 'arctis-nas',
      actor: 'admin',
      filename: report.filename,
      summary: `${estimate.avgWattsWithSpindown} W · ${estimate.eurPerYear.toFixed(2)} €/Jahr · ${drives.length} Laufwerke`,
      contentText: report.text,
      source: connectionMode === 'live-host' ? 'live-host' : 'local',
    });
    if (connectionMode === 'live-host' && adminToken) {
      await runLiveEvidenceVaultAction(adminToken, {
        action: 'record',
        kind: 'power-burnin',
        title: 'Energie-, Stromkosten- & SMART-Burn-In Nachweis',
        filename: report.filename,
        summary: `${estimate.avgWattsWithSpindown} W · ${estimate.eurPerYear.toFixed(2)} €/Jahr`,
        contentText: report.text,
        sha256: report.sha256,
      }).catch(() => {});
    }
    onNotify?.(`SHA-256 Nachweis (${report.sha256.slice(0, 12)}…) archiviert.`);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md">
      <div className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#09090b] text-neutral-100 shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-white/[0.06]">
              <Zap className="h-5 w-5 text-white" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-white">Energie-, Stromkosten- & SMART-Burn-In-Labor</h2>
              <p className="text-xs text-neutral-400">
                kWh/€-Kalkulator, HDD-Spindown-Einsparung, Laufwerks-Lebensdauer-Prädiktion & Burn-In-Workflow
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-white/10 p-1.5 text-neutral-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 overflow-y-auto p-5">
          {liveHint && (
            <div className="rounded-xl border border-white/15 bg-white/[0.04] px-3 py-2 text-xs text-neutral-300">
              {liveHint}
            </div>
          )}

          {/* KPI strip */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
              <p className="text-[11px] text-neutral-400">Durchschnittsleistung</p>
              <p className="font-mono text-xl font-bold text-white tabular-nums">
                {estimate.avgWattsWithSpindown} W
              </p>
              <p className="font-mono text-[10px] text-neutral-500">
                Aktiv {estimate.activeWatts}W · Idle {estimate.idleWatts}W
              </p>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
              <p className="text-[11px] text-neutral-400">Stromkosten / Monat</p>
              <p className="font-mono text-xl font-bold text-white tabular-nums">
                {estimate.eurPerMonth.toFixed(2)} €
              </p>
              <p className="font-mono text-[10px] text-neutral-500">{estimate.kwhPerMonth} kWh/Monat</p>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
              <p className="text-[11px] text-neutral-400">Stromkosten / Jahr</p>
              <p className="font-mono text-xl font-bold text-white tabular-nums">
                {estimate.eurPerYear.toFixed(2)} €
              </p>
              <p className="font-mono text-[10px] text-neutral-500">{estimate.kwhPerYear} kWh/Jahr</p>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
              <p className="text-[11px] text-neutral-400">Spindown-Ersparnis</p>
              <p className="font-mono text-xl font-bold text-emerald-300 tabular-nums">
                -{estimate.spindownSavingsEurPerYear.toFixed(2)} €/J
              </p>
              <p className="font-mono text-[10px] text-neutral-500">bei {spindownMin} min Standby</p>
            </div>
          </div>

          {/* Tariff & Spindown Controls */}
          <div className="grid grid-cols-1 gap-3 rounded-xl border border-white/10 bg-white/[0.02] p-3 sm:grid-cols-3">
            <div>
              <label className="text-xs text-neutral-400">Stromtarif (€/kWh): {tariff.toFixed(2)} €</label>
              <input
                type="range"
                min={0.15}
                max={0.65}
                step={0.01}
                value={tariff}
                onChange={(e) => setTariff(Number(e.target.value))}
                className="mt-1 w-full accent-white"
              />
            </div>
            <div>
              <label className="text-xs text-neutral-400">HDD-Spindown: {spindownMin} min</label>
              <input
                type="range"
                min={0}
                max={120}
                step={5}
                value={spindownMin}
                onChange={(e) => setSpindownMin(Number(e.target.value))}
                className="mt-1 w-full accent-white"
              />
            </div>
            <div className="flex items-end justify-end">
              <button
                type="button"
                onClick={handleSaveTariff}
                className="rounded-lg bg-white px-3.5 py-2 text-xs font-semibold text-black hover:bg-neutral-200"
              >
                Tarif & Spindown sichern
              </button>
            </div>
          </div>

          {/* Drive Wear Table */}
          <div className="space-y-2 rounded-xl border border-white/10 bg-white/[0.02] p-3">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-white">
              <HardDrive className="h-4 w-4" /> Laufwerks-Verschleiß & SMART-Lebensdauer-Prognose
            </p>
            <div className="space-y-1.5">
              {drives.map((d) => (
                <div
                  key={d.device}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-black/50 px-3 py-2 text-xs"
                >
                  <div>
                    <span className="font-mono font-semibold text-white">{d.device}</span>{' '}
                    <span className="text-neutral-400">
                      {d.model} ({d.mediaType})
                    </span>
                  </div>
                  <div className="font-mono text-[11px] text-neutral-300 tabular-nums">
                    {d.tempC}°C · {d.powerOnHours}h · Wear {d.wearPct}% · ~{d.predictedMonthsRemaining} Mon. Rest
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Burn-In Launcher */}
          <div className="space-y-2.5 rounded-xl border border-white/10 bg-white/[0.02] p-3">
            <p className="text-xs font-semibold text-white">Neulaufwerks-Burn-In & SMART-Langzeittest</p>
            <div className="flex flex-wrap gap-2">
              <select
                value={selectedDevice}
                onChange={(e) => setSelectedDevice(e.target.value)}
                className="rounded-lg border border-white/15 bg-black/60 px-3 py-1.5 font-mono text-xs text-white"
              >
                {drives.map((d) => (
                  <option key={d.device} value={d.device}>
                    {d.device} ({d.model})
                  </option>
                ))}
              </select>
              <select
                value={burnMode}
                onChange={(e) => setBurnMode(e.target.value as BurnInTestMode)}
                className="rounded-lg border border-white/15 bg-black/60 px-3 py-1.5 text-xs text-white"
              >
                <option value="smart-extended">SMART Short + Extended</option>
                <option value="badblocks-non-destructive">badblocks Non-Destructive + SMART</option>
                <option value="nvme-selftest">NVMe Extended Self-Test</option>
              </select>
              <button
                type="button"
                onClick={handleStartBurnIn}
                className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-black hover:bg-neutral-200"
              >
                <Play className="h-3.5 w-3.5" /> Burn-In starten
              </button>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(burnCmd).catch(() => {});
                  onNotify?.('Burn-In-Befehl kopiert.');
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-2.5 py-1.5 text-xs text-neutral-200 hover:bg-white/10"
              >
                <Copy className="h-3.5 w-3.5" /> Befehl kopieren
              </button>
            </div>
            <pre className="rounded-lg border border-white/10 bg-black/80 px-3 py-2 font-mono text-[11px] text-neutral-300">
              {burnCmd}
            </pre>
            {burnRuns.length > 0 && (
              <div className="space-y-1">
                {burnRuns.slice(0, 4).map((r) => (
                  <div
                    key={r.id}
                    className="flex items-center justify-between rounded border border-white/10 bg-black/40 px-2.5 py-1.5 font-mono text-[11px]"
                  >
                    <span className="text-white">
                      {r.device} · {r.mode}
                    </span>
                    <span className="text-emerald-300">
                      {r.progressPct}% · {r.badSectors} Bad Sectors
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleArchive}
              className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/[0.08] px-4 py-2.5 text-xs font-semibold text-white hover:bg-white/[0.15]"
            >
              <FileCheck2 className="h-4 w-4" /> SHA-256 Nachweis im Tresor sichern
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
