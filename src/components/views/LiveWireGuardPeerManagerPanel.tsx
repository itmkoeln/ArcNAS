import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  ClipboardCheck,
  Copy,
  Download,
  Plus,
  Power,
  QrCode,
  RefreshCw,
  Shield,
  Sparkles,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import {
  fetchLiveWireGuardPeersStatus,
  LiveWireGuardPeerItem,
  LiveWireGuardPeersStatusResponse,
  runLiveWireGuardPeersAction,
} from '../../utils/liveHostClient';

interface LiveWireGuardPeerManagerPanelProps {
  connectionMode: 'live-host' | 'offline-preview' | string;
  adminToken: string | null;
  onRequireAuth?: () => void;
  onNotify: (msg: string) => void;
  initialViewMode?: 'guided' | 'expert';
}

interface SplitTunnelProfile {
  id: 'full' | 'lan-split' | 'nas-only';
  label: string;
  allowedIps: string;
  description: string;
}

const SPLIT_TUNNEL_PROFILES: SplitTunnelProfile[] = [
  {
    id: 'full',
    label: 'Voll-Tunnel (Alle Daten über NAS)',
    allowedIps: '0.0.0.0/0, ::/0',
    description: 'Leitet 100 % des Datenverkehrs inkl. öffentlichem WLAN sicher durch dein NAS.',
  },
  {
    id: 'lan-split',
    label: 'Split-Tunnel: Heimnetz & LAN',
    allowedIps: '192.168.0.0/16, 10.0.0.0/8, 10.66.66.0/24',
    description: 'Nur Heimnetz-Dienste (SMB, WebUI, Drucker) laufen per VPN; normales Internet bleibt direkt.',
  },
  {
    id: 'nas-only',
    label: 'Split-Tunnel: Nur NAS & VPN-Subnetz',
    allowedIps: '10.66.66.0/24',
    description: 'Minimaler Zugriff ausschließlich auf das NAS im WireGuard-Subnetz 10.66.66.0/24.',
  },
];

const WG_EXPERT_CHECKLIST = [
  {
    id: 'wg_show',
    title: 'Aktive Peers & letzte Handshakes prüfen',
    detail: 'Überprüft laufende Tunnel, übertragene Bytes und Endpoint-IPs von wg0.',
    command: 'sudo wg show wg0',
  },
  {
    id: 'ip_forward',
    title: 'IPv4-Forwarding im Kernel verifizieren',
    detail: 'Notwendig für Voll-Tunnel und Zugriff auf das Heimnetz hinter dem NAS.',
    command: 'sysctl net.ipv4.ip_forward net.ipv6.conf.all.forwarding',
  },
  {
    id: 'unit_status',
    title: 'Systemd-Dienst wg-quick@wg0 kontrollieren',
    detail: 'Prüft Autostart und sauberes Laden von /etc/wireguard/wg0.conf (chmod 600).',
    command: 'systemctl status wg-quick@wg0 --no-pager',
  },
  {
    id: 'udp_port',
    title: 'UDP-Port 51820 & Firewall-Freigabe testen',
    detail: 'Verifiziert lokalen Listener und nftables-Regeln für WireGuard.',
    command: 'ss -ulnp | grep 51820',
  },
];

