import React, { useCallback, useEffect, useState } from 'react';
import { LiveHostPendingCard, useLiveDataState } from '../LiveHostPendingCard';
import {
  BatteryCharging,
  Calculator,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Copy,
  Fan,
  Moon,
  Play,
  Plus,
  Power,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Terminal,
  Trash2,
  Zap,
} from 'lucide-react';
import {
  EnergyIdlePolicy,
  EnergyWolProfile,
  fetchLiveEnergyWolStatus,
  LiveEnergyWolStatusResponse,
  runLiveEnergyWolAction,
  UpsDryRunReport,
} from '../../utils/liveHostClient';

interface SmartEnergyWolPanelProps {
  liveConnected?: boolean;
  liveAuthToken?: string | null;
  onAddLog?: (type: 'info' | 'warn' | 'error' | 'success', source: string, msg: string) => void;
  initialViewMode?: 'guided' | 'expert';
}

const FAN_PROFILES = [
  { id: 'silent', label: 'Leise / Nachtbetrieb', pwmPct: 30, spindownMin: 15, note: 'Ideal für Wohnräume (22:00–07:00), HDD-Spindown nach 15 Min.' },
  { id: 'balanced', label: 'Ausgewogen (Standard)', pwmPct: 50, spindownMin: 30, note: 'Ausgewogene Laufwerkskühlung (<38 °C) bei moderater Lautstärke.' },
  { id: 'cool', label: 'Max. Kühlung / Scrub', pwmPct: 80, spindownMin: 0, note: 'Kein HDD-Spindown, hohe Lüfterdrehzahl für ZFS-Scrubs & Sommer.' },
] as const;

const ENERGY_EXPERT_CHECKLIST = [
  {
    id: 'nut_check',
    title: 'USV / NUT-Kommunikation live prüfen',
    detail: 'Batteriestand, Restlaufzeit (battery.runtime) und Status (OL/OB) abfragen.',
    command: 'upsc ups@localhost 2>/dev/null || systemctl status nut-monitor.service --no-pager',
  },
  {
    id: 'fan_sensors',
    title: 'Lüfterdrehzahlen & Temperatursensoren auslesen',
    detail: 'Prüfen von CPU-, NVMe- und Gehäuse-Lüfterkurven via lm_sensors.',
    command: 'sensors | head -n 30',
  },
  {
    id: 'hdd_spindown',
    title: 'HDD-Spindown-Timer (hdparm) kontrollieren',
    detail: 'Standby-Timeout für mechanische Festplatten im Dauerbetrieb prüfen.',
    command: 'sudo hdparm -C /dev/sd[a-d]',
  },
  {
    id: 'cpu_gov',
    title: 'CPU-Power-Governor & C-States überprüfen',
    detail: 'Energiesparmodus (powersave / schedutil) im Arch-Kernel verifizieren.',
    command: 'cat /sys/devices/system/cpu/cpu0/cpufreq/scaling_governor',
  },
];

const PREVIEW_ENERGY_WOL: LiveEnergyWolStatusResponse = {
  ok: true,
  profiles: [
    {
      id: 'wol-backup-01',
      name: 'Offsite Backup-NAS (Keller)',
      mac: 'D8:BB:C1:42:9E:1A',
      host: '192.168.10.210',
      broadcastIp: '192.168.10.255',
      checkPort: 22,
      waitTimeoutSec: 120,
      replicationPlanId: 'zfs-nightly-tank',
      autoSleepAfterSync: true,
      updatedAt: new Date().toISOString(),
    },
  ],
  idlePolicy: {
    enabled: true,
    idleMinutesThreshold: 45,
    maxCpuLoad1m: 0.35,
    requireZeroShareClients: true,
    requireZeroActiveJobs: true,
    suspendMode: 'mem',
    quietHoursStart: '01:00',
    quietHoursEnd: '06:30',
  },
  idleEvaluation: {
    canSuspend: false,
    cpuLoad1m: 0.24,
    activeClients: 2,
    runningJobs: 0,
    uptimeMinutes: 1420,
    blockers: ['2 aktive SMB/NFS-Clients verbunden'],
    checkedAt: new Date().toISOString(),
  },
  replicationPlans: [
    { id: 'zfs-nightly-tank', label: 'ZFS tank/daten → backup-nas/archive' },
    { id: 'zfs-vms-weekly', label: 'ZFS tank/vms → backup-nas/vms' },
  ],
  lastOrchestrationRuns: [
    {
      id: 'run-demo-1',
      profileName: 'Offsite Backup-NAS (Keller)',
      host: '192.168.10.210',
      status: 'Erfolgreich geweckt, synchronisiert & in Standby versetzt',
      finishedAt: new Date(Date.now() - 28_800_000).toISOString(),
    },
  ],
};

