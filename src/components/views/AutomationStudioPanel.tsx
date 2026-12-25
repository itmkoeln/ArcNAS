import React, { useCallback, useEffect, useState } from 'react';
import {
  Workflow,
  Plus,
  RefreshCw,
  Play,
  Pause,
  Trash2,
  FlaskConical,
  ArrowRight,
  CheckCircle2,
  AlertCircle,
  Clock,
  History,
  X,
} from 'lucide-react';
import {
  AutomationActionType,
  AutomationRuleRecord,
  AutomationStudioStatus,
  AutomationTriggerType,
} from '../../types/nas';
import { fetchLiveAutomationStatus, runLiveAutomationAction } from '../../utils/liveHostClient';
import { DsmQnapWizard, WizardSummaryGrid } from '../DsmQnapWizard';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface AutomationStudioPanelProps {
  token: string | null;
  onNotify?: (message: string) => void;
  initialViewMode?: DualViewMode;
}

const TRIGGER_LABELS: Record<AutomationTriggerType, string> = {
  smart_warn: 'SMART-Warnung erkannt',
  disk_temp_high: 'Laufwerkstemperatur überschreitet Schwelle',
  pool_fill_high: 'Pool-Auslastung überschreitet Schwelle',
  usb_vault_done: 'USB-Vault-Sicherung abgeschlossen',
  backup_failed: 'Backup-Job fehlgeschlagen',
  unknown_device: 'Unbekanntes Gerät im Netzwerk',
  schedule_cron: 'Zeitplan / Wiederkehrend',
};

const ACTION_LABELS: Record<AutomationActionType, string> = {
  drive_led_locate: 'Drive-LED-Locator blinken',
  trigger_dr_replication: 'Peer-DR-Replikation starten',
  send_push: 'Push-Benachrichtigung senden',
  power_profile_eco: 'Eco-Energiesparprofil aktivieren',
  run_ilm_mover: 'Cold-Data-ILM-Regel ausführen',
  webhook_notify: 'HTTPS-Webhook auslösen',
};

const ACTION_TARGET_PLACEHOLDERS: Record<AutomationActionType, string> = {
  drive_led_locate: '/dev/sdb (optional)',
  trigger_dr_replication: 'Job-ID oder leer für alle',
  send_push: 'Nachrichtentext oder Kanal',
  power_profile_eco: 'eco',
  run_ilm_mover: 'ILM-Regel-ID oder leer',
  webhook_notify: 'https://hooks.example.com/arctis',
};

