import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Play,
  Plus,
  RefreshCw,
  Sliders,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import type { NasState } from '../types/nas';
import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import {
  ACTION_LABELS,
  DEFAULT_AUTOMATION_RULES,
  TRIGGER_LABELS,
  buildAutomationRulesAuditReport,
  evaluateRuleDryRun,
  type AutomationRule,
  type RuleActionType,
  type RuleTriggerType,
} from '../utils/automationRulesEngine';
import { appendEvidenceRecord } from '../utils/evidenceVaultStore';
import {
  fetchLiveRuleEngineStatus,
  runLiveEvidenceVaultAction,
  runLiveRuleEngineAction,
  type LiveRuleEngineStatusResponse,
} from '../utils/liveHostClient';

export interface AutomationRulesEngineModalProps {
  open: boolean;
  onClose: () => void;
  state: NasState;
  connectionMode?: string;
  adminToken?: string | null;
  onNotify?: (message: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

export const AutomationRulesEngineModal: React.FC<AutomationRulesEngineModalProps> = ({
  open,
  onClose,
  state,
  connectionMode = 'simulation',
  adminToken = null,
  onNotify,
}) => {
  const [rules, setRules] = useState<AutomationRule[]>(DEFAULT_AUTOMATION_RULES);
  const [newName, setNewName] = useState('');
  const [newTrigger, setNewTrigger] = useState<RuleTriggerType>('pool-usage');
  const [newThreshold, setNewThreshold] = useState<number>(85);
  const [newAction, setNewAction] = useState<RuleActionType>('zfs-snapshot');
  const [liveStatus, setLiveStatus] = useState<LiveRuleEngineStatusResponse | null>(null);
  const [liveBusy, setLiveBusy] = useState(false);

  const evaluations = useMemo(
    () => new Map(rules.map((r) => [r.id, evaluateRuleDryRun(r, state)])),
    [rules, state]
  );

  const loadLive = async () => {
    if (connectionMode !== 'live-host') return;
    setLiveBusy(true);
    try {
      const res = await fetchLiveRuleEngineStatus(adminToken);
      if (res.ok) setLiveStatus(res);
    } catch {
      // fallback
    } finally {
      setLiveBusy(false);
    }
  };

  useEffect(() => {
    if (open && connectionMode === 'live-host') {
      void loadLive();
    }
  }, [open, connectionMode]);

  if (!open) return null;

  const toggleRule = (id: string) => {
    setRules((prev) => prev.map((r) => (r.id === id ? { ...r, enabled: !r.enabled } : r)));
  };

  const handleAddRule = async (e: React.FormEvent) => {
    e.preventDefault();
    const label =
      newName.trim() ||
      `${TRIGGER_LABELS[newTrigger].label} ${newThreshold}${TRIGGER_LABELS[newTrigger].unit} → ${ACTION_LABELS[newAction].label}`;
    const created: AutomationRule = {
      id: `rule-${Date.now().toString(36)}`,
      name: label,
      triggerType: newTrigger,
      threshold: newThreshold,
      actionType: newAction,
      enabled: true,
      cooldownMinutes: 30,
      lastTriggered: null,
    };
    setRules((prev) => [created, ...prev]);
    setNewName('');
    if (connectionMode === 'live-host') {
      setLiveBusy(true);
      try {
        const res = await runLiveRuleEngineAction(adminToken, {
          action: 'save_rule',
          name: label,
          triggerType: newTrigger,
          threshold: newThreshold,
          actionType: newAction,
          enabled: true,
        });
        onNotify?.(String(res.message || `Regel „${label}“ gespeichert.`), 'success');
      } catch (err) {
        onNotify?.(
          err instanceof Error ? err.message : 'Regel-Speicherung erfordert Root-Kontext.',
          'warning'
        );
      } finally {
        setLiveBusy(false);
      }
    } else {
      onNotify?.(`Wenn-Dann-Regel „${label}“ angelegt.`, 'success');
    }
  };

  const handleExecuteRule = async (rule: AutomationRule) => {
    setRules((prev) =>
      prev.map((r) => (r.id === rule.id ? { ...r, lastTriggered: 'Gerade eben' } : r))
    );
    if (connectionMode === 'live-host') {
      setLiveBusy(true);
      try {
        const res = await runLiveRuleEngineAction(adminToken, {
          action: 'execute_rule',
          ruleId: rule.id,
          ruleName: rule.name,
        });
        onNotify?.(String(res.message || `Regel „${rule.name}“ ausgelöst.`), 'success');
      } catch (err) {
        onNotify?.(
          err instanceof Error ? err.message : 'Manuelle Ausführung erfordert Root-Kontext.',
          'warning'
        );
      } finally {
        setLiveBusy(false);
      }
    } else {
      onNotify?.(`Aktion „${ACTION_LABELS[rule.actionType].label}“ protokolliert.`, 'success');
    }
  };

  const handleExportAudit = async () => {
    const report = buildAutomationRulesAuditReport(rules, state);
    appendEvidenceRecord({
      kind: 'rule-engine',
      title: `Wenn-Dann-Regel-Engine (${rules.length} Regeln)`,
      hostname: state.hostname,
      filename: report.filename,
      summary: `${rules.filter((r) => r.enabled).length}/${rules.length} aktiv · Live-Dry-Run geprüft`,
      contentText: report.text,
      source: connectionMode === 'live-host' ? 'live-host' : 'local',
    });
    if (connectionMode === 'live-host') {
      try {
        await runLiveEvidenceVaultAction(adminToken, {
          action: 'record',
          kind: 'rule-engine',
          title: `Wenn-Dann-Regel-Engine (${rules.length} Regeln)`,
          filename: report.filename,
          summary: `${rules.length} Regeln auditiert`,
          contentText: report.text,
          sha256: report.sha256,
        });
      } catch {
        // stored locally
      }
    }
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
    onNotify?.(`SHA-256 Regel-Engine-Bericht (${report.filename}) im Nachweis-Tresor gesichert.`, 'success');
  };

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Wenn-Dann-Regel-Engine für automatische NAS-Aktionen"
      onClick={onClose}
    >
      <div
        className="w-full max-w-6xl max-h-[92vh] bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.12] rounded-2xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#0067C0]/10 dark:bg-[#4CC2FF]/10 border border-[#0067C0]/25 dark:border-[#4CC2FF]/25 flex items-center justify-center shrink-0">
              <Zap className="w-5 h-5 text-[#0067C0] dark:text-[#4CC2FF]" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white tracking-tight truncate">
                Wenn-Dann-Regel-Engine für automatische NAS-Aktionen
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                v{ARCTIS_CURRENT_VERSION} ({ARCTIS_CURRENT_CODENAME}) · {state.hostname} ·{' '}
                {rules.filter((r) => r.enabled).length}/{rules.length} Regeln aktiv
                {liveStatus ? ` · Auslösungen: ${liveStatus.executions.length}` : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {connectionMode === 'live-host' && (
              <button
                type="button"
                onClick={() => void loadLive()}
                disabled={liveBusy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${liveBusy ? 'animate-spin' : ''}`} />
                <span>Live-Sync</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleExportAudit()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#0067C0] hover:bg-[#0055A4] text-white whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>SHA-256 Audit</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Schließen"
              className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Rule Builder */}
          <form
            onSubmit={(e) => void handleAddRule(e)}
            className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02] space-y-3"
          >
            <div className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Sliders className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
              <span>Neue Wenn-Dann-Regel erstellen</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Regelname (optional, wird sonst automatisch generiert)"
                className="md:col-span-4 px-3 py-1.5 rounded-lg text-xs bg-white dark:bg-black border border-slate-300 dark:border-white/[0.15] text-slate-900 dark:text-white"
              />
              <select
                value={newTrigger}
                onChange={(e) => {
                  const t = e.target.value as RuleTriggerType;
                  setNewTrigger(t);
                  setNewThreshold(TRIGGER_LABELS[t].defaultThreshold);
                }}
                className="md:col-span-3 px-2.5 py-1.5 rounded-lg text-xs bg-white dark:bg-black border border-slate-300 dark:border-white/[0.15] text-slate-900 dark:text-white"
              >
                {(Object.keys(TRIGGER_LABELS) as RuleTriggerType[]).map((k) => (
                  <option key={k} value={k}>
                    WENN: {TRIGGER_LABELS[k].label}
                  </option>
                ))}
              </select>
              <input
                type="number"
                value={newThreshold}
                onChange={(e) => setNewThreshold(Number(e.target.value))}
                className="md:col-span-1 px-2.5 py-1.5 rounded-lg text-xs font-mono bg-white dark:bg-black border border-slate-300 dark:border-white/[0.15] text-slate-900 dark:text-white"
              />
              <select
                value={newAction}
                onChange={(e) => setNewAction(e.target.value as RuleActionType)}
                className="md:col-span-3 px-2.5 py-1.5 rounded-lg text-xs bg-white dark:bg-black border border-slate-300 dark:border-white/[0.15] text-slate-900 dark:text-white"
              >
                {(Object.keys(ACTION_LABELS) as RuleActionType[]).map((k) => (
                  <option key={k} value={k}>
                    DANN: {ACTION_LABELS[k].label}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="md:col-span-1 inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#0067C0] hover:bg-[#0055A4] text-white"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Neu</span>
              </button>
            </div>
          </form>

          {/* Active Rules + Live Dry-Run Evaluation */}
          <div className="space-y-2.5">
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Aktive Regeln &amp; Echtzeit-Dry-Run gegen aktuelle Telemetrie</span>
            </div>
            {rules.map((rule) => {
              const ev = evaluations.get(rule.id);
              return (
                <div
                  key={rule.id}
                  className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-white/[0.02] space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <button
                        type="button"
                        onClick={() => toggleRule(rule.id)}
                        className={`px-2 py-0.5 rounded text-[10px] font-mono font-semibold ${
                          rule.enabled
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                            : 'bg-slate-200 dark:bg-white/[0.08] text-slate-500'
                        }`}
                      >
                        {rule.enabled ? 'AKTIV' : 'PAUSIERT'}
                      </button>
                      <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                        {rule.name}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleExecuteRule(rule)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium bg-slate-900 dark:bg-white text-white dark:text-black hover:opacity-90"
                    >
                      <Play className="w-3 h-3" />
                      <span>Testlauf auslösen</span>
                    </button>
                  </div>

                  {ev && (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span
                        className={`inline-flex items-center gap-1 font-medium ${
                          ev.matched
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{ev.explanation}</span>
                      </span>
                      <span className="font-mono text-slate-500 dark:text-slate-400">
                        CLI: {ACTION_LABELS[rule.actionType].cliPreview}
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
