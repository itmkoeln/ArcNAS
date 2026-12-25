import React, { useEffect, useState } from 'react';
import {
  BatteryCharging,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  HardDrive,
  Moon,
  RefreshCw,
  Save,
  ShieldCheck,
  Sliders,
  Terminal,
  Zap,
} from 'lucide-react';
import {
  fetchLivePowerSpindownStatus,
  PowerSpindownStatusResponse,
  runLivePowerSpindownAction,
} from '../../utils/liveHostClient';

interface PowerSpindownUpsPanelProps {
  connectionMode: 'live-host' | 'offline-preview' | string;
  adminToken: string | null;
  onRequireAuth?: () => void;
  onNotify: (msg: string) => void;
  initialViewMode?: 'guided' | 'expert';
}

const PREVIEW_POWER_SPINDOWN: PowerSpindownStatusResponse = {
  ok: true,
  checkedAt: new Date().toISOString(),
  tools: { hdparm: true, rtcwake: true, upsc: true, upscmd: true },
  disks: [
    {
      name: 'sda',
      devicePath: '/dev/sda',
      size: '14.6T',
      model: 'Seagate Exos X16 16TB',
      rotational: true,
      tran: 'sata',
      powerState: 'active/idle',
      configuredMinutes: 20,
    },
    {
      name: 'sdb',
      devicePath: '/dev/sdb',
      size: '14.6T',
      model: 'Seagate Exos X16 16TB',
      rotational: true,
      tran: 'sata',
      powerState: 'standby',
      configuredMinutes: 20,
    },
    {
      name: 'nvme0n1',
      devicePath: '/dev/nvme0n1',
      size: '1.8T',
      model: 'Samsung 990 PRO 2TB',
      rotational: false,
      tran: 'nvme',
      powerState: 'active/idle',
      configuredMinutes: 0,
    },
  ],
  rtcAlarmIso: new Date(Date.now() + 8 * 3600 * 1000).toISOString(),
  rtcSchedule: {
    enabled: true,
    sleepTime: '01:00',
    wakeTime: '07:00',
    mode: 'mem',
    nextWakeIso: new Date(Date.now() + 8 * 3600 * 1000).toISOString(),
  },
  ups: {
    name: 'ups',
    model: 'APC Back-UPS BX1200MI',
    status: 'OL',
    batteryChargePct: 100,
    batteryRuntimeSec: 2580,
    loadPct: 24,
    inputVoltage: 232,
  },
  lastUpsTestAt: new Date(Date.now() - 86400000 * 14).toISOString(),
  lastUpsTestCommand: 'test.battery.start.quick',
};

const POWER_EXPERT_CHECKLIST = [
  'HDDs strikt von NVMe/SSD trennen — hdparm-Spindown ausschließlich auf rotierenden SATA/SAS-Platten einsetzen',
  'Vor aggressivem Spindown (< 15 Min.) prüfen, ob ZFS-Scrubs, Container-Logs oder Docker-Volumes ständige Schreibzugriffe auslösen',
  'RTC-Nachtruhe zuerst per Trockenlauf (rtcwake -m no -s 60) auf UTC/Localtime-Synchronität im BIOS prüfen',
  'NUT upsmon Low-Battery-Not-Aus (OB LB) auf mindestens 20 % Restladung konfigurieren, damit ZFS-Pools sauber synchronisieren',
  'USV-Batterie-Kurztest einmal pro Quartal durchführen und Austauschdatum des Blei-/LiFePO4-Akkus dokumentieren',
];

const POWER_CLI_COMMANDS = [
  { label: 'HDD-Zustand live prüfen', cmd: 'sudo hdparm -C /dev/sda /dev/sdb' },
  { label: '20-Min.-Spindown setzen (hdparm -S 240)', cmd: 'sudo hdparm -S 240 /dev/sda' },
  { label: 'NUT USV-Telemetrie auslesen', cmd: 'upsc ups@localhost' },
  { label: 'RTC-Hardware-Wecker gefahrlos testen', cmd: 'sudo rtcwake -m no -s 60 && cat /sys/class/rtc/rtc0/wakealarm' },
];

