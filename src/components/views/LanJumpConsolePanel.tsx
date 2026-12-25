import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Cable,
  CheckCircle2,
  Monitor,
  Plus,
  RefreshCw,
  ShieldCheck,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import {
  JumpConsoleProtocol,
  JumpConsoleSessionLog,
  JumpConsoleStatus,
  JumpConsoleTarget,
} from '../../types/nas';
import {
  fetchLiveJumpConsoleStatus,
  LiveConnectionMode,
  runLiveJumpConsoleAction,
} from '../../utils/liveHostClient';
import { DsmQnapWizard, WizardSummaryGrid } from '../DsmQnapWizard';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface LanJumpConsolePanelProps {
  token: string | null;
  connectionMode?: LiveConnectionMode;
  onNotify: (msg: string) => void;
  onRequireAuth?: () => void;
  initialViewMode?: DualViewMode;
}

const PROTOCOL_META: Record<
  JumpConsoleProtocol,
  { label: string; defaultPort: number; desc: string }
> = {
  ssh: { label: 'SSH Terminal', defaultPort: 22, desc: 'Linux-Server, Switches, Proxmox, Router' },
  vnc: { label: 'VNC Bildschirm (RFB)', defaultPort: 5900, desc: 'KVM-VMs, Raspberry Pi, Desktop-Konsolen' },
  rdp: { label: 'RDP Remote-Desktop', defaultPort: 3389, desc: 'Windows Server & Arbeitsstationen im LAN' },
  serial: { label: 'Serielle Konsole (RS-232/USB)', defaultPort: 0, desc: 'Managed Switches, Firewalls & Headless-Hardware' },
};

