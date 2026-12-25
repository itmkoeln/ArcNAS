import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Cpu,
  HardDrive,
  Lightbulb,
  Power,
  RefreshCw,
  RotateCcw,
  ScrollText,
  Server,
  Settings,
  Sparkles,
  Terminal,
  Thermometer,
} from 'lucide-react';
import { EnclosureBaySlot, EnclosureBmcStatus, NasState } from '../../types/nas';
import {
  fetchLiveEnclosureBmcStatus,
  LiveConnectionMode,
  runLiveRedfishAction,
  setLiveDriveLed,
} from '../../utils/liveHostClient';
import { DsmQnapWizard, WizardSummaryGrid } from '../DsmQnapWizard';

interface EnclosureLedBmcPanelProps {
  state: NasState;
  connectionMode?: LiveConnectionMode;
  adminToken?: string | null;
  onRequireAuth?: () => void;
  onNotify: (msg: string) => void;
  initialViewMode?: 'guided' | 'expert';
}

const EXPERT_CHECKLIST_ITEMS = [
  'Vor jedem Hot-Swap-Laufwerkstausch Seriennummer (lsblk -o NAME,SERIAL) und blinkende Locate-LED am Schacht physisch abgleichen.',
  'Redfish/IPMI-BMC ausschließlich in einem getrennten Management-VLAN betreiben — niemals direkt ins Internet exponieren.',
  'TLS-Zertifikatsprüfung für das BMC aktivieren oder das lokale CA-Zertifikat hinterlegen, um MitM bei Power-Befehlen zu verhindern.',
  'BMC System Event Log (SEL) nach Strom- oder Lüfterereignissen regelmäßig auslesen und als Nachweis dokumentieren.',
  'Für SAS-Expander-Backplanes ledmon und sg3_utils installieren, damit Locate- und Fault-Signale über SES-2 direkt durchgereicht werden.',
];

const EXPERT_CLI_COMMANDS = [
  {
    id: 'ledctl-locate',
    label: 'Laufwerks-Schacht per Locate-LED blinken lassen',
    cmd: 'sudo ledctl locate=/dev/sda',
  },
  {
    id: 'sg-ses',
    label: 'SAS-SES Backplane-Status & Slot-Elemente prüfen',
    cmd: 'sudo sg_ses --page=2 /dev/sg0',
  },
  {
    id: 'ipmitool-sdr',
    label: 'IPMI-Sensoren (Lüfter, Netzteil, Temp) & SEL abrufen',
    cmd: 'sudo ipmitool sdr elist && sudo ipmitool sel list last 10',
  },
  {
    id: 'lsscsi-slots',
    label: 'SCSI/SAS-Adressierung & WWN-Seriennummern zuordnen',
    cmd: 'lsscsi -g -w && lsblk -d -o NAME,MODEL,SERIAL,TRAN',
  },
];

