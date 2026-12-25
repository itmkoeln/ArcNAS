import React, { useCallback, useEffect, useState } from 'react';
import {
  Moon,
  Zap,
  HardDrive,
  Network,
  RefreshCw,
  Send,
  Plus,
  Trash2,
  Save,
  Calculator,
} from 'lucide-react';
import { NasState, PowerManagementConfig, WolScheduleEntry } from '../../types/nas';
import { executeHostAction, LiveConnectionMode } from '../../utils/liveHostClient';
import { DualViewStudioBanner, type DualViewMode } from '../DualViewStudioKit';

interface PowerManagementPanelProps {
  state: NasState;
  connectionMode: LiveConnectionMode;
  adminToken: string | null;
  onUpdatePowerManagement: (cfg: PowerManagementConfig) => void;
  onRequireAuth: () => void;
  onNotify: (msg: string) => void;
  initialViewMode?: DualViewMode;
}

interface ProbePayload {
  hdparmAvailable: boolean;
  ethtoolAvailable: boolean;
  udevRulePresent: boolean;
  measuredWatts: number;
  driveStates: Array<{
    devicePath: string;
    model: string;
    type: string;
    powerState: string;
  }>;
  wolStates: Array<{
    name: string;
    mac: string;
    wol: string;
  }>;
}

const DEFAULT_POWER: PowerManagementConfig = {
  spindownEnabled: false,
  spindownTimeoutMinutes: 30,
  spindownApmLevel: 127,
  excludedDisks: [],
  wolEnabled: false,
  wolInterface: 'eth0',
  wolSchedules: [],
  tariffEurPerKwh: 0.34,
  baseSystemWatts: 38,
  hddActiveWatts: 6.5,
  hddStandbyWatts: 0.8,
  avgStandbyHoursPerDay: 14,
};