function buildPreviewWireGuardStatus(): LiveWireGuardPeersStatusResponse {
  const endpoint = 'vpn.arctis-nas.example';
  return {
    ok: true,
    checkedAt: new Date().toISOString(),
    wgInstalled: true,
    systemctlAvailable: true,
    interfaceActive: true,
    interfaceName: 'wg0',
    serverAddress: '10.66.66.1/24',
    endpointHost: endpoint,
    listenPort: 51820,
    dnsServer: '1.1.1.1',
    serverPublicKey: 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8S9t0U1v=',
    peers: [
      {
        id: 'prev-peer-1',
        name: 'iPhone-Admin',
        address: '10.66.66.2/32',
        publicKey: 'X9y8Z7w6V5u4T3s2R1q0P9o8N7m6L5k4J3i2H1g0F2e=',
        allowedIps: '0.0.0.0/0, ::/0',
        endpoint: null,
        createdAt: new Date(Date.now() - 86400_000 * 4).toISOString(),
        latestHandshake: Math.floor(Date.now() / 1000) - 42,
        rxBytes: 128_400_000,
        txBytes: 412_900_000,
        clientConfig: [
          '[Interface]',
          'PrivateKey = <PREVIEW_PRIVATE_KEY_GENERATED_ON_HOST>',
          'Address = 10.66.66.2/32',
          'DNS = 1.1.1.1',
          '',
          '[Peer]',
          'PublicKey = A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8S9t0U1v=',
          `Endpoint = ${endpoint}:51820`,
          'AllowedIPs = 0.0.0.0/0, ::/0',
          'PersistentKeepalive = 25',
        ].join('\n'),
      },
      {
        id: 'prev-peer-2',
        name: 'Laptop-SplitLAN',
        address: '10.66.66.3/32',
        publicKey: 'M4n5O6p7Q8r9S0t1U2v3W4x5Y6z7A8b9C0d1E2f3G4h=',
        allowedIps: '192.168.0.0/16, 10.0.0.0/8, 10.66.66.0/24',
        endpoint: null,
        createdAt: new Date(Date.now() - 86400_000).toISOString(),
        latestHandshake: 0,
        rxBytes: 14_200_000,
        txBytes: 8_900_000,
        clientConfig: [
          '[Interface]',
          'PrivateKey = <PREVIEW_PRIVATE_KEY_GENERATED_ON_HOST>',
          'Address = 10.66.66.3/32',
          'DNS = 1.1.1.1',
          '',
          '[Peer]',
          'PublicKey = A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8S9t0U1v=',
          `Endpoint = ${endpoint}:51820`,
          'AllowedIPs = 192.168.0.0/16, 10.0.0.0/8, 10.66.66.0/24',
          'PersistentKeepalive = 25',
        ].join('\n'),
      },
    ],
  };
}

