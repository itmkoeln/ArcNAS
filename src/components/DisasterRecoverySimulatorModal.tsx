import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileCheck2,
  FileCode2,
  LifeBuoy,
  RefreshCw,
  ShieldAlert,
  Terminal,
  X,
} from 'lucide-react';
import type { NasState, NavSectionId } from '../types/nas';
import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import {
  DR_SCENARIOS,
  buildDisasterRecoveryPlanReport,
  evaluateDisasterRecovery,
  type DrScenarioId,
  type DrStepRisk,
} from '../utils/disasterRecoverySimulator';
import { appendEvidenceRecord } from '../utils/evidenceVaultStore';
import {
  fetchLiveDrSimulatorStatus,
  runLiveDrSimulatorAction,
  runLiveEvidenceVaultAction,
  type LiveDrSimulatorStatusResponse,
} from '../utils/liveHostClient';

interface DisasterRecoverySimulatorModalProps {
  open: boolean;
  onClose: () => void;
  state: NasState;
  onNavigate: (section: NavSectionId, subTab?: string) => void;
  onNotify?: (message: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  initialScenario?: DrScenarioId;
  connectionMode?: string;
  adminToken?: string | null;
}

export const DisasterRecoverySimulatorModal: React.FC<DisasterRecoverySimulatorModalProps> = ({
  open,
  onClose,
  state,
  onNavigate,
  onNotify,
  initialScenario = 'boot-nvme-loss',
  connectionMode = 'simulation',
  adminToken = null,
}) => {
  const [scenarioId, setScenarioId] = useState<DrScenarioId>(initialScenario);
  const [checkedIds, setCheckedIds] = useState<string[]>([]);
  const [operatorNote, setOperatorNote] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [lastHash, setLastHash] = useState<string | null>(null);
  const [liveStatus, setLiveStatus] = useState<LiveDrSimulatorStatusResponse | null>(null);
  const [liveLoading, setLiveLoading] = useState(false);

  const loadLiveDrStatus = async () => {
    if (connectionMode !== 'live-host') return;
    setLiveLoading(true);
    try {
      const res = await fetchLiveDrSimulatorStatus(adminToken);
      if (res.ok) {
        setLiveStatus(res);
      }
    } catch {
      // fallback to local DR assessment
    } finally {
      setLiveLoading(false);
    }
  };

  useEffect(() => {
    if (open && connectionMode === 'live-host') {
      loadLiveDrStatus();
    }
  }, [open, connectionMode]);

  const assessment = useMemo(
    () => evaluateDisasterRecovery(state, scenarioId),
    [state, scenarioId]
  );

  if (!open) return null;

  const toggleStep = (id: string) => {
    setCheckedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const copyText = (text: string, id: string, label: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).catch(() => undefined);
    }
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1800);
    onNotify?.(`${label} in die Zwischenablage kopiert.`, 'info');
  };

  const archiveToEvidenceVault = async (report: ReturnType<typeof buildDisasterRecoveryPlanReport>) => {
    appendEvidenceRecord({
      kind: 'dr-simulator',
      title: `DR-Plan: ${assessment.scenario.shortTitle}`,
      hostname: state.hostname,
      filename: report.filename,
      summary: `Note ${report.grade} (${report.readinessPct}%) · RTO ${assessment.estimatedRtoMinutes} Min.`,
      contentText: report.text,
      source: connectionMode === 'live-host' ? 'live-host' : 'local',
    });
    if (connectionMode === 'live-host') {
      try {
        await runLiveEvidenceVaultAction(adminToken, {
          action: 'record',
          kind: 'dr-simulator',
          title: `DR-Plan: ${assessment.scenario.shortTitle}`,
          filename: report.filename,
          summary: `Note ${report.grade} (${report.readinessPct}%) · RTO ${assessment.estimatedRtoMinutes} Min.`,
          contentText: report.text,
        });
      } catch {
        // local vault entry already persisted
      }
    }
  };

  const handleDownloadPlan = () => {
    const report = buildDisasterRecoveryPlanReport(assessment, checkedIds, state, operatorNote);
    setLastHash(report.sha256);
    void archiveToEvidenceVault(report);
    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
      const blob = new Blob([report.text], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = report.filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }
    onNotify?.(
      `SHA-256 Disaster-Recovery-Plan (${report.filename}) exportiert & im Nachweis-Tresor gesichert — Note ${report.grade} (${report.readinessPct}%).`,
      'success'
    );
  };

  const handleRunLiveDrManifest = async () => {
    if (connectionMode !== 'live-host') {
      const report = buildDisasterRecoveryPlanReport(assessment, checkedIds, state, operatorNote);
      setLastHash(report.sha256);
      await archiveToEvidenceVault(report);
      onNotify?.('DR-Notfallplan im lokalen SHA-256 Nachweis-Tresor archiviert.', 'success');
      return;
    }
    setLiveLoading(true);
    try {
      const res = await runLiveDrSimulatorAction(adminToken, {
        action: 'dr_report',
        scenarioId,
        operatorNote,
      });
      const hash = typeof res.sha256 === 'string' ? res.sha256 : null;
      if (hash) setLastHash(hash);
      onNotify?.('Live-Host DR-Bericht über Arch-Backend signiert & im Nachweis-Tresor abgelegt.', 'success');
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Live-DR-Bericht fehlgeschlagen.', 'warning');
    } finally {
      setLiveLoading(false);
    }
  };

  const riskMeta = (status: DrStepRisk) => {
    if (status === 'ready') {
      return {
        label: 'BEREIT',
        textClass: 'text-emerald-700 dark:text-emerald-300',
        borderClass: 'border-emerald-500/25 bg-emerald-500/[0.04]',
      };
    }
    if (status === 'attention') {
      return {
        label: 'PRÜFEN',
        textClass: 'text-amber-700 dark:text-amber-300',
        borderClass: 'border-amber-500/30 bg-amber-500/[0.05]',
      };
    }
    return {
      label: 'KRITISCH',
      textClass: 'text-rose-700 dark:text-rose-300',
      borderClass: 'border-rose-500/35 bg-rose-500/[0.06]',
    };
  };

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Disaster-Recovery- & Bare-Metal-Restore-Simulator"
      onClick={onClose}
    >
      <div
        className="w-full max-w-6xl max-h-[92vh] bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.12] rounded-2xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#0067C0]/10 dark:bg-[#4CC2FF]/10 border border-[#0067C0]/25 dark:border-[#4CC2FF]/25 flex items-center justify-center shrink-0">
              <LifeBuoy className="w-5 h-5 text-[#0067C0] dark:text-[#4CC2FF]" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white tracking-tight truncate">
                  Disaster-Recovery- &amp; Bare-Metal-Restore-Simulator
                </h2>
                <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  v{ARCTIS_CURRENT_VERSION} {ARCTIS_CURRENT_CODENAME}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                4 Katastrophen-Szenarien · RPO/RTO-Simulation · 6-Phasen-Arch-CLI-Ablaufplan · SHA-256 Notfall-Nachweis
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Schließen"
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.08] transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scenario Selector */}
        <div className="px-6 py-3 border-b border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {DR_SCENARIOS.map((sc) => {
              const active = sc.id === scenarioId;
              return (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => {
                    setScenarioId(sc.id);
                    setCheckedIds([]);
                    setLastHash(null);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-[#0067C0] text-white dark:bg-[#0078D4]'
                      : 'bg-white dark:bg-[#141414] text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-white/[0.10] hover:bg-slate-100 dark:hover:bg-white/[0.06]'
                  }`}
                >
                  {sc.shortTitle}
                </button>
              );
            })}
          </div>
          <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            Schweregrad: {assessment.scenario.severity} · Ziel-RTO: {assessment.scenario.targetRtoMinutes} Min.
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* KPI Summary Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02]">
              <div className="text-xs text-slate-500 dark:text-slate-400">DR-Bereitschaft</div>
              <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                {assessment.readinessPct}% · Note {assessment.grade}
              </div>
              <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
                {assessment.readyCount} Bereit · {assessment.attentionCount} Prüfen · {assessment.criticalCount} Kritisch
              </div>
            </div>

            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02]">
              <div className="text-xs text-slate-500 dark:text-slate-400">Geschätzte RTO</div>
              <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                {assessment.estimatedRtoMinutes} Min.
              </div>
              <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
                Soll-Ziel: ≤ {assessment.scenario.targetRtoMinutes} Min.
              </div>
            </div>

            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02]">
              <div className="text-xs text-slate-500 dark:text-slate-400">RPO-Datenverlust-Fenster</div>
              <div className="text-sm font-semibold font-mono tabular-nums text-slate-900 dark:text-white mt-2">
                {assessment.estimatedRpoLabel}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                Host: {state.hostname}
              </div>
            </div>

            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02]">
              <div className="text-xs text-slate-500 dark:text-slate-400">Abgehakte Drill-Schritte</div>
              <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                {checkedIds.length}/{assessment.steps.length}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                {checkedIds.length === assessment.steps.length ? 'Vollständig durchgespielt' : 'Bereit für Trockenübung'}
              </div>
            </div>
          </div>

          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            {assessment.scenario.summary}
          </p>

          {/* 2-Column Main Layout: 6 Steps + Export/Script Panel */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
            <div className="lg:col-span-2 space-y-2.5">
              {assessment.steps.map((step) => {
                const meta = riskMeta(step.status);
                const checked = checkedIds.includes(step.id);
                return (
                  <div
                    key={step.id}
                    className={`p-4 rounded-xl border transition-colors ${meta.borderClass}`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => toggleStep(step.id)}
                        className="flex items-start gap-3 text-left min-w-0 flex-1"
                      >
                        <span
                          className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                            checked
                              ? 'bg-[#0067C0] border-[#0067C0] text-white'
                              : 'border-slate-300 dark:border-white/25 bg-white dark:bg-[#0A0A0A]'
                          }`}
                        >
                          {checked && <Check className="w-3.5 h-3.5" />}
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                            <span>{step.phase}</span>
                            <span aria-hidden="true">·</span>
                            <span className={`font-semibold ${meta.textClass}`}>{meta.label}</span>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">~{step.estimatedMinutes} Min.</span>
                          </div>
                          <h3
                            className={`text-sm font-semibold mt-0.5 ${
                              checked
                                ? 'line-through text-slate-500 dark:text-slate-400'
                                : 'text-slate-900 dark:text-white'
                            }`}
                          >
                            {step.order}. {step.title}
                          </h3>
                          <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">{step.detail}</p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                            Verifikation: {step.verifyHint}
                          </p>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => onNavigate(step.targetSection, step.targetSubTab)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#111] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] whitespace-nowrap shrink-0"
                      >
                        Modul öffnen
                        <ExternalLink className="w-3 h-3" />
                      </button>
                    </div>

                    <div className="mt-3 flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-950 text-slate-200 font-mono text-[11px]">
                      <code className="truncate">{step.cliCommand}</code>
                      <button
                        type="button"
                        onClick={() => copyText(step.cliCommand, step.id, `Schritt ${step.order} CLI`)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white/10 hover:bg-white/20 text-slate-100 text-[11px] whitespace-nowrap shrink-0"
                      >
                        {copiedId === step.id ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        {copiedId === step.id ? 'Kopiert' : 'Kopieren'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Right Column: Blockers + SHA-256 Export + Script Preview */}
            <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/70 dark:bg-white/[0.02] space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                  {assessment.blockers.length === 0 ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  ) : (
                    <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                  )}
                  <span>Risiko- &amp; Engpass-Analyse</span>
                </h3>
                {assessment.blockers.length === 0 ? (
                  <p className="text-xs text-emerald-700 dark:text-emerald-300 mt-1.5">
                    Alle 6 Wiederherstellungsphasen sind ohne kritische Blocker vorbereitet.
                  </p>
                ) : (
                  <ul className="mt-2 space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                    {assessment.blockers.map((b, i) => (
                      <li key={i} className="leading-snug">
                        {b}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="pt-3 border-t border-slate-200 dark:border-white/[0.08] space-y-2">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Notfall-Vermerk (optional für SHA-256 Plan)
                </label>
                <input
                  type="text"
                  value={operatorNote}
                  onChange={(e) => setOperatorNote(e.target.value)}
                  placeholder="z. B. USB-Stick im Tresor Fach B geprüft"
                  className="w-full px-3 py-2 rounded-lg text-xs border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0067C0]"
                />

                <button
                  type="button"
                  onClick={handleDownloadPlan}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] transition-colors whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  SHA-256 DR-Notfallplan (.txt)
                </button>

                <button
                  type="button"
                  onClick={handleRunLiveDrManifest}
                  disabled={liveLoading}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-xs font-medium border border-emerald-500/35 bg-emerald-500/[0.08] text-emerald-800 dark:text-emerald-200 hover:bg-emerald-500/15 transition-colors whitespace-nowrap disabled:opacity-60"
                >
                  {liveLoading ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <FileCheck2 className="w-3.5 h-3.5" />
                  )}
                  {connectionMode === 'live-host'
                    ? 'Live-Host DR-Bericht signieren & sichern'
                    : 'Im SHA-256 Nachweis-Tresor ablegen'}
                </button>

                {liveStatus && (
                  <div className="p-2.5 rounded-lg border border-slate-200 dark:border-white/[0.10] bg-white/70 dark:bg-white/[0.03] text-[11px] font-mono text-slate-600 dark:text-slate-300 space-y-0.5">
                    <div>Arch-Host: {liveStatus.hostname} · {liveStatus.pools.length} ZFS-Pools · {liveStatus.blockCount} Laufwerke</div>
                    <div>Tools: restic {liveStatus.backupTools.restic ? 'OK' : '—'} · borg {liveStatus.backupTools.borg ? 'OK' : '—'} · WG {liveStatus.wgInterfaces.length}</div>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() =>
                    copyText(assessment.recoveryScript, 'dr-script', 'Arch-Linux DR-Skript')
                  }
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0A0A0A] text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap"
                >
                  <FileCode2 className="w-3.5 h-3.5" />
                  {copiedId === 'dr-script' ? 'DR-Skript kopiert!' : 'Wiederherstellungs-Skript kopieren'}
                </button>
              </div>

              {lastHash && (
                <div className="p-2.5 rounded-lg border border-emerald-500/25 bg-emerald-500/[0.06] text-[11px] font-mono text-emerald-800 dark:text-emerald-200 break-all">
                  SHA-256: {lastHash}
                </div>
              )}

              <div className="pt-2 border-t border-slate-200 dark:border-white/[0.08]">
                <div className="text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1.5 flex items-center gap-1.5">
                  <Terminal className="w-3.5 h-3.5 shrink-0" />
                  <span>Vorschau Arch-Linux Recovery-Skript</span>
                </div>
                <pre className="p-2.5 rounded-lg bg-slate-950 text-slate-200 text-[10px] font-mono overflow-x-auto max-h-44 leading-relaxed">
                  {assessment.recoveryScript}
                </pre>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
