import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { LiveHostPendingCard, useLiveDataState } from './LiveHostPendingCard';
import {
  AlertTriangle,
  Bell,
  BellOff,
  CheckCheck,
  CheckCircle2,
  Clock,
  Info,
  Moon,
  RefreshCw,
  Save,
  Send,
  ShieldAlert,
  SlidersHorizontal,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  AlertRulesConfig,
  AlertWebhookFormat,
  InboxStatusResponse,
  fetchLiveAlertRules,
  fetchLiveInboxStatus,
  runLiveInboxAction,
  saveLiveAlertRules,
  sendLiveAlertTest,
} from '../utils/liveHostClient';
import { NavSectionId } from '../types/nas';
import {
  ALERT_SOURCE_META,
  ALERT_SOURCE_ORDER,
  AlertMuteState,
  AlertSeverity,
  AlertSourceCategory,
  SNOOZE_PRESETS,
  UnifiedAlertItem,
  computeMuteUntil,
  formatHour,
  formatMuteRemaining,
  isAlertSuppressed,
  isMuteActive,
  isWithinQuietHours,
  loadAlertMuteState,
  mapCategoryToAlertSource,
  saveAlertMuteState,
} from '../utils/alertCenterStore';

interface NotificationInboxModalProps {
  open: boolean;
  onClose: () => void;
  liveConnected?: boolean;
  liveAuthToken?: string | null;
  onNavigate?: (section: NavSectionId, subTab?: string | null) => void;
  onUnreadCountChange?: (count: number) => void;
  /** Live NAS state alerts merged seamlessly into the unified center */
  stateAlerts?: UnifiedAlertItem[];
  /** Controlled mute/quiet-hours state synced with Top-Bar popover */
  muteState?: AlertMuteState;
  onMuteStateChange?: (next: AlertMuteState) => void;
  /** Optional initial tab when launched via deep-link or snooze button */
  initialTab?: 'inbox' | 'mute' | 'rules';
}

const DEFAULT_RULES: AlertRulesConfig = {
  enabled: true,
  cpuWarnPct: 88,
  ramWarnPct: 90,
  nvmeWarnC: 68,
  poolWarnPct: 85,
  alertOnJobFailed: true,
  cooldownMinutes: 15,
  channels: {
    webPush: true,
    webhookEnabled: false,
    webhookUrl: '',
    webhookFormat: 'generic',
  },
  updatedAt: null,
};

const PREVIEW_INBOX: InboxStatusResponse = {
  ok: true,
  checkedAt: new Date().toISOString(),
  unreadCount: 2,
  items: [
    {
      id: 'prev-docker-immich',
      severity: 'info',
      category: 'Docker',
      title: 'Container-Update verfügbar: immich-server',
      detail: 'Neues Release-Image erkannt. 1-Klick-Update mit automatischem Rollback-Punkt bereit.',
      targetSection: 'docker',
      targetSubTab: 'update-guard',
      createdAt: '2026-12-23T04:10:00Z',
      acknowledged: false,
    },
    {
      id: 'prev-backup-321',
      severity: 'warn',
      category: 'Backup',
      title: '3-2-1-Hinweis: Dataset tank/vms ohne Offsite-Ziel',
      detail: 'Lokale Snapshots aktiv, aber noch kein Offsite-/Cloud-Replikationsziel hinterlegt.',
      targetSection: 'backups',
      targetSubTab: 'drills',
      createdAt: '2026-12-23T03:15:00Z',
      acknowledged: false,
    },
    {
      id: 'prev-drill-ok',
      severity: 'info',
      category: 'Backup',
      title: 'Restore-Stichprobe bestanden (tank/daten)',
      detail: 'Stichprobendatei erfolgreich in Sandbox wiederhergestellt und per SHA-256 verifiziert.',
      targetSection: 'backups',
      targetSubTab: 'drills',
      createdAt: '2026-12-23T02:40:00Z',
      acknowledged: true,
    },
  ],
};

