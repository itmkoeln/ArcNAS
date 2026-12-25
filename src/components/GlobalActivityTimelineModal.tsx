import React, { useEffect, useMemo, useState } from 'react';
import { Activity, ShieldCheck, X, Search, Plus } from 'lucide-react';
import { NasState } from '../types/nas';
import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import {
  ActivityCategory,
  ActivitySeverity,
  GlobalActivityEvent,
  buildActivityTimelineEvidenceReport,
  buildInitialActivityTimeline,
  filterActivityTimeline,
} from '../utils/globalActivityTimelineEngine';
import {
  fetchLiveActivityTimelineStatus,
  runLiveActivityTimelineAction,
} from '../utils/liveHostClient';
import { appendEvidenceRecord } from '../utils/evidenceVaultStore';

interface GlobalActivityTimelineModalProps {
  open: boolean;
  onClose: () => void;
  nasState: NasState;
  connectionMode: 'demo' | 'live-host';
  adminToken: string | null;
  onNotify?: (msg: string) => void;
}

export const GlobalActivityTimelineModal: React.FC<GlobalActivityTimelineModalProps> = ({
  open,
  onClose,
  nasState,
  connectionMode,
  adminToken,
  onNotify,
}) => {
  const [events, setEvents] = useState<GlobalActivityEvent[]>(() => buildInitialActivityTimeline(nasState));
  const [retentionDays, setRetentionDays] = useState(90);
  const [category, setCategory] = useState<ActivityCategory | 'all'>('all');
  const [severity, setSeverity] = useState<ActivitySeverity | 'all'>('all');
  const [query, setQuery] = useState('');
  const [noteText, setNoteText] = useState('');
  const [noteCat, setNoteCat] = useState<ActivityCategory>('security');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!open || connectionMode !== 'live-host' || !adminToken) return;
    let active = true;
    fetchLiveActivityTimelineStatus(adminToken)
      .then((res) => {
        if (!active || !res?.ok) return;
        if (Array.isArray(res.events) && res.events.length > 0) setEvents(res.events);
        if (typeof res.retentionDays === 'number') setRetentionDays(res.retentionDays);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [open, connectionMode, adminToken]);

  const filtered = useMemo(
    () => filterActivityTimeline(events, category, severity, query),
    [events, category, severity, query]
  );

  if (!open) return null;

  const handleAppendNote = async () => {
    const clean = noteText.trim();
    if (clean.length < 3) {
      setFeedback('Bitte mindestens 3 Zeichen für die Audit-Notiz eingeben.');
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      if (connectionMode === 'live-host' && adminToken) {
        const res = await runLiveActivityTimelineAction(adminToken, {
          action: 'append_audit_note',
          category: noteCat,
          severity: 'info',
          note: clean,
        });
        const ev = res.event as GlobalActivityEvent | undefined;
        if (ev) setEvents((prev) => [ev, ...prev]);
        setNoteText('');
        const msg = String(res.message || 'Audit-Eintrag protokolliert.');
        setFeedback(msg);
        onNotify?.(msg);
      } else {
        const ev: GlobalActivityEvent = {
          id: `ev-${Date.now().toString(36)}`,
          tsIso: new Date().toISOString(),
          category: noteCat,
          severity: 'info',
          actor: 'admin',
          summary: clean,
        };
        setEvents((prev) => [ev, ...prev]);
        setNoteText('');
        setFeedback('Audit-Notiz lokal im Zeitstrahl protokolliert.');
      }
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Eintrag konnte nicht gespeichert werden.');
    } finally {
      setBusy(false);
    }
  };

  const handleArchiveReport = async () => {
    const report = buildActivityTimelineEvidenceReport(nasState.hostname, events, retentionDays);
    appendEvidenceRecord({
      kind: 'global-audit-timeline',
      title: `Globaler Live-Aktivitäts-Zeitstrahl (${nasState.hostname})`,
      hostname: nasState.hostname,
      actor: 'admin',
      filename: report.filename,
      summary: `${events.length} Ereignisse · Aufbewahrung ${retentionDays} Tage`,
      contentText: report.text,
      source: connectionMode === 'live-host' ? 'live-host' : 'local',
    });
    if (connectionMode === 'live-host' && adminToken) {
      await runLiveActivityTimelineAction(adminToken, { action: 'timeline_report' }).catch(() => {});
    }
    const msg = `Audit-Zeitstrahl im SHA-256 Tresor gesichert (${report.sha256.slice(0, 12)}…).`;
    setFeedback(msg);
    onNotify?.(msg);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Globaler Live-Aktivitäts- und Audit-Zeitstrahl"
    >
      <div className="w-full max-w-5xl max-h-[90vh] flex flex-col rounded-xl border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#000000] text-slate-900 dark:text-slate-100 overflow-hidden">
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-slate-200 dark:border-white/[0.1]">
          <div className="min-w-0">
            <h2 className="text-base font-semibold tracking-tight text-slate-900 dark:text-white truncate">
              Globaler Live-Aktivitäts- &amp; Audit-Zeitstrahl
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              ArctisOS NAS v{ARCTIS_CURRENT_VERSION} ({ARCTIS_CURRENT_CODENAME}) · {events.length} Ereignisse · Aufbewahrung {retentionDays} Tage
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleArchiveReport}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.14] text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] whitespace-nowrap"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              SHA-256 Nachweis
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Schließen"
              className="p-2 rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {feedback && (
            <div className="px-4 py-2.5 rounded-lg border border-sky-500/30 bg-sky-500/10 text-xs text-sky-900 dark:text-sky-200">
              {feedback}
            </div>
          )}

          {/* Filter Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0E0E12] border border-slate-200/80 dark:border-white/[0.08]">
              {(['all', 'hardware', 'storage', 'security', 'network', 'backup', 'quota'] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
                    category === cat
                      ? 'bg-white dark:bg-white text-slate-900 dark:text-black'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {cat === 'all' ? 'Alle' : cat}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <select
                value={severity}
                onChange={(e) => setSeverity(e.target.value as ActivitySeverity | 'all')}
                aria-label="Schweregrad filtern"
                className="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D0D10] text-xs"
              >
                <option value="all">Alle Stufen</option>
                <option value="info">Info</option>
                <option value="warn">Warnung</option>
                <option value="critical">Kritisch</option>
              </select>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Ereignisse filtern…"
                  className="pl-8 pr-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#0D0D10] text-xs w-44"
                />
              </div>
            </div>
          </div>

          {/* Timeline List */}
          <div className="rounded-lg border border-slate-200 dark:border-white/[0.1] divide-y divide-slate-200 dark:divide-white/[0.06]">
            {filtered.map((ev) => (
              <div key={ev.id} className="px-4 py-3 flex items-start justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-white/[0.02]">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs">
                    <Activity className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                    <span
                      className={
                        ev.severity === 'critical'
                          ? 'font-semibold text-rose-600 dark:text-rose-400'
                          : ev.severity === 'warn'
                            ? 'font-semibold text-amber-600 dark:text-amber-400'
                            : 'font-medium text-slate-600 dark:text-slate-300'
                      }
                    >
                      {ev.severity.toUpperCase()}
                    </span>
                    <span className="text-slate-400">·</span>
                    <span className="font-mono text-slate-500 dark:text-slate-400">{ev.category}</span>
                    <span className="text-slate-400">·</span>
                    <span className="font-mono text-slate-500 dark:text-slate-400">{ev.actor}</span>
                  </div>
                  <p className="text-xs text-slate-900 dark:text-slate-100 mt-1">{ev.summary}</p>
                </div>
                <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                  {ev.tsIso.replace('T', ' ').slice(0, 19)}
                </span>
              </div>
            ))}
          </div>

          {/* Append Audit Note */}
          <div className="p-4 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/50 dark:bg-[#08080B] flex flex-wrap items-center gap-2">
            <select
              value={noteCat}
              onChange={(e) => setNoteCat(e.target.value as ActivityCategory)}
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D0D10] text-xs"
            >
              <option value="security">security</option>
              <option value="hardware">hardware</option>
              <option value="storage">storage</option>
              <option value="network">network</option>
              <option value="backup">backup</option>
              <option value="quota">quota</option>
            </select>
            <input
              type="text"
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              placeholder="Manuellen Wartungs- oder Audit-Vermerk protokollieren…"
              className="flex-1 min-w-[220px] px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D0D10] text-xs"
            />
            <button
              type="button"
              disabled={busy}
              onClick={handleAppendNote}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-black text-xs font-medium whitespace-nowrap disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              Protokollieren
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
