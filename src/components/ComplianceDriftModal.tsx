import React, { useMemo, useState } from 'react';
import {
  ShieldCheck,
  AlertTriangle,
  XCircle,
  CheckCircle2,
  Copy,
  Download,
  ArrowRight,
  Terminal,
  X,
  FileCode2,
} from 'lucide-react';
import type { NasState, NavSectionId } from '../types/nas';
import {
  COMPLIANCE_BASELINES,
  type ComplianceBaselineId,
  type DriftCheckStatus,
  evaluateComplianceDrift,
  buildComplianceDriftReport,
} from '../utils/complianceDriftAuditor';

interface ComplianceDriftModalProps {
  open: boolean;
  onClose: () => void;
  state: NasState;
  onNavigate: (section: NavSectionId, subTab?: string) => void;
  onNotify?: (message: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  initialBaseline?: ComplianceBaselineId;
}

type StatusFilter = 'all' | 'issues' | 'compliant';

export const ComplianceDriftModal: React.FC<ComplianceDriftModalProps> = ({
  open,
  onClose,
  state,
  onNavigate,
  onNotify,
  initialBaseline = 'studio-production',
}) => {
  const [baseline, setBaseline] = useState<ComplianceBaselineId>(initialBaseline);
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [auditorNote, setAuditorNote] = useState('');
  const [lastExportHash, setLastExportHash] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const assessment = useMemo(
    () => evaluateComplianceDrift(state, baseline),
    [state, baseline]
  );

  const filteredChecks = useMemo(() => {
    if (filter === 'issues') {
      return assessment.checks.filter((c) => c.status !== 'compliant');
    }
    if (filter === 'compliant') {
      return assessment.checks.filter((c) => c.status === 'compliant');
    }
    return assessment.checks;
  }, [assessment.checks, filter]);

  if (!open) return null;

  const copyText = (text: string, id: string, label: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).catch(() => {});
    }
    setCopiedId(id);
    setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1600);
    onNotify?.(`${label} in die Zwischenablage kopiert.`, 'info');
  };

  const handleExportAuditReport = () => {
    const report = buildComplianceDriftReport(assessment, state, auditorNote);
    setLastExportHash(report.sha256);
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
      `SHA-256 Compliance-Bericht (${report.filename}) erstellt — Note ${report.grade} (${report.scorePct}%).`,
      'success'
    );
  };

  const statusMeta = (status: DriftCheckStatus) => {
    if (status === 'compliant') {
      return {
        label: 'KONFORM',
        cardClass: 'border-emerald-500/25 bg-emerald-500/[0.04]',
        textClass: 'text-emerald-700 dark:text-emerald-300',
      };
    }
    if (status === 'drift') {
      return {
        label: 'DRIFT',
        cardClass: 'border-amber-500/30 bg-amber-500/[0.05]',
        textClass: 'text-amber-700 dark:text-amber-300',
      };
    }
    return {
      label: 'KRITISCH',
      cardClass: 'border-rose-500/35 bg-rose-500/[0.06]',
      textClass: 'text-rose-700 dark:text-rose-300',
    };
  };

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Baseline-Compliance- & Konfigurations-Drift-Auditor"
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
              <ShieldCheck className="w-5 h-5 text-[#0067C0] dark:text-[#4CC2FF]" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white tracking-tight truncate">
                  Baseline-Compliance- &amp; Konfigurations-Drift-Auditor
                </h2>
                <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  v3.10.0 Norda Tetrao
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                Live-Soll/Ist-Abgleich gegen gehärtete Baselines · Arch-CLI Remediation · SHA-256 Audit-Nachweis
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

        {/* Baseline Selector Bar */}
        <div className="px-6 py-3 border-b border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {COMPLIANCE_BASELINES.map((b) => {
              const active = b.id === baseline;
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setBaseline(b.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-[#0067C0] text-white'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/[0.08]'
                  }`}
                >
                  {b.shortTitle}
                </button>
              );
            })}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {assessment.baseline.framework} · Ziel ≥ {assessment.baseline.targetScorePct} %
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left 8 cols: Score Banner & 10 Live Controls */}
          <div className="lg:col-span-8 space-y-5">
            <div
              className={`p-4 rounded-xl border flex flex-wrap items-center justify-between gap-4 ${
                assessment.meetsBaseline
                  ? 'border-emerald-500/30 bg-emerald-500/[0.06] text-emerald-900 dark:text-emerald-100'
                  : assessment.criticalCount > 0
                  ? 'border-rose-500/35 bg-rose-500/[0.07] text-rose-900 dark:text-rose-100'
                  : 'border-amber-500/35 bg-amber-500/[0.07] text-amber-900 dark:text-amber-100'
              }`}
            >
              <div className="flex items-start gap-3">
                {assessment.meetsBaseline ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                ) : assessment.criticalCount > 0 ? (
                  <XCircle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                )}
                <div>
                  <div className="text-sm font-semibold">
                    {assessment.meetsBaseline
                      ? `BASELINE ERFÜLLT — NOTE ${assessment.grade}`
                      : assessment.criticalCount > 0
                      ? `KRITISCHER DRIFT ERKANNT — NOTE ${assessment.grade}`
                      : `KONFIGURATIONS-DRIFT OFFEN — NOTE ${assessment.grade}`}
                  </div>
                  <p className="text-xs opacity-85 mt-0.5">{assessment.baseline.summary}</p>
                </div>
              </div>
              <div className="text-right font-mono tabular-nums shrink-0">
                <div className="text-xl font-bold">{assessment.scorePct} %</div>
                <div className="text-[11px] opacity-80">
                  {assessment.compliantCount} Konform · {assessment.driftCount} Drift ·{' '}
                  {assessment.criticalCount} Kritisch
                </div>
              </div>
            </div>

            {/* Filter Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Live-Compliance-Kontrollen ({filteredChecks.length}/{assessment.checks.length})
              </div>
              <div className="flex items-center gap-1 bg-slate-100 dark:bg-white/[0.04] p-1 rounded-lg border border-slate-200 dark:border-white/[0.08]">
                {(
                  [
                    { id: 'all', label: `Alle (${assessment.checks.length})` },
                    {
                      id: 'issues',
                      label: `Drift & Kritisch (${assessment.driftCount + assessment.criticalCount})`,
                    },
                    { id: 'compliant', label: `Konform (${assessment.compliantCount})` },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setFilter(item.id)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
                      filter === item.id
                        ? 'bg-white dark:bg-[#141414] text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Controls List */}
            <div className="space-y-2.5">
              {filteredChecks.map((check) => {
                const meta = statusMeta(check.status);
                return (
                  <div
                    key={check.id}
                    className={`p-3.5 rounded-xl border space-y-2 ${meta.cardClass}`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-xs">
                          <span className={`font-semibold ${meta.textClass}`}>{meta.label}</span>
                          <span className="text-slate-400" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-slate-500 dark:text-slate-400">
                            {check.category}
                          </span>
                        </div>
                        <div className="text-sm font-medium text-slate-900 dark:text-slate-100 mt-0.5">
                          {check.title}
                        </div>
                      </div>
                      <div className="text-right text-[11px] font-mono tabular-nums shrink-0">
                        <div className="text-slate-800 dark:text-slate-200 font-semibold">
                          Ist: {check.liveObserved}
                        </div>
                        <div className="text-slate-500 dark:text-slate-400">
                          Soll: {check.baselineExpected}
                        </div>
                      </div>
                    </div>

                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {check.detail}
                    </p>
                    {check.status !== 'compliant' && (
                      <p className="text-xs text-slate-700 dark:text-slate-300">
                        Behebung: {check.remediationHint}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-200/70 dark:border-white/[0.07]">
                      <code className="text-[11px] font-mono text-slate-600 dark:text-slate-400 truncate max-w-full sm:max-w-[68%]">
                        {check.cliCommand}
                      </code>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => copyText(check.cliCommand, check.id, `CLI (${check.title})`)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.08] whitespace-nowrap shrink-0"
                        >
                          <Copy className="w-3 h-3" />
                          {copiedId === check.id ? 'Kopiert' : 'CLI'}
                        </button>
                        <button
                          type="button"
                          onClick={() => onNavigate(check.targetSection, check.targetSubTab)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium text-[#0067C0] dark:text-[#4CC2FF] hover:bg-[#0067C0]/10 dark:hover:bg-[#4CC2FF]/10 whitespace-nowrap shrink-0"
                        >
                          Beheben
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right 4 cols: Remediation Script & SHA-256 Audit Export */}
          <div className="lg:col-span-4 space-y-4">
            <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-slate-50/70 dark:bg-[#111111] space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                  Audit-Nachweis &amp; Export
                </h3>
                <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  Host: {state.hostname}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center font-mono tabular-nums">
                <div className="p-2.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0A0A0A]">
                  <div className="text-base font-bold text-emerald-600 dark:text-emerald-400">
                    {assessment.compliantCount}
                  </div>
                  <div className="text-[10px] text-slate-500">Konform</div>
                </div>
                <div className="p-2.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0A0A0A]">
                  <div className="text-base font-bold text-amber-600 dark:text-amber-400">
                    {assessment.driftCount}
                  </div>
                  <div className="text-[10px] text-slate-500">Drift</div>
                </div>
                <div className="p-2.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0A0A0A]">
                  <div className="text-base font-bold text-rose-600 dark:text-rose-400">
                    {assessment.criticalCount}
                  </div>
                  <div className="text-[10px] text-slate-500">Kritisch</div>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Prüfer- / Compliance-Notiz (optional)
                </label>
                <textarea
                  rows={3}
                  value={auditorNote}
                  onChange={(e) => setAuditorNote(e.target.value)}
                  placeholder="z. B. Quartals-Audit Q4/2026 · BSI-Grundschutz-Stichprobe durch Betriebsteam..."
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0067C0] dark:focus:border-[#4CC2FF] resize-none"
                />
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  onClick={handleExportAuditReport}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold bg-[#0067C0] hover:bg-[#0055a0] text-white transition-colors whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  SHA-256 Compliance-Bericht (.txt)
                </button>

                <button
                  type="button"
                  onClick={() =>
                    copyText(assessment.remediationScript, 'batch-script', 'Arch-CLI Remediation-Skript')
                  }
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0A0A0A] text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap"
                >
                  <FileCode2 className="w-3.5 h-3.5" />
                  {copiedId === 'batch-script'
                    ? 'Skript kopiert!'
                    : 'Batch-Remediation-Skript kopieren'}
                </button>
              </div>

              {lastExportHash && (
                <div className="p-2.5 rounded-lg border border-emerald-500/25 bg-emerald-500/[0.06] text-[11px] font-mono text-emerald-800 dark:text-emerald-200 break-all">
                  SHA-256: {lastExportHash}
                </div>
              )}

              <div className="pt-2 border-t border-slate-200 dark:border-white/[0.08]">
                <div className="text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1.5 flex items-center gap-1.5">
                  <Terminal className="w-3.5 h-3.5 shrink-0" />
                  <span>Vorschau Batch-Remediation (Arch Linux)</span>
                </div>
                <pre className="p-2.5 rounded-lg bg-slate-950 text-slate-200 text-[10px] font-mono overflow-x-auto max-h-44 leading-relaxed">
                  {assessment.remediationScript}
                </pre>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
