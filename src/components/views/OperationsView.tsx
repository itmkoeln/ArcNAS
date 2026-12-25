import React, { useEffect, useState } from 'react';
import {
  BatteryCharging,
  Radio,
  Thermometer,
  ShieldCheck,
  Power,
  RefreshCw,
  Plus,
  Fan,
  Zap,
  CheckCircle2,
  Moon,
  BellRing,
  Clock,
  FileHeart,
  Globe,
  Lightbulb,
  Workflow,
  ScrollText,
} from 'lucide-react';
import {
  IpmiConfig,
  LetsEncryptConfig,
  NasState,
  PowerManagementConfig,
  PowerScheduleConfig,
  PushNotificationsConfig,
  SnmpConfig,
  UpsNutConfig,
} from '../../types/nas';
import { executeLiveAction, LiveConnectionMode } from '../../utils/liveHostClient';
import { LiveOperationsBar } from './LiveSubsystemBar';
import { PowerManagementPanel } from './PowerManagementPanel';
import { PushNotificationsPanel } from './PushNotificationsPanel';
import { PowerSchedulePanel } from './PowerSchedulePanel';
import { EnergyProfilePanel } from './EnergyProfilePanel';
import { HealthReportPanel } from './HealthReportPanel';
import { MultiNasCmsPanel } from './MultiNasCmsPanel';
import { MultiNasFleetPanel } from './MultiNasFleetPanel';
import { FleetControlReplicationPanel } from './FleetControlReplicationPanel';
import { WebPushLivePanel } from './WebPushLivePanel';
import { EnclosureLedBmcPanel } from './EnclosureLedBmcPanel';
import { AutomationStudioPanel } from './AutomationStudioPanel';
import { LiveSystemdTimerSchedulerPanel } from './LiveSystemdTimerSchedulerPanel';
import { LiveOpsDaemonsPanel } from './LiveOpsDaemonsPanel';
import { UpsNutCenterPanel } from './UpsNutCenterPanel';
import { SyslogServerPanel } from './SyslogServerPanel';
import { SmartEnergyWolPanel } from './SmartEnergyWolPanel';
import { CapacityEnergyForecastPanel } from './CapacityEnergyForecastPanel';
import { PwmFanControlPanel } from './PwmFanControlPanel';
import { PowerSpindownUpsPanel } from './PowerSpindownUpsPanel';

interface OperationsViewProps {
  state: NasState;
  onUpdateUps: (cfg: UpsNutConfig) => void;
  onUpdateSnmp: (cfg: SnmpConfig) => void;
  onUpdateIpmi: (cfg: IpmiConfig) => void;
  onUpdateLetsEncrypt: (cfg: LetsEncryptConfig) => void;
  onUpdatePowerManagement?: (cfg: PowerManagementConfig) => void;
  onUpdatePushNotifications?: (cfg: PushNotificationsConfig) => void;
  onUpdatePowerSchedule?: (cfg: PowerScheduleConfig) => void;
  onNotify: (msg: string) => void;
  connectionMode?: LiveConnectionMode;
  adminToken?: string | null;
  onRequireAuth?: () => void;
  initialSubTab?: string | null;
}

type OperationsTabId =
  | 'ups'
  | 'ipmi'
  | 'enclosure-bmc'
  | 'cms'
  | 'automation-studio'
  | 'syslog-server'
  | 'snmp'
  | 'acme'
  | 'power'
  | 'energy-profile'
  | 'power-schedule'
  | 'health-report'
  | 'push';

type OperationsDomainId = 'power-hw' | 'automation-fleet' | 'network-alerts';

const OPS_DOMAIN_MAP: Record<OperationsTabId, OperationsDomainId> = {
  ups: 'power-hw',
  ipmi: 'power-hw',
  'enclosure-bmc': 'power-hw',
  power: 'power-hw',
  'energy-profile': 'power-hw',
  'power-schedule': 'power-hw',
  'automation-studio': 'automation-fleet',
  cms: 'automation-fleet',
  'health-report': 'automation-fleet',
  'syslog-server': 'automation-fleet',
  acme: 'network-alerts',
  snmp: 'network-alerts',
  push: 'network-alerts',
};

const VALID_OPS_TABS = new Set<string>(Object.keys(OPS_DOMAIN_MAP));

