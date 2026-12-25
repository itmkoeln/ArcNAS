import React, { useCallback, useEffect, useState } from 'react';
import { LiveHostPendingCard, useLiveDataState } from '../LiveHostPendingCard';
import {
  Clock,
  Play,
  Plus,
  Power,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Zap,
} from 'lucide-react';
import {
  AutomationRuleItem,
  AutomationStatusResponse,
  fetchLiveEventAutomationStatus,
  runLiveEventAutomationAction,
} from '../../utils/liveHostClient';
import { DualViewStudioBanner, type DualViewMode } from '../DualViewStudioKit';

interface AutomationTimersPanelProps {
  liveConnected?: boolean;
  liveAuthToken?: string | null;
  onAddLog?: (type: 'info' | 'warn' | 'error' | 'success', source: string, msg: string) => void;
  initialViewMode?: DualViewMode;
}

const PREVIEW_AUTOMATION: AutomationStatusResponse = {
  ok: true,
  checkedAt: new Date().toISOString(),
  rules: [
    {
      id: 'rule-nvme-temp-guard',
      name: 'NVMe-Überhitzungsschutz',
      enabled: true,
      triggerType: 'temp_high',
      metricTarget: 'nvme_max_c',
      threshold: 65,
      unit: '°C',
      actionType: 'fan_boost_and_alert',
      actionSummary: 'PWM-Lüfter auf 100 % & Sofort-Warnung',
      cooldownMin: 15,
      lastTriggeredAt: null,
      triggerCount: 0,
    },
    {
      id: 'rule-pool-cap-guard',
      name: 'Pool-Kapazitätswächter',
      enabled: true,
      triggerType: 'pool_usage_high',
      metricTarget: 'pool_used_pct',
      threshold: 85,
      unit: '%',
      actionType: 'prune_snapshots_and_alert',
      actionSummary: 'Alte Snapshots prüfen & Admin-Warnung auslösen',
      cooldownMin: 60,
      lastTriggeredAt: null,
      triggerCount: 1,
    },
    {
      id: 'rule-ups-battery-stop',
      name: 'USV-Batterie-Notstopp',
      enabled: true,
      triggerType: 'ups_on_battery',
      metricTarget: 'ups_battery_pct',
      threshold: 35,
      unit: '%',
      actionType: 'graceful_vm_docker_stop',
      actionSummary: 'KVM-VMs geordnet herunterfahren & Docker pausieren',
      cooldownMin: 30,
      lastTriggeredAt: null,
      triggerCount: 0,
    },
    {
      id: 'rule-smart-fault-alert',
      name: 'SMART- & ECC-Fehler-Sofortalarm',
      enabled: true,
      triggerType: 'smart_error',
      metricTarget: 'smart_errors',
      threshold: 1,
      unit: 'Fehler',
      actionType: 'push_and_incident',
      actionSummary: 'Web-Push & Incident-Eintrag mit Laufwerks-Seriennummer',
      cooldownMin: 30,
      lastTriggeredAt: null,
      triggerCount: 0,
    },
  ],
  timers: [
    {
      unit: 'zfs-scrub-weekly@tank.timer',
      activates: 'zfs-scrub-weekly@tank.service',
      nextRun: 'So 03:00:00',
      lastRun: 'Vor 4 Tagen',
      enabled: true,
      enabledState: 'enabled',
      protected: false,
    },
    {
      unit: 'fstrim.timer',
      activates: 'fstrim.service',
      nextRun: 'Mo 00:00:00',
      lastRun: 'Vor 5 Tagen',
      enabled: true,
      enabledState: 'enabled',
      protected: false,
    },
    {
      unit: 'arctis-health-watchdog.timer',
      activates: 'arctis-health-watchdog.service',
      nextRun: 'In 5 Min.',
      lastRun: 'Vor 10 Min.',
      enabled: true,
      enabledState: 'enabled',
      protected: true,
    },
    {
      unit: 'sanoid.timer',
      activates: 'sanoid.service',
      nextRun: 'In 12 Min.',
      lastRun: 'Vor 3 Min.',
      enabled: true,
      enabledState: 'enabled',
      protected: false,
    },
  ],
};

