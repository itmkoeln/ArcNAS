import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Cpu,
  Fan,
  Flame,
  Gauge,
  Leaf,
  Lock,
  RefreshCw,
  ShieldAlert,
  Thermometer,
  Wind,
} from 'lucide-react';
import {
  applyLiveEnergyProfile,
  EnergyProfileId,
  EnergyProfileStatus,
  fetchLiveEnergyProfile,
  LiveConnectionMode,
} from '../../utils/liveHostClient';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface EnergyProfilePanelProps {
  connectionMode: LiveConnectionMode;
  adminToken: string | null;
  onRequireAuth: () => void;
  onNotify: (msg: string) => void;
  initialViewMode?: DualViewMode;
}

const PREVIEW_ENERGY_STATUS: EnergyProfileStatus = {
  ok: true,
  activeProfile: 'balanced',
  thermalFloorC: 72,
  updatedAt: new Date().toISOString(),
  lastAppliedSummary: 'CPU-Governor: schedutil (8 Kerne) · PWM-Lüfter: Automatik-Kurve (2 Kanäle)',
  thermalSafetyEngaged: false,
  hardware: {
    cpuFreqSupported: true,
    cpuFreqCores: 8,
    availableGovernors: ['powersave', 'schedutil', 'performance'],
    activeGovernor: 'schedutil',
    activeEpp: 'balance_performance',
    fans: [
      { id: 'hwmon1_fan1', chip: 'nct6798', label: 'Gehäuselüfter Vorne (4-Bay)', rpm: 920 },
      { id: 'hwmon1_fan2', chip: 'nct6798', label: 'CPU-Kühler PWM', rpm: 1080 },
    ],
    pwmControls: [
      { id: 'hwmon1_pwm1', chip: 'nct6798', pwmPath: '/sys/class/hwmon/hwmon1/pwm1', enablePath: '/sys/class/hwmon/hwmon1/pwm1_enable', dutyPercent: 48, mode: 'auto' },
      { id: 'hwmon1_pwm2', chip: 'nct6798', pwmPath: '/sys/class/hwmon/hwmon1/pwm2', enablePath: '/sys/class/hwmon/hwmon1/pwm2_enable', dutyPercent: 52, mode: 'auto' },
    ],
    temperatures: [
      { id: 'hwmon0_temp1', chip: 'coretemp', label: 'CPU Paket', tempC: 41.5 },
      { id: 'hwmon2_temp1', chip: 'nvme', label: 'NVMe System-SSD', tempC: 37.0 },
    ],
    maxTempC: 41.5,
  },
  profiles: [
    {
      id: 'quiet',
      label: 'Wohnzimmer-Leise',
      description: 'Minimale Lüfterdrehzahl & sparsamer CPU-Takt für ruhigen Wohnzimmer- oder Schlafzimmerbetrieb.',
      preferredGovernors: ['powersave'],
      preferredEpp: 'power',
      targetPwmPercent: 35,
      autoPwmMode: false,
    },
    {
      id: 'balanced',
      label: 'Ausgewogen (Empfohlen)',
      description: 'Dynamische Takt- und Lüfterregelung — leise im Leerlauf, volle Reserve bei Backups & Streaming.',
      preferredGovernors: ['schedutil'],
      preferredEpp: 'balance_performance',
      targetPwmPercent: 58,
      autoPwmMode: true,
    },
    {
      id: 'cooling',
      label: 'Volle Kühlung & Leistung',
      description: 'Hoher Luftdurchsatz und maximaler CPU-Takt für heiße Sommertage, ZFS-Scrubs oder VM-Volllast.',
      preferredGovernors: ['performance'],
      preferredEpp: 'performance',
      targetPwmPercent: 92,
      autoPwmMode: false,
    },
  ],
};

