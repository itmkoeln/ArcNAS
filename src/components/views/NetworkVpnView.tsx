import React, { useEffect, useState } from 'react';
import {
  Network,
  Shield,
  Cpu,
  Plus,
  QrCode,
  Copy,
  Check,
  X,
  Globe,
  Lock,
  Upload,
  Trash2,
  Eye,
  EyeOff,
  FileCode2,
  ShieldCheck,
  Gauge,
  Power,
  MonitorSmartphone,
  Activity,
  Search,
  Terminal,
} from 'lucide-react';
import {
  IntrusionPreventionConfig,
  NasState,
  NetworkBond,
  NetworkVlan,
  OpenVpnClientProfile,
  TailscaleClientConfig,
  WireGuardClientProfile,
  WireGuardConfig,
  WireGuardPeer,
} from '../../types/nas';
import {
  generateOpenVpnClientConf,
  generateTailscaleUpCommand,
  generateWireGuardClientConf,
  generateWireGuardConf,
} from '../../utils/archConfigGenerators';
import { LiveNetworkRollbackPanel } from './LiveNetworkRollbackPanel';
import { FirewallVpnLivePanel } from './FirewallVpnLivePanel';
import { SpeedtestPanel } from './SpeedtestPanel';
import { WakeOnLanPanel } from './WakeOnLanPanel';
import { NetworkGuardPanel } from './NetworkGuardPanel';
import { LineMonitorPanel } from './LineMonitorPanel';
import { ZeroTierPanel } from './ZeroTierPanel';
import { LanJumpConsolePanel } from './LanJumpConsolePanel';
import { LiveTrafficTopologyPanel } from './LiveTrafficTopologyPanel';
import { SmartEnergyWolPanel } from './SmartEnergyWolPanel';
import { NetworkDiagnosticsPanel } from './NetworkDiagnosticsPanel';
import { NetworkQosDnsPanel } from './NetworkQosDnsPanel';
import { LiveWireGuardPeerManagerPanel } from './LiveWireGuardPeerManagerPanel';
import { LiveFirewallGuardPanel } from './LiveFirewallGuardPanel';
import { LiveNginxProxyTlsPanel } from './LiveNginxProxyTlsPanel';
import { executeHostAction, LiveConnectionMode } from '../../utils/liveHostClient';
import { LiveNetworkVpnBar } from './LiveSubsystemBar';
import { useExperienceMode } from '../../context/ExperienceModeContext';

interface NetworkVpnViewProps {
  state: NasState;
  onUpdateMtu: (nicId: string, mtu: number) => void;
  onToggleNicDriverAutoload: (driverId: string) => void;
  onUpdateWireGuard: (cfg: WireGuardConfig) => void;
  onUpdateWireGuardClients: (clients: WireGuardClientProfile[]) => void;
  onUpdateTailscale: (cfg: TailscaleClientConfig) => void;
  onUpdateOpenVpnClients: (clients: OpenVpnClientProfile[]) => void;
  onUpdateNetworkBonds: (bonds: NetworkBond[]) => void;
  onUpdateNetworkVlans: (vlans: NetworkVlan[]) => void;
  onUpdateIntrusionPrevention?: (cfg: IntrusionPreventionConfig) => void;
  onNotify: (msg: string) => void;
  connectionMode?: LiveConnectionMode;
  adminToken?: string | null;
  onRequireAuth?: () => void;
  onRefreshLiveHost?: () => void;
  initialSubTab?: string | null;
}

type NetworkTabId = 'vpn-clients' | 'wg-server' | 'zerotier' | 'jump-console' | 'reverse-proxy' | 'qos-dns' | 'net-diag' | 'interfaces' | 'bonds-vlans' | 'firewall-ips' | 'traffic-topology' | 'device-guard' | 'wol' | 'line-monitor' | 'speedtest' | 'drivers';
const VALID_NETWORK_TABS = new Set<string>(['vpn-clients', 'wg-server', 'zerotier', 'jump-console', 'reverse-proxy', 'qos-dns', 'net-diag', 'interfaces', 'bonds-vlans', 'firewall-ips', 'traffic-topology', 'device-guard', 'wol', 'line-monitor', 'speedtest', 'drivers']);