export const SmartEnergyWolPanel: React.FC<SmartEnergyWolPanelProps> = ({
  liveConnected = false,
  liveAuthToken = null,
  onAddLog,
  initialViewMode = 'guided',
}) => {
  const [viewMode, setViewMode] = useState<'guided' | 'expert'>(initialViewMode);
  const [status, setStatus] = useLiveDataState<LiveEnergyWolStatusResponse>(liveConnected, PREVIEW_ENERGY_WOL);
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  // Electricity cost calculator & fan schedule state
  const [activeWatts, setActiveWatts] = useState(58);
  const [sleepWatts, setSleepWatts] = useState(14);
  const [quietHoursPerDay, setQuietHoursPerDay] = useState(8);
  const [priceEurPerKwh, setPriceEurPerKwh] = useState(0.34);
  const [fanProfileId, setFanProfileId] = useState<'silent' | 'balanced' | 'cool'>('balanced');

  // UPS Dry-Run state
  const [batteryThresholdPct, setBatteryThresholdPct] = useState(20);
  const [graceSeconds, setGraceSeconds] = useState(45);
  const [upsReport, setUpsReport] = useState<UpsDryRunReport | null>(null);
  const [checkedSteps, setCheckedSteps] = useState<Record<string, boolean>>({});

  // New/Edit WoL profile form
  const [name, setName] = useState('');
  const [mac, setMac] = useState('');
  const [host, setHost] = useState('');
  const [broadcastIp, setBroadcastIp] = useState('255.255.255.255');
  const [checkPort, setCheckPort] = useState(22);
  const [waitTimeoutSec, setWaitTimeoutSec] = useState(120);
  const [replicationPlanId, setReplicationPlanId] = useState('');
  const [autoSleepAfterSync, setAutoSleepAfterSync] = useState(true);

  // Idle policy state
  const [idlePolicy, setIdlePolicy] = useState<EnergyIdlePolicy>(
    liveConnected
      ? {
          enabled: false,
          idleMinutesThreshold: 45,
          maxCpuLoad1m: 0.35,
          requireZeroShareClients: true,
          requireZeroActiveJobs: true,
          suspendMode: 'mem',
          quietHoursStart: '01:00',
          quietHoursEnd: '06:30',
        }
      : PREVIEW_ENERGY_WOL.idlePolicy
  );

  const loadStatus = useCallback(async () => {
    if (!liveConnected) return;
    setLoading(true);
    try {
      const resp = await fetchLiveEnergyWolStatus(liveAuthToken);
      setStatus(resp);
      setIdlePolicy(resp.idlePolicy);
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Smart-Energie-Status konnte nicht geladen werden.',
      });
    } finally {
      setLoading(false);
    }
  }, [liveConnected, liveAuthToken]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyKey('save-profile');
    setFeedback(null);
    try {
      if (!liveConnected) {
        const created: EnergyWolProfile = {
          id: `wol-${Date.now()}`,
          name: name.trim(),
          mac: mac.trim().toUpperCase(),
          host: host.trim(),
          broadcastIp: broadcastIp.trim() || '255.255.255.255',
          checkPort,
          waitTimeoutSec,
          replicationPlanId,
          autoSleepAfterSync,
          updatedAt: new Date().toISOString(),
        };
        setStatus((prev) => ({ ...prev, profiles: [created, ...prev.profiles] }));
        setName('');
        setMac('');
        setHost('');
        const msg = `Vorschau: Backup-NAS WoL-Profil „${created.name}“ gespeichert.`;
        setFeedback({ tone: 'ok', text: msg });
        onAddLog?.('success', 'Smart-Energie', msg);
        return;
      }
      const resp = await runLiveEnergyWolAction(liveAuthToken, {
        action: 'save_profile',
        profile: {
          name: name.trim(),
          mac: mac.trim(),
          host: host.trim(),
          broadcastIp: broadcastIp.trim(),
          checkPort,
          waitTimeoutSec,
          replicationPlanId,
          autoSleepAfterSync,
        },
      });
      setStatus(resp.status);
      setName('');
      setMac('');
      setHost('');
      setFeedback({ tone: 'ok', text: resp.message });
      onAddLog?.('success', 'Smart-Energie', resp.message);
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'WoL-Profil konnte nicht gespeichert werden.',
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleProfileAction = async (
    action: 'wake_now' | 'run_orchestration' | 'delete_profile',
    profile: EnergyWolProfile
  ) => {
    setBusyKey(`${action}-${profile.id}`);
    setFeedback(null);
    try {
      if (!liveConnected) {
        if (action === 'delete_profile') {
          setStatus((prev) => ({
            ...prev,
            profiles: prev.profiles.filter((p) => p.id !== profile.id),
          }));
          setFeedback({ tone: 'ok', text: `Vorschau: Profil „${profile.name}“ entfernt.` });
          return;
        }
        const msg =
          action === 'wake_now'
            ? `Vorschau: Magic-Packet (UDP) an ${profile.mac} über ${profile.broadcastIp} gesendet.`
            : `Vorschau: WoL-Backup-Kette (Wecken → Port ${profile.checkPort} → ZFS-Sync) für „${profile.name}“ in der Job-Queue gestartet.`;
        setFeedback({ tone: 'ok', text: msg });
        onAddLog?.('info', 'WoL-Orchestrierung', msg);
        return;
      }
      const resp = await runLiveEnergyWolAction(liveAuthToken, {
        action,
        profileId: profile.id,
      });
      setStatus(resp.status);
      setFeedback({ tone: 'ok', text: resp.message });
      onAddLog?.('success', 'WoL-Orchestrierung', resp.message);
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'WoL-Aktion fehlgeschlagen.',
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleIdlePolicyAction = async (action: 'save_idle_policy' | 'evaluate_idle') => {
    setBusyKey(action);
    setFeedback(null);
    try {
      if (!liveConnected) {
        setStatus((prev) => ({
          ...prev,
          idlePolicy,
          idleEvaluation: { ...prev.idleEvaluation, checkedAt: new Date().toISOString() },
        }));
        setFeedback({
          tone: 'ok',
          text:
            action === 'save_idle_policy'
              ? 'Vorschau: Leerlauf-Standby-Richtlinie gespeichert.'
              : 'Vorschau: Leerlauf-Wächter neu ausgewertet.',
        });
        return;
      }
      const resp = await runLiveEnergyWolAction(liveAuthToken, {
        action,
        idlePolicy,
      });
      setStatus(resp.status);
      setIdlePolicy(resp.status.idlePolicy);
      setFeedback({ tone: 'ok', text: resp.message });
      onAddLog?.('info', 'Smart-Energie', resp.message);
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Leerlauf-Richtlinie fehlgeschlagen.',
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleUpsDryRun = async () => {
    setBusyKey('ups_dry_run');
    setFeedback(null);
    try {
      if (!liveConnected) {
        const simulated: UpsDryRunReport = {
          executedAt: new Date().toISOString(),
          dryRunOnly: true,
          actuallyPoweredOff: false,
          overallReady: true,
          batteryThresholdPct,
          graceSeconds,
          estimatedTotalSeconds: 26,
          steps: [
            { id: 'sync_pools', step: 1, title: 'Dateisystem- & Pool-Sync (TXG-Flush)', status: 'ok', durationEstimateSec: 4, detail: 'OpenZFS tank-Pool erkannt — sauberer TXG-Flush vor Shutdown bereit' },
            { id: 'stop_workloads', step: 2, title: 'Container & KVM-VMs geordnet herunterfahren', status: 'ok', durationEstimateSec: 10, detail: '4 Docker-Container, 1 KVM-VM — geordneter SIGTERM/ACPI-Shutdown (~10s)' },
            { id: 'drain_shares', step: 3, title: 'SMB-/NFS-Freigaben & aktive Jobs entleeren', status: 'ok', durationEstimateSec: 5, detail: '0 kritische Schreibjobs aktiv — Freigaben sicher trennbar' },
            { id: 'nut_notify', step: 4, title: 'USV-NUT-Alarm (FSD) & Slave-Benachrichtigung', status: 'ok', durationEstimateSec: 3, detail: `NUT-Signal (FSD) an Slaves bei <= ${batteryThresholdPct}% Akku bereit (Vorschau)` },
            { id: 'poweroff_guard', step: 5, title: 'Abschluss-Prüfung (systemctl poweroff — Trockenlauf)', status: 'ok', durationEstimateSec: 4, detail: `Trockenlauf bestanden (~26s Abschaltkette, Schonfrist ${graceSeconds}s). Host blieb online.` },
          ],
        };
        setUpsReport(simulated);
        const msg = 'USV-Notabschalt-Trockenlauf erfolgreich abgeschlossen (Host blieb eingeschaltet · Vorschau).';
        setFeedback({ tone: 'ok', text: msg });
        onAddLog?.('success', 'USV-Trockenlauf', msg);
        return;
      }
      const resp = await runLiveEnergyWolAction(liveAuthToken, {
        action: 'ups_dry_run',
        batteryThresholdPct,
        graceSeconds,
      });
      setStatus(resp.status);
      if (resp.dryRunReport) setUpsReport(resp.dryRunReport);
      setFeedback({ tone: 'ok', text: resp.message });
      onAddLog?.('success', 'USV-Trockenlauf', resp.message);
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'USV-Trockenlauf fehlgeschlagen.',
      });
    } finally {
      setBusyKey(null);
    }
  };

  const copyCommand = (cmd: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(cmd);
      setFeedback({ tone: 'ok', text: 'Befehl in die Zwischenablage kopiert.' });
    }
  };

  if (!status) {
    return (
      <LiveHostPendingCard
        loading={loading}
        onRetry={() => void loadStatus()}
      />
    );
  }

  const evalData = status.idleEvaluation;
  const activeHours = Math.max(0, 24 - quietHoursPerDay);
  const kwhYearAlwaysOn = (activeWatts * 24 * 365) / 1000;
  const kwhYearWithSchedule = ((activeWatts * activeHours + sleepWatts * quietHoursPerDay) * 365) / 1000;
  const kwhSavedYear = Math.max(0, kwhYearAlwaysOn - kwhYearWithSchedule);
  const costYearEur = kwhYearWithSchedule * priceEurPerKwh;
  const costMonthEur = costYearEur / 12;
  const savedYearEur = kwhSavedYear * priceEurPerKwh;
  const selectedFanProfile = FAN_PROFILES.find((f) => f.id === fanProfileId) || FAN_PROFILES[1];

  return (
    <div className="space-y-4">
      {/* Header + Dual-View Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-zinc-800 pb-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-100 flex items-center gap-2">
            <Zap className="w-4 h-4 text-amber-500" />
            Energie- &amp; Lüfter-Zeitplan, Stromkosten-Rechner &amp; USV-Trockenlauf
          </h3>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
            Watt-/kWh-Sparrechner · Lüfter-/Spindown-Profile · Zerstörungsfreier USV-Notabschalt-Trockenlauf &amp; WoL-Orchestrierung
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-black p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setViewMode('guided')}
              className={`px-2.5 py-1.5 rounded-md font-semibold inline-flex items-center gap-1.5 ${
                viewMode === 'guided'
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-600 dark:text-zinc-300'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Ansicht 1: Geführter Assistent</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('expert')}
              className={`px-2.5 py-1.5 rounded-md font-semibold inline-flex items-center gap-1.5 ${
                viewMode === 'expert'
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-600 dark:text-zinc-300'
              }`}
            >
              <ClipboardCheck className="w-3.5 h-3.5" />
              <span>Ansicht 2: Experten-Zeitplan</span>
            </button>
          </div>
          <button
            type="button"
            onClick={() => void loadStatus()}
            disabled={loading}
            className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#0A0A0A] text-slate-700 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-900 inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Aktualisieren
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`px-3 py-2 rounded-lg border text-xs flex items-center gap-2 ${
            feedback.tone === 'ok'
              ? 'border-emerald-500/30 bg-emerald-500/5 text-emerald-700 dark:text-emerald-300'
              : 'border-rose-500/30 bg-rose-500/5 text-rose-700 dark:text-rose-300'
          }`}
        >
          {feedback.tone === 'ok' ? (
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Stromkosten-Rechner, Lüfter-Zeitplan & USV-Trockenlauf */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Electricity Cost & Fan/Spindown Planner */}
        <div className="xl:col-span-6 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-zinc-800 rounded-lg p-4 space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-semibold text-slate-900 dark:text-zinc-100 flex items-center gap-1.5">
              <Calculator className="w-4 h-4 text-emerald-500" />
              <span>Stromkosten-Rechner &amp; Lüfter-Zeitplan</span>
            </h4>
            <span className="font-mono text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold">
              −{savedYearEur.toFixed(0)} €/Jahr Ersparnis
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Aktiv (Watt)</label>
              <input
                type="number"
                min={5}
                max={1200}
                value={activeWatts}
                onChange={(e) => setActiveWatts(Math.max(5, Number(e.target.value) || 58))}
                className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-black font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Ruhezeit (Watt)</label>
              <input
                type="number"
                min={1}
                max={400}
                value={sleepWatts}
                onChange={(e) => setSleepWatts(Math.max(1, Number(e.target.value) || 14))}
                className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-black font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Ruhezeit (Std/Tag)</label>
              <input
                type="number"
                min={0}
                max={22}
                value={quietHoursPerDay}
                onChange={(e) => setQuietHoursPerDay(Math.max(0, Math.min(22, Number(e.target.value) || 0)))}
                className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-black font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Tarif (€/kWh)</label>
              <input
                type="number"
                step={0.01}
                min={0.05}
                max={2}
                value={priceEurPerKwh}
                onChange={(e) => setPriceEurPerKwh(Math.max(0.05, Number(e.target.value) || 0.34))}
                className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-black font-mono tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 pt-1">
            <div className="rounded-lg border border-slate-200 dark:border-zinc-800 px-2.5 py-2">
              <div className="text-[10px] text-slate-500 uppercase">Monat</div>
              <div className="text-sm font-bold font-mono tabular-nums">{costMonthEur.toFixed(2)} €</div>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-zinc-800 px-2.5 py-2">
              <div className="text-[10px] text-slate-500 uppercase">Jahr</div>
              <div className="text-sm font-bold font-mono tabular-nums">{costYearEur.toFixed(0)} €</div>
              <div className="text-[10px] text-slate-500 font-mono">{kwhYearWithSchedule.toFixed(0)} kWh</div>
            </div>
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/[0.06] px-2.5 py-2">
              <div className="text-[10px] text-emerald-600 dark:text-emerald-400 uppercase">Ersparnis/Jahr</div>
              <div className="text-sm font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                {savedYearEur.toFixed(0)} €
              </div>
              <div className="text-[10px] text-emerald-600/80 dark:text-emerald-400/80 font-mono">
                {kwhSavedYear.toFixed(0)} kWh gespart
              </div>
            </div>
          </div>

          {/* Fan & HDD Spindown Schedule Presets */}
          <div className="pt-2 border-t border-slate-200 dark:border-zinc-800 space-y-2">
            <div className="font-semibold flex items-center gap-1.5 text-slate-800 dark:text-zinc-200">
              <Fan className="w-3.5 h-3.5 text-sky-500" />
              <span>Lüfter- &amp; HDD-Spindown-Profil</span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {FAN_PROFILES.map((fp) => (
                <button
                  key={fp.id}
                  type="button"
                  onClick={() => setFanProfileId(fp.id)}
                  className={`px-2 py-1.5 rounded-lg border text-left transition-colors ${
                    fanProfileId === fp.id
                      ? 'border-sky-500 bg-sky-500/10 text-sky-700 dark:text-sky-300'
                      : 'border-slate-200 dark:border-zinc-800 hover:bg-slate-50 dark:hover:bg-zinc-900'
                  }`}
                >
                  <div className="font-semibold text-[11px]">{fp.label}</div>
                  <div className="font-mono text-[10px] text-slate-500">
                    PWM {fp.pwmPct}% · {fp.spindownMin > 0 ? `${fp.spindownMin}m Spindown` : 'Dauerlauf'}
                  </div>
                </button>
              ))}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-zinc-400">{selectedFanProfile.note}</div>
          </div>
        </div>

        {/* Non-Destructive UPS Emergency Shutdown Dry-Run */}
        <div className="xl:col-span-6 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-zinc-800 rounded-lg p-4 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-semibold text-slate-900 dark:text-zinc-100 flex items-center gap-1.5">
              <BatteryCharging className="w-4 h-4 text-amber-500" />
              <span>USV-Notabschalt-Trockenlauf (NUT Dry-Run)</span>
            </h4>
            <button
              type="button"
              disabled={busyKey === 'ups_dry_run'}
              onClick={() => void handleUpsDryRun()}
              className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-semibold inline-flex items-center gap-1.5"
            >
              <Play className="w-3.5 h-3.5" />
              <span>{busyKey === 'ups_dry_run' ? 'Prüfe Kette…' : 'Trockenlauf starten'}</span>
            </button>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-zinc-400">
            Verifiziert alle 5 Notabschalt-Stufen (ZFS/Btrfs-Sync, Container/VMs, Shares, NUT-Slaves, Poweroff-Guard) komplett gefahrlos — dein NAS bleibt eingeschaltet.
          </p>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Akku-Schwelle für Abschaltung (%)</label>
              <input
                type="number"
                min={5}
                max={80}
                value={batteryThresholdPct}
                onChange={(e) => setBatteryThresholdPct(Math.max(5, Math.min(80, Number(e.target.value) || 20)))}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-black font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Vorlauf-Schonfrist (Sek.)</label>
              <input
                type="number"
                min={10}
                max={300}
                value={graceSeconds}
                onChange={(e) => setGraceSeconds(Math.max(10, Math.min(300, Number(e.target.value) || 45)))}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-black font-mono tabular-nums"
              />
            </div>
          </div>

          {upsReport ? (
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/[0.04] p-3 space-y-2">
              <div className="flex items-center justify-between font-semibold text-emerald-700 dark:text-emerald-300">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Trockenlauf bestanden (~{upsReport.estimatedTotalSeconds}s Abschaltkette)
                </span>
                <span className="font-mono text-[10px]">Poweroff: DEAKTIVIERT</span>
              </div>
              <div className="space-y-1">
                {upsReport.steps.map((st) => (
                  <div key={st.id} className="flex items-start justify-between gap-2 text-[11px]">
                    <span className={st.status === 'warn' ? 'text-amber-600 dark:text-amber-400' : 'text-slate-700 dark:text-zinc-300'}>
                      <strong>{st.step}. {st.title}:</strong> {st.detail}
                    </span>
                    <span className="font-mono text-slate-500 shrink-0">~{st.durationEstimateSec}s</span>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="rounded-lg border border-dashed border-slate-300 dark:border-zinc-800 p-3 text-[11px] text-slate-500">
              Noch kein Trockenlauf ausgeführt. Klicke auf „Trockenlauf starten“, um die Notabschaltkette ohne Ausfall zu testen.
            </div>
          )}
        </div>
      </div>

      {viewMode === 'expert' ? (
        /* Expert View: CLI Checklist & Systemd Timer Commands */
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-zinc-800 rounded-lg p-4 space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-semibold flex items-center gap-2 text-slate-900 dark:text-zinc-100">
              <Terminal className="w-4 h-4 text-sky-500" />
              <span>Experten-Checkliste: Energie-, Lüfter- &amp; USV-Befehle</span>
            </h4>
            <button
              type="button"
              onClick={() => setCheckedSteps({})}
              className="text-[11px] text-slate-500 hover:text-slate-900 dark:hover:text-white"
            >
              Zurücksetzen
            </button>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-zinc-800">
            {ENERGY_EXPERT_CHECKLIST.map((item, idx) => {
              const done = Boolean(checkedSteps[item.id]);
              return (
                <div key={item.id} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <label className="flex items-start gap-2 cursor-pointer flex-1">
                    <input
                      type="checkbox"
                      checked={done}
                      onChange={(e) => setCheckedSteps((p) => ({ ...p, [item.id]: e.target.checked }))}
                      className="mt-0.5 rounded"
                    />
                    <div>
                      <div className={`font-semibold ${done ? 'line-through text-slate-400' : ''}`}>
                        {idx + 1}. {item.title}
                      </div>
                      <div className="text-[11px] text-slate-500">{item.detail}</div>
                    </div>
                  </label>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <code className="px-2 py-1 rounded bg-slate-100 dark:bg-black border border-slate-200 dark:border-zinc-800 font-mono text-[11px] max-w-[340px] truncate">
                      {item.command}
                    </code>
                    <button
                      type="button"
                      onClick={() => copyCommand(item.command)}
                      className="p-1.5 rounded border border-slate-200 dark:border-zinc-800"
                      title="Befehl kopieren"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        /* Grid: Left WoL Backup-NAS Orchestration, Right Idle Standby Guard */
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          {/* WoL Orchestration */}
          <div className="xl:col-span-7 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-zinc-800 rounded-lg p-4 space-y-4">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-semibold text-slate-900 dark:text-zinc-100 flex items-center gap-1.5">
              <Power className="w-4 h-4 text-sky-500" />
              Wake-on-LAN Backup-Ziele ({status.profiles.length})
            </h4>
            <span className="text-[11px] font-mono text-slate-500 dark:text-zinc-500">
              3-Schritt-Kette: Magic-Packet → Port-Check → ZFS-Sync
            </span>
          </div>

          {/* Profiles List */}
          <div className="divide-y divide-slate-200 dark:divide-zinc-800">
            {status.profiles.length === 0 ? (
              <div className="py-5 text-center text-xs text-slate-500 dark:text-zinc-500">
                Noch kein Backup-NAS WoL-Profil hinterlegt.
              </div>
            ) : (
              status.profiles.map((p) => (
                <div key={p.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 dark:text-zinc-100">
                      {p.name}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 dark:text-zinc-500 mt-0.5">
                      {p.mac} · {p.host}:{p.checkPort} · Timeout {p.waitTimeoutSec}s
                      {p.autoSleepAfterSync ? ' · Auto-Standby' : ''}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={busyKey !== null}
                      onClick={() => void handleProfileAction('wake_now', p)}
                      className="px-2.5 py-1 text-xs font-medium rounded border border-slate-200 dark:border-zinc-700 text-slate-700 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-900 inline-flex items-center gap-1"
                    >
                      <Zap className="w-3 h-3 text-amber-500" />
                      Wecken
                    </button>
                    <button
                      type="button"
                      disabled={busyKey !== null}
                      onClick={() => void handleProfileAction('run_orchestration', p)}
                      className="px-2.5 py-1 text-xs font-medium rounded bg-sky-600 hover:bg-sky-700 text-white inline-flex items-center gap-1"
                    >
                      <Play className="w-3 h-3" />
                      Backup-Kette starten
                    </button>
                    <button
                      type="button"
                      disabled={busyKey !== null}
                      onClick={() => void handleProfileAction('delete_profile', p)}
                      className="p-1.5 rounded border border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
                      title="Profil löschen"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Add WoL Profile Form */}
          <form
            onSubmit={handleSaveProfile}
            className="pt-3 border-t border-slate-200 dark:border-zinc-800 space-y-2.5"
          >
            <div className="text-xs font-medium text-slate-700 dark:text-zinc-300">
              Neues Backup-NAS WoL-Profil anlegen
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Name (z.B. Backup-NAS-2)"
                className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-black text-slate-900 dark:text-zinc-100"
              />
              <input
                type="text"
                required
                value={mac}
                onChange={(e) => setMac(e.target.value)}
                placeholder="MAC (AA:BB:CC:DD:EE:FF)"
                className="px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-black text-slate-900 dark:text-zinc-100"
              />
              <input
                type="text"
                required
                value={host}
                onChange={(e) => setHost(e.target.value)}
                placeholder="Ziel-IP / Hostname"
                className="px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-black text-slate-900 dark:text-zinc-100"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <input
                type="text"
                value={broadcastIp}
                onChange={(e) => setBroadcastIp(e.target.value)}
                placeholder="Broadcast-IP"
                className="px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-black text-slate-900 dark:text-zinc-100"
              />
              <input
                type="number"
                min={1}
                max={65535}
                value={checkPort}
                onChange={(e) => setCheckPort(Number(e.target.value) || 22)}
                placeholder="Check-Port (22)"
                className="px-2.5 py-1.5 text-xs font-mono tabular-nums rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-black text-slate-900 dark:text-zinc-100"
              />
              <select
                value={replicationPlanId}
                onChange={(e) => setReplicationPlanId(e.target.value)}
                className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-black text-slate-900 dark:text-zinc-100"
              >
                <option value="">Ohne ZFS-Replikationsplan</option>
                {status.replicationPlans.map((plan) => (
                  <option key={plan.id} value={plan.id}>
                    {plan.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-zinc-400">
                <input
                  type="checkbox"
                  checked={autoSleepAfterSync}
                  onChange={(e) => setAutoSleepAfterSync(e.target.checked)}
                />
                Timeout {waitTimeoutSec}s · Ziel nach Backup schlafen legen
                <input
                  type="number"
                  min={15}
                  max={600}
                  value={waitTimeoutSec}
                  onChange={(e) => setWaitTimeoutSec(Math.max(15, Number(e.target.value) || 120))}
                  className="w-16 px-1.5 py-0.5 text-xs font-mono tabular-nums rounded border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-black text-slate-900 dark:text-zinc-100"
                />
              </label>
              <button
                type="submit"
                disabled={busyKey === 'save-profile'}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-zinc-100 text-white dark:text-black inline-flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                Profil speichern
              </button>
            </div>
          </form>
        </div>

        {/* Idle Standby Guard */}
        <div className="xl:col-span-5 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-zinc-800 rounded-lg p-4 space-y-4">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-semibold text-slate-900 dark:text-zinc-100 flex items-center gap-1.5">
              <Moon className="w-4 h-4 text-indigo-500" />
              Leerlauf-Standby-Wächter
            </h4>
            <button
              type="button"
              disabled={busyKey === 'evaluate_idle'}
              onClick={() => void handleIdlePolicyAction('evaluate_idle')}
              className="text-xs text-sky-600 dark:text-sky-400 hover:underline font-medium"
            >
              Jetzt prüfen
            </button>
          </div>

          {/* Live Guard Readout */}
          <div className="border border-slate-200 dark:border-zinc-800 rounded-lg p-3 bg-slate-50/60 dark:bg-black space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-600 dark:text-zinc-400">Standby-Freigabe</span>
              <span
                className={`font-mono font-semibold ${
                  evalData.canSuspend
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-amber-600 dark:text-amber-400'
                }`}
              >
                {evalData.canSuspend ? 'BEREIT FÜR STANDBY' : 'BLOCKIERT (AKTIV)'}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2 text-xs font-mono tabular-nums pt-1 border-t border-slate-200 dark:border-zinc-800">
              <div>
                <div className="text-[10px] text-slate-500 uppercase">Load 1m</div>
                <div className="text-slate-900 dark:text-zinc-100 font-semibold">
                  {evalData.cpuLoad1m.toFixed(2)}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-500 uppercase">Clients</div>
                <div className="text-slate-900 dark:text-zinc-100 font-semibold">
                  {evalData.activeClients}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-500 uppercase">Jobs</div>
                <div className="text-slate-900 dark:text-zinc-100 font-semibold">
                  {evalData.runningJobs}
                </div>
              </div>
            </div>
            {evalData.blockers.length > 0 && (
              <div className="pt-1.5 border-t border-slate-200 dark:border-zinc-800 text-[11px] text-amber-700 dark:text-amber-300 space-y-0.5">
                {evalData.blockers.map((b, idx) => (
                  <div key={idx}>• {b}</div>
                ))}
              </div>
            )}
          </div>

          {/* Idle Policy Settings */}
          <div className="space-y-2.5 text-xs">
            <label className="flex items-center justify-between gap-2">
              <span className="text-slate-700 dark:text-zinc-300 font-medium">
                Automatischer Leerlauf-Standby aktiv
              </span>
              <input
                type="checkbox"
                checked={idlePolicy.enabled}
                onChange={(e) => setIdlePolicy((p) => ({ ...p, enabled: e.target.checked }))}
              />
            </label>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] text-slate-500 dark:text-zinc-400 mb-1">
                  Leerlauf-Schwelle (Min.)
                </label>
                <input
                  type="number"
                  min={5}
                  max={720}
                  value={idlePolicy.idleMinutesThreshold}
                  onChange={(e) =>
                    setIdlePolicy((p) => ({
                      ...p,
                      idleMinutesThreshold: Math.max(5, Number(e.target.value) || 45),
                    }))
                  }
                  className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-black text-slate-900 dark:text-zinc-100"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 dark:text-zinc-400 mb-1">
                  Max. CPU-Load (1m)
                </label>
                <input
                  type="number"
                  step={0.05}
                  min={0.05}
                  max={8}
                  value={idlePolicy.maxCpuLoad1m}
                  onChange={(e) =>
                    setIdlePolicy((p) => ({
                      ...p,
                      maxCpuLoad1m: Math.max(0.05, Number(e.target.value) || 0.35),
                    }))
                  }
                  className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-black text-slate-900 dark:text-zinc-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[11px] text-slate-500 dark:text-zinc-400 mb-1">
                  Modus
                </label>
                <select
                  value={idlePolicy.suspendMode}
                  onChange={(e) =>
                    setIdlePolicy((p) => ({
                      ...p,
                      suspendMode: e.target.value as 'mem' | 'freeze' | 'disk',
                    }))
                  }
                  className="w-full px-2 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-black text-slate-900 dark:text-zinc-100"
                >
                  <option value="mem">S3 RAM (mem)</option>
                  <option value="freeze">S2Idle (freeze)</option>
                  <option value="disk">Hibernate (disk)</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 dark:text-zinc-400 mb-1">
                  Ruhezeit ab
                </label>
                <input
                  type="time"
                  value={idlePolicy.quietHoursStart}
                  onChange={(e) => setIdlePolicy((p) => ({ ...p, quietHoursStart: e.target.value }))}
                  className="w-full px-2 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-black text-slate-900 dark:text-zinc-100"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 dark:text-zinc-400 mb-1">
                  Ruhezeit bis
                </label>
                <input
                  type="time"
                  value={idlePolicy.quietHoursEnd}
                  onChange={(e) => setIdlePolicy((p) => ({ ...p, quietHoursEnd: e.target.value }))}
                  className="w-full px-2 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-black text-slate-900 dark:text-zinc-100"
                />
              </div>
            </div>

            <div className="space-y-1.5 pt-1">
              <label className="flex items-center gap-2 text-slate-600 dark:text-zinc-400">
                <input
                  type="checkbox"
                  checked={idlePolicy.requireZeroShareClients}
                  onChange={(e) =>
                    setIdlePolicy((p) => ({ ...p, requireZeroShareClients: e.target.checked }))
                  }
                />
                Standby blockieren solange SMB/NFS-Clients verbunden sind
              </label>
              <label className="flex items-center gap-2 text-slate-600 dark:text-zinc-400">
                <input
                  type="checkbox"
                  checked={idlePolicy.requireZeroActiveJobs}
                  onChange={(e) =>
                    setIdlePolicy((p) => ({ ...p, requireZeroActiveJobs: e.target.checked }))
                  }
                />
                Standby blockieren solange Scrubs/Backups/Jobs laufen
              </label>
            </div>

            <button
              type="button"
              disabled={busyKey === 'save_idle_policy'}
              onClick={() => void handleIdlePolicyAction('save_idle_policy')}
              className="w-full py-2 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-zinc-100 text-white dark:text-black"
            >
              Leerlauf-Standby-Richtlinie speichern
            </button>
          </div>

          {/* Last Orchestration Runs */}
          {status.lastOrchestrationRuns.length > 0 && (
            <div className="pt-2 border-t border-slate-200 dark:border-zinc-800 space-y-1">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1">
                <Clock className="w-3 h-3" />
                Letzte WoL-Läufe
              </div>
              {status.lastOrchestrationRuns.slice(0, 3).map((r) => (
                <div key={r.id} className="text-[11px] font-mono text-slate-600 dark:text-zinc-400">
                  <span className="text-slate-900 dark:text-zinc-200">{r.profileName}</span> ·{' '}
                  {r.status}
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