export const LiveWireGuardPeerManagerPanel: React.FC<LiveWireGuardPeerManagerPanelProps> = ({
  connectionMode,
  adminToken,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const isLive = connectionMode === 'live-host';
  const [viewMode, setViewMode] = useState<'guided' | 'expert'>(initialViewMode);
  const [status, setStatus] = useState<LiveWireGuardPeersStatusResponse | null>(() =>
    isLive ? null : buildPreviewWireGuardStatus()
  );
  const [busy, setBusy] = useState(false);
  const [endpointHost, setEndpointHost] = useState(() => (isLive ? '' : 'vpn.arctis-nas.example'));
  const [listenPort, setListenPort] = useState(51820);
  const [dnsServer, setDnsServer] = useState('1.1.1.1');
  const [peerName, setPeerName] = useState('');
  const [splitProfileId, setSplitProfileId] = useState<SplitTunnelProfile['id']>('lan-split');
  const [allowedIps, setAllowedIps] = useState(SPLIT_TUNNEL_PROFILES[1].allowedIps);
  const [selectedPeer, setSelectedPeer] = useState<LiveWireGuardPeerItem | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>({});

  const load = async () => {
    if (!isLive || !adminToken) return;
    setBusy(true);
    try {
      const res = await fetchLiveWireGuardPeersStatus(adminToken);
      setStatus(res);
      setEndpointHost(res.endpointHost || '');
      setListenPort(res.listenPort || 51820);
      setDnsServer(res.dnsServer || '1.1.1.1');
    } catch (err) {
      if ((err as Error).message === 'AUTH_REQUIRED') onRequireAuth?.();
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    void load();
  }, [isLive, adminToken]);

  useEffect(() => {
    if (typeof window === 'undefined' || !selectedPeer?.clientConfig) {
      setQrDataUrl('');
      return;
    }
    QRCode.toDataURL(selectedPeer.clientConfig, { width: 220, margin: 1 })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(''));
  }, [selectedPeer]);

  const applySplitProfile = (profile: SplitTunnelProfile) => {
    setSplitProfileId(profile.id);
    setAllowedIps(profile.allowedIps);
  };

  const runAction = async (payload: Record<string, unknown>) => {
    if (!isLive) {
      if (payload.action === 'add_peer') {
        const cleanName = String(payload.name || '').trim();
        const ips = String(payload.allowedIps || allowedIps).trim();
        if (!cleanName) return;
        const base = status || buildPreviewWireGuardStatus();
        const nextOctet = base.peers.length + 2;
        const newPeer: LiveWireGuardPeerItem = {
          id: `prev-peer-${Date.now()}`,
          name: cleanName,
          address: `10.66.66.${nextOctet}/32`,
          publicKey: `WG${Math.random().toString(36).slice(2, 12).toUpperCase()}PreviewKey9876543210=`,
          allowedIps: ips,
          endpoint: null,
          createdAt: new Date().toISOString(),
          latestHandshake: 0,
          rxBytes: 0,
          txBytes: 0,
          clientConfig: [
            '[Interface]',
            'PrivateKey = <PREVIEW_PRIVATE_KEY_GENERATED_ON_HOST>',
            `Address = 10.66.66.${nextOctet}/32`,
            `DNS = ${dnsServer || '1.1.1.1'}`,
            '',
            '[Peer]',
            `PublicKey = ${base.serverPublicKey}`,
            `Endpoint = ${endpointHost || 'vpn.arctis-nas.example'}:${listenPort}`,
            `AllowedIPs = ${ips}`,
            'PersistentKeepalive = 25',
          ].join('\n'),
        };
        setStatus({ ...base, peers: [newPeer, ...base.peers] });
        setSelectedPeer(newPeer);
        onNotify(`WireGuard-Client „${cleanName}“ (${ips}) mit QR-Code erzeugt (Vorschau).`);
        return;
      }
      if (payload.action === 'remove_peer') {
        const id = String(payload.id || '');
        setStatus((prev) => (prev ? { ...prev, peers: prev.peers.filter((p) => p.id !== id) } : prev));
        if (selectedPeer?.id === id) setSelectedPeer(null);
        onNotify('WireGuard-Client entfernt (Vorschau).');
        return;
      }
      if (payload.action === 'toggle_service') {
        setStatus((prev) => (prev ? { ...prev, interfaceActive: Boolean(payload.enable) } : prev));
        onNotify(`wg0 ${payload.enable ? 'aktiviert' : 'gestoppt'} (Vorschau).`);
        return;
      }
      if (payload.action === 'init_server') {
        setStatus((prev) =>
          prev ? { ...prev, endpointHost, listenPort, dnsServer } : buildPreviewWireGuardStatus()
        );
        onNotify('WireGuard Server-Endpoint gespeichert (Vorschau).');
        return;
      }
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusy(true);
    try {
      const res = await runLiveWireGuardPeersAction(adminToken, payload);
      setStatus(res.status);
      if (payload.action === 'add_peer' && res.status.peers.length > 0) {
        setSelectedPeer(res.status.peers[0]);
      }
      onNotify(res.message);
    } catch (err) {
      const msg = (err as Error).message;
      if (msg === 'AUTH_REQUIRED') onRequireAuth?.();
      else onNotify(msg);
    } finally {
      setBusy(false);
    }
  };

  const downloadConf = (peer: LiveWireGuardPeerItem) => {
    if (typeof document === 'undefined' || typeof URL === 'undefined') return;
    const blob = new Blob([peer.clientConfig], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${peer.name.toLowerCase().replace(/[^a-z0-9-_]/g, '_')}.conf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const copyText = (text: string, label: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(text);
      onNotify(`${label} in die Zwischenablage kopiert.`);
    }
  };

  const peers = status?.peers || [];

  return (
    <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-100 dark:border-white/[0.08]">
        <div>
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              WireGuard-Client-Assistent mit QR-Code &amp; Split-Tunnel-Profilen
            </h2>
          </div>
          <p className="text-xs font-mono text-slate-500 mt-1">
            wg0 Curve25519 · Voll-Tunnel, Heimnetz-LAN-Split &amp; Nur-NAS-Profile · /etc/wireguard/wg0.conf (0600)
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-black p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setViewMode('guided')}
              className={`px-2.5 py-1.5 rounded-md font-semibold inline-flex items-center gap-1.5 ${
                viewMode === 'guided'
                  ? 'bg-[#0067C0] dark:bg-[#0078D4] text-white'
                  : 'text-slate-600 dark:text-slate-300'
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
                  ? 'bg-[#0067C0] dark:bg-[#0078D4] text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <ClipboardCheck className="w-3.5 h-3.5" />
              <span>Ansicht 2: Experten-Config</span>
            </button>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => void runAction({ action: 'toggle_service', enable: !status?.interfaceActive })}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border ${
              status?.interfaceActive
                ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-400'
                : 'border-slate-200 dark:border-white/[0.14]'
            }`}
          >
            <Power className="w-3.5 h-3.5" />
            {status?.interfaceActive ? 'wg0 Aktiv' : 'wg0 Starten'}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void load()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.14]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
            Aktualisieren
          </button>
        </div>
      </div>

      {viewMode === 'guided' ? (
        <div className="space-y-4">
          {/* Server Init + Guided Split-Tunnel Client Wizard */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void runAction({ action: 'init_server', endpointHost, listenPort, dnsServer });
              }}
              className="p-4 rounded-lg border border-slate-200 dark:border-white/[0.08] space-y-3 text-xs"
            >
              <div className="font-semibold text-slate-900 dark:text-white">1. wg0 Server-Endpoint &amp; DNS</div>
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="text"
                  value={endpointHost}
                  onChange={(e) => setEndpointHost(e.target.value)}
                  placeholder="vpn.example.de"
                  className="col-span-2 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.14] bg-white dark:bg-black font-mono"
                />
                <input
                  type="number"
                  min={1024}
                  max={65535}
                  value={listenPort}
                  onChange={(e) => setListenPort(Number(e.target.value))}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.14] bg-white dark:bg-black font-mono tabular-nums"
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <input
                  type="text"
                  value={dnsServer}
                  onChange={(e) => setDnsServer(e.target.value)}
                  placeholder="DNS (z. B. 1.1.1.1)"
                  className="w-44 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.14] bg-white dark:bg-black font-mono"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.14] font-semibold hover:bg-slate-50 dark:hover:bg-white/[0.05]"
                >
                  wg0 speichern
                </button>
              </div>
              {status?.serverPublicKey && (
                <div className="font-mono text-[11px] text-slate-500 truncate">
                  Server PublicKey: {status.serverPublicKey}
                </div>
              )}
            </form>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!peerName.trim()) return;
                void runAction({ action: 'add_peer', name: peerName.trim(), allowedIps });
                setPeerName('');
              }}
              className="p-4 rounded-lg border border-slate-200 dark:border-white/[0.08] space-y-3 text-xs"
            >
              <div className="font-semibold text-slate-900 dark:text-white">
                2. Neuen VPN-Client mit Split-Tunnel-Profil erzeugen
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                {SPLIT_TUNNEL_PROFILES.map((prof) => {
                  const active = splitProfileId === prof.id;
                  return (
                    <button
                      key={prof.id}
                      type="button"
                      onClick={() => applySplitProfile(prof)}
                      className={`text-left px-2.5 py-2 rounded-lg border transition-colors ${
                        active
                          ? 'border-sky-500 bg-sky-500/10 text-sky-700 dark:text-sky-300'
                          : 'border-slate-200 dark:border-white/[0.12] hover:bg-slate-50 dark:hover:bg-white/[0.04]'
                      }`}
                    >
                      <div className="font-semibold text-[11px] leading-snug">{prof.label}</div>
                      <div className="font-mono text-[10px] text-slate-500 truncate mt-0.5">{prof.allowedIps}</div>
                    </button>
                  );
                })}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={peerName}
                  onChange={(e) => setPeerName(e.target.value)}
                  placeholder="Gerätename (z. B. iPhone-Thomas)"
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.14] bg-white dark:bg-black font-mono"
                />
                <input
                  type="text"
                  value={allowedIps}
                  onChange={(e) => setAllowedIps(e.target.value)}
                  placeholder="AllowedIPs"
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.14] bg-white dark:bg-black font-mono"
                />
              </div>
              <button
                type="submit"
                disabled={busy || !peerName.trim()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#0067C0] dark:bg-[#0078D4] text-white font-semibold disabled:opacity-40"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Client + Sofort-QR-Code erzeugen</span>
              </button>
            </form>
          </div>

          {/* Peers List */}
          <div className="divide-y divide-slate-100 dark:divide-white/[0.06] border border-slate-200 dark:border-white/[0.08] rounded-lg">
            {!peers.length ? (
              <div className="p-4 text-xs text-slate-500">
                Noch keine Live-WireGuard-Peers über den Generator angelegt.
              </div>
            ) : (
              peers.map((p) => {
                const effectiveIps =
                  p.allowedIps ||
                  p.clientConfig?.match(/AllowedIPs\s*=\s*(.+)/i)?.[1]?.trim() ||
                  '0.0.0.0/0, ::/0';
                const isSplit = !effectiveIps.includes('0.0.0.0/0');
                return (
                  <div key={p.id} className="p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div>
                      <div className="font-mono font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                        <span>
                          {p.name} · {p.address}
                        </span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded border border-slate-200 dark:border-white/15 text-slate-500 dark:text-slate-300 font-sans font-medium">
                          {isSplit ? 'Split-Tunnel' : 'Voll-Tunnel'}
                        </span>
                      </div>
                      <div className="font-mono text-[11px] text-slate-500 mt-0.5">
                        AllowedIPs: {effectiveIps} ·{' '}
                        {p.latestHandshake > 0 ? 'Handshake aktiv' : 'Noch kein Handshake'} · RX{' '}
                        {Math.round(p.rxBytes / 1024)} KiB / TX {Math.round(p.txBytes / 1024)} KiB
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSelectedPeer(p)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-sky-500/40 text-sky-600 dark:text-sky-400 hover:bg-sky-500/10 font-semibold"
                      >
                        <QrCode className="w-3.5 h-3.5" />
                        <span>QR &amp; .conf</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => downloadConf(p)}
                        className="p-1.5 rounded-md border border-slate-200 dark:border-white/[0.14]"
                        title=".conf herunterladen"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void runAction({ action: 'remove_peer', id: p.id })}
                        className="p-1.5 rounded-md border border-red-200 dark:border-red-900/50 text-red-500"
                        title="Peer entfernen"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      ) : (
        /* Expert View: Server wg0.conf Blueprint + Hardening Checklist */
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
          <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="font-semibold flex items-center gap-1.5 text-slate-900 dark:text-white">
                <Terminal className="w-4 h-4 text-sky-500" />
                <span>Server-Konfiguration (/etc/wireguard/wg0.conf)</span>
              </div>
              <button
                type="button"
                onClick={() =>
                  copyText(
                    `[Interface]\nAddress = 10.66.66.1/24\nListenPort = ${listenPort}\nPrivateKey = <SERVER_PRIVATE_KEY>\n# ${peers.length} aktive(r) Peer(s)`,
                    'wg0.conf Vorlage'
                  )
                }
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-white/15"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Kopieren</span>
              </button>
            </div>
            <pre className="p-3 rounded-lg bg-slate-950 text-slate-200 font-mono text-[11px] overflow-x-auto leading-relaxed">
{`[Interface]
Address = 10.66.66.1/24
ListenPort = ${listenPort}
PrivateKey = <gespeichert auf Host · chmod 0600>
PostUp = nft add table ip nat; nft add chain ip nat postrouting { type nat hook postrouting priority 100 \\; }
# Aktive Clients: ${peers.length} · Endpoint: ${endpointHost || 'nicht gesetzt'}:${listenPort}`}
            </pre>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] p-4 space-y-3">
            <div className="font-semibold text-slate-900 dark:text-white">
              Experten-Checkliste &amp; direkte WireGuard-Befehle
            </div>
            <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
              {WG_EXPERT_CHECKLIST.map((item, idx) => {
                const done = Boolean(checkedItems[item.id]);
                return (
                  <div key={item.id} className="py-2.5 space-y-1.5">
                    <label className="flex items-start gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={done}
                        onChange={(e) => setCheckedItems((prev) => ({ ...prev, [item.id]: e.target.checked }))}
                        className="mt-0.5 rounded"
                      />
                      <div>
                        <div className={`font-semibold ${done ? 'line-through text-slate-400' : ''}`}>
                          {idx + 1}. {item.title}
                        </div>
                        <div className="text-[11px] text-slate-500">{item.detail}</div>
                      </div>
                    </label>
                    <div className="flex items-center gap-1.5 pl-5">
                      <code className="flex-1 px-2 py-1 rounded bg-slate-100 dark:bg-black border border-slate-200 dark:border-white/10 font-mono text-[11px] truncate">
                        {item.command}
                      </code>
                      <button
                        type="button"
                        onClick={() => copyText(item.command, 'Befehl')}
                        className="p-1 rounded border border-slate-200 dark:border-white/15"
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
        </div>
      )}

      {/* Inline QR + Config Preview */}
      {selectedPeer && (
        <div className="p-4 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-black flex flex-wrap items-start gap-5">
          {qrDataUrl && (
            <img
              src={qrDataUrl}
              alt={`WireGuard QR ${selectedPeer.name}`}
              className="w-44 h-44 rounded-lg border border-slate-200 bg-white p-1"
            />
          )}
          <div className="flex-1 min-w-[240px] space-y-2">
            <div className="flex items-center justify-between">
              <div className="text-xs font-semibold font-mono">
                {selectedPeer.name} ({selectedPeer.address}) ·{' '}
                {selectedPeer.allowedIps ||
                  selectedPeer.clientConfig?.match(/AllowedIPs\s*=\s*(.+)/i)?.[1]?.trim() ||
                  '0.0.0.0/0, ::/0'}
              </div>
              <button type="button" onClick={() => setSelectedPeer(null)} className="p-1 text-slate-400 hover:text-white">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <pre className="p-3 rounded-lg bg-slate-950 text-slate-200 font-mono text-[11px] overflow-x-auto">
              {selectedPeer.clientConfig}
            </pre>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => copyText(selectedPeer.clientConfig, 'WireGuard-Konfiguration')}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-md border border-slate-200 dark:border-white/[0.14]"
              >
                <Copy className="w-3.5 h-3.5" /> Kopieren
              </button>
              <button
                type="button"
                onClick={() => downloadConf(selectedPeer)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-md bg-[#0067C0] dark:bg-[#0078D4] text-white font-semibold"
              >
                <Download className="w-3.5 h-3.5" /> .conf speichern
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