export const NotificationInboxModal: React.FC<NotificationInboxModalProps> = ({
  open,
  onClose,
  liveConnected = false,
  liveAuthToken = null,
  onNavigate,
  onUnreadCountChange,
  stateAlerts = [],
  muteState: controlledMuteState,
  onMuteStateChange,
  initialTab = 'inbox',
}) => {
  const [data, setData] = useLiveDataState<InboxStatusResponse>(liveConnected, PREVIEW_INBOX);
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<'inbox' | 'mute' | 'rules'>(initialTab);
  const [statusFilter, setStatusFilter] = useState<'all' | 'unread'>('all');
  const [severityFilter, setSeverityFilter] = useState<'all' | 'critical' | 'warn' | 'info'>('all');
  const [sourceFilter, setSourceFilter] = useState<'all' | AlertSourceCategory>('all');
  const [showSuppressed, setShowSuppressed] = useState(true);

  const [internalMuteState, setInternalMuteState] = useState<AlertMuteState>(() =>
    loadAlertMuteState()
  );
  const muteState = controlledMuteState ?? internalMuteState;

  const updateMuteState = useCallback(
    (updater: (prev: AlertMuteState) => AlertMuteState) => {
      const next = updater(muteState);
      if (onMuteStateChange) {
        onMuteStateChange(next);
      } else {
        setInternalMuteState(next);
        saveAlertMuteState(next);
      }
    },
    [muteState, onMuteStateChange]
  );

  useEffect(() => {
    if (open) {
      setActiveTab(initialTab);
    }
  }, [open, initialTab]);

  // Alerting Rules & Webhook State
  const [rules, setRules] = useState<AlertRulesConfig>(DEFAULT_RULES);
  const [rulesLoading, setRulesLoading] = useState(false);
  const [rulesSaving, setRulesSaving] = useState(false);
  const [testSending, setTestSending] = useState(false);
  const [rulesFeedback, setRulesFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(
    null
  );

  const refresh = useCallback(async () => {
    if (!liveConnected) {
      onUnreadCountChange?.((data?.items || []).filter((i) => !i.acknowledged).length);
      return;
    }
    setLoading(true);
    try {
      const res = await fetchLiveInboxStatus(liveAuthToken);
      setData(res);
      onUnreadCountChange?.(res.unreadCount);
    } catch {
      // keep existing items silently
    } finally {
      setLoading(false);
    }
  }, [liveConnected, liveAuthToken, onUnreadCountChange, data]);

  const loadRules = useCallback(async () => {
    if (!liveConnected || !liveAuthToken) return;
    setRulesLoading(true);
    try {
      const res = await fetchLiveAlertRules(liveAuthToken);
      if (res?.rules) setRules(res.rules);
    } catch {
      // Keep defaults if not authenticated yet
    } finally {
      setRulesLoading(false);
    }
  }, [liveConnected, liveAuthToken]);

  useEffect(() => {
    if (open) {
      void refresh();
      if (activeTab === 'rules') void loadRules();
    }
  }, [open, activeTab, refresh, loadRules]);

  const act = async (
    payload: Record<string, unknown>,
    localUpdater: (prev: InboxStatusResponse) => InboxStatusResponse
  ) => {
    if (!liveConnected) {
      setData((prev) => {
        const next = localUpdater(prev);
        const unread = next.items.filter((i) => !i.acknowledged).length;
        onUnreadCountChange?.(unread);
        return { ...next, unreadCount: unread };
      });
      return;
    }
    try {
      const res = await runLiveInboxAction(liveAuthToken, payload);
      setData(res.status);
      onUnreadCountChange?.(res.status.unreadCount);
    } catch {
      // ignore transient
    }
  };

  const handleSaveRules = async () => {
    setRulesFeedback(null);
    if (!liveConnected) {
      setRulesFeedback({ kind: 'ok', text: 'Alerting-Schwellwerte in der Vorschau übernommen.' });
      return;
    }
    setRulesSaving(true);
    try {
      const res = await saveLiveAlertRules(liveAuthToken, rules);
      if (res.rules) setRules(res.rules);
      setRulesFeedback({ kind: 'ok', text: res.message || 'Alerting-Regeln gespeichert.' });
    } catch (err) {
      setRulesFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Speichern fehlgeschlagen.',
      });
    } finally {
      setRulesSaving(false);
    }
  };

  const handleSendTestAlert = async () => {
    setRulesFeedback(null);
    if (!liveConnected) {
      setRulesFeedback({
        kind: 'ok',
        text: 'Vorschau: Test-Alarm simuliert (im Live-Betrieb wird ein echter Vorfall + Push/Webhook ausgelöst).',
      });
      return;
    }
    setTestSending(true);
    try {
      const res = await sendLiveAlertTest(liveAuthToken);
      setRulesFeedback({
        kind: res.webhook?.attempted && !res.webhook?.delivered ? 'err' : 'ok',
        text: res.message,
      });
      void refresh();
    } catch (err) {
      setRulesFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Test-Alarm fehlgeschlagen.',
      });
    } finally {
      setTestSending(false);
    }
  };

  // Merge Daemon Inbox items + Live NAS State alerts into one unified feed
  const unifiedItems = useMemo<UnifiedAlertItem[]>(() => {
    const ackSet = new Set(muteState.acknowledgedIds);
    const fromInbox: UnifiedAlertItem[] = (data?.items || []).map((item) => ({
      id: item.id,
      source: mapCategoryToAlertSource(item.category, item.targetSection || undefined),
      severity: (item.severity === 'critical' || item.severity === 'warn'
        ? item.severity
        : 'info') as AlertSeverity,
      title: item.title,
      detail: item.detail,
      timestamp: item.createdAt,
      targetSection: (item.targetSection as NavSectionId) || 'dashboard',
      targetSubTab: item.targetSubTab || null,
      acknowledged: Boolean(item.acknowledged || ackSet.has(item.id)),
      origin: 'inbox',
    }));

    const fromState: UnifiedAlertItem[] = stateAlerts.map((item) => ({
      ...item,
      acknowledged: Boolean(item.acknowledged || ackSet.has(item.id)),
    }));

    const severityWeight: Record<AlertSeverity, number> = {
      critical: 0,
      warn: 1,
      info: 2,
      ok: 3,
    };

    return [...fromState, ...fromInbox].sort((a, b) => {
      if (Boolean(a.acknowledged) !== Boolean(b.acknowledged)) {
        return a.acknowledged ? 1 : -1;
      }
      return severityWeight[a.severity] - severityWeight[b.severity];
    });
  }, [data, stateAlerts, muteState.acknowledgedIds]);

  const nowDate = new Date();
  const globalMuted = isMuteActive(muteState.globalMuteUntil, nowDate.getTime());
  const quietActive = isWithinQuietHours(muteState.quietHours, nowDate);
  const mutedSourceCount = ALERT_SOURCE_ORDER.filter((src) =>
    isMuteActive(muteState.mutedSources[src], nowDate.getTime())
  ).length;

  const activeOpenCount = useMemo(
    () =>
      unifiedItems.filter(
        (i) => !i.acknowledged && !isAlertSuppressed(i, muteState, nowDate).suppressed
      ).length,
    [unifiedItems, muteState]
  );

  const suppressedCount = useMemo(
    () => unifiedItems.filter((i) => isAlertSuppressed(i, muteState, nowDate).suppressed).length,
    [unifiedItems, muteState]
  );

  const visibleItems = useMemo(() => {
    return unifiedItems.filter((item) => {
      if (statusFilter === 'unread' && item.acknowledged) return false;
      if (severityFilter === 'critical' && item.severity !== 'critical') return false;
      if (severityFilter === 'warn' && item.severity !== 'warn') return false;
      if (severityFilter === 'info' && item.severity !== 'info' && item.severity !== 'ok') {
        return false;
      }
      if (sourceFilter !== 'all' && item.source !== sourceFilter) return false;
      if (!showSuppressed && isAlertSuppressed(item, muteState, nowDate).suppressed) return false;
      return true;
    });
  }, [unifiedItems, statusFilter, severityFilter, sourceFilter, showSuppressed, muteState]);

  const handleAcknowledgeItem = (item: UnifiedAlertItem) => {
    if (item.origin === 'inbox') {
      void act({ action: 'acknowledge', id: item.id }, (prev) => ({
        ...prev,
        items: prev.items.map((x) => (x.id === item.id ? { ...x, acknowledged: true } : x)),
      }));
    }
    updateMuteState((prev) => ({
      ...prev,
      acknowledgedIds: prev.acknowledgedIds.includes(item.id)
        ? prev.acknowledgedIds
        : [...prev.acknowledgedIds, item.id],
    }));
  };

  const handleAcknowledgeAll = () => {
    void act({ action: 'acknowledge_all' }, (prev) => ({
      ...prev,
      items: prev.items.map((i) => ({ ...i, acknowledged: true })),
    }));
    updateMuteState((prev) => ({
      ...prev,
      acknowledgedIds: Array.from(
        new Set([...prev.acknowledgedIds, ...unifiedItems.map((i) => i.id)])
      ),
    }));
  };

  const handleClearAcknowledged = () => {
    void act({ action: 'clear_acknowledged' }, (prev) => ({
      ...prev,
      items: prev.items.filter((i) => !i.acknowledged),
    }));
    updateMuteState((prev) => ({
      ...prev,
      acknowledgedIds: [],
    }));
  };

  const handleMuteSource = (source: AlertSourceCategory, durationMs: number | null) => {
    updateMuteState((prev) => {
      const nextMuted = { ...prev.mutedSources };
      if (durationMs === null) {
        delete nextMuted[source];
      } else {
        nextMuted[source] = computeMuteUntil(durationMs);
      }
      return { ...prev, mutedSources: nextMuted };
    });
  };

  const handleGlobalMute = (durationMs: number | null) => {
    updateMuteState((prev) => ({
      ...prev,
      globalMuteUntil: durationMs === null ? null : computeMuteUntil(durationMs),
    }));
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[90] bg-black/65 flex items-start justify-end p-4 sm:p-6"
      role="dialog"
      aria-label="Einheitliches Benachrichtigungs- und Alarm-Center"
    >
      <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.12] rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 dark:border-white/[0.08] flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white inline-flex items-center gap-2">
              {globalMuted || quietActive ? (
                <BellOff className="w-4 h-4 text-amber-500" />
              ) : (
                <Bell className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              )}
              Benachrichtigungs- &amp; Alarm-Center
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
              {activeOpenCount} aktiv · {unifiedItems.length} gesamt
              {suppressedCount > 0 ? ` · ${suppressedCount} stummgeschaltet` : ''}
              {globalMuted ? ` · Wartungs-Stummschaltung (${formatMuteRemaining(muteState.globalMuteUntil)})` : ''}
              {quietActive ? ` · Ruhezeit ${formatHour(muteState.quietHours.startHour)}–${formatHour(muteState.quietHours.endHour)}` : ''}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                void refresh();
                if (activeTab === 'rules') void loadRules();
              }}
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
              title="Aktualisieren"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading || rulesLoading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
              title="Schließen"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="px-5 py-2 border-b border-slate-100 dark:border-white/[0.08] flex flex-wrap items-center gap-1 bg-slate-50/70 dark:bg-white/[0.02]">
          <button
            type="button"
            onClick={() => setActiveTab('inbox')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
              activeTab === 'inbox'
                ? 'bg-white dark:bg-[#141414] text-slate-950 dark:text-white border border-slate-200 dark:border-white/[0.12]'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Bell className="w-3.5 h-3.5" />
            Alarm-Feed ({activeOpenCount})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('mute')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
              activeTab === 'mute'
                ? 'bg-white dark:bg-[#141414] text-slate-950 dark:text-white border border-slate-200 dark:border-white/[0.12]'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <BellOff className="w-3.5 h-3.5" />
            Stummschaltung &amp; Ruhezeiten
            {(globalMuted || mutedSourceCount > 0 || muteState.quietHours.enabled) && (
              <span className="font-mono text-[10px] text-amber-600 dark:text-amber-400">
                · aktiv
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('rules')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
              activeTab === 'rules'
                ? 'bg-white dark:bg-[#141414] text-slate-950 dark:text-white border border-slate-200 dark:border-white/[0.12]'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Schwellwerte &amp; Webhooks
          </button>
        </div>

        {/* Active Global Mute / Quiet Hours Banner */}
        {(globalMuted || quietActive) && activeTab === 'inbox' && (
          <div className="px-5 py-2.5 bg-amber-500/[0.08] border-b border-amber-500/20 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300">
              {globalMuted ? <VolumeX className="w-3.5 h-3.5 shrink-0" /> : <Moon className="w-3.5 h-3.5 shrink-0" />}
              <span>
                {globalMuted
                  ? `Globale Stummschaltung aktiv (${formatMuteRemaining(muteState.globalMuteUntil)})`
                  : `Ruhezeit aktiv (${formatHour(muteState.quietHours.startHour)}–${formatHour(muteState.quietHours.endHour)})${
                      muteState.quietHours.allowCriticalBypass
                        ? ' · Kritische USV-/Ausfall-Alarme durchgelassen'
                        : ''
                    }`}
              </span>
            </div>
            {globalMuted && (
              <button
                type="button"
                onClick={() => handleGlobalMute(null)}
                className="text-xs font-medium text-[#0067C0] dark:text-[#4CC2FF] hover:underline"
              >
                Stummschaltung aufheben
              </button>
            )}
          </div>
        )}

        {activeTab === 'inbox' ? (
          !data && stateAlerts.length === 0 ? (
            <div className="p-4">
              <LiveHostPendingCard loading={loading} onRetry={() => void refresh()} />
            </div>
          ) : (
            <>
              {/* Severity & Status Filters */}
              <div className="px-5 py-2.5 border-b border-slate-100 dark:border-white/[0.08] space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1 p-0.5 bg-slate-100 dark:bg-[#141414] rounded-md">
                    {(
                      [
                        ['all', 'Alle'],
                        ['critical', 'Kritisch'],
                        ['warn', 'Warnung'],
                        ['info', 'Info / OK'],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setSeverityFilter(id)}
                        className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                          severityFilter === id
                            ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-white'
                            : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setStatusFilter((f) => (f === 'all' ? 'unread' : 'all'))}
                      className={`text-xs font-medium ${
                        statusFilter === 'unread'
                          ? 'text-[#0067C0] dark:text-[#4CC2FF]'
                          : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {statusFilter === 'unread' ? 'Nur offene aktiv' : 'Alle Status'}
                    </button>
                    <button
                      type="button"
                      onClick={handleAcknowledgeAll}
                      className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                    >
                      <CheckCheck className="w-3.5 h-3.5" />
                      Alle quittieren
                    </button>
                    <button
                      type="button"
                      onClick={handleClearAcknowledged}
                      className="inline-flex items-center gap-1 text-slate-500 hover:text-rose-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Bereinigen
                    </button>
                  </div>
                </div>

                {/* Source Filter Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex flex-wrap items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setSourceFilter('all')}
                      className={`px-2 py-0.5 rounded text-[11px] font-medium border transition-colors ${
                        sourceFilter === 'all'
                          ? 'border-[#0067C0] dark:border-[#4CC2FF] text-[#0067C0] dark:text-[#4CC2FF] bg-[#0067C0]/[0.06]'
                          : 'border-slate-200 dark:border-white/[0.1] text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                      }`}
                    >
                      Alle Quellen
                    </button>
                    {ALERT_SOURCE_ORDER.map((src) => {
                      const isMuted = isMuteActive(muteState.mutedSources[src]);
                      return (
                        <button
                          key={src}
                          type="button"
                          onClick={() => setSourceFilter(src)}
                          className={`px-2 py-0.5 rounded text-[11px] font-medium border inline-flex items-center gap-1 transition-colors ${
                            sourceFilter === src
                              ? 'border-[#0067C0] dark:border-[#4CC2FF] text-[#0067C0] dark:text-[#4CC2FF] bg-[#0067C0]/[0.06]'
                              : 'border-slate-200 dark:border-white/[0.1] text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                          }`}
                        >
                          {isMuted && <BellOff className="w-2.5 h-2.5 text-amber-500" />}
                          {ALERT_SOURCE_META[src].shortLabel}
                        </button>
                      );
                    })}
                  </div>
                  {suppressedCount > 0 && (
                    <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={showSuppressed}
                        onChange={(e) => setShowSuppressed(e.target.checked)}
                        className="w-3.5 h-3.5 accent-[#0067C0]"
                      />
                      Stummgeschaltete zeigen ({suppressedCount})
                    </label>
                  )}
                </div>
              </div>

              {/* Unified Alert Feed */}
              <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-white/[0.06]">
                {visibleItems.length === 0 ? (
                  <div className="py-12 text-center text-xs text-slate-500">
                    Keine passenden Alarme oder Meldungen für diesen Filter.
                  </div>
                ) : (
                  visibleItems.map((item) => {
                    const suppression = isAlertSuppressed(item, muteState, nowDate);
                    const sourceMuted = isMuteActive(muteState.mutedSources[item.source]);
                    return (
                      <div
                        key={item.id}
                        className={`px-5 py-3.5 space-y-1.5 ${
                          item.acknowledged || suppression.suppressed ? 'opacity-65' : ''
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
                            {item.severity === 'critical' ? (
                              <ShieldAlert className="w-3.5 h-3.5 shrink-0 text-rose-500" />
                            ) : item.severity === 'warn' ? (
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-500" />
                            ) : item.severity === 'ok' ? (
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-500" />
                            ) : (
                              <Info className="w-3.5 h-3.5 shrink-0 text-[#0067C0] dark:text-[#4CC2FF]" />
                            )}
                            <span>{item.title}</span>
                          </div>
                          <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 shrink-0">
                            {ALERT_SOURCE_META[item.source].label}
                            {suppression.suppressed ? ' · stumm' : ''}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-400 pl-5">
                          {item.detail}
                        </p>
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 pl-5 text-[11px]">
                          <span className="font-mono tabular-nums text-slate-400">
                            {new Date(item.timestamp).toLocaleString('de-DE')}
                          </span>
                          <div className="flex items-center gap-3">
                            {onNavigate && (
                              <button
                                type="button"
                                onClick={() => {
                                  onNavigate(item.targetSection, item.targetSubTab || null);
                                  onClose();
                                }}
                                className="text-[#0067C0] dark:text-[#4CC2FF] font-medium hover:underline"
                              >
                                Im Modul öffnen →
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                handleMuteSource(item.source, sourceMuted ? null : 60 * 60 * 1000)
                              }
                              className="text-slate-500 hover:text-amber-600 dark:hover:text-amber-400 font-medium"
                            >
                              {sourceMuted ? 'Quelle aktivieren' : 'Quelle 1 Std stumm'}
                            </button>
                            {!item.acknowledged && (
                              <button
                                type="button"
                                onClick={() => handleAcknowledgeItem(item)}
                                className="text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white font-medium"
                              >
                                Quittieren
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </>
          )
        ) : activeTab === 'mute' ? (
          <div className="flex-1 overflow-y-auto p-5 space-y-6 text-xs">
            {/* Global Maintenance Snooze */}
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h4 className="font-semibold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                    <VolumeX className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                    Globale Stummschaltung (Wartungsmodus)
                  </h4>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Pausiert alle Alarm-Indikatoren während Scrubs, Kernel-Updates oder Hardware-Wartung.
                  </p>
                </div>
                {globalMuted && (
                  <button
                    type="button"
                    onClick={() => handleGlobalMute(null)}
                    className="px-2.5 py-1 rounded-md border border-amber-500/40 text-amber-700 dark:text-amber-300 font-medium hover:bg-amber-500/10 whitespace-nowrap"
                  >
                    Aufheben ({formatMuteRemaining(muteState.globalMuteUntil)})
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {SNOOZE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleGlobalMute(preset.durationMs)}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#111111] text-slate-700 dark:text-slate-200 hover:border-[#0067C0] dark:hover:border-[#4CC2FF] font-medium transition-colors"
                  >
                    <Clock className="w-3 h-3 inline mr-1 opacity-70" />
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Per-Source Mute Controls */}
            <div className="space-y-3 pt-4 border-t border-slate-100 dark:border-white/[0.08]">
              <div>
                <h4 className="font-semibold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                  <BellOff className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                  Quellenbezogene Stummschaltung
                </h4>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Einzelne Alarm-Quellen gezielt pausieren, ohne andere kritische Bereiche stummzuschalten.
                </p>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-white/[0.07] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
                {ALERT_SOURCE_ORDER.map((src) => {
                  const meta = ALERT_SOURCE_META[src];
                  const mutedUntil = muteState.mutedSources[src];
                  const active = isMuteActive(mutedUntil);
                  return (
                    <div
                      key={src}
                      className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-[#0D0D0D]"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                          {active ? (
                            <BellOff className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                          ) : (
                            <Volume2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                          )}
                          <span>{meta.label}</span>
                          {active && (
                            <span className="font-mono text-[11px] font-normal text-amber-600 dark:text-amber-400">
                              · {formatMuteRemaining(mutedUntil)}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 pl-5">{meta.description}</p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {active ? (
                          <button
                            type="button"
                            onClick={() => handleMuteSource(src, null)}
                            className="px-2.5 py-1 rounded-md bg-[#0067C0] hover:bg-[#00549e] text-white font-medium"
                          >
                            Aktivieren
                          </button>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => handleMuteSource(src, 15 * 60 * 1000)}
                              className="px-2 py-1 rounded border border-slate-200 dark:border-white/[0.12] text-slate-600 dark:text-slate-300 hover:border-[#0067C0]"
                            >
                              15 Min
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMuteSource(src, 60 * 60 * 1000)}
                              className="px-2 py-1 rounded border border-slate-200 dark:border-white/[0.12] text-slate-600 dark:text-slate-300 hover:border-[#0067C0]"
                            >
                              1 Std
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMuteSource(src, 8 * 60 * 60 * 1000)}
                              className="px-2 py-1 rounded border border-slate-200 dark:border-white/[0.12] text-slate-600 dark:text-slate-300 hover:border-[#0067C0]"
                            >
                              8 Std
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMuteSource(src, 24 * 60 * 60 * 1000)}
                              className="px-2 py-1 rounded border border-slate-200 dark:border-white/[0.12] text-slate-600 dark:text-slate-300 hover:border-[#0067C0]"
                            >
                              24 Std
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Quiet Hours Schedule */}
            <div className="space-y-3 pt-4 border-t border-slate-100 dark:border-white/[0.08]">
              <label className="flex items-center justify-between gap-3">
                <div>
                  <div className="font-semibold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                    <Moon className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                    Tägliche Ruhezeiten (Quiet Hours)
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Unterdrückt Routine- und Info-Meldungen automatisch im gewählten Nachtfenster.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={muteState.quietHours.enabled}
                  onChange={(e) =>
                    updateMuteState((prev) => ({
                      ...prev,
                      quietHours: { ...prev.quietHours, enabled: e.target.checked },
                    }))
                  }
                  className="w-4 h-4 accent-[#0067C0]"
                />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="text-[11px] text-slate-500">Beginn (Stunde)</span>
                  <select
                    value={muteState.quietHours.startHour}
                    onChange={(e) =>
                      updateMuteState((prev) => ({
                        ...prev,
                        quietHours: { ...prev.quietHours, startHour: Number(e.target.value) },
                      }))
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#111111] font-mono tabular-nums"
                  >
                    {Array.from({ length: 24 }, (_, h) => (
                      <option key={h} value={h}>
                        {formatHour(h)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-slate-500">Ende (Stunde)</span>
                  <select
                    value={muteState.quietHours.endHour}
                    onChange={(e) =>
                      updateMuteState((prev) => ({
                        ...prev,
                        quietHours: { ...prev.quietHours, endHour: Number(e.target.value) },
                      }))
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#111111] font-mono tabular-nums"
                  >
                    {Array.from({ length: 24 }, (_, h) => (
                      <option key={h} value={h}>
                        {formatHour(h)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={muteState.quietHours.allowCriticalBypass}
                  onChange={(e) =>
                    updateMuteState((prev) => ({
                      ...prev,
                      quietHours: { ...prev.quietHours, allowCriticalBypass: e.target.checked },
                    }))
                  }
                  className="w-4 h-4 accent-[#0067C0]"
                />
                <span>Kritische USV-/Ausfall-Alarme während Ruhezeiten trotzdem durchlassen</span>
              </label>
            </div>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
            <label className="flex items-center justify-between gap-3">
              <div>
                <div className="font-semibold text-slate-900 dark:text-white">
                  Automatische Schwellwert-Überwachung aktiv
                </div>
                <div className="text-[11px] text-slate-500">
                  Prüft Live-Host-Telemetrie und fehlgeschlagene Hintergrund-Jobs im Daemon.
                </div>
              </div>
              <input
                type="checkbox"
                checked={rules.enabled}
                onChange={(e) => setRules((r) => ({ ...r, enabled: e.target.checked }))}
                className="w-4 h-4 accent-[#0067C0]"
              />
            </label>

            <div className="grid grid-cols-2 gap-3 pt-3 border-t border-slate-100 dark:border-white/[0.08]">
              <label className="space-y-1">
                <span className="text-[11px] text-slate-500">CPU-Limit (%)</span>
                <input
                  type="number"
                  min={30}
                  max={100}
                  value={rules.cpuWarnPct}
                  onChange={(e) =>
                    setRules((r) => ({ ...r, cpuWarnPct: Number(e.target.value) || 88 }))
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#111111] font-mono tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-slate-500">RAM-Limit (%)</span>
                <input
                  type="number"
                  min={30}
                  max={100}
                  value={rules.ramWarnPct}
                  onChange={(e) =>
                    setRules((r) => ({ ...r, ramWarnPct: Number(e.target.value) || 90 }))
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#111111] font-mono tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-slate-500">NVMe-Temperatur (°C)</span>
                <input
                  type="number"
                  min={40}
                  max={95}
                  value={rules.nvmeWarnC}
                  onChange={(e) =>
                    setRules((r) => ({ ...r, nvmeWarnC: Number(e.target.value) || 68 }))
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#111111] font-mono tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-slate-500">Pool-Belegung (%)</span>
                <input
                  type="number"
                  min={50}
                  max={99}
                  value={rules.poolWarnPct}
                  onChange={(e) =>
                    setRules((r) => ({ ...r, poolWarnPct: Number(e.target.value) || 85 }))
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#111111] font-mono tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-slate-500">Abklingzeit (Minuten)</span>
                <input
                  type="number"
                  min={1}
                  max={1440}
                  value={rules.cooldownMinutes}
                  onChange={(e) =>
                    setRules((r) => ({ ...r, cooldownMinutes: Number(e.target.value) || 15 }))
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#111111] font-mono tabular-nums"
                />
              </label>
              <label className="flex items-center gap-2 pt-5">
                <input
                  type="checkbox"
                  checked={rules.alertOnJobFailed}
                  onChange={(e) => setRules((r) => ({ ...r, alertOnJobFailed: e.target.checked }))}
                  className="w-4 h-4 accent-[#0067C0]"
                />
                <span className="text-slate-700 dark:text-slate-300">Alarm bei Job-Fehler</span>
              </label>
            </div>

            <div className="space-y-3 pt-3 border-t border-slate-100 dark:border-white/[0.08]">
              <div className="font-semibold text-slate-900 dark:text-white">
                Benachrichtigungs-Kanäle
              </div>
              <label className="flex items-center justify-between gap-2">
                <span className="text-slate-700 dark:text-slate-300">Browser / PWA Web-Push</span>
                <input
                  type="checkbox"
                  checked={rules.channels.webPush}
                  onChange={(e) =>
                    setRules((r) => ({
                      ...r,
                      channels: { ...r.channels, webPush: e.target.checked },
                    }))
                  }
                  className="w-4 h-4 accent-[#0067C0]"
                />
              </label>
              <label className="flex items-center justify-between gap-2">
                <span className="text-slate-700 dark:text-slate-300">
                  HTTPS-Webhook (Discord / Slack / JSON)
                </span>
                <input
                  type="checkbox"
                  checked={rules.channels.webhookEnabled}
                  onChange={(e) =>
                    setRules((r) => ({
                      ...r,
                      channels: { ...r.channels, webhookEnabled: e.target.checked },
                    }))
                  }
                  className="w-4 h-4 accent-[#0067C0]"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <select
                  value={rules.channels.webhookFormat}
                  onChange={(e) =>
                    setRules((r) => ({
                      ...r,
                      channels: {
                        ...r.channels,
                        webhookFormat: e.target.value as AlertWebhookFormat,
                      },
                    }))
                  }
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#111111] text-xs"
                >
                  <option value="generic">Generic JSON</option>
                  <option value="discord">Discord</option>
                  <option value="slack">Slack</option>
                </select>
                <input
                  type="url"
                  placeholder="https://discord.com/api/webhooks/..."
                  value={rules.channels.webhookUrl}
                  onChange={(e) =>
                    setRules((r) => ({
                      ...r,
                      channels: { ...r.channels, webhookUrl: e.target.value },
                    }))
                  }
                  className="sm:col-span-2 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#111111] font-mono text-xs"
                />
              </div>
              <p className="text-[11px] text-slate-500">
                Nur verschlüsselte externe HTTPS-Ziele erlaubt; lokale und private Netzadressen
                werden vom Server blockiert.
              </p>
            </div>

            {rulesFeedback && (
              <div
                className={`px-3 py-2 rounded-lg text-xs border ${
                  rulesFeedback.kind === 'ok'
                    ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-700 dark:text-emerald-300'
                    : 'bg-rose-500/10 border-rose-500/25 text-rose-700 dark:text-rose-300'
                }`}
              >
                {rulesFeedback.text}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-white/[0.08]">
              <button
                type="button"
                disabled={testSending}
                onClick={() => void handleSendTestAlert()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:border-[#0067C0] disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                {testSending ? 'Sende...' : 'Test-Alarm senden'}
              </button>
              <button
                type="button"
                disabled={rulesSaving}
                onClick={() => void handleSaveRules()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] text-white font-semibold disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Save className="w-3.5 h-3.5" />
                {rulesSaving ? 'Speichere...' : 'Regeln speichern'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
