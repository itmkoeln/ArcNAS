import React, { useEffect, useMemo, useState } from 'react';
import { HardDrive, Calculator, ShieldCheck, Save, X, AlertTriangle, Plus } from 'lucide-react';
import { NasState } from '../types/nas';
import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import {
  CapacityRaidPlanInput,
  DEFAULT_CAPACITY_RAID_PLAN,
  PlannerRaidLevel,
  buildCapacityPlannerEvidenceReport,
  evaluateCapacityRaidPlan,
  generateRaidExpansionScript,
} from '../utils/capacityRaidPlannerEngine';
import {
  fetchLiveCapacityPlannerStatus,
  runLiveCapacityPlannerAction,
} from '../utils/liveHostClient';
import { appendEvidenceRecord } from '../utils/evidenceVaultStore';

interface CapacityRaidPlannerModalProps {
  open: boolean;
  onClose: () => void;
  nasState: NasState;
  connectionMode: 'demo' | 'live-host';
  adminToken: string | null;
  onNotify?: (msg: string) => void;
}

const RAID_OPTIONS: Array<{ value: PlannerRaidLevel; label: string }> = [
  { value: 'raidz1', label: 'OpenZFS RAIDZ1 (1 Parität)' },
  { value: 'raidz2', label: 'OpenZFS RAIDZ2 (2 Paritäten)' },
  { value: 'raidz3', label: 'OpenZFS RAIDZ3 (3 Paritäten)' },
  { value: 'draid2', label: 'OpenZFS dRAID2 (Verteilter Spare)' },
  { value: 'mirror', label: 'OpenZFS Mirror' },
  { value: 'raid10', label: 'OpenZFS RAID10 (Striped Mirrors)' },
  { value: 'btrfs-raid1', label: 'Btrfs RAID1' },
  { value: 'btrfs-raid1c3', label: 'Btrfs RAID1C3 (3 Kopien)' },
  { value: 'md-raid5', label: 'mdadm RAID5 + XFS' },
  { value: 'md-raid6', label: 'mdadm RAID6 + XFS' },
];

