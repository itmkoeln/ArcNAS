import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Download,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  X,
} from 'lucide-react';
import { NasState, NavSectionId } from '../types/nas';
import {
  buildPreflightGateReport,
  evaluateMaintenancePreflight,
  MAINTENANCE_SCENARIOS,
  MaintenanceScenarioId,
  PreflightCheckStatus,
} from '../utils/maintenancePreflight';
import { useI18n } from '../i18n/LanguageContext';

interface MaintenancePreflightModalProps {
  open: boolean;
  onClose: () => void;
  state: NasState;
  onNavigate?: (section: NavSectionId, subTab?: string) => void;
  onNotify?: (msg: string) => void;
  initialScenario?: MaintenanceScenarioId;
}

const STATUS_STYLE: Record<
  PreflightCheckStatus,
  { label: string; textClass: string; borderClass: string }
> = {
  pass: {
    label: 'FREIGEGEBEN',
    textClass: 'text-emerald-700 dark:text-emerald-300',
    borderClass: 'border-emerald-500/25 bg-emerald-500/[0.04]',
  },
  warn: {
    label: 'HINWEIS',
    textClass: 'text-amber-700 dark:text-amber-300',
    borderClass: 'border-amber-500/30 bg-amber-500/[0.05]',
  },
  block: {
    label: 'BLOCKER',
    textClass: 'text-rose-700 dark:text-rose-300',
    borderClass: 'border-rose-500/35 bg-rose-500/[0.06]',
  },
};