const TRIGGER_LABELS: Record<AutomationRuleItem['triggerType'], string> = {
  temp_high: 'Temperatur über Schwellenwert',
  pool_usage_high: 'Pool-Auslastung über Limit',
  ups_on_battery: 'USV im Batteriebetrieb unter',
  smart_error: 'SMART-/ECC-Fehler mindestens',
  cpu_load_high: 'CPU-Auslastung dauerhaft über',
};

export const AutomationTimersPanel: React.FC<AutomationTimersPanelProps> = ({
  liveConnected = false,
  liveAuthToken = null,
  onAddLog,
  initialViewMode = 'guided',
}) => {
  const [viewMode, setViewMode] = useState<DualViewMode>(initialViewMode);
  const [data, setData] = useLiveDataState<AutomationStatusResponse>(liveConnected, PREVIEW_AUTOMATION);
  const [subTab, setSubTab] = useState<'rules' | 'timers'>('rules');
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  // Create rule form
  const [showCreate, setShowCreate] = useState(false);
  const [ruleName, setRuleName] = useState('');
  const [triggerType, setTriggerType] = useState<AutomationRuleItem['triggerType']>('temp_high');
  const [threshold, setThreshold] = useState('68');
  const [actionType, setActionType] = useState<AutomationRuleItem['actionType']>('fan_boost_and_alert');
  const [cooldownMin, setCooldownMin] = useState('15');

  const refresh = useCallback(async () => {
    if (!liveConnected) {
      setData(PREVIEW_AUTOMATION);
      return;
    }
    setLoading(true);
    try {
      const res = await fetchLiveEventAutomationStatus(liveAuthToken);
      setData(res);
    } catch (err) {
      setFeedback({ tone: 'err', text: err instanceof Error ? err.message : 'Status konnte nicht geladen werden.' });
    } finally {
      setLoading(false);
    }
  }, [liveConnected, liveAuthToken]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const execAction = async (key: string, payload: Record<string, unknown>, previewUpdater?: () => string) => {
    setBusyId(key);
    setFeedback(null);
    try {
      if (!liveConnected) {
        const msg = previewUpdater ? previewUpdater() : 'Aktion im Vorschaumodus ausgeführt.';
        setFeedback({ tone: 'ok', text: msg });
        onAddLog?.('info', 'Automatisierung', msg);
        return;
      }
      const res = await runLiveEventAutomationAction(liveAuthToken, payload);
      setData(res.status);
      setFeedback({ tone: 'ok', text: res.message });
      onAddLog?.('success', 'Automatisierung', res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Aktion fehlgeschlagen.';
      setFeedback({ tone: 'err', text: msg });
      onAddLog?.('error', 'Automatisierung', msg);
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ruleName.trim()) return;
    const thrNum = Number(threshold) || 70;
    const cdNum = Number(cooldownMin) || 15;
    await execAction(
      'create',
      {
        action: 'create_rule',
        name: ruleName.trim(),
        triggerType,
        threshold: thrNum,
        actionType,
        cooldownMin: cdNum,
      },
      () => {
        const unitMap: Record<string, string> = {
          temp_high: '°C',
          pool_usage_high: '%',
          ups_on_battery: '%',
          smart_error: 'Fehler',
          cpu_load_high: '%',
        };
        const summaryMap: Record<string, string> = {
          fan_boost_and_alert: 'PWM-Lüfter auf 100 % & Sofort-Warnung',
          prune_snapshots_and_alert: 'Alte Snapshots prüfen & Admin-Warnung auslösen',
          graceful_vm_docker_stop: 'KVM-VMs geordnet herunterfahren & Docker pausieren',
          push_and_incident: 'Web-Push & Incident-Eintrag auslösen',
          webhook_notify: 'Webhook-Benachrichtigung senden',
        };
        const created: AutomationRuleItem = {
          id: `rule-${Date.now().toString(36)}`,
          name: ruleName.trim(),
          enabled: true,
          triggerType,
          metricTarget: triggerType,
          threshold: thrNum,
          unit: unitMap[triggerType] || '',
          actionType,
          actionSummary: summaryMap[actionType] || actionType,
          cooldownMin: cdNum,
          lastTriggeredAt: null,
          triggerCount: 0,
        };
        setData((prev) => ({ ...prev, rules: [created, ...prev.rules] }));
        return `Automatisierungsregel „${created.name}“ erstellt (Vorschau).`;
      }
    );
    setRuleName('');
    setShowCreate(false);
  };

  if (!data) {
    return (
      <LiveHostPendingCard
        loading={loading}
        onRetry={() => void refresh()}
      />
    );
  }

  const activeRulesCount = data.rules.filter((r) => r.enabled).length;
  const activeTimersCount = data.timers.filter((t) => t.enabled).length;

  return (
    <div className="space-y-5">
      <DualViewStudioBanner
        title="Wenn-Dann-Automatisierung & Systemd-Timer Studio"
        subtitle="Ereignisgesteuerte Schutzregeln (Thermik, Pool-Limit, USV, SMART) & zentrale systemd-Timer-Steuerung"
        versionTag="v3.10.0 Norda Tetrao"
        mode={viewMode}
        onModeChange={setViewMode}
        kpis={[
          {
            label: 'Aktive Regeln',
            value: `${activeRulesCount}/${data.rules.length}`,
            sublabel: 'Event-Engine',
            tone: activeRulesCount > 0 ? 'ok' : 'warn',
          },
          {
            label: 'Aktive Timer',
            value: `${activeTimersCount}/${data.timers.length}`,
            sublabel: 'systemd-timers',
            tone: 'ok',
          },
          {
            label: 'Geschützte Units',
            value: String(data.timers.filter((t) => t.protected).length),
            sublabel: 'Watchdog aktiv',
          },
          {
            label: 'Auslösungen',
            value: String(data.rules.reduce((sum, r) => sum + r.triggerCount, 0)),
            sublabel: liveConnected ? 'Live-Host' : 'Vorschau',
          },
        ]}
        templates={[
          {
            id: 'tpl-auto-thermal',
            title: 'NVMe-Überhitzungsregel anlegen',
            description: 'Öffnet den Regel-Assistenten mit 65 °C Lüfter-Boost-Vorlage.',
            actionLabel: 'Regel vorbereiten',
            onApply: () => {
              setSubTab('rules');
              setShowCreate(true);
              setRuleName('NVMe-Notkühlung 65°C');
              setTriggerType('temp_high');
              setThreshold('65');
              setActionType('fan_boost_and_alert');
            },
          },
          {
            id: 'tpl-auto-timers',
            title: 'Alle Systemd-Timer prüfen',
            description: 'Wechselt in die Timer-Übersicht (ZFS-Scrub, fstrim, Sanoid, Watchdog).',
            actionLabel: 'Timer öffnen',
            onApply: () => {
              setSubTab('timers');
              onAddLog?.('info', 'Automatisierung', 'Systemd-Timer-Ansicht geöffnet.');
            },
          },
          {
            id: 'tpl-auto-refresh',
            title: 'Regelwerk & Timer synchronisieren',
            description: 'Lädt aktuelle Auslösezähler und nächste Ausführungszeiten frisch.',
            actionLabel: 'Aktualisieren',
            onApply: () => void refresh(),
          },
        ]}
        expertChecks={[
          {
            id: 'cli-auto-timers',
            title: 'Alle aktiven Systemd-Timer mit nächstem Lauf anzeigen',
            description: 'Listet Scrub-, Trim-, Snapshot- und Health-Watchdog-Timer.',
            command: 'systemctl list-timers --all --no-pager',
          },
          {
            id: 'cli-auto-watchdog',
            title: 'ArctisOS Health-Watchdog-Log der letzten 24 Stunden',
            description: 'Zeigt automatisch ausgelöste Schutzmaßnahmen im Journal.',
            command: 'journalctl -u arctis-health-watchdog.service --since "24 hours ago" --no-pager | tail -n 30',
          },
          {
            id: 'cli-auto-sanoid',
            title: 'Sanoid/fstrim-Timer-Status verifizieren',
            description: 'Prüft, dass Snapshot- und SSD-Trim-Wartung fehlerfrei laufen.',
            command: 'systemctl is-active sanoid.timer fstrim.timer 2>/dev/null || true',
          },
        ]}
        reportFilename="arctisos-automation-timers-audit.txt"
        buildReportText={() =>
          [
            'ArctisOS v3.10.0 Norda Tetrao — Event Automation & Systemd Timers Audit',
            `Regeln aktiv: ${activeRulesCount}/${data.rules.length} | Timer aktiv: ${activeTimersCount}/${data.timers.length}`,
            ...data.timers.map((t) => `- ${t.unit} [${t.enabledState}] nächster Lauf: ${t.nextRun}`),
          ].join('\n')
        }
        onNotify={(msg) => onAddLog?.('info', 'Automatisierung', msg)}
      />
      {/* Header Bar */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Zap className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Wenn-Dann-Automatisierung &amp; Systemd-Timer-Zentrale
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
            {activeRulesCount}/{data.rules.length} Ereignis-Regeln aktiv · {activeTimersCount}/{data.timers.length} systemd-Timer aktiv
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#141414]">
            <button
              type="button"
              onClick={() => setSubTab('rules')}
              className={`px-3 py-1.5 rounded-md font-medium transition-colors ${
                subTab === 'rules'
                  ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Event-Regeln ({data.rules.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('timers')}
              className={`px-3 py-1.5 rounded-md font-medium transition-colors ${
                subTab === 'timers'
                  ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              systemd-Timer ({data.timers.length})
            </button>
          </div>
          {subTab === 'rules' && (
            <button
              type="button"
              onClick={() => setShowCreate((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0067C0] dark:bg-[#0078D4] text-white font-semibold whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Neue Regel
            </button>
          )}
          <button
            type="button"
            disabled={loading}
            onClick={() => void refresh()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Aktualisieren
          </button>
        </div>
      </section>

      {feedback && (
        <div
          className={`px-4 py-2.5 rounded-lg border text-xs ${
            feedback.tone === 'ok'
              ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
              : 'border-rose-500/35 bg-rose-500/10 text-rose-800 dark:text-rose-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {subTab === 'rules' && showCreate && (
        <form
          onSubmit={handleCreateRule}
          className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.12] rounded-xl p-5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3 text-xs"
        >
          <div className="lg:col-span-2">
            <label className="block text-slate-500 dark:text-slate-400 mb-1">Regelname</label>
            <input
              type="text"
              required
              value={ruleName}
              onChange={(e) => setRuleName(e.target.value)}
              placeholder="z. B. Sommer-Lüfterschutz ab 68 °C"
              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label className="block text-slate-500 dark:text-slate-400 mb-1">Wenn (Auslöser)</label>
            <select
              value={triggerType}
              onChange={(e) => setTriggerType(e.target.value as AutomationRuleItem['triggerType'])}
              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] text-slate-900 dark:text-white"
            >
              <option value="temp_high">Temperatur &gt; (°C)</option>
              <option value="pool_usage_high">Pool-Belegung &gt; (%)</option>
              <option value="ups_on_battery">USV-Akku &lt; (%)</option>
              <option value="smart_error">SMART-/ECC-Fehler ≥</option>
              <option value="cpu_load_high">CPU-Last &gt; (%)</option>
            </select>
          </div>
          <div>
            <label className="block text-slate-500 dark:text-slate-400 mb-1">Schwellenwert</label>
            <input
              type="number"
              min={1}
              max={1000}
              value={threshold}
              onChange={(e) => setThreshold(e.target.value)}
              className="w-full px-3 py-2 font-mono rounded-lg bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label className="block text-slate-500 dark:text-slate-400 mb-1">Sperrzeit (Min.)</label>
            <input
              type="number"
              min={1}
              max={1440}
              value={cooldownMin}
              onChange={(e) => setCooldownMin(e.target.value)}
              className="w-full px-3 py-2 font-mono rounded-lg bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] text-slate-900 dark:text-white"
            />
          </div>
          <div className="lg:col-span-4">
            <label className="block text-slate-500 dark:text-slate-400 mb-1">Dann (Aktion)</label>
            <select
              value={actionType}
              onChange={(e) => setActionType(e.target.value as AutomationRuleItem['actionType'])}
              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] text-slate-900 dark:text-white"
            >
              <option value="fan_boost_and_alert">PWM-Lüfter auf 100 % &amp; Sofort-Warnung</option>
              <option value="prune_snapshots_and_alert">Alte Snapshots prüfen &amp; Admin-Warnung</option>
              <option value="graceful_vm_docker_stop">KVM-VMs geordnet herunterfahren &amp; Docker pausieren</option>
              <option value="push_and_incident">Web-Push &amp; Incident-Eintrag auslösen</option>
              <option value="webhook_notify">Webhook-Benachrichtigung senden</option>
            </select>
          </div>
          <div className="flex items-end justify-end gap-2">
            <button
              type="submit"
              disabled={busyId === 'create'}
              className="w-full px-4 py-2 rounded-lg bg-[#0067C0] dark:bg-[#0078D4] text-white font-semibold"
            >
              Regel speichern
            </button>
          </div>
        </form>
      )}

      {subTab === 'rules' && (
        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl divide-y divide-slate-100 dark:divide-white/[0.07]">
          {data.rules.map((rule) => (
            <div
              key={rule.id}
              className="p-4 flex flex-wrap items-center justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-white/[0.02]"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="font-semibold text-slate-900 dark:text-white">{rule.name}</span>
                  <span className="text-slate-300 dark:text-slate-700">·</span>
                  <span
                    className={`text-xs font-medium ${
                      rule.enabled ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'
                    }`}
                  >
                    {rule.enabled ? 'Aktiv' : 'Pausiert'}
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 font-mono tabular-nums">
                  WENN {TRIGGER_LABELS[rule.triggerType]} {rule.threshold} {rule.unit} → DANN {rule.actionSummary}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  Sperrzeit {rule.cooldownMin} Min. · Auslösungen: {rule.triggerCount}
                  {rule.lastTriggeredAt
                    ? ` · Zuletzt ${new Date(rule.lastTriggeredAt).toLocaleTimeString('de-DE')}`
                    : ' · Noch nicht ausgelöst'}
                </p>
              </div>

              <div className="flex items-center gap-2 text-xs shrink-0">
                <button
                  type="button"
                  disabled={busyId === `test-${rule.id}`}
                  onClick={() =>
                    void execAction(
                      `test-${rule.id}`,
                      { action: 'test_rule', id: rule.id },
                      () => {
                        setData((prev) => ({
                          ...prev,
                          rules: prev.rules.map((r) =>
                            r.id === rule.id
                              ? { ...r, triggerCount: r.triggerCount + 1, lastTriggeredAt: new Date().toISOString() }
                              : r
                          ),
                        }));
                        return `Dry-Run für „${rule.name}“ erfolgreich protokolliert.`;
                      }
                    )
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
                >
                  <Play className="w-3 h-3" />
                  Testen
                </button>
                <button
                  type="button"
                  disabled={busyId === `toggle-${rule.id}`}
                  onClick={() =>
                    void execAction(
                      `toggle-${rule.id}`,
                      { action: 'toggle_rule', id: rule.id },
                      () => {
                        setData((prev) => ({
                          ...prev,
                          rules: prev.rules.map((r) => (r.id === rule.id ? { ...r, enabled: !r.enabled } : r)),
                        }));
                        return `Regel „${rule.name}“ umgeschaltet.`;
                      }
                    )
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
                >
                  <Power className="w-3 h-3" />
                  {rule.enabled ? 'Pausieren' : 'Aktivieren'}
                </button>
                <button
                  type="button"
                  disabled={busyId === `del-${rule.id}`}
                  onClick={() =>
                    void execAction(
                      `del-${rule.id}`,
                      { action: 'delete_rule', id: rule.id },
                      () => {
                        setData((prev) => ({ ...prev, rules: prev.rules.filter((r) => r.id !== rule.id) }));
                        return `Regel „${rule.name}“ entfernt.`;
                      }
                    )
                  }
                  title="Regel löschen"
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-white/[0.14] text-slate-500 hover:text-rose-600 dark:hover:text-rose-400"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </section>
      )}

      {subTab === 'timers' && (
        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-[#050505] text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-white/[0.08]">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Timer-Unit</th>
                  <th className="py-2.5 px-4 font-medium">Nächster Lauf</th>
                  <th className="py-2.5 px-4 font-medium">Letzter Lauf</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                  <th className="py-2.5 px-4 font-medium text-right">Steuerung</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/[0.07] font-mono tabular-nums">
                {data.timers.map((tm) => (
                  <tr key={tm.unit} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02]">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                        {tm.unit}
                      </div>
                      <div className="text-[11px] text-slate-500">{tm.activates}</div>
                    </td>
                    <td className="py-3 px-4 text-slate-700 dark:text-slate-300">{tm.nextRun}</td>
                    <td className="py-3 px-4 text-slate-500 dark:text-slate-400">{tm.lastRun}</td>
                    <td className="py-3 px-4">
                      <span
                        className={
                          tm.enabled
                            ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                            : 'text-slate-400'
                        }
                      >
                        {tm.enabledState}
                      </span>
                      {tm.protected && (
                        <span className="ml-2 inline-flex items-center gap-0.5 text-[10px] font-sans text-amber-600 dark:text-amber-400">
                          <ShieldCheck className="w-3 h-3" />
                          Geschützt
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-sans">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busyId === `start-${tm.unit}`}
                          onClick={() =>
                            void execAction(
                              `start-${tm.unit}`,
                              { action: 'timer_action', unit: tm.unit, timerOp: 'start' },
                              () => `Timer-Service ${tm.activates} sofort angestoßen (Vorschau).`
                            )
                          }
                          className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
                        >
                          Jetzt starten
                        </button>
                        <button
                          type="button"
                          disabled={tm.protected || busyId === `en-${tm.unit}`}
                          onClick={() =>
                            void execAction(
                              `en-${tm.unit}`,
                              { action: 'timer_action', unit: tm.unit, timerOp: tm.enabled ? 'disable' : 'enable' },
                              () => {
                                setData((prev) => ({
                                  ...prev,
                                  timers: prev.timers.map((x) =>
                                    x.unit === tm.unit
                                      ? { ...x, enabled: !x.enabled, enabledState: !x.enabled ? 'enabled' : 'disabled' }
                                      : x
                                  ),
                                }));
                                return `Timer ${tm.unit} ${tm.enabled ? 'deaktiviert' : 'aktiviert'} (Vorschau).`;
                              }
                            )
                          }
                          className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] disabled:opacity-40"
                        >
                          {tm.enabled ? 'Deaktivieren' : 'Aktivieren'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
};