function makeFakeWgKey(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let out = '';
  for (let i = 0; i < 43; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return `${out}=`;
}

const WgQrPreview: React.FC<{ seed: string }> = ({ seed }) => {
  const size = 21;
  const cells: boolean[][] = Array.from({ length: size }, (_, r) =>
    Array.from({ length: size }, (_, c) => {
      const inFinder =
        (r < 7 && c < 7) || (r < 7 && c >= size - 7) || (r >= size - 7 && c < 7);
      if (inFinder) {
        const lr = r >= size - 7 ? r - (size - 7) : r;
        const lc = c >= size - 7 ? c - (size - 7) : c;
        return (
          lr === 0 || lr === 6 || lc === 0 || lc === 6 || (lr >= 2 && lr <= 4 && lc >= 2 && lc <= 4)
        );
      }
      const code = seed.charCodeAt((r * size + c) % seed.length);
      return (code + r * 7 + c * 13) % 3 !== 0;
    })
  );

  return (
    <svg viewBox={`0 0 ${size} ${size}`} className="w-40 h-40 bg-white p-2 rounded-lg border border-slate-200">
      {cells.map((row, r) =>
        row.map((on, c) =>
          on ? <rect key={`${r}-${c}`} x={c} y={r} width={1} height={1} fill="#0f172a" /> : null
        )
      )}
    </svg>
  );
};

export const NetworkVpnView: React.FC<NetworkVpnViewProps> = ({
  state,
  onUpdateMtu,
  onToggleNicDriverAutoload,
  onUpdateWireGuard,
  onUpdateWireGuardClients,
  onUpdateTailscale,
  onUpdateOpenVpnClients,
  onUpdateNetworkBonds,
  onUpdateNetworkVlans,
  onUpdateIntrusionPrevention,
  onNotify,
  connectionMode = 'preview',
  adminToken = null,
  onRequireAuth,
  onRefreshLiveHost,
  initialSubTab = null,
}) => {
  const { isDailyMode, setExperienceMode } = useExperienceMode();
  const [tab, setTab] = useState<NetworkTabId>(() =>
    initialSubTab && VALID_NETWORK_TABS.has(initialSubTab) ? (initialSubTab as NetworkTabId) : 'vpn-clients'
  );

  useEffect(() => {
    if (initialSubTab && VALID_NETWORK_TABS.has(initialSubTab)) {
      setTab(initialSubTab as NetworkTabId);
    }
  }, [initialSubTab]);
  const [clientProto, setClientProto] = useState<'wireguard' | 'tailscale' | 'openvpn'>('wireguard');
  const [driverVendor, setDriverVendor] = useState<string>('ALLE');
  const [copied, setCopied] = useState(false);

  // Modals
  const [showPeerModal, setShowPeerModal] = useState(false);
  const [qrPeer, setQrPeer] = useState<WireGuardPeer | null>(null);
  const [showWgClientModal, setShowWgClientModal] = useState(false);
  const [showOvpnModal, setShowOvpnModal] = useState(false);
  const [previewModal, setPreviewModal] = useState<{ title: string; content: string } | null>(null);
  const [showTsKey, setShowTsKey] = useState(false);

  // WG Server Peer form
  const [peerName, setPeerName] = useState('');
  const [peerIp, setPeerIp] = useState('10.66.0.20/32');
  const [peerEndpoint, setPeerEndpoint] = useState('Dynamisch');
  const [peerPsk, setPeerPsk] = useState(true);

  // WG Client form / paste import
  const [wgcName, setWgcName] = useState('');
  const [wgcIface, setWgcIface] = useState('wg-client1');
  const [wgcEndpoint, setWgcEndpoint] = useState('vpn.remote-site.de:51820');
  const [wgcAddr, setWgcAddr] = useState('10.90.0.5/32');
  const [wgcAllowed, setWgcAllowed] = useState('0.0.0.0/0');
  const [wgcDns, setWgcDns] = useState('1.1.1.1');
  const [wgcKillSwitch, setWgcKillSwitch] = useState(true);
  const [wgcRawImport, setWgcRawImport] = useState('');

  // OpenVPN Client form / .ovpn paste import
  const [ovpnName, setOvpnName] = useState('');
  const [ovpnHost, setOvpnHost] = useState('vpn.standort-west.de');
  const [ovpnPort, setOvpnPort] = useState(1194);
  const [ovpnProto, setOvpnProto] = useState<'udp' | 'tcp'>('udp');
  const [ovpnCipher, setOvpnCipher] = useState<OpenVpnClientProfile['cipher']>('AES-256-GCM');
  const [ovpnAuth, setOvpnAuth] = useState<OpenVpnClientProfile['authType']>('Zertifikat + TLS-Crypt');
  const [ovpnUser, setOvpnUser] = useState('');
  const [ovpnNoPull, setOvpnNoPull] = useState(true);
  const [ovpnRaw, setOvpnRaw] = useState('');

  const wg = state.wireguard;
  const ts = state.tailscale;
  const wgConfText = generateWireGuardConf(state);
  const tsCommand = generateTailscaleUpCommand(state);

  const [driverQuery, setDriverQuery] = useState('');
  const vendors = ['ALLE', ...Array.from(new Set(state.nicDrivers.map((d) => d.vendor)))];
  const filteredDrivers = state.nicDrivers.filter((d) => {
    if (driverVendor !== 'ALLE' && d.vendor !== driverVendor) return false;
    const q = driverQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      d.moduleName.toLowerCase().includes(q) ||
      d.chipsets.toLowerCase().includes(q) ||
      d.vendor.toLowerCase().includes(q) ||
      d.archPackage.toLowerCase().includes(q)
    );
  });

  const activeClientsTotal =
    state.wireguardClients.filter((c) => c.connected).length +
    (ts.connected ? 1 : 0) +
    state.openVpnClients.filter((o) => o.connected).length;

  const handleAddPeer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!peerName.trim()) return;
    let publicKey = makeFakeWgKey();
    if (connectionMode === 'live-host') {
      try {
        const res = await executeHostAction(adminToken, 'wireguard_peer_action', {
          subAction: 'genkey',
        });
        const parsed = res.output ? (JSON.parse(res.output) as { publicKey?: string }) : {};
        if (!parsed.publicKey) {
          onNotify('WireGuard-Schlüsselpaar konnte vom Host nicht erzeugt werden.');
          return;
        }
        publicKey = parsed.publicKey;
      } catch (err) {
        if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
          onRequireAuth?.();
          onNotify('Admin-Anmeldung erforderlich, um ein echtes WireGuard-Schlüsselpaar zu erzeugen.');
          return;
        }
        onNotify(
          `WireGuard genkey fehlgeschlagen: ${err instanceof Error ? err.message : 'Unbekannter Fehler'}`
        );
        return;
      }
    }
    const newPeer: WireGuardPeer = {
      id: `wg-peer-${Date.now()}`,
      name: peerName.trim(),
      publicKey,
      presharedKeyEnabled: peerPsk,
      allowedIps: peerIp.trim(),
      endpoint: peerEndpoint.trim() || 'Dynamisch',
      persistentKeepalive: 25,
      enabled: true,
      lastHandshake: 'Bereit für Handshake',
      rxMb: 0,
      txMb: 0,
    };
    onUpdateWireGuard({ ...wg, peers: [newPeer, ...wg.peers] });
    setPeerName('');
    setShowPeerModal(false);
    onNotify(`WireGuard Server-Peer "${newPeer.name}" erstellt.`);
  };

  const handleAddWgClient = (e: React.FormEvent) => {
    e.preventDefault();
    let parsedEndpoint = wgcEndpoint.trim();
    let parsedAddr = wgcAddr.trim();
    let parsedAllowed = wgcAllowed.trim();
    let parsedPubKey = connectionMode === 'live-host' ? '' : makeFakeWgKey();
    let parsedDns = wgcDns.trim();

    if (wgcRawImport.trim()) {
      const ep = wgcRawImport.match(/Endpoint\s*=\s*(.+)/i);
      const addr = wgcRawImport.match(/Address\s*=\s*(.+)/i);
      const allow = wgcRawImport.match(/AllowedIPs\s*=\s*(.+)/i);
      const pk = wgcRawImport.match(/PublicKey\s*=\s*(.+)/i);
      const dns = wgcRawImport.match(/DNS\s*=\s*(.+)/i);
      if (ep) parsedEndpoint = ep[1].trim();
      if (addr) parsedAddr = addr[1].trim();
      if (allow) parsedAllowed = allow[1].trim();
      if (pk) parsedPubKey = pk[1].trim();
      if (dns) parsedDns = dns[1].trim();
    }

    if (connectionMode === 'live-host' && !parsedPubKey) {
      onNotify(
        'Bitte eine gültige WireGuard-.conf mit „PublicKey = ...“ einfügen, um einen Live-Client anzulegen.'
      );
      return;
    }

    const nextClient: WireGuardClientProfile = {
      id: `wgc-${Date.now()}`,
      name: wgcName.trim() || `WireGuard Tunnel (${parsedEndpoint.split(':')[0]})`,
      interfaceName: wgcIface.trim().toLowerCase().replace(/[^a-z0-9-_]/g, '') || 'wg-cli',
      endpoint: parsedEndpoint,
      addressCidr: parsedAddr,
      serverPublicKey: parsedPubKey,
      allowedIps: parsedAllowed,
      dns: parsedDns,
      persistentKeepalive: 25,
      presharedKeyEnabled: wgcRawImport.includes('PresharedKey'),
      killSwitch: wgcKillSwitch,
      autostart: true,
      connected: connectionMode !== 'live-host',
      lastHandshake: connectionMode === 'live-host' ? 'Konfiguriert' : 'Gerade verbunden',
      rxMb: 0,
      txMb: 0,
      rawConfig: wgcRawImport.trim() || undefined,
    };
    onUpdateWireGuardClients([nextClient, ...state.wireguardClients]);
    setWgcName('');
    setWgcRawImport('');
    setShowWgClientModal(false);
    onNotify(
      connectionMode === 'live-host'
        ? `WireGuard Client "${nextClient.name}" gespeichert.`
        : `WireGuard Client "${nextClient.name}" gespeichert und verbunden.`
    );
  };

  const handleAddOvpnClient = (e: React.FormEvent) => {
    e.preventDefault();
    let host = ovpnHost.trim();
    let port = ovpnPort;
    let proto = ovpnProto;

    if (ovpnRaw.trim()) {
      const rem = ovpnRaw.match(/remote\s+([^\s]+)\s+(\d+)/i);
      const pr = ovpnRaw.match(/proto\s+(udp|tcp)/i);
      if (rem) {
        host = rem[1];
        port = Number(rem[2]) || 1194;
      }
      if (pr) proto = pr[1].toLowerCase() as 'udp' | 'tcp';
    }

    const nextProfile: OpenVpnClientProfile = {
      id: `ovpn-${Date.now()}`,
      name: ovpnName.trim() || `OpenVPN (${host})`,
      remoteHost: host,
      port,
      protocol: proto,
      cipher: ovpnCipher,
      authType: ovpnRaw.trim() ? 'Inline .ovpn' : ovpnAuth,
      username: ovpnUser.trim() || 'arctis-client',
      routeNoPull: ovpnNoPull,
      killSwitch: true,
      autostart: true,
      connected: connectionMode !== 'live-host',
      assignedIp:
        connectionMode === 'live-host'
          ? '—'
          : `10.99.${Math.floor(10 + Math.random() * 80)}.${Math.floor(2 + Math.random() * 200)}`,
      rawOvpnSnippet: ovpnRaw.trim() || undefined,
    };
    onUpdateOpenVpnClients([nextProfile, ...state.openVpnClients]);
    setOvpnName('');
    setOvpnRaw('');
    setShowOvpnModal(false);
    onNotify(`OpenVPN Client "${nextProfile.name}" angelegt (openvpn-client@ Service bereit).`);
  };

  const copyText = (text: string, label: string) => {
    navigator.clipboard?.writeText(text);
    setCopied(true);
    onNotify(`${label} in die Zwischenablage kopiert.`);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="space-y-6">
      <LiveNetworkVpnBar
        connectionMode={connectionMode}
        adminToken={adminToken}
        onRequireAuth={onRequireAuth}
        onNotify={onNotify}
        interfaces={state.networkInterfaces.map((n) => n.name)}
        onRefreshLiveHost={onRefreshLiveHost}
      />

      {/* Main Navigation Tabs */}
      {(() => {
        const showNetTab = (id: NetworkTabId) =>
          !isDailyMode ||
          id === tab ||
          id === 'interfaces' ||
          id === 'vpn-clients' ||
          id === 'firewall-ips' ||
          id === 'speedtest';
        const hiddenNetCount = isDailyMode
          ? (
              [
                'vpn-clients',
                'wg-server',
                'zerotier',
                'jump-console',
                'interfaces',
                'bonds-vlans',
                'firewall-ips',
                'device-guard',
                'traffic-topology',
                'wol',
                'line-monitor',
                'speedtest',
                'reverse-proxy',
                'qos-dns',
                'net-diag',
                'drivers',
              ] as NetworkTabId[]
            ).filter((id) => !showNetTab(id)).length
          : 0;
        return (
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-[#111111] rounded-lg">
          {showNetTab('vpn-clients') && (
          <button
            type="button"
            onClick={() => setTab('vpn-clients')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === 'vpn-clients'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            VPN Clients ({activeClientsTotal} aktiv)
          </button>
          )}
          {showNetTab('wg-server') && (
          <button
            type="button"
            onClick={() => setTab('wg-server')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === 'wg-server'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            WireGuard Server ({wg.peers.length} Peers)
          </button>
          )}
          {showNetTab('zerotier') && (
          <button
            type="button"
            onClick={() => setTab('zerotier')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
              tab === 'zerotier'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Globe className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
            ZeroTier SD-WAN
          </button>
          )}
          {showNetTab('jump-console') && (
          <button
            type="button"
            onClick={() => setTab('jump-console')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
              tab === 'jump-console'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Terminal className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />
            LAN-Sprungbrett
          </button>
          )}
          {showNetTab('interfaces') && (
          <button
            type="button"
            onClick={() => setTab('interfaces')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === 'interfaces'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Netzwerkschnittstellen ({state.networkInterfaces.length})
          </button>
          )}
          {showNetTab('bonds-vlans') && (
          <button
            type="button"
            onClick={() => setTab('bonds-vlans')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === 'bonds-vlans'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            LACP &amp; VLANs ({state.networkBonds.length + state.networkVlans.length})
          </button>
          )}
          {showNetTab('firewall-ips') && (
          <button
            type="button"
            onClick={() => setTab('firewall-ips')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
              tab === 'firewall-ips'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            Schutzschild &amp; Firewall
          </button>
          )}
          {showNetTab('device-guard') && (
          <button
            type="button"
            onClick={() => setTab('device-guard')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
              tab === 'device-guard'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <MonitorSmartphone className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
            Geräte-Wächter
          </button>
          )}
          {showNetTab('traffic-topology') && (
          <button
            type="button"
            onClick={() => setTab('traffic-topology')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
              tab === 'traffic-topology'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Network className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
            Live-Traffic-Topologie
          </button>
          )}
          {showNetTab('wol') && (
          <button
            type="button"
            onClick={() => setTab('wol')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
              tab === 'wol'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Power className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            Wake-on-LAN
          </button>
          )}
          {showNetTab('line-monitor') && (
          <button
            type="button"
            onClick={() => setTab('line-monitor')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
              tab === 'line-monitor'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Activity className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
            Leitungs-Protokoll
          </button>
          )}
          {showNetTab('speedtest') && (
          <button
            type="button"
            onClick={() => setTab('speedtest')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
              tab === 'speedtest'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Gauge className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
            LAN- &amp; NAS-Speedtest
          </button>
          )}
          {showNetTab('reverse-proxy') && (
          <button
            type="button"
            onClick={() => setTab('reverse-proxy')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
              tab === 'reverse-proxy'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Globe className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            HTTPS Reverse-Proxy
          </button>
          )}
          {showNetTab('qos-dns') && (
          <button
            type="button"
            onClick={() => setTab('qos-dns')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
              tab === 'qos-dns'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Gauge className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            LAN-DNS &amp; QoS
          </button>
          )}
          {showNetTab('net-diag') && (
          <button
            type="button"
            onClick={() => setTab('net-diag')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
              tab === 'net-diag'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Search className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
            LAN-Diagnose
          </button>
          )}
          {showNetTab('drivers') && (
          <button
            type="button"
            onClick={() => setTab('drivers')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === 'drivers'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            NIC-Treiber-Center ({state.nicDrivers.length})
          </button>
          )}
          {hiddenNetCount > 0 && (
            <button
              type="button"
              onClick={() => setExperienceMode('expert')}
              className="px-2.5 py-1.5 text-xs font-medium rounded-md border border-dashed border-slate-300 dark:border-white/[0.16] text-slate-600 dark:text-slate-300 hover:border-[#0067C0] hover:text-[#0067C0] dark:hover:text-[#4CC2FF] transition-colors whitespace-nowrap shrink-0"
            >
              + {hiddenNetCount} Experten-Tabs
            </button>
          )}
        </div>

        {tab === 'wg-server' && (
          <button
            type="button"
            onClick={() => setShowPeerModal(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Server-Peer anlegen
          </button>
        )}
      </div>
        );
      })()}

      {/* TAB ZEROTIER SD-WAN */}
      {tab === 'zerotier' && (
        <ZeroTierPanel token={adminToken} onNotify={onNotify} />
      )}

      {/* TAB LAN JUMP CONSOLE */}
      {tab === 'jump-console' && (
        <LanJumpConsolePanel
          token={adminToken}
          connectionMode={connectionMode}
          onNotify={onNotify}
          onRequireAuth={onRequireAuth}
        />
      )}

      {/* TAB HTTPS REVERSE-PROXY & SUBDOMAIN-ROUTER (v2.87.0 Local-CA TLS Live-Engine) */}
      {tab === 'reverse-proxy' && (
        <LiveNginxProxyTlsPanel
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={onRequireAuth}
          onNotify={onNotify}
        />
      )}

      {/* TAB LAN-DNS & NETZWERK-QoS (v2.84.0) */}
      {tab === 'qos-dns' && (
        <NetworkQosDnsPanel
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={onRequireAuth}
          onNotify={onNotify}
        />
      )}

      {/* TAB LAN-DIAGNOSE-TOOLKIT (v2.81.0) */}
      {tab === 'net-diag' && (
        <NetworkDiagnosticsPanel
          liveConnected={connectionMode === 'live-host'}
          liveAuthToken={adminToken}
          onAddLog={(_t, _s, msg) => onNotify(msg)}
        />
      )}

      {/* TAB DEVICE GUARD */}
      {tab === 'device-guard' && (
        <NetworkGuardPanel
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={onRequireAuth}
          onNotify={onNotify}
        />
      )}

      {/* TAB LIVE-TRAFFIC-TOPOLOGIE */}
      {tab === 'traffic-topology' && (
        <LiveTrafficTopologyPanel
          liveConnected={connectionMode === 'live-host'}
          liveAuthToken={adminToken}
          onAddLog={(_t, _s, msg) => onNotify(msg)}
        />
      )}

      {/* TAB WAKE-ON-LAN */}
      {tab === 'wol' && (
        <div className="space-y-6">
          <WakeOnLanPanel
            connectionMode={connectionMode}
            adminToken={adminToken}
            onRequireAuth={onRequireAuth}
            onNotify={onNotify}
          />
          <SmartEnergyWolPanel
            liveConnected={connectionMode === 'live-host'}
            liveAuthToken={adminToken}
            onAddLog={(_t, _s, msg) => onNotify(msg)}
          />
        </div>
      )}

      {/* TAB LEITUNGS-PROTOKOLL & INTERNET-AUSFALL-WÄCHTER */}
      {tab === 'line-monitor' && (
        <LineMonitorPanel
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={onRequireAuth}
          onNotify={onNotify}
        />
      )}

      {/* TAB SPEEDTEST */}
      {tab === 'speedtest' && (
        <SpeedtestPanel
          state={state}
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={onRequireAuth}
          onNotify={onNotify}
        />
      )}

      {/* TAB 0: VPN CLIENTS (WIREGUARD CLIENT · TAILSCALE · OPENVPN) */}
      {tab === 'vpn-clients' && (
        <div className="space-y-6">
          {/* Protocol Switcher Bar */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <button
              type="button"
              onClick={() => setClientProto('wireguard')}
              className={`text-left p-4 rounded-xl border transition-colors ${
                clientProto === 'wireguard'
                  ? 'bg-white dark:bg-[#0A0A0A] border-[#0067C0] dark:border-[#4CC2FF]'
                  : 'bg-white dark:bg-[#0A0A0A] border-slate-200 dark:border-white/[0.09] hover:border-slate-300 dark:hover:border-white/20'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-slate-900 dark:text-white">
                  WireGuard Client
                </span>
                <span className="text-xs font-mono text-emerald-700 dark:text-emerald-400">
                  {state.wireguardClients.filter((c) => c.connected).length}/{state.wireguardClients.length} aktiv
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Ausgehende Tunnel (wg-quick), .conf-Import &amp; nftables Kill-Switch
              </p>
            </button>

            <button
              type="button"
              onClick={() => setClientProto('tailscale')}
              className={`text-left p-4 rounded-xl border transition-colors ${
                clientProto === 'tailscale'
                  ? 'bg-white dark:bg-[#0A0A0A] border-[#0067C0] dark:border-[#4CC2FF]'
                  : 'bg-white dark:bg-[#0A0A0A] border-slate-200 dark:border-white/[0.09] hover:border-slate-300 dark:hover:border-white/20'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-slate-900 dark:text-white">
                  Tailscale / Headscale
                </span>
                <span
                  className={`text-xs font-mono ${
                    ts.connected
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-slate-400'
                  }`}
                >
                  {ts.connected ? ts.tailscaleIp : 'Getrennt'}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Zero-Config Mesh VPN, Subnet-Router, Exit-Node &amp; Tailscale SSH
              </p>
            </button>

            <button
              type="button"
              onClick={() => setClientProto('openvpn')}
              className={`text-left p-4 rounded-xl border transition-colors ${
                clientProto === 'openvpn'
                  ? 'bg-white dark:bg-[#0A0A0A] border-[#0067C0] dark:border-[#4CC2FF]'
                  : 'bg-white dark:bg-[#0A0A0A] border-slate-200 dark:border-white/[0.09] hover:border-slate-300 dark:hover:border-white/20'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-slate-900 dark:text-white">
                  OpenVPN Client
                </span>
                <span className="text-xs font-mono text-emerald-700 dark:text-emerald-400">
                  {state.openVpnClients.filter((o) => o.connected).length}/{state.openVpnClients.length} aktiv
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                .ovpn Profil-Import, TLS-Crypt, Split-Tunnel &amp; openvpn-client@
              </p>
            </button>
          </div>

          {/* SUB-PANEL A: WIREGUARD CLIENTS */}
          {clientProto === 'wireguard' && (
            <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-100 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                    WireGuard Client-Verbindungen (Ausgehende Tunnel)
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Verbindet das NAS als Client mit externen Standorten, Backup-Servern oder VPN-Gateways.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowWgClientModal(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg whitespace-nowrap shrink-0"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Client hinzufügen / .conf importieren
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 dark:bg-[#050505] text-xs text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-white/[0.08]">
                    <tr>
                      <th className="py-2.5 px-6 font-medium">Profil &amp; Endpoint</th>
                      <th className="py-2.5 px-4 font-medium">Tunnel-IP &amp; Routen</th>
                      <th className="py-2.5 px-4 font-medium">Schutz &amp; Start</th>
                      <th className="py-2.5 px-4 font-medium text-right">Transfer (RX / TX)</th>
                      <th className="py-2.5 px-6 font-medium text-right">Steuerung</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-white/[0.07]">
                    {state.wireguardClients.map((client) => (
                      <tr key={client.id} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.04]">
                        <td className="py-3.5 px-6">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {client.name}
                          </div>
                          <div className="text-xs font-mono text-slate-500">
                            {client.interfaceName} · {client.endpoint}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-xs font-mono">
                          <div className="text-slate-800 dark:text-slate-200">{client.addressCidr}</div>
                          <div className="text-slate-500 truncate max-w-[210px]">
                            Allowed: {client.allowedIps}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-slate-400">
                          <div>
                            {client.killSwitch ? 'Kill-Switch An' : 'Kein Kill-Switch'} ·{' '}
                            {client.autostart ? 'Autostart' : 'Manuell'}
                          </div>
                          <div className="font-mono text-[11px] text-slate-500">
                            {client.lastHandshake}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                          {(client.rxMb / 1024).toFixed(2)} / {(client.txMb / 1024).toFixed(2)} GB
                        </td>
                        <td className="py-3.5 px-6 text-right">
                          <div className="inline-flex items-center gap-2.5">
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewModal({
                                  title: `/etc/wireguard/${client.interfaceName}.conf`,
                                  content: generateWireGuardClientConf(client),
                                })
                              }
                              className="inline-flex items-center gap-1 text-xs font-medium text-[#0067C0] dark:text-[#4CC2FF] hover:underline"
                            >
                              <FileCode2 className="w-3.5 h-3.5" />
                              .conf
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const nextConnected = !client.connected;
                                onUpdateWireGuardClients(
                                  state.wireguardClients.map((c) =>
                                    c.id === client.id
                                      ? {
                                          ...c,
                                          connected: nextConnected,
                                          lastHandshake: nextConnected
                                            ? 'vor wenigen Sekunden'
                                            : 'Getrennt',
                                        }
                                      : c
                                  )
                                );
                                onNotify(
                                  nextConnected
                                    ? `WireGuard Client "${client.name}" verbunden (wg-quick up ${client.interfaceName}).`
                                    : `WireGuard Client "${client.name}" getrennt.`
                                );
                              }}
                              className={`px-2.5 py-1 text-xs font-semibold rounded-md border ${
                                client.connected
                                  ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400'
                                  : 'border-slate-200 dark:border-white/[0.14] text-slate-500'
                              }`}
                            >
                              {client.connected ? 'Verbunden' : 'Verbinden'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                onUpdateWireGuardClients(
                                  state.wireguardClients.filter((c) => c.id !== client.id)
                                );
                                onNotify(`WireGuard Client "${client.name}" entfernt.`);
                              }}
                              aria-label="Client löschen"
                              className="p-1 text-slate-400 hover:text-red-500"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* SUB-PANEL B: TAILSCALE / HEADSCALE CLIENT */}
          {clientProto === 'tailscale' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <section className="lg:col-span-2 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-100 dark:border-white/[0.08]">
                  <div>
                    <div className="flex items-center gap-2">
                      <Globe className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                      <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                        Tailscale Mesh VPN Client (inkl. Headscale Support)
                      </h2>
                    </div>
                    <p className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-1">
                      {ts.magicDnsName} · Tailscale IP {ts.tailscaleIp} · {ts.connectedPeersCount} Peers im Tailnet
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      const next = !ts.connected;
                      onUpdateTailscale({ ...ts, connected: next, enabled: true });
                      onNotify(
                        next
                          ? `Tailscale Client mit ${ts.tailnetName} verbunden (${ts.tailscaleIp}).`
                          : 'Tailscale Client getrennt (tailscale down).'
                      );
                    }}
                    className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg border whitespace-nowrap shrink-0 ${
                      ts.connected
                        ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400'
                        : 'border-slate-200 dark:border-white/[0.14] text-slate-500'
                    }`}
                  >
                    {ts.connected ? 'Tailscale: Verbunden' : 'Mit Tailnet verbinden'}
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div>
                    <label className="block text-slate-500 dark:text-slate-400 mb-1">
                      Control / Login Server (Tailscale oder Headscale)
                    </label>
                    <input
                      type="text"
                      value={ts.controlServerUrl}
                      onChange={(e) =>
                        onUpdateTailscale({ ...ts, controlServerUrl: e.target.value })
                      }
                      className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 dark:text-slate-400 mb-1">
                      Pre-Auth Key (Headless Anmeldung)
                    </label>
                    <div className="relative">
                      <input
                        type={showTsKey ? 'text' : 'password'}
                        value={ts.authKey}
                        onChange={(e) => onUpdateTailscale({ ...ts, authKey: e.target.value })}
                        placeholder="tskey-auth-..."
                        className="w-full px-3 py-2 pr-9 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-slate-100"
                      />
                      <button
                        type="button"
                        onClick={() => setShowTsKey((v) => !v)}
                        aria-label="Auth Key anzeigen"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
                      >
                        {showTsKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="block text-slate-500 dark:text-slate-400 mb-1">
                      Subnet-Router Routen (--advertise-routes)
                    </label>
                    <input
                      type="text"
                      value={ts.advertiseRoutes}
                      onChange={(e) =>
                        onUpdateTailscale({ ...ts, advertiseRoutes: e.target.value })
                      }
                      placeholder="10.10.20.0/24, 192.168.10.0/24"
                      className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 dark:text-slate-400 mb-1">
                      Externen Exit-Node nutzen (optional IP)
                    </label>
                    <input
                      type="text"
                      value={ts.useExitNodeIp}
                      onChange={(e) =>
                        onUpdateTailscale({ ...ts, useExitNodeIp: e.target.value })
                      }
                      placeholder="z. B. 100.64.0.12 (leer = direkter Ausstieg)"
                      className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 text-xs">
                  <label className="flex items-center gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={ts.acceptRoutes}
                      onChange={(e) =>
                        onUpdateTailscale({ ...ts, acceptRoutes: e.target.checked })
                      }
                      className="accent-[#0067C0] dark:accent-[#4CC2FF]"
                    />
                    <span>Fremde Subnet-Routen akzeptieren (--accept-routes)</span>
                  </label>
                  <label className="flex items-center gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={ts.advertiseExitNode}
                      onChange={(e) =>
                        onUpdateTailscale({ ...ts, advertiseExitNode: e.target.checked })
                      }
                      className="accent-[#0067C0] dark:accent-[#4CC2FF]"
                    />
                    <span>NAS als Exit-Node anbieten (--advertise-exit-node)</span>
                  </label>
                  <label className="flex items-center gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={ts.enableTailscaleSsh}
                      onChange={(e) =>
                        onUpdateTailscale({ ...ts, enableTailscaleSsh: e.target.checked })
                      }
                      className="accent-[#0067C0] dark:accent-[#4CC2FF]"
                    />
                    <span>Tailscale SSH aktivieren (--ssh)</span>
                  </label>
                  <label className="flex items-center gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={ts.shieldIncoming}
                      onChange={(e) =>
                        onUpdateTailscale({ ...ts, shieldIncoming: e.target.checked })
                      }
                      className="accent-[#0067C0] dark:accent-[#4CC2FF]"
                    />
                    <span>Eingehende Verbindungen blockieren (--shields-up)</span>
                  </label>
                </div>
              </section>

              <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 flex flex-col justify-between space-y-4">
                <div className="space-y-3">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    {connectionMode === 'live-host'
                      ? 'Tailscale-Konfiguration anwenden'
                      : 'Live tailscale up Befehl'}
                  </h3>
                  {connectionMode === 'live-host' ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Übernimmt die gewählten Tailscale-Optionen (MagicDNS, Subnet-Routen, Exit-Node und Firewall-Schutz) direkt auf diesem NAS.
                    </p>
                  ) : (
                    <>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Wird automatisch im Arch-ISO unter{' '}
                        <span className="font-mono">/usr/local/bin/arctis-tailscale-up.sh</span>{' '}
                        hinterlegt.
                      </p>
                      <pre className="p-3.5 bg-[#050505] text-slate-200 font-mono text-[11px] leading-relaxed rounded-lg overflow-x-auto border border-white/[0.1]">
                        {tsCommand}
                      </pre>
                    </>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {connectionMode !== 'live-host' && (
                    <button
                      type="button"
                      onClick={() => copyText(tsCommand, 'Tailscale Befehl')}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.07]"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      Kopieren
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      onNotify(`Tailscale Konfiguration angewendet (MagicDNS: ${ts.magicDnsName}).`)
                    }
                    className="flex-1 px-3 py-2 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg"
                  >
                    Anwenden
                  </button>
                </div>
              </section>
            </div>
          )}

          {/* SUB-PANEL C: OPENVPN CLIENTS */}
          {clientProto === 'openvpn' && (
            <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-100 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                    OpenVPN Client-Profile (openvpn-client@.service)
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Verwaltet .ovpn Profile mit AES-256-GCM / ChaCha20, TLS-Crypt und optionalem Split-Tunneling.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowOvpnModal(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg whitespace-nowrap shrink-0"
                >
                  <Upload className="w-3.5 h-3.5" />
                  OpenVPN Profil / .ovpn importieren
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 dark:bg-[#050505] text-xs text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-white/[0.08]">
                    <tr>
                      <th className="py-2.5 px-6 font-medium">Profil &amp; Remote Server</th>
                      <th className="py-2.5 px-4 font-medium">Protokoll &amp; Cipher</th>
                      <th className="py-2.5 px-4 font-medium">Auth &amp; Routing</th>
                      <th className="py-2.5 px-4 font-medium text-right">Tunnel-IP</th>
                      <th className="py-2.5 px-6 font-medium text-right">Steuerung</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-white/[0.07]">
                    {state.openVpnClients.map((ovpn) => (
                      <tr key={ovpn.id} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.04]">
                        <td className="py-3.5 px-6">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {ovpn.name}
                          </div>
                          <div className="text-xs font-mono text-slate-500">
                            {ovpn.remoteHost}:{ovpn.port} ({ovpn.protocol.toUpperCase()})
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-xs font-mono text-slate-700 dark:text-slate-300">
                          <div className="inline-flex items-center gap-1">
                            <Lock className="w-3 h-3 text-[#0067C0] dark:text-[#4CC2FF]" />
                            {ovpn.cipher}
                          </div>
                          <div className="text-slate-500">{ovpn.authType}</div>
                        </td>
                        <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-slate-400">
                          <div>{ovpn.routeNoPull ? 'Split-Tunnel (route-nopull)' : 'Full-Tunnel'}</div>
                          <div className="font-mono text-[11px] text-slate-500">
                            {ovpn.killSwitch ? 'Kill-Switch An' : 'Standard'} ·{' '}
                            {ovpn.autostart ? 'Autostart' : 'Manuell'}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-slate-800 dark:text-slate-200">
                          {ovpn.connected ? ovpn.assignedIp : '—'}
                        </td>
                        <td className="py-3.5 px-6 text-right">
                          <div className="inline-flex items-center gap-2.5">
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewModal({
                                  title: `${ovpn.name}.ovpn`,
                                  content: generateOpenVpnClientConf(ovpn),
                                })
                              }
                              className="inline-flex items-center gap-1 text-xs font-medium text-[#0067C0] dark:text-[#4CC2FF] hover:underline"
                            >
                              <FileCode2 className="w-3.5 h-3.5" />
                              .ovpn
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const next = !ovpn.connected;
                                onUpdateOpenVpnClients(
                                  state.openVpnClients.map((item) =>
                                    item.id === ovpn.id
                                      ? {
                                          ...item,
                                          connected: next,
                                          assignedIp: next
                                            ? item.assignedIp === '—' && connectionMode !== 'live-host'
                                              ? '10.99.8.42'
                                              : item.assignedIp
                                            : '—',
                                        }
                                      : item
                                  )
                                );
                                onNotify(
                                  next
                                    ? `OpenVPN Client "${ovpn.name}" verbunden.`
                                    : `OpenVPN Client "${ovpn.name}" getrennt.`
                                );
                              }}
                              className={`px-2.5 py-1 text-xs font-semibold rounded-md border ${
                                ovpn.connected
                                  ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400'
                                  : 'border-slate-200 dark:border-white/[0.14] text-slate-500'
                              }`}
                            >
                              {ovpn.connected ? 'Verbunden' : 'Verbinden'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                onUpdateOpenVpnClients(
                                  state.openVpnClients.filter((item) => item.id !== ovpn.id)
                                );
                                onNotify(`OpenVPN Profil "${ovpn.name}" entfernt.`);
                              }}
                              aria-label="OpenVPN Profil löschen"
                              className="p-1 text-slate-400 hover:text-red-500"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      )}

      {/* TAB 1: WIREGUARD SERVER */}
      {tab === 'wg-server' && (
        <div className="space-y-6">
          <LiveWireGuardPeerManagerPanel
            connectionMode={connectionMode}
            adminToken={adminToken}
            onRequireAuth={onRequireAuth}
            onNotify={onNotify}
          />
          {connectionMode !== 'live-host' && (
          <>
          <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6">
            <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-100 dark:border-white/[0.08]">
              <div>
                <div className="flex items-center gap-2">
                  <Shield className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                    WireGuard Kernel-VPN Server ({wg.interfaceName})
                  </h2>
                </div>
                <p className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-1">
                  Server PublicKey: {wg.serverPublicKey}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onUpdateWireGuard({ ...wg, enabled: !wg.enabled })}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg border ${
                  wg.enabled
                    ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400'
                    : 'border-slate-200 dark:border-white/[0.14] text-slate-500'
                }`}
              >
                {wg.enabled ? 'wg-quick@wg0: Aktiv' : 'VPN Gestoppt'}
              </button>
            </div>

            <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
              <div>
                <label className="block text-slate-500 mb-1">Tunnel-Subnetz</label>
                <input
                  type="text"
                  value={wg.addressCidr}
                  onChange={(e) => onUpdateWireGuard({ ...wg, addressCidr: e.target.value })}
                  className="w-full px-3 py-1.5 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">UDP Listen Port</label>
                <input
                  type="number"
                  value={wg.listenPort}
                  onChange={(e) => onUpdateWireGuard({ ...wg, listenPort: Number(e.target.value) })}
                  className="w-full px-3 py-1.5 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">MTU</label>
                <input
                  type="number"
                  value={wg.mtu}
                  onChange={(e) => onUpdateWireGuard({ ...wg, mtu: Number(e.target.value) })}
                  className="w-full px-3 py-1.5 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">nftables NAT Masquerade</label>
                <button
                  type="button"
                  onClick={() => onUpdateWireGuard({ ...wg, natMasquerade: !wg.natMasquerade })}
                  className={`w-full px-3 py-1.5 text-left font-medium rounded-lg border ${
                    wg.natMasquerade
                      ? 'border-[#0067C0] dark:border-[#4CC2FF] text-[#0067C0] dark:text-[#4CC2FF] bg-[#0067C0]/5 dark:bg-[#4CC2FF]/10'
                      : 'border-slate-200 dark:border-white/[0.14] text-slate-500'
                  }`}
                >
                  {wg.natMasquerade ? 'Aktiv (LAN-Routing)' : 'Deaktiviert'}
                </button>
              </div>
            </div>
          </section>

          <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 dark:border-white/[0.08] flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                Eingehende Peers (Site-to-Site &amp; Road-Warrior)
              </h3>
              <button
                type="button"
                onClick={() => copyText(wgConfText, 'wg0.conf')}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0067C0] dark:text-[#4CC2FF] hover:underline"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'wg0.conf kopiert' : 'wg0.conf kopieren'}
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 dark:bg-[#050505] text-xs text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-white/[0.08]">
                  <tr>
                    <th className="py-2.5 px-6 font-medium">Peer &amp; PublicKey</th>
                    <th className="py-2.5 px-4 font-medium">Allowed IPs</th>
                    <th className="py-2.5 px-4 font-medium">Letzter Handshake</th>
                    <th className="py-2.5 px-4 font-medium text-right">Transfer (RX / TX)</th>
                    <th className="py-2.5 px-6 font-medium text-right">Aktionen</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/[0.07]">
                  {wg.peers.map((peer) => (
                    <tr key={peer.id} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.04]">
                      <td className="py-3 px-6">
                        <div className="font-medium text-slate-900 dark:text-slate-100">{peer.name}</div>
                        <div className="text-xs font-mono text-slate-500 truncate max-w-xs">
                          {peer.publicKey} {peer.presharedKeyEnabled ? '· PSK' : ''}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-700 dark:text-slate-300">
                        {peer.allowedIps}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400">
                        {peer.lastHandshake}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                        {(peer.rxMb / 1024).toFixed(2)} / {(peer.txMb / 1024).toFixed(2)} GB
                      </td>
                      <td className="py-3 px-6 text-right">
                        <div className="inline-flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => setQrPeer(peer)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-[#0067C0] dark:text-[#4CC2FF] hover:underline"
                          >
                            <QrCode className="w-3.5 h-3.5" />
                            QR / Konfig
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateWireGuard({
                                ...wg,
                                peers: wg.peers.map((p) =>
                                  p.id === peer.id ? { ...p, enabled: !p.enabled } : p
                                ),
                              })
                            }
                            className={`text-xs font-semibold ${
                              peer.enabled
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-slate-400'
                            }`}
                          >
                            {peer.enabled ? 'Aktiv' : 'Aus'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          </>
          )}
        </div>
      )}

      {/* TAB 2: NETWORK INTERFACES */}
      {tab === 'interfaces' && (
        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 dark:border-white/[0.08] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Network className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                Physische Netzwerkkarten, VLANs &amp; Jumbo Frames (systemd-networkd)
              </h2>
            </div>
            <span className="text-xs font-mono text-slate-500">RSS &amp; Offloading aktiv</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 dark:bg-[#050505] text-xs text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-white/[0.08]">
                <tr>
                  <th className="py-2.5 px-6 font-medium">Interface &amp; Hardware</th>
                  <th className="py-2.5 px-4 font-medium">Treiber</th>
                  <th className="py-2.5 px-4 font-medium">IPv4 / VLAN</th>
                  <th className="py-2.5 px-4 font-medium">MTU</th>
                  <th className="py-2.5 px-4 font-medium text-right">Link / RSS</th>
                  <th className="py-2.5 px-6 font-medium text-right">Live RX / TX</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/[0.07]">
                {state.networkInterfaces.map((nic) => (
                  <tr key={nic.id} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.04]">
                    <td className="py-3 px-6">
                      <div className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {nic.name} · {nic.mac}
                      </div>
                      <div className="text-xs text-slate-500">{nic.hardwareModel}</div>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-[#0067C0] dark:text-[#4CC2FF]">
                      {nic.driver}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-700 dark:text-slate-300">
                      <div>{nic.ipv4}</div>
                      <div className="text-slate-500">
                        {nic.vlanId ? `VLAN ${nic.vlanId}` : 'Untagged'} · {nic.bondMode}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <select
                        aria-label={`MTU für ${nic.name}`}
                        value={nic.mtu}
                        onChange={(e) => onUpdateMtu(nic.id, Number(e.target.value))}
                        className="px-2 py-1 text-xs font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded"
                      >
                        <option value={1500}>1500</option>
                        <option value={9000}>9000 (Jumbo)</option>
                      </select>
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                      <div className="text-emerald-700 dark:text-emerald-400 font-semibold">
                        {(nic.speedMbps / 1000).toFixed(nic.speedMbps === 2500 ? 1 : 0)} GbE UP
                      </div>
                      <div className="text-slate-500">{nic.rssQueues} RSS Queues</div>
                    </td>
                    <td className="py-3 px-6 text-right font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                      {nic.rxMbps} / {nic.txMbps} Mbit/s
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 2B: LIVE NETZWERK-MANAGER (LACP / BONDING, 802.1Q VLANS & 60S-ROLLBACK) */}
      {tab === 'bonds-vlans' && (
        <LiveNetworkRollbackPanel
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={onRequireAuth}
          onNotify={onNotify}
        />
      )}

      {/* TAB 2C: FIREWALL SERVICE-REACHABILITY, NFTABLES LIVE & WIREGUARD PEERS */}
      {tab === 'firewall-ips' && (
        <div className="space-y-6">
          <LiveFirewallGuardPanel
            connectionMode={connectionMode}
            adminToken={adminToken}
            onRequireAuth={onRequireAuth}
            onNotify={onNotify}
          />
          <FirewallVpnLivePanel
            connectionMode={connectionMode}
            adminToken={adminToken}
            hostname={state.hostname}
            onRequireAuth={onRequireAuth}
            onNotify={onNotify}
          />
        </div>
      )}

      {/* TAB 3: NIC DRIVER CENTER */}
      {tab === 'drivers' && (
        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Cpu className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                  Arch Linux Netzwerkkarten-Treibermatrix (Mainline &amp; DKMS)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Vorkonfigurierte Kernel-Module für Intel, Mellanox, Realtek, Broadcom, Marvell, Chelsio &amp; Hypervisor-NICs.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={driverQuery}
                  onChange={(e) => setDriverQuery(e.target.value)}
                  placeholder="Chipsatz suchen (z.B. RTL8127, ConnectX-3, Chelsio)…"
                  className="pl-8 pr-3 py-1.5 text-xs w-64 bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>
              <select
                value={driverVendor}
                onChange={(e) => setDriverVendor(e.target.value)}
                className="px-3 py-1.5 text-xs bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
              >
                {vendors.map((v) => (
                  <option key={v} value={v}>
                    {v === 'ALLE' ? 'Alle Hersteller' : v}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 dark:bg-[#050505] text-xs text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-white/[0.08]">
                <tr>
                  <th className="py-2.5 px-6 font-medium">Hersteller &amp; Modul</th>
                  <th className="py-2.5 px-4 font-medium">Unterstützte Chipsätze</th>
                  <th className="py-2.5 px-4 font-medium">Arch Paket</th>
                  <th className="py-2.5 px-4 font-medium">Features</th>
                  <th className="py-2.5 px-6 font-medium text-right">Autoload (modules-load.d)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/[0.07]">
                {filteredDrivers.map((drv) => (
                  <tr key={drv.id} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.04]">
                    <td className="py-3 px-6">
                      <div className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {drv.moduleName}
                      </div>
                      <div className="text-xs text-slate-500">
                        {drv.vendor} · max. {drv.maxSpeed}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700 dark:text-slate-300">
                      {drv.chipsets}
                    </td>
                    <td className="py-3 px-4 text-xs font-mono text-slate-600 dark:text-slate-400">
                      <div>{drv.archPackage}</div>
                      <div className="text-[11px] text-slate-400">{drv.source}</div>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400 font-mono">
                      {drv.loaded ? 'Geladen' : 'Bereit'}
                      {drv.rdmaCapable ? ' · RDMA' : ''}
                      {drv.sriovCapable ? ' · SR-IOV' : ''}
                    </td>
                    <td className="py-3 px-6 text-right">
                      <button
                        type="button"
                        onClick={() => onToggleNicDriverAutoload(drv.id)}
                        className={`px-3 py-1 text-xs font-semibold rounded-md border ${
                          drv.autoload
                            ? 'border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-400 bg-emerald-50/50 dark:bg-emerald-950/30'
                            : 'border-slate-200 dark:border-white/[0.14] text-slate-500'
                        }`}
                      >
                        {drv.autoload ? 'Autoload An' : 'Manuell'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Modal: Add / Import WireGuard Client */}
      {showWgClientModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0B0B0B] border border-slate-200 dark:border-white/[0.12] rounded-xl max-w-lg w-full p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-white/[0.08]">
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                WireGuard Client anlegen oder .conf einfügen
              </h3>
              <button type="button" onClick={() => setShowWgClientModal(false)} className="p-1 text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAddWgClient} className="mt-4 space-y-3.5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Profilname
                  </label>
                  <input
                    type="text"
                    required
                    value={wgcName}
                    onChange={(e) => setWgcName(e.target.value)}
                    placeholder="z. B. Firmen-VPN Berlin"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Interface-Name
                  </label>
                  <input
                    type="text"
                    value={wgcIface}
                    onChange={(e) => setWgcIface(e.target.value)}
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Endpoint (Host:Port)
                  </label>
                  <input
                    type="text"
                    value={wgcEndpoint}
                    onChange={(e) => setWgcEndpoint(e.target.value)}
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Lokale Tunnel-IP
                  </label>
                  <input
                    type="text"
                    value={wgcAddr}
                    onChange={(e) => setWgcAddr(e.target.value)}
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    AllowedIPs (Routing)
                  </label>
                  <input
                    type="text"
                    value={wgcAllowed}
                    onChange={(e) => setWgcAllowed(e.target.value)}
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    DNS-Server
                  </label>
                  <input
                    type="text"
                    value={wgcDns}
                    onChange={(e) => setWgcDns(e.target.value)}
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Optional: Fertige WireGuard .conf einfügen (überschreibt Felder automatisch)
                </label>
                <textarea
                  rows={4}
                  value={wgcRawImport}
                  onChange={(e) => setWgcRawImport(e.target.value)}
                  placeholder="[Interface]&#10;PrivateKey = ...&#10;[Peer]&#10;Endpoint = ..."
                  className="w-full px-3 py-2 font-mono text-[11px] bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                />
              </div>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={wgcKillSwitch}
                  onChange={(e) => setWgcKillSwitch(e.target.checked)}
                  className="accent-[#0067C0] dark:accent-[#4CC2FF]"
                />
                <span>nftables Kill-Switch aktivieren (Traffic nur über VPN-Interface)</span>
              </label>
              <div className="pt-2 flex justify-end gap-2">
                <button type="button" onClick={() => setShowWgClientModal(false)} className="px-4 py-2 text-slate-500">
                  Abbrechen
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] rounded-lg"
                >
                  Client speichern &amp; verbinden
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Add / Import OpenVPN Client */}
      {showOvpnModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0B0B0B] border border-slate-200 dark:border-white/[0.12] rounded-xl max-w-lg w-full p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-white/[0.08]">
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                OpenVPN Client-Profil anlegen oder .ovpn importieren
              </h3>
              <button type="button" onClick={() => setShowOvpnModal(false)} className="p-1 text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAddOvpnClient} className="mt-4 space-y-3.5 text-xs">
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Profilname
                </label>
                <input
                  type="text"
                  required
                  value={ovpnName}
                  onChange={(e) => setOvpnName(e.target.value)}
                  placeholder="z. B. Niederlassung Hamburg"
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Remote Hostname / IP
                  </label>
                  <input
                    type="text"
                    value={ovpnHost}
                    onChange={(e) => setOvpnHost(e.target.value)}
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Port
                  </label>
                  <input
                    type="number"
                    value={ovpnPort}
                    onChange={(e) => setOvpnPort(Number(e.target.value))}
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Protokoll
                  </label>
                  <select
                    value={ovpnProto}
                    onChange={(e) => setOvpnProto(e.target.value as 'udp' | 'tcp')}
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  >
                    <option value="udp">UDP</option>
                    <option value="tcp">TCP</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Cipher
                  </label>
                  <select
                    value={ovpnCipher}
                    onChange={(e) =>
                      setOvpnCipher(e.target.value as OpenVpnClientProfile['cipher'])
                    }
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  >
                    <option value="AES-256-GCM">AES-256-GCM</option>
                    <option value="CHACHA20-POLY1305">CHACHA20-POLY1305</option>
                    <option value="AES-128-GCM">AES-128-GCM</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Authentifizierung
                  </label>
                  <select
                    value={ovpnAuth}
                    onChange={(e) =>
                      setOvpnAuth(e.target.value as OpenVpnClientProfile['authType'])
                    }
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  >
                    <option value="Zertifikat + TLS-Crypt">Zertifikat + TLS-Crypt</option>
                    <option value="Benutzer/Passwort + CA">Benutzer/Passwort + CA</option>
                    <option value="Inline .ovpn">Inline .ovpn</option>
                  </select>
                </div>
              </div>
              {ovpnAuth === 'Benutzer/Passwort + CA' && (
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    VPN Benutzername
                  </label>
                  <input
                    type="text"
                    value={ovpnUser}
                    onChange={(e) => setOvpnUser(e.target.value)}
                    className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  />
                </div>
              )}
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Optional: Rohen .ovpn Inhalt direkt einfügen (Inline-Zertifikate unterstützt)
                </label>
                <textarea
                  rows={4}
                  value={ovpnRaw}
                  onChange={(e) => setOvpnRaw(e.target.value)}
                  placeholder="client&#10;dev tun&#10;proto udp&#10;remote vpn.example.de 1194&#10;..."
                  className="w-full px-3 py-2 font-mono text-[11px] bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                />
              </div>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={ovpnNoPull}
                  onChange={(e) => setOvpnNoPull(e.target.checked)}
                  className="accent-[#0067C0] dark:accent-[#4CC2FF]"
                />
                <span>Split-Tunnel (route-nopull — verhindert Standard-Gateway-Überschreibung)</span>
              </label>
              <div className="pt-2 flex justify-end gap-2">
                <button type="button" onClick={() => setShowOvpnModal(false)} className="px-4 py-2 text-slate-500">
                  Abbrechen
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] rounded-lg"
                >
                  OpenVPN Profil speichern
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Preview .conf / .ovpn */}
      {previewModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0B0B0B] border border-slate-200 dark:border-white/[0.12] rounded-xl max-w-2xl w-full p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-white/[0.08]">
              <h3 className="text-sm font-mono font-semibold text-slate-900 dark:text-white">
                {previewModal.title}
              </h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => copyText(previewModal.content, previewModal.title)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs border border-slate-200 dark:border-white/[0.14] rounded-md"
                >
                  <Copy className="w-3.5 h-3.5" />
                  Kopieren
                </button>
                <button type="button" onClick={() => setPreviewModal(null)} className="p-1 text-slate-400">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <pre className="mt-4 p-4 bg-[#050505] text-slate-200 font-mono text-xs leading-relaxed rounded-lg overflow-auto border border-white/[0.1] max-h-[420px]">
              {previewModal.content}
            </pre>
          </div>
        </div>
      )}

      {/* Modal: Add WireGuard Server Peer */}
      {showPeerModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0B0B0B] border border-slate-200 dark:border-white/[0.12] rounded-xl max-w-md w-full p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-white/[0.08]">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                Neuen WireGuard Server-Peer erstellen
              </h3>
              <button type="button" onClick={() => setShowPeerModal(false)} className="p-1 text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAddPeer} className="mt-4 space-y-4 text-xs">
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Peer-Name
                </label>
                <input
                  type="text"
                  required
                  value={peerName}
                  onChange={(e) => setPeerName(e.target.value)}
                  placeholder="z. B. Laptop Geschäftsführung"
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Allowed IPs (Tunnel-IP / Zielnetze)
                </label>
                <input
                  type="text"
                  required
                  value={peerIp}
                  onChange={(e) => setPeerIp(e.target.value)}
                  className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Endpoint (optional für Site-to-Site)
                </label>
                <input
                  type="text"
                  value={peerEndpoint}
                  onChange={(e) => setPeerEndpoint(e.target.value)}
                  className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                />
              </div>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={peerPsk}
                  onChange={(e) => setPeerPsk(e.target.checked)}
                  className="accent-[#0067C0] dark:accent-[#4CC2FF]"
                />
                <span>Post-Quantum PresharedKey (PSK) generieren</span>
              </label>
              <div className="pt-2 flex justify-end gap-2">
                <button type="button" onClick={() => setShowPeerModal(false)} className="px-4 py-2 text-slate-500">
                  Abbrechen
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] rounded-lg"
                >
                  Peer anlegen
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: WireGuard Server Peer QR & Client Config */}
      {qrPeer && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0B0B0B] border border-slate-200 dark:border-white/[0.12] rounded-xl max-w-lg w-full p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-white/[0.08]">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                Client-Konfiguration: {qrPeer.name}
              </h3>
              <button type="button" onClick={() => setQrPeer(null)} className="p-1 text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="mt-4 flex flex-col sm:flex-row gap-5 items-center sm:items-start">
              <WgQrPreview seed={qrPeer.publicKey} />
              <pre className="flex-1 w-full p-3 bg-[#050505] text-slate-200 font-mono text-[11px] rounded-lg overflow-x-auto border border-white/[0.1]">
{`[Interface]
PrivateKey = <CLIENT_PRIVATE_KEY>
Address = ${qrPeer.allowedIps.split(',')[0]}
DNS = ${wg.dnsServers}
MTU = ${wg.mtu}

[Peer]
PublicKey = ${wg.serverPublicKey}
AllowedIPs = 10.10.20.0/24, 10.66.0.0/24
Endpoint = ${state.hostname}:${wg.listenPort}
PersistentKeepalive = ${qrPeer.persistentKeepalive}`}
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
