import React, { useCallback, useEffect, useState } from 'react';
import {
  BatteryCharging,
  CheckCircle2,
  Cpu,
  HardDrive,
  Network,
  Play,
  Plus,
  Power,
  RefreshCw,
  Server,
  ShieldCheck,
  Sliders,
  Trash2,
  Zap,
  AlertTriangle,
} from 'lucide-react';
import { UpsNutCenterStatus, UpsNutDriver, UpsNutSlaveClient } from '../../types/nas';
import {
  fetchLiveUpsNutStatus,
  LiveConnectionMode,
  runLiveUpsNutAction,
} from '../../utils/liveHostClient';
import { DsmQnapWizard, WizardSummaryGrid } from '../DsmQnapWizard';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface UpsNutCenterPanelProps {
  token: string | null;
  connectionMode?: LiveConnectionMode;
  onNotify: (msg: string) => void;
  onRequireAuth?: () => void;
  initialViewMode?: DualViewMode;
}

const DRIVER_OPTIONS: Array<{ value: UpsNutDriver; label: string; desc: string }> = [
  { value: 'usbhid-ups', label: 'USB HID UPS (Standard)', desc: 'APC, Eaton, CyberPower, Riello per USB' },
  { value: 'nutdrv_qx', label: 'Voltronic / Megatec USB', desc: 'Mustek, PowerWalker, FSP, Salicru' },
  { value: 'snmp-ups', label: 'SNMP Netzwerk-USV', desc: 'APC AP96xx, Eaton Network-M2, Liebert' },
  { value: 'apcsmart', label: 'APC Smart-UPS Seriell', desc: 'Ältere APC Smart-UPS über /dev/ttyUSB0' },
  { value: 'blazer_usb', label: 'Blazer / Krauler USB', desc: 'Kompakte Desktop-USVs per USB' },
  { value: 'riello_usb', label: 'Riello Sentinel USB', desc: 'Riello Dialog / Sentinel Serie' },
  { value: 'dummy-ups', label: 'NUT Test-Treiber (Simulation)', desc: 'Für Trockenläufe ohne angeschlossene USV' },
];

const ROLE_LABELS: Record<UpsNutSlaveClient['role'], string> = {
  proxmox: 'Proxmox VE Host',
  esxi: 'VMware ESXi Host',
  linux: 'Linux Server',
  nas: 'Sekundäres NAS',
  windows: 'Windows Server / PC',
};

