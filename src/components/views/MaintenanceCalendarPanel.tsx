import React, { useEffect, useState } from 'react';
import {
  CalendarClock,
  Play,
  Plus,
  Trash2,
  Save,
  RefreshCw,
  CheckCircle2,
  ShieldCheck,
  Sparkles,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import {
  MaintenanceCalendarConfig,
  MaintenanceScheduleJob,
  NasState,
} from '../../types/nas';
import { executeLiveAction, LiveConnectionMode } from '../../utils/liveHostClient';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface MaintenanceCalendarPanelProps {
  state: NasState;
  onUpdateMaintenanceCalendar: (cfg: MaintenanceCalendarConfig) => void;
  onNotify: (msg: string) => void;
  connectionMode?: LiveConnectionMode;
  adminToken?: string | null;
  onRequireAuth?: () => void;
  initialViewMode?: DualViewMode;
}

const DEFAULT_CALENDAR: MaintenanceCalendarConfig = {
  enabled: false,
  avoidBackupWindows: true,
  alertEmail: '',
  jobs: [],
};

const WEEKDAY_LABELS: Record<MaintenanceScheduleJob['weekday'], string> = {
  Mon: 'Montag',
  Tue: 'Dienstag',
  Wed: 'Mittwoch',
  Thu: 'Donnerstag',
  Fri: 'Freitag',
  Sat: 'Samstag',
  Sun: 'Sonntag',
};

function friendlyKind(kind: MaintenanceScheduleJob['kind']): string {
  switch (kind) {
    case 'zfs-scrub':
      return 'Daten-Prüfung (ZFS Scrub)';
    case 'btrfs-scrub':
      return 'Daten-Prüfung (Btrfs Scrub)';
    case 'smart-short':
      return 'Festplatten-Schnelltest (SMART)';
    case 'smart-long':
      return 'Tiefenprüfung aller Sektoren (SMART Lang)';
  }
}

export const MaintenanceCalendarPanel: React.FC<MaintenanceCalendarPanelProps> = ({
  state,
  onUpdateMaintenanceCalendar,
  onNotify,
  connectionMode = 'preview',
  adminToken = null,
  onRequireAuth,
  initialViewMode = 'guided',
}) => {
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const [draft, setDraft] = useState<MaintenanceCalendarConfig>(
    state.maintenanceCalendar || DEFAULT_CALENDAR
  );
  const [saving, setSaving] = useState(false);
  const [runningId, setRunningId] = useState<string | null>(null);
  const [statusLoading, setStatusLoading] = useState(false);
  const [showTechDetails, setShowTechDetails] = useState(false);
  const [showCustomForm, setShowCustomForm] = useState(false);
  const [liveStatus, setLiveStatus] = useState<{
    timersRaw: string;
    zpoolStatus: string;
    btrfsScrubs: Array<{ pool: string; mountpoint: string; status: string }>;
    smartSelfTests: Array<{ devicePath: string; model: string; latestTest: string }>;
  } | null>(null);

  // Custom job form
  const [newLabel, setNewLabel] = useState('');
  const [newKind, setNewKind] = useState<MaintenanceScheduleJob['kind']>('smart-short');
  const [newTarget, setNewTarget] = useState('ALL_DISKS');
  const [newCadence, setNewCadence] = useState<MaintenanceScheduleJob['cadence']>('weekly');
  const [newWeekday, setNewWeekday] = useState<MaintenanceScheduleJob['weekday']>('Sun');
  const [newTime, setNewTime] = useState('03:00');
  const [newStagger, setNewStagger] = useState(15);

  useEffect(() => {
    setDraft(state.maintenanceCalendar || DEFAULT_CALENDAR);
  }, [state.maintenanceCalendar]);

  const fetchLiveStatus = async () => {
    if (connectionMode !== 'live-host') return;
    setStatusLoading(true);
    try {
      const res = await executeLiveAction(adminToken, 'maintenance_schedule_action', {
        subAction: 'fetch_status',
      });
      if (res.output) {
        setLiveStatus(JSON.parse(res.output));
      }
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
      }
    } finally {
      setStatusLoading(false);
    }
  };

  useEffect(() => {
    void fetchLiveStatus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connectionMode]);

  const saveCalendar = async (nextCfg: MaintenanceCalendarConfig) => {
    if (connectionMode !== 'live-host') {
      onUpdateMaintenanceCalendar(nextCfg);
      onNotify('Pflege- & Prüfplan (Vorschau) gespeichert.');
      return;
    }
    setSaving(true);
    try {
      const res = await executeLiveAction(adminToken, 'maintenance_schedule_action', {
        subAction: 'save_schedules',
        config: nextCfg,
      });
      onUpdateMaintenanceCalendar(nextCfg);
      onNotify(res.message || 'Automatische Festplatten-Pflege auf dem NAS aktiviert.');
      await fetchLiveStatus();
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
      } else {
        onNotify(err instanceof Error ? err.message : 'Speichern fehlgeschlagen.');
      }
    } finally {
      setSaving(false);
    }
  };

  const applyOneClickWizard = (profile: 'recommended' | 'home-quiet' | 'business') => {
    const jobs: MaintenanceScheduleJob[] = [];
    // Add automatic pool scrub for every real ZFS or Btrfs pool
    state.pools.forEach((p, idx) => {
      if (p.fsType === 'ZFS') {
        jobs.push({
          id: `auto-zfs-${idx + 1}`,
          label: `Daten-Prüfung für Speicherpool „${p.name}“`,
          kind: 'zfs-scrub',
          target: p.name,
          cadence: profile === 'business' ? 'weekly' : 'monthly',
          weekday: 'Sun',
          time: '02:00',
          staggerMinutes: 0,
          alertOnError: true,
          enabled: true,
          lastResult: 'Ausstehend',
        });
      } else if (p.fsType === 'Btrfs' && p.mountpoint && p.mountpoint !== '/') {
        jobs.push({
          id: `auto-btrfs-${idx + 1}`,
          label: `Daten-Prüfung für Speicherpool „${p.name}“`,
          kind: 'btrfs-scrub',
          target: p.mountpoint,
          cadence: profile === 'business' ? 'weekly' : 'monthly',
          weekday: 'Sun',
          time: '02:30',
          staggerMinutes: 0,
          alertOnError: true,
          enabled: true,
          lastResult: 'Ausstehend',
        });
      }
    });
    jobs.push({
      id: 'auto-smart-short',
      label: 'Wöchentlicher Laufwerk-Schnelltest (Alle Festplatten)',
      kind: 'smart-short',
      target: 'ALL_DISKS',
      cadence: 'weekly',
      weekday: profile === 'home-quiet' ? 'Sun' : 'Wed',
      time: '03:15',
      staggerMinutes: 15,
      alertOnError: true,
      enabled: true,
      lastResult: 'Ausstehend',
    });
    if (profile !== 'home-quiet') {
      jobs.push({
        id: 'auto-smart-long',
        label: 'Monatliche Tiefenprüfung (Alle Festplatten)',
        kind: 'smart-long',
        target: 'ALL_DISKS',
        cadence: 'monthly',
        weekday: 'Sat',
        time: '01:00',
        staggerMinutes: 20,
        alertOnError: true,
        enabled: true,
        lastResult: 'Ausstehend',
      });
    }
    const nextCfg: MaintenanceCalendarConfig = {
      enabled: true,
      avoidBackupWindows: true,
      alertEmail: draft.alertEmail,
      jobs,
    };
    setDraft(nextCfg);
    void saveCalendar(nextCfg);
  };

  const handleRunNow = async (job: MaintenanceScheduleJob) => {
    if (connectionMode !== 'live-host') {
      onNotify(`Vorschau: „${job.label}“ wird auf dem echten NAS im Hintergrund gestartet.`);
      return;
    }
    setRunningId(job.id);
    try {
      const res = await executeLiveAction(adminToken, 'maintenance_schedule_action', {
        subAction: 'run_now',
        kind: job.kind,
        target: job.target,
      });
      onNotify(res.message || 'Prüfung wurde im Hintergrund gestartet.');
      await fetchLiveStatus();
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
      } else {
        onNotify(err instanceof Error ? err.message : 'Starten fehlgeschlagen.');
      }
    } finally {
      setRunningId(null);
    }
  };

  const handleAddJob = (e: React.FormEvent) => {
    e.preventDefault();
    const target = newTarget.trim();
    if (!target) return;
    const job: MaintenanceScheduleJob = {
      id: `m-${Date.now().toString(36)}`,
      label: newLabel.trim() || `${friendlyKind(newKind)} (${target === 'ALL_DISKS' ? 'Alle Laufwerke' : target})`,
      kind: newKind,
      target,
      cadence: newCadence,
      weekday: newWeekday,
      time: newTime,
      staggerMinutes: newKind.startsWith('smart-') ? newStagger : 0,
      alertOnError: true,
      enabled: true,
      lastResult: 'Ausstehend',
    };
    setDraft((prev) => ({ ...prev, enabled: true, jobs: [...prev.jobs, job] }));
    setNewLabel('');
    setShowCustomForm(false);
  };

  const enabledMaintenanceJobs = draft.jobs.filter((j) => j.enabled).length;

  return (
    <div className="space-y-6">
      <DualViewStudioBanner
        title="Wartungs-Kalender & Scrub/SMART-Autopilot"
        subtitle="Gestaffelte ZFS-/Btrfs-Scrubs und SMART-Selbsttests im Nachtfenster mit Backup-Kollisionsschutz."
        versionTag="v3.7.0 Polusa Alaudo"
        mode={studioMode}
        onModeChange={setStudioMode}
        onNotify={onNotify}
        reportFilename="arctis-maintenance-calendar-report.txt"
        buildReportText={() =>
          [
            'ArctisOS NAS — Wartungs-Kalender Prüfbericht',
            `Plan aktiv: ${draft.enabled ? 'Ja' : 'Nein'}`,
            `Backup-Fenster schützen: ${draft.avoidBackupWindows ? 'Ja' : 'Nein'}`,
            `Aktive Aufgaben: ${enabledMaintenanceJobs} / ${draft.jobs.length}`,
            ...draft.jobs.map(
              (j) => `- ${j.label} (${j.kind}) · ${j.cadence} ${j.weekday} ${j.time} · Ziel: ${j.target}`
            ),
          ].join('\n')
        }
        kpis={[
          {
            label: 'Autopilot-Status',
            value: draft.enabled ? 'Aktiv' : 'Pausiert',
            sublabel: draft.avoidBackupWindows ? 'Backup-Schutz an' : 'Ohne Sperrfenster',
            tone: draft.enabled ? 'ok' : 'warn',
          },
          {
            label: 'Aktive Prüfjobs',
            value: `${enabledMaintenanceJobs} / ${draft.jobs.length}`,
            sublabel: 'Scrub & SMART',
          },
          {
            label: 'Speicher-Pools',
            value: String(state.pools.length),
            sublabel: 'ZFS / Btrfs erkannt',
          },
          {
            label: 'Host-Modus',
            value: connectionMode === 'live-host' ? 'Live-Timer' : 'Vorschau',
            sublabel: 'systemd-timer',
          },
        ]}
        templates={[
          {
            id: 'tpl-maint-recommended',
            title: 'Rundum-Sorglos-Plan',
            description: 'Monatlicher Pool-Scrub plus wöchentlicher SMART-Schnelltest und monatliche Tiefenprüfung.',
            actionLabel: 'Standard anwenden',
            onApply: () => applyOneClickWizard('recommended'),
          },
          {
            id: 'tpl-maint-quiet',
            title: 'Zuhause & Leise',
            description: 'Schonender Sonntags-Check mit minimaler Festplatten-Aktivität für Wohnräume.',
            actionLabel: 'Leise aktivieren',
            onApply: () => applyOneClickWizard('home-quiet'),
          },
          {
            id: 'tpl-maint-business',
            title: 'Büro-Vollprüfung',
            description: 'Wöchentlicher ZFS-/Btrfs-Scrub und gestaffelte SMART-Tiefenprüfung für kritische Daten.',
            actionLabel: 'Büro-Plan setzen',
            onApply: () => applyOneClickWizard('business'),
          },
        ]}
        expertChecks={[
          {
            id: 'chk-maint-timers',
            title: 'Alle aktiven Systemd-Timer prüfen',
            description: 'Listet nächste Ausführungszeiten sämtlicher Wartungs- und Scrub-Timer.',
            command: 'systemctl list-timers --all',
          },
          {
            id: 'chk-maint-zpool',
            title: 'ZFS Scrub- & Prüfsummenstatus',
            description: 'Zeigt den letzten ZFS-Scrub-Durchlauf sowie etwaige reparierte Blöcke.',
            command: 'zpool status -v',
          },
          {
            id: 'chk-maint-smart',
            title: 'SMART Selbsttest-Protokoll lesen',
            description: 'Zeigt die Ergebnisse vergangener Kurz- und Langtests auf der Systemplatte.',
            command: 'smartctl -l selftest /dev/sda',
          },
        ]}
      />
      {/* 1-Click Guided Maintenance Wizard (Synology/QNAP Style) */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              1-Klick-Assistent: Automatische Festplatten- &amp; Daten-Pflege
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Erkennt schleichende Datenfehler und drohende Festplatten-Defekte frühzeitig — läuft nachts leise im Hintergrund, ohne Ihre Arbeit zu verlangsamen.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <button
            type="button"
            disabled={saving}
            onClick={() => applyOneClickWizard('recommended')}
            className="text-left p-4 rounded-xl border-2 border-[#0067C0]/70 bg-blue-50/50 dark:bg-blue-950/25 hover:bg-blue-50 dark:hover:bg-blue-950/40 transition-colors space-y-1"
          >
            <div className="text-xs font-semibold text-[#0067C0] dark:text-[#4CC2FF]">Empfohlen (Standard)</div>
            <div className="text-xs text-slate-800 dark:text-slate-200 font-medium">Rundum-Sorglos-Plan</div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Monatliche Daten-Prüfung + wöchentlicher Schnelltest &amp; monatliche Tiefenprüfung nachts.
            </p>
          </button>

          <button
            type="button"
            disabled={saving}
            onClick={() => applyOneClickWizard('home-quiet')}
            className="text-left p-4 rounded-xl border border-slate-200 dark:border-white/[0.1] hover:border-[#0067C0]/60 transition-colors space-y-1"
          >
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">Zuhause &amp; Leise</div>
            <div className="text-xs text-slate-800 dark:text-slate-200 font-medium">Schonender Sonntags-Check</div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Prüft nur Sonntag nachts mit geringster Festplatten-Aktivität (ideal fürs Wohnzimmer).
            </p>
          </button>

          <button
            type="button"
            disabled={saving}
            onClick={() => applyOneClickWizard('business')}
            className="text-left p-4 rounded-xl border border-slate-200 dark:border-white/[0.1] hover:border-[#0067C0]/60 transition-colors space-y-1"
          >
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">Büro &amp; Wichtige Daten</div>
            <div className="text-xs text-slate-800 dark:text-slate-200 font-medium">Wöchentliche Vollprüfung</div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Wöchentlicher Pool-Scrub + gestaffelte Laufwerkstests für maximale Datensicherheit.
            </p>
          </button>
        </div>
      </section>

      {/* Active Schedule Overview */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <CalendarClock className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
            <div>
              <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                Ihr aktiver Prüfplan ({draft.jobs.filter((j) => j.enabled).length} aktiv)
              </h4>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowCustomForm((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-700 dark:text-slate-200"
            >
              <Plus className="w-3.5 h-3.5" />
              Eigene Aufgabe
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void saveCalendar(draft)}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] rounded-lg disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Speichere...' : 'Plan speichern'}
            </button>
          </div>
        </div>

        <label className="flex items-center gap-2 text-xs font-medium text-slate-800 dark:text-slate-200 cursor-pointer">
          <input
            type="checkbox"
            checked={draft.enabled}
            onChange={(e) => setDraft({ ...draft, enabled: e.target.checked })}
            className="rounded border-slate-300"
          />
          Automatische Prüfungen im Hintergrund einschalten (schont laufende Backups)
        </label>

        <div className="space-y-2.5">
          {draft.jobs.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-400 border border-dashed border-slate-200 dark:border-white/[0.1] rounded-lg">
              Noch kein Prüfplan eingerichtet — wählen Sie oben einfach eine der 3 Vorlagen mit 1 Klick!
            </div>
          ) : (
            draft.jobs.map((job) => (
              <div
                key={job.id}
                className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.09] bg-slate-50/50 dark:bg-white/[0.02]"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={job.enabled}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          jobs: draft.jobs.map((x) => (x.id === job.id ? { ...x, enabled: e.target.checked } : x)),
                        })
                      }
                      className="rounded border-slate-300"
                    />
                    <span className="text-xs font-semibold text-slate-900 dark:text-white">{job.label}</span>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {friendlyKind(job.kind)} · {job.cadence === 'monthly' ? '1× pro Monat' : 'Jede Woche'} ({WEEKDAY_LABELS[job.weekday]} um {job.time} Uhr)
                    {job.target === 'ALL_DISKS' ? ' · Alle Festplatten nacheinander' : ` · Ziel: ${job.target}`}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={runningId === job.id}
                    onClick={() => void handleRunNow(job)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-white/[0.06]"
                  >
                    <Play className="w-3 h-3" />
                    {runningId === job.id ? 'Starte...' : 'Jetzt prüfen'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDraft({ ...draft, jobs: draft.jobs.filter((x) => x.id !== job.id) })}
                    className="p-1.5 text-slate-400 hover:text-red-500 rounded-lg"
                    title="Aufgabe entfernen"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Optional Custom Job Form */}
        {showCustomForm && (
          <form
            onSubmit={handleAddJob}
            className="p-4 rounded-lg bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/[0.09] grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs"
          >
            <div>
              <label className="block text-slate-500 mb-1">Name der Aufgabe</label>
              <input
                type="text"
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                placeholder="z.B. Monats-Gesundheitscheck"
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-black text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-slate-500 mb-1">Art der Prüfung</label>
              <select
                value={newKind}
                onChange={(e) => {
                  const k = e.target.value as MaintenanceScheduleJob['kind'];
                  setNewKind(k);
                  if (k === 'zfs-scrub') setNewTarget(state.pools.find((p) => p.fsType === 'ZFS')?.name || 'tank');
                  else if (k === 'btrfs-scrub') setNewTarget(state.pools.find((p) => p.fsType === 'Btrfs')?.mountpoint || '/srv/storage');
                  else setNewTarget('ALL_DISKS');
                }}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-black text-slate-900 dark:text-white"
              >
                <option value="smart-short">Festplatten-Schnelltest (empfohlen)</option>
                <option value="smart-long">Festplatten-Tiefenprüfung</option>
                <option value="zfs-scrub">ZFS Daten-Prüfung (Scrub)</option>
                <option value="btrfs-scrub">Btrfs Daten-Prüfung (Scrub)</option>
              </select>
            </div>
            <div>
              <label className="block text-slate-500 mb-1">Ziel (Pool oder Laufwerke)</label>
              <input
                type="text"
                value={newTarget}
                onChange={(e) => setNewTarget(e.target.value)}
                className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-black text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-slate-500 mb-1">Wie oft?</label>
              <select
                value={newCadence}
                onChange={(e) => setNewCadence(e.target.value as MaintenanceScheduleJob['cadence'])}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-black text-slate-900 dark:text-white"
              >
                <option value="weekly">Jede Woche</option>
                <option value="monthly">1× im Monat</option>
              </select>
            </div>
            <div className="flex gap-2">
              <div className="flex-1">
                <label className="block text-slate-500 mb-1">Wochentag</label>
                <select
                  value={newWeekday}
                  onChange={(e) => setNewWeekday(e.target.value as MaintenanceScheduleJob['weekday'])}
                  className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-black text-slate-900 dark:text-white"
                >
                  {Object.entries(WEEKDAY_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
              </div>
              <div className="w-24">
                <label className="block text-slate-500 mb-1">Uhrzeit</label>
                <input
                  type="time"
                  value={newTime}
                  onChange={(e) => setNewTime(e.target.value)}
                  className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-black text-slate-900 dark:text-white"
                />
              </div>
            </div>
            <div className="flex items-end gap-2">
              {newKind.startsWith('smart-') && (
                <div className="flex-1">
                  <label className="block text-slate-500 mb-1">Pause zw. Disks (Min.)</label>
                  <input
                    type="number"
                    min={0}
                    max={120}
                    value={newStagger}
                    onChange={(e) => setNewStagger(Number(e.target.value) || 0)}
                    className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-black text-slate-900 dark:text-white"
                  />
                </div>
              )}
              <button
                type="submit"
                className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#0067C0] rounded-lg"
              >
                Hinzufügen
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Friendly Drive Health Check Results + Collapsible Tech Drawer */}
      {liveStatus && (
        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-500" />
              Letzte Laufwerks-Prüfungen auf Ihrem NAS
            </h4>
            <button
              type="button"
              onClick={() => void fetchLiveStatus()}
              disabled={statusLoading}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-600 dark:text-slate-300"
            >
              <RefreshCw className={`w-3 h-3 ${statusLoading ? 'animate-spin' : ''}`} />
              Neu laden
            </button>
          </div>

          {liveStatus.smartSelfTests.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {liveStatus.smartSelfTests.map((t) => (
                <div key={t.devicePath} className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.07] text-xs flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 dark:text-white truncate">{t.model} ({t.devicePath})</div>
                    <div className="text-[11px] text-slate-500 truncate">{t.latestTest}</div>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div>
            <button
              type="button"
              onClick={() => setShowTechDetails((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
            >
              {showTechDetails ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              Erweiterte technische Diagnose-Ausgaben anzeigen (optional)
            </button>
            {showTechDetails && (
              <div className="mt-3 space-y-3">
                {liveStatus.zpoolStatus && (
                  <pre className="p-3 rounded-lg bg-slate-950 text-slate-200 text-[11px] font-mono overflow-x-auto max-h-48">
                    {liveStatus.zpoolStatus}
                  </pre>
                )}
                {liveStatus.timersRaw && (
                  <pre className="p-3 rounded-lg bg-slate-950 text-slate-200 text-[11px] font-mono overflow-x-auto max-h-40">
                    {liveStatus.timersRaw}
                  </pre>
                )}
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
};
