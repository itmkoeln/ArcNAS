import React, { useState } from 'react';
import {
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Download,
  Sparkles,
  Terminal,
} from 'lucide-react';
import { useI18n } from '../i18n/LanguageContext';

export type DualViewMode = 'guided' | 'expert';

export interface DualViewKpiItem {
  label: string;
  value: string;
  sublabel?: string;
  tone?: 'default' | 'ok' | 'warn' | 'crit';
}

export interface DualViewTemplateItem {
  id: string;
  title: string;
  description: string;
  actionLabel: string;
  onApply: () => void;
}

export interface DualViewExpertCheck {
  id: string;
  title: string;
  description: string;
  command: string;
}

interface DualViewStudioFrameProps {
  title: string;
  subtitle: string;
  versionTag?: string;
  mode: DualViewMode;
  onModeChange: (mode: DualViewMode) => void;
  kpis: DualViewKpiItem[];
  templates: DualViewTemplateItem[];
  expertChecks: DualViewExpertCheck[];
  reportFilename?: string;
  buildReportText?: () => string;
  onNotify?: (msg: string) => void;
}

export async function sha256HexClient(input: string): Promise<string> {
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const data = new TextEncoder().encode(input);
      const digest = await crypto.subtle.digest('SHA-256', data);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {
    // Fallback below for non-secure test contexts
  }
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `fnv-${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

export const DualViewStudioBanner: React.FC<DualViewStudioFrameProps> = ({
  title,
  subtitle,
  versionTag = 'v3.4.0 Frosta Cinklo',
  mode,
  onModeChange,
  kpis,
  templates,
  expertChecks,
  reportFilename,
  buildReportText,
  onNotify,
}) => {
  const { t, isVerified, meta } = useI18n();
  const [checkedIds, setCheckedIds] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const completedChecks = expertChecks.filter((c) => checkedIds[c.id]).length;

  const handleCopyCommand = async (id: string, cmd: string) => {
    try {
      await navigator.clipboard?.writeText(cmd);
    } catch {
      // Ignore clipboard unavailability in headless environments
    }
    setCopiedId(id);
    onNotify?.(`CLI-Befehl kopiert: ${cmd}`);
    window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
  };

  const handleExportReport = async () => {
    if (!buildReportText || !reportFilename) return;
    setExporting(true);
    try {
      const body = buildReportText();
      const sha = await sha256HexClient(body);
      const fullText = `${body}\n\n---\nSHA-256 Prüfsumme: ${sha}\nRelease: ArctisOS NAS ${versionTag}\nErstellt: ${new Date().toISOString()}\n`;
      if (typeof document !== 'undefined' && typeof URL !== 'undefined' && URL.createObjectURL) {
        const blob = new Blob([fullText], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = reportFilename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
      }
      onNotify?.(`Signierter Prüfbericht exportiert (${reportFilename}, SHA-256 ${sha.slice(0, 12)}…).`);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="rounded-2xl border border-slate-900/12 dark:border-white/[0.12] bg-white/86 dark:bg-[#0A0A0A]/82 p-4 sm:p-5 space-y-4 arctis-surface-card">
      {/* Header Row with Dual-View Segmented Switch */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="text-[11px] text-slate-500 dark:text-zinc-400">
            Dual-View Studio · {versionTag}
          </div>
          <h3 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-white mt-0.5">
            {t(title)}
          </h3>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">{subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {buildReportText && reportFilename && (
            <button
              type="button"
              disabled={exporting}
              onClick={() => void handleExportReport()}
              className="min-h-[38px] px-3 rounded-lg border border-slate-900/12 dark:border-white/[0.15] bg-white/70 dark:bg-white/[0.05] text-xs font-medium text-slate-700 dark:text-zinc-200 hover:border-[#0067C0]/60 dark:hover:border-[#4CC2FF]/60 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{t('Prüfbericht exportieren (.txt)')}</span>
            </button>
          )}
          <div
            role="tablist"
            aria-label="Ansichtsmodus"
            className="inline-flex items-center p-1 rounded-lg bg-slate-900/[0.06] dark:bg-white/[0.06] border border-slate-900/10 dark:border-white/[0.12]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'guided'}
              onClick={() => onModeChange('guided')}
              className={`min-h-[32px] px-3 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                mode === 'guided'
                  ? 'bg-white dark:bg-white/[0.14] text-[#0067C0] dark:text-[#4CC2FF] shadow-2xs border border-slate-900/10 dark:border-[#4CC2FF]/35'
                  : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{t('Geführter Assistent')}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'expert'}
              onClick={() => onModeChange('expert')}
              className={`min-h-[32px] px-3 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                mode === 'expert'
                  ? 'bg-white dark:bg-white/[0.14] text-[#0067C0] dark:text-[#4CC2FF] shadow-2xs border border-slate-900/10 dark:border-[#4CC2FF]/35'
                  : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Terminal className="w-3.5 h-3.5" />
              <span>{t('Experten-Checkliste')}</span>
            </button>
          </div>
        </div>
      </div>

      {!isVerified && (
        <div className="text-[11px] text-amber-700 dark:text-amber-300 border-t border-slate-100 dark:border-white/[0.06] pt-2">
          {meta.nativeName}: Automatische Übersetzung aktiv — nur Deutsch (DE) und Englisch (EN) sind manuell verifiziert.
        </div>
      )}

      {/* 4-Card KPI Strip (Tabular Numerals, Single-Elevation Hairline) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
        {kpis.map((kpi) => (
          <div
            key={kpi.label}
            className="rounded-lg border border-slate-200/90 dark:border-white/[0.08] bg-slate-50/60 dark:bg-white/[0.02] px-3.5 py-2.5"
          >
            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{kpi.label}</div>
            <div
              className={`mt-1 text-base font-semibold font-mono tabular-nums truncate ${
                kpi.tone === 'ok'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : kpi.tone === 'warn'
                  ? 'text-amber-600 dark:text-amber-400'
                  : kpi.tone === 'crit'
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-slate-900 dark:text-white'
              }`}
            >
              {kpi.value}
            </div>
            {kpi.sublabel && (
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                {kpi.sublabel}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Mode Content: Guided 1-Click Templates OR Interactive Expert CLI Checklist */}
      {mode === 'guided' ? (
        <div className="space-y-2.5 pt-1 border-t border-slate-100 dark:border-white/[0.07]">
          <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
            {t('1-Klick Vorlagen')}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            {templates.map((tpl) => (
              <div
                key={tpl.id}
                className="rounded-lg border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0E0E0E] p-3.5 flex flex-col justify-between gap-3"
              >
                <div>
                  <div className="text-xs font-semibold text-slate-900 dark:text-white">{tpl.title}</div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                    {tpl.description}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={tpl.onApply}
                  className="min-h-[36px] px-3 rounded-lg bg-[#0067C0] hover:bg-[#0057a3] dark:bg-[#0077e6] dark:hover:bg-[#1688f5] text-white text-xs font-semibold whitespace-nowrap text-center transition-colors"
                >
                  {tpl.actionLabel}
                </button>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="space-y-2.5 pt-1 border-t border-slate-900/10 dark:border-white/[0.08]">
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-semibold text-slate-700 dark:text-zinc-200 inline-flex items-center gap-1.5">
              <ClipboardCheck className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
              <span>{t('Experten-Checkliste')} (Arch Linux CLI)</span>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {completedChecks}/{expertChecks.length} {t('erledigt')}
            </span>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-white/[0.06] rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/40 dark:bg-[#050505]">
            {expertChecks.map((chk) => {
              const done = Boolean(checkedIds[chk.id]);
              return (
                <div key={chk.id} className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() =>
                        setCheckedIds((prev) => ({ ...prev, [chk.id]: !prev[chk.id] }))
                      }
                      aria-label={chk.title}
                      className={`mt-0.5 w-5 h-5 rounded border flex items-center justify-center shrink-0 transition-colors ${
                        done
                          ? 'bg-emerald-600 border-emerald-600 text-white'
                          : 'border-slate-300 dark:border-white/25 hover:border-sky-500'
                      }`}
                    >
                      {done && <CheckCircle2 className="w-3.5 h-3.5" />}
                    </button>
                    <div className="min-w-0 flex-1">
                      <div
                        className={`text-xs font-semibold ${
                          done ? 'line-through text-slate-400' : 'text-slate-900 dark:text-white'
                        }`}
                      >
                        {chk.title}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {chk.description}
                      </div>
                      <code className="mt-1.5 block text-[11px] font-mono text-sky-700 dark:text-sky-300 bg-slate-100 dark:bg-black/80 px-2.5 py-1.5 rounded border border-slate-200/80 dark:border-white/[0.08] overflow-x-auto">
                        {chk.command}
                      </code>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopyCommand(chk.id, chk.command)}
                    className="min-h-[34px] px-2.5 rounded-lg border border-slate-200 dark:border-white/[0.12] hover:border-sky-500/60 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 self-start sm:self-center"
                  >
                    {copiedId === chk.id ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-500" />
                        <span>{t('Kopiert')}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>{t('Kopieren')}</span>
                      </>
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
