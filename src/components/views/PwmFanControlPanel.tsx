import React, { useEffect, useState } from 'react';
import { Fan, Flame, RefreshCw, RotateCcw, Save, ShieldAlert, Thermometer } from 'lucide-react';
import {
  fetchLivePwmFansStatus,
  PwmFansStatusResponse,
  runLivePwmFansAction,
} from '../../utils/liveHostClient';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface PwmFanControlPanelProps {
  connectionMode: 'live-host' | 'offline-preview' | string;
  adminToken: string | null;
  onRequireAuth?: () => void;
  onNotify: (msg: string) => void;
  initialViewMode?: DualViewMode;
}

const PROFILES = [
  { id: 'silent', label: 'Leise', desc: '36–54 °C · 22–80 % PWM' },
  { id: 'balanced', label: 'Ausgewogen', desc: '32–50 °C · 32–92 % PWM' },
  { id: 'cool', label: 'Max. Kühlung', desc: '28–45 °C · 45–100 % PWM' },
  { id: 'custom', label: 'Benutzerdefiniert', desc: 'Eigene Kennlinie' },
] as const;

export const PwmFanControlPanel: React.FC<PwmFanControlPanelProps> = ({
  connectionMode,
  adminToken,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const isLive = connectionMode === 'live-host';
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const [status, setStatus] = useState<PwmFansStatusResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [profile, setProfile] = useState('balanced');
  const [sensorSource, setSensorSource] = useState('hdd_max');
  const [minTempC, setMinTempC] = useState(32);
  const [maxTempC, setMaxTempC] = useState(50);
  const [minPwmPct, setMinPwmPct] = useState(32);
  const [maxPwmPct, setMaxPwmPct] = useState(92);
  const [emergencyTempC, setEmergencyTempC] = useState(58);
  const [manualLevels, setManualLevels] = useState<Record<string, number>>({});

  const syncForm = (st: PwmFansStatusResponse) => {
    setStatus(st);
    setProfile(st.config.profile || 'balanced');
    setSensorSource(st.config.sensorSource || 'hdd_max');
    setMinTempC(st.config.minTempC);
    setMaxTempC(st.config.maxTempC);
    setMinPwmPct(st.config.minPwmPct);
    setMaxPwmPct(st.config.maxPwmPct);
    setEmergencyTempC(st.config.emergencyTempC);
    const nextManual: Record<string, number> = {};
    for (const p of st.pwms) nextManual[p.id] = p.pwmPct;
    setManualLevels(nextManual);
  };

  const load = async () => {
    if (!isLive || !adminToken) return;
    setLoading(true);
    try {
      const res = await fetchLivePwmFansStatus(adminToken);
      syncForm(res);
    } catch (err) {
      if ((err as Error).message === 'AUTH_REQUIRED') onRequireAuth?.();
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [isLive, adminToken]);

  const execute = async (key: string, payload: Record<string, unknown>) => {
    if (!isLive) {
      onNotify('Live hwmon-PWM-Steuerung erfordert eine aktive Arch-Host-Verbindung.');
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusyAction(key);
    try {
      const res = await runLivePwmFansAction(adminToken, payload);
      syncForm(res.status);
      onNotify(res.message);
    } catch (err) {
      const msg = (err as Error).message;
      if (msg === 'AUTH_REQUIRED') onRequireAuth?.();
      else onNotify(msg);
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="space-y-5">
      <DualViewStudioBanner
        title="PWM-Lüfterkurven & Notfall-Kühlung Studio"
        subtitle="Temperaturgeführte /sys/class/hwmon-Kennlinien, leise Studio-Profile und Notfall-Vollgas mit BIOS-Rückfall."
        versionTag="v3.5.0 Arktika Paruo"
        mode={studioMode}
        onModeChange={setStudioMode}
        onNotify={onNotify}
        reportFilename="arctis-pwm-luefter-pruefbericht.txt"
        buildReportText={() =>
          [
            'ArctisOS NAS — PWM-Lüfterkurven & Thermik-Prüfbericht',
            `Aktives Profil: ${profile} (Sensor: ${sensorSource})`,
            `Kennlinie: ${minTempC} °C (${minPwmPct} %) → ${maxTempC} °C (${maxPwmPct} %) · Notfall ab ${emergencyTempC} °C`,
            `Max. Platten-Temp: ${status?.maxDiskTempC ?? 'n/a'} °C · Max. CPU-Temp: ${status?.maxCpuTempC ?? 'n/a'} °C`,
            `Erkannte PWM-Kanäle: ${status?.pwms.length ?? 0} · Sensoren: ${status?.sensors.length ?? 0}`,
          ].join('\n')
        }
        kpis={[
          {
            label: 'Max. Platten-Temp',
            value: status?.maxDiskTempC != null ? `${status.maxDiskTempC} °C` : '—',
            sublabel: `Sensor: ${sensorSource}`,
            tone: status?.maxDiskTempC != null && status.maxDiskTempC >= emergencyTempC ? 'crit' : 'ok',
          },
          {
            label: 'Max. CPU-Temp',
            value: status?.maxCpuTempC != null ? `${status.maxCpuTempC} °C` : '—',
            sublabel: `${status?.sensors.length ?? 0} hwmon-Sensoren`,
          },
          {
            label: 'Ziel-PWM (Kurve)',
            value: status ? `${status.recommendedPwmPct} %` : `${minPwmPct}–${maxPwmPct} %`,
            sublabel: `Profil: ${profile}`,
          },
          {
            label: 'Notfall-Schwelle',
            value: status?.emergencyActive ? 'NOTFALL 100%' : `${emergencyTempC} °C`,
            sublabel: `${status?.pwms.length ?? 0} PWM-Kanäle`,
            tone: status?.emergencyActive ? 'crit' : 'ok',
          },
        ]}
        templates={[
          {
            id: 'pwm-silent',
            title: 'Leises Studio-Profil',
            description: 'Setzt die Lüfterkennlinie auf 36–54 °C mit 22–80 % PWM für wohnzimmertauglichen Dauerbetrieb.',
            actionLabel: 'Leise anwenden',
            onApply: () => {
              setProfile('silent');
              setMinTempC(36);
              setMaxTempC(54);
              setMinPwmPct(22);
              setMaxPwmPct(80);
              void execute('profile-silent', { action: 'apply_profile', profile: 'silent', sensorSource });
            },
          },
          {
            id: 'pwm-cool',
            title: 'Max. Kühlung (Scrub / Sommer)',
            description: 'Aktiviert aggressive 28–45 °C Kennlinie (45–100 % PWM) für lange ZFS-Scrubs und hohe Raumtemperatur.',
            actionLabel: 'Max. Kühlung aktivieren',
            onApply: () => {
              setProfile('cool');
              setMinTempC(28);
              setMaxTempC(45);
              setMinPwmPct(45);
              setMaxPwmPct(100);
              void execute('profile-cool', { action: 'apply_profile', profile: 'cool', sensorSource });
            },
          },
          {
            id: 'pwm-bios',
            title: 'BIOS-Automatik wiederherstellen',
            description: 'Übergibt alle PWM-Kanäle sofort wieder an die Mainboard-Lüftersteuerung (pwm_enable=2).',
            actionLabel: 'BIOS-Automatik laden',
            onApply: () => void execute('auto', { action: 'restore_auto' }),
          },
        ]}
        expertChecks={[
          {
            id: 'pwm-sensors',
            title: 'Alle lm_sensors / hwmon-Werte auslesen',
            description: 'Prüft erkannte Super-I/O-Chips (nct6775, it87) und aktuelle Lüfterdrehzahlen.',
            command: 'sensors',
          },
          {
            id: 'pwm-sysfs',
            title: 'Beschreibbare PWM-Kanäle in sysfs listen',
            description: 'Zeigt sämtliche verfügbaren /sys/class/hwmon/*/pwm* Steuerdateien am Arch-Host.',
            command: 'ls -l /sys/class/hwmon/hwmon*/pwm*',
          },
          {
            id: 'pwm-config',
            title: 'Lüfter-PWM Zuordnung interaktiv testen',
            description: 'Startet pwmconfig zur exakten Kalibrierung von Start-PWM und Minimaldrehzahl.',
            command: 'sudo pwmconfig',
          },
          {
            id: 'pwm-fancontrol',
            title: 'Systemd fancontrol-Dienst prüfen',
            description: 'Verifiziert den laufenden Hintergrund-Daemon für persistente Lüfterkurven nach Reboot.',
            command: 'systemctl status fancontrol.service --no-pager',
          },
        ]}
      />
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-100 dark:border-white/[0.08]">
        <div>
          <div className="flex items-center gap-2">
            <Fan className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Live hwmon-PWM-Lüfterkurven &amp; Notfall-Vollgas
            </h2>
          </div>
          <p className="text-xs font-mono text-slate-500 mt-1">
            /sys/class/hwmon · Platten- &amp; CPU-Sensoren · Direkte PWM-Steuerung mit BIOS-Rückfall
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => execute('emergency', { action: 'emergency_full' })}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-red-600 hover:bg-red-700 text-white disabled:opacity-50"
          >
            <Flame className="w-3.5 h-3.5" />
            Notfall-Vollgas (100%)
          </button>
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => execute('auto', { action: 'restore_auto' })}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.05] disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            BIOS-Automatik
          </button>
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.05]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Aktualisieren
          </button>
        </div>
      </div>

      {/* Live Telemetry Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-black">
          <div className="text-[11px] uppercase tracking-wider text-slate-500">Max. Platten-Temp</div>
          <div className="mt-1 text-lg font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
            {status?.maxDiskTempC != null ? `${status.maxDiskTempC} °C` : '—'}
          </div>
        </div>
        <div className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-black">
          <div className="text-[11px] uppercase tracking-wider text-slate-500">Max. CPU-Temp</div>
          <div className="mt-1 text-lg font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
            {status?.maxCpuTempC != null ? `${status.maxCpuTempC} °C` : '—'}
          </div>
        </div>
        <div className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-black">
          <div className="text-[11px] uppercase tracking-wider text-slate-500">Ziel-PWM (Kurve)</div>
          <div className="mt-1 text-lg font-mono tabular-nums font-semibold text-[#0067C0] dark:text-[#4CC2FF]">
            {status ? `${status.recommendedPwmPct} %` : '—'}
          </div>
        </div>
        <div className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-black">
          <div className="text-[11px] uppercase tracking-wider text-slate-500">Notfall-Schwelle</div>
          <div
            className={`mt-1 text-lg font-mono tabular-nums font-semibold ${
              status?.emergencyActive
                ? 'text-red-500'
                : 'text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {status?.emergencyActive ? 'NOTFALL AKTIV' : `${emergencyTempC} °C OK`}
          </div>
        </div>
      </div>

      {/* Profiles + Curve Parameters */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="space-y-3">
          <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
            Lüfter-Profil &amp; Referenz-Sensor
          </div>
          <div className="grid grid-cols-2 gap-2">
            {PROFILES.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setProfile(p.id);
                  if (p.id !== 'custom') {
                    void execute(`profile-${p.id}`, {
                      action: 'apply_profile',
                      profile: p.id,
                      sensorSource,
                    });
                  }
                }}
                className={`text-left p-3 rounded-lg border transition-colors ${
                  profile === p.id
                    ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/5 dark:bg-[#4CC2FF]/10'
                    : 'border-slate-200 dark:border-white/[0.08] hover:bg-slate-50 dark:hover:bg-white/[0.04]'
                }`}
              >
                <div className="text-xs font-semibold text-slate-900 dark:text-white">{p.label}</div>
                <div className="text-[11px] font-mono text-slate-500 mt-0.5">{p.desc}</div>
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="text-slate-500">Regel-Sensor:</span>
            <select
              value={sensorSource}
              onChange={(e) => setSensorSource(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-black text-slate-900 dark:text-white font-mono text-xs"
            >
              <option value="hdd_max">Höchste Festplatten-Temperatur (HDD/NVMe)</option>
              <option value="cpu_max">Höchste CPU-Temperatur</option>
              <option value="all_max">Höchster Gesamtsensor</option>
            </select>
          </div>
        </div>

        <div className="space-y-3">
          <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
            Kennlinie (°C → PWM %)
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
            <label className="space-y-1">
              <span className="text-slate-500">Start-Temp (°C)</span>
              <input
                type="number"
                min={20}
                max={65}
                value={minTempC}
                onChange={(e) => {
                  setProfile('custom');
                  setMinTempC(Number(e.target.value));
                }}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-black font-mono tabular-nums"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-500">Max-Temp (°C)</span>
              <input
                type="number"
                min={30}
                max={85}
                value={maxTempC}
                onChange={(e) => {
                  setProfile('custom');
                  setMaxTempC(Number(e.target.value));
                }}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-black font-mono tabular-nums"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-500">Notfall (°C)</span>
              <input
                type="number"
                min={45}
                max={95}
                value={emergencyTempC}
                onChange={(e) => {
                  setProfile('custom');
                  setEmergencyTempC(Number(e.target.value));
                }}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-black font-mono tabular-nums"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-500">Min PWM (%)</span>
              <input
                type="number"
                min={15}
                max={100}
                value={minPwmPct}
                onChange={(e) => {
                  setProfile('custom');
                  setMinPwmPct(Number(e.target.value));
                }}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-black font-mono tabular-nums"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-500">Max PWM (%)</span>
              <input
                type="number"
                min={25}
                max={100}
                value={maxPwmPct}
                onChange={(e) => {
                  setProfile('custom');
                  setMaxPwmPct(Number(e.target.value));
                }}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-black font-mono tabular-nums"
              />
            </label>
            <div className="flex items-end">
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() =>
                  execute('save', {
                    action: 'save_curve',
                    profile,
                    sensorSource,
                    minTempC,
                    maxTempC,
                    minPwmPct,
                    maxPwmPct,
                    emergencyTempC,
                  })
                }
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#0067C0] dark:bg-[#0078D4] text-white hover:opacity-95 disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                Anwenden
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Detected PWM Channels */}
      <div className="space-y-2">
        <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
          Erkannte hwmon-PWM-Kanäle ({status?.pwms.length ?? 0})
        </div>
        {!status?.pwms.length ? (
          <div className="p-3 rounded-lg border border-dashed border-slate-200 dark:border-white/[0.1] text-xs text-slate-500 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            {isLive
              ? 'Keine beschreibbaren /sys/class/hwmon/hwmon*/pwm* Kanäle erkannt (ggf. lm_sensors / nct6775 / it87 Modul laden).'
              : 'Live-PWM-Kanäle erscheinen bei Verbindung mit einem Arch-Linux-Host.'}
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-white/[0.06] border border-slate-200 dark:border-white/[0.08] rounded-lg">
            {status.pwms.map((ch) => {
              const targetPct = manualLevels[ch.id] ?? ch.pwmPct;
              return (
                <div
                  key={ch.id}
                  className="p-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <div className="font-mono font-semibold text-slate-900 dark:text-white">
                      {ch.chipName} · {ch.hwmonId}/{ch.pwmId}
                    </div>
                    <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                      Aktuell {ch.pwmPct}% (Raw {ch.pwmRaw}/255) ·{' '}
                      {ch.rpm != null ? `${ch.rpm} RPM` : 'kein Tachosignal'} · Modus {ch.enableMode}
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <input
                      type="range"
                      min={15}
                      max={100}
                      value={targetPct}
                      onChange={(e) =>
                        setManualLevels((prev) => ({
                          ...prev,
                          [ch.id]: Number(e.target.value),
                        }))
                      }
                      className="w-28 accent-[#0067C0]"
                    />
                    <span className="w-10 text-right font-mono tabular-nums">{targetPct}%</span>
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() =>
                        execute(`pwm-${ch.id}`, {
                          action: 'set_manual_pwm',
                          hwmonId: ch.hwmonId,
                          pwmId: ch.pwmId,
                          pwmPct: targetPct,
                        })
                      }
                      className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-white/[0.14] font-semibold hover:bg-slate-50 dark:hover:bg-white/[0.06]"
                    >
                      Setzen
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Detected Temperature Sensors */}
      {status && status.sensors.length > 0 && (
        <div className="space-y-2">
          <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
            <Thermometer className="w-3.5 h-3.5 text-slate-500" />
            Aktive hwmon-Sensoren ({status.sensors.length})
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-xs">
            {status.sensors.slice(0, 12).map((s) => (
              <div
                key={s.id}
                className="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-white/[0.07] flex items-center justify-between gap-2"
              >
                <span className="truncate text-slate-600 dark:text-slate-300">{s.label}</span>
                <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                  {s.tempC} °C
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
      </section>
    </div>
  );
};
