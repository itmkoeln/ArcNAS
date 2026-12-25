import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCheck,
  CheckCircle2,
  Radio,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import {
  acknowledgeLiveIncidents,
  fetchLiveIncidentTimeline,
  LiveConnectionMode,
  LiveIncidentEvent,
  LiveIncidentTimelineResponse,
  LiveStreamTick,
  subscribeLiveEventStream,
} from '../../utils/liveHostClient';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface LiveIncidentTimelinePanelProps {
  connectionMode: LiveConnectionMode;
  adminToken: string | null;
  hostname: string;
  onRequireAuth?: () => void;
  onNotify?: (msg: string) => void;
  initialViewMode?: DualViewMode;
}

const PREVIEW_EVENTS: LiveIncidentEvent[] = [
  {
    id: 'prev-1',
    timestamp: new Date(Date.now() - 4 * 60_000).toISOString(),
    severity: 'warn',
    source: 'storage',
    title: 'ZFS-Pool „tank“ Scrub-Zeitfenster aktiv',
    detail: 'Prüfung läuft mit 412 MB/s · 0 Prüfsummenfehler erkannt.',
    target: 'tank',
    acknowledged: false,
  },
  {
    id: 'prev-2',
    timestamp: new Date(Date.now() - 18 * 60_000).toISOString(),
    severity: 'info',
    source: 'restore-drill',
    title: 'Restore-Drill „ZFS tank/backup@auto-daily“: PASS',
    detail: '10 Stichprobendateien bytegenau per SHA-256 verifiziert (184 ms).',
    target: '/mnt/tank/backup',
    acknowledged: true,
  },
  {
    id: 'prev-3',
    timestamp: new Date(Date.now() - 52 * 60_000).toISOString(),
    severity: 'info',
    source: 'wireguard',
    title: 'WireGuard-Peer „iPhone-Admin“ angelegt (10.66.66.4/32)',
    detail: 'Interface wg0 live synchronisiert ohne Tunnel-Unterbrechung.',
    target: 'wg0',
    acknowledged: true,
  },
];

