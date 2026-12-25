import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Pause,
  Play,
  Plus,
  RefreshCw,
  ScrollText,
  ShieldCheck,
  Sliders,
  Terminal,
  Trash2,
} from 'lucide-react';
import {
  fetchLiveSystemdTimersStatus,
  runLiveSystemdTimersAction,
  type LiveSystemdTimersStatusResponse,
} from '../../utils/liveHostClient';

interface LiveSystemdTimerSchedulerPanelProps {
  theme?: 'dark' | 'light';
  isLiveMode: boolean;
  liveAuthToken: string | null;
  onLog: (msg: string) => void;
  initialViewMode?: 'guided' | 'expert';
}

const TIMER_EXPERT_CHECKLIST = [
  'ZFS-Scrub (1. Sonntag im Monat) zeitlich von täglichen Backup-Syncs und NVMe-TRIM trennen, um I/O-Spitzen zu vermeiden',
  'Alle OnCalendar-Ausdrücke vor dem Produktiveinsatz mit systemd-analyze calendar verifizieren',
  'Fehler-Alarm (Exit-Code ≠ 0) per ntfy/Webhook oder msmtp aktivieren, damit stille Timer-Ausfälle sofort auffallen',
  'Nach Fehlermeldungen immer das konkrete Service-Journal (journalctl -u arctis-task-*.service) statt nur den Timer prüfen',
  'Ungenutzte oder veraltete Wartungs-Timer gezielt deaktivieren, um unnötige HDD-Wakeups im Stromsparbetrieb zu verhindern',
];

const TIMER_CLI_COMMANDS = [
  { label: 'Alle aktiven systemd-Timer auflisten', cmd: 'systemctl list-timers --all' },
  { label: 'OnCalendar-Zeitplan vorab prüfen', cmd: 'systemd-analyze calendar "Sun *-*-01..07 02:00:00"' },
  { label: 'Letzte Ausführung eines Wartungs-Jobs prüfen', cmd: 'journalctl -u arctis-task-zfs-scrub.service -n 50 --no-pager' },
  { label: 'Fehlgeschlagene systemd-Units anzeigen', cmd: 'systemctl --failed' },
];

const MAINTENANCE_BUNDLES = [
  {
    id: 'home_nas',
    title: 'Home-NAS Rundum-Sorglos',
    detail: 'Auto-Snapshots 01:00 · Backup-Sync 03:00 · Arch-Check 06:00',
    slug: 'snapshots-daily',
    taskPreset: 'snapshot_auto',
    onCalendar: '*-*-* 01:00:00',
  },
  {
    id: 'silent_night',
    title: 'Silent-Nachtbetrieb (02:00–05:00)',
    detail: 'Scrub & NVMe-TRIM gebündelt im Nachtfenster, ruhige HDDs am Tag',
    slug: 'nvme-fstrim',
    taskPreset: 'nvme_fstrim',
    onCalendar: 'Sun *-*-* 04:00:00',
  },
  {
    id: 'enterprise_zfs',
    title: 'Enterprise ZFS-Pflege',
    detail: 'Monatlicher ZFS-Scrub + Restore-Drill & Bit-Rot-Verifikation',
    slug: 'zfs-scrub',
    taskPreset: 'zfs_scrub',
    onCalendar: 'Sun *-*-01..07 02:00:00',
  },
];

