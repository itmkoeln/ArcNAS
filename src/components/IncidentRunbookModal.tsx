import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Download,
  LifeBuoy,
  Search,
  ShieldAlert,
  Terminal,
  X,
} from 'lucide-react';
import { NasState, NavSectionId } from '../types/nas';
import {
  buildRunbookProtocolReport,
  evaluateIncidentRunbooks,
  IncidentRunbook,
  RunbookId,
  RunbookSeverity,
} from '../utils/incidentRunbooks';
import { useI18n } from '../i18n/LanguageContext';

interface IncidentRunbookModalProps {
  open: boolean;
  onClose: () => void;
  state: NasState;
  onNavigate?: (section: NavSectionId, subTab?: string) => void;
  onNotify?: (msg: string) => void;
  initialRunbookId?: RunbookId;
}

const SEVERITY_META: Record<
  RunbookSeverity,
  { label: string; badgeClass: string; dotClass: string }
> = {
  critical: {
    label: 'KRITISCH',
    badgeClass:
      'bg-red-500/15 text-red-700 dark:text-red-300 border border-red-500/30',
    dotClass: 'bg-red-500',
  },
  warn: {
    label: 'HINWEIS',
    badgeClass:
      'bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30',
    dotClass: 'bg-amber-500',
  },
  ok: {
    label: 'STABIL',
    badgeClass:
      'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25',
    dotClass: 'bg-emerald-500',
  },
};

