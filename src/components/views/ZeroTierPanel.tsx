import React, { useCallback, useEffect, useState } from 'react';
import {
  Globe,
  Plus,
  RefreshCw,
  Power,
  Trash2,
  CheckCircle2,
  AlertCircle,
  ShieldCheck,
  Network,
  Users,
} from 'lucide-react';
import { ZeroTierNetworkRecord, ZeroTierStatus } from '../../types/nas';
import { fetchLiveZeroTierStatus, runLiveZeroTierAction } from '../../utils/liveHostClient';
import { DsmQnapWizard, WizardSummaryGrid } from '../DsmQnapWizard';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface ZeroTierPanelProps {
  token: string | null;
  onNotify?: (message: string) => void;
  initialViewMode?: DualViewMode;
}

const NWID_REGEX = /^[0-9a-fA-F]{16}$/;

export const ZeroTierPanel: React.FC<ZeroTierPanelProps> = ({
  token,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const [dualViewMode, setDualViewMode] = useState<DualViewMode>(initialViewMode);
  const [status, setStatus] = useState<ZeroTierStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // DSM/QNAP Join Network Wizard
  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizardStep, setWizardStep] = useState(0);
  const [nwidInput, setNwidInput] = useState('');
  const [networkName, setNetworkName] = useState('');
  const [allowManaged, setAllowManaged] = useState(true);
  const [allowDefault, setAllowDefault] = useState(false);
  const [allowDNS, setAllowDNS] = useState(false);
  const [allowGlobal, setAllowGlobal] = useState(false);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchLiveZeroTierStatus(token);
      setStatus(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ZeroTier-Status konnte nicht geladen werden.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const handleToggleService = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const nextEnable = !(status?.serviceActive ?? false);
      const res = await runLiveZeroTierAction(token, { action: 'toggle-service', enable: nextEnable });
      setNotice(res.message);
      onNotify?.(res.message);
      await loadStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ZeroTier-Dienst konnte nicht umgeschaltet werden.');
    } finally {
      setBusy(false);
    }
  };

  const handleJoinNetwork = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await runLiveZeroTierAction(token, {
        action: 'join',
        nwid: nwidInput.trim().toLowerCase(),
        name: networkName.trim() || undefined,
        allowManaged,
        allowDefault,
        allowDNS,
        allowGlobal,
      });
      setNotice(res.message);
      onNotify?.(res.message);
      setWizardOpen(false);
      setWizardStep(0);
      setNwidInput('');
      setNetworkName('');
      await loadStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Netzwerk-Beitritt fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleFlag = async (
    net: ZeroTierNetworkRecord,
    flag: 'allowManaged' | 'allowDefault' | 'allowDNS'
  ) => {
    setBusy(true);
    setError(null);
    try {
      const res = await runLiveZeroTierAction(token, {
        action: 'set-flags',
        nwid: net.nwid,
        allowManaged: flag === 'allowManaged' ? !net.allowManaged : net.allowManaged,
        allowDefault: flag === 'allowDefault' ? !net.allowDefault : net.allowDefault,
        allowDNS: flag === 'allowDNS' ? !net.allowDNS : net.allowDNS,
        allowGlobal: net.allowGlobal,
      });
      setNotice(res.message);
      await loadStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Routing-Flag konnte nicht aktualisiert werden.');
    } finally {
      setBusy(false);
    }
  };

  const handleLeaveNetwork = async (nwid: string) => {
    setBusy(true);
    setError(null);
    try {
      const res = await runLiveZeroTierAction(token, { action: 'leave', nwid });
      setNotice(res.message);
      onNotify?.(res.message);
      await loadStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Netzwerk konnte nicht verlassen werden.');
    } finally {
      setBusy(false);
    }
  };

  const isNwidValid = NWID_REGEX.test(nwidInput.trim());

  return (
    <div className="space-y-5">
      <DualViewStudioBanner
        title="ZeroTier Mesh-VPN & SD-WAN Studio"
        subtitle="Ende-zu-Ende-verschlüsselte Layer-2-Overlay-Netze ohne Portweiterleitung mit granularer Routing- und DNS-Kontrolle."
        versionTag="v3.5.0 Arktika Paruo"
        mode={dualViewMode}
        onModeChange={setDualViewMode}
        onNotify={onNotify}
        reportFilename="arctisos-zerotier-mesh-v3.5.0.txt"
        buildReportText={() =>
          [
            'ArctisOS NAS v3.5.0 (Arktika Paruo) — ZeroTier Mesh-VPN Statusbericht',
            `Node-ID: ${status?.nodeId || 'nicht initialisiert'} · Dienst: ${status?.serviceActive ? 'aktiv' : 'gestoppt'}`,
            `Verbundene Netze: ${status?.networks.length ?? 0} · Aktive Peers: ${status?.peersCount ?? 0}`,
            `Netze: ${(status?.networks ?? []).map((n) => `${n.nwid} (${n.status}, Managed=${n.allowManaged})`).join(', ') || 'keine'}`,
          ].join('\n')
        }
        kpis={[
          {
            label: 'ZeroTier Node',
            value: status?.nodeId || 'Bereit',
            sublabel: status?.installed ? `v${status.version || '1.x'}` : 'zerotier-one',
          },
          {
            label: 'Dienststatus',
            value: status?.serviceActive ? (status.online ? 'ONLINE' : 'AKTIV') : 'GESTOPPT',
            sublabel: 'zerotier-one.service',
            tone: status?.serviceActive ? 'ok' : 'warn',
          },
          {
            label: 'Overlay-Netze',
            value: `${status?.networks.length ?? 0}`,
            sublabel: 'Aktive NWIDs',
          },
          {
            label: 'Aktive Peers',
            value: `${status?.peersCount ?? 0}`,
            sublabel: 'Direkt & Relay',
          },
        ]}
        templates={[
          {
            id: 'zt-tpl-private',
            title: 'Privates Heimnetz-Overlay (Split-Tunnel)',
            description: 'Öffnet den Beitritts-Assistenten ohne Default-Route für sicheren LAN-Fernzugriff.',
            actionLabel: 'Overlay vorbereiten',
            onApply: () => {
              setAllowManaged(true);
              setAllowDefault(false);
              setAllowDNS(true);
              setAllowGlobal(false);
              setWizardStep(0);
              setWizardOpen(true);
              onNotify?.('ZeroTier Split-Tunnel-Vorlage (Managed IP + DNS, kein Full-Tunnel) geladen.');
            },
          },
          {
            id: 'zt-tpl-site2site',
            title: 'Site-to-Site NAS-Replikation',
            description: 'Konfiguriert ein reines Management-/Replikationsnetz ohne DNS-Überschreibung.',
            actionLabel: 'Replikations-Netz',
            onApply: () => {
              setNetworkName('ArctisOS-Replikation');
              setAllowManaged(true);
              setAllowDefault(false);
              setAllowDNS(false);
              setWizardStep(0);
              setWizardOpen(true);
              onNotify?.('ZeroTier Site-to-Site Replikations-Vorlage vorbereitet.');
            },
          },
          {
            id: 'zt-tpl-refresh',
            title: 'Peer-Topologie & Status abrufen',
            description: 'Liest aktuelle ZeroTier-Peers, Latenzen und IP-Zuweisungen neu vom Host ein.',
            actionLabel: 'Peers prüfen',
            onApply: () => void loadStatus(),
          },
        ]}
        expertChecks={[
          {
            id: 'zt-chk-info',
            title: 'ZeroTier Node-ID & Online-Status prüfen',
            description: 'Verifiziert Identität, Version und Verbindungsstatus zu den Root-Servern.',
            command: 'sudo zerotier-cli info',
          },
          {
            id: 'zt-chk-nets',
            title: 'Verbundene Overlay-Netze & Flags listen',
            description: 'Zeigt NWIDs, zugewiesene IPs und allowDefault/allowDNS-Optionen.',
            command: 'sudo zerotier-cli listnetworks',
          },
          {
            id: 'zt-chk-peers',
            title: 'Direkte P2P-Pfade vs. Relay-Pfade prüfen',
            description: 'Prüft, ob NAT-Traversal (DIRECT) statt Relay-Umwegen aktiv ist.',
            command: 'sudo zerotier-cli listpeers | head -n 20',
          },
          {
            id: 'zt-chk-udp',
            title: 'UDP-Port 9993 in nftables/Firewall verifizieren',
            description: 'Stellt sicher, dass direkte ZeroTier-Verbindungen nicht blockiert werden.',
            command: 'sudo ss -ulnp | grep 9993',
          },
        ]}
      />
      {/* Top Banner */}
      <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-[#0067C0]/10 dark:bg-[#4CC2FF]/12 border border-[#0067C0]/20 dark:border-[#4CC2FF]/25 flex items-center justify-center text-[#0067C0] dark:text-[#4CC2FF]">
            <Globe className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              ZeroTier SD-WAN &amp; Overlay-Netzwerke
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Verschlüsselte Layer-2-Mesh-Netzwerke ohne Portweiterleitung – direkt über <code className="font-mono">zerotier-cli</code> gesteuert.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy || loading}
            onClick={() => void loadStatus()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Aktualisieren
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleToggleService()}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border disabled:opacity-50 ${
              status?.serviceActive
                ? 'border-amber-500/35 text-amber-700 dark:text-amber-300 bg-amber-500/10 hover:bg-amber-500/15'
                : 'border-emerald-500/35 text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 hover:bg-emerald-500/15'
            }`}
          >
            <Power className="w-3.5 h-3.5" />
            {status?.serviceActive ? 'Dienst stoppen' : 'Dienst starten'}
          </button>
          <button
            type="button"
            onClick={() => {
              setWizardStep(0);
              setWizardOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB]"
          >
            <Plus className="w-3.5 h-3.5" />
            Netzwerk beitreten
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">ZeroTier Node-ID</div>
          <div className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
            {status?.nodeId || 'Nicht initialisiert'}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            {status?.installed ? `v${status.version || '1.x'}` : 'Paket zerotier-one fehlt'}
          </div>
        </div>
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Dienststatus</div>
          <div
            className={`text-lg font-bold mt-1 ${
              status?.serviceActive
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            {status?.serviceActive ? (status.online ? 'ONLINE' : 'AKTIV') : 'GESTOPPT'}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            zerotier-one.service
          </div>
        </div>
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Verbundene Netze</div>
          <div className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
            {status?.networks.length ?? 0}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Aktive NWIDs</div>
        </div>
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Aktive Peers</div>
          <div className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1 flex items-center gap-1.5">
            <Users className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
            {status?.peersCount ?? 0}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Direkte &amp; Relay-Pfade</div>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-700 dark:text-emerald-300 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Networks Table */}
      <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Network className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
            <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
              Beigetretene ZeroTier-Netzwerke
            </h4>
          </div>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Autorisierung erfolgt in ZeroTier Central oder eigenem Controller
          </span>
        </div>

        {(status?.networks.length ?? 0) === 0 ? (
          <div className="p-10 text-center space-y-2">
            <ShieldCheck className="w-8 h-8 text-slate-400 mx-auto" />
            <div className="text-sm font-semibold text-slate-800 dark:text-slate-200">
              Noch keinem ZeroTier-Netzwerk beigetreten
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Starten Sie den Assistenten mit Ihrer 16-stelligen ZeroTier-Netzwerk-ID, um dieses NAS sicher mit anderen Standorten oder Clients zu verbinden.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
            {status?.networks.map((net) => (
              <div
                key={net.nwid}
                className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-xs font-bold text-slate-900 dark:text-white">
                      {net.nwid}
                    </span>
                    <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                      {net.name || 'ZeroTier-Netz'}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10.5px] font-semibold border ${
                        net.status === 'OK'
                          ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/25'
                          : net.status === 'ACCESS_DENIED'
                          ? 'bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/25'
                          : 'bg-slate-500/12 text-slate-700 dark:text-slate-300 border-slate-500/25'
                      }`}
                    >
                      {net.status}
                    </span>
                    <span className="text-[10.5px] font-mono text-slate-500 dark:text-slate-400">
                      {net.portDeviceName || 'zt*'}
                    </span>
                  </div>
                  <div className="text-xs font-mono text-slate-600 dark:text-slate-400">
                    IPs:{' '}
                    {net.assignedAddresses.length > 0
                      ? net.assignedAddresses.join(', ')
                      : 'Warte auf Freigabe / Zuweisung'}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {(
                    [
                      ['allowManaged', 'Managed IP'],
                      ['allowDefault', 'Default Route'],
                      ['allowDNS', 'DNS'],
                    ] as const
                  ).map(([flag, label]) => (
                    <button
                      key={flag}
                      type="button"
                      disabled={busy}
                      onClick={() => void handleToggleFlag(net, flag)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors ${
                        net[flag]
                          ? 'bg-[#0067C0]/12 dark:bg-[#4CC2FF]/15 text-[#0067C0] dark:text-[#4CC2FF] border-[#0067C0]/30 dark:border-[#4CC2FF]/35'
                          : 'bg-slate-50 dark:bg-white/[0.03] text-slate-500 dark:text-slate-400 border-slate-200 dark:border-white/[0.1]'
                      }`}
                    >
                      {label}: {net[flag] ? 'An' : 'Aus'}
                    </button>
                  ))}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleLeaveNetwork(net.nwid)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium text-rose-600 dark:text-rose-400 border border-rose-500/25 hover:bg-rose-500/10"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Verlassen
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 3-Step DSM/QNAP Join Network Wizard */}
      {wizardOpen && (
        <DsmQnapWizard
          title="ZeroTier-Netzwerk beitreten"
          subtitle="Verschlüsseltes Overlay-Netzwerk einrichten"
          icon={<Globe className="w-4 h-4" />}
          currentStep={wizardStep}
          onStepChange={setWizardStep}
          onClose={() => setWizardOpen(false)}
          busy={busy}
          submitLabel="Netzwerk beitreten"
          onSubmit={() => void handleJoinNetwork()}
          steps={[
            {
              id: 'nwid',
              title: 'Netzwerk-ID',
              subtitle: '16-stellige ZeroTier NWID eingeben',
              canProceed: isNwidValid,
              content: (
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                      ZeroTier Network ID (16 Hex-Zeichen)
                    </label>
                    <input
                      type="text"
                      maxLength={16}
                      value={nwidInput}
                      onChange={(e) => setNwidInput(e.target.value.replace(/[^0-9a-fA-F]/g, ''))}
                      placeholder="8056c2e21c000001"
                      className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-slate-50 dark:bg-[#11141B] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white"
                    />
                    {nwidInput.length > 0 && !isNwidValid && (
                      <p className="text-[11px] text-amber-600 dark:text-amber-400 mt-1">
                        Bitte genau 16 hexadezimale Zeichen (0–9, a–f) eingeben ({nwidInput.length}/16).
                      </p>
                    )}
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                      Anzeigename (optional)
                    </label>
                    <input
                      type="text"
                      value={networkName}
                      onChange={(e) => setNetworkName(e.target.value)}
                      placeholder="z. B. Standort-Backup-Mesh"
                      className="w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-[#11141B] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white"
                    />
                  </div>
                </div>
              ),
            },
            {
              id: 'routing',
              title: 'Routing & DNS',
              subtitle: 'Zugriffsrechte des Overlay-Adapters festlegen',
              content: (
                <div className="space-y-3 text-xs">
                  {(
                    [
                      [
                        'allowManaged',
                        allowManaged,
                        setAllowManaged,
                        'Managed IP-Adressen & Routen zulassen (Empfohlen)',
                        'Ermöglicht dem ZeroTier-Controller, private IP-Adressen und Subnetz-Routen zuzuweisen.',
                      ],
                      [
                        'allowDefault',
                        allowDefault,
                        setAllowDefault,
                        'Standard-Gateway (Exit-Node) über ZeroTier erlauben',
                        'Leitet den gesamten ausgehenden Datenverkehr über ein ZeroTier-Gateway, falls konfiguriert.',
                      ],
                      [
                        'allowDNS',
                        allowDNS,
                        setAllowDNS,
                        'ZeroTier DNS-Konfiguration übernehmen',
                        'Übernimmt interne Suchdomänen und DNS-Server vom Netzwerk-Controller.',
                      ],
                      [
                        'allowGlobal',
                        allowGlobal,
                        setAllowGlobal,
                        'Öffentliche / globale IP-Bereiche zulassen',
                        'Nur aktivieren, wenn im Controller explizit öffentliche IP-Segmente geroutet werden.',
                      ],
                    ] as const
                  ).map(([key, val, setter, label, desc]) => (
                    <label
                      key={key}
                      className="flex items-start gap-3 p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/50 dark:bg-[#11141B] cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={val}
                        onChange={(e) => setter(e.target.checked)}
                        className="mt-0.5 rounded border-slate-300 text-[#0067C0]"
                      />
                      <div>
                        <div className="font-semibold text-slate-900 dark:text-white">{label}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{desc}</div>
                      </div>
                    </label>
                  ))}
                </div>
              ),
            },
            {
              id: 'summary',
              title: 'Zusammenfassung',
              subtitle: 'Beitritt prüfen und aktivieren',
              content: (
                <WizardSummaryGrid
                  items={[
                    { label: 'Network ID (NWID)', value: nwidInput.toLowerCase(), mono: true },
                    { label: 'Anzeigename', value: networkName.trim() || 'Automatisch vom Controller' },
                    { label: 'Managed IPs', value: allowManaged ? 'Aktiviert' : 'Deaktiviert' },
                    { label: 'Default Route / Exit-Node', value: allowDefault ? 'Aktiviert' : 'Deaktiviert' },
                    { label: 'ZeroTier DNS', value: allowDNS ? 'Aktiviert' : 'Deaktiviert' },
                    { label: 'Node-ID dieses NAS', value: status?.nodeId || 'Wird beim Start erzeugt', mono: true },
                  ]}
                />
              ),
            },
          ]}
        />
      )}
    </div>
  );
};