export const PowerManagementPanel: React.FC<PowerManagementPanelProps> = ({
  state,
  connectionMode,
  adminToken,
  onUpdatePowerManagement,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const [viewMode, setViewMode] = useState<DualViewMode>(initialViewMode);
  const isLive = connectionMode === 'live-host';
  const cfg: PowerManagementConfig = state.powerManagement || {
    ...DEFAULT_POWER,
    wolInterface: state.networkInterfaces[0]?.name || 'eth0',
  };

  const [probe, setProbe] = useState<ProbePayload | null>(null);
  const [probing, setProbing] = useState(false);
  const [busy, setBusy] = useState(false);

  // Instant WoL / Schedule form
  const [wolMacInput, setWolMacInput] = useState('');
  const [wolLabelInput, setWolLabelInput] = useState('');
  const [wolTimeInput, setWolTimeInput] = useState('07:30');

  const runProbe = useCallback(async () => {
    if (!isLive) {
      setProbe({
        hdparmAvailable: true,
        ethtoolAvailable: true,
        udevRulePresent: cfg.spindownEnabled,
        measuredWatts: state.ipmi?.psuWatts || 0,
        driveStates: state.disks.map((d) => ({
          devicePath: d.devicePath,
          model: d.model,
          type: d.interfaceType.includes('NVMe') ? 'NVMe' : 'HDD',
          powerState: d.interfaceType.includes('NVMe')
            ? 'nvme-active (APST)'
            : cfg.spindownEnabled && !cfg.excludedDisks.includes(d.devicePath)
            ? 'standby'
            : 'active/idle',
        })),
        wolStates: state.networkInterfaces.map((n) => ({
          name: n.name,
          mac: n.mac,
          wol: cfg.wolEnabled && n.name === cfg.wolInterface ? 'g (MagicPacket)' : 'd (Deaktiviert)',
        })),
      });
      return;
    }

    setProbing(true);
    try {
      const res = await executeHostAction(adminToken, 'power_profile_action', {
        subAction: 'probe_status',
      });
      if (res.output) {
        setProbe(JSON.parse(res.output) as ProbePayload);
      }
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth();
      } else {
        onNotify(err instanceof Error ? err.message : 'Energiezustand konnte nicht abgefragt werden.');
      }
    } finally {
      setProbing(false);
    }
  }, [isLive, adminToken, cfg.spindownEnabled, cfg.excludedDisks, cfg.wolEnabled, cfg.wolInterface, state.disks, state.networkInterfaces, state.ipmi?.psuWatts, onRequireAuth, onNotify]);

  useEffect(() => {
    if (!isLive || adminToken) {
      void runProbe();
    }
  }, [isLive, adminToken, runProbe]);

  const runAction = async (
    payload: Record<string, unknown>,
    previewMessage: string,
    after?: () => void
  ) => {
    if (!isLive) {
      onNotify(previewMessage);
      after?.();
      return;
    }
    setBusy(true);
    try {
      const res = await executeHostAction(adminToken, 'power_profile_action', payload);
      onNotify(res.message || previewMessage);
      after?.();
      await runProbe();
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth();
      } else {
        onNotify(err instanceof Error ? err.message : 'Energie-Aktion fehlgeschlagen.');
      }
    } finally {
      setBusy(false);
    }
  };

  // Monthly / Yearly Power & Savings Calculation
  const hddCount = Math.max(
    0,
    state.disks.filter(
      (d) => !d.interfaceType.includes('NVMe') && !/ssd/i.test(d.rpm || '')
    ).length
  );
  const measuredOrBaseWatts =
    (probe?.measuredWatts && probe.measuredWatts > 0 ? probe.measuredWatts : cfg.baseSystemWatts) ||
    38;
  const activeHours = Math.max(0, 24 - (cfg.spindownEnabled ? cfg.avgStandbyHoursPerDay : 0));
  const standbyHours = cfg.spindownEnabled ? cfg.avgStandbyHoursPerDay : 0;

  const dailyKwhWithoutSpindown =
    ((measuredOrBaseWatts + hddCount * cfg.hddActiveWatts) * 24) / 1000;
  const dailyKwhWithSpindown =
    (measuredOrBaseWatts * 24 +
      hddCount * (cfg.hddActiveWatts * activeHours + cfg.hddStandbyWatts * standbyHours)) /
    1000;

  const monthlyCostEur = dailyKwhWithSpindown * 30.44 * cfg.tariffEurPerKwh;
  const yearlyCostEur = dailyKwhWithSpindown * 365 * cfg.tariffEurPerKwh;
  const yearlySavingsEur = Math.max(
    0,
    (dailyKwhWithoutSpindown - dailyKwhWithSpindown) * 365 * cfg.tariffEurPerKwh
  );

  return (
    <div className="space-y-6">
      <DualViewStudioBanner
        title="Energie-Steuerung, HDD-Spindown & Wake-on-LAN Studio"
        subtitle="Persistentes hdparm/udev-Spindown, ethtool Magic-Packet-WoL & Live-Stromkosten-Kalkulator"
        versionTag="v3.10.0 Norda Tetrao"
        mode={viewMode}
        onModeChange={setViewMode}
        kpis={[
          {
            label: 'System-Basislast',
            value: `${measuredOrBaseWatts} W`,
            sublabel: `${hddCount} HDD(s) aktiv`,
          },
          {
            label: 'Monatskosten',
            value: `${monthlyCostEur.toFixed(2)} €`,
            sublabel: `${yearlyCostEur.toFixed(0)} €/Jahr`,
          },
          {
            label: 'Spindown-Ersparnis',
            value: `${yearlySavingsEur.toFixed(0)} €/J`,
            sublabel: cfg.spindownEnabled ? `Timeout ${cfg.spindownTimeoutMinutes} Min.` : 'Spindown aus',
            tone: cfg.spindownEnabled ? 'ok' : 'default',
          },
          {
            label: 'Wake-on-LAN',
            value: cfg.wolEnabled ? 'Aktiv (g)' : 'Aus (d)',
            sublabel: cfg.wolInterface,
            tone: cfg.wolEnabled ? 'ok' : 'default',
          },
        ]}
        templates={[
          {
            id: 'tpl-power-eco',
            title: 'Eco-Spindown (20 Min. + WoL aktiv)',
            description: 'Aktiviert schonenden HDD-Standby nach 20 Minuten und Magic-Packet-Weckruf.',
            actionLabel: 'Eco-Profil laden',
            onApply: () => {
              onUpdatePowerManagement({
                ...cfg,
                spindownEnabled: true,
                spindownTimeoutMinutes: 20,
                spindownApmLevel: 127,
                wolEnabled: true,
              });
              onNotify('Eco-Spindown (20 Min.) & Wake-on-LAN Profil angewendet.');
            },
          },
          {
            id: 'tpl-power-247',
            title: '24/7 Studio-Dauerbetrieb (Kein Spindown)',
            description: 'Verhindert Start/Stop-Zyklen auf stark frequentierten RAID/ZFS-Arrays.',
            actionLabel: '24/7-Profil laden',
            onApply: () => {
              onUpdatePowerManagement({
                ...cfg,
                spindownEnabled: false,
                wolEnabled: true,
              });
              onNotify('24/7-Dauerbetriebsprofil (Spindown deaktiviert) angewendet.');
            },
          },
          {
            id: 'tpl-power-probe',
            title: 'Live-Laufwerks- & WoL-Status abfragen',
            description: 'Liest aktuelle hdparm-Power-States und ethtool-WoL-Flags vom Host.',
            actionLabel: 'Status prüfen',
            onApply: () => void runProbe(),
          },
        ]}
        expertChecks={[
          {
            id: 'cli-power-hdparm',
            title: 'Aktuellen HDD-Power-State (active/standby) prüfen',
            description: 'Liest den Spindown-Zustand ohne die Festplatten aufzuwecken.',
            command: 'for d in /dev/sd?; do [ -e "$d" ] && hdparm -C "$d"; done',
          },
          {
            id: 'cli-power-wol',
            title: 'Wake-on-LAN Flag (g) am Netzwerk-Interface prüfen',
            description: 'Verifiziert Hardware-Unterstützung und aktive Magic-Packet-Einstellung.',
            command: `ethtool ${cfg.wolInterface || 'eth0'} 2>/dev/null | grep -i wake-on || true`,
          },
          {
            id: 'cli-power-udev',
            title: 'Persistente hdparm udev-Regel inspizieren',
            description: 'Prüft, dass Spindown-Werte nach jedem Neustart automatisch greifen.',
            command: 'cat /etc/udev/rules.d/69-arctis-hdparm.rules 2>/dev/null || echo "Noch keine udev-Regel"',
          },
        ]}
        reportFilename="arctisos-power-management-audit.txt"
        buildReportText={() =>
          [
            'ArctisOS v3.10.0 Norda Tetrao — Power Management & Energy Audit',
            `Basislast: ${measuredOrBaseWatts} W | HDDs: ${hddCount} | Spindown: ${cfg.spindownEnabled ? `AN (${cfg.spindownTimeoutMinutes}m)` : 'AUS'} | WoL: ${cfg.wolEnabled ? cfg.wolInterface : 'AUS'}`,
            `Kosten: ${monthlyCostEur.toFixed(2)} EUR/Monat (${yearlyCostEur.toFixed(2)} EUR/Jahr) | Ersparnis: ${yearlySavingsEur.toFixed(2)} EUR/Jahr`,
          ].join('\n')
        }
        onNotify={onNotify}
      />
      {/* 1. HDD Spindown & hdparm udev Persistence */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-100 dark:border-white/[0.08]">
          <div className="flex items-start gap-2.5">
            <Moon className="w-5 h-5 text-[#0067C0] dark:text-[#4CC2FF] mt-0.5 shrink-0" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                Automatischer Festplatten-Ruhezustand (hdparm &amp; udev)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Konfiguriert <span className="font-mono">hdparm -B / -S</span> persistent über{' '}
                <span className="font-mono">/etc/udev/rules.d/69-arctis-hdparm.rules</span>. System-/Boot-Laufwerke bleiben geschützt.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void runProbe()}
              disabled={probing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg hover:bg-slate-50 dark:hover:bg-white/[0.06]"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${probing ? 'animate-spin' : ''}`} />
              Live-Status prüfen
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void runAction(
                  { subAction: 'apply_spindown', config: cfg },
                  `Spindown-Profil (${cfg.spindownEnabled ? `${cfg.spindownTimeoutMinutes} Min.` : 'Aus'}) angewendet.`
                )
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] rounded-lg disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              hdparm &amp; udev anwenden
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 text-xs">
          <div className="flex items-center">
            <label className="inline-flex items-center gap-2 cursor-pointer font-medium text-slate-800 dark:text-slate-200">
              <input
                type="checkbox"
                checked={cfg.spindownEnabled}
                onChange={(e) =>
                  onUpdatePowerManagement({ ...cfg, spindownEnabled: e.target.checked })
                }
                className="accent-[#0067C0]"
              />
              <span>HDD-Spindown aktivieren</span>
            </label>
          </div>

          <div>
            <label className="block text-slate-500 mb-1">Spindown nach Inaktivität (Min.)</label>
            <select
              value={cfg.spindownTimeoutMinutes}
              onChange={(e) =>
                onUpdatePowerManagement({
                  ...cfg,
                  spindownTimeoutMinutes: Number(e.target.value),
                })
              }
              className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
            >
              <option value={10}>10 Minuten</option>
              <option value={20}>20 Minuten</option>
              <option value={30}>30 Minuten (Empfohlen)</option>
              <option value={60}>60 Minuten</option>
              <option value={120}>120 Minuten</option>
            </select>
          </div>

          <div>
            <label className="block text-slate-500 mb-1">APM-Level (1–254)</label>
            <input
              type="number"
              min={1}
              max={254}
              value={cfg.spindownApmLevel}
              onChange={(e) =>
                onUpdatePowerManagement({
                  ...cfg,
                  spindownApmLevel: Math.max(1, Math.min(254, Number(e.target.value) || 127)),
                })
              }
              className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
            />
          </div>

          <div className="flex flex-col justify-center font-mono text-[11px] text-slate-500">
            <div>hdparm: {probe?.hdparmAvailable ? 'Installiert' : 'Nicht geprüft'}</div>
            <div>udev-Regel: {probe?.udevRulePresent ? 'Aktiv (persistent)' : 'Nicht aktiv'}</div>
          </div>
        </div>

        {/* Live Drive Power State Table */}
        <div className="border border-slate-200 dark:border-white/[0.09] rounded-lg divide-y divide-slate-100 dark:divide-white/[0.06] text-xs">
          {(probe?.driveStates && probe.driveStates.length > 0
            ? probe.driveStates
            : state.disks.map((d) => ({
                devicePath: d.devicePath,
                model: d.model,
                type: d.interfaceType.includes('NVMe') ? 'NVMe' : 'HDD',
                powerState: 'noch nicht abgefragt',
              }))
          ).map((d) => {
            const isExcluded = cfg.excludedDisks.includes(d.devicePath);
            const canSpinDown = /^\/dev\/sd[a-z]+$/.test(d.devicePath);
            return (
              <div
                key={d.devicePath}
                className="px-4 py-3 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <HardDrive className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />
                  <div className="min-w-0">
                    <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                      {d.devicePath}{' '}
                      <span className="font-normal text-slate-500">({d.type})</span>
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">{d.model}</div>
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <span
                    className={`px-2 py-0.5 rounded font-mono text-[11px] ${
                      d.powerState.includes('standby')
                        ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                        : 'bg-slate-100 dark:bg-white/[0.07] text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {d.powerState}
                  </span>

                  {canSpinDown && (
                    <>
                      <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={isExcluded}
                          onChange={(e) => {
                            const next = e.target.checked
                              ? Array.from(new Set([...cfg.excludedDisks, d.devicePath]))
                              : cfg.excludedDisks.filter((x) => x !== d.devicePath);
                            onUpdatePowerManagement({ ...cfg, excludedDisks: next });
                          }}
                          className="accent-[#0067C0]"
                        />
                        Ausnehmen
                      </label>

                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void runAction(
                            { subAction: 'spin_down_now', devicePath: d.devicePath },
                            `Laufwerk ${d.devicePath} sofort in den Standby versetzt (hdparm -y).`
                          )
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded border border-slate-200 dark:border-white/[0.14] hover:border-[#0067C0] disabled:opacity-50"
                      >
                        <Moon className="w-3 h-3" />
                        Standby jetzt
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 2. Wake-on-LAN & Energy Cost Calculator (2 Columns) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Wake-on-LAN */}
        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-4 text-xs">
          <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100 dark:border-white/[0.08]">
            <div className="flex items-center gap-2">
              <Network className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                  Wake-on-LAN (ethtool &amp; Magic Packet)
                </h3>
                <p className="text-xs text-slate-500">
                  Aktiviert <span className="font-mono">wol g</span> persistent via{' '}
                  <span className="font-mono">arctis-wol.service</span> &amp; sendet UDP-Port-9-Pakete.
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                const nextEnabled = !cfg.wolEnabled;
                onUpdatePowerManagement({ ...cfg, wolEnabled: nextEnabled });
                void runAction(
                  {
                    subAction: 'configure_wol',
                    wolEnabled: nextEnabled,
                    wolInterface: cfg.wolInterface,
                    wolSchedules: cfg.wolSchedules,
                  },
                  `Wake-on-LAN für ${cfg.wolInterface} ${nextEnabled ? 'aktiviert' : 'deaktiviert'}.`
                );
              }}
              className={`px-3 py-1 rounded-lg border font-semibold ${
                cfg.wolEnabled
                  ? 'border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-400 bg-emerald-50/50 dark:bg-emerald-950/30'
                  : 'border-slate-200 dark:border-white/[0.14] text-slate-500'
              }`}
            >
              {cfg.wolEnabled ? 'WoL Aktiv' : 'Aus'}
            </button>
          </div>

          <div className="flex items-end gap-2">
            <div className="flex-1">
              <label className="block text-slate-500 mb-1">Host-NIC für Wake-on-LAN</label>
              <select
                value={cfg.wolInterface}
                onChange={(e) =>
                  onUpdatePowerManagement({ ...cfg, wolInterface: e.target.value })
                }
                className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
              >
                {(probe?.wolStates && probe.wolStates.length > 0
                  ? probe.wolStates
                  : state.networkInterfaces.map((n) => ({ name: n.name, mac: n.mac, wol: '—' }))
                ).map((n) => (
                  <option key={n.name} value={n.name}>
                    {n.name} ({n.mac}) · WoL: {n.wol}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void runAction(
                  {
                    subAction: 'configure_wol',
                    wolEnabled: cfg.wolEnabled,
                    wolInterface: cfg.wolInterface,
                    wolSchedules: cfg.wolSchedules,
                  },
                  `WoL-Einstellung für ${cfg.wolInterface} gespeichert.`
                )
              }
              className="px-3 py-2 font-semibold text-white bg-[#0067C0] dark:bg-[#0078D4] rounded-lg"
            >
              Anwenden
            </button>
          </div>

          {/* Saved WoL Targets & Magic Packet Sender */}
          <div className="border border-slate-200 dark:border-white/[0.09] rounded-lg divide-y divide-slate-100 dark:divide-white/[0.06]">
            {cfg.wolSchedules.length === 0 ? (
              <div className="p-3.5 text-slate-500">
                Noch keine WoL-Ziele gespeichert. Unten eine MAC-Adresse hinzufügen.
              </div>
            ) : (
              cfg.wolSchedules.map((w) => (
                <div key={w.id} className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      {w.label}
                    </div>
                    <div className="font-mono text-[11px] text-slate-500">
                      {w.targetMac} · {w.cronTime} ({w.weekdays})
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void runAction(
                          { subAction: 'send_wol_packet', targetMac: w.targetMac },
                          `Magic Packet an ${w.targetMac} (${w.label}) gesendet.`
                        )
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#0067C0]/40 text-[#0067C0] dark:text-[#4CC2FF] hover:bg-[#0067C0]/10"
                    >
                      <Send className="w-3 h-3" />
                      Wecken
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const nextList = cfg.wolSchedules.filter((x) => x.id !== w.id);
                        onUpdatePowerManagement({ ...cfg, wolSchedules: nextList });
                        void runAction(
                          {
                            subAction: 'configure_wol',
                            wolEnabled: cfg.wolEnabled,
                            wolInterface: cfg.wolInterface,
                            wolSchedules: nextList,
                          },
                          `WoL-Ziel "${w.label}" entfernt.`
                        );
                      }}
                      className="p-1 text-slate-400 hover:text-rose-500"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              const mac = wolMacInput.trim().toUpperCase();
              if (!/^([0-9A-F]{2}:){5}[0-9A-F]{2}$/.test(mac)) {
                onNotify('Bitte eine gültige MAC-Adresse im Format AA:BB:CC:DD:EE:FF eingeben.');
                return;
              }
              const entry: WolScheduleEntry = {
                id: `wol-${Date.now()}`,
                label: wolLabelInput.trim() || `Gerät ${mac.slice(-5)}`,
                mode: 'wake-peer',
                targetMac: mac,
                cronTime: wolTimeInput,
                weekdays: 'Mo–Fr',
                enabled: true,
              };
              const nextList = [...cfg.wolSchedules, entry];
              onUpdatePowerManagement({ ...cfg, wolSchedules: nextList });
              void runAction(
                {
                  subAction: 'configure_wol',
                  wolEnabled: cfg.wolEnabled,
                  wolInterface: cfg.wolInterface,
                  wolSchedules: nextList,
                },
                `WoL-Ziel "${entry.label}" (${mac}) gespeichert.`
              );
              setWolMacInput('');
              setWolLabelInput('');
            }}
            className="grid grid-cols-1 sm:grid-cols-12 gap-2"
          >
            <input
              type="text"
              value={wolLabelInput}
              onChange={(e) => setWolLabelInput(e.target.value)}
              placeholder="Name (z. B. Backup-NAS)"
              className="sm:col-span-4 px-2.5 py-1.5 bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
            />
            <input
              type="text"
              value={wolMacInput}
              onChange={(e) => setWolMacInput(e.target.value)}
              placeholder="AA:BB:CC:DD:EE:FF"
              className="sm:col-span-4 px-2.5 py-1.5 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
            />
            <input
              type="time"
              value={wolTimeInput}
              onChange={(e) => setWolTimeInput(e.target.value)}
              className="sm:col-span-2 px-2 py-1.5 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
            />
            <button
              type="submit"
              className="sm:col-span-2 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 font-semibold text-white bg-[#0067C0] dark:bg-[#0078D4] rounded-lg"
            >
              <Plus className="w-3.5 h-3.5" />
              Ziel
            </button>
          </form>
        </section>

        {/* Energy Cost & Spindown Savings Calculator */}
        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-4 text-xs">
          <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100 dark:border-white/[0.08]">
            <div className="flex items-center gap-2">
              <Calculator className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                  Stromkosten- &amp; Spindown-Ersparnis-Rechner
                </h3>
                <p className="text-xs text-slate-500">
                  Basis: {hddCount} erkannte HDD(s) ·{' '}
                  {probe?.measuredWatts ? `IPMI live ${probe.measuredWatts} W` : `Basislast ${cfg.baseSystemWatts} W`}
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void runAction(
                  { subAction: 'save_tariff', config: cfg },
                  'Stromtarif- und Verbrauchsprofil gespeichert.'
                )
              }
              className="inline-flex items-center gap-1 px-3 py-1.5 font-semibold text-white bg-[#0067C0] dark:bg-[#0078D4] rounded-lg"
            >
              <Save className="w-3.5 h-3.5" />
              Tarif sichern
            </button>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.08]">
              <div className="text-[11px] text-slate-500">Monatskosten</div>
              <div className="mt-1 text-lg font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                {monthlyCostEur.toFixed(2)} €
              </div>
              <div className="text-[11px] font-mono text-slate-500">
                {(dailyKwhWithSpindown * 30.44).toFixed(1)} kWh/Mo.
              </div>
            </div>

            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.08]">
              <div className="text-[11px] text-slate-500">Jahreskosten</div>
              <div className="mt-1 text-lg font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                {yearlyCostEur.toFixed(2)} €
              </div>
              <div className="text-[11px] font-mono text-slate-500">
                {(dailyKwhWithSpindown * 365).toFixed(0)} kWh/Jahr
              </div>
            </div>

            <div className="p-3.5 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900">
              <div className="text-[11px] text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                <Zap className="w-3 h-3" /> Spindown-Ersparnis
              </div>
              <div className="mt-1 text-lg font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-300">
                {yearlySavingsEur.toFixed(2)} €/J
              </div>
              <div className="text-[11px] font-mono text-emerald-700/80 dark:text-emerald-400/80">
                {cfg.spindownEnabled ? `${standbyHours} h/Tag Standby` : 'Spindown aus'}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
            <div>
              <label className="block text-slate-500 mb-1">Tarif (€/kWh)</label>
              <input
                type="number"
                step="0.01"
                min={0.05}
                max={2}
                value={cfg.tariffEurPerKwh}
                onChange={(e) =>
                  onUpdatePowerManagement({
                    ...cfg,
                    tariffEurPerKwh: Number(e.target.value) || 0.34,
                  })
                }
                className="w-full px-2.5 py-1.5 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-slate-500 mb-1">Basislast (W)</label>
              <input
                type="number"
                min={5}
                max={1000}
                value={cfg.baseSystemWatts}
                onChange={(e) =>
                  onUpdatePowerManagement({
                    ...cfg,
                    baseSystemWatts: Number(e.target.value) || 35,
                  })
                }
                className="w-full px-2.5 py-1.5 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-slate-500 mb-1">HDD Aktiv (W)</label>
              <input
                type="number"
                step="0.5"
                min={1}
                max={25}
                value={cfg.hddActiveWatts}
                onChange={(e) =>
                  onUpdatePowerManagement({
                    ...cfg,
                    hddActiveWatts: Number(e.target.value) || 6.5,
                  })
                }
                className="w-full px-2.5 py-1.5 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-slate-500 mb-1">Standby (h/Tag)</label>
              <input
                type="number"
                min={0}
                max={24}
                value={cfg.avgStandbyHoursPerDay}
                onChange={(e) =>
                  onUpdatePowerManagement({
                    ...cfg,
                    avgStandbyHoursPerDay: Math.max(0, Math.min(24, Number(e.target.value) || 0)),
                  })
                }
                className="w-full px-2.5 py-1.5 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
              />
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