export const LiveIncidentTimelinePanel: React.FC<LiveIncidentTimelinePanelProps> = ({
  connectionMode,
  adminToken,
  hostname,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const isLive = connectionMode === 'live-host';
  const [severityFilter, setSeverityFilter] = useState<'all' | 'crit' | 'warn' | 'info'>('all');
  const [streamConnected, setStreamConnected] = useState(false);
  const [liveTick, setLiveTick] = useState<LiveStreamTick | null>(null);
  const [busy, setBusy] = useState(false);
  const [timeline, setTimeline] = useState<LiveIncidentTimelineResponse>(() => ({
    ok: true,
    checkedAt: new Date().toISOString(),
    hostname,
    apiVersion: '3.9.0',
    codename: 'Glacia Pandiono',
    summary: {
      total: PREVIEW_EVENTS.length,
      unacknowledged: PREVIEW_EVENTS.filter((e) => !e.acknowledged).length,
      crit: 0,
      warn: 1,
    },
    events: PREVIEW_EVENTS,
    activeJob: null,
  }));

  const loadSnapshot = useCallback(async () => {
    if (!isLive || !adminToken) return;
    setBusy(true);
    try {
      const data = await fetchLiveIncidentTimeline(adminToken);
      setTimeline(data);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Timeline konnte nicht geladen werden.';
      if (msg === 'AUTH_REQUIRED') onRequireAuth?.();
    } finally {
      setBusy(false);
    }
  }, [adminToken, isLive, onRequireAuth]);

  useEffect(() => {
    if (!isLive || !adminToken) {
      setStreamConnected(false);
      return;
    }
    const unsub = subscribeLiveEventStream(adminToken, {
      onStateChange: (connected) => setStreamConnected(connected),
      onSnapshot: (snap) => setTimeline(snap),
      onTick: (tick) => setLiveTick(tick),
      onIncident: (inc) => {
        setTimeline((prev) => {
          const nextEvents = [inc, ...prev.events.filter((e) => e.id !== inc.id)].slice(0, 100);
          const unack = nextEvents.filter((e) => !e.acknowledged);
          return {
            ...prev,
            checkedAt: new Date().toISOString(),
            events: nextEvents,
            summary: {
              total: nextEvents.length,
              unacknowledged: unack.length,
              crit: unack.filter((e) => e.severity === 'crit').length,
              warn: unack.filter((e) => e.severity === 'warn').length,
            },
          };
        });
      },
    });
    return () => unsub();
  }, [adminToken, isLive]);

  const handleAck = async (payload: { id?: string; all?: boolean }) => {
    if (!isLive) {
      setTimeline((prev) => {
        const nextEvents = prev.events.map((e) =>
          payload.all || e.id === payload.id ? { ...e, acknowledged: true } : e
        );
        const unack = nextEvents.filter((e) => !e.acknowledged);
        return {
          ...prev,
          events: nextEvents,
          summary: {
            total: nextEvents.length,
            unacknowledged: unack.length,
            crit: unack.filter((e) => e.severity === 'crit').length,
            warn: unack.filter((e) => e.severity === 'warn').length,
          },
        };
      });
      onNotify?.('Incident-Status im Vorschau-Modus aktualisiert.');
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    try {
      const res = await acknowledgeLiveIncidents(adminToken, payload);
      onNotify?.(res.message);
      void loadSnapshot();
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Bestätigung fehlgeschlagen.');
    }
  };

  const filtered = timeline.events.filter((ev) =>
    severityFilter === 'all' ? true : ev.severity === severityFilter
  );

  return (
    <div className="space-y-4">
      <DualViewStudioBanner
        title="Live-Vorfall-Zeitlinie & SSE-Audit-Studio"
        subtitle="Korrelierter Echtzeit-Event-Stream (/api/events/stream) mit Quittierungs-Workflow & signiertem Vorfalls-Export."
        versionTag="v3.9.0 Glacia Pandiono"
        mode={studioMode}
        onModeChange={setStudioMode}
        kpis={[
          {
            label: 'Ereignisse gesamt',
            value: String(timeline.summary.total),
            sublabel: `Host: ${liveTick?.hostname || hostname}`,
          },
          {
            label: 'Unbestätigt',
            value: String(timeline.summary.unacknowledged),
            sublabel: timeline.summary.unacknowledged > 0 ? 'Prüfung ausstehend' : 'Alle quittiert',
            tone: timeline.summary.unacknowledged > 0 ? 'warn' : 'ok',
          },
          {
            label: 'Kritische Vorfälle',
            value: String(timeline.summary.crit),
            sublabel: `${timeline.summary.warn} Warnungen`,
            tone: timeline.summary.crit > 0 ? 'crit' : timeline.summary.warn > 0 ? 'warn' : 'ok',
          },
          {
            label: 'Event-Stream',
            value: isLive ? (streamConnected ? 'SSE Live' : 'Polling') : 'Vorschau',
            sublabel: liveTick ? `CPU ${liveTick.cpuPct}% · Load ${liveTick.load1}` : '/api/events/stream',
            tone: isLive && streamConnected ? 'ok' : 'default',
          },
        ]}
        templates={[
          {
            id: 'inc-filter-warn',
            title: 'Warnungen & Anomalien fokussieren',
            description: 'Blendet reguläre Info-Meldungen aus und zeigt offene Warn-Ereignisse.',
            actionLabel: 'Nur Warnungen',
            onApply: () => {
              setSeverityFilter('warn');
              onNotify?.('Vorfalls-Filter auf WARN gesetzt.');
            },
          },
          {
            id: 'inc-ack-all',
            title: 'Alle offenen Vorfälle quittieren',
            description: 'Bestätigt alle unbestätigten Einträge der aktuellen Zeitlinie nach Prüfung.',
            actionLabel: 'Alle quittieren',
            onApply: () => void handleAck({ all: true }),
          },
          {
            id: 'inc-reset-all',
            title: 'Vollständige Audit-Ansicht zeigen',
            description: 'Zeigt wieder alle Schweregrade (CRIT, WARN, INFO) chronologisch an.',
            actionLabel: 'Alle anzeigen',
            onApply: () => {
              setSeverityFilter('all');
              if (isLive && adminToken) void loadSnapshot();
            },
          },
        ]}
        expertChecks={[
          {
            id: 'inc-api-health',
            title: 'ArctisOS API- & Event-Bus-Health prüfen',
            description: 'Verifiziert API-Version, Uptime und Live-Host-Status über den lokalen Endpunkt.',
            command: 'curl -sS http://127.0.0.1:3000/api/health | jq .',
          },
          {
            id: 'inc-service-log',
            title: 'ArctisOS-Server-Journal prüfen',
            description: 'Zeigt die letzten 50 protokollierten Server- und Sicherheitsereignisse.',
            command: 'journalctl -u arctis-nas.service -n 50 --no-pager',
          },
          {
            id: 'inc-dmesg-crit',
            title: 'Kernel-Ringpuffer auf kritische Hardware-Fehler prüfen',
            description: 'Filtert dmesg auf err, crit, alert und emerg mit menschenlesbarem Zeitstempel.',
            command: 'dmesg -T --level=err,crit,alert,emerg | tail -n 30',
          },
        ]}
        reportFilename="arctis-incident-timeline-audit.txt"
        buildReportText={() =>
          [
            'ArctisOS NAS v3.9.0 (Glacia Pandiono) — Live-Vorfall-Zeitlinie Audit-Bericht',
            `Host: ${liveTick?.hostname || hostname} · Gesamt: ${timeline.summary.total} · Unbestätigt: ${timeline.summary.unacknowledged} · CRIT: ${timeline.summary.crit} · WARN: ${timeline.summary.warn}`,
            ...timeline.events
              .slice(0, 20)
              .map(
                (e) =>
                  `- [${e.severity.toUpperCase()}] ${e.timestamp} | ${e.source}/${e.target} | ${e.title} (Ack=${e.acknowledged})`
              ),
          ].join('\n')
        }
        onNotify={onNotify}
      />

      <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0A0A0A] p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <Radio className="w-4 h-4 text-sky-500" />
            <span>Live-Incident-Timeline & Echtzeit-Event-Stream</span>
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {isLive
              ? streamConnected
                ? `Echtzeit-SSE aktiv · Host ${liveTick?.hostname || hostname}`
                : 'SSE-Stream getrennt — nutzt manuellen Abruf'
              : 'Vorschau-Modus · Auf echtem Host per /api/events/stream live gekoppelt'}
            {liveTick
              ? ` · CPU ${liveTick.cpuPct}% · RAM ${liveTick.memUsedPct}% · Load ${liveTick.load1}`
              : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-white/[0.06]">
            {(['all', 'crit', 'warn', 'info'] as const).map((sev) => (
              <button
                key={sev}
                type="button"
                onClick={() => setSeverityFilter(sev)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  severityFilter === sev
                    ? 'bg-white dark:bg-white/15 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {sev === 'all' ? 'Alle' : sev.toUpperCase()}
              </button>
            ))}
          </div>

          {timeline.summary.unacknowledged > 0 && (
            <button
              type="button"
              onClick={() => void handleAck({ all: true })}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/15 text-xs font-medium hover:bg-slate-100 dark:hover:bg-white/10 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              <span>Alle bestätigen</span>
            </button>
          )}

          <button
            type="button"
            disabled={busy}
            onClick={() => void loadSnapshot()}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/15 text-xs font-medium hover:bg-slate-100 dark:hover:bg-white/10 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
            <span>Aktualisieren</span>
          </button>
        </div>
      </div>

      {/* Compact Summary Row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div className="rounded-lg border border-slate-200 dark:border-white/10 px-3 py-2.5">
          <div className="text-slate-500 dark:text-slate-400">Ereignisse gesamt</div>
          <div className="text-lg font-bold font-mono tabular-nums mt-0.5">{timeline.summary.total}</div>
        </div>
        <div className="rounded-lg border border-slate-200 dark:border-white/10 px-3 py-2.5">
          <div className="text-slate-500 dark:text-slate-400">Unbestätigt</div>
          <div className="text-lg font-bold font-mono tabular-nums mt-0.5">{timeline.summary.unacknowledged}</div>
        </div>
        <div className="rounded-lg border border-slate-200 dark:border-white/10 px-3 py-2.5">
          <div className="text-slate-500 dark:text-slate-400">Kritisch</div>
          <div className={`text-lg font-bold font-mono tabular-nums mt-0.5 ${timeline.summary.crit > 0 ? 'text-rose-500' : ''}`}>
            {timeline.summary.crit}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 dark:border-white/10 px-3 py-2.5">
          <div className="text-slate-500 dark:text-slate-400">Warnungen</div>
          <div className={`text-lg font-bold font-mono tabular-nums mt-0.5 ${timeline.summary.warn > 0 ? 'text-amber-500' : ''}`}>
            {timeline.summary.warn}
          </div>
        </div>
      </div>

      {/* Event Feed */}
      <div className="divide-y divide-slate-100 dark:divide-white/[0.06] max-h-96 overflow-y-auto">
        {filtered.map((ev) => (
          <div key={ev.id} className="py-3 flex items-start justify-between gap-4">
            <div className="flex items-start gap-2.5 min-w-0">
              {ev.severity === 'crit' ? (
                <ShieldAlert className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
              ) : ev.severity === 'warn' ? (
                <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
              )}
              <div className="min-w-0">
                <div className="text-sm font-medium text-slate-900 dark:text-white">
                  {ev.title}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {ev.detail}
                </div>
                <div className="text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500 mt-1">
                  {new Date(ev.timestamp).toLocaleString('de-DE')} · {ev.source} · {ev.target}
                </div>
              </div>
            </div>
            <div className="shrink-0">
              {!ev.acknowledged && !ev.ephemeral ? (
                <button
                  type="button"
                  onClick={() => void handleAck({ id: ev.id })}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-white/15 text-xs font-medium hover:bg-slate-100 dark:hover:bg-white/10"
                >
                  Bestätigen
                </button>
              ) : (
                <span className="text-[11px] text-slate-400 dark:text-slate-500">
                  {ev.acknowledged ? 'Bestätigt' : 'Live-Status'}
                </span>
              )}
            </div>
          </div>
        ))}
        {filtered.length === 0 && (
          <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400 flex flex-col items-center gap-1.5">
            <Activity className="w-5 h-5 opacity-60" />
            <span>Keine Ereignisse für diesen Filter vorhanden.</span>
          </div>
        )}
      </div>
      </div>
    </div>
  );
};