export const PowerSpindownUpsPanel: React.FC<PowerSpindownUpsPanelProps> = ({
  connectionMode,
  adminToken,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const isLive = connectionMode === 'live-host';
  const [viewMode, setViewMode] = useState<'guided' | 'expert'>(initialViewMode);
  const [status, setStatus] = useState<PowerSpindownStatusResponse | null>(() =>
    isLive ? null : PREVIEW_POWER_SPINDOWN
  );
  const [busy, setBusy] = useState(false);
  const [diskMinutes, setDiskMinutes] = useState<Record<string, number>>(() => {
    const initial: Record<string, number> = {};
    if (!isLive) {
      for (const d of PREVIEW_POWER_SPINDOWN.disks) initial[d.name] = d.configuredMinutes;
    }
    return initial;
  });
  const [rtcEnabled, setRtcEnabled] = useState<boolean>(() => !isLive && PREVIEW_POWER_SPINDOWN.rtcSchedule.enabled);
  const [sleepTime, setSleepTime] = useState('01:00');
  const [wakeTime, setWakeTime] = useState('07:00');
  const [rtcMode, setRtcMode] = useState('mem');
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);

  const sync = (st: PowerSpindownStatusResponse) => {
    setStatus(st);
    const nextMins: Record<string, number> = {};
    for (const d of st.disks) nextMins[d.name] = d.configuredMinutes;
    setDiskMinutes(nextMins);
    setRtcEnabled(Boolean(st.rtcSchedule?.enabled));
    setSleepTime(st.rtcSchedule?.sleepTime || '01:00');
    setWakeTime(st.rtcSchedule?.wakeTime || '07:00');
    setRtcMode(st.rtcSchedule?.mode || 'mem');
  };

  const load = async () => {
    if (!isLive) {
      sync({ ...PREVIEW_POWER_SPINDOWN, checkedAt: new Date().toISOString() });
      return;
    }
    if (!adminToken) return;
    setBusy(true);
    try {
      const res = await fetchLivePowerSpindownStatus(adminToken);
      sync(res);
    } catch (err) {
      if ((err as Error).message === 'AUTH_REQUIRED') onRequireAuth?.();
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    void load();
  }, [isLive, adminToken]);

  const runAction = async (payload: Record<string, unknown>) => {
    if (!isLive) {
      const act = String(payload.action || '');
      setStatus((prev) => {
        const base = prev || PREVIEW_POWER_SPINDOWN;
        if (act === 'set_spindown') {
          const dev = String(payload.device || '');
          const mins = Number(payload.minutes || 0);
          return {
            ...base,
            disks: base.disks.map((d) => (d.name === dev ? { ...d, configuredMinutes: mins } : d)),
          };
        }
        if (act === 'spin_now') {
          const dev = String(payload.device || '');
          return {
            ...base,
            disks: base.disks.map((d) => (d.name === dev ? { ...d, powerState: 'standby' } : d)),
          };
        }
        if (act === 'save_rtc_schedule') {
          return {
            ...base,
            rtcSchedule: {
              enabled: Boolean(payload.enabled),
              sleepTime: String(payload.sleepTime || '01:00'),
              wakeTime: String(payload.wakeTime || '07:00'),
              mode: String(payload.mode || 'mem'),
              nextWakeIso: payload.enabled ? new Date(Date.now() + 8 * 3600 * 1000).toISOString() : null,
            },
            rtcAlarmIso: payload.enabled ? new Date(Date.now() + 8 * 3600 * 1000).toISOString() : null,
          };
        }
        if (act === 'ups_selftest') {
          return {
            ...base,
            lastUpsTestAt: new Date().toISOString(),
            lastUpsTestCommand: String(payload.command || 'test.battery.start.quick'),
          };
        }
        return base;
      });
      if (act === 'set_spindown') {
        onNotify(`Vorschau: Spindown für /dev/${String(payload.device)} auf ${String(payload.minutes)} Min. gesetzt.`);
      } else if (act === 'spin_now') {
        onNotify(`Vorschau: /dev/${String(payload.device)} sofort in Standby versetzt.`);
      } else if (act === 'save_rtc_schedule') {
        onNotify(
          payload.enabled
            ? `Vorschau: RTC-Nachtruhe (${String(payload.sleepTime)} → ${String(payload.wakeTime)}) aktiviert.`
            : 'Vorschau: RTC-Nachtruhe deaktiviert.'
        );
      } else if (act === 'ups_selftest') {
        onNotify(`Vorschau: NUT USV-Batterietest (${String(payload.command)}) erfolgreich angestoßen.`);
      }
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusy(true);
    try {
      const res = await runLivePowerSpindownAction(adminToken, payload);
      sync(res.status);
      onNotify(res.message);
    } catch (err) {
      const msg = (err as Error).message;
      if (msg === 'AUTH_REQUIRED') onRequireAuth?.();
      else onNotify(msg);
    } finally {
      setBusy(false);
    }
  };

  const applyEnergyProfile = async (profile: 'night_saver' | 'always_on' | 'ups_quick_check') => {
    if (profile === 'night_saver') {
      setRtcEnabled(true);
      setSleepTime('01:00');
      setWakeTime('07:00');
      setRtcMode('mem');
      const hdds = (status?.disks || []).filter((d) => d.rotational);
      const nextMins = { ...diskMinutes };
      for (const h of hdds) nextMins[h.name] = 20;
      setDiskMinutes(nextMins);
      for (const h of hdds) {
        await runAction({ action: 'set_spindown', device: h.name, minutes: 20 });
      }
      await runAction({
        action: 'save_rtc_schedule',
        enabled: true,
        sleepTime: '01:00',
        wakeTime: '07:00',
        mode: 'mem',
      });
      onNotify('Profil „Nachtspar-Modus“ (HDD 20 Min. + RTC 01:00–07:00) angewendet.');
    } else if (profile === 'always_on') {
      setRtcEnabled(false);
      const hdds = (status?.disks || []).filter((d) => d.rotational);
      const nextMins = { ...diskMinutes };
      for (const h of hdds) nextMins[h.name] = 0;
      setDiskMinutes(nextMins);
      for (const h of hdds) {
        await runAction({ action: 'set_spindown', device: h.name, minutes: 0 });
      }
      await runAction({
        action: 'save_rtc_schedule',
        enabled: false,
        sleepTime,
        wakeTime,
        mode: rtcMode,
      });
      onNotify('Profil „24/7 Dauerbetrieb“ (Spindown & RTC-Nachtruhe deaktiviert) angewendet.');
    } else {
      await runAction({
        action: 'ups_selftest',
        upsName: status?.ups?.name || 'ups',
        command: 'test.battery.start.quick',
      });
    }
  };

  const handleCopyCli = (cmd: string) => {
    try {
      void navigator.clipboard?.writeText(cmd);
    } catch {
      // Ignore clipboard errors in non-browser contexts
    }
    setCopiedCmd(cmd);
    onNotify('CLI-Befehl kopiert.');
    window.setTimeout(() => setCopiedCmd((prev) => (prev === cmd ? null : prev)), 1800);
  };

  const hddCount = (status?.disks || []).filter((d) => d.rotational).length;
  const ssdCount = (status?.disks || []).filter((d) => !d.rotational).length;
  const standbyCount = (status?.disks || []).filter((d) => d.powerState === 'standby').length;
  const upsRuntimeMin = status?.ups ? Math.round(status.ups.batteryRuntimeSec / 60) : 0;

  return (
    <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-100 dark:border-white/[0.08]">
        <div>
          <div className="flex items-center gap-2">
            <Moon className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              USV-Not-Aus (NUT), HDD-Spindown &amp; Stromspar-Studio
            </h2>
          </div>
          <p className="text-xs font-mono text-slate-500 mt-1">
            hdparm -S / -y · rtcwake Hardware-Wecker · NUT upscmd Batterieselbsttest
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setViewMode('guided')}
              className={`px-2.5 py-1 rounded-md font-medium inline-flex items-center gap-1.5 transition-colors ${
                viewMode === 'guided'
                  ? 'bg-white dark:bg-[#1C1C1C] text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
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
                  ? 'bg-white dark:bg-[#1C1C1C] text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Terminal className="w-3.5 h-3.5" />
              Experten-Checkliste
            </button>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => void load()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.14] hover:bg-slate-50 dark:hover:bg-white/[0.05]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
            Aktualisieren
          </button>
        </div>
      </div>

      {viewMode === 'guided' ? (
        <div className="space-y-5">
          {/* 4-Card KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/50 dark:bg-[#050505]">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Laufwerke</div>
              <div className="mt-1 text-sm font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                {hddCount} HDD · {ssdCount} SSD/NVMe
              </div>
            </div>
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/50 dark:bg-[#050505]">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">HDD-Spindown</div>
              <div className="mt-1 text-sm font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                {standbyCount}/{hddCount} im Standby
              </div>
            </div>
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/50 dark:bg-[#050505]">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">RTC-Nachtruhe</div>
              <div className="mt-1 text-sm font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                {rtcEnabled ? `${sleepTime}–${wakeTime}` : 'Deaktiviert'}
              </div>
            </div>
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/50 dark:bg-[#050505]">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">NUT USV-Status</div>
              <div className="mt-1 text-sm font-mono font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                {status?.ups
                  ? `${status.ups.status} · ${status.ups.batteryChargePct}% (${upsRuntimeMin}m)`
                  : 'Keine USV erkannt'}
              </div>
            </div>
          </div>

          {/* 1-Klick Energiespar- & USV-Profile */}
          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-900 dark:text-white">
              1-Klick Energiespar- &amp; USV-Profile
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              <button
                type="button"
                disabled={busy}
                onClick={() => void applyEnergyProfile('night_saver')}
                className="text-left p-3 rounded-lg border border-slate-200 dark:border-white/[0.1] hover:border-[#0067C0] dark:hover:border-[#4CC2FF] bg-slate-50/40 dark:bg-[#050505] transition-colors"
              >
                <div className="text-xs font-semibold text-slate-900 dark:text-white">
                  Nachtspar-Modus (Home-NAS)
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  HDD-Spindown 20 Min. + RTC-Schlafzeit 01:00–07:00 (S3)
                </div>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void applyEnergyProfile('always_on')}
                className="text-left p-3 rounded-lg border border-slate-200 dark:border-white/[0.1] hover:border-[#0067C0] dark:hover:border-[#4CC2FF] bg-slate-50/40 dark:bg-[#050505] transition-colors"
              >
                <div className="text-xs font-semibold text-slate-900 dark:text-white">
                  24/7 Dauerbetrieb (Server)
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Kein HDD-Spindown, RTC aus — maximale Antwortzeit für VMs &amp; Pools
                </div>
              </button>
              <button
                type="button"
                disabled={busy || !status?.ups}
                onClick={() => void applyEnergyProfile('ups_quick_check')}
                className="text-left p-3 rounded-lg border border-slate-200 dark:border-white/[0.1] hover:border-[#0067C0] dark:hover:border-[#4CC2FF] bg-slate-50/40 dark:bg-[#050505] transition-colors disabled:opacity-40"
              >
                <div className="text-xs font-semibold text-slate-900 dark:text-white">
                  USV-Notfalltest (Kurztest)
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Prüft USV-Batterie per NUT upscmd ohne Ausfall der Stromversorgung
                </div>
              </button>
            </div>
          </div>

          {/* 1. HDD Spindown */}
          <div className="space-y-2.5">
            <div className="text-xs font-semibold flex items-center gap-1.5">
              <HardDrive className="w-3.5 h-3.5 text-slate-500" />
              Festplatten-Spindown (hdparm)
            </div>
            {!status?.disks.length ? (
              <div className="p-3 rounded-lg border border-dashed border-slate-200 dark:border-white/[0.1] text-xs text-slate-500">
                {isLive
                  ? 'Keine SATA-/SAS-Blockgeräte für hdparm gefunden.'
                  : 'Live-Laufwerksstatus erscheint bei Verbindung mit einem Arch-Linux-Host.'}
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-white/[0.07] border border-slate-200 dark:border-white/[0.08] rounded-lg">
                {status.disks.map((d) => (
                  <div key={d.name} className="p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div>
                      <div className="font-mono font-semibold text-slate-900 dark:text-white">
                        {d.devicePath} · {d.model} ({d.size})
                      </div>
                      <div className="font-mono text-[11px] text-slate-500">
                        Typ: {d.rotational ? 'HDD' : 'SSD/NVMe'} · Bus: {d.tran} · Status: {d.powerState}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <select
                        value={diskMinutes[d.name] ?? 0}
                        onChange={(e) =>
                          setDiskMinutes((prev) => ({ ...prev, [d.name]: Number(e.target.value) }))
                        }
                        className="px-2 py-1 rounded-md border border-slate-200 dark:border-white/[0.14] bg-white dark:bg-black font-mono text-xs"
                      >
                        <option value={0}>Aus (kein Spindown)</option>
                        <option value={10}>10 Min.</option>
                        <option value={20}>20 Min.</option>
                        <option value={30}>30 Min.</option>
                        <option value={60}>60 Min.</option>
                      </select>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void runAction({
                            action: 'set_spindown',
                            device: d.name,
                            minutes: diskMinutes[d.name] ?? 0,
                          })
                        }
                        className="px-2.5 py-1 rounded-md bg-[#0067C0] dark:bg-[#0078D4] text-white font-semibold"
                      >
                        Zeit setzen
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void runAction({ action: 'spin_now', device: d.name })}
                        className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-white/[0.14] font-medium hover:bg-slate-50 dark:hover:bg-white/[0.06]"
                      >
                        Sofort Standby
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 2. RTC Night Sleep Schedule & 3. UPS Self-Test */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="p-4 rounded-lg border border-slate-200 dark:border-white/[0.08] space-y-3">
              <div className="flex items-center justify-between">
                <div className="text-xs font-semibold flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-slate-500" />
                  RTC-Nachtruhe &amp; Aufwach-Wecker (rtcwake)
                </div>
                <label className="inline-flex items-center gap-1.5 text-xs">
                  <input
                    type="checkbox"
                    checked={rtcEnabled}
                    onChange={(e) => setRtcEnabled(e.target.checked)}
                  />
                  Aktiv
                </label>
              </div>
              <div className="grid grid-cols-3 gap-2 text-xs">
                <label className="space-y-1">
                  <span className="text-slate-500">Schlafzeit</span>
                  <input
                    type="time"
                    value={sleepTime}
                    onChange={(e) => setSleepTime(e.target.value)}
                    className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.14] bg-white dark:bg-black font-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-500">Weckzeit</span>
                  <input
                    type="time"
                    value={wakeTime}
                    onChange={(e) => setWakeTime(e.target.value)}
                    className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.14] bg-white dark:bg-black font-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-500">Modus</span>
                  <select
                    value={rtcMode}
                    onChange={(e) => setRtcMode(e.target.value)}
                    className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.14] bg-white dark:bg-black font-mono"
                  >
                    <option value="mem">Suspend (S3)</option>
                    <option value="disk">Hibernate (S4)</option>
                    <option value="off">Poweroff (S5)</option>
                  </select>
                </label>
              </div>
              <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-slate-500">
                <span>
                  Nächster RTC-Alarm:{' '}
                  {status?.rtcAlarmIso ? status.rtcAlarmIso.replace('T', ' ').slice(0, 16) : 'nicht gesetzt'}
                </span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void runAction({
                      action: 'save_rtc_schedule',
                      enabled: rtcEnabled,
                      sleepTime,
                      wakeTime,
                      mode: rtcMode,
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0067C0] dark:bg-[#0078D4] text-white font-sans font-semibold text-xs"
                >
                  <Save className="w-3.5 h-3.5" />
                  RTC-Plan speichern
                </button>
              </div>
            </div>

            <div className="p-4 rounded-lg border border-slate-200 dark:border-white/[0.08] space-y-3">
              <div className="text-xs font-semibold flex items-center gap-1.5">
                <BatteryCharging className="w-3.5 h-3.5 text-slate-500" />
                USV-Batterie-Selbsttest (NUT upscmd)
              </div>
              {status?.ups ? (
                <div className="grid grid-cols-2 gap-2 text-xs font-mono tabular-nums">
                  <div>USV: {status.ups.model}</div>
                  <div>Status: {status.ups.status}</div>
                  <div>Akku: {status.ups.batteryChargePct}%</div>
                  <div>Last: {status.ups.loadPct}% · {status.ups.inputVoltage} V</div>
                </div>
              ) : (
                <div className="text-xs text-slate-500">
                  Keine aktive NUT-USV über <code className="font-mono">upsc</code> erkannt.
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={busy || !status?.ups}
                  onClick={() =>
                    void runAction({
                      action: 'ups_selftest',
                      upsName: status?.ups?.name || 'ups',
                      command: 'test.battery.start.quick',
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#0067C0] dark:bg-[#0078D4] text-white disabled:opacity-40"
                >
                  <Zap className="w-3.5 h-3.5" />
                  Kurztest starten
                </button>
                <button
                  type="button"
                  disabled={busy || !status?.ups}
                  onClick={() =>
                    void runAction({
                      action: 'ups_selftest',
                      upsName: status?.ups?.name || 'ups',
                      command: 'test.battery.start.deep',
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.14] disabled:opacity-40"
                >
                  Tiefentest
                </button>
              </div>
              {status?.lastUpsTestAt && (
                <div className="text-[11px] font-mono text-slate-500">
                  Letzter Test: {status.lastUpsTestAt.slice(0, 19).replace('T', ' ')} ({status.lastUpsTestCommand})
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="border border-slate-200 dark:border-white/[0.08] rounded-lg p-4 space-y-2.5">
            <div className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              Experten-Checkliste: USV-Not-Aus, Spindown &amp; RTC-Sicherheit
            </div>
            <ul className="space-y-2 text-xs text-slate-700 dark:text-slate-300">
              {POWER_EXPERT_CHECKLIST.map((item, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="border border-slate-200 dark:border-white/[0.08] rounded-lg p-4 space-y-2.5">
            <div className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Terminal className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              Arch Linux CLI-Diagnosebefehle (hdparm · NUT · rtcwake)
            </div>
            <div className="space-y-2">
              {POWER_CLI_COMMANDS.map((entry) => (
                <div
                  key={entry.cmd}
                  className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-50 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.08]"
                >
                  <div className="min-w-0">
                    <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      {entry.label}
                    </div>
                    <code className="text-xs font-mono text-slate-900 dark:text-slate-100 break-all">
                      {entry.cmd}
                    </code>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyCli(entry.cmd)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-white/[0.12] hover:bg-slate-100 dark:hover:bg-white/[0.06] shrink-0"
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
