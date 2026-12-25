import React, { useEffect, useState } from 'react';
import {
  Moon,
  Sun,
  ShieldCheck,
  Plus,
  Trash2,
  Save,
  RefreshCw,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Clock,
} from 'lucide-react';
import { NasState, PowerScheduleConfig, PowerScheduleRule } from '../../types/nas';
import { executeLiveAction, LiveConnectionMode } from '../../utils/liveHostClient';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface PowerSchedulePanelProps {
  state: NasState;
  onUpdatePowerSchedule: (cfg: PowerScheduleConfig) => void;
  onNotify: (msg: string) => void;
  connectionMode?: LiveConnectionMode;
  adminToken?: string | null;
  onRequireAuth?: () => void;
  initialViewMode?: DualViewMode;
}

const DEFAULT_SCHEDULE: PowerScheduleConfig = {
  enabled: false,
  guardActiveBackups: true,
  guardActiveScrubs: true,
  guardActiveSmb: true,
  maxDeferMinutes: 60,
  rules: [],
};

export const PowerSchedulePanel: React.FC<PowerSchedulePanelProps> = ({
  state,
  onUpdatePowerSchedule,
  onNotify,
  connectionMode = 'preview',
  adminToken = null,
  onRequireAuth,
  initialViewMode = 'guided',
}) => {
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const [draft, setDraft] = useState<PowerScheduleConfig>(
    state.powerSchedule || DEFAULT_SCHEDULE
  );
  const [saving, setSaving] = useState(false);
  const [testingGuard, setTestingGuard] = useState(false);
  const [showHardware, setShowHardware] = useState(false);

  const [rtcwakeAvailable, setRtcwakeAvailable] = useState<boolean>(true);
  const [rtcDeviceAvailable, setRtcDeviceAvailable] = useState<boolean>(true);
  const [activeTimers, setActiveTimers] = useState<string[]>([]);
  const [guardBlocked, setGuardBlocked] = useState<boolean>(false);
  const [guardReasons, setGuardReasons] = useState<string[]>([]);

  useEffect(() => {
    if (state.powerSchedule) setDraft(state.powerSchedule);
  }, [state.powerSchedule]);

  const probeStatus = async (notifyResult = false) => {
    if (connectionMode !== 'live-host') {
      if (notifyResult) {
        onNotify('Vorschau-Check: Kein aktives Backup/Scrub/SMB — NAS dürfte planmäßig schlafen gehen.');
      }
      return;
    }
    setTestingGuard(true);
    try {
      const res = await executeLiveAction(adminToken, 'power_schedule_action', {
        subAction: notifyResult ? 'test_guard' : 'status',
      });
      const d = res.data;
      if (d) {
        setRtcwakeAvailable(Boolean(d.rtcwakeAvailable));
        setRtcDeviceAvailable(Boolean(d.rtcDeviceAvailable));
        setActiveTimers(Array.isArray(d.activeTimers) ? d.activeTimers : []);
        setGuardBlocked(Boolean(d.guard?.blocked));
        setGuardReasons(Array.isArray(d.guard?.reasons) ? d.guard.reasons : []);
        if (d.config) {
          setDraft(d.config);
          onUpdatePowerSchedule(d.config);
        }
      }
      if (notifyResult && res.message) onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
      } else if (notifyResult) {
        onNotify(err instanceof Error ? err.message : 'Statusprüfung fehlgeschlagen.');
      }
    } finally {
      setTestingGuard(false);
    }
  };

  useEffect(() => {
    void probeStatus(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connectionMode]);

  const saveConfig = async (nextCfg: PowerScheduleConfig) => {
    setDraft(nextCfg);
    if (connectionMode !== 'live-host') {
      onUpdatePowerSchedule(nextCfg);
      onNotify('Energie- & Ruhezeitplan (Vorschau) gespeichert.');
      return;
    }
    setSaving(true);
    try {
      const res = await executeLiveAction(adminToken, 'power_schedule_action', {
        subAction: 'save_config',
        config: nextCfg,
      });
      if (res.data?.config) {
        setDraft(res.data.config);
        onUpdatePowerSchedule(res.data.config);
      }
      onNotify(res.message || 'Energie- & Ruhezeitplan gespeichert.');
      await probeStatus(false);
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

  const applyPreset = (preset: 'home' | 'office' | 'weekend') => {
    const rule: PowerScheduleRule =
      preset === 'home'
        ? {
            id: 'nachtruhe-home',
            label: 'Nachtruhe Zuhause',
            action: 'shutdown-and-wake',
            weekdays: 'Mon..Sun',
            shutdownTime: '23:30',
            wakeTime: '07:00',
            enabled: true,
          }
        : preset === 'office'
        ? {
            id: 'buerozeiten',
            label: 'Büro-Ruhezeit (Mo–Fr)',
            action: 'shutdown-and-wake',
            weekdays: 'Mon..Fri',
            shutdownTime: '20:00',
            wakeTime: '07:30',
            enabled: true,
          }
        : {
            id: 'wochenende-sparer',
            label: 'Wochenend-Stromsparer',
            action: 'shutdown-and-wake',
            weekdays: 'Sat,Sun',
            shutdownTime: '00:30',
            wakeTime: '09:00',
            enabled: true,
          };

    const nextCfg: PowerScheduleConfig = {
      ...draft,
      enabled: true,
      guardActiveBackups: true,
      guardActiveScrubs: true,
      guardActiveSmb: true,
      rules: [...draft.rules.filter((r) => r.id !== rule.id), rule],
    };
    void saveConfig(nextCfg);
  };

  const updateRule = (id: string, patch: Partial<PowerScheduleRule>) => {
    setDraft((prev) => ({
      ...prev,
      rules: prev.rules.map((r) => (r.id === id ? { ...r, ...patch } : r)),
    }));
  };

  const removeRule = (id: string) => {
    setDraft((prev) => ({ ...prev, rules: prev.rules.filter((r) => r.id !== id) }));
  };

  const enabledPowerRules = draft.rules.filter((r) => r.enabled).length;

  return (
    <div className="space-y-6">
      <DualViewStudioBanner
        title="Energie-Zeitpläne & RTC-Weck-Autopilot"
        subtitle="Automatisches Herunterfahren und Mainboard-RTC-Aufwecken mit intelligentem Backup-, Scrub- und SMB-Schutz."
        versionTag="v3.7.0 Polusa Alaudo"
        mode={studioMode}
        onModeChange={setStudioMode}
        onNotify={onNotify}
        reportFilename="arctis-power-schedule-report.txt"
        buildReportText={() =>
          [
            'ArctisOS NAS — Energie-Zeitplan Prüfbericht',
            `Zeitplan aktiv: ${draft.enabled ? 'Ja' : 'Nein'}`,
            `Aktive Regeln: ${enabledPowerRules} / ${draft.rules.length}`,
            `Ausschalt-Schutz: Backups=${draft.guardActiveBackups}, Scrubs=${draft.guardActiveScrubs}, SMB=${draft.guardActiveSmb} (max. ${draft.maxDeferMinutes} min)`,
            `RTC-Hardware: rtcwake=${rtcwakeAvailable ? 'OK' : 'Fehlt'}, rtc0=${rtcDeviceAvailable ? 'OK' : 'Fehlt'}`,
            ...draft.rules.map(
              (r) => `- ${r.label} [${r.weekdays}]: Aus ${r.shutdownTime} / Wecken ${r.wakeTime} (${r.action})`
            ),
          ].join('\n')
        }
        kpis={[
          {
            label: 'Ruhezeit-Autopilot',
            value: draft.enabled ? 'Aktiv' : 'Deaktiviert',
            sublabel: `${enabledPowerRules} aktive Regeln`,
            tone: draft.enabled ? 'ok' : 'default',
          },
          {
            label: 'Ausschalt-Schutz',
            value: guardBlocked ? 'Schützt aktiv' : 'Frei',
            sublabel: `Max. Aufschub ${draft.maxDeferMinutes} min`,
            tone: guardBlocked ? 'warn' : 'ok',
          },
          {
            label: 'RTC-Weck-Hardware',
            value: rtcwakeAvailable && rtcDeviceAvailable ? 'Bereit' : 'Prüfen',
            sublabel: '/sys/class/rtc/rtc0',
            tone: rtcwakeAvailable && rtcDeviceAvailable ? 'ok' : 'warn',
          },
          {
            label: 'Systemd-Timer',
            value: String(activeTimers.length),
            sublabel: 'arctis-power*',
          },
        ]}
        templates={[
          {
            id: 'tpl-pwr-home',
            title: 'Nachtruhe Zuhause (23:30 → 07:00)',
            description: 'Tägliches Stromsparen über Nacht mit automatischem Morgen-Start und aktivem Backup-Schutz.',
            actionLabel: 'Nachtruhe setzen',
            onApply: () => applyPreset('home'),
          },
          {
            id: 'tpl-pwr-office',
            title: 'Bürozeiten Mo–Fr (20:00 → 07:30)',
            description: 'Fährt werktags nach Feierabend herunter und startet rechtzeitig vor Arbeitsbeginn.',
            actionLabel: 'Büro-Plan setzen',
            onApply: () => applyPreset('office'),
          },
          {
            id: 'tpl-pwr-weekend',
            title: 'Wochenend-Ruhe (00:30 → 09:00)',
            description: 'Angepasste Wochenend-Zeiten für Samstage und Sonntage mit aktivem SMB-Schutz.',
            actionLabel: 'Wochenende setzen',
            onApply: () => applyPreset('weekend'),
          },
        ]}
        expertChecks={[
          {
            id: 'chk-pwr-rtcwake',
            title: 'Geplanten RTC-Weckalarm anzeigen',
            description: 'Liest den aktuell im Mainboard-BIOS hinterlegten Aufwach-Zeitpunkt aus.',
            command: 'sudo rtcwake -m show',
          },
          {
            id: 'chk-pwr-timers',
            title: 'Power-Schedule-Timer auflisten',
            description: 'Prüft die aktiven ArctisOS Energie-Timer in systemd.',
            command: 'systemctl list-timers arctis-power*',
          },
          {
            id: 'chk-pwr-wakealarm',
            title: 'Kernel-RTC-Wakealarm direkt lesen',
            description: 'Gibt den Unix-Timestamp aus dem Linux-sysfs RTC-Weckregister aus.',
            command: 'cat /sys/class/rtc/rtc0/wakealarm',
          },
        ]}
      />
      {/* Header Banner */}
      <div className="rounded-2xl border border-slate-800 bg-gradient-to-br from-slate-900 via-slate-900 to-indigo-950/30 p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="p-3 rounded-xl bg-indigo-500/15 border border-indigo-500/30 text-indigo-300">
              <Moon className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-white">Energie- & Ruhezeitplan</h2>
              <p className="text-sm text-slate-400 mt-0.5">
                Spare Strom in der Nacht: Dein NAS fährt automatisch herunter und wacht morgens per Mainboard-Uhr (RTC) wieder auf — niemals mitten in einem Backup!
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-800/80 border border-slate-700 text-xs text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={draft.enabled}
                onChange={(e) => setDraft({ ...draft, enabled: e.target.checked })}
                className="rounded border-slate-600 bg-slate-900 text-indigo-500"
              />
              <span>Zeitplan aktiv</span>
            </label>
            <button
              onClick={() => void saveConfig(draft)}
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Speichert...' : 'Speichern & anwenden'}
            </button>
          </div>
        </div>

        {/* Live Guard Banner */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-slate-950/70 border border-slate-800 text-xs">
          <div className="flex items-center gap-2.5">
            {guardBlocked ? (
              <>
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                <span className="text-amber-200">
                  <strong>Ausschalt-Schutz greift aktuell:</strong> {guardReasons.join(' · ')} (NAS würde warten).
                </span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span className="text-slate-200">
                  Aktuell kein laufendes Backup, Scrub oder offenes Netzlaufwerk — NAS dürfte planmäßig schlafen gehen.
                </span>
              </>
            )}
          </div>
          <button
            onClick={() => void probeStatus(true)}
            disabled={testingGuard}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${testingGuard ? 'animate-spin' : ''}`} />
            Schutz-Check jetzt testen
          </button>
        </div>
      </div>

      {/* 1-Click Presets */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5 space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-white">
          <Sparkles className="w-4 h-4 text-indigo-400" />
          <span>1-Klick Stromspar-Vorlagen</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <button
            onClick={() => applyPreset('home')}
            className="text-left p-3.5 rounded-xl bg-slate-950/70 hover:bg-slate-800/80 border border-slate-800 hover:border-indigo-500/40 transition"
          >
            <div className="text-xs font-semibold text-white flex items-center gap-2">
              <Moon className="w-4 h-4 text-indigo-400" />
              Nachtruhe Zuhause
            </div>
            <p className="text-[11px] text-slate-400 mt-1">
              Täglich 23:30 Uhr schlafen -&gt; 07:00 Uhr automatisch wach.
            </p>
          </button>
          <button
            onClick={() => applyPreset('office')}
            className="text-left p-3.5 rounded-xl bg-slate-950/70 hover:bg-slate-800/80 border border-slate-800 hover:border-cyan-500/40 transition"
          >
            <div className="text-xs font-semibold text-white flex items-center gap-2">
              <Clock className="w-4 h-4 text-cyan-400" />
              Bürozeiten (Mo – Fr)
            </div>
            <p className="text-[11px] text-slate-400 mt-1">
              Werktags 20:00 Uhr aus -&gt; 07:30 Uhr automatisch bereit.
            </p>
          </button>
          <button
            onClick={() => applyPreset('weekend')}
            className="text-left p-3.5 rounded-xl bg-slate-950/70 hover:bg-slate-800/80 border border-slate-800 hover:border-amber-500/40 transition"
          >
            <div className="text-xs font-semibold text-white flex items-center gap-2">
              <Sun className="w-4 h-4 text-amber-400" />
              Wochenend-Ruhe
            </div>
            <p className="text-[11px] text-slate-400 mt-1">
              Sa & So um 00:30 Uhr schlafen -&gt; 09:00 Uhr wieder starten.
            </p>
          </button>
        </div>
      </div>

      {/* Intelligent Shutdown Guard Settings */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5 space-y-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-white">
          <ShieldCheck className="w-4 h-4 text-emerald-400" />
          <span>Intelligenter Ausschalt-Schutz (Nie mitten in der Arbeit abschalten)</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <label className="flex items-start gap-3 p-3 rounded-xl bg-slate-950/60 border border-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={draft.guardActiveBackups}
              onChange={(e) => setDraft({ ...draft, guardActiveBackups: e.target.checked })}
              className="mt-0.5 rounded"
            />
            <div className="text-xs">
              <div className="font-medium text-white">Laufende Backups schützen</div>
              <div className="text-[11px] text-slate-400 mt-0.5">Wartet bei rsync, rclone, restic, borg & ZFS-Replikation.</div>
            </div>
          </label>

          <label className="flex items-start gap-3 p-3 rounded-xl bg-slate-950/60 border border-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={draft.guardActiveScrubs}
              onChange={(e) => setDraft({ ...draft, guardActiveScrubs: e.target.checked })}
              className="mt-0.5 rounded"
            />
            <div className="text-xs">
              <div className="font-medium text-white">Daten-Prüfungen schützen</div>
              <div className="text-[11px] text-slate-400 mt-0.5">Unterbricht keinen laufenden ZFS- oder Btrfs-Scrub.</div>
            </div>
          </label>

          <label className="flex items-start gap-3 p-3 rounded-xl bg-slate-950/60 border border-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={draft.guardActiveSmb}
              onChange={(e) => setDraft({ ...draft, guardActiveSmb: e.target.checked })}
              className="mt-0.5 rounded"
            />
            <div className="text-xs">
              <div className="font-medium text-white">Aktive Netzlaufwerke schützen</div>
              <div className="text-[11px] text-slate-400 mt-0.5">Schaltet nicht ab, solange jemand über SMB verbunden ist.</div>
            </div>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300">
          <span>Wenn das NAS noch beschäftigt ist, maximal so lange warten:</span>
          <select
            value={draft.maxDeferMinutes}
            onChange={(e) => setDraft({ ...draft, maxDeferMinutes: Number(e.target.value) || 60 })}
            className="px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
          >
            <option value={30}>30 Minuten (danach bleibt NAS an)</option>
            <option value={60}>60 Minuten (empfohlen)</option>
            <option value={120}>2 Stunden</option>
            <option value={180}>3 Stunden</option>
          </select>
        </div>
      </div>

      {/* Rules List */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-white">Geplante Ruhezeiten</h3>
          <button
            onClick={() =>
              setDraft((prev) => ({
                ...prev,
                enabled: true,
                rules: [
                  ...prev.rules,
                  {
                    id: `pwr-${Date.now()}`,
                    label: 'Eigene Ruhezeit',
                    action: 'shutdown-and-wake',
                    weekdays: 'Mon..Sun',
                    shutdownTime: '23:30',
                    wakeTime: '07:00',
                    enabled: true,
                  },
                ],
              }))
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs text-slate-200"
          >
            <Plus className="w-3.5 h-3.5" />
            Zeitplan hinzufügen
          </button>
        </div>

        {draft.rules.length === 0 ? (
          <div className="text-xs text-slate-400 py-5 text-center border border-dashed border-slate-800 rounded-xl">
            Noch keine Ruhezeit eingerichtet — wähle oben eine 1-Klick Vorlage oder klicke auf „Zeitplan hinzufügen“.
          </div>
        ) : (
          <div className="space-y-3">
            {draft.rules.map((rule) => (
              <div
                key={rule.id}
                className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 grid grid-cols-1 md:grid-cols-12 gap-3 items-center"
              >
                <div className="md:col-span-3">
                  <label className="block text-[10px] text-slate-500 mb-0.5">Bezeichnung</label>
                  <input
                    type="text"
                    value={rule.label}
                    onChange={(e) => updateRule(rule.id, { label: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-[10px] text-slate-500 mb-0.5">Tage</label>
                  <select
                    value={rule.weekdays}
                    onChange={(e) => updateRule(rule.id, { weekdays: e.target.value })}
                    className="w-full px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                  >
                    <option value="Mon..Sun">Täglich (Mo–So)</option>
                    <option value="Mon..Fri">Werktags (Mo–Fr)</option>
                    <option value="Sat,Sun">Wochenende (Sa–So)</option>
                  </select>
                </div>
                <div className="md:col-span-3">
                  <label className="block text-[10px] text-slate-500 mb-0.5">Aktion</label>
                  <select
                    value={rule.action}
                    onChange={(e) =>
                      updateRule(rule.id, { action: e.target.value as PowerScheduleRule['action'] })
                    }
                    className="w-full px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                  >
                    <option value="shutdown-and-wake">Herunterfahren & aufwecken</option>
                    <option value="shutdown-only">Nur herunterfahren</option>
                    <option value="wake-only">Nur Weckzeit setzen</option>
                  </select>
                </div>
                <div className="md:col-span-1">
                  <label className="block text-[10px] text-slate-500 mb-0.5">Aus</label>
                  <input
                    type="time"
                    value={rule.shutdownTime}
                    onChange={(e) => updateRule(rule.id, { shutdownTime: e.target.value })}
                    className="w-full px-1.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-[10px] text-slate-500 mb-0.5">Wecken</label>
                  <input
                    type="time"
                    value={rule.wakeTime}
                    disabled={rule.action === 'shutdown-only'}
                    onChange={(e) => updateRule(rule.id, { wakeTime: e.target.value })}
                    className="w-full px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white disabled:opacity-40"
                  />
                </div>
                <div className="md:col-span-1 flex justify-end pt-3">
                  <button
                    onClick={() => removeRule(rule.id)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-950/40"
                    title="Löschen"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Collapsible Hardware & systemd Details */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/50">
        <button
          onClick={() => setShowHardware((v) => !v)}
          className="w-full flex items-center justify-between px-4 py-3 text-xs text-slate-400 hover:text-slate-200"
        >
          <span>Technische Details (RTC-Hardware-Wecker & systemd-Timer)</span>
          {showHardware ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>
        {showHardware && (
          <div className="px-4 pb-4 space-y-2 text-xs text-slate-400 border-t border-slate-800/80 pt-3">
            <div className="flex flex-wrap gap-3">
              <span>rtcwake: <strong className="text-slate-200">{rtcwakeAvailable ? 'Installiert' : 'Fehlt (util-linux)'}</strong></span>
              <span>Mainboard RTC-Wecker: <strong className="text-slate-200">{rtcDeviceAvailable ? 'Verfügbar (/sys/class/rtc/rtc0/wakealarm)' : 'Nicht erkannt (VM oder BIOS-Option aus)'}</strong></span>
              <span>Aktive Timer: <strong className="text-slate-200">{activeTimers.length}</strong></span>
            </div>
            {activeTimers.length > 0 && (
              <div className="font-mono text-[11px] text-slate-300">
                {activeTimers.join(', ')}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