export const OperationsView: React.FC<OperationsViewProps> = ({
  state,
  onUpdateUps,
  onUpdateSnmp,
  onUpdateIpmi,
  onUpdateLetsEncrypt,
  onUpdatePowerManagement,
  onUpdatePushNotifications,
  onUpdatePowerSchedule,
  onNotify,
  connectionMode = 'preview',
  adminToken = null,
  onRequireAuth,
  initialSubTab = null,
}) => {
  const normalizeOpsTab = (raw: string | null): OperationsTabId => {
    if (raw === 'event-automation') return 'automation-studio';
    if (raw && VALID_OPS_TABS.has(raw)) return raw as OperationsTabId;
    return 'ups';
  };

  const [tab, setTab] = useState<OperationsTabId>(() => normalizeOpsTab(initialSubTab));
  const [automationSubMode, setAutomationSubMode] = useState<'event-timers' | 'scripts'>(() =>
    initialSubTab === 'automation-studio' ? 'scripts' : 'event-timers'
  );
  const activeDomain: OperationsDomainId = OPS_DOMAIN_MAP[tab] ?? 'power-hw';

  useEffect(() => {
    if (initialSubTab === 'event-automation') {
      setTab('automation-studio');
      setAutomationSubMode('event-timers');
    } else if (initialSubTab && VALID_OPS_TABS.has(initialSubTab)) {
      setTab(initialSubTab as OperationsTabId);
    }
  }, [initialSubTab]);

  const [newDomain, setNewDomain] = useState('');
  const [opsBusy, setOpsBusy] = useState(false);
  const [opsOutput, setOpsOutput] = useState<string | null>(null);

  const ups = state.upsNut;
  const snmp = state.snmp;
  const ipmi = state.ipmi;
  const acme = state.letsEncrypt;

  const runLiveOps = async (
    payload: Record<string, unknown>,
    previewMessage: string
  ): Promise<boolean> => {
    if (connectionMode !== 'live-host') {
      onNotify(previewMessage);
      return true;
    }
    setOpsBusy(true);
    setOpsOutput(null);
    try {
      const res = await executeLiveAction(adminToken, 'operations_action', payload);
      if (typeof res.output === 'string' && res.output.trim()) {
        setOpsOutput(res.output.trim());
      }
      onNotify(res.message || previewMessage);
      return true;
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
      } else {
        onNotify(err instanceof Error ? err.message : 'Host-Aktion fehlgeschlagen.');
      }
      return false;
    } finally {
      setOpsBusy(false);
    }
  };

  const snmpPreview = `# /etc/snmp/snmpd.conf — ArctisOS (${snmp.version})
agentAddress udp:${snmp.port},udp6:${snmp.port}
sysLocation ${snmp.sysLocation}
sysContact ${snmp.sysContact}
${snmp.version !== 'v3 (AuthPriv)' ? `rocommunity ${snmp.v2Community} 10.10.20.0/24` : '# SNMPv2c deaktiviert (nur v3 AuthPriv)'}
createUser ${snmp.v3User} ${snmp.v3AuthProto.replace('-', '')} "<AUTH_PASS>" ${snmp.v3PrivProto.replace('-', '')} "<PRIV_PASS>"
rouser ${snmp.v3User} priv
trap2sink ${snmp.trapHost}`;

  return (
    <div className="space-y-6">
      <LiveOperationsBar
        connectionMode={connectionMode}
        adminToken={adminToken}
        onRequireAuth={onRequireAuth}
        onNotify={onNotify}
      />

      {opsOutput && (
        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-mono font-semibold text-[#0067C0] dark:text-[#4CC2FF]">
              Live-Ausgabe vom Arch-Host
            </span>
            <button
              type="button"
              onClick={() => setOpsOutput(null)}
              className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              Schließen
            </button>
          </div>
          <pre className="p-3 bg-[#050505] text-emerald-300 font-mono text-[11px] rounded-lg overflow-auto max-h-48 border border-white/[0.1] whitespace-pre-wrap">
            {opsOutput}
          </pre>
        </section>
      )}

      {/* Zweistufige 3-Domänen-Navigation (v2.74.0) */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-[#111111] rounded-lg w-fit">
          {(
            [
              { id: 'power-hw', label: 'Strom, USV & Hardware (6)', defaultTab: 'ups' as OperationsTabId },
              { id: 'automation-fleet', label: 'Automatisierung, Logs & Flotte (4)', defaultTab: 'automation-studio' as OperationsTabId },
              { id: 'network-alerts', label: 'TLS, SNMP & Alarme (3)', defaultTab: 'acme' as OperationsTabId },
            ] as const
          ).map((dom) => (
            <button
              key={dom.id}
              type="button"
              onClick={() => {
                if (activeDomain !== dom.id) setTab(dom.defaultTab);
              }}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                activeDomain === dom.id
                  ? 'bg-[#0067C0] dark:bg-[#0078D4] text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {dom.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {activeDomain === 'power-hw' && (
            <>
              <button
                type="button"
                onClick={() => setTab('ups')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  tab === 'ups'
                    ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/10 dark:bg-[#4CC2FF]/15 text-[#0067C0] dark:text-[#4CC2FF]'
                    : 'border-slate-200 dark:border-white/[0.09] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <BatteryCharging className="w-3.5 h-3.5" />
                USV / NUT ({ups.batteryChargePct}%)
              </button>
              <button
                type="button"
                onClick={() => setTab('ipmi')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  tab === 'ipmi'
                    ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/10 dark:bg-[#4CC2FF]/15 text-[#0067C0] dark:text-[#4CC2FF]'
                    : 'border-slate-200 dark:border-white/[0.09] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <Thermometer className="w-3.5 h-3.5" />
                IPMI / BMC ({ipmi.psuWatts} W)
              </button>
              <button
                type="button"
                onClick={() => setTab('enclosure-bmc')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  tab === 'enclosure-bmc'
                    ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/10 dark:bg-[#4CC2FF]/15 text-[#0067C0] dark:text-[#4CC2FF]'
                    : 'border-slate-200 dark:border-white/[0.09] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <Lightbulb className="w-3.5 h-3.5" />
                Drive-LED &amp; Redfish
              </button>
              <button
                type="button"
                onClick={() => setTab('power')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  tab === 'power'
                    ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/10 dark:bg-[#4CC2FF]/15 text-[#0067C0] dark:text-[#4CC2FF]'
                    : 'border-slate-200 dark:border-white/[0.09] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <Moon className="w-3.5 h-3.5" />
                Energie &amp; Spindown
              </button>
              <button
                type="button"
                onClick={() => setTab('energy-profile')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  tab === 'energy-profile'
                    ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/10 dark:bg-[#4CC2FF]/15 text-[#0067C0] dark:text-[#4CC2FF]'
                    : 'border-slate-200 dark:border-white/[0.09] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <Fan className="w-3.5 h-3.5" />
                Energie- &amp; Lüfterprofil
              </button>
              <button
                type="button"
                onClick={() => setTab('power-schedule')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  tab === 'power-schedule'
                    ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/10 dark:bg-[#4CC2FF]/15 text-[#0067C0] dark:text-[#4CC2FF]'
                    : 'border-slate-200 dark:border-white/[0.09] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                Ruhezeitplan ({state.powerSchedule?.rules?.length || 0})
              </button>
            </>
          )}

          {activeDomain === 'automation-fleet' && (
            <>
              <button
                type="button"
                onClick={() => setTab('automation-studio')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  tab === 'automation-studio'
                    ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/10 dark:bg-[#4CC2FF]/15 text-[#0067C0] dark:text-[#4CC2FF]'
                    : 'border-slate-200 dark:border-white/[0.09] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <Workflow className="w-3.5 h-3.5" />
                Regeln, Timer &amp; Automation
              </button>
              <button
                type="button"
                onClick={() => setTab('cms')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  tab === 'cms'
                    ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/10 dark:bg-[#4CC2FF]/15 text-[#0067C0] dark:text-[#4CC2FF]'
                    : 'border-slate-200 dark:border-white/[0.09] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <Globe className="w-3.5 h-3.5" />
                Multi-NAS CMS
              </button>
              <button
                type="button"
                onClick={() => setTab('health-report')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  tab === 'health-report'
                    ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/10 dark:bg-[#4CC2FF]/15 text-[#0067C0] dark:text-[#4CC2FF]'
                    : 'border-slate-200 dark:border-white/[0.09] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <FileHeart className="w-3.5 h-3.5" />
                Gesundheitsbericht
              </button>
              <button
                type="button"
                onClick={() => setTab('syslog-server')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  tab === 'syslog-server'
                    ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/10 dark:bg-[#4CC2FF]/15 text-[#0067C0] dark:text-[#4CC2FF]'
                    : 'border-slate-200 dark:border-white/[0.09] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <ScrollText className="w-3.5 h-3.5" />
                Syslog-Server
              </button>
            </>
          )}

          {activeDomain === 'network-alerts' && (
            <>
              <button
                type="button"
                onClick={() => setTab('acme')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  tab === 'acme'
                    ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/10 dark:bg-[#4CC2FF]/15 text-[#0067C0] dark:text-[#4CC2FF]'
                    : 'border-slate-200 dark:border-white/[0.09] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                Let&apos;s Encrypt &amp; PQC TLS ({acme.certificates.length})
              </button>
              <button
                type="button"
                onClick={() => setTab('snmp')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  tab === 'snmp'
                    ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/10 dark:bg-[#4CC2FF]/15 text-[#0067C0] dark:text-[#4CC2FF]'
                    : 'border-slate-200 dark:border-white/[0.09] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <Radio className="w-3.5 h-3.5" />
                SNMP v2c / v3
              </button>
              <button
                type="button"
                onClick={() => setTab('push')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  tab === 'push'
                    ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/10 dark:bg-[#4CC2FF]/15 text-[#0067C0] dark:text-[#4CC2FF]'
                    : 'border-slate-200 dark:border-white/[0.09] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <BellRing className="w-3.5 h-3.5" />
                Handy-Push ({state.pushNotifications?.channels?.filter((c) => c.enabled).length || 0})
              </button>
            </>
          )}
        </div>
      </div>

      {/* TAB 1: USV / NUT */}
      {tab === 'ups' && (
        <div className="space-y-6">
          <UpsNutCenterPanel
            token={adminToken}
            connectionMode={connectionMode}
            onNotify={onNotify}
            onRequireAuth={onRequireAuth}
          />
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <section className="lg:col-span-2 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-100 dark:border-white/[0.08]">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  USV Integration — Network UPS Tools (NUT)
                </h2>
                <p className="text-xs font-mono text-slate-500 mt-0.5">
                  {ups.model} · Treiber: {ups.driver} ({ups.port})
                </p>
              </div>
              <button
                type="button"
                onClick={() => onUpdateUps({ ...ups, enabled: !ups.enabled })}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg border ${
                  ups.enabled
                    ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400'
                    : 'border-slate-200 dark:border-white/[0.14] text-slate-500'
                }`}
              >
                {ups.enabled ? `NUT Aktiv · ${ups.status}` : 'USV Deaktiviert'}
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.08]">
                <div className="text-[11px] text-slate-500">Batterieladung</div>
                <div className="mt-1 text-xl font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                  {ups.batteryChargePct}%
                </div>
                <div className="mt-2 h-1.5 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-emerald-500"
                    style={{ width: `${ups.batteryChargePct}%` }}
                  />
                </div>
              </div>
              <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.08]">
                <div className="text-[11px] text-slate-500">Überbrückungszeit</div>
                <div className="mt-1 text-xl font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                  {ups.runtimeMinutes} min
                </div>
                <div className="text-[11px] font-mono text-slate-500 mt-1">Geschätzt</div>
              </div>
              <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.08]">
                <div className="text-[11px] text-slate-500">USV Auslastung</div>
                <div className="mt-1 text-xl font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                  {ups.loadPct}%
                </div>
                <div className="text-[11px] font-mono text-slate-500 mt-1">Nennleistung</div>
              </div>
              <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.08]">
                <div className="text-[11px] text-slate-500">Eingangsspannung</div>
                <div className="mt-1 text-xl font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                  {ups.inputVoltage} V
                </div>
                <div className="text-[11px] font-mono text-slate-500 mt-1">50.0 Hz AC</div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
              <div>
                <label className="block text-slate-500 mb-1">NUT Betriebsmodus</label>
                <select
                  value={ups.mode}
                  onChange={(e) =>
                    onUpdateUps({ ...ups, mode: e.target.value as UpsNutConfig['mode'] })
                  }
                  className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                >
                  <option value="netserver (Master)">netserver (Master)</option>
                  <option value="netclient (Slave)">netclient (Slave)</option>
                  <option value="standalone">standalone</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Auto-Shutdown unter (%)</label>
                <input
                  type="number"
                  min={5}
                  max={80}
                  value={ups.shutdownBatteryPct}
                  onChange={(e) =>
                    onUpdateUps({ ...ups, shutdownBatteryPct: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Grace-Timer bei Stromausfall (s)</label>
                <input
                  type="number"
                  min={15}
                  max={1800}
                  value={ups.shutdownTimerSec}
                  onChange={(e) =>
                    onUpdateUps({ ...ups, shutdownTimerSec: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                />
              </div>
            </div>
          </section>

          <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 flex flex-col justify-between space-y-4">
            <div className="space-y-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                USV Diagnose &amp; Safe-Shutdown
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Bei Unterschreitung von {ups.shutdownBatteryPct}% Batterieladung führt{' '}
                <span className="font-mono">upsmon</span> automatisch einen Dateisystem-Sync
                (Btrfs/ZFS), ein geordnetes Herunterfahren laufender VMs und ein sicheres
                Ausschalten des NAS durch.
              </p>
            </div>
            <div className="space-y-2">
              <button
                type="button"
                disabled={opsBusy}
                onClick={() =>
                  void runLiveOps(
                    { subsystem: 'nut', subAction: 'test', upsName: `${ups.upsName || 'ups'}@localhost` },
                    `USV Kurzer Batterietest gestartet (upscmd ${ups.upsName} test.battery.start.quick).`
                  )
                }
                className="w-full px-3.5 py-2 text-xs font-semibold text-white bg-[#0067C0] dark:bg-[#0078D4] rounded-lg disabled:opacity-50"
              >
                Batterie-Selbsttest auslösen
              </button>
              <button
                type="button"
                disabled={opsBusy}
                onClick={() =>
                  void runLiveOps(
                    { subsystem: 'nut', subAction: 'status', upsName: `${ups.upsName || 'ups'}@localhost` },
                    `NUT Master-Status (${ups.upsName}@localhost): OL CHRG.`
                  )
                }
                className="w-full px-3.5 py-2 text-xs font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg disabled:opacity-50"
              >
                USV-Status abfragen
              </button>
            </div>
          </section>
          </div>
        </div>
      )}

      {/* TAB 2: IPMI / BMC */}
      {tab === 'ipmi' && (
        <div className="space-y-6">
          <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-100 dark:border-white/[0.08]">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  IPMI 2.0 &amp; Redfish Out-of-Band BMC Management
                </h2>
                <p className="text-xs font-mono text-slate-500 mt-0.5">
                  BMC IP: {ipmi.bmcIp} · User: {ipmi.bmcUser} · {ipmi.firmwareVersion}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-3 py-1.5 text-xs font-mono font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 rounded-lg">
                  Power: {ipmi.powerState}
                </span>
                <button
                  type="button"
                  disabled={opsBusy}
                  onClick={() =>
                    void runLiveOps(
                      { subsystem: 'ipmi', subAction: 'soft' },
                      `IPMI ACPI Soft-Shutdown Befehl an ${ipmi.bmcIp} gesendet (ipmitool chassis power soft).`
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg disabled:opacity-50"
                >
                  <Power className="w-3.5 h-3.5" />
                  ACPI Soft-Off
                </button>
                <button
                  type="button"
                  disabled={opsBusy}
                  onClick={() =>
                    void runLiveOps(
                      { subsystem: 'ipmi', subAction: 'reset' },
                      `IPMI Warm-Reset an ${ipmi.bmcIp} ausgeführt (ipmitool chassis power reset).`
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg disabled:opacity-50"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Reset
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="p-4 rounded-lg bg-slate-50 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.08]">
                <div className="text-xs text-slate-500">CPU Package Temperatur</div>
                <div className="mt-1 text-2xl font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                  {ipmi.cpuTempC} °C
                </div>
              </div>
              <div className="p-4 rounded-lg bg-slate-50 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.08]">
                <div className="text-xs text-slate-500">Gehäuse / Zuluft (Ambient)</div>
                <div className="mt-1 text-2xl font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                  {ipmi.ambientTempC} °C
                </div>
              </div>
              <div className="p-4 rounded-lg bg-slate-50 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.08]">
                <div className="text-xs text-slate-500">Redundantes Netzteil (PSU)</div>
                <div className="mt-1 text-2xl font-mono font-semibold tabular-nums text-[#0067C0] dark:text-[#4CC2FF]">
                  {ipmi.psuWatts} W
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2 flex items-center gap-1.5">
                  <Fan className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                  Lüfter-Sensoren (PWM)
                </h3>
                <div className="divide-y divide-slate-100 dark:divide-white/[0.07] border border-slate-200 dark:border-white/[0.09] rounded-lg text-xs">
                  {ipmi.fans.map((f) => (
                    <div key={f.name} className="px-4 py-2.5 flex items-center justify-between font-mono">
                      <span className="text-slate-800 dark:text-slate-200">{f.name}</span>
                      <span className="tabular-nums text-slate-600 dark:text-slate-300">
                        {f.rpm} RPM ·{' '}
                        <span className="text-emerald-600 dark:text-emerald-400">{f.status}</span>
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2 flex items-center gap-1.5">
                  <Zap className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                  Spannungsschienen (VCore / ATX)
                </h3>
                <div className="divide-y divide-slate-100 dark:divide-white/[0.07] border border-slate-200 dark:border-white/[0.09] rounded-lg text-xs">
                  {ipmi.voltages.map((v) => (
                    <div key={v.rail} className="px-4 py-2.5 flex items-center justify-between font-mono">
                      <span className="text-slate-800 dark:text-slate-200">{v.rail}</span>
                      <span className="tabular-nums text-slate-600 dark:text-slate-300">
                        {v.volts.toFixed(2)} V ·{' '}
                        <span className="text-emerald-600 dark:text-emerald-400">{v.status}</span>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* TAB 3: SNMP v2c / v3 */}
      {tab === 'snmp' &&
        (connectionMode === 'live-host' ? (
          <LiveOpsDaemonsPanel
            mode="snmp"
            connectionMode={connectionMode}
            authToken={adminToken}
            onRequireAuth={onRequireAuth}
          />
        ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-white/[0.08]">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  SNMP v2c &amp; v3 Monitoring-Daemon (net-snmp)
                </h2>
                <p className="text-xs text-slate-500">
                  Zabbix, Checkmk, LibreNMS &amp; Prometheus SNMP-Exporter
                </p>
              </div>
              <button
                type="button"
                onClick={() => onUpdateSnmp({ ...snmp, enabled: !snmp.enabled })}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg border ${
                  snmp.enabled
                    ? 'border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40'
                    : 'border-slate-200 dark:border-white/[0.14] text-slate-500'
                }`}
              >
                {snmp.enabled ? 'snmpd Aktiv' : 'Gestoppt'}
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-slate-500 mb-1">SNMP Version</label>
                <select
                  value={snmp.version}
                  onChange={(e) =>
                    onUpdateSnmp({ ...snmp, version: e.target.value as SnmpConfig['version'] })
                  }
                  className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                >
                  <option value="v3 (AuthPriv)">v3 (AuthPriv — Empfohlen)</option>
                  <option value="v2c + v3">v2c + v3 Hybrid</option>
                  <option value="v2c">v2c (Legacy)</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-500 mb-1">UDP Port</label>
                <input
                  type="number"
                  value={snmp.port}
                  onChange={(e) => onUpdateSnmp({ ...snmp, port: Number(e.target.value) })}
                  className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">SNMPv3 Benutzer</label>
                <input
                  type="text"
                  value={snmp.v3User}
                  onChange={(e) => onUpdateSnmp({ ...snmp, v3User: e.target.value })}
                  className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Auth / Priv Protokoll</label>
                <div className="grid grid-cols-2 gap-1.5">
                  <select
                    value={snmp.v3AuthProto}
                    onChange={(e) =>
                      onUpdateSnmp({
                        ...snmp,
                        v3AuthProto: e.target.value as SnmpConfig['v3AuthProto'],
                      })
                    }
                    className="px-2 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  >
                    <option value="SHA-256">SHA-256</option>
                    <option value="SHA-512">SHA-512</option>
                  </select>
                  <select
                    value={snmp.v3PrivProto}
                    onChange={(e) =>
                      onUpdateSnmp({
                        ...snmp,
                        v3PrivProto: e.target.value as SnmpConfig['v3PrivProto'],
                      })
                    }
                    className="px-2 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  >
                    <option value="AES-256">AES-256</option>
                    <option value="AES-128">AES-128</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Standort (sysLocation)</label>
                <input
                  type="text"
                  value={snmp.sysLocation}
                  onChange={(e) => onUpdateSnmp({ ...snmp, sysLocation: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">SNMP Trap Empfänger</label>
                <input
                  type="text"
                  value={snmp.trapHost}
                  onChange={(e) => onUpdateSnmp({ ...snmp, trapHost: e.target.value })}
                  className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                />
              </div>
            </div>
          </section>

          <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Live /etc/snmp/snmpd.conf
            </h3>
            <pre className="p-4 bg-[#050505] text-slate-200 font-mono text-xs leading-relaxed rounded-lg overflow-x-auto border border-white/[0.1]">
              {snmpPreview}
            </pre>
            <button
              type="button"
              disabled={opsBusy}
              onClick={() =>
                void runLiveOps(
                  { subsystem: 'snmp', configText: snmpPreview },
                  `SNMP Konfiguration gespeichert & snmpd neu geladen (${snmp.trapHost}).`
                )
              }
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0067C0] dark:bg-[#0078D4] rounded-lg disabled:opacity-50"
            >
              snmpd.conf speichern &amp; neu laden
            </button>
          </section>
        </div>
      ))}

      {/* TAB 4: LET'S ENCRYPT (ACME) & PQC TLS */}
      {tab === 'acme' && (
        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-100 dark:border-white/[0.08]">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Let&apos;s Encrypt (ACME) &amp; Post-Quantum Hybrid TLS
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Automatische Zertifikatsausstellung für WebGUI, RustFS S3, WebDAV/S &amp; FTPS inkl. TLS 1.3 <span className="font-mono">X25519MLKEM768</span>.
              </p>
            </div>
            <button
              type="button"
              disabled={opsBusy}
              onClick={() =>
                void runLiveOps(
                  { subsystem: 'certbot', subAction: 'renew' },
                  'Alle ACME Zertifikate geprüft & verlängert (certbot renew).'
                )
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0067C0] dark:bg-[#0078D4] rounded-lg disabled:opacity-50"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Alle erneuern
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
            <div>
              <label className="block text-slate-500 mb-1">ACME Client</label>
              <select
                value={acme.client}
                onChange={(e) =>
                  onUpdateLetsEncrypt({
                    ...acme,
                    client: e.target.value as LetsEncryptConfig['client'],
                  })
                }
                className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
              >
                <option value="acme.sh">acme.sh</option>
                <option value="certbot">certbot</option>
              </select>
            </div>
            <div>
              <label className="block text-slate-500 mb-1">Challenge-Typ</label>
              <select
                value={acme.challengeType}
                onChange={(e) =>
                  onUpdateLetsEncrypt({
                    ...acme,
                    challengeType: e.target.value as LetsEncryptConfig['challengeType'],
                  })
                }
                className="w-full px-3 py-2 bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
              >
                <option value="DNS-01 (Cloudflare/Hetzner)">DNS-01 (Cloudflare/Hetzner)</option>
                <option value="HTTP-01 (Nginx)">HTTP-01 (Nginx)</option>
              </select>
            </div>
            <div>
              <label className="block text-slate-500 mb-1">Schlüssel &amp; PQC Profil</label>
              <select
                value={acme.keyType}
                onChange={(e) =>
                  onUpdateLetsEncrypt({
                    ...acme,
                    keyType: e.target.value as LetsEncryptConfig['keyType'],
                  })
                }
                className="w-full px-3 py-2 bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
              >
                <option value="ECDSA P-384 + PQC Hybrid TLS">ECDSA P-384 + PQC Hybrid TLS</option>
                <option value="ECDSA P-256">ECDSA P-256</option>
                <option value="RSA 4096">RSA 4096</option>
              </select>
            </div>
            <div>
              <label className="block text-slate-500 mb-1">ACME E-Mail</label>
              <input
                type="email"
                value={acme.email}
                onChange={(e) => onUpdateLetsEncrypt({ ...acme, email: e.target.value })}
                className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
              />
            </div>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-white/[0.07] border border-slate-200 dark:border-white/[0.09] rounded-lg">
            {acme.certificates.map((cert) => (
              <div
                key={cert.id}
                className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div>
                  <div className="font-mono font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                    {cert.domain}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    {cert.issuer} · Dienste: {cert.services.join(', ')}
                  </div>
                </div>
                <div className="font-mono text-slate-600 dark:text-slate-300">
                  Gültig bis {cert.expiresAt}
                </div>
              </div>
            ))}
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!newDomain.trim()) return;
              const ok = await runLiveOps(
                { subsystem: 'certbot', subAction: 'issue', domain: newDomain.trim(), email: acme.email },
                `Zertifikat für "${newDomain.trim()}" via ${acme.client} ausgestellt.`
              );
              if (!ok) return;
              onUpdateLetsEncrypt({
                ...acme,
                certificates: [
                  ...acme.certificates,
                  {
                    id: `cert-${Date.now()}`,
                    domain: newDomain.trim(),
                    issuer: "Let's Encrypt (ACME)",
                    expiresAt: new Date(Date.now() + 90 * 86400 * 1000).toLocaleDateString('de-DE'),
                    services: ['WebGUI', 'Nginx PQC TLS'],
                    status: 'Gültig',
                  },
                ],
              });
              setNewDomain('');
            }}
            className="flex flex-wrap items-center gap-2 text-xs"
          >
            <input
              type="text"
              value={newDomain}
              onChange={(e) => setNewDomain(e.target.value)}
              placeholder="Neue Domain (z. B. webdav.arctis.example.de)"
              className="flex-1 min-w-[240px] px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 font-semibold text-white bg-[#0067C0] dark:bg-[#0078D4] rounded-lg"
            >
              <Plus className="w-3.5 h-3.5" />
              Zertifikat ausstellen
            </button>
          </form>
        </section>
      )}

      {/* TAB 5: ENERGIE, HDD-SPINDOWN & WAKE-ON-LAN */}
      {tab === 'power' && (
        <div className="space-y-6">
          {connectionMode === 'live-host' && (
            <LiveOpsDaemonsPanel
              mode="power"
              connectionMode={connectionMode}
              authToken={adminToken}
              onRequireAuth={onRequireAuth}
            />
          )}
          <PowerSpindownUpsPanel
            connectionMode={connectionMode}
            adminToken={adminToken}
            onRequireAuth={() => onRequireAuth?.()}
            onNotify={onNotify}
          />
          <SmartEnergyWolPanel
            liveConnected={connectionMode === 'live-host'}
            liveAuthToken={adminToken}
            onAddLog={(_t, _s, msg) => onNotify(msg)}
          />
          <PowerManagementPanel
            state={state}
            connectionMode={connectionMode}
            adminToken={adminToken}
            onUpdatePowerManagement={(cfg) => onUpdatePowerManagement?.(cfg)}
            onRequireAuth={() => onRequireAuth?.()}
            onNotify={onNotify}
          />
        </div>
      )}

      {/* TAB 6: ENERGIE- & RUHEZEITPLAN (RTCWAKE + BACKUP/SCRUB/SMB-SCHUTZ) */}
      {tab === 'power-schedule' && (
        <PowerSchedulePanel
          state={state}
          connectionMode={connectionMode}
          adminToken={adminToken}
          onUpdatePowerSchedule={(cfg) => onUpdatePowerSchedule?.(cfg)}
          onRequireAuth={() => onRequireAuth?.()}
          onNotify={onNotify}
        />
      )}

      {/* TAB 6B: LÜFTER-, GERÄUSCH- & ENERGIEPROFIL-ASSISTENT */}
      {tab === 'energy-profile' && (
        <div className="space-y-6">
          <PwmFanControlPanel
            connectionMode={connectionMode}
            adminToken={adminToken}
            onRequireAuth={() => onRequireAuth?.()}
            onNotify={onNotify}
          />
          <EnergyProfilePanel
            connectionMode={connectionMode}
            adminToken={adminToken}
            onRequireAuth={() => onRequireAuth?.()}
            onNotify={onNotify}
          />
        </div>
      )}

      {/* TAB 7B: LANGZEIT-KAPAZITÄTSPROGNOSE, STROMKOSTEN-KOMPASS & GESUNDHEITSBERICHT */}
      {tab === 'health-report' && (
        <div className="space-y-6">
          <CapacityEnergyForecastPanel
            connectionMode={connectionMode}
            adminToken={adminToken}
            onRequireAuth={() => onRequireAuth?.()}
            onNotify={onNotify}
          />
          <HealthReportPanel
            state={state}
            connectionMode={connectionMode}
            adminToken={adminToken}
            onRequireAuth={() => onRequireAuth?.()}
            onNotify={onNotify}
          />
        </div>
      )}

      {/* TAB 7: PUSH-BENACHRICHTIGUNGEN AUFS HANDY & NATIVE PWA WEB-PUSH */}
      {tab === 'push' && (
        <div className="space-y-6">
          <WebPushLivePanel
            connectionMode={connectionMode}
            adminToken={adminToken}
            onRequireAuth={() => onRequireAuth?.()}
            onNotify={onNotify}
          />
          <PushNotificationsPanel
            state={state}
            connectionMode={connectionMode}
            adminToken={adminToken}
            onUpdatePushNotifications={(cfg) => onUpdatePushNotifications?.(cfg)}
            onRequireAuth={() => onRequireAuth?.()}
            onNotify={onNotify}
          />
        </div>
      )}

      {/* TAB 8: DRIVE-LED-LOCATOR, SES-ENCLOSURE & REDFISH/BMC-KONSOLE */}
      {tab === 'enclosure-bmc' && (
        <EnclosureLedBmcPanel
          state={state}
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={() => onRequireAuth?.()}
          onNotify={onNotify}
        />
      )}

      {/* TAB 9: MULTI-NAS FLOTTENVERWALTUNG, REMOTE-STEUERUNG, ZFS-REPLIKATION & CMS */}
      {tab === 'cms' && (
        <div className="space-y-6">
          <MultiNasFleetPanel
            connectionMode={connectionMode}
            adminToken={adminToken}
            hostname={state.hostname}
            onRequireAuth={() => onRequireAuth?.()}
            onNotify={onNotify}
          />
          <FleetControlReplicationPanel
            connectionMode={connectionMode}
            adminToken={adminToken}
            onRequireAuth={() => onRequireAuth?.()}
            onNotify={onNotify}
          />
          <MultiNasCmsPanel
            connectionMode={connectionMode}
            adminToken={adminToken}
            onRequireAuth={() => onRequireAuth?.()}
            onNotify={onNotify}
          />
        </div>
      )}

      {/* TAB 10: KONSOLIDIERTE AUTOMATISIERUNG — WENN-DANN-REGELN, SYSTEMD-TIMER & SKRIPTE */}
      {tab === 'automation-studio' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-[#111111] rounded-lg w-fit">
            <button
              type="button"
              onClick={() => setAutomationSubMode('event-timers')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                automationSubMode === 'event-timers'
                  ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-white shadow-xs font-semibold'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Wenn-Dann-Regeln &amp; Systemd-Timer
            </button>
            <button
              type="button"
              onClick={() => setAutomationSubMode('scripts')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                automationSubMode === 'scripts'
                  ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-white shadow-xs font-semibold'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Automations-Studio &amp; Skripte
            </button>
          </div>
          {automationSubMode === 'event-timers' ? (
            <LiveSystemdTimerSchedulerPanel
              isLiveMode={connectionMode === 'live-host'}
              liveAuthToken={adminToken ?? null}
              onLog={onNotify}
            />
          ) : (
            <AutomationStudioPanel token={adminToken} onNotify={onNotify} />
          )}
        </div>
      )}

      {/* TAB 11: ZENTRALER SYSLOG-SERVER & NETZWERK-LOG-ARCHIV */}
      {tab === 'syslog-server' && (
        <SyslogServerPanel
          token={adminToken}
          connectionMode={connectionMode}
          onNotify={onNotify}
          onRequireAuth={() => onRequireAuth?.()}
        />
      )}
    </div>
  );
};