export const IncidentRunbookModal: React.FC<IncidentRunbookModalProps> = ({
  open,
  onClose,
  state,
  onNavigate,
  onNotify,
  initialRunbookId = 'hardware-driver-pci',
}) => {
  const { t } = useI18n();
  const runbooks = useMemo(() => evaluateIncidentRunbooks(state), [state]);
  const [selectedId, setSelectedId] = useState<RunbookId>(initialRunbookId);
  const [searchQuery, setSearchQuery] = useState('');
  const [completedMap, setCompletedMap] = useState<Record<string, boolean>>({});
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);
  const [operatorNote, setOperatorNote] = useState('');

  const filteredRunbooks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return runbooks;
    return runbooks.filter(
      (r) =>
        r.title.toLowerCase().includes(q) ||
        r.subtitle.toLowerCase().includes(q) ||
        r.category.toLowerCase().includes(q) ||
        r.steps.some(
          (s) =>
            s.title.toLowerCase().includes(q) ||
            (s.command || '').toLowerCase().includes(q)
        )
    );
  }, [runbooks, searchQuery]);

  const activeRunbook: IncidentRunbook =
    runbooks.find((r) => r.id === selectedId) || runbooks[0];

  const completedIdsForActive = useMemo(
    () =>
      activeRunbook.steps
        .filter((s) => Boolean(completedMap[s.id]))
        .map((s) => s.id),
    [activeRunbook, completedMap]
  );

  const protocol = useMemo(
    () =>
      buildRunbookProtocolReport(
        activeRunbook,
        completedIdsForActive,
        state,
        operatorNote
      ),
    [activeRunbook, completedIdsForActive, state, operatorNote]
  );

  if (!open) return null;

  const toggleStep = (stepId: string) => {
    setCompletedMap((prev) => ({ ...prev, [stepId]: !prev[stepId] }));
  };

  const handleCopyCommand = async (cmd: string) => {
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedCmd(cmd);
      onNotify?.(`CLI-Befehl kopiert: ${cmd}`);
      window.setTimeout(() => setCopiedCmd(null), 1600);
    } catch {
      onNotify?.('Zwischenablage nicht verfügbar — Befehl bitte manuell markieren.');
    }
  };

  const handleDownloadProtocol = () => {
    const blob = new Blob([protocol.text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = protocol.filename;
    link.click();
    URL.revokeObjectURL(url);
    onNotify?.(
      `Runbook-Protokoll „${protocol.filename}“ exportiert (SHA-256 ${protocol.sha256.slice(0, 12)}…).`
    );
  };

  const handleJump = (section: NavSectionId, subTab?: string) => {
    onNavigate?.(section, subTab);
    onClose();
  };

  const criticalCount = runbooks.filter((r) => r.severity === 'critical').length;
  const warnCount = runbooks.filter((r) => r.severity === 'warn').length;
  const progressPct =
    activeRunbook.steps.length > 0
      ? Math.round((completedIdsForActive.length / activeRunbook.steps.length) * 100)
      : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-label={t('Notfall- & Störungs-Runbook-Assistent')}
    >
      <div className="w-full max-w-5xl max-h-[90vh] flex flex-col bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.12] rounded-xl overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-white/[0.09] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#0077e6]/10 dark:bg-[#4CC2FF]/12 text-[#0077e6] dark:text-[#4CC2FF] flex items-center justify-center shrink-0">
              <LifeBuoy className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span>v3.8.0 Arktika Lanio</span>
                <span aria-hidden="true">·</span>
                <span>Live-Diagnose &amp; Recovery-Playbooks</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {criticalCount} Kritisch · {warnCount} Hinweise
                </span>
              </div>
              <h2 className="text-lg font-semibold text-slate-900 dark:text-white truncate mt-0.5">
                {t('Notfall- & Störungs-Runbook-Assistent')}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t('Schließen')}
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Main 2-column split */}
        <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
          {/* Left Runbook Catalog */}
          <div className="w-full md:w-72 lg:w-80 border-b md:border-b-0 md:border-r border-slate-200 dark:border-white/[0.09] bg-slate-50/70 dark:bg-[#050505] flex flex-col shrink-0">
            <div className="p-3 border-b border-slate-200 dark:border-white/[0.08]">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t('Störung oder CLI suchen…')}
                  className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg bg-white dark:bg-[#111111] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white focus:outline-none focus:border-[#0077e6]"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
              {filteredRunbooks.map((rb) => {
                const active = rb.id === activeRunbook.id;
                const sev = SEVERITY_META[rb.severity];
                const doneCount = rb.steps.filter((s) => Boolean(completedMap[s.id])).length;
                return (
                  <button
                    key={rb.id}
                    type="button"
                    onClick={() => setSelectedId(rb.id)}
                    className={`w-full text-left p-3 rounded-lg border transition-colors ${
                      active
                        ? 'bg-white dark:bg-[#141414] border-[#0077e6] dark:border-[#4CC2FF]'
                        : 'bg-transparent border-transparent hover:bg-white/70 dark:hover:bg-white/[0.04]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        {rb.category}
                      </span>
                      <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${sev.badgeClass}`}>
                        {sev.label}
                      </span>
                    </div>
                    <div className="text-xs font-semibold text-slate-900 dark:text-white mt-1 leading-snug">
                      {t(rb.title)}
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 mt-1.5">
                      <span>~{rb.estimatedMinutes} Min</span>
                      <span className="font-mono tabular-nums">
                        {doneCount}/{rb.steps.length} erledigt
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right Active Runbook Workspace */}
          <div className="flex-1 overflow-y-auto p-5 space-y-5">
            {/* Active Header + Live Telemetry Strip */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-semibold ${SEVERITY_META[activeRunbook.severity].badgeClass}`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${SEVERITY_META[activeRunbook.severity].dotClass}`} />
                      {SEVERITY_META[activeRunbook.severity].label}
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      {activeRunbook.statusSummary}
                    </span>
                  </div>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-white mt-1.5">
                    {t(activeRunbook.title)}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {activeRunbook.subtitle}
                  </p>
                </div>

                {onNavigate && (
                  <button
                    type="button"
                    onClick={() =>
                      handleJump(activeRunbook.targetSection, activeRunbook.targetSubTab)
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#0077e6] hover:bg-[#0063c2] text-white transition-colors whitespace-nowrap shrink-0"
                  >
                    {t('Ziel-Modul öffnen')}
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Live Metrics */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {activeRunbook.liveMetrics.map((m) => (
                  <div
                    key={m.label}
                    className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#111111] border border-slate-200 dark:border-white/[0.08]"
                  >
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {m.label}
                    </div>
                    <div
                      className={`text-xs font-mono tabular-nums font-semibold mt-0.5 ${
                        m.tone === 'critical'
                          ? 'text-red-600 dark:text-red-400'
                          : m.tone === 'warn'
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-slate-900 dark:text-white'
                      }`}
                    >
                      {m.value}
                    </div>
                  </div>
                ))}
              </div>

              {/* Progress Bar */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                  <span>{t('Runbook-Fortschritt')}</span>
                  <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200">
                    {completedIdsForActive.length} / {activeRunbook.steps.length} ({progressPct} %)
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-slate-200 dark:bg-white/[0.08] overflow-hidden">
                  <div
                    className="h-full bg-[#0077e6] dark:bg-[#4CC2FF] transition-all duration-200"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>
            </div>

            {/* Interactive Steps */}
            <div className="space-y-3">
              {activeRunbook.steps.map((step, index) => {
                const checked = Boolean(completedMap[step.id]);
                return (
                  <div
                    key={step.id}
                    className={`p-4 rounded-lg border transition-colors ${
                      checked
                        ? 'border-emerald-500/35 bg-emerald-500/[0.04] dark:bg-emerald-500/[0.06]'
                        : 'border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#101010]'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <button
                        type="button"
                        onClick={() => toggleStep(step.id)}
                        aria-label={`Schritt ${index + 1} abhaken`}
                        className={`mt-0.5 w-5 h-5 rounded flex items-center justify-center border transition-colors shrink-0 ${
                          checked
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : 'border-slate-300 dark:border-white/[0.25] hover:border-[#0077e6]'
                        }`}
                      >
                        {checked && <Check className="w-3.5 h-3.5" />}
                      </button>

                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div
                            className={`text-sm font-semibold ${
                              checked
                                ? 'line-through text-slate-500 dark:text-slate-400'
                                : 'text-slate-900 dark:text-white'
                            }`}
                          >
                            {index + 1}. {step.title}
                          </div>
                          {step.targetSection && onNavigate && (
                            <button
                              type="button"
                              onClick={() =>
                                handleJump(step.targetSection!, step.targetSubTab)
                              }
                              className="text-[11px] font-medium text-[#0077e6] dark:text-[#4CC2FF] hover:underline whitespace-nowrap shrink-0"
                            >
                              {t('Direkt öffnen')} →
                            </button>
                          )}
                        </div>

                        <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                          {step.detail}
                        </p>

                        {step.safetyNote && (
                          <div className="mt-2 px-2.5 py-1.5 rounded bg-amber-500/10 border border-amber-500/25 text-[11px] text-amber-800 dark:text-amber-300 flex items-start gap-1.5">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                            <span>{step.safetyNote}</span>
                          </div>
                        )}

                        {step.command && (
                          <div className="mt-2.5 flex items-center justify-between gap-2 px-3 py-2 rounded-md bg-slate-950 text-slate-100 border border-white/[0.1] font-mono text-[11px]">
                            <div className="flex items-center gap-2 min-w-0 overflow-x-auto">
                              <Terminal className="w-3.5 h-3.5 text-[#4CC2FF] shrink-0" />
                              <code className="whitespace-nowrap">{step.command}</code>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleCopyCommand(step.command!)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white/[0.08] hover:bg-white/[0.16] text-slate-200 text-[10px] font-sans font-medium whitespace-nowrap shrink-0 transition-colors"
                            >
                              {copiedCmd === step.command ? (
                                <>
                                  <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                                  {t('Kopiert')}
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3 h-3" />
                                  {t('Kopieren')}
                                </>
                              )}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Optional Incident Note */}
            <div className="pt-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {t('Vorfall-Notiz für Protokoll-Export (optional)')}
              </label>
              <input
                type="text"
                value={operatorNote}
                onChange={(e) => setOperatorNote(e.target.value)}
                placeholder="z. B. NVMe-Kühlkörper gereinigt, Lüfterkurve auf Performance gesetzt"
                className="w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white focus:outline-none focus:border-[#0077e6]"
              />
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-slate-200 dark:border-white/[0.09] bg-slate-50/70 dark:bg-[#050505] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono">
            <ShieldAlert className="w-3.5 h-3.5 text-[#0077e6] dark:text-[#4CC2FF]" />
            <span>SHA-256 Protokoll-Siegel: {protocol.sha256.slice(0, 16)}…</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleCopyCommand(protocol.text)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/[0.14] bg-white dark:bg-[#141414] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap shrink-0"
            >
              <ClipboardCheck className="w-3.5 h-3.5" />
              {t('Protokoll kopieren')}
            </button>
            <button
              type="button"
              onClick={handleDownloadProtocol}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[#0077e6] hover:bg-[#0063c2] text-white transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              {t('SHA-256 Protokoll (.txt)')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