export const LiveSystemdTimerSchedulerPanel: React.FC<LiveSystemdTimerSchedulerPanelProps> = ({
  theme,
  isLiveMode,
  liveAuthToken,
  onLog,
  initialViewMode = 'guided',
}) => {
  const [viewMode, setViewMode] = useState<'guided' | 'expert'>(initialViewMode);
  const [domDark, setDomDark] = useState(() =>
    typeof document !== 'undefined' ? document.documentElement.classList.contains('dark') : true
  );
  useEffect(() => {
    if (theme || typeof document === 'undefined') return;
    const obs = new MutationObserver(() => setDomDark(document.documentElement.classList.contains('dark')));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, [theme]);
  const isDark = theme ? theme === 'dark' : domDark;
  const [status, setStatus] = useState<LiveSystemdTimersStatusResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);

  const PREVIEW_DEFAULT_TIMERS = [
    {
      unit: 'arctis-task-zfs-scrub.timer',
      activates: 'arctis-task-zfs-scrub.service',
      nextRun: 'So 2027-01-03 02:00',
      left: 'in 12 Tagen',
      lastRun: 'So 2026-12-06 02:00',
      passed: 'vor 15 Tagen',
      isArctisManaged: true,
    },
    {
      unit: 'arctis-task-snapshots.timer',
      activates: 'arctis-task-snapshots.service',
      nextRun: 'Morgen 01:00',
      left: 'in 19 Std.',
      lastRun: 'Heute 01:00',
      passed: 'vor 4 Std.',
      isArctisManaged: true,
    },
    {
      unit: 'arctis-task-backup-sync.timer',
      activates: 'arctis-task-backup-sync.service',
      nextRun: 'Morgen 03:00',
      left: 'in 21 Std.',
      lastRun: 'Heute 03:00',
      passed: 'vor 2 Std.',
      isArctisManaged: true,
    },
    {
      unit: 'arctis-task-pacman-check.timer',
      activates: 'arctis-task-pacman-check.service',
      nextRun: 'Heute 06:00',
      left: 'in 55 Min.',
      lastRun: 'Gestern 06:00',
      passed: 'vor 23 Std.',
      isArctisManaged: true,
    },
  ];

  const QUICK_NAS_TEMPLATES = [
    {
      label: 'ZFS Pool-Scrub',
      detail: '1. Sonntag · 02:00',
      slug: 'zfs-scrub',
      taskPreset: 'zfs_scrub',
      onCalendar: 'Sun *-*-01..07 02:00:00',
    },
    {
      label: 'Auto-Snapshots',
      detail: 'Täglich · 01:00',
      slug: 'snapshots-daily',
      taskPreset: 'snapshot_auto',
      onCalendar: '*-*-* 01:00:00',
    },
    {
      label: 'Backup & Sync',
      detail: 'Täglich · 03:00',
      slug: 'backup-nightly',
      taskPreset: 'backup_sync',
      onCalendar: '*-*-* 03:00:00',
    },
    {
      label: 'Arch Update-Check',
      detail: 'Täglich · 06:00',
      slug: 'pacman-check',
      taskPreset: 'pacman_check',
      onCalendar: '*-*-* 06:00:00',
    },
    {
      label: 'NVMe TRIM',
      detail: 'Wöchentlich · So 04:00',
      slug: 'nvme-fstrim',
      taskPreset: 'nvme_fstrim',
      onCalendar: 'Sun *-*-* 04:00:00',
    },
  ];

  const CALENDAR_PRESETS = [
    { label: 'Stündlich', value: 'hourly' },
    { label: 'Täglich 02:00', value: '*-*-* 02:00:00' },
    { label: 'Wöchentlich So 03:00', value: 'Sun *-*-* 03:00:00' },
    { label: 'Monatlich 1. So 02:00', value: 'Sun *-*-01..07 02:00:00' },
  ];

  const [previewTimers, setPreviewTimers] = useState(PREVIEW_DEFAULT_TIMERS);

  // Create timer form
  const [slug, setSlug] = useState('zfs-scrub');
  const [taskPreset, setTaskPreset] = useState('zfs_scrub');
  const [onCalendar, setOnCalendar] = useState('Sun *-*-01..07 02:00:00');
  const [filterArctisOnly, setFilterArctisOnly] = useState(false);

  // Alert config
  const [alertEmail, setAlertEmail] = useState('');
  const [webhookUrl, setWebhookUrl] = useState('');
  const [alertOnFailure, setAlertOnFailure] = useState(true);

  // Logs & confirmation
  const [logUnit, setLogUnit] = useState<string | null>(null);
  const [logText, setLogText] = useState('');
  const [confirmDeleteUnit, setConfirmDeleteUnit] = useState<string | null>(null);

  const surface = isDark
    ? 'bg-[#0A0A0A] border border-zinc-800/90 text-zinc-100'
    : 'bg-white border border-slate-200 text-slate-900';
  const subtle = isDark ? 'text-zinc-400' : 'text-slate-500';
  const inputCls = isDark
    ? 'bg-black border border-zinc-800 text-zinc-100 placeholder-zinc-500 focus:border-sky-500'
    : 'bg-slate-50 border border-slate-300 text-slate-900 placeholder-slate-400 focus:border-sky-600';
  const btnSecondary = isDark
    ? 'bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200'
    : 'bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-800';

  const loadStatus = useCallback(async () => {
    if (!isLiveMode) return;
    setLoading(true);
    setError(null);
    try {
      const data = await fetchLiveSystemdTimersStatus(liveAuthToken);
      setStatus(data);
      setAlertEmail(data.alertEmail || '');
      setWebhookUrl(data.webhookUrl || '');
      setAlertOnFailure(data.alertOnFailure !== false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'systemd-Timer Status konnte nicht geladen werden.');
    } finally {
      setLoading(false);
    }
  }, [isLiveMode, liveAuthToken]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const execute = async (
    key: string,
    payload: Record<string, unknown>,
    onDone?: (res: Awaited<ReturnType<typeof runLiveSystemdTimersAction>>) => void
  ) => {
    setBusyKey(key);
    setError(null);
    setFeedback(null);
    if (!isLiveMode) {
      const act = String(payload.action || '');
      let msg = 'Vorschau-Aktion ausgeführt.';
      if (act === 'create_timer') {
        const cleanSlug = String(payload.slug || 'task').toLowerCase().replace(/[^a-z0-9-]+/g, '-');
        const unitName = `arctis-task-${cleanSlug}.timer`;
        setPreviewTimers((prev) => [
          {
            unit: unitName,
            activates: `arctis-task-${cleanSlug}.service`,
            nextRun: String(payload.onCalendar || 'daily'),
            left: 'geplant',
            lastRun: '—',
            passed: 'neu',
            isArctisManaged: true,
          },
          ...prev.filter((t) => t.unit !== unitName),
        ]);
        msg = `systemd-Timer „${unitName}“ (${String(payload.onCalendar || 'daily')}) im Vorschau-Planer angelegt.`;
      } else if (act === 'run_now') {
        const u = String(payload.unit || '');
        setPreviewTimers((prev) =>
          prev.map((t) => (t.unit === u ? { ...t, lastRun: 'Gerade eben', passed: '0s' } : t))
        );
        msg = `Aufgabe „${u}“ sofort ausgeführt (Exit-Code 0).`;
      } else if (act === 'toggle_timer') {
        const u = String(payload.unit || '');
        setPreviewTimers((prev) =>
          prev.map((t) => (t.unit === u ? { ...t, left: 'pausiert' } : t))
        );
        msg = `Timer „${u}“ pausiert.`;
      } else if (act === 'delete_timer') {
        const u = String(payload.unit || '');
        setPreviewTimers((prev) => prev.filter((t) => t.unit !== u));
        msg = `Timer „${u}“ entfernt.`;
      } else if (act === 'inspect_logs') {
        const u = String(payload.unit || '');
        const sampleLog = `${new Date().toISOString()} arctis-nas systemd[1]: Starting ${u.replace('.timer', '.service')}...\n${new Date().toISOString()} arctis-nas arctis-server[901]: Geplante Wartung erfolgreich abgeschlossen (Exit 0).`;
        msg = `Journald-Auszug für „${u}“ geladen.`;
        onDone?.({ ok: true, unit: u, logs: sampleLog, message: msg });
      } else if (act === 'save_alerts') {
        msg = 'Fehler-Alarm-Einstellungen (E-Mail / Webhook) im Vorschau-Modus übernommen.';
      }
      setFeedback(msg);
      onLog(`[systemd-Timer Vorschau] ${msg}`);
      setBusyKey(null);
      return;
    }
    try {
      const res = await runLiveSystemdTimersAction(liveAuthToken, payload);
      if (res.status) setStatus(res.status);
      if (res.message) {
        setFeedback(res.message);
        onLog(`[systemd-Timer Live] ${res.message}`);
      }
      onDone?.(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'systemd-Timer Aktion fehlgeschlagen.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleCopyCli = (cmd: string) => {
    try {
      void navigator.clipboard?.writeText(cmd);
    } catch {
      // Ignore
    }
    setCopiedCmd(cmd);
    onLog(`[systemd-Timer CLI] Befehl kopiert: ${cmd}`);
    window.setTimeout(() => setCopiedCmd((prev) => (prev === cmd ? null : prev)), 1800);
  };

  const activeTimerList = isLiveMode ? status?.timers || [] : previewTimers;
  const visibleTimers = activeTimerList.filter((t) => (!filterArctisOnly ? true : t.isArctisManaged));

  return (
    <section className={`rounded-xl p-5 space-y-5 ${surface}`}>
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-zinc-800/60 pb-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Clock className="w-5 h-5 text-sky-400 shrink-0" />
            <h3 className="text-base font-semibold tracking-tight">
              Echter systemd-Timer Aufgabenplaner &amp; Fehler-Alarm
            </h3>
          </div>
          <p className={`text-xs ${subtle}`}>
            Echte systemd-.timer/.service-Einheiten auf dem Arch-Host mit Live-Ausfallerkennung (Exit-Code ≠ 0)
            {status && (
              <>
                {' · '}Timer: <span className="font-mono tabular-nums">{status.timers.length}</span>
                {' · '}Fehlgeschlagen:{' '}
                <span className={`font-mono tabular-nums ${status.failedUnits.length > 0 ? 'text-red-400 font-semibold' : 'text-emerald-400'}`}>
                  {status.failedUnits.length}
                </span>
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className={`inline-flex rounded-lg border p-0.5 text-xs ${isDark ? 'border-zinc-800 bg-black' : 'border-slate-200 bg-slate-50'}`}>
            <button
              type="button"
              onClick={() => setViewMode('guided')}
              className={`px-2.5 py-1 rounded-md font-medium inline-flex items-center gap-1.5 transition-colors ${
                viewMode === 'guided'
                  ? isDark
                    ? 'bg-zinc-900 text-white'
                    : 'bg-white text-slate-900 shadow-2xs'
                  : subtle
              }`}
            >
              <Sliders className="w-3.5 h-3.5" />
              Geführter Assistent
            </button>
            <button
              type="button"
              onClick={() => setViewMode('expert')}
              className={`px-2.5 py-1 rounded-md font-medium inline-flex items-center gap-1.5 transition-colors ${
                viewMode === 'expert'
                  ? isDark
                    ? 'bg-zinc-900 text-white'
                    : 'bg-white text-slate-900 shadow-2xs'
                  : subtle
              }`}
            >
              <Terminal className="w-3.5 h-3.5" />
              Experten-Checkliste
            </button>
          </div>
          <button
            type="button"
            disabled={loading || !isLiveMode}
            onClick={() => void loadStatus()}
            className={`px-3 py-2 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap ${btnSecondary} disabled:opacity-50`}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Aktualisieren
          </button>
        </div>
      </div>

      {viewMode === 'guided' ? (
        <div className="space-y-5">
          {!isLiveMode && (
            <div className={`text-xs rounded-lg p-3 border ${isDark ? 'border-zinc-800 bg-black text-zinc-400' : 'border-slate-200 bg-slate-50 text-slate-600'}`}>
              Live-Host-Modus inaktiv. Auf dem Arch-Linux-Host erstellt und überwacht dieses Modul echte systemd-Timer, zeigt fehlgeschlagene Dienste sofort an und liest deren journalctl-Ausgabe direkt aus.
            </div>
          )}

          {/* Active Failure Alert Banner */}
          {(status?.failedUnits || []).length > 0 && (
            <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-4 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-red-400">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                Fehler-Alarm: {status!.failedUnits.length} fehlgeschlagene systemd-Einheit(en) erkannt (Exit-Code ≠ 0)
              </div>
              <div className="space-y-2">
                {status!.failedUnits.map((fu) => (
                  <div key={fu.unit} className={`rounded border p-2.5 text-xs ${isDark ? 'border-red-500/30 bg-black/70' : 'border-red-200 bg-white'}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-red-400">{fu.unit}</span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busyKey !== null}
                          onClick={() => void execute(`retry:${fu.unit}`, { action: 'run_now', unit: fu.unit })}
                          className={`px-2 py-1 rounded text-[11px] ${btnSecondary}`}
                        >
                          Erneut starten
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void execute(`log:${fu.unit}`, { action: 'inspect_logs', unit: fu.unit }, (res) => {
                              setLogUnit(fu.unit);
                              setLogText(res.logs || '');
                            })
                          }
                          className={`px-2 py-1 rounded text-[11px] ${btnSecondary}`}
                        >
                          Journal öffnen
                        </button>
                      </div>
                    </div>
                    {fu.lastLog && (
                      <pre className="mt-1.5 text-[11px] font-mono text-zinc-400 whitespace-pre-wrap overflow-x-auto">
                        {fu.lastLog}
                      </pre>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {error && (
            <div className="text-xs rounded-lg p-3 border border-red-500/40 bg-red-500/10 text-red-400">
              Fehler: {error}
            </div>
          )}
          {feedback && (
            <div className="text-xs rounded-lg p-3 border border-emerald-500/40 bg-emerald-500/10 text-emerald-400">
              {feedback}
            </div>
          )}

          {/* 1-Klick Wartungs-Zeitplan-Pakete */}
          <div className="space-y-2">
            <div className="text-xs font-semibold">1-Klick Wartungs-Zeitplan-Pakete</div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              {MAINTENANCE_BUNDLES.map((bundle) => (
                <button
                  key={bundle.id}
                  type="button"
                  disabled={busyKey !== null}
                  onClick={() => {
                    setSlug(bundle.slug);
                    setTaskPreset(bundle.taskPreset);
                    setOnCalendar(bundle.onCalendar);
                    void execute(`bundle:${bundle.id}`, {
                      action: 'create_timer',
                      slug: bundle.slug,
                      taskPreset: bundle.taskPreset,
                      onCalendar: bundle.onCalendar,
                    });
                  }}
                  className={`text-left px-3 py-2.5 rounded-lg border transition-colors ${
                    isDark
                      ? 'border-zinc-800 bg-black hover:border-sky-500/70'
                      : 'border-slate-200 bg-slate-50 hover:border-sky-500'
                  }`}
                >
                  <div className="text-xs font-semibold">{bundle.title}</div>
                  <div className={`text-[11px] mt-0.5 ${subtle}`}>{bundle.detail}</div>
                </button>
              ))}
            </div>
          </div>

          {/* 1-Klick NAS Wartungs-Vorlagen (Scrub, Snapshots, Backup, Updates, TRIM) */}
          <div className="space-y-2">
            <div className="text-xs font-semibold">1-Klick NAS Wartungs-Vorlagen</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
              {QUICK_NAS_TEMPLATES.map((tpl) => {
                const active = taskPreset === tpl.taskPreset;
                return (
                  <button
                    key={tpl.slug}
                    type="button"
                    onClick={() => {
                      setSlug(tpl.slug);
                      setTaskPreset(tpl.taskPreset);
                      setOnCalendar(tpl.onCalendar);
                    }}
                    className={`text-left px-3 py-2.5 rounded-lg border transition-colors ${
                      active
                        ? 'border-sky-500 bg-sky-500/10'
                        : isDark
                        ? 'border-zinc-800 bg-black hover:border-zinc-700'
                        : 'border-slate-200 bg-slate-50 hover:border-slate-300'
                    }`}
                  >
                    <div className="text-xs font-semibold truncate">{tpl.label}</div>
                    <div className={`text-[11px] font-mono mt-0.5 ${subtle}`}>{tpl.detail}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Create New Timer + Alert Config */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className={`lg:col-span-7 rounded-lg border p-4 space-y-3 ${isDark ? 'border-zinc-800 bg-black' : 'border-slate-200 bg-slate-50'}`}>
              <div className="text-xs font-semibold">Neue geplante systemd-Aufgabe anlegen</div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className={`block text-[11px] mb-1 ${subtle}`}>Aufgaben-Slug (arctis-task-…)</label>
                  <input
                    type="text"
                    value={slug}
                    onChange={(e) => setSlug(e.target.value)}
                    placeholder="zfs-scrub"
                    className={`w-full px-3 py-1.5 rounded-lg text-xs font-mono outline-none ${inputCls}`}
                  />
                </div>
                <div>
                  <label className={`block text-[11px] mb-1 ${subtle}`}>OnCalendar-Zeitplan</label>
                  <input
                    type="text"
                    value={onCalendar}
                    onChange={(e) => setOnCalendar(e.target.value)}
                    placeholder="daily oder *-*-* 03:30:00"
                    className={`w-full px-3 py-1.5 rounded-lg text-xs font-mono outline-none ${inputCls}`}
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {CALENDAR_PRESETS.map((cp) => (
                  <button
                    key={cp.value}
                    type="button"
                    onClick={() => setOnCalendar(cp.value)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors whitespace-nowrap ${
                      onCalendar === cp.value
                        ? 'border-sky-500 bg-sky-500/15 text-sky-400'
                        : isDark
                        ? 'border-zinc-800 text-zinc-400 hover:text-zinc-200'
                        : 'border-slate-200 text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {cp.label}
                  </button>
                ))}
              </div>
              <div>
                <label className={`block text-[11px] mb-1 ${subtle}`}>Geprüfte Wartungs-Aufgabe</label>
                <select
                  value={taskPreset}
                  onChange={(e) => setTaskPreset(e.target.value)}
                  className={`w-full px-3 py-1.5 rounded-lg text-xs outline-none ${inputCls}`}
                >
                  {(
                    status?.taskPresets || [
                      { key: 'zfs_scrub', label: 'ZFS Pool-Scrub (Integritätsprüfung)', description: '' },
                      { key: 'btrfs_scrub', label: 'Btrfs Pool-Scrub (Prüfsummen-Check)', description: '' },
                      { key: 'snapshot_auto', label: 'Automatische ZFS/Btrfs-Snapshots & Aufbewahrung', description: '' },
                      { key: 'backup_sync', label: 'Geplanter Backup- & Rsync/Restic-Sync', description: '' },
                      { key: 'nvme_fstrim', label: 'SSD / NVMe TRIM (fstrim -av)', description: '' },
                      { key: 'pacman_check', label: 'Arch-Paket- & Kernel-Vorcheck', description: '' },
                      { key: 'smart_short', label: 'S.M.A.R.T. Laufwerks-Check', description: '' },
                      { key: 'restore_drill', label: 'Automatisierter Restore-Drill', description: '' },
                      { key: 'bitrot_verify', label: 'Bit-Rot Prüfsummen-Verifikation', description: '' },
                      { key: 'container_backup', label: 'Docker-Stack-Sicherung', description: '' },
                      { key: 'cloud_sync', label: 'Cloud-Zwei-Wege-Sync', description: '' },
                      { key: 'health_report', label: 'System-Gesundheitsbericht senden', description: '' },
                      { key: 'journal_vacuum', label: 'Journald-Logs bereinigen (14 Tage)', description: '' },
                    ]
                  ).map((p) => (
                    <option key={p.key} value={p.key}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={busyKey !== null || !slug.trim()}
                  onClick={() => void execute('create_timer', { action: 'create_timer', slug, taskPreset, onCalendar })}
                  className="px-4 py-1.5 rounded-lg text-xs font-medium bg-sky-600 hover:bg-sky-500 text-white inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {busyKey === 'create_timer' ? 'Erstelle Timer…' : 'Timer aktivieren'}
                </button>
              </div>
            </div>

            <div className={`lg:col-span-5 rounded-lg border p-4 space-y-3 ${isDark ? 'border-zinc-800 bg-black' : 'border-slate-200 bg-slate-50'}`}>
              <div className="flex items-center gap-1.5 text-xs font-semibold">
                <Bell className="w-3.5 h-3.5 text-sky-400" />
                Fehler-Alarm-Benachrichtigung
              </div>
              <div>
                <label className={`block text-[11px] mb-1 ${subtle}`}>Alarm-E-Mail (msmtp)</label>
                <input
                  type="email"
                  value={alertEmail}
                  onChange={(e) => setAlertEmail(e.target.value)}
                  placeholder="admin@beispiel.de"
                  className={`w-full px-3 py-1.5 rounded-lg text-xs outline-none ${inputCls}`}
                />
              </div>
              <div>
                <label className={`block text-[11px] mb-1 ${subtle}`}>Webhook-URL (ntfy / Gotify / Discord)</label>
                <input
                  type="url"
                  value={webhookUrl}
                  onChange={(e) => setWebhookUrl(e.target.value)}
                  placeholder="https://ntfy.sh/arctis-alert"
                  className={`w-full px-3 py-1.5 rounded-lg text-xs font-mono outline-none ${inputCls}`}
                />
              </div>
              <div className="flex items-center justify-between gap-2 pt-1">
                <label className="flex items-center gap-2 text-xs cursor-pointer select-none">
                  <input type="checkbox" checked={alertOnFailure} onChange={(e) => setAlertOnFailure(e.target.checked)} />
                  Bei Exit-Code ≠ 0 warnen
                </label>
                <button
                  type="button"
                  disabled={busyKey !== null}
                  onClick={() => void execute('save_alerts', { action: 'save_alerts', alertEmail, webhookUrl, alertOnFailure })}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium ${btnSecondary} disabled:opacity-50`}
                >
                  Speichern
                </button>
              </div>
            </div>
          </div>

          {/* Active Systemd Timers Table */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-semibold">Aktive systemd-Timer auf dem Host</h4>
              <label className={`flex items-center gap-2 text-xs cursor-pointer select-none ${subtle}`}>
                <input type="checkbox" checked={filterArctisOnly} onChange={(e) => setFilterArctisOnly(e.target.checked)} />
                Nur ArctisOS-Timer anzeigen
              </label>
            </div>

            {visibleTimers.length === 0 ? (
              <div className={`text-xs py-6 text-center border border-dashed rounded-lg ${isDark ? 'border-zinc-800 text-zinc-500' : 'border-slate-300 text-slate-500'}`}>
                Keine passenden systemd-Timer gefunden.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left border-collapse">
                  <thead>
                    <tr className={`border-b ${isDark ? 'border-zinc-800 text-zinc-400' : 'border-slate-200 text-slate-500'}`}>
                      <th className="py-2 pr-3 font-medium">Timer-Unit</th>
                      <th className="py-2 pr-3 font-medium">Nächster Lauf</th>
                      <th className="py-2 pr-3 font-medium">Letzter Lauf</th>
                      <th className="py-2 font-medium text-right">Steuerung</th>
                    </tr>
                  </thead>
                  <tbody className={`divide-y ${isDark ? 'divide-zinc-900' : 'divide-slate-100'}`}>
                    {visibleTimers.map((t) => (
                      <tr key={t.unit} className={isDark ? 'hover:bg-zinc-900/50' : 'hover:bg-slate-50'}>
                        <td className="py-2 pr-3 font-mono text-[11px]">
                          <div className="font-medium">{t.unit}</div>
                          <div className={subtle}>{t.activates}</div>
                        </td>
                        <td className="py-2 pr-3 font-mono tabular-nums text-[11px]">
                          <div>{t.nextRun}</div>
                          <div className={subtle}>{t.left}</div>
                        </td>
                        <td className="py-2 pr-3 font-mono tabular-nums text-[11px]">
                          <div>{t.lastRun}</div>
                          <div className={subtle}>{t.passed}</div>
                        </td>
                        <td className="py-2 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={busyKey !== null}
                              onClick={() => void execute(`run:${t.unit}`, { action: 'run_now', unit: t.unit })}
                              className={`p-1.5 rounded ${btnSecondary}`}
                              title="Sofort ausführen"
                            >
                              <Play className="w-3.5 h-3.5 text-emerald-400" />
                            </button>
                            <button
                              type="button"
                              disabled={busyKey !== null}
                              onClick={() => void execute(`pause:${t.unit}`, { action: 'toggle_timer', unit: t.unit, enable: false })}
                              className={`p-1.5 rounded ${btnSecondary}`}
                              title="Pausieren"
                            >
                              <Pause className="w-3.5 h-3.5 text-amber-400" />
                            </button>
                            <button
                              type="button"
                              disabled={busyKey !== null}
                              onClick={() =>
                                void execute(`logs:${t.unit}`, { action: 'inspect_logs', unit: t.unit }, (res) => {
                                  setLogUnit(res.unit || t.unit);
                                  setLogText(res.logs || '');
                                })
                              }
                              className={`p-1.5 rounded ${btnSecondary}`}
                              title="Ausführungsprotokoll"
                            >
                              <ScrollText className="w-3.5 h-3.5 text-sky-400" />
                            </button>
                            {t.unit.startsWith('arctis-task-') && (
                              confirmDeleteUnit === t.unit ? (
                                <button
                                  type="button"
                                  disabled={busyKey !== null}
                                  onClick={() => {
                                    setConfirmDeleteUnit(null);
                                    void execute(`del:${t.unit}`, { action: 'delete_timer', unit: t.unit, confirmDelete: true });
                                  }}
                                  className="px-2 py-1 rounded text-[11px] font-medium bg-red-600 text-white"
                                >
                                  Löschen?
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteUnit(t.unit)}
                                  className={`p-1.5 rounded ${btnSecondary}`}
                                  title="Timer löschen"
                                >
                                  <Trash2 className="w-3.5 h-3.5 text-red-400" />
                                </button>
                              )
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {logUnit && (
            <div className={`rounded-lg border p-3 space-y-2 ${isDark ? 'border-zinc-800 bg-black' : 'border-slate-200 bg-slate-50'}`}>
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium">
                  Journald-Protokoll: <span className="font-mono text-sky-400">{logUnit}</span>
                </span>
                <button type="button" onClick={() => setLogUnit(null)} className={`px-2 py-1 rounded text-xs ${btnSecondary}`}>
                  Schließen
                </button>
              </div>
              <pre className="text-[11px] font-mono leading-relaxed max-h-56 overflow-auto whitespace-pre-wrap text-zinc-300 bg-[#050505] p-3 rounded border border-zinc-900">
                {logText || '(keine Einträge)'}
              </pre>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div className={`rounded-lg border p-4 space-y-2.5 ${isDark ? 'border-zinc-800 bg-black' : 'border-slate-200 bg-slate-50'}`}>
            <div className="text-xs font-semibold flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-sky-400" />
              Experten-Checkliste: Systemd-Timer &amp; Wartungs-Automatisierung
            </div>
            <ul className="space-y-2 text-xs">
              {TIMER_EXPERT_CHECKLIST.map((item, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className={`rounded-lg border p-4 space-y-2.5 ${isDark ? 'border-zinc-800 bg-black' : 'border-slate-200 bg-slate-50'}`}>
            <div className="text-xs font-semibold flex items-center gap-1.5">
              <Terminal className="w-4 h-4 text-sky-400" />
              Arch Linux CLI-Befehle (systemctl · systemd-analyze · journalctl)
            </div>
            <div className="space-y-2">
              {TIMER_CLI_COMMANDS.map((entry) => (
                <div
                  key={entry.cmd}
                  className={`flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg border ${
                    isDark ? 'border-zinc-800 bg-[#050505]' : 'border-slate-200 bg-white'
                  }`}
                >
                  <div className="min-w-0">
                    <div className={`text-[11px] font-medium ${subtle}`}>{entry.label}</div>
                    <code className="text-xs font-mono break-all">{entry.cmd}</code>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyCli(entry.cmd)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md shrink-0 ${btnSecondary}`}
                  >
                    {copiedCmd === entry.cmd ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                    Kopieren
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