export const MaintenancePreflightModal: React.FC<MaintenancePreflightModalProps> = ({
  open,
  onClose,
  state,
  onNavigate,
  onNotify,
  initialScenario = 'pacman-kernel-upgrade',
}) => {
  const { t } = useI18n();
  const [scenario, setScenario] = useState<MaintenanceScenarioId>(initialScenario);
  const [checkedSignoffs, setCheckedSignoffs] = useState<Record<string, boolean>>({});
  const [windowLabel, setWindowLabel] = useState('Wartungsfenster heute 23:00–23:30 Uhr');
  const [operatorNote, setOperatorNote] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [lastExportHash, setLastExportHash] = useState<string | null>(null);

  const assessment = useMemo(
    () => evaluateMaintenancePreflight(state, scenario),
    [state, scenario]
  );

  if (!open) return null;

  const activeSignoffIds = assessment.signoffSteps
    .filter((step) => checkedSignoffs[`${scenario}:${step.id}`])
    .map((step) => step.id);

  const toggleSignoff = (stepId: string) => {
    const key = `${scenario}:${stepId}`;
    setCheckedSignoffs((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleCopyCommand = async (id: string, cmd: string) => {
    try {
      await navigator.clipboard?.writeText(cmd);
    } catch {
      // Clipboard may be restricted in headless contexts
    }
    setCopiedId(id);
    onNotify?.(`CLI-Prüfbefehl kopiert: ${cmd}`);
    window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
  };

  const handleExportProtocol = () => {
    const report = buildPreflightGateReport(
      assessment,
      activeSignoffIds,
      state,
      windowLabel,
      operatorNote
    );
    setLastExportHash(report.sha256);

    try {
      const blob = new Blob([report.text], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = report.filename;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      URL.revokeObjectURL(url);
    } catch {
      // Ignore DOM download errors in non-browser SSR contexts
    }

    onNotify?.(
      `Pre-Flight-Freigabeprotokoll exportiert (${report.filename}) · SHA-256: ${report.sha256.slice(0, 12)}…`
    );
  };

  const verdictBannerTone =
    assessment.verdict === 'GO'
      ? 'border-emerald-500/30 bg-emerald-500/[0.06] text-emerald-900 dark:text-emerald-100'
      : assessment.verdict === 'CAUTION'
      ? 'border-amber-500/35 bg-amber-500/[0.07] text-amber-950 dark:text-amber-100'
      : 'border-rose-500/40 bg-rose-500/[0.08] text-rose-950 dark:text-rose-100';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={t('Wartungsfenster- & Risiko-Pre-Flight-Gate')}
    >
      <div className="w-full max-w-6xl max-h-[92vh] bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.12] rounded-xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-white/[0.09] flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#0067C0]/10 dark:bg-[#4CC2FF]/12 border border-[#0067C0]/20 dark:border-[#4CC2FF]/25 flex items-center justify-center text-[#0067C0] dark:text-[#4CC2FF] shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white truncate">
                {t('Wartungsfenster- & Risiko-Pre-Flight-Gate')}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {state.hostname} · 8 automatische Live-Risikogates · Zero-Trust Betreiber-Abnahme &amp; SHA-256 Freigabesiegel
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Schließen"
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.07] transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scenario Segmented Selector */}
        <div className="px-6 py-3 border-b border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#050505] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex flex-wrap items-center gap-1.5">
            {MAINTENANCE_SCENARIOS.map((item) => {
              const active = item.id === scenario;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setScenario(item.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-[#0067C0] text-white'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/[0.08]'
                  }`}
                >
                  {item.shortLabel}
                </button>
              );
            })}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {assessment.meta.estimatedDowntime} · Risiko: {assessment.meta.riskTier}
          </div>
        </div>

        {/* Main 2-Column Body */}
        <div className="flex-1 overflow-y-auto p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left 8 columns: Verdict + 8 Automated Checks */}
          <div className="lg:col-span-8 space-y-5">
            {/* Live Gate Verdict Strip */}
            <div className={`p-4 rounded-xl border ${verdictBannerTone} flex flex-wrap items-center justify-between gap-4`}>
              <div className="flex items-start gap-3">
                {assessment.verdict === 'GO' ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                ) : assessment.verdict === 'CAUTION' ? (
                  <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                ) : (
                  <ShieldAlert className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                )}
                <div>
                  <div className="text-sm font-semibold">{assessment.verdictLabel}</div>
                  <p className="text-xs opacity-85 mt-0.5">{assessment.verdictSummary}</p>
                </div>
              </div>
              <div className="text-right font-mono tabular-nums shrink-0">
                <div className="text-xl font-bold">{assessment.readinessPct} %</div>
                <div className="text-[11px] opacity-80">
                  {assessment.passCount} OK · {assessment.warnCount} Hinweis · {assessment.blockCount} Blocker
                </div>
              </div>
            </div>

            {/* 8 Live Gate Checks */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  Automatische Live-Risikogates ({assessment.meta.title})
                </span>
                <span className="font-mono tabular-nums">8 Prüfungen</span>
              </div>

              {assessment.checks.map((chk) => {
                const st = STATUS_STYLE[chk.status];
                return (
                  <div
                    key={chk.id}
                    className={`p-3.5 rounded-xl border ${st.borderClass} space-y-2`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-xs">
                          <span className={`font-semibold ${st.textClass}`}>{st.label}</span>
                          <span className="text-slate-400" aria-hidden="true">·</span>
                          <span className="text-slate-500 dark:text-slate-400">{chk.category}</span>
                        </div>
                        <div className="text-sm font-medium text-slate-900 dark:text-slate-100 mt-0.5">
                          {chk.title}
                        </div>
                      </div>
                      <div className="text-xs font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200 shrink-0">
                        {chk.metric}
                      </div>
                    </div>

                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {chk.detail}
                    </p>

                    {chk.status !== 'pass' && (
                      <p className="text-xs text-slate-700 dark:text-slate-300">
                        Empfehlung: {chk.remediation}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-200/70 dark:border-white/[0.07]">
                      <code className="text-[11px] font-mono text-slate-600 dark:text-slate-400 truncate max-w-full sm:max-w-[70%]">
                        {chk.command}
                      </code>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleCopyCommand(chk.id, chk.command)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.08] whitespace-nowrap shrink-0"
                        >
                          {copiedId === chk.id ? (
                            <Check className="w-3 h-3 text-emerald-500" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          {copiedId === chk.id ? 'Kopiert' : 'CLI'}
                        </button>
                        {onNavigate && (
                          <button
                            type="button"
                            onClick={() => {
                              onNavigate(chk.targetSection, chk.targetSubTab);
                              onClose();
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium text-[#0067C0] dark:text-[#4CC2FF] hover:bg-[#0067C0]/10 dark:hover:bg-[#4CC2FF]/10 whitespace-nowrap shrink-0"
                          >
                            Modul öffnen
                            <ArrowRight className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right 4 columns: Operator Sign-off & SHA-256 Protocol Export */}
          <div className="lg:col-span-4 space-y-5">
            <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-slate-50/70 dark:bg-[#0D0D0D] space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                  <ClipboardCheck className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                  Betreiber-Abnahme
                </div>
                <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {activeSignoffIds.length}/{assessment.signoffSteps.length}
                </span>
              </div>

              <div className="space-y-2">
                {assessment.signoffSteps.map((step) => {
                  const checked = Boolean(checkedSignoffs[`${scenario}:${step.id}`]);
                  return (
                    <label
                      key={step.id}
                      className="flex items-start gap-2.5 p-2.5 rounded-lg border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#0A0A0A] cursor-pointer hover:border-[#0067C0]/40 transition-colors"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleSignoff(step.id)}
                        className="mt-0.5 rounded border-slate-300 dark:border-white/20 text-[#0067C0] focus:ring-[#0067C0]"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-slate-900 dark:text-slate-100">
                          {step.label}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                          {step.detail}
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>

              <div className="space-y-2.5 pt-2 border-t border-slate-200 dark:border-white/[0.08]">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Geplantes Wartungsfenster
                  </label>
                  <input
                    type="text"
                    value={windowLabel}
                    onChange={(e) => setWindowLabel(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0067C0] dark:focus:border-[#4CC2FF]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Change-Ticket / Betreiber-Notiz
                  </label>
                  <textarea
                    rows={3}
                    value={operatorNote}
                    onChange={(e) => setOperatorNote(e.target.value)}
                    placeholder="z. B. CHG-2026-1223 · Kernel 6.18 LTS + ZFS 2.4 Sicherheitsupdate..."
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0067C0] dark:focus:border-[#4CC2FF] resize-none"
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={handleExportProtocol}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold bg-[#0067C0] hover:bg-[#0055a0] text-white transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                SHA-256 Freigabeprotokoll (.txt)
              </button>

              {lastExportHash && (
                <div className="p-2.5 rounded-lg border border-emerald-500/25 bg-emerald-500/[0.06] text-[11px] font-mono text-emerald-800 dark:text-emerald-200 break-all">
                  SHA-256: {lastExportHash}
                </div>
              )}

              <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <Terminal className="w-3.5 h-3.5 shrink-0" />
                <span>Lokal signiert — kein Cloud-Upload, sofort archivierbar.</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