function formatRuntime(sec: number): string {
  if (!sec || sec <= 0) return '—';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m} Min. ${s > 0 ? `${s} s` : ''}`.trim();
}

export const UpsNutCenterPanel: React.FC<UpsNutCenterPanelProps> = ({
  token,
  connectionMode = 'preview',
  onNotify,
  onRequireAuth,
  initialViewMode = 'guided',
}) => {
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const [status, setStatus] = useState<UpsNutCenterStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // DSM/QNAP 4-Step Wizard State
  const [showWizard, setShowWizard] = useState(false);
  const [wizStep, setWizStep] = useState(0);
  const [wEnabled, setWEnabled] = useState(true);
  const [wUpsName, setWUpsName] = useState('arctis-ups');
  const [wDriver, setWDriver] = useState<UpsNutDriver>('usbhid-ups');
  const [wPort, setWPort] = useState('auto');
  const [wMode, setWMode] = useState<'standalone' | 'netserver' | 'netclient'>('netserver');
  const [wListenPort, setWListenPort] = useState(3493);
  const [wLowBatteryPct, setWLowBatteryPct] = useState(20);
  const [wOnBatteryDelaySec, setWOnBatteryDelaySec] = useState(180);
  const [wSyncPools, setWSyncPools] = useState(true);
  const [wStopVms, setWStopVms] = useState(true);
  const [wStopDocker, setWStopDocker] = useState(true);
  const [wNotifyPush, setWNotifyPush] = useState(true);

  // Add LAN Client Form
  const [showAddClient, setShowAddClient] = useState(false);
  const [cliName, setCliName] = useState('');
  const [cliIp, setCliIp] = useState('192.168.178.20');
  const [cliRole, setCliRole] = useState<UpsNutSlaveClient['role']>('proxmox');
  const [cliUser, setCliUser] = useState('upsmon-slave');
  const [cliOrder, setCliOrder] = useState(10);

  const loadStatus = useCallback(async () => {
    if (connectionMode !== 'live-host') return;
    setLoading(true);
    setError(null);
    try {
      const data = await fetchLiveUpsNutStatus(token);
      setStatus(data);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
      } else {
        setError(err instanceof Error ? err.message : 'USV/NUT-Status konnte nicht geladen werden.');
      }
    } finally {
      setLoading(false);
    }
  }, [connectionMode, token, onRequireAuth]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const openWizardFromCurrent = () => {
    const cfg = status?.config;
    if (cfg) {
      setWEnabled(cfg.enabled);
      setWUpsName(cfg.upsName);
      setWDriver(cfg.driver);
      setWPort(cfg.port);
      setWMode(cfg.mode);
      setWListenPort(cfg.listenPort);
      setWLowBatteryPct(cfg.lowBatteryPct);
      setWOnBatteryDelaySec(cfg.onBatteryDelaySec);
      setWSyncPools(cfg.syncPoolsBeforeShutdown);
      setWStopVms(cfg.stopVmsBeforeShutdown);
      setWStopDocker(cfg.stopDockerBeforeShutdown);
      setWNotifyPush(cfg.notifyPush);
    }
    setWizStep(0);
    setShowWizard(true);
  };

  const runAction = async (payload: Record<string, unknown>, fallbackMsg: string) => {
    if (connectionMode !== 'live-host') {
      onNotify(`${fallbackMsg} (Vorschau-Modus)`);
      return true;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await runLiveUpsNutAction(token, payload);
      if (res.status) setStatus(res.status);
      else await loadStatus();
      onNotify(res.message || fallbackMsg);
      return true;
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
      } else {
        setError(err instanceof Error ? err.message : 'USV/NUT-Aktion fehlgeschlagen.');
      }
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleWizardSubmit = async () => {
    const ok = await runAction(
      {
        action: 'save-config',
        config: {
          enabled: wEnabled,
          upsName: wUpsName,
          driver: wDriver,
          port: wPort,
          mode: wMode,
          listenPort: wListenPort,
          lowBatteryPct: wLowBatteryPct,
          onBatteryDelaySec: wOnBatteryDelaySec,
          syncPoolsBeforeShutdown: wSyncPools,
          stopVmsBeforeShutdown: wStopVms,
          stopDockerBeforeShutdown: wStopDocker,
          notifyPush: wNotifyPush,
        },
      },
      'USV-/NUT-Konfiguration gespeichert.'
    );
    if (ok) setShowWizard(false);
  };

  const handleAddClient = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await runAction(
      {
        action: 'add-client',
        name: cliName,
        ip: cliIp,
        role: cliRole,
        username: cliUser,
        shutdownOrder: cliOrder,
      },
      `NUT-Slave „${cliName}“ hinzugefügt.`
    );
    if (ok) {
      setCliName('');
      setShowAddClient(false);
    }
  };

  const tel = status?.telemetry ?? {
    status: 'OFFLINE' as const,
    statusLabel: connectionMode === 'live-host' ? 'NUT Standby' : 'Vorschau-Modus',
    model: 'Keine Live-USV verbunden',
    manufacturer: 'Network UPS Tools (NUT)',
    batteryChargePct: 0,
    loadPct: 0,
    loadWatts: 0,
    runtimeSec: 0,
    inputVoltage: 0,
    batteryVoltage: 0,
    source: 'standby' as const,
  };

  const cfg = status?.config ?? {
    enabled: false,
    upsName: 'arctis-ups',
    driver: 'usbhid-ups' as UpsNutDriver,
    port: 'auto',
    mode: 'netserver' as const,
    listenPort: 3493,
    lowBatteryPct: 20,
    onBatteryDelaySec: 180,
    syncPoolsBeforeShutdown: true,
    stopVmsBeforeShutdown: true,
    stopDockerBeforeShutdown: true,
    notifyPush: true,
  };

  const statusTone =
    tel.status === 'OL'
      ? 'text-emerald-600 dark:text-emerald-400'
      : tel.status === 'OB'
      ? 'text-amber-600 dark:text-amber-400'
      : tel.status === 'LB'
      ? 'text-red-600 dark:text-red-400'
      : 'text-slate-600 dark:text-slate-300';

  return (
    <div className="space-y-5">
      <DualViewStudioBanner
        title="USV / NUT Resilienz- & Notabschaltungs-Studio"
        subtitle="USB-/SNMP-USV-Überwachung, NUT-Master-Server für LAN/Proxmox-Clients und geordnete ZFS/VM-Shutdown-Kaskade."
        versionTag="v3.6.0 Norda Kardelo"
        mode={studioMode}
        onModeChange={setStudioMode}
        onNotify={onNotify}
        reportFilename={`arctis-ups-nut-resilience-${cfg.upsName}.txt`}
        buildReportText={() =>
          [
            `ArctisOS USV/NUT Resilienz-Bericht`,
            `USV-Name: ${cfg.upsName} · Treiber: ${cfg.driver} · Modus: ${cfg.mode} (Port ${cfg.listenPort})`,
            `Status: ${tel.status} · Akku: ${tel.batteryChargePct}% · Restlaufzeit: ${formatRuntime(tel.runtimeSec)}`,
            `Last: ${tel.loadPct}% · LAN-Clients: ${status?.clients?.length ?? 0}`,
            `Shutdown-Kaskade: VMs stoppen=${cfg.stopVmsBeforeShutdown ? 'Ja' : 'Nein'}, Docker stoppen=${cfg.stopDockerBeforeShutdown ? 'Ja' : 'Nein'}, Pool-Sync=${cfg.syncPoolsBeforeShutdown ? 'Ja' : 'Nein'}`,
          ].join('\n')
        }
        kpis={[
          {
            label: 'USV-Status',
            value: tel.status || 'OL',
            sublabel: `${cfg.upsName} (${cfg.driver})`,
            tone: tel.status === 'LB' ? 'crit' : tel.status === 'OB' ? 'warn' : 'ok',
          },
          {
            label: 'Akku & Laufzeit',
            value: `${tel.batteryChargePct}%`,
            sublabel: `Restzeit ${formatRuntime(tel.runtimeSec)}`,
            tone: tel.batteryChargePct < 30 ? 'crit' : tel.batteryChargePct < 60 ? 'warn' : 'ok',
          },
          {
            label: 'USV-Last',
            value: `${tel.loadPct}%`,
            sublabel: `Schwellwert Abschaltung ${cfg.lowBatteryPct}%`,
          },
          {
            label: 'NUT LAN-Clients',
            value: `${status?.clients?.length ?? 0}`,
            sublabel: `${cfg.mode} · Port ${cfg.listenPort}`,
          },
        ]}
        templates={[
          {
            id: 'ups-open-wizard',
            title: '4-Schritt USV-Einrichtungsassistent',
            description: 'Konfiguriert Treiber, NUT-Master-Modus und geordnete Shutdown-Kaskade.',
            actionLabel: 'Assistent starten',
            onApply: () => {
              setWizStep(0);
              setShowWizard(true);
              onNotify('USV/NUT 4-Schritt-Einrichtungsassistent geöffnet.');
            },
          },
          {
            id: 'ups-add-proxmox-client',
            title: 'Proxmox / ESXi NUT-Client anlegen',
            description: 'Öffnet das Client-Formular für koordinierte LAN-Notabschaltung.',
            actionLabel: 'Client hinzufügen',
            onApply: () => {
              setCliRole('proxmox');
              setShowAddClient(true);
              onNotify('NUT-Client-Formular für Proxmox/ESXi geöffnet.');
            },
          },
          {
            id: 'ups-safe-cascade',
            title: 'Maximale ZFS/VM-Schutzkaskade setzen',
            description: 'Aktiviert VM-Stopp, Docker-Stopp und ZFS-Pool-Sync vor Poweroff (20 % Akku).',
            actionLabel: 'Kaskade laden',
            onApply: () => {
              setWLowBatteryPct(20);
              setWOnBatteryDelaySec(180);
              setWSyncPools(true);
              setWStopVms(true);
              setWStopDocker(true);
              setWNotifyPush(true);
              setWizStep(2);
              setShowWizard(true);
              onNotify('USV-Schutzkaskade (VMs -> Docker -> ZFS sync @ 20 %) im Assistenten geladen.');
            },
          },
        ]}
        expertChecks={[
          {
            id: 'nut-upsc-live',
            title: 'Live-USV-Telemetrie per upsc auslesen',
            description: 'Zeigt Akkustand, Eingangsspannung, Last, Restlaufzeit und USV-Statusflags.',
            command: `upsc ${cfg.upsName}@localhost`,
          },
          {
            id: 'nut-services-status',
            title: 'NUT-Server & Monitor-Daemons prüfen',
            description: 'Verifiziert nut-driver, nut-server (Port 3493) und nut-monitor.',
            command: 'systemctl status nut-server nut-monitor --no-pager',
          },
          {
            id: 'nut-fsd-drycheck',
            title: 'upsmon.conf & NOTIFYCMD-Eskalation verifizieren',
            description: 'Prüft die Shutdown-Befehlskette und Berechtigungen unter /etc/nut.',
            command: 'sudo grep -E "^(MONITOR|SHUTDOWNCMD|NOTIFYCMD|FINALDELAY)" /etc/nut/upsmon.conf',
          },
        ]}
      />

      {/* Header Bar */}
      <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0">
            <BatteryCharging className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              USV-Zentrale &amp; Netzwerk-Notabschaltung (NUT)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              USB- &amp; SNMP-USV-Überwachung, NUT-Master-Server (Port {cfg.listenPort}) für Proxmox/ESXi/LAN-Hosts sowie geordnete Pool-Sync-Notabschaltung.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={loading || busy}
            onClick={() => void runAction({ action: 'probe-ups' }, 'USB-/SNMP-USV-Scan ausgeführt.')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.05]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            USV scannen
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void runAction(
                { action: 'test-command', command: 'simulate-power-event' },
                'Notabschalt-Trockenlauf validiert.'
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-amber-500/30 text-amber-700 dark:text-amber-300 bg-amber-500/5 hover:bg-amber-500/10"
          >
            <Play className="w-3.5 h-3.5" />
            Notabschalt-Trockenlauf
          </button>
          <button
            type="button"
            onClick={openWizardFromCurrent}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg bg-[#0067C0] hover:bg-[#0057a3] text-white"
          >
            <Sliders className="w-3.5 h-3.5" />
            USV-Assistent
          </button>
        </div>
      </div>

      {error && (
        <div className="px-4 py-3 rounded-lg bg-red-500/10 border border-red-500/25 text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Telemetry KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">USV-Status</div>
          <div className={`text-lg font-semibold mt-1 ${statusTone}`}>{tel.statusLabel}</div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 truncate">
            {tel.model}
          </div>
        </div>
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Akkustand &amp; Restlaufzeit</div>
          <div className="text-lg font-semibold text-slate-900 dark:text-white mt-1 tabular-nums">
            {tel.source === 'live-upsc' ? `${tel.batteryChargePct}%` : '—'}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            Restzeit: {formatRuntime(tel.runtimeSec)} · Not-Aus ab {cfg.lowBatteryPct}%
          </div>
        </div>
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Aktuelle Last</div>
          <div className="text-lg font-semibold text-slate-900 dark:text-white mt-1 tabular-nums">
            {tel.source === 'live-upsc' ? `${tel.loadWatts} W (${tel.loadPct}%)` : '—'}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            Eingang: {tel.inputVoltage > 0 ? `${tel.inputVoltage} V` : '—'} · Akku: {tel.batteryVoltage > 0 ? `${tel.batteryVoltage} V` : '—'}
          </div>
        </div>
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">NUT-Rolle &amp; LAN-Slaves</div>
          <div className="text-lg font-semibold text-slate-900 dark:text-white mt-1">
            {cfg.mode === 'netserver' ? 'NUT-Master' : cfg.mode === 'netclient' ? 'NUT-Client' : 'Standalone'}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            TCP :{cfg.listenPort} · {(status?.clients || []).length} geschützte LAN-Hosts
          </div>
        </div>
      </div>

      {/* Shutdown Chain & LAN Slaves */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Shutdown Cascade */}
        <section className="lg:col-span-5 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Power className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              Geordnete Notabschalt-Kette
            </h3>
            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
              {cfg.driver} · {cfg.port}
            </span>
          </div>
          <ol className="space-y-2.5 text-xs">
            <li className="p-3 rounded-lg bg-slate-50 dark:bg-white/[0.03] border border-slate-200/70 dark:border-white/[0.07] flex items-center gap-3">
              <Zap className="w-4 h-4 text-amber-500 shrink-0" />
              <div>
                <div className="font-medium text-slate-900 dark:text-white">
                  1. Stromausfall erkannt → {cfg.onBatteryDelaySec} s Karenzzeit
                </div>
                <div className="text-slate-500 dark:text-slate-400">
                  Sofortige Abschaltung auch bei Unterschreiten von {cfg.lowBatteryPct}% Restakku.
                </div>
              </div>
            </li>
            <li className="p-3 rounded-lg bg-slate-50 dark:bg-white/[0.03] border border-slate-200/70 dark:border-white/[0.07] flex items-center gap-3">
              <Network className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />
              <div>
                <div className="font-medium text-slate-900 dark:text-white">
                  2. NUT-Master signalisiert FSD an {(status?.clients || []).length} LAN-Hosts
                </div>
                <div className="text-slate-500 dark:text-slate-400">
                  Proxmox-, ESXi- &amp; Linux-Slaves fahren geordnet vor dem NAS herunter.
                </div>
              </div>
            </li>
            <li className="p-3 rounded-lg bg-slate-50 dark:bg-white/[0.03] border border-slate-200/70 dark:border-white/[0.07] flex items-center gap-3">
              <Cpu className="w-4 h-4 text-indigo-500 shrink-0" />
              <div>
                <div className="font-medium text-slate-900 dark:text-white">
                  3. Lokale Dienste sauber stoppen
                </div>
                <div className="text-slate-500 dark:text-slate-400">
                  VMs: {cfg.stopVmsBeforeShutdown ? 'Aktiv' : 'Aus'} · Docker: {cfg.stopDockerBeforeShutdown ? 'Aktiv' : 'Aus'}
                </div>
              </div>
            </li>
            <li className="p-3 rounded-lg bg-slate-50 dark:bg-white/[0.03] border border-slate-200/70 dark:border-white/[0.07] flex items-center gap-3">
              <HardDrive className="w-4 h-4 text-emerald-500 shrink-0" />
              <div>
                <div className="font-medium text-slate-900 dark:text-white">
                  4. ZFS-/Btrfs-Pool-Sync &amp; sicherer Halt
                </div>
                <div className="text-slate-500 dark:text-slate-400">
                  Sync vor Halt: {cfg.syncPoolsBeforeShutdown ? 'Erzwungen' : 'Standard'} · Handy-Push: {cfg.notifyPush ? 'Aktiv' : 'Aus'}
                </div>
              </div>
            </li>
          </ol>

          <div className="pt-2 border-t border-slate-200 dark:border-white/[0.08] flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void runAction({ action: 'test-command', command: 'test.battery.start.quick' }, 'Akku-Schnelltest ausgelöst.')
              }
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.05]"
            >
              Akku-Schnelltest
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void runAction({ action: 'test-command', command: 'beeper.toggle' }, 'USV-Signalton umgeschaltet.')
              }
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.05]"
            >
              Signalton umschalten
            </button>
          </div>
        </section>

        {/* Right: Protected LAN Clients */}
        <section className="lg:col-span-7 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <Server className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                NUT-Netzwerk-Clients (Mitgeschützte Server &amp; Hypervisoren)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Verbinden sich per <code className="font-mono">upsmon</code> mit <code className="font-mono">{cfg.upsName}@&lt;NAS-IP&gt;:{cfg.listenPort}</code>
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowAddClient((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#0067C0] hover:bg-[#0057a3] text-white shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              LAN-Host hinzufügen
            </button>
          </div>

          {showAddClient && (
            <form
              onSubmit={handleAddClient}
              className="p-4 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/[0.08] grid grid-cols-1 sm:grid-cols-2 gap-3"
            >
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Host-Bezeichnung
                </label>
                <input
                  type="text"
                  required
                  value={cliName}
                  onChange={(e) => setCliName(e.target.value)}
                  placeholder="z. B. pve-node-01"
                  className="w-full px-3 py-1.5 text-xs rounded-lg bg-white dark:bg-[#0E1117] border border-slate-300 dark:border-white/[0.12] text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Private LAN-IPv4
                </label>
                <input
                  type="text"
                  required
                  value={cliIp}
                  onChange={(e) => setCliIp(e.target.value)}
                  placeholder="10.11.0.50"
                  className="w-full px-3 py-1.5 text-xs font-mono rounded-lg bg-white dark:bg-[#0E1117] border border-slate-300 dark:border-white/[0.12] text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                  System-Typ
                </label>
                <select
                  value={cliRole}
                  onChange={(e) => setCliRole(e.target.value as UpsNutSlaveClient['role'])}
                  className="w-full px-3 py-1.5 text-xs rounded-lg bg-white dark:bg-[#0E1117] border border-slate-300 dark:border-white/[0.12] text-slate-900 dark:text-white"
                >
                  {Object.entries(ROLE_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>
                      {lbl}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                    NUT-Benutzer
                  </label>
                  <input
                    type="text"
                    value={cliUser}
                    onChange={(e) => setCliUser(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs font-mono rounded-lg bg-white dark:bg-[#0E1117] border border-slate-300 dark:border-white/[0.12] text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Rang (1–99)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={99}
                    value={cliOrder}
                    onChange={(e) => setCliOrder(Number(e.target.value))}
                    className="w-full px-3 py-1.5 text-xs font-mono rounded-lg bg-white dark:bg-[#0E1117] border border-slate-300 dark:border-white/[0.12] text-slate-900 dark:text-white"
                  />
                </div>
              </div>
              <div className="sm:col-span-2 flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowAddClient(false)}
                  className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-600 dark:text-slate-300"
                >
                  Abbrechen
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-3.5 py-1.5 text-xs font-medium rounded-lg bg-[#0067C0] hover:bg-[#0057a3] text-white"
                >
                  Client speichern
                </button>
              </div>
            </form>
          )}

          {(status?.clients || []).length === 0 ? (
            <div className="p-6 text-center rounded-xl border border-dashed border-slate-200 dark:border-white/[0.1]">
              <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Noch keine weiteren LAN-Server für die Netzwerk-Notabschaltung registriert.
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                Füge Proxmox-, ESXi- oder Linux-Hosts hinzu, damit sie bei Stromausfall koordiniert mit dem NAS herunterfahren.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {[...(status?.clients || [])]
                .sort((a, b) => a.shutdownOrder - b.shutdownOrder)
                .map((c) => (
                  <div
                    key={c.id}
                    className="p-3 rounded-lg bg-slate-50 dark:bg-white/[0.03] border border-slate-200/80 dark:border-white/[0.08] flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-[#0067C0]/10 text-[#0067C0] dark:text-[#4CC2FF]">
                          #{c.shutdownOrder}
                        </span>
                        <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                          {c.name}
                        </span>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                          ({ROLE_LABELS[c.role]})
                        </span>
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                        {c.ip} · Monitor-User: {c.username}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void runAction({ action: 'remove-client', id: c.id }, 'Client entfernt.')}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-500/10"
                      title="Client entfernen"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
            </div>
          )}

          {/* Event Log */}
          {(status?.events || []).length > 0 && (
            <div className="pt-3 border-t border-slate-200 dark:border-white/[0.08] space-y-2">
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Letzte USV- &amp; Notabschalt-Ereignisse
              </div>
              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                {(status?.events || []).slice(0, 8).map((ev) => (
                  <div
                    key={ev.id}
                    className="text-[11px] flex items-start justify-between gap-2 px-2.5 py-1.5 rounded bg-slate-50 dark:bg-white/[0.02]"
                  >
                    <span className="text-slate-700 dark:text-slate-300">
                      <span className="font-mono font-semibold text-[#0067C0] dark:text-[#4CC2FF] mr-1.5">
                        [{ev.event}]
                      </span>
                      {ev.message}
                    </span>
                    <span className="font-mono text-slate-400 shrink-0">
                      {ev.timestamp.slice(11, 19)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* 4-Step DSM/QNAP UPS Setup Wizard */}
      {showWizard && (
        <DsmQnapWizard
          variant="modal"
          title="USV- & NUT-Master-Assistent"
          subtitle="USB- oder SNMP-USV anbinden und geordnete Netzwerk-Notabschaltung konfigurieren"
          icon={<BatteryCharging className="w-5 h-5" />}
          currentStep={wizStep}
          onStepChange={setWizStep}
          onClose={() => setShowWizard(false)}
          onSubmit={() => void handleWizardSubmit()}
          submitLabel="NUT-Konfiguration anwenden"
          busy={busy}
          steps={[
            {
              id: 'driver',
              title: 'USV-Modell & Anschluss',
              subtitle: 'Treiber und USB-/SNMP-Ziel wählen',
              canProceed: wUpsName.trim().length >= 2 && wPort.trim().length >= 2,
              content: (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        USV-Name (NUT-Bezeichner)
                      </label>
                      <input
                        type="text"
                        value={wUpsName}
                        onChange={(e) => setWUpsName(e.target.value)}
                        className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-white dark:bg-[#0E1117] border border-slate-300 dark:border-white/[0.12] text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Anschluss / SNMP-IP
                      </label>
                      <input
                        type="text"
                        value={wPort}
                        onChange={(e) => setWPort(e.target.value)}
                        placeholder="auto oder 10.11.0.25"
                        className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-white dark:bg-[#0E1117] border border-slate-300 dark:border-white/[0.12] text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <div className="text-xs font-medium text-slate-700 dark:text-slate-300">NUT-Treiber</div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {DRIVER_OPTIONS.map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setWDriver(opt.value)}
                          className={`p-3 rounded-lg border text-left transition-colors ${
                            wDriver === opt.value
                              ? 'border-[#0067C0] bg-[#0067C0]/8 dark:border-[#4CC2FF] dark:bg-[#4CC2FF]/10'
                              : 'border-slate-200 dark:border-white/[0.08] hover:border-slate-300'
                          }`}
                        >
                          <div className="text-xs font-semibold text-slate-900 dark:text-white">{opt.label}</div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{opt.desc}</div>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              ),
            },
            {
              id: 'network',
              title: 'NUT-Netzwerkrolle',
              subtitle: 'Standalone oder NUT-Master-Server für LAN-Hosts',
              content: (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {(
                      [
                        ['netserver', 'NUT-Master (Empfohlen)', 'Teilt USV-Status über TCP 3493 mit Proxmox, ESXi & weiteren Servern.'],
                        ['standalone', 'Nur lokal (Standalone)', 'Schützt ausschließlich dieses ArctisOS NAS ohne Netzwerkfreigabe.'],
                        ['netclient', 'NUT-Client (Slave)', 'Empfängt Abschalt-Signale von einem anderen NUT-Master im LAN.'],
                      ] as const
                    ).map(([m, title, desc]) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setWMode(m)}
                        className={`p-3.5 rounded-lg border text-left ${
                          wMode === m
                            ? 'border-[#0067C0] bg-[#0067C0]/8 dark:border-[#4CC2FF] dark:bg-[#4CC2FF]/10'
                            : 'border-slate-200 dark:border-white/[0.08]'
                        }`}
                      >
                        <div className="text-xs font-semibold text-slate-900 dark:text-white">{title}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">{desc}</div>
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        NUT-Server TCP-Port
                      </label>
                      <input
                        type="number"
                        min={1024}
                        max={65535}
                        value={wListenPort}
                        onChange={(e) => setWListenPort(Number(e.target.value))}
                        className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-white dark:bg-[#0E1117] border border-slate-300 dark:border-white/[0.12] text-slate-900 dark:text-white"
                      />
                    </div>
                    <label className="flex items-center gap-2.5 p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] cursor-pointer mt-4 sm:mt-0">
                      <input
                        type="checkbox"
                        checked={wEnabled}
                        onChange={(e) => setWEnabled(e.target.checked)}
                        className="rounded"
                      />
                      <span className="text-xs text-slate-800 dark:text-slate-200">
                        NUT-Dienste beim Systemstart automatisch aktivieren
                      </span>
                    </label>
                  </div>
                </div>
              ),
            },
            {
              id: 'shutdown',
              title: 'Notabschalt-Schwellen',
              subtitle: 'Akkugrenze, Karenzzeit & Pool-Schutz festlegen',
              content: (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Kritische Akkugrenze (% für Sofort-Shutdown)
                      </label>
                      <input
                        type="number"
                        min={5}
                        max={80}
                        value={wLowBatteryPct}
                        onChange={(e) => setWLowBatteryPct(Number(e.target.value))}
                        className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-white dark:bg-[#0E1117] border border-slate-300 dark:border-white/[0.12] text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Karenzzeit im Akkubetrieb (Sekunden)
                      </label>
                      <input
                        type="number"
                        min={10}
                        max={3600}
                        value={wOnBatteryDelaySec}
                        onChange={(e) => setWOnBatteryDelaySec(Number(e.target.value))}
                        className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-white dark:bg-[#0E1117] border border-slate-300 dark:border-white/[0.12] text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    {[
                      [wSyncPools, setWSyncPools, 'ZFS-/Btrfs-Pools vor dem Herunterfahren explizit synchronisieren (sync)'],
                      [wStopVms, setWStopVms, 'Laufende KVM-/libvirt-VMs geordnet via ACPI herunterfahren'],
                      [wStopDocker, setWStopDocker, 'Docker-Container vor dem Pool-Unmount sauber stoppen'],
                      [wNotifyPush, setWNotifyPush, 'Sofortige Handy-Push-Benachrichtigung bei Stromausfall senden'],
                    ].map(([val, setter, label], i) => (
                      <label
                        key={i}
                        className="flex items-center gap-2.5 p-2.5 rounded-lg border border-slate-200 dark:border-white/[0.08] cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={val as boolean}
                          onChange={(e) => (setter as (b: boolean) => void)(e.target.checked)}
                          className="rounded"
                        />
                        <span className="text-xs text-slate-800 dark:text-slate-200">{label as string}</span>
                      </label>
                    ))}
                  </div>
                </div>
              ),
            },
            {
              id: 'summary',
              title: 'Zusammenfassung',
              subtitle: 'NUT-Konfiguration prüfen und aktivieren',
              content: (
                <div className="space-y-4">
                  <WizardSummaryGrid
                    items={[
                      { label: 'USV-Bezeichner', value: wUpsName },
                      { label: 'Treiber & Port', value: `${wDriver} (${wPort})` },
                      { label: 'NUT-Modus', value: `${wMode} (TCP :${wListenPort})` },
                      { label: 'Notabschaltung', value: `≤ ${wLowBatteryPct}% oder nach ${wOnBatteryDelaySec} s` },
                      { label: 'Pool- & VM-Schutz', value: `${wSyncPools ? 'Pool-Sync' : 'Standard'} · ${wStopVms ? 'VMs' : '—'} · ${wStopDocker ? 'Docker' : '—'}` },
                      { label: 'Autostart', value: wEnabled ? 'Aktiviert' : 'Deaktiviert' },
                    ]}
                  />
                  <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 shrink-0" />
                    Konfigurationsdateien unter /etc/nut/ werden automatisch mit sicheren 0640-Rechten geschrieben.
                  </div>
                </div>
              ),
            },
          ]}
        />
      )}
    </div>
  );
};
