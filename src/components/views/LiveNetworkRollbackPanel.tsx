import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Globe,
  Layers,
  Link2,
  Network,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import {
  fetchLiveNetworkV289Status,
  runLiveNetworkV289Action,
  type LiveConnectionMode,
  type LiveNetworkV289StatusResponse,
} from '../../utils/liveHostClient';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface LiveNetworkRollbackPanelProps {
  connectionMode?: LiveConnectionMode;
  adminToken?: string | null;
  onRequireAuth?: () => void;
  onNotify?: (msg: string) => void;
  theme?: 'dark' | 'light';
  initialViewMode?: DualViewMode;
}

export const LiveNetworkRollbackPanel: React.FC<LiveNetworkRollbackPanelProps> = ({
  connectionMode = 'preview',
  adminToken = null,
  onRequireAuth,
  onNotify,
  theme,
  initialViewMode = 'guided',
}) => {
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const [domDark, setDomDark] = useState(() =>
    typeof document !== 'undefined' ? document.documentElement.classList.contains('dark') : true
  );
  useEffect(() => {
    if (theme || typeof document === 'undefined') return;
    const obs = new MutationObserver(() =>
      setDomDark(document.documentElement.classList.contains('dark'))
    );
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, [theme]);
  const isDark = theme ? theme === 'dark' : domDark;
  const isLiveMode = connectionMode === 'live-host';

  const [status, setStatus] = useState<LiveNetworkV289StatusResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [remainingSec, setRemainingSec] = useState<number>(0);

  const [activeTab, setActiveTab] = useState<'interfaces' | 'vlan' | 'bond' | 'diag'>('interfaces');

  // Interface form
  const [cfgIface, setCfgIface] = useState('');
  const [cfgMode, setCfgMode] = useState<'dhcp' | 'static'>('static');
  const [cfgAddress, setCfgAddress] = useState('192.168.1.50/24');
  const [cfgGateway, setCfgGateway] = useState('192.168.1.1');
  const [cfgDns, setCfgDns] = useState('1.1.1.1');

  // VLAN form
  const [vlanParent, setVlanParent] = useState('');
  const [vlanId, setVlanId] = useState(20);
  const [vlanAddress, setVlanAddress] = useState('');

  // Bond form
  const [bondName, setBondName] = useState('bond0');
  const [bondMode, setBondMode] = useState('802.3ad');
  const [bondMembers, setBondMembers] = useState('');
  const [bondAddress, setBondAddress] = useState('');

  // Diagnostics form
  const [diagKind, setDiagKind] = useState<'ping' | 'dns'>('ping');
  const [diagTarget, setDiagTarget] = useState('1.1.1.1');
  const [diagOutput, setDiagOutput] = useState<string | null>(null);

  const loadStatus = useCallback(async () => {
    if (!isLiveMode) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetchLiveNetworkV289Status(adminToken);
      setStatus(res);
      if (res.interfaces.length > 0) {
        if (!cfgIface) setCfgIface(res.interfaces[0].name);
        if (!vlanParent) setVlanParent(res.interfaces[0].name);
        if (!bondMembers && res.interfaces.length >= 2) {
          setBondMembers(`${res.interfaces[0].name}, ${res.interfaces[1].name}`);
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Netzwerkstatus nicht erreichbar.';
      if (msg === 'AUTH_REQUIRED') onRequireAuth?.();
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [adminToken, bondMembers, cfgIface, isLiveMode, onRequireAuth, vlanParent]);

  useEffect(() => {
    if (isLiveMode) {
      void loadStatus();
    }
  }, [isLiveMode, loadStatus]);

  useEffect(() => {
    const expiresAt = status?.pendingRollback?.expiresAt;
    if (!expiresAt) {
      setRemainingSec(0);
      return;
    }
    const tick = () => {
      const diff = Math.max(0, Math.ceil((new Date(expiresAt).getTime() - Date.now()) / 1000));
      setRemainingSec(diff);
      if (diff === 0) {
        void loadStatus();
      }
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [loadStatus, status?.pendingRollback?.expiresAt]);

  const runAction = async (key: string, payload: Record<string, unknown>) => {
    if (!isLiveMode) return;
    setBusyKey(key);
    setError(null);
    setFeedback(null);
    try {
      const res = await runLiveNetworkV289Action(adminToken, payload);
      if (res.status) setStatus(res.status);
      if (res.output) setDiagOutput(res.output);
      setFeedback(res.message);
      onNotify?.(res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Netzwerk-Aktion fehlgeschlagen.';
      if (msg === 'AUTH_REQUIRED' || msg === 'ROOT_CONTEXT_REQUIRED') onRequireAuth?.();
      setError(msg);
    } finally {
      setBusyKey(null);
    }
  };

  const surfaceCls = isDark
    ? 'bg-[#0A0A0A] border-white/[0.09] text-slate-100'
    : 'bg-white border-slate-200 text-slate-900';
  const subtleBgCls = isDark ? 'bg-[#050505] border-white/[0.08]' : 'bg-slate-50 border-slate-200';
  const mutedCls = isDark ? 'text-slate-400' : 'text-slate-500';
  const inputCls = isDark
    ? 'bg-black border-white/[0.14] text-slate-100 placeholder:text-slate-600 focus:border-sky-500'
    : 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-400 focus:border-sky-600';

  const interfaces = status?.interfaces || [];

  return (
    <div className="space-y-4">
      <DualViewStudioBanner
        title="Live-Netzwerk-Manager & 60s-Rollback-Studio"
        subtitle="Aussperrsichere systemd-networkd Schnittstellen, 802.1Q VLAN-Tagging, LACP-Bonding und automatischer 60-Sekunden-Rollback."
        versionTag="v3.7.0 Polusa Alaudo"
        mode={studioMode}
        onModeChange={setStudioMode}
        onNotify={onNotify}
        reportFilename="arctis-live-network-rollback-report.txt"
        buildReportText={() =>
          [
            'ArctisOS NAS — Live-Netzwerk & Rollback Prüfbericht',
            `Betriebsmodus: ${isLiveMode ? 'Live-Host (systemd-networkd)' : 'Vorschau'}`,
            `Standard-Gateway: ${status?.defaultGateway || '—'} · DNS: ${status?.dnsServers.join(', ') || '—'}`,
            `Aktive Schnittstellen: ${interfaces.length} · Offener Rollback: ${status?.pendingRollback ? `${remainingSec}s` : 'Keiner'}`,
            ...interfaces.map(
              (i) => `- ${i.name} [${i.state}]: ${i.ipv4.join(', ') || 'ohne IPv4'} · MTU ${i.mtu} · ${i.speedMbps ? `${i.speedMbps} Mbit/s` : 'Link n/a'}`
            ),
          ].join('\n')
        }
        kpis={[
          {
            label: 'Schnittstellen',
            value: String(interfaces.length),
            sublabel: status?.networkctlAvailable ? 'networkctl OK' : isLiveMode ? 'Prüfen' : 'Vorschau',
            tone: interfaces.length > 0 ? 'ok' : 'default',
          },
          {
            label: 'Rollback-Schutz',
            value: status?.pendingRollback ? `${remainingSec}s aktiv` : '60s bereit',
            sublabel: 'Anti-Aussperr-Timer',
            tone: status?.pendingRollback ? 'warn' : 'ok',
          },
          {
            label: 'Standard-Gateway',
            value: status?.defaultGateway || '—',
            sublabel: `DNS: ${status?.dnsServers[0] || '—'}`,
          },
          {
            label: 'Aktiver Bereich',
            value: activeTab === 'interfaces' ? 'IPv4' : activeTab === 'vlan' ? '802.1Q VLAN' : activeTab === 'bond' ? 'LACP Bond' : 'Diagnose',
            sublabel: 'systemd-networkd',
          },
        ]}
        templates={[
          {
            id: 'tpl-net-vlan20',
            title: '802.1Q Storage-VLAN (ID 20)',
            description: 'Wechselt zum VLAN-Tab und bereitet ein isoliertes VLAN 20 mit 60s-Rollback-Schutz vor.',
            actionLabel: 'VLAN 20 vorbereiten',
            onApply: () => {
              setActiveTab('vlan');
              setVlanId(20);
              setVlanAddress('10.20.0.10/24');
              onNotify?.('802.1Q VLAN 20 (10.20.0.10/24) im Formular vorbereitet.');
            },
          },
          {
            id: 'tpl-net-lacp',
            title: 'LACP 802.3ad Link-Aggregation',
            description: 'Bereitet bond0 im IEEE 802.3ad LACP-Modus für Ausfallsicherheit und doppelten Durchsatz vor.',
            actionLabel: 'LACP Bond laden',
            onApply: () => {
              setActiveTab('bond');
              setBondName('bond0');
              setBondMode('802.3ad');
              onNotify?.('LACP 802.3ad Bonding-Vorlage (bond0) vorbereitet.');
            },
          },
          {
            id: 'tpl-net-diag',
            title: 'Ping & DNS-Erreichbarkeitstest',
            description: 'Öffnet die integrierte Live-Netzwerkdiagnose für Gateway- und Resolver-Prüfung.',
            actionLabel: 'Diagnose öffnen',
            onApply: () => {
              setActiveTab('diag');
              setDiagKind('ping');
              setDiagTarget('1.1.1.1');
            },
          },
        ]}
        expertChecks={[
          {
            id: 'chk-net-networkctl',
            title: 'systemd-networkd Link-Status prüfen',
            description: 'Zeigt Carrier, IP-Adressen, Routen und DNS-Konfiguration aller Links.',
            command: 'networkctl status --all',
          },
          {
            id: 'chk-net-ip',
            title: 'Kompakte Interface- & IP-Übersicht',
            description: 'Listet alle aktiven NICs, VLANs, Bridges und IPv4/IPv6-CIDRs.',
            command: 'ip -br addr show',
          },
          {
            id: 'chk-net-bond',
            title: 'LACP-Bonding-Status im Kernel lesen',
            description: 'Prüft Slave-Links, MII-Status und Partner-LACP-Rate auf bond0.',
            command: 'cat /proc/net/bonding/bond0',
          },
        ]}
      />
      <section className={`rounded-xl border overflow-hidden ${surfaceCls}`}>
      <div className="px-6 py-4 border-b border-slate-200/80 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#050505] flex items-center justify-center">
            <Network className="w-4 h-4 text-sky-600 dark:text-sky-400" />
          </div>
          <div>
            <h2 className="text-base font-semibold tracking-tight">
              Live Netzwerk-Manager (VLAN, Bonding &amp; 60s-Rollback-Schutz)
            </h2>
            <p className={`text-xs ${mutedCls}`}>
              systemd-networkd Konfiguration mit serverseitigem 60-Sekunden-Anti-Aussperr-Rollback
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={!isLiveMode || loading}
          onClick={() => void loadStatus()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] hover:bg-slate-100 dark:hover:bg-white/[0.06] disabled:opacity-45"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Aktualisieren
        </button>
      </div>

      {!isLiveMode ? (
        <div className="p-6 text-sm text-slate-600 dark:text-slate-400 flex items-center gap-3">
          <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
          <span>
            Im Vorschau-Modus inaktiv. Verbinde das WebUI mit deinem Arch-Host, um
            systemd-networkd-Schnittstellen, 802.1Q VLANs, LACP-Bonds und Ping/DNS-Tests mit
            automatischem 60s-Rollback auszuführen.
          </span>
        </div>
      ) : (
        <div className="p-6 space-y-5">
          {/* Active 60s Rollback Countdown Banner */}
          {status?.pendingRollback && (
            <div className="p-4 rounded-lg border border-amber-500/40 bg-amber-500/10 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <Clock className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
                <div>
                  <div className="text-sm font-semibold text-amber-700 dark:text-amber-300">
                    Netzwerk-Änderung unbestätigt — Automatischer Rollback in{' '}
                    <span className="font-mono tabular-nums">{remainingSec}s</span>
                  </div>
                  <div className="text-xs text-amber-700/80 dark:text-amber-200/80">
                    Aktiv: {status.pendingRollback.description}. Bestätige jetzt, solange das WebUI
                    erreichbar ist.
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={busyKey !== null}
                  onClick={() => void runAction('confirm_apply', { action: 'confirm_apply' })}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Verbindung bestätigen
                </button>
                <button
                  type="button"
                  disabled={busyKey !== null}
                  onClick={() => void runAction('rollback_now', { action: 'rollback_now' })}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-amber-500/50 text-amber-700 dark:text-amber-300 hover:bg-amber-500/15"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Sofort zurückrollen
                </button>
              </div>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
          {feedback && (
            <div className="p-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{feedback}</span>
            </div>
          )}

          {/* KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className={`p-3.5 rounded-lg border ${subtleBgCls}`}>
              <div className={`text-[11px] uppercase tracking-wider ${mutedCls}`}>Standard-Gateway</div>
              <div className="mt-1 font-mono text-xs font-semibold truncate">
                {status?.defaultGateway || '—'}
              </div>
            </div>
            <div className={`p-3.5 rounded-lg border ${subtleBgCls}`}>
              <div className={`text-[11px] uppercase tracking-wider ${mutedCls}`}>DNS-Resolver</div>
              <div className="mt-1 font-mono text-xs font-semibold truncate">
                {status?.dnsServers.length ? status.dnsServers.join(', ') : '—'}
              </div>
            </div>
            <div className={`p-3.5 rounded-lg border ${subtleBgCls}`}>
              <div className={`text-[11px] uppercase tracking-wider ${mutedCls}`}>Schnittstellen</div>
              <div className="mt-1 font-mono text-xs font-semibold tabular-nums">
                {interfaces.length} aktiv · networkctl {status?.networkctlAvailable ? 'OK' : 'fehlt'}
              </div>
            </div>
          </div>

          {/* Sub-Navigation */}
          <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 dark:border-white/[0.08] pb-3">
            {(
              [
                { id: 'interfaces', label: 'Interfaces & IPv4', icon: Network },
                { id: 'vlan', label: '802.1Q VLAN', icon: Layers },
                { id: 'bond', label: 'LACP / Bonding', icon: Link2 },
                { id: 'diag', label: 'Ping & DNS-Test', icon: Activity },
              ] as const
            ).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                  activeTab === id
                    ? 'border-sky-500/60 bg-sky-500/10 text-sky-600 dark:text-sky-400'
                    : 'border-transparent hover:bg-slate-100 dark:hover:bg-white/[0.05] text-slate-600 dark:text-slate-400'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {label}
              </button>
            ))}
          </div>

          {activeTab === 'interfaces' && (
            <div className="space-y-4">
              <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-white/[0.08]">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-[#050505] text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-white/[0.08]">
                    <tr>
                      <th className="py-2.5 px-4 font-medium">Interface</th>
                      <th className="py-2.5 px-3 font-medium">Status</th>
                      <th className="py-2.5 px-3 font-medium">IPv4 / CIDR</th>
                      <th className="py-2.5 px-3 font-medium">MAC</th>
                      <th className="py-2.5 px-4 font-medium text-right">MTU / Link</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06] font-mono tabular-nums">
                    {interfaces.map((i) => (
                      <tr key={i.name} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.03]">
                        <td className="py-2.5 px-4 font-semibold text-slate-900 dark:text-slate-100">
                          {i.name}
                        </td>
                        <td className="py-2.5 px-3">
                          <span className={i.state === 'UP' ? 'text-emerald-500' : 'text-amber-500'}>
                            {i.state}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-sky-600 dark:text-sky-400">
                          {i.ipv4.length > 0 ? i.ipv4.join(', ') : '—'}
                        </td>
                        <td className={`py-2.5 px-3 ${mutedCls}`}>{i.mac}</td>
                        <td className="py-2.5 px-4 text-right">
                          {i.mtu} · {i.speedMbps ? `${i.speedMbps} Mbit/s` : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runAction('configure_interface', {
                    action: 'configure_interface',
                    iface: cfgIface,
                    mode: cfgMode,
                    address: cfgAddress,
                    gateway: cfgGateway,
                    dns: cfgDns,
                  });
                }}
                className={`p-4 rounded-lg border space-y-3 ${subtleBgCls}`}
              >
                <div className="text-xs font-semibold">
                  Schnittstelle konfigurieren (mit 60s-Rollback-Schutz)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                  <select
                    value={cfgIface}
                    onChange={(e) => setCfgIface(e.target.value)}
                    className={`px-3 py-2 text-xs font-mono rounded-lg border outline-none ${inputCls}`}
                  >
                    {interfaces.map((i) => (
                      <option key={i.name} value={i.name}>
                        {i.name}
                      </option>
                    ))}
                  </select>
                  <select
                    value={cfgMode}
                    onChange={(e) => setCfgMode(e.target.value === 'dhcp' ? 'dhcp' : 'static')}
                    className={`px-3 py-2 text-xs rounded-lg border outline-none ${inputCls}`}
                  >
                    <option value="static">Statische IPv4</option>
                    <option value="dhcp">DHCP automatisch</option>
                  </select>
                  {cfgMode === 'static' && (
                    <>
                      <input
                        type="text"
                        value={cfgAddress}
                        onChange={(e) => setCfgAddress(e.target.value)}
                        placeholder="192.168.1.50/24"
                        className={`px-3 py-2 text-xs font-mono rounded-lg border outline-none ${inputCls}`}
                      />
                      <input
                        type="text"
                        value={cfgGateway}
                        onChange={(e) => setCfgGateway(e.target.value)}
                        placeholder="Gateway (192.168.1.1)"
                        className={`px-3 py-2 text-xs font-mono rounded-lg border outline-none ${inputCls}`}
                      />
                      <input
                        type="text"
                        value={cfgDns}
                        onChange={(e) => setCfgDns(e.target.value)}
                        placeholder="DNS (1.1.1.1)"
                        className={`px-3 py-2 text-xs font-mono rounded-lg border outline-none ${inputCls}`}
                      />
                    </>
                  )}
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={busyKey !== null || !cfgIface}
                    className="px-4 py-2 text-xs font-medium rounded-lg bg-sky-600 hover:bg-sky-500 text-white disabled:opacity-45"
                  >
                    {busyKey === 'configure_interface'
                      ? 'Wende an…'
                      : 'Anwenden (60s-Bestätigung starten)'}
                  </button>
                </div>
              </form>
            </div>
          )}

          {activeTab === 'vlan' && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void runAction('create_vlan', {
                  action: 'create_vlan',
                  parent: vlanParent,
                  vlanId,
                  address: vlanAddress.trim(),
                });
              }}
              className={`p-4 rounded-lg border space-y-3 ${subtleBgCls}`}
            >
              <div className="text-xs font-semibold">
                Neues 802.1Q VLAN via systemd-networkd anlegen
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className={`block text-[11px] mb-1 ${mutedCls}`}>Basis-Interface</label>
                  <select
                    value={vlanParent}
                    onChange={(e) => setVlanParent(e.target.value)}
                    className={`w-full px-3 py-2 text-xs font-mono rounded-lg border outline-none ${inputCls}`}
                  >
                    {interfaces.map((i) => (
                      <option key={i.name} value={i.name}>
                        {i.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={`block text-[11px] mb-1 ${mutedCls}`}>VLAN-ID (1–4094)</label>
                  <input
                    type="number"
                    min={1}
                    max={4094}
                    value={vlanId}
                    onChange={(e) => setVlanId(Number(e.target.value))}
                    className={`w-full px-3 py-2 text-xs font-mono rounded-lg border outline-none ${inputCls}`}
                  />
                </div>
                <div>
                  <label className={`block text-[11px] mb-1 ${mutedCls}`}>
                    IPv4/CIDR (leer = DHCP)
                  </label>
                  <input
                    type="text"
                    value={vlanAddress}
                    onChange={(e) => setVlanAddress(e.target.value)}
                    placeholder="z. B. 10.20.0.10/24"
                    className={`w-full px-3 py-2 text-xs font-mono rounded-lg border outline-none ${inputCls}`}
                  />
                </div>
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={busyKey !== null || !vlanParent}
                  className="px-4 py-2 text-xs font-medium rounded-lg bg-sky-600 hover:bg-sky-500 text-white disabled:opacity-45"
                >
                  {busyKey === 'create_vlan' ? 'Erstelle VLAN…' : 'VLAN mit 60s-Schutz anlegen'}
                </button>
              </div>
            </form>
          )}

          {activeTab === 'bond' && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void runAction('create_bond', {
                  action: 'create_bond',
                  bondName,
                  bondMode,
                  members: bondMembers
                    .split(',')
                    .map((s) => s.trim())
                    .filter(Boolean),
                  address: bondAddress.trim(),
                });
              }}
              className={`p-4 rounded-lg border space-y-3 ${subtleBgCls}`}
            >
              <div className="text-xs font-semibold">
                Neues LACP / Link-Aggregation Bonding anlegen
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className={`block text-[11px] mb-1 ${mutedCls}`}>Bond-Name</label>
                  <input
                    type="text"
                    value={bondName}
                    onChange={(e) => setBondName(e.target.value)}
                    placeholder="bond0"
                    className={`w-full px-3 py-2 text-xs font-mono rounded-lg border outline-none ${inputCls}`}
                  />
                </div>
                <div>
                  <label className={`block text-[11px] mb-1 ${mutedCls}`}>Modus</label>
                  <select
                    value={bondMode}
                    onChange={(e) => setBondMode(e.target.value)}
                    className={`w-full px-3 py-2 text-xs font-mono rounded-lg border outline-none ${inputCls}`}
                  >
                    <option value="802.3ad">802.3ad (LACP)</option>
                    <option value="active-backup">active-backup (Failover)</option>
                    <option value="balance-rr">balance-rr</option>
                    <option value="balance-alb">balance-alb</option>
                  </select>
                </div>
                <div>
                  <label className={`block text-[11px] mb-1 ${mutedCls}`}>
                    Mitglieder (kommagetrennt)
                  </label>
                  <input
                    type="text"
                    value={bondMembers}
                    onChange={(e) => setBondMembers(e.target.value)}
                    placeholder="eno1, eno2"
                    className={`w-full px-3 py-2 text-xs font-mono rounded-lg border outline-none ${inputCls}`}
                  />
                </div>
                <div>
                  <label className={`block text-[11px] mb-1 ${mutedCls}`}>
                    IPv4/CIDR (leer = DHCP)
                  </label>
                  <input
                    type="text"
                    value={bondAddress}
                    onChange={(e) => setBondAddress(e.target.value)}
                    placeholder="192.168.1.50/24"
                    className={`w-full px-3 py-2 text-xs font-mono rounded-lg border outline-none ${inputCls}`}
                  />
                </div>
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={busyKey !== null}
                  className="px-4 py-2 text-xs font-medium rounded-lg bg-sky-600 hover:bg-sky-500 text-white disabled:opacity-45"
                >
                  {busyKey === 'create_bond' ? 'Aktiviere Bond…' : 'Bond mit 60s-Schutz aktivieren'}
                </button>
              </div>
            </form>
          )}

          {activeTab === 'diag' && (
            <div className="space-y-4">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runAction('run_diag', {
                    action: 'run_diag',
                    kind: diagKind,
                    target: diagTarget.trim(),
                  });
                }}
                className={`p-4 rounded-lg border flex flex-wrap items-center gap-3 ${subtleBgCls}`}
              >
                <select
                  value={diagKind}
                  onChange={(e) => setDiagKind(e.target.value === 'dns' ? 'dns' : 'ping')}
                  className={`px-3 py-2 text-xs rounded-lg border outline-none ${inputCls}`}
                >
                  <option value="ping">ICMP Ping (3 Pakete)</option>
                  <option value="dns">DNS-Auflösung (getent hosts)</option>
                </select>
                <input
                  type="text"
                  value={diagTarget}
                  onChange={(e) => setDiagTarget(e.target.value)}
                  placeholder="IP oder Hostname (z. B. 1.1.1.1)"
                  className={`flex-1 min-w-[200px] px-3 py-2 text-xs font-mono rounded-lg border outline-none ${inputCls}`}
                />
                <button
                  type="submit"
                  disabled={busyKey !== null || !diagTarget.trim()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-sky-600 hover:bg-sky-500 text-white disabled:opacity-45"
                >
                  <Globe className="w-3.5 h-3.5" />
                  {busyKey === 'run_diag' ? 'Teste…' : 'Diagnose starten'}
                </button>
              </form>

              {diagOutput && (
                <div className="rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-950 text-slate-200 p-4">
                  <div className="flex items-center gap-1.5 text-xs text-slate-400 mb-2">
                    <Terminal className="w-3.5 h-3.5" />
                    <span>Live-Diagnose-Ausgabe</span>
                  </div>
                  <pre className="text-[11px] font-mono leading-relaxed overflow-x-auto whitespace-pre-wrap">
                    {diagOutput}
                  </pre>
                </div>
              )}
            </div>
          )}
        </div>
      )}
      </section>
    </div>
  );
};