export const CapacityRaidPlannerModal: React.FC<CapacityRaidPlannerModalProps> = ({
  open,
  onClose,
  nasState,
  connectionMode,
  adminToken,
  onNotify,
}) => {
  const [plan, setPlan] = useState<CapacityRaidPlanInput>(DEFAULT_CAPACITY_RAID_PLAN);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!open || connectionMode !== 'live-host' || !adminToken) return;
    let active = true;
    fetchLiveCapacityPlannerStatus(adminToken)
      .then((res) => {
        if (!active || !res?.ok || !res.plan) return;
        setPlan((prev) => ({
          ...prev,
          ...res.plan,
          raidLevel: (res.plan.raidLevel as PlannerRaidLevel) || prev.raidLevel,
        }));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [open, connectionMode, adminToken]);

  const result = useMemo(() => evaluateCapacityRaidPlan(plan), [plan]);
  const expandedResult = useMemo(
    () => evaluateCapacityRaidPlan({ ...plan, driveCount: Math.min(48, plan.driveCount + 2) }),
    [plan]
  );
  const expansionScript = useMemo(() => generateRaidExpansionScript(plan), [plan]);

  if (!open) return null;

  const handleSavePlan = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      if (connectionMode === 'live-host' && adminToken) {
        const res = await runLiveCapacityPlannerAction(adminToken, {
          action: 'save_capacity_plan',
          ...plan,
        });
        const msg = String(res.message || 'Kapazitäts- & RAID-Ausbauplan gespeichert.');
        setFeedback(msg);
        onNotify?.(msg);
      } else {
        const msg = `Ausbauplan (${plan.driveCount}× ${plan.driveTb} TB ${plan.raidLevel}, ${result.usableTb} TB nutzbar) lokal berechnet.`;
        setFeedback(msg);
        onNotify?.(msg);
      }
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Speichern fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  };

  const handleArchiveReport = async () => {
    const report = buildCapacityPlannerEvidenceReport(nasState.hostname, plan, result);
    appendEvidenceRecord({
      kind: 'capacity-raid-planner',
      title: `Kapazitäts-, Kosten- & RAID-Plan (${nasState.hostname})`,
      hostname: nasState.hostname,
      actor: 'admin',
      filename: report.filename,
      summary: `${plan.driveCount}× ${plan.driveTb} TB (${plan.raidLevel}) · ${result.usableTb} TB nutzbar · 3J-TCO ${result.tco3YearEur} €`,
      contentText: report.text,
      source: connectionMode === 'live-host' ? 'live-host' : 'local',
    });
    if (connectionMode === 'live-host' && adminToken) {
      await runLiveCapacityPlannerAction(adminToken, { action: 'capacity_report' }).catch(() => {});
    }
    const msg = `Kapazitätsplan mit SHA-256 ${report.sha256.slice(0, 12)}… archiviert.`;
    setFeedback(msg);
    onNotify?.(msg);
  };

  const usableSharePct = Math.min(100, Math.max(5, Math.round((result.usableTb / Math.max(1, result.rawTb)) * 100)));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Speicher-Kapazitäts-, Kosten- und RAID-Ausbau-Planer"
    >
      <div className="w-full max-w-5xl max-h-[90vh] flex flex-col rounded-xl border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#000000] text-slate-900 dark:text-slate-100 overflow-hidden">
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-slate-200 dark:border-white/[0.1]">
          <div className="min-w-0">
            <h2 className="text-base font-semibold tracking-tight text-slate-900 dark:text-white truncate">
              Speicher-Kapazitäts-, Kosten- &amp; RAID-Ausbau-Planer
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              ArctisOS NAS v{ARCTIS_CURRENT_VERSION} ({ARCTIS_CURRENT_CODENAME}) · {nasState.hostname} · Nutzkapazität, Ausbaureichweite &amp; 3-Jahres-TCO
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
          {result.warningText && (
            <div className="px-4 py-2.5 rounded-lg border border-amber-500/35 bg-amber-500/10 text-xs text-amber-800 dark:text-amber-300 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{result.warningText}</span>
            </div>
          )}

          {/* 4-column KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/70 dark:bg-[#0A0A0D]">
              <div className="text-xs text-slate-500 dark:text-slate-400">Nutzkapazität (Netto)</div>
              <div className="text-xl font-semibold font-mono tabular-nums mt-1 text-slate-900 dark:text-white">
                {result.usableTb} TB
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                Roh {result.rawTb} TB · Effizienz {result.parityEfficiencyPct} %
              </div>
            </div>
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/70 dark:bg-[#0A0A0D]">
              <div className="text-xs text-slate-500 dark:text-slate-400">Reichweite bis 85 %-Limit</div>
              <div className="text-xl font-semibold font-mono tabular-nums mt-1 text-emerald-600 dark:text-emerald-400">
                ~{result.runwayMonths} Mon.
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                Sicher nutzbar {result.safeUsable85Tb} TB · Ausfallschutz {result.faultToleranceDisks} Disk(s)
              </div>
            </div>
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/70 dark:bg-[#0A0A0D]">
              <div className="text-xs text-slate-500 dark:text-slate-400">Hardware &amp; €/TB</div>
              <div className="text-xl font-semibold font-mono tabular-nums mt-1 text-slate-900 dark:text-white">
                {result.hardwareCostEur} €
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                {result.eurPerUsableTb} € / TB netto · {result.annualPowerCostEur} € Strom/J.
              </div>
            </div>
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/70 dark:bg-[#0A0A0D]">
              <div className="text-xs text-slate-500 dark:text-slate-400">3-Jahres-Gesamtkosten (TCO)</div>
              <div className="text-xl font-semibold font-mono tabular-nums mt-1 text-slate-900 dark:text-white">
                {result.tco3YearEur} €
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                +2 Disks Ausbau: {expandedResult.usableTb} TB ({expandedResult.runwayMonths} Mon.)
              </div>
            </div>
          </div>

          {/* Capacity & Parity Allocation Bar */}
          <div className="p-4 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/50 dark:bg-[#08080B] space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-medium text-slate-800 dark:text-slate-200">
                Kapazitätsaufteilung ({plan.driveCount}× {plan.driveTb} TB · {plan.raidLevel.toUpperCase()})
              </span>
              <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                Nutzbar {usableSharePct} % · Parität/Metadaten {100 - usableSharePct} %
              </span>
            </div>
            <div className="h-3 w-full rounded-full overflow-hidden bg-slate-200 dark:bg-white/[0.08] flex">
              <div
                style={{ width: `${usableSharePct}%` }}
                className="h-full bg-[#0067C0] dark:bg-sky-500 transition-all duration-150"
              />
              <div
                style={{ width: `${100 - usableSharePct}%` }}
                className="h-full bg-slate-400/60 dark:bg-white/25"
              />
            </div>
          </div>

          {/* Planner Controls + Expansion Preview */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="p-4 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/50 dark:bg-[#08080B] space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-medium">
                  <Calculator className="w-4 h-4 text-sky-500" />
                  RAID- &amp; Kosten-Parameter
                </div>
                <button
                  type="button"
                  onClick={() => setPlan((p) => ({ ...p, driveCount: Math.min(48, p.driveCount + 2) }))}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-white/[0.14] text-xs font-medium hover:bg-slate-100 dark:hover:bg-white/[0.06] whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  +2 Laufwerke simulieren
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <label className="block col-span-2">
                  <span className="text-slate-600 dark:text-slate-400">RAID- &amp; Dateisystem-Topologie</span>
                  <select
                    value={plan.raidLevel}
                    onChange={(e) => setPlan((p) => ({ ...p, raidLevel: e.target.value as PlannerRaidLevel }))}
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D0D10] text-xs"
                  >
                    {RAID_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>{o.label}</option>
                    ))}
                  </select>
                </label>

                <label className="block">
                  <span className="text-slate-600 dark:text-slate-400">Anzahl Laufwerke</span>
                  <input
                    type="number"
                    min={1}
                    max={48}
                    value={plan.driveCount}
                    onChange={(e) => setPlan((p) => ({ ...p, driveCount: Math.max(1, Math.min(48, Number(e.target.value) || 1)) }))}
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D0D10] font-mono tabular-nums text-xs"
                  />
                </label>

                <label className="block">
                  <span className="text-slate-600 dark:text-slate-400">Größe je Laufwerk (TB)</span>
                  <input
                    type="number"
                    min={1}
                    max={36}
                    value={plan.driveTb}
                    onChange={(e) => setPlan((p) => ({ ...p, driveTb: Math.max(1, Math.min(36, Number(e.target.value) || 1)) }))}
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D0D10] font-mono tabular-nums text-xs"
                  />
                </label>

                <label className="block">
                  <span className="text-slate-600 dark:text-slate-400">Aktuell belegt (TB)</span>
                  <input
                    type="number"
                    min={0}
                    step={0.5}
                    value={plan.usedTb}
                    onChange={(e) => setPlan((p) => ({ ...p, usedTb: Math.max(0, Number(e.target.value) || 0) }))}
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D0D10] font-mono tabular-nums text-xs"
                  />
                </label>

                <label className="block">
                  <span className="text-slate-600 dark:text-slate-400">Zuwachs / Jahr (TB)</span>
                  <input
                    type="number"
                    min={0}
                    step={0.5}
                    value={plan.annualGrowthTb}
                    onChange={(e) => setPlan((p) => ({ ...p, annualGrowthTb: Math.max(0, Number(e.target.value) || 0) }))}
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D0D10] font-mono tabular-nums text-xs"
                  />
                </label>

                <label className="block">
                  <span className="text-slate-600 dark:text-slate-400">Preis / Laufwerk (€)</span>
                  <input
                    type="number"
                    min={10}
                    max={5000}
                    value={plan.pricePerDriveEur}
                    onChange={(e) => setPlan((p) => ({ ...p, pricePerDriveEur: Math.max(10, Number(e.target.value) || 10) }))}
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D0D10] font-mono tabular-nums text-xs"
                  />
                </label>

                <label className="block">
                  <span className="text-slate-600 dark:text-slate-400">Strompreis (€ / kWh)</span>
                  <input
                    type="number"
                    min={0.05}
                    max={2.0}
                    step={0.01}
                    value={plan.kwhPriceEur}
                    onChange={(e) => setPlan((p) => ({ ...p, kwhPriceEur: Math.max(0.05, Number(e.target.value) || 0.34) }))}
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D0D10] font-mono tabular-nums text-xs"
                  />
                </label>
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={handleSavePlan}
                className="w-full min-h-[40px] px-4 py-2 rounded-lg bg-[#0067C0] dark:bg-[#0078D4] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 hover:opacity-95 disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                {busy ? 'Speichere Plan…' : 'Ausbauplan speichern'}
              </button>
            </div>

            <div className="p-4 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/50 dark:bg-[#08080B] flex flex-col justify-between gap-3">
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-sm font-medium">
                  <HardDrive className="w-4 h-4 text-sky-500" />
                  Erzeugter RAID- &amp; Ausbau-Befehlssatz
                </div>
                <pre className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#030305] text-[11px] font-mono text-slate-800 dark:text-slate-200 overflow-x-auto whitespace-pre-wrap leading-relaxed">
                  {expansionScript}
                </pre>
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Tipp: Plane mindestens 15 % Reserve ein — ZFS und Btrfs halten hohe Schreib- und Scrub-Leistung am stabilsten unterhalb von 85 % Auslastung.
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