export const LanJumpConsolePanel: React.FC<LanJumpConsolePanelProps> = ({
  token,
  connectionMode = 'preview',
  onNotify,
  onRequireAuth,
  initialViewMode = 'guided',
}) => {
  const [dualViewMode, setDualViewMode] = useState<DualViewMode>(initialViewMode);
  const [status, setStatus] = useState<JumpConsoleStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Active Console Drawer
  const [activeSession, setActiveSession] = useState<{
    target: JumpConsoleTarget;
    session: JumpConsoleSessionLog;
    ticket: string;
    banner: string;
    reachable: boolean;
  } | null>(null);

  // 3-Step Target Wizard
  const [showWizard, setShowWizard] = useState(false);
  const [wizStep, setWizStep] = useState(0);
  const [wProtocol, setWProtocol] = useState<JumpConsoleProtocol>('ssh');
  const [wName, setWName] = useState('Proxmox Node 01');
  const [wHost, setWHost] = useState('10.11.0.20');
  const [wPort, setWPort] = useState(22);
  const [wUsername, setWUsername] = useState('root');
  const [wSerialDevice, setWSerialDevice] = useState('/dev/ttyUSB0');
  const [wBaudRate, setWBaudRate] = useState(115200);
  const [wRequire2fa, setWRequire2fa] = useState(true);
  const [wTagsText, setWTagsText] = useState('Core, Hypervisor');

  const loadStatus = useCallback(async () => {
    if (connectionMode !== 'live-host') return;
    setLoading(true);
    setError(null);
    try {
      const data = await fetchLiveJumpConsoleStatus(token);
      setStatus(data);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
      } else {
        setError(err instanceof Error ? err.message : 'LAN-Sprungbrett konnte nicht geladen werden.');
      }
    } finally {
      setLoading(false);
    }
  }, [connectionMode, token, onRequireAuth]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const handleAddTarget = async () => {
    const tags = wTagsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (connectionMode !== 'live-host') {
      onNotify(`Sprungbrett-Ziel „${wName}“ gespeichert (Vorschau-Modus).`);
      setShowWizard(false);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await runLiveJumpConsoleAction(token, {
        action: 'add-target',
        name: wName,
        protocol: wProtocol,
        host: wHost,
        port: wPort,
        username: wUsername,
        serialDevice: wSerialDevice,
        baudRate: wBaudRate,
        require2fa: wRequire2fa,
        tags,
      });
      await loadStatus();
      onNotify(res.message);
      setShowWizard(false);
      setWizStep(0);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
      } else {
        setError(err instanceof Error ? err.message : 'Ziel konnte nicht gespeichert werden.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleProbe = async (target: JumpConsoleTarget) => {
    if (connectionMode !== 'live-host') {
      onNotify(`Erreichbarkeit von ${target.name} geprüft (Vorschau-Modus).`);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await runLiveJumpConsoleAction(token, { action: 'probe-target', id: target.id });
      await loadStatus();
      onNotify(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verbindungstest fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  };

  const handleOpenSession = async (target: JumpConsoleTarget) => {
    if (connectionMode !== 'live-host') {
      onNotify(`Sitzung zu ${target.name} geöffnet (Vorschau-Modus).`);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await runLiveJumpConsoleAction(token, { action: 'open-session', id: target.id });
      await loadStatus();
      if (res.session) {
        setActiveSession({
          target,
          session: res.session,
          ticket: res.ticket || '',
          banner: res.banner || '',
          reachable: Boolean(res.reachable),
        });
      }
      onNotify(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sitzung konnte nicht gestartet werden.');
    } finally {
      setBusy(false);
    }
  };

  const handleCloseSession = async () => {
    if (!activeSession) return;
    if (connectionMode === 'live-host') {
      try {
        await runLiveJumpConsoleAction(token, {
          action: 'close-session',
          id: activeSession.target.id,
          sessionId: activeSession.session.id,
        });
        await loadStatus();
      } catch {
        // ignore close errors
      }
    }
    setActiveSession(null);
    onNotify('Sprungbrett-Sitzung geschlossen und protokolliert.');
  };

  const handleRemoveTarget = async (id: string) => {
    if (connectionMode !== 'live-host') return;
    setBusy(true);
    try {
      const res = await runLiveJumpConsoleAction(token, { action: 'remove-target', id });
      await loadStatus();
      onNotify(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ziel konnte nicht entfernt werden.');
    } finally {
      setBusy(false);
    }
  };

  const targets = status?.targets || [];
  const sessions = status?.sessions || [];

  const protected2faCount = targets.filter((t) => t.require2fa).length;

  return (
    <div className="space-y-5">
      <DualViewStudioBanner
        title="LAN-Jump-Konsole & 2FA-Bastion Studio"
        subtitle="Zentrales Browser-Sprungbrett für SSH-, VNC-, RDP- und serielle Konsolen im privaten LAN mit 2FA-Pflicht und Sitzungs-Audit."
        versionTag="v3.5.0 Arktika Paruo"
        mode={dualViewMode}
        onModeChange={setDualViewMode}
        onNotify={onNotify}
        reportFilename="arctisos-jump-console-audit-v3.5.0.txt"
        buildReportText={() =>
          [
            'ArctisOS NAS v3.5.0 (Arktika Paruo) — LAN-Jump-Konsole Sicherheitsbericht',
            `Registrierte Ziele: ${targets.length} (davon 2FA-geschützt: ${protected2faCount})`,
            `Protokollierte Sitzungen: ${sessions.length}`,
            `Ziele: ${targets.map((t) => `${t.name} (${t.protocol}://${t.host}:${t.port}, 2FA=${t.require2fa})`).join('; ') || 'keine'}`,
          ].join('\n')
        }
        kpis={[
          {
            label: 'Bastion-Ziele',
            value: `${targets.length}`,
            sublabel: `${protected2faCount} mit 2FA-Pflicht`,
            tone: 'ok',
          },
          {
            label: 'Audit-Sitzungen',
            value: `${sessions.length}`,
            sublabel: 'Vollständig protokolliert',
          },
          {
            label: 'Protokolle',
            value: 'SSH · VNC · RDP',
            sublabel: 'Inkl. RS-232 / USB-Serial',
          },
          {
            label: 'Aktive Konsole',
            value: activeSession ? activeSession.target.name : 'Bereit',
            sublabel: activeSession ? activeSession.target.protocol.toUpperCase() : 'Kein offener Tunnel',
          },
        ]}
        templates={[
          {
            id: 'jump-tpl-proxmox',
            title: '2FA SSH-Host (Proxmox / Linux)',
            description: 'Öffnet den Assistenten vorkonfiguriert für SSH Port 22 mit verpflichtender 2FA-Prüfung.',
            actionLabel: 'SSH-Ziel anlegen',
            onApply: () => {
              setWProtocol('ssh');
              setWName('Proxmox / Linux Host');
              setWPort(22);
              setWRequire2fa(true);
              setWizStep(0);
              setShowWizard(true);
              onNotify('SSH-Bastion-Vorlage mit 2FA-Pflicht geöffnet.');
            },
          },
          {
            id: 'jump-tpl-serial',
            title: 'Serielle Switch-/Firewall-Konsole',
            description: 'Bereitet /dev/ttyUSB0 (115200 Baud) für Out-of-Band-Wartung von Switches vor.',
            actionLabel: 'Serial-Ziel anlegen',
            onApply: () => {
              setWProtocol('serial');
              setWName('Core-Switch Serial');
              setWSerialDevice('/dev/ttyUSB0');
              setWBaudRate(115200);
              setWRequire2fa(true);
              setWizStep(0);
              setShowWizard(true);
              onNotify('Out-of-Band Serial-Konsolen-Vorlage (115200 Baud) geladen.');
            },
          },
          {
            id: 'jump-tpl-rdp',
            title: 'LAN Windows-Workstation (RDP)',
            description: 'Konfiguriert ein RDP-Sprungziel ohne direkte Port-Freigabe ins Internet.',
            actionLabel: 'RDP-Ziel anlegen',
            onApply: () => {
              setWProtocol('rdp');
              setWName('Studio-Workstation');
              setWPort(3389);
              setWRequire2fa(true);
              setWizStep(0);
              setShowWizard(true);
              onNotify('2FA-geschützte RDP-Vorlage geladen.');
            },
          },
        ]}
        expertChecks={[
          {
            id: 'jump-chk-proxyjump',
            title: 'SSH ProxyJump über das NAS lokal testen',
            description: 'Prüft schlüsselbasiertes Weiterleiten ohne Agent-Forwarding-Risiko.',
            command: `ssh -J admin@arctisos-nas ${wUsername}@${wHost} -p ${wPort}`,
          },
          {
            id: 'jump-chk-serial',
            title: 'Angeschlossene USB-zu-Seriell-Adapter listen',
            description: 'Zeigt /dev/ttyUSB* und /dev/ttyACM* samt Gerätepfad.',
            command: 'ls -la /dev/serial/by-id/ /dev/ttyUSB* 2>/dev/null || echo "Kein Serial-Adapter erkannt"',
          },
          {
            id: 'jump-chk-banner',
            title: 'TCP- & SSH-Banner-Probe ohne Anmeldung',
            description: 'Verifiziert Erreichbarkeit und SSH-Protokollversion des Zielhosts.',
            command: `nc -zv -w 3 ${wHost} ${wPort}`,
          },
          {
            id: 'jump-chk-audit',
            title: 'Bastion-Sitzungsprotokolle auswerten',
            description: 'Prüft letzte Anmelde- und Verbindungsereignisse im Journal.',
            command: 'sudo journalctl -u arctis-server -n 40 --no-pager | grep -i jump',
          },
        ]}
      />
      {/* Header */}
      <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center text-cyan-600 dark:text-cyan-400 shrink-0">
            <Terminal className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Browser-Sprungbrett für LAN-Geräte (SSH / VNC / RDP / Serial)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Zentraler, 2FA-geschützter Konsolen-Einstieg auf Server, Switches, VMs und serielle Geräte im privaten LAN — inklusive Live-Banner-Probe und Sitzungs-Audit.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadStatus()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.05]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Aktualisieren
          </button>
          <button
            type="button"
            onClick={() => {
              setWizStep(0);
              setShowWizard(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg bg-[#0067C0] hover:bg-[#0057a3] text-white"
          >
            <Plus className="w-3.5 h-3.5" />
            LAN-Ziel hinzufügen
          </button>
        </div>
      </div>

      {error && (
        <div className="px-4 py-3 rounded-lg bg-red-500/10 border border-red-500/25 text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Active Session Console Drawer */}
      {activeSession && (
        <section className="bg-[#05070B] border border-cyan-500/35 rounded-xl overflow-hidden shadow-lg">
          <div className="px-4 py-3 bg-[#0B1018] border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 text-xs">
              <span className="px-2 py-0.5 rounded font-mono font-semibold uppercase bg-cyan-500/20 text-cyan-300">
                {activeSession.target.protocol}
              </span>
              <span className="font-semibold text-white">{activeSession.target.name}</span>
              <span className="font-mono text-slate-400">{activeSession.session.endpoint}</span>
              <span
                className={`text-[11px] font-medium ${
                  activeSession.reachable ? 'text-emerald-400' : 'text-amber-400'
                }`}
              >
                {activeSession.reachable ? '● Verbunden' : '○ Ziel nicht erreichbar'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => void handleCloseSession()}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-lg bg-white/[0.08] hover:bg-white/[0.15] text-slate-200"
            >
              <X className="w-3.5 h-3.5" />
              Sitzung beenden
            </button>
          </div>
          <div className="p-4 font-mono text-xs text-emerald-300 space-y-2">
            <div className="text-slate-400">
              [ArctisOS Jump Gateway · Sitzung {activeSession.session.id} · Ticket {activeSession.ticket.slice(0, 12)}…]
            </div>
            <div>
              Banner / Handshake: <span className="text-white">{activeSession.banner || '—'}</span>
            </div>
            <div className="text-cyan-300 pt-1">
              {activeSession.target.protocol === 'ssh' &&
                `Direktbefehl vom Host: ssh ${activeSession.target.username || 'root'}@${activeSession.target.host} -p ${activeSession.target.port}`}
              {activeSession.target.protocol === 'vnc' &&
                `noVNC / websockify Brücke: websockify 6080 ${activeSession.target.host}:${activeSession.target.port}`}
              {activeSession.target.protocol === 'rdp' &&
                `Guacamole / FreeRDP Endpunkt: rdp://${activeSession.target.host}:${activeSession.target.port}`}
              {activeSession.target.protocol === 'serial' &&
                `Serielle Konsole: picocom -b ${activeSession.target.baudRate || 115200} ${activeSession.target.serialDevice}`}
            </div>
          </div>
        </section>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Registrierte LAN-Ziele</div>
          <div className="text-lg font-semibold text-slate-900 dark:text-white mt-1 tabular-nums">
            {targets.length}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            SSH · VNC · RDP · Serial
          </div>
        </div>
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Serielle Host-Ports</div>
          <div className="text-lg font-semibold text-slate-900 dark:text-white mt-1 tabular-nums">
            {(status?.serialDevices || []).length}
          </div>
          <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-1 truncate">
            {(status?.serialDevices || []).slice(0, 3).join(', ') || 'Keine /dev/ttyUSB*'}
          </div>
        </div>
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Protokoll-Bridges</div>
          <div className="text-xs font-mono text-slate-800 dark:text-slate-200 mt-2 space-y-0.5">
            <div>SSH: {status?.tools.ssh ? 'OK' : '—'} · noVNC: {status?.tools.websockify ? 'OK' : 'Opt.'}</div>
            <div>guacd: {status?.tools.guacd ? 'OK' : 'Opt.'} · Serial: {status?.tools.picocom ? 'OK' : 'Opt.'}</div>
          </div>
        </div>
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Netzwerk-Grenze</div>
          <div className="text-sm font-semibold text-emerald-600 dark:text-emerald-400 mt-1.5 flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4" />
            Strikt LAN / VPN
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Nur RFC1918 &amp; Tailscale/ZeroTier
          </div>
        </div>
      </div>

      {/* Targets Grid + Session Audit */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-7 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <Monitor className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
            Konfigurierte Sprungbrett-Ziele
          </h3>
          {targets.length === 0 ? (
            <div className="p-7 text-center rounded-xl border border-dashed border-slate-200 dark:border-white/[0.1]">
              <Cable className="w-7 h-7 mx-auto text-slate-400 mb-2" />
              <div className="text-sm font-medium text-slate-800 dark:text-slate-200">
                Noch keine LAN-Geräte im Sprungbrett hinterlegt
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Füge Proxmox-Hosts, Switches, KVM-Konsolen oder Windows-Server hinzu, um sie direkt und auditiert zu erreichen.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {targets.map((t) => (
                <div
                  key={t.id}
                  className="p-3.5 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200/80 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[10px] font-mono font-semibold uppercase px-2 py-0.5 rounded bg-[#0067C0]/12 text-[#0067C0] dark:text-[#4CC2FF]">
                        {t.protocol}
                      </span>
                      <span className="text-xs font-semibold text-slate-900 dark:text-white">{t.name}</span>
                      {t.reachable === true && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400">
                          <CheckCircle2 className="w-3 h-3" />
                          {t.lastProbeMs ?? 0} ms
                        </span>
                      )}
                      {t.reachable === false && (
                        <span className="text-[11px] text-amber-600 dark:text-amber-400">Offline</span>
                      )}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                      {t.protocol === 'serial'
                        ? `${t.serialDevice} @ ${t.baudRate} Baud`
                        : `${t.username ? `${t.username}@` : ''}${t.host}:${t.port}`}
                      {t.require2fa ? ' · 2FA-Pflicht' : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleProbe(t)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                    >
                      <Activity className="w-3.5 h-3.5" />
                      Prüfen
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleOpenSession(t)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#0067C0] hover:bg-[#0057a3] text-white"
                    >
                      <Terminal className="w-3.5 h-3.5" />
                      Verbinden
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleRemoveTarget(t.id)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-red-500"
                      title="Ziel entfernen"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Session Audit Log */}
        <section className="lg:col-span-5 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-500" />
            Sitzungs-Audit-Protokoll
          </h3>
          {sessions.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Noch keine Sprungbrett-Sitzungen protokolliert. Jeder Verbindungsaufbau wird revisionssicher mit Zeitstempel und Ziel-Banner festgehalten.
            </p>
          ) : (
            <div className="space-y-2 max-h-80 overflow-y-auto">
              {sessions.slice(0, 15).map((s) => (
                <div
                  key={s.id}
                  className="p-2.5 rounded-lg bg-slate-50 dark:bg-white/[0.03] border border-slate-200/70 dark:border-white/[0.07] text-[11px]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900 dark:text-white">
                      [{s.protocol.toUpperCase()}] {s.targetName}
                    </span>
                    <span
                      className={`font-mono ${
                        s.status === 'active'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {s.status}
                    </span>
                  </div>
                  <div className="font-mono text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                    {s.endpoint} · {s.startedAt.slice(0, 19).replace('T', ' ')}
                  </div>
                  {s.banner && (
                    <div className="font-mono text-[10px] text-cyan-700 dark:text-cyan-300 mt-0.5 truncate">
                      {s.banner}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* 3-Step Jump Target Wizard */}
      {showWizard && (
        <DsmQnapWizard
          variant="modal"
          title="LAN-Sprungbrett-Ziel registrieren"
          subtitle="SSH-, VNC-, RDP- oder serielle Konsole sicher im Heim-/Firmennetz anbinden"
          icon={<Terminal className="w-5 h-5" />}
          currentStep={wizStep}
          onStepChange={setWizStep}
          onClose={() => setShowWizard(false)}
          onSubmit={() => void handleAddTarget()}
          submitLabel="Ziel speichern"
          busy={busy}
          steps={[
            {
              id: 'protocol',
              title: 'Protokoll & Name',
              subtitle: 'Verbindungsart für das Gerät wählen',
              canProceed: wName.trim().length >= 2,
              content: (
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Geräte-Bezeichnung
                    </label>
                    <input
                      type="text"
                      value={wName}
                      onChange={(e) => setWName(e.target.value)}
                      placeholder="z. B. Core-Switch 10G oder Proxmox-01"
                      className="w-full px-3 py-2 text-xs rounded-lg bg-white dark:bg-[#0E1117] border border-slate-300 dark:border-white/[0.12] text-slate-900 dark:text-white"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {(Object.keys(PROTOCOL_META) as JumpConsoleProtocol[]).map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => {
                          setWProtocol(p);
                          setWPort(PROTOCOL_META[p].defaultPort);
                        }}
                        className={`p-3 rounded-lg border text-left ${
                          wProtocol === p
                            ? 'border-[#0067C0] bg-[#0067C0]/8 dark:border-[#4CC2FF] dark:bg-[#4CC2FF]/10'
                            : 'border-slate-200 dark:border-white/[0.08]'
                        }`}
                      >
                        <div className="text-xs font-semibold text-slate-900 dark:text-white">
                          {PROTOCOL_META[p].label}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {PROTOCOL_META[p].desc}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              ),
            },
            {
              id: 'endpoint',
              title: 'Adresse & Zugangsdaten',
              subtitle: wProtocol === 'serial' ? 'USB-/RS-232-Port wählen' : 'Private LAN-/VPN-IPv4 und Port eingeben',
              content:
                wProtocol === 'serial' ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Serielles Gerät
                      </label>
                      <input
                        type="text"
                        value={wSerialDevice}
                        onChange={(e) => setWSerialDevice(e.target.value)}
                        placeholder="/dev/ttyUSB0"
                        className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-white dark:bg-[#0E1117] border border-slate-300 dark:border-white/[0.12] text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Baudrate
                      </label>
                      <select
                        value={wBaudRate}
                        onChange={(e) => setWBaudRate(Number(e.target.value))}
                        className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-white dark:bg-[#0E1117] border border-slate-300 dark:border-white/[0.12] text-slate-900 dark:text-white"
                      >
                        {[9600, 19200, 38400, 57600, 115200].map((b) => (
                          <option key={b} value={b}>
                            {b} Baud (8N1)
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                          Private LAN-/VPN-IPv4
                        </label>
                        <input
                          type="text"
                          value={wHost}
                          onChange={(e) => setWHost(e.target.value)}
                          placeholder="10.11.0.20"
                          className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-white dark:bg-[#0E1117] border border-slate-300 dark:border-white/[0.12] text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                          TCP-Port
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={65535}
                          value={wPort}
                          onChange={(e) => setWPort(Number(e.target.value))}
                          className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-white dark:bg-[#0E1117] border border-slate-300 dark:border-white/[0.12] text-slate-900 dark:text-white"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Standard-Benutzername (optional)
                      </label>
                      <input
                        type="text"
                        value={wUsername}
                        onChange={(e) => setWUsername(e.target.value)}
                        placeholder="root oder admin"
                        className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-white dark:bg-[#0E1117] border border-slate-300 dark:border-white/[0.12] text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>
                ),
            },
            {
              id: 'summary',
              title: 'Sicherheit & Abschluss',
              subtitle: '2FA-Pflicht & Tags prüfen',
              content: (
                <div className="space-y-4">
                  <label className="flex items-center gap-2.5 p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={wRequire2fa}
                      onChange={(e) => setWRequire2fa(e.target.checked)}
                      className="rounded"
                    />
                    <span className="text-xs text-slate-800 dark:text-slate-200">
                      Aktive Admin-Sitzung / 2FA vor jeder Verbindung erzwingen &amp; im Audit-Log festhalten
                    </span>
                  </label>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Tags (kommagetrennt)
                    </label>
                    <input
                      type="text"
                      value={wTagsText}
                      onChange={(e) => setWTagsText(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-lg bg-white dark:bg-[#0E1117] border border-slate-300 dark:border-white/[0.12] text-slate-900 dark:text-white"
                    />
                  </div>
                  <WizardSummaryGrid
                    items={[
                      { label: 'Zielname', value: wName },
                      { label: 'Protokoll', value: PROTOCOL_META[wProtocol].label },
                      {
                        label: 'Endpunkt',
                        value:
                          wProtocol === 'serial'
                            ? `${wSerialDevice} @ ${wBaudRate} Baud`
                            : `${wUsername ? `${wUsername}@` : ''}${wHost}:${wPort}`,
                      },
                      { label: 'Sicherheitsrichtlinie', value: wRequire2fa ? '2FA + Audit-Log' : 'Audit-Log' },
                    ]}
                  />
                </div>
              ),
            },
          ]}
        />
      )}
    </div>
  );
};