export const EnergyProfilePanel: React.FC<EnergyProfilePanelProps> = ({
  connectionMode,
  adminToken,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const isLive = connectionMode === 'live-host';
  const [status, setStatus] = useState<EnergyProfileStatus | null>(isLive ? null : PREVIEW_ENERGY_STATUS);
  const [thermalFloorC, setThermalFloorC] = useState<number>(72);
  const [loading, setLoading] = useState(false);
  const [applyingId, setApplyingId] = useState<EnergyProfileId | null>(null);
  const [authNeeded, setAuthNeeded] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadStatus = useCallback(async () => {
    if (!isLive) {
      setStatus(PREVIEW_ENERGY_STATUS);
      setThermalFloorC(PREVIEW_ENERGY_STATUS.thermalFloorC);
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    setAuthNeeded(false);
    try {
      const data = await fetchLiveEnergyProfile(adminToken);
      setStatus(data);
      setThermalFloorC(data.thermalFloorC);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Energieprofil konnte nicht geladen werden.';
      if (msg === 'AUTH_REQUIRED') setAuthNeeded(true);
      else setErrorMsg(msg);
    } finally {
      setLoading(false);
    }
  }, [adminToken, isLive]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const handleSelectProfile = async (profileId: EnergyProfileId) => {
    if (!isLive) {
      const def = PREVIEW_ENERGY_STATUS.profiles.find((p) => p.id === profileId);
      const nextGov = profileId === 'quiet' ? 'powersave' : profileId === 'cooling' ? 'performance' : 'schedutil';
      const nextRpm = profileId === 'quiet' ? 620 : profileId === 'cooling' ? 1850 : 960;
      const nextDuty = def?.targetPwmPercent ?? 58;
      setStatus((prev) =>
        prev
          ? {
              ...prev,
              activeProfile: profileId,
              thermalFloorC,
              updatedAt: new Date().toISOString(),
              lastAppliedSummary: `CPU-Governor: ${nextGov} (${prev.hardware.cpuFreqCores} Kerne) · PWM-Lüfter: ${nextDuty} %`,
              hardware: {
                ...prev.hardware,
                activeGovernor: nextGov,
                fans: prev.hardware.fans.map((f, idx) => ({ ...f, rpm: nextRpm + idx * 140 })),
                pwmControls: prev.hardware.pwmControls.map((c) => ({
                  ...c,
                  dutyPercent: nextDuty,
                  mode: profileId === 'balanced' ? 'auto' : 'manual',
                })),
              },
            }
          : prev
      );
      onNotify(`Energieprofil „${def?.label || profileId}“ aktiviert.`);
      return;
    }

    setApplyingId(profileId);
    setErrorMsg(null);
    try {
      const res = await applyLiveEnergyProfile(adminToken, { profile: profileId, thermalFloorC });
      setStatus(res.status);
      onNotify(res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Umschaltung fehlgeschlagen.';
      if (msg === 'AUTH_REQUIRED') setAuthNeeded(true);
      else setErrorMsg(msg);
    } finally {
      setApplyingId(null);
    }
  };

  const cardVisuals: Record<
    EnergyProfileId,
    { icon: React.ReactNode; badge: string; accent: string; ring: string }
  > = {
    quiet: {
      icon: <Leaf className="w-5 h-5 text-emerald-500" />,
      badge: 'Flüsterleise · ~35 % PWM',
      accent: 'from-emerald-500 via-teal-400 to-cyan-400',
      ring: 'border-emerald-500/60 bg-emerald-500/[0.06] dark:bg-emerald-500/[0.08]',
    },
    balanced: {
      icon: <Gauge className="w-5 h-5 text-[#0067C0] dark:text-[#4CC2FF]" />,
      badge: 'Dynamisch · Auto-Kurve',
      accent: 'from-[#0067C0] via-[#4CC2FF] to-cyan-400',
      ring: 'border-[#0067C0]/60 dark:border-[#4CC2FF]/60 bg-[#0067C0]/[0.06] dark:bg-[#4CC2FF]/[0.09]',
    },
    cooling: {
      icon: <Wind className="w-5 h-5 text-amber-500" />,
      badge: 'Max. Kühlung · ~92 % PWM',
      accent: 'from-amber-500 via-orange-500 to-rose-500',
      ring: 'border-amber-500/60 bg-amber-500/[0.06] dark:bg-amber-500/[0.08]',
    },
  };

  const activeProfileLabel =
    status?.activeProfile === 'quiet'
      ? 'Wohnzimmer-Leise'
      : status?.activeProfile === 'cooling'
      ? 'Volle Kühlung'
      : 'Ausgewogen';

  return (
    <div className="space-y-5">
      <DualViewStudioBanner
        title="Energie-, Akustik- & Thermik-Studio"
        subtitle="CPU-Frequency-Governor, hwmon-PWM-Lüfterkurven und automatischer Überhitzungsschutz im 1-Klick-Betrieb."
        versionTag="v3.7.0 Polusa Alaudo"
        mode={studioMode}
        onModeChange={setStudioMode}
        onNotify={onNotify}
        reportFilename="arctis-energy-thermal-report.txt"
        buildReportText={() =>
          [
            'ArctisOS NAS — Energie- & Thermik-Prüfbericht',
            `Aktives Profil: ${activeProfileLabel}`,
            `CPU-Governor: ${status?.hardware.activeGovernor || 'BIOS'} (${status?.hardware.cpuFreqCores ?? 0} Kerne)`,
            `Max. Temperatur: ${status?.hardware.maxTempC ?? 'n/a'} °C (Schutzgrenze: ${thermalFloorC} °C)`,
            `Thermischer Not-Schutz aktiv: ${status?.thermalSafetyEngaged ? 'Ja' : 'Nein'}`,
            ...(status?.hardware.fans || []).map((f) => `- Lüfter ${f.label}: ${f.rpm} RPM`),
          ].join('\n')
        }
        kpis={[
          {
            label: 'Energie-Profil',
            value: activeProfileLabel,
            sublabel: status?.hardware.activeEpp || 'Auto-EPP',
            tone: 'ok',
          },
          {
            label: 'CPU-Governor',
            value: status?.hardware.activeGovernor || 'BIOS',
            sublabel: `${status?.hardware.cpuFreqCores ?? 0} Kerne`,
          },
          {
            label: 'Max. Temperatur',
            value: status?.hardware.maxTempC != null ? `${status.hardware.maxTempC} °C` : '—',
            sublabel: `Not-Kühlung ab ${thermalFloorC} °C`,
            tone:
              status?.thermalSafetyEngaged
                ? 'crit'
                : (status?.hardware.maxTempC ?? 0) >= 60
                ? 'warn'
                : 'ok',
          },
          {
            label: 'PWM-Lüfter',
            value: `${status?.hardware.fans.length ?? 0} Kanäle`,
            sublabel: status?.thermalSafetyEngaged ? 'Not-Override aktiv' : 'Regelbetrieb',
            tone: status?.thermalSafetyEngaged ? 'warn' : 'default',
          },
        ]}
        templates={[
          {
            id: 'tpl-energy-quiet',
            title: 'Wohnzimmer-Leise (35 % PWM)',
            description: 'Aktiviert den sparsamen powersave-Governor mit reduzierter Lüfterdrehzahl bei aktivem Hitzeschutz.',
            actionLabel: 'Leise aktivieren',
            onApply: () => void handleSelectProfile('quiet'),
          },
          {
            id: 'tpl-energy-balanced',
            title: 'Ausgewogen (schedutil)',
            description: 'Dynamische Last- und Lüftersteuerung für leisen Leerlauf und schnelle Lastspitzen.',
            actionLabel: 'Ausgewogen setzen',
            onApply: () => void handleSelectProfile('balanced'),
          },
          {
            id: 'tpl-energy-cooling',
            title: 'Volle Kühlung (Scrub / Sommer)',
            description: 'Schaltet auf Performance-Takt und ~92 % Luftdurchsatz für hohe Dauerlast.',
            actionLabel: 'Kühlung starten',
            onApply: () => void handleSelectProfile('cooling'),
          },
        ]}
        expertChecks={[
          {
            id: 'chk-energy-cpupower',
            title: 'CPU-Governor & Frequenz-Treiber prüfen',
            description: 'Zeigt aktiven cpufreq-Treiber, Taktgrenzen und verfügbare Governors.',
            command: 'cpupower frequency-info',
          },
          {
            id: 'chk-energy-powertop',
            title: 'PCIe-ASPM & Stromspar-Tunables',
            description: 'Optimiert Runtime-PM und SATA-ALPM-Stromsparstufen am Arch-Host.',
            command: 'sudo powertop --auto-tune',
          },
          {
            id: 'chk-energy-sensors',
            title: 'Live hwmon-Sensoren auslesen',
            description: 'Liest CPU-, Mainboard-, NVMe-Temperaturen sowie alle PWM-Lüfterdrehzahlen.',
            command: 'sensors',
          },
        ]}
      />
      {authNeeded && (
        <div className="flex items-center justify-between gap-3 p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-800 dark:text-amber-300">
          <span className="flex items-center gap-2">
            <Lock className="w-4 h-4 shrink-0" />
            Admin-Anmeldung erforderlich, um Lüfter- und Energieprofile am Host auszulesen und umzuschalten.
          </span>
          <button
            type="button"
            onClick={onRequireAuth}
            className="px-3 py-1.5 bg-[#0067C0] text-white rounded-md font-medium whitespace-nowrap"
          >
            Jetzt anmelden
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-700 dark:text-rose-300">
          {errorMsg}
        </div>
      )}

      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50 flex items-center gap-2">
              <Fan className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              Lüfter-, Geräusch- & Energieprofil-Assistent
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Wähle per 1-Klick, wie leise oder kühl dein NAS arbeitet — steuert echte Arch-CPU-Governors & hwmon-PWM-Lüfter inkl. automatischem Überhitzungsschutz.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadStatus()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border border-slate-200 dark:border-white/[0.12] rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Sensoren neu lesen
          </button>
        </div>

        {status?.thermalSafetyEngaged && (
          <div className="flex items-center gap-2.5 p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/35 text-xs text-amber-800 dark:text-amber-300">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>
              <strong>Thermischer Schutz aktiv:</strong> Maximaltemperatur ({status.hardware.maxTempC} °C) liegt über der Schutzgrenze ({status.thermalFloorC} °C) — Lüfter werden automatisch auf sichere Mindestkühlung angehoben.
            </span>
          </div>
        )}

        {/* 3 Mode Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {(status?.profiles || (isLive ? [] : PREVIEW_ENERGY_STATUS.profiles)).map((prof) => {
            const isActive = status?.activeProfile === prof.id;
            const isApplying = applyingId === prof.id;
            const vis = cardVisuals[prof.id];
            return (
              <button
                key={prof.id}
                type="button"
                disabled={applyingId !== null}
                onClick={() => void handleSelectProfile(prof.id)}
                className={`relative overflow-hidden text-left rounded-xl p-5 border transition-all ${
                  isActive
                    ? vis.ring
                    : 'border-slate-200 dark:border-white/[0.09] hover:border-slate-300 dark:hover:border-white/[0.18] bg-slate-50/40 dark:bg-[#0F0F0F]'
                }`}
              >
                <div
                  className={`absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r ${vis.accent} ${
                    isActive ? 'opacity-100' : 'opacity-30'
                  }`}
                />
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    {vis.icon}
                    <span className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                      {prof.label}
                    </span>
                  </div>
                  {isApplying ? (
                    <RefreshCw className="w-4 h-4 animate-spin text-[#0067C0] dark:text-[#4CC2FF]" />
                  ) : isActive ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                      <Check className="w-3.5 h-3.5" /> Aktiv
                    </span>
                  ) : null}
                </div>
                <p className="mt-2.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {prof.description}
                </p>
                <div className="mt-4 pt-3 border-t border-slate-200/70 dark:border-white/[0.07] text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  {vis.badge}
                </div>
              </button>
            );
          })}
        </div>

        {/* Thermal safety floor slider */}
        <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-xl bg-slate-50 dark:bg-[#111111] border border-slate-200/80 dark:border-white/[0.07]">
          <div className="space-y-0.5">
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
              <Flame className="w-3.5 h-3.5 text-amber-500" />
              Automatischer Überhitzungsschutz (Not-Kühlung ab {thermalFloorC} °C)
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Auch im Modus „Wohnzimmer-Leise“ hebt ArctisOS die Lüfter automatisch an, sobald CPU oder NVMe diese Temperatur erreichen.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <input
              type="range"
              min={60}
              max={82}
              value={thermalFloorC}
              onChange={(e) => setThermalFloorC(Number(e.target.value))}
              className="w-32 accent-[#0067C0]"
            />
            <span className="text-xs font-mono font-semibold text-slate-900 dark:text-slate-100 w-12 text-right">
              {thermalFloorC} °C
            </span>
          </div>
        </div>

        {status?.lastAppliedSummary && (
          <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
            Aktiver Host-Zustand: {status.lastAppliedSummary}
          </div>
        )}
      </section>

      {/* Live Hardware Telemetry Grid */}
      {status && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-2.5">
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Cpu className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              CPU-Taktsteuerung (cpufreq)
            </div>
            <div className="text-sm font-mono font-semibold text-slate-900 dark:text-slate-50">
              {status.hardware.activeGovernor || 'BIOS / Hypervisor'}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {status.hardware.cpuFreqSupported
                ? `${status.hardware.cpuFreqCores} Kerne · Verfügbar: ${status.hardware.availableGovernors.join(', ')}`
                : 'Kein Linux-cpufreq-Interface exponiert (typisch bei VM-Gastsystemen).'}
            </div>
          </div>

          <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-2.5">
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Fan className="w-4 h-4 text-emerald-500" />
              Erkannte Lüfter ({status.hardware.fans.length})
            </div>
            {status.hardware.fans.length === 0 ? (
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Keine hwmon-Lüftersensoren gemeldet (BIOS/IPMI regelt autonom).
              </div>
            ) : (
              <div className="space-y-1.5">
                {status.hardware.fans.slice(0, 4).map((f) => (
                  <div key={f.id} className="flex items-center justify-between text-xs">
                    <span className="text-slate-600 dark:text-slate-400 truncate pr-2">{f.label}</span>
                    <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {f.rpm.toLocaleString('de-DE')} RPM
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-2.5">
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Thermometer className="w-4 h-4 text-amber-500" />
              Temperaturen (Max: {status.hardware.maxTempC !== null ? `${status.hardware.maxTempC} °C` : '—'})
            </div>
            {status.hardware.temperatures.length === 0 ? (
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Keine hwmon-Temperatursensoren aktiv.
              </div>
            ) : (
              <div className="space-y-1.5">
                {status.hardware.temperatures.slice(0, 4).map((t) => (
                  <div key={t.id} className="flex items-center justify-between text-xs">
                    <span className="text-slate-600 dark:text-slate-400 truncate pr-2">{t.label}</span>
                    <span
                      className={`font-mono font-semibold whitespace-nowrap ${
                        t.tempC >= thermalFloorC
                          ? 'text-rose-500'
                          : t.tempC >= 55
                          ? 'text-amber-500'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {t.tempC.toFixed(1)} °C
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