export const AutomationStudioPanel: React.FC<AutomationStudioPanelProps> = ({
  token,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const [status, setStatus] = useState<AutomationStudioStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // 4-Step DSM/QNAP Rule Wizard
  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizardStep, setWizardStep] = useState(0);
  const [ruleName, setRuleName] = useState('SMART-Alarm → LED & DR-Sync');
  const [trigger, setTrigger] = useState<AutomationTriggerType>('smart_warn');
  const [triggerThreshold, setTriggerThreshold] = useState('');
  const [actions, setActions] = useState<Array<{ type: AutomationActionType; target: string }>>([
    { type: 'drive_led_locate', target: '/dev/sdb' },
    { type: 'send_push', target: 'SMART-Warnung auf Laufwerk erkannt' },
  ]);
  const [cooldownMinutes, setCooldownMinutes] = useState(30);
  const [enabled, setEnabled] = useState(true);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchLiveAutomationStatus(token);
      setStatus(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Automations-Studio konnte nicht geladen werden.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const handleAddAction = () => {
    if (actions.length >= 5) return;
    setActions((prev) => [...prev, { type: 'send_push', target: '' }]);
  };

  const handleRemoveAction = (idx: number) => {
    setActions((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleUpdateAction = (
    idx: number,
    patch: Partial<{ type: AutomationActionType; target: string }>
  ) => {
    setActions((prev) => prev.map((a, i) => (i === idx ? { ...a, ...patch } : a)));
  };

  const handleSaveRule = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await runLiveAutomationAction(token, {
        action: 'save-rule',
        name: ruleName.trim(),
        trigger,
        triggerThreshold: triggerThreshold.trim() || undefined,
        actions: actions.map((a) => ({
          type: a.type,
          target: a.target.trim() || undefined,
        })),
        cooldownMinutes,
        enabled,
      });
      setNotice(res.message);
      onNotify?.(res.message);
      setWizardOpen(false);
      setWizardStep(0);
      await loadStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Automations-Regel konnte nicht gespeichert werden.');
    } finally {
      setBusy(false);
    }
  };

  const handleRuleAction = async (
    action: 'test' | 'execute' | 'toggle' | 'delete',
    rule: AutomationRuleRecord
  ) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await runLiveAutomationAction(token, { action, id: rule.id });
      setNotice(res.message);
      onNotify?.(res.message);
      await loadStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Automations-Aktion fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  };

  const totalAutomationRules = status?.rules.length ?? 0;
  const activeAutomationRules = (status?.rules || []).filter((r) => r.enabled).length;
  const totalAutomationRuns = (status?.rules || []).reduce((acc, r) => acc + r.runCount, 0);

  return (
    <div className="space-y-5">
      <DualViewStudioBanner
        title="Automations-Studio & Ereignis-Autopilot"
        subtitle="Ereignisgesteuerte Wenn-Dann-Ketten für SMART-Alarme, Pool-Schwellen, Eco-Umschaltung und DR-Replikation."
        versionTag="v3.7.0 Polusa Alaudo"
        mode={studioMode}
        onModeChange={setStudioMode}
        onNotify={onNotify}
        reportFilename="arctis-automation-studio-report.txt"
        buildReportText={() =>
          [
            'ArctisOS NAS — Automations-Studio Prüfbericht',
            `Regeln gesamt: ${totalAutomationRules} (${activeAutomationRules} aktiv)`,
            `Gesamtauslösungen: ${totalAutomationRuns}`,
            `Protokolleinträge: ${status?.logs.length ?? 0}`,
            ...(status?.rules || []).map(
              (r) => `- ${r.name} [${r.enabled ? 'aktiv' : 'pausiert'}]: WENN ${r.trigger} -> ${r.actions.map((a) => a.type).join(', ')} (Cooldown ${r.cooldownMinutes} min)`
            ),
          ].join('\n')
        }
        kpis={[
          {
            label: 'Automations-Regeln',
            value: `${activeAutomationRules} / ${totalAutomationRules}`,
            sublabel: 'aktiviert',
            tone: activeAutomationRules > 0 ? 'ok' : 'default',
          },
          {
            label: 'Auslösungen gesamt',
            value: String(totalAutomationRuns),
            sublabel: `${status?.logs.length ?? 0} Protokolle`,
          },
          {
            label: 'Standard-Cooldown',
            value: `${cooldownMinutes} min`,
            sublabel: 'Alarm-Sturm-Schutz',
          },
          {
            label: 'Regel-Engine',
            value: error ? 'Prüfen' : 'Bereit',
            sublabel: 'Event-Bus aktiv',
            tone: error ? 'warn' : 'ok',
          },
        ]}
        templates={[
          {
            id: 'tpl-smart-led',
            title: 'SMART-Alarm → LED & Push',
            description: 'Lässt bei SMART-Warnung sofort die Laufwerks-LED blinken und sendet eine Push-Meldung.',
            actionLabel: 'Vorlage öffnen',
            onApply: () => {
              setRuleName('SMART-Alarm → LED & Push');
              setTrigger('smart_warn');
              setTriggerThreshold('Reallocated > 0');
              setActions([
                { type: 'drive_led_locate', target: '/dev/sdb' },
                { type: 'send_push', target: 'SMART-Warnung erkannt' },
              ]);
              setCooldownMinutes(30);
              setWizardStep(0);
              setWizardOpen(true);
            },
          },
          {
            id: 'tpl-pool-ilm',
            title: 'Pool > 85 % → Cold-Data ILM',
            description: 'Startet automatisch den Cold-Data-Mover, sobald ein Speicherpool 85 % Füllstand überschreitet.',
            actionLabel: 'Vorlage öffnen',
            onApply: () => {
              setRuleName('Pool-Füllstand > 85 % → ILM-Mover');
              setTrigger('pool_fill_high');
              setTriggerThreshold('85%');
              setActions([
                { type: 'run_ilm_mover', target: '' },
                { type: 'send_push', target: 'Cold-Data-ILM automatisch gestartet' },
              ]);
              setCooldownMinutes(120);
              setWizardStep(0);
              setWizardOpen(true);
            },
          },
          {
            id: 'tpl-backup-dr',
            title: 'Backup-Fehler → DR & Webhook',
            description: 'Löst bei fehlgeschlagenem Backup-Job einen DR-Sync sowie einen HTTPS-Webhook aus.',
            actionLabel: 'Vorlage öffnen',
            onApply: () => {
              setRuleName('Backup-Fehler → DR-Sync & Webhook');
              setTrigger('backup_failed');
              setTriggerThreshold('Exit != 0');
              setActions([
                { type: 'trigger_dr_replication', target: '' },
                { type: 'webhook_notify', target: 'https://hooks.example.com/arctis' },
              ]);
              setCooldownMinutes(15);
              setWizardStep(0);
              setWizardOpen(true);
            },
          },
        ]}
        expertChecks={[
          {
            id: 'chk-auto-timers',
            title: 'ArctisOS Automations-Timer prüfen',
            description: 'Zeigt alle geplanten Systemd-Timer für Automations- und Hintergrundaufgaben.',
            command: 'systemctl list-timers arctis-* --all',
          },
          {
            id: 'chk-auto-journal',
            title: 'Automations-Daemon-Journal prüfen',
            description: 'Liest die letzten 80 Log-Zeilen des ArctisOS Host-Daemons für Regel-Auslösungen.',
            command: 'journalctl -u arctis-nas.service -n 80 --no-pager',
          },
          {
            id: 'chk-auto-smart',
            title: 'SMART-Health-Baseline verifizieren',
            description: 'Prüft den aktuellen SMART-Gesundheitsstatus als Auslöser-Grundlage.',
            command: 'smartctl -H /dev/sda',
          },
        ]}
      />
      {/* Header */}
      <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-[#0067C0]/10 dark:bg-[#4CC2FF]/12 border border-[#0067C0]/20 dark:border-[#4CC2FF]/25 flex items-center justify-center text-[#0067C0] dark:text-[#4CC2FF]">
            <Workflow className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              Ereignis- &amp; Automations-Studio („Wenn → Dann“-Regeln)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Verknüpft Systemereignisse (SMART, Temperatur, Pool-Füllstand, Backups) automatisch mit Aktionen wie LED-Locator, DR-Sync, ILM oder Webhooks.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={loading || busy}
            onClick={() => void loadStatus()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Aktualisieren
          </button>
          <button
            type="button"
            onClick={() => {
              setWizardStep(0);
              setWizardOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB]"
          >
            <Plus className="w-3.5 h-3.5" />
            Neue Regel erstellen
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-700 dark:text-emerald-300 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Rules List */}
      {(status?.rules.length ?? 0) === 0 ? (
        <div className="p-10 text-center bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl space-y-2">
          <Workflow className="w-8 h-8 text-slate-400 mx-auto" />
          <div className="text-sm font-semibold text-slate-800 dark:text-slate-200">
            Noch keine Automations-Regeln angelegt
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Erstellen Sie eine „Wenn → Dann“-Regel, um bei Hardware-Warnungen, abgeschlossenen Backups oder Speicher-Schwellen automatisch zu reagieren.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {status?.rules.map((rule) => (
            <div
              key={rule.id}
              className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl p-4 space-y-3"
            >
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="space-y-1.5 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-semibold text-slate-900 dark:text-white">
                      {rule.name}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10.5px] font-semibold border ${
                        rule.enabled
                          ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/25'
                          : 'bg-slate-500/12 text-slate-600 dark:text-slate-400 border-slate-500/25'
                      }`}
                    >
                      {rule.enabled ? 'Aktiv' : 'Pausiert'}
                    </span>
                  </div>

                  {/* Visual WHEN -> THEN Flow */}
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/10 text-amber-800 dark:text-amber-300 border border-amber-500/25 font-medium">
                      <span className="text-[10px] font-bold uppercase tracking-wide opacity-75">
                        WENN
                      </span>
                      {TRIGGER_LABELS[rule.trigger]}
                      {rule.triggerThreshold ? ` (${rule.triggerThreshold})` : ''}
                    </span>
                    <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
                    {rule.actions.map((act, i) => (
                      <span
                        key={`${rule.id}-act-${i}`}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#0067C0]/10 dark:bg-[#4CC2FF]/12 text-[#0067C0] dark:text-[#4CC2FF] border border-[#0067C0]/25 dark:border-[#4CC2FF]/25 font-medium"
                      >
                        <span className="text-[10px] font-bold uppercase tracking-wide opacity-75">
                          DANN
                        </span>
                        {ACTION_LABELS[act.type]}
                        {act.target ? (
                          <span className="font-mono text-[11px] opacity-85">[{act.target}]</span>
                        ) : null}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleRuleAction('test', rule)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                  >
                    <FlaskConical className="w-3.5 h-3.5" />
                    Testlauf
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleRuleAction('execute', rule)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e]"
                  >
                    <Play className="w-3.5 h-3.5" />
                    Ausführen
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleRuleAction('toggle', rule)}
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                    title={rule.enabled ? 'Pausieren' : 'Aktivieren'}
                  >
                    {rule.enabled ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleRuleAction('delete', rule)}
                    className="p-1.5 rounded-lg border border-rose-500/25 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
                    title="Regel löschen"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-white/[0.06]">
                <span className="inline-flex items-center gap-1 font-mono">
                  <Clock className="w-3.5 h-3.5" /> Cooldown: {rule.cooldownMinutes} min
                </span>
                <span className="font-mono tabular-nums">Auslösungen: {rule.runCount}</span>
                {rule.lastTriggeredAt && (
                  <span className="font-mono">
                    Zuletzt: {new Date(rule.lastTriggeredAt).toLocaleString('de-DE')}
                  </span>
                )}
                {rule.lastResult && <span className="truncate">{rule.lastResult}</span>}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Execution History Log */}
      <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-white/[0.08] flex items-center gap-2">
          <History className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
          <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
            Ausführungs-Protokoll
          </h4>
        </div>
        {(status?.logs.length ?? 0) === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
            Noch keine Regel-Ausführungen protokolliert.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
            {status?.logs.slice(0, 15).map((log) => (
              <div
                key={log.id}
                className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase border ${
                      log.mode === 'test'
                        ? 'bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/25'
                        : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25'
                    }`}
                  >
                    {log.mode}
                  </span>
                  <span className="font-semibold text-slate-900 dark:text-white truncate">
                    {log.ruleName}
                  </span>
                  <span className="text-slate-500 dark:text-slate-400 truncate">— {log.summary}</span>
                </div>
                <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                  {new Date(log.triggeredAt).toLocaleString('de-DE')}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 4-Step DSM/QNAP Automation Rule Wizard */}
      {wizardOpen && (
        <DsmQnapWizard
          title="Neue Automations-Regel erstellen"
          subtitle="Ereignisgesteuerte „Wenn → Dann“-Kette im Automations-Studio"
          icon={<Workflow className="w-4 h-4" />}
          currentStep={wizardStep}
          onStepChange={setWizardStep}
          onClose={() => setWizardOpen(false)}
          busy={busy}
          submitLabel="Regel aktivieren"
          onSubmit={() => void handleSaveRule()}
          steps={[
            {
              id: 'trigger',
              title: 'Auslöser (WENN)',
              subtitle: 'Regelname und Ereignis festlegen',
              canProceed: ruleName.trim().length >= 2,
              content: (
                <div className="space-y-4 text-xs">
                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                      Regelname
                    </label>
                    <input
                      type="text"
                      value={ruleName}
                      onChange={(e) => setRuleName(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#11141B] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                      Auslösendes Ereignis (WENN)
                    </label>
                    <select
                      value={trigger}
                      onChange={(e) => setTrigger(e.target.value as AutomationTriggerType)}
                      className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#11141B] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white"
                    >
                      {(Object.keys(TRIGGER_LABELS) as AutomationTriggerType[]).map((t) => (
                        <option key={t} value={t}>
                          {TRIGGER_LABELS[t]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                      Schwellenwert / Zeitplan (optional)
                    </label>
                    <input
                      type="text"
                      value={triggerThreshold}
                      onChange={(e) => setTriggerThreshold(e.target.value)}
                      placeholder="z. B. 52°C, 85%, täglich 02:30"
                      className="w-full px-3 py-2 font-mono rounded-lg bg-slate-50 dark:bg-[#11141B] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white"
                    />
                  </div>
                </div>
              ),
            },
            {
              id: 'actions',
              title: 'Aktionen (DANN)',
              subtitle: 'Bis zu 5 Folge-Aktionen verketten',
              canProceed: actions.length > 0,
              content: (
                <div className="space-y-3 text-xs">
                  {actions.map((act, idx) => (
                    <div
                      key={idx}
                      className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/50 dark:bg-[#11141B] space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-700 dark:text-slate-300">
                          Aktion #{idx + 1}
                        </span>
                        {actions.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveAction(idx)}
                            className="p-1 text-slate-400 hover:text-rose-500"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <select
                          value={act.type}
                          onChange={(e) =>
                            handleUpdateAction(idx, {
                              type: e.target.value as AutomationActionType,
                            })
                          }
                          className="px-2.5 py-2 rounded-lg bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white"
                        >
                          {(Object.keys(ACTION_LABELS) as AutomationActionType[]).map((a) => (
                            <option key={a} value={a}>
                              {ACTION_LABELS[a]}
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          value={act.target}
                          onChange={(e) => handleUpdateAction(idx, { target: e.target.value })}
                          placeholder={ACTION_TARGET_PLACEHOLDERS[act.type]}
                          className="px-2.5 py-2 font-mono rounded-lg bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white"
                        />
                      </div>
                    </div>
                  ))}
                  {actions.length < 5 && (
                    <button
                      type="button"
                      onClick={handleAddAction}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-dashed border-slate-300 dark:border-white/[0.18] text-slate-600 dark:text-slate-300 hover:border-[#0067C0] hover:text-[#0067C0]"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Weitere Aktion hinzufügen
                    </button>
                  )}
                </div>
              ),
            },
            {
              id: 'cooldown',
              title: 'Cooldown & Status',
              subtitle: 'Wiederholungs-Sperrzeit gegen Alarm-Stürme',
              canProceed: cooldownMinutes >= 1,
              content: (
                <div className="space-y-4 text-xs">
                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                      Cooldown zwischen zwei Auslösungen (Minuten)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={10080}
                      value={cooldownMinutes}
                      onChange={(e) => setCooldownMinutes(Math.max(1, Number(e.target.value) || 1))}
                      className="w-full px-3 py-2 font-mono rounded-lg bg-slate-50 dark:bg-[#11141B] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white"
                    />
                  </div>
                  <label className="flex items-start gap-3 p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/50 dark:bg-[#11141B] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={enabled}
                      onChange={(e) => setEnabled(e.target.checked)}
                      className="mt-0.5 rounded border-slate-300 text-[#0067C0]"
                    />
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-white">
                        Regel sofort aktivieren
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        Deaktivierte Regeln können weiterhin manuell per Testlauf geprüft werden.
                      </div>
                    </div>
                  </label>
                </div>
              ),
            },
            {
              id: 'summary',
              title: 'Zusammenfassung',
              subtitle: 'Regelkette prüfen und speichern',
              content: (
                <WizardSummaryGrid
                  items={[
                    { label: 'Regelname', value: ruleName.trim() },
                    {
                      label: 'WENN (Auslöser)',
                      value: `${TRIGGER_LABELS[trigger]}${triggerThreshold ? ` (${triggerThreshold})` : ''}`,
                    },
                    {
                      label: 'DANN (Aktionen)',
                      value: actions
                        .map((a) => `${ACTION_LABELS[a.type]}${a.target ? ` [${a.target}]` : ''}`)
                        .join(' → '),
                    },
                    { label: 'Cooldown', value: `${cooldownMinutes} Minuten` },
                    { label: 'Status', value: enabled ? 'Aktiv' : 'Pausiert' },
                  ]}
                />
              ),
            },
          ]}
        />
      )}
    </div>
  );
};