export const EnclosureLedBmcPanel: React.FC<EnclosureLedBmcPanelProps> = ({
  state,
  connectionMode = 'preview',
  adminToken = null,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const [viewMode, setViewMode] = useState<'guided' | 'expert'>(initialViewMode);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [status, setStatus] = useState<EnclosureBmcStatus | null>(null);
  const [previewLedMap, setPreviewLedMap] = useState<Record<string, EnclosureBaySlot['ledState']>>({});
  const [previewBmc, setPreviewBmc] = useState({
    enabled: false,
    endpointUrl: 'https://10.11.0.250/redfish/v1',
    username: 'admin',
    hasPassword: false,
    verifyTls: true,
    lastPowerState: 'On' as 'On' | 'Off' | 'Unknown',
    chassisIdentifyLed: 'Off' as 'Off' | 'Lit' | 'Blinking',
    bmcFirmware: 'Redfish v1.15 / IPMI 2.0',
    systemModel: 'ArctisOS Rack Appliance',
    selEntries: [
      { id: 'sel-1', timestamp: new Date().toISOString(), severity: 'OK' as const, message: 'System Event Log sauber — PSU1 & PSU2 redundant aktiv.' },
    ],
  });
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [showBmcWizard, setShowBmcWizard] = useState(false);
  const [step, setStep] = useState(0);

  // Redfish Wizard state
  const [bmcUrl, setBmcUrl] = useState('https://10.11.0.250/redfish/v1');
  const [bmcUser, setBmcUser] = useState('admin');
  const [bmcPassword, setBmcPassword] = useState('');
  const [verifyTls, setVerifyTls] = useState(true);

  const loadStatus = useCallback(async () => {
    if (connectionMode !== 'live-host') return;
    setLoading(true);
    try {
      const res = await fetchLiveEnclosureBmcStatus(adminToken);
      setStatus(res);
      if (res.bmc?.endpointUrl) setBmcUrl(res.bmc.endpointUrl);
      if (res.bmc?.username) setBmcUser(res.bmc.username);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth?.();
    } finally {
      setLoading(false);
    }
  }, [adminToken, connectionMode, onRequireAuth]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const bays: EnclosureBaySlot[] = useMemo(
    () =>
      connectionMode === 'live-host'
        ? status?.bays || []
        : state.disks.map((d, idx) => ({
            slot: idx + 1,
            enclosureId: 'ENC-0',
            devicePath: d.devicePath,
            model: d.model,
            serial: d.serial,
            sizeGb: d.capacityGb,
            tempC: d.temperatureC,
            smartHealth: d.healthStatus === 'PASSED' ? 'PASSED' : d.healthStatus === 'WARNUNG' ? 'WARN' : 'FAILED',
            ledState: previewLedMap[d.devicePath] || 'normal',
          })),
    [connectionMode, status, state.disks, previewLedMap]
  );

  const bmc = connectionMode === 'live-host' && status ? status.bmc : previewBmc;

  const activeLedCount = useMemo(
    () => bays.filter((b) => b.ledState === 'locate' || b.ledState === 'fault').length,
    [bays]
  );
  const hottestBay = useMemo(() => {
    if (bays.length === 0) return null;
    return bays.reduce((max, cur) => ((cur.tempC ?? 0) > (max.tempC ?? 0) ? cur : max), bays[0]);
  }, [bays]);

  const handleCopyCli = (id: string, cmd: string) => {
    navigator.clipboard?.writeText(cmd);
    setCopiedId(id);
    onNotify('CLI-Befehl in die Zwischenablage kopiert.');
    window.setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1800);
  };

  const handleSetLed = async (devicePath: string, ledState: EnclosureBaySlot['ledState']) => {
    if (connectionMode !== 'live-host') {
      setPreviewLedMap((prev) => ({ ...prev, [devicePath]: ledState }));
      onNotify(`Laufwerks-LED für ${devicePath} auf "${ledState}" gesetzt (Vorschau).`);
      return;
    }
    setBusyKey(devicePath);
    try {
      const res = await setLiveDriveLed(adminToken, { devicePath, ledState });
      onNotify(res.message);
      await loadStatus();
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth?.();
      else onNotify(err instanceof Error ? err.message : 'LED-Steuerung fehlgeschlagen.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleClearAllLeds = async () => {
    const activeBays = bays.filter((b) => b.devicePath && b.ledState !== 'normal');
    if (activeBays.length === 0) {
      onNotify('Alle Schacht-LEDs befinden sich bereits im Normalzustand.');
      return;
    }
    if (connectionMode !== 'live-host') {
      setPreviewLedMap({});
      onNotify(`${activeBays.length} Locate-/Fault-LED(s) zurückgesetzt (Vorschau).`);
      return;
    }
    setBusyKey('clear-leds');
    try {
      for (const bay of activeBays) {
        if (bay.devicePath) {
          await setLiveDriveLed(adminToken, { devicePath: bay.devicePath, ledState: 'normal' });
        }
      }
      onNotify(`${activeBays.length} Schacht-LED(s) auf Normalbetrieb zurückgesetzt.`);
      await loadStatus();
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth?.();
      else onNotify(err instanceof Error ? err.message : 'Zurücksetzen der LEDs fehlgeschlagen.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleRedfishAction = async (payload: Record<string, unknown>, key = 'redfish') => {
    if (connectionMode !== 'live-host') {
      const act = String(payload.action);
      if (act === 'save-config') {
        setPreviewBmc((p) => ({
          ...p,
          enabled: true,
          endpointUrl: String(payload.endpointUrl),
          username: String(payload.username),
          hasPassword: Boolean(payload.password || p.hasPassword),
          verifyTls: Boolean(payload.verifyTls),
        }));
        setShowBmcWizard(false);
        setBmcPassword('');
      } else if (act === 'chassis-identify') {
        setPreviewBmc((p) => ({ ...p, chassisIdentifyLed: p.chassisIdentifyLed === 'Blinking' ? 'Off' : 'Blinking' }));
      } else if (act === 'read-sel') {
        setPreviewBmc((p) => ({
          ...p,
          selEntries: [
            { id: `sel-${Date.now()}`, timestamp: new Date().toISOString(), severity: 'OK', message: 'SEL aktualisiert: Keine kritischen Spannungs- oder Lüfterfehler.' },
            ...p.selEntries.slice(0, 5),
          ],
        }));
      }
      onNotify(`Redfish/BMC Aktion "${act}" ausgeführt.`);
      return;
    }
    setBusyKey(key);
    try {
      const res = await runLiveRedfishAction(adminToken, payload);
      onNotify(res.message);
      if (payload.action === 'save-config') {
        setShowBmcWizard(false);
        setBmcPassword('');
      }
      await loadStatus();
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth?.();
      else onNotify(err instanceof Error ? err.message : 'Redfish/BMC-Aktion fehlgeschlagen.');
    } finally {
      setBusyKey(null);
    }
  };

  const bmcSteps = [
    {
      id: 'url',
      title: 'Redfish / BMC Endpunkt',
      description: 'iLO, iDRAC, Supermicro IPMI',
      canProceed: /^https?:\/\//i.test(bmcUrl.trim()),
      content: (
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              BMC Redfish-URL (LAN/Management-VLAN)
            </label>
            <input
              type="text"
              value={bmcUrl}
              onChange={(e) => setBmcUrl(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#111] text-slate-900 dark:text-slate-100"
              placeholder="https://10.11.0.250/redfish/v1"
            />
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
            <input type="checkbox" checked={verifyTls} onChange={(e) => setVerifyTls(e.target.checked)} />
            TLS-Zertifikat des BMC streng prüfen
          </label>
        </div>
      ),
    },
    {
      id: 'creds',
      title: 'Zugangsdaten',
      description: '0600 geschützt auf Host',
      canProceed: Boolean(bmcUser.trim()),
      content: (
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">BMC Benutzername</label>
            <input
              type="text"
              value={bmcUser}
              onChange={(e) => setBmcUser(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#111] text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              BMC Passwort (wird nie im Klartext an die WebUI zurückgegeben)
            </label>
            <input
              type="password"
              value={bmcPassword}
              onChange={(e) => setBmcPassword(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#111] text-slate-900 dark:text-slate-100"
              placeholder="••••••••"
            />
          </div>
        </div>
      ),
    },
    {
      id: 'summary',
      title: 'Zusammenfassung',
      description: 'Out-of-Band Verbindung speichern',
      canProceed: true,
      content: (
        <WizardSummaryGrid
          items={[
            { label: 'Redfish-URL', value: bmcUrl, mono: true },
            { label: 'Benutzer', value: bmcUser, mono: true },
            { label: 'Passwort', value: bmcPassword ? 'Neu gesetzt (0600)' : bmc.hasPassword ? 'Bereits hinterlegt' : 'Nicht gesetzt' },
            { label: 'TLS-Verifikation', value: verifyTls ? 'Aktiv' : 'Selbstsigniert zulassen' },
          ]}
        />
      ),
    },
  ];

  return (
    <div className="space-y-5">
      {/* Header + Dual-View Switcher */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Lightbulb className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
            Drive-LED-Locator, SES-Enclosure &amp; Redfish/BMC-Studio
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Festplatten-Schächte per Locate-/Fault-LED eindeutig orten, SAS-SES-Backplanes prüfen und Server-Power &amp; SEL über Redfish/IPMI steuern.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#050505] p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('guided')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                viewMode === 'guided'
                  ? 'bg-white dark:bg-[#171717] text-slate-900 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
              Geführter Assistent
            </button>
            <button
              type="button"
              onClick={() => setViewMode('expert')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                viewMode === 'expert'
                  ? 'bg-white dark:bg-[#171717] text-slate-900 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Terminal className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
              Experten-Checkliste
            </button>
          </div>

          <button
            type="button"
            onClick={loadStatus}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Hardware-Scan
          </button>
          <button
            type="button"
            onClick={() => {
              setStep(0);
              setShowBmcWizard(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#0067C0] hover:bg-[#00549e] text-white"
          >
            <Settings className="w-3.5 h-3.5" />
            Redfish/BMC einrichten
          </button>
        </div>
      </div>

      {/* 4-Card Flat Hardware/BMC KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 dark:border-white/[0.09] rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-white/[0.08] bg-white dark:bg-[#0A0A0A]">
        <div className="p-3.5">
          <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-between">
            <span>Erkannte Schächte</span>
            <HardDrive className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
          </div>
          <div className="mt-1 text-xl font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
            {bays.length} Bays
          </div>
          <div className="mt-0.5 text-[11px] font-mono text-slate-500 dark:text-slate-400">
            ledctl {status ? (status.tools.ledctl ? 'bereit' : 'optional') : 'bereit'} · sg_ses {status ? (status.tools.sgSes ? 'bereit' : 'optional') : 'bereit'}
          </div>
        </div>
        <div className="p-3.5">
          <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-between">
            <span>Aktive Locate-/Fault-LEDs</span>
            <Lightbulb className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
          </div>
          <div className="mt-1 text-xl font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
            {activeLedCount}
          </div>
          <div className="mt-0.5 text-[11px] font-mono text-slate-500 dark:text-slate-400">
            Chassis-LED: {bmc.chassisIdentifyLed}
          </div>
        </div>
        <div className="p-3.5">
          <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-between">
            <span>Wärmstes Laufwerk</span>
            <Thermometer className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
          </div>
          <div className="mt-1 text-xl font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
            {hottestBay ? `${hottestBay.tempC} °C` : '—'}
          </div>
          <div className="mt-0.5 text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
            {hottestBay ? `Bay ${String(hottestBay.slot).padStart(2, '0')} · ${hottestBay.devicePath}` : 'Keine Laufwerke'}
          </div>
        </div>
        <div className="p-3.5">
          <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-between">
            <span>Redfish / IPMI Power</span>
            <Server className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="mt-1 text-xl font-mono font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
            {bmc.lastPowerState}
          </div>
          <div className="mt-0.5 text-[11px] font-mono text-slate-500 dark:text-slate-400">
            SEL-Einträge: {(bmc.selEntries || []).length}
          </div>
        </div>
      </div>

      {viewMode === 'expert' ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-xl border border-slate-200 dark:border-white/[0.09] bg-white dark:bg-[#0A0A0A] p-5 space-y-3">
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <ClipboardCheck className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              Experten-Checkliste: Enclosure, LEDs &amp; IPMI/Redfish
            </div>
            <ul className="space-y-2.5 text-xs text-slate-700 dark:text-slate-300">
              {EXPERT_CHECKLIST_ITEMS.map((item, idx) => (
                <li key={idx} className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-white/[0.09] bg-white dark:bg-[#0A0A0A] p-5 space-y-3">
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Terminal className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              Arch Linux CLI-Referenz (`ledctl`, `sg_ses`, `ipmitool`, `lsscsi`)
            </div>
            <div className="space-y-2.5">
              {EXPERT_CLI_COMMANDS.map((entry) => (
                <div
                  key={entry.id}
                  className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#050505] space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-slate-700 dark:text-slate-300">{entry.label}</span>
                    <button
                      type="button"
                      onClick={() => handleCopyCli(entry.id, entry.cmd)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-200 dark:border-white/15 text-[11px] text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-white/10"
                    >
                      {copiedId === entry.id ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                      {copiedId === entry.id ? 'Kopiert' : 'Kopieren'}
                    </button>
                  </div>
                  <code className="block text-[11px] font-mono text-slate-900 dark:text-slate-100 break-all">
                    {entry.cmd}
                  </code>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* 1-Klick Hardware & LED Schnellprofile */}
          <div className="rounded-xl border border-slate-200 dark:border-white/[0.09] bg-white dark:bg-[#0A0A0A] p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs">
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                1-Klick Bay-Diagnose &amp; BMC-Schnellaktionen
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Häufige Wartungsschritte direkt auslösen, ohne einzelne Schachtbefehle zu suchen.
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={!hottestBay?.devicePath || busyKey !== null}
                onClick={() => hottestBay?.devicePath && void handleSetLed(hottestBay.devicePath, 'locate')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/15 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.05] disabled:opacity-40"
              >
                <Thermometer className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                Wärmste Disk orten
              </button>
              <button
                type="button"
                disabled={busyKey !== null}
                onClick={() => void handleClearAllLeds()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/15 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.05] disabled:opacity-40"
              >
                <Lightbulb className="w-3.5 h-3.5" />
                Alle Locate-LEDs aus
              </button>
              <button
                type="button"
                disabled={busyKey !== null}
                onClick={() => void handleRedfishAction({ action: 'read-sel' }, 'sel')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/15 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.05] disabled:opacity-40"
              >
                <ScrollText className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                BMC SEL prüfen
              </button>
            </div>
          </div>

          {/* Bay Grid / Drive LED Locator */}
          <div className="rounded-xl border border-slate-200 dark:border-white/[0.09] bg-white dark:bg-[#0A0A0A] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <HardDrive className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                Laufwerksschächte &amp; LED-Locator ({bays.length} Bays)
              </div>
              <div className="text-[11px] font-mono text-slate-500">
                ledctl: {status ? (status.tools.ledctl ? 'bereit' : 'optional') : 'bereit'} · sg_ses: {status ? (status.tools.sgSes ? 'bereit' : 'optional') : 'bereit'}
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {bays.map((bay) => {
                const dev = bay.devicePath || '';
                const isLocate = bay.ledState === 'locate';
                const isFault = bay.ledState === 'fault';
                return (
                  <div
                    key={`${bay.enclosureId}-${bay.slot}`}
                    className={`p-3 rounded-lg border transition-colors ${
                      isLocate
                        ? 'border-sky-500 bg-sky-500/10'
                        : isFault
                        ? 'border-rose-500 bg-rose-500/10'
                        : 'border-slate-200 dark:border-white/10 bg-slate-50/50 dark:bg-white/[0.02]'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-[11px] font-mono font-bold text-slate-900 dark:text-slate-100">
                        BAY {String(bay.slot).padStart(2, '0')}
                      </span>
                      <span
                        className={`text-[10px] font-mono font-semibold uppercase ${
                          isLocate
                            ? 'text-sky-600 dark:text-sky-400'
                            : isFault
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {isLocate ? 'LOCATE AKTIV' : isFault ? 'FAULT' : 'OK'}
                      </span>
                    </div>
                    <div className="text-xs font-mono font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {dev || 'Leer'}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">{bay.model}</div>
                    <div className="text-[10px] font-mono tabular-nums text-slate-500 mt-1">
                      {bay.sizeGb} GB · {bay.tempC} °C · {bay.smartHealth}
                    </div>
                    {dev && (
                      <div className="flex items-center gap-1.5 mt-2.5">
                        <button
                          type="button"
                          disabled={busyKey === dev}
                          onClick={() => handleSetLed(dev, isLocate ? 'normal' : 'locate')}
                          className={`flex-1 py-1 text-[11px] font-semibold rounded border ${
                            isLocate
                              ? 'bg-sky-600 text-white border-sky-600'
                              : 'border-slate-300 dark:border-white/15 text-slate-700 dark:text-slate-300 hover:bg-sky-500/10'
                          }`}
                        >
                          {isLocate ? 'Stopp' : 'Blinken'}
                        </button>
                        <button
                          type="button"
                          disabled={busyKey === dev}
                          onClick={() => handleSetLed(dev, isFault ? 'normal' : 'fault')}
                          className={`px-2 py-1 text-[11px] font-medium rounded border ${
                            isFault
                              ? 'bg-rose-600 text-white border-rose-600'
                              : 'border-slate-300 dark:border-white/15 text-slate-600 dark:text-slate-400 hover:bg-rose-500/10'
                          }`}
                          title="Defekt-LED markieren"
                        >
                          <AlertTriangle className="w-3 h-3" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Redfish / BMC Out-of-Band Console */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-xl border border-slate-200 dark:border-white/[0.09] bg-white dark:bg-[#0A0A0A] p-4 space-y-4">
              <div className="flex items-center justify-between">
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Server className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                  Redfish / IPMI BMC-Steuerung
                </div>
                <span className="text-[11px] font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                  Power: {bmc.lastPowerState}
                </span>
              </div>
              <div className="text-xs font-mono text-slate-600 dark:text-slate-400 space-y-1">
                <div>Endpunkt: {bmc.endpointUrl || 'Noch nicht konfiguriert'}</div>
                <div>Firmware: {bmc.bmcFirmware} · Chassis-LED: {bmc.chassisIdentifyLed}</div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busyKey === 'identify'}
                  onClick={() => handleRedfishAction({ action: 'chassis-identify' }, 'identify')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-sky-500/40 text-sky-700 dark:text-sky-300 hover:bg-sky-500/10"
                >
                  <Lightbulb className="w-3.5 h-3.5" />
                  Chassis-Identify ({bmc.chassisIdentifyLed})
                </button>
                <button
                  type="button"
                  disabled={busyKey === 'restart'}
                  onClick={() => handleRedfishAction({ action: 'GracefulRestart' }, 'restart')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-amber-500/40 text-amber-700 dark:text-amber-300 hover:bg-amber-500/10"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Graceful Restart
                </button>
                <button
                  type="button"
                  disabled={busyKey === 'poweron'}
                  onClick={() => handleRedfishAction({ action: 'PowerOn' }, 'poweron')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10"
                >
                  <Power className="w-3.5 h-3.5" />
                  Power On
                </button>
              </div>
            </div>

            {/* SEL Event Log */}
            <div className="rounded-xl border border-slate-200 dark:border-white/[0.09] bg-white dark:bg-[#0A0A0A] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <ScrollText className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                  BMC System Event Log (SEL)
                </div>
                <button
                  type="button"
                  disabled={busyKey === 'sel'}
                  onClick={() => handleRedfishAction({ action: 'read-sel' }, 'sel')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-lg border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300"
                >
                  <RefreshCw className="w-3 h-3" /> SEL abrufen
                </button>
              </div>
              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                {(bmc.selEntries || []).length === 0 ? (
                  <div className="text-xs text-slate-500">Keine SEL-Einträge geladen. Klicke auf „SEL abrufen“.</div>
                ) : (
                  bmc.selEntries.map((entry) => (
                    <div
                      key={entry.id}
                      className="px-2.5 py-1.5 rounded bg-slate-50 dark:bg-white/[0.03] text-[11px] flex items-center justify-between gap-2"
                    >
                      <span className="font-mono text-slate-700 dark:text-slate-300 truncate">{entry.message}</span>
                      <span
                        className={`text-[10px] font-mono font-semibold shrink-0 ${
                          entry.severity === 'Critical'
                            ? 'text-rose-600 dark:text-rose-400'
                            : entry.severity === 'Warning'
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {entry.severity}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </>
      )}

      {showBmcWizard && (
        <DsmQnapWizard
          variant="modal"
          title="Redfish / BMC Einrichtungs-Assistent"
          subtitle="Out-of-Band Server-Management (iLO / iDRAC / IPMI)"
          icon={<Cpu className="w-4 h-4" />}
          steps={bmcSteps}
          currentStep={step}
          onStepChange={setStep}
          onCancel={() => setShowBmcWizard(false)}
          onFinish={() =>
            handleRedfishAction(
              { action: 'save-config', endpointUrl: bmcUrl, username: bmcUser, password: bmcPassword, verifyTls },
              'save-bmc'
            )
          }
          finishLabel="BMC verbinden"
          isSubmitting={busyKey === 'save-bmc'}
        />
      )}
    </div>
  );
};
