import React, { useCallback, useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Copy,
  KeyRound,
  Plus,
  QrCode,
  RefreshCw,
  Shield,
  Trash2,
  X,
} from 'lucide-react';
import {
  fetchLiveFirewallVpnStatus,
  FirewallVpnLiveStatus,
  LiveConnectionMode,
  runLiveFirewallVpnAction,
} from '../../utils/liveHostClient';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface FirewallVpnLivePanelProps {
  connectionMode: LiveConnectionMode;
  adminToken: string | null;
  hostname: string;
  onRequireAuth?: () => void;
  onNotify?: (msg: string) => void;
  initialViewMode?: DualViewMode;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val.toFixed(val >= 10 || idx === 0 ? 0 : 1)} ${units[idx]}`;
}

function buildPreviewStatus(): FirewallVpnLiveStatus {
  return {
    ok: true,
    checkedAt: new Date().toISOString(),
    nftAvailable: true,
    nftActive: true,
    nftRules: [
      {
        family: 'inet',
        table: 'arctis_nas',
        chain: 'input',
        handle: 11,
        proto: 'tcp',
        dport: '445',
        saddr: '192.168.1.0/24',
        verdict: 'accept',
        packets: 148290,
        bytes: 184210000,
        comment: 'Samba SMB3 LAN',
        managedByArctis: true,
      },
      {
        family: 'inet',
        table: 'arctis_nas',
        chain: 'input',
        handle: 12,
        proto: 'udp',
        dport: '51820',
        saddr: 'any',
        verdict: 'accept',
        packets: 52190,
        bytes: 49120000,
        comment: 'WireGuard VPN',
        managedByArctis: true,
      },
      {
        family: 'inet',
        table: 'arctis_nas',
        chain: 'input',
        handle: 13,
        proto: 'tcp',
        dport: '2049',
        saddr: '10.66.66.0/24',
        verdict: 'accept',
        packets: 9412,
        bytes: 12800000,
        comment: 'NFSv4 über VPN',
        managedByArctis: true,
      },
    ],
    wgAvailable: true,
    wgInterfaces: [
      {
        name: 'wg0',
        active: true,
        address: '10.66.66.1/24',
        listenPort: 51820,
        publicKey: 'k9zArctisOSLiveDemoServerPublicKeyExample001=',
        peers: [
          {
            name: 'iPhone-Admin',
            publicKey: 'x7mPeerDemoKeyIphoneAdmin0000000000000000001=',
            hasPsk: true,
            endpoint: '84.162.14.91:54312',
            allowedIps: '10.66.66.2/32',
            latestHandshakeSec: Math.floor(Date.now() / 1000) - 42,
            rxBytes: 342_000_000,
            txBytes: 1_240_000_000,
            keepalive: 25,
          },
          {
            name: 'ThinkPad-Unterwegs',
            publicKey: 'p2wPeerDemoKeyThinkpad0000000000000000000002=',
            hasPsk: true,
            endpoint: '195.201.48.12:49811',
            allowedIps: '10.66.66.3/32',
            latestHandshakeSec: Math.floor(Date.now() / 1000) - 310,
            rxBytes: 88_000_000,
            txBytes: 412_000_000,
            keepalive: 25,
          },
        ],
      },
    ],
  };
}

export const FirewallVpnLivePanel: React.FC<FirewallVpnLivePanelProps> = ({
  connectionMode,
  adminToken,
  hostname,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const isLive = connectionMode === 'live-host';
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const [status, setStatus] = useState<FirewallVpnLiveStatus>(() => buildPreviewStatus());
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // nftables form
  const [ruleProto, setRuleProto] = useState<'tcp' | 'udp'>('tcp');
  const [rulePort, setRulePort] = useState('445');
  const [ruleSaddr, setRuleSaddr] = useState('192.168.1.0/24');
  const [ruleVerdict, setRuleVerdict] = useState<'accept' | 'drop'>('accept');
  const [ruleComment, setRuleComment] = useState('NAS Dienst');

  // WireGuard peer form & QR modal
  const [wgIface, setWgIface] = useState('wg0');
  const [peerName, setPeerName] = useState('');
  const [endpointHost, setEndpointHost] = useState('');
  const [qrConfig, setQrConfig] = useState<{ name: string; config: string; qrDataUrl: string } | null>(null);

  const loadStatus = useCallback(async () => {
    if (!isLive || !adminToken) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetchLiveFirewallVpnStatus(adminToken);
      setStatus(res);
      if (res.wgInterfaces.length > 0 && !res.wgInterfaces.some((i) => i.name === wgIface)) {
        setWgIface(res.wgInterfaces[0].name);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Status konnte nicht geladen werden.';
      if (msg === 'AUTH_REQUIRED') onRequireAuth?.();
      else setErrorMsg(msg);
    } finally {
      setBusy(false);
    }
  }, [adminToken, isLive, onRequireAuth, wgIface]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const handleAddRule = async (e: React.FormEvent) => {
    e.preventDefault();
    const portNum = Number(rulePort);
    if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
      setErrorMsg('Bitte einen gültigen Port (1–65535) angeben.');
      return;
    }
    if (!isLive) {
      setStatus((prev) => ({
        ...prev,
        nftRules: [
          {
            family: 'inet',
            table: 'arctis_nas',
            chain: 'input',
            handle: Date.now() % 10000,
            proto: ruleProto,
            dport: String(portNum),
            saddr: ruleSaddr.trim() || 'any',
            verdict: ruleVerdict,
            packets: 0,
            bytes: 0,
            comment: ruleComment.trim() || 'ArctisOS Regel',
            managedByArctis: true,
          },
          ...prev.nftRules,
        ],
      }));
      onNotify?.(`nftables-Regel (${ruleVerdict.toUpperCase()} ${ruleProto}/${portNum}) im Vorschau-Modus hinzugefügt.`);
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await runLiveFirewallVpnAction(adminToken, {
        action: 'nft_add_rule',
        proto: ruleProto,
        port: portNum,
        saddr: ruleSaddr.trim(),
        verdict: ruleVerdict,
        comment: ruleComment.trim(),
      });
      setStatus(res.status);
      onNotify?.(res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Regel konnte nicht angelegt werden.';
      if (msg === 'AUTH_REQUIRED' || msg === 'ROOT_CONTEXT_REQUIRED') onRequireAuth?.();
      else setErrorMsg(msg);
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteRule = async (handle: number) => {
    if (!isLive) {
      setStatus((prev) => ({
        ...prev,
        nftRules: prev.nftRules.filter((r) => r.handle !== handle),
      }));
      onNotify?.(`Regel #${handle} entfernt (Vorschau).`);
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusy(true);
    try {
      const res = await runLiveFirewallVpnAction(adminToken, { action: 'nft_delete_rule', handle });
      setStatus(res.status);
      onNotify?.(res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Löschen fehlgeschlagen.';
      if (msg === 'AUTH_REQUIRED' || msg === 'ROOT_CONTEXT_REQUIRED') onRequireAuth?.();
      else setErrorMsg(msg);
    } finally {
      setBusy(false);
    }
  };

  const showClientQr = async (name: string, configText: string) => {
    try {
      const qrDataUrl = await QRCode.toDataURL(configText, { width: 240, margin: 1 });
      setQrConfig({ name, config: configText, qrDataUrl });
    } catch {
      setQrConfig({ name, config: configText, qrDataUrl: '' });
    }
  };

  const handleAddWgPeer = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = peerName.trim() || 'Mobilgeraet';
    if (!isLive) {
      const demoConf = `[Interface]\nPrivateKey = <CLIENT_PRIVATE_KEY_GENERATED_ON_HOST>\nAddress = 10.66.66.${status.wgInterfaces[0]?.peers.length + 2 || 4}/32\nDNS = 1.1.1.1\n\n[Peer]\nPublicKey = ${status.wgInterfaces[0]?.publicKey || 'SERVER_PUBKEY'}\nEndpoint = ${endpointHost.trim() || hostname}:51820\nAllowedIPs = 0.0.0.0/0, ::/0\nPersistentKeepalive = 25`;
      setStatus((prev) => ({
        ...prev,
        wgInterfaces: prev.wgInterfaces.map((ifc) =>
          ifc.name === wgIface
            ? {
                ...ifc,
                peers: [
                  ...ifc.peers,
                  {
                    name: cleanName,
                    publicKey: `demoPub${Date.now().toString(36).padEnd(36, 'A')}=`,
                    hasPsk: true,
                    endpoint: '',
                    allowedIps: `10.66.66.${ifc.peers.length + 2}/32`,
                    latestHandshakeSec: 0,
                    rxBytes: 0,
                    txBytes: 0,
                    keepalive: 25,
                  },
                ],
              }
            : ifc
        ),
      }));
      setPeerName('');
      await showClientQr(cleanName, demoConf);
      onNotify?.(`WireGuard-Peer „${cleanName}“ im Vorschau-Modus erzeugt.`);
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await runLiveFirewallVpnAction(adminToken, {
        action: 'wg_add_peer',
        interfaceName: wgIface,
        peerName: cleanName,
        endpointHost: endpointHost.trim(),
      });
      setStatus(res.status);
      setPeerName('');
      onNotify?.(res.message);
      if (res.clientConfig) {
        await showClientQr(cleanName, res.clientConfig);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'WireGuard-Peer konnte nicht angelegt werden.';
      if (msg === 'AUTH_REQUIRED' || msg === 'ROOT_CONTEXT_REQUIRED') onRequireAuth?.();
      else setErrorMsg(msg);
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveWgPeer = async (interfaceName: string, publicKey: string) => {
    if (!isLive) {
      setStatus((prev) => ({
        ...prev,
        wgInterfaces: prev.wgInterfaces.map((ifc) =>
          ifc.name === interfaceName
            ? { ...ifc, peers: ifc.peers.filter((p) => p.publicKey !== publicKey) }
            : ifc
        ),
      }));
      onNotify?.('WireGuard-Peer entfernt (Vorschau).');
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusy(true);
    try {
      const res = await runLiveFirewallVpnAction(adminToken, {
        action: 'wg_remove_peer',
        interfaceName,
        publicKey,
      });
      setStatus(res.status);
      onNotify?.(res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Peer-Entfernung fehlgeschlagen.';
      if (msg === 'AUTH_REQUIRED' || msg === 'ROOT_CONTEXT_REQUIRED') onRequireAuth?.();
      else setErrorMsg(msg);
    } finally {
      setBusy(false);
    }
  };

  const totalWgPeers = status.wgInterfaces.reduce((acc, i) => acc + i.peers.length, 0);

  return (
    <div className="space-y-5">
      <DualViewStudioBanner
        title="Live nftables-Firewall & WireGuard VPN Studio"
        subtitle="Interaktive Paketfilter-Regeln, WireGuard-Peer-Provisioning mit QR-Code & Live-Handshake-Diagnose."
        versionTag="v3.8.0 Arktika Lanio"
        mode={studioMode}
        onModeChange={setStudioMode}
        onNotify={onNotify}
        reportFilename="arctisos-firewall-vpn-live.txt"
        buildReportText={() =>
          [
            `ArctisOS Live-Firewall & WireGuard Status (${hostname})`,
            `nftables: ${status.nftActive ? 'Aktiv' : 'Aus'} (${status.nftRules.length} Regeln) · WireGuard: ${status.wgInterfaces.length} Interfaces / ${totalWgPeers} Peers`,
            ...status.nftRules.map(
              (r) => `  [${r.verdict.toUpperCase()}] ${r.proto}/${r.dport} von ${r.saddr} (${r.comment || 'Regel'})`
            ),
          ].join('\n')
        }
        kpis={[
          { label: 'nftables-Engine', value: status.nftActive ? 'Aktiv' : 'Inaktiv', sublabel: `${status.nftRules.length} Regeln`, tone: status.nftActive ? 'ok' : 'warn' },
          { label: 'WireGuard-Tunnel', value: `${status.wgInterfaces.length} aktiv`, sublabel: `Host: ${hostname}` },
          { label: 'VPN-Peers', value: `${totalWgPeers}`, sublabel: 'Mit PSK & QR-Code' },
          { label: 'Modus', value: isLive ? 'Live-Host' : 'Vorschau', sublabel: 'Echtzeit-API' },
        ]}
        templates={[
          {
            id: 'fw-tpl-smb-lan',
            title: 'SMB3 nur für lokales LAN',
            description: 'Bereitet eine nftables-Regel für TCP 445 strikt auf 192.168.1.0/24 vor.',
            actionLabel: 'SMB-Regel vorbelegen',
            onApply: () => {
              setRuleProto('tcp');
              setRulePort('445');
              setRuleSaddr('192.168.1.0/24');
              setRuleVerdict('accept');
              setRuleComment('Samba SMB3 LAN');
              onNotify?.('nftables-Formular für SMB3 LAN (TCP 445) vorbelegt.');
            },
          },
          {
            id: 'fw-tpl-wg-port',
            title: 'WireGuard UDP 51820 öffnen',
            description: 'Konfiguriert die Standard-Eingangsregel für verschlüsselten WireGuard-Fernzugriff.',
            actionLabel: 'VPN-Regel vorbelegen',
            onApply: () => {
              setRuleProto('udp');
              setRulePort('51820');
              setRuleSaddr('any');
              setRuleVerdict('accept');
              setRuleComment('WireGuard VPN');
              onNotify?.('nftables-Formular für WireGuard (UDP 51820) vorbelegt.');
            },
          },
          {
            id: 'fw-tpl-refresh',
            title: 'Live-Zähler & Handshakes aktualisieren',
            description: 'Liest aktuelle Paket-Zähler aus nftables und WireGuard-Handshakes neu ein.',
            actionLabel: 'Jetzt aktualisieren',
            onApply: () => {
              void loadStatus();
              onNotify?.('Live-Firewall & WireGuard-Status aktualisiert.');
            },
          },
        ]}
        expertChecks={[
          {
            id: 'fwvpn-wg',
            title: 'WireGuard-Peers & letzte Handshakes prüfen',
            description: 'Zeigt Endpunkte, übertragene Bytes und Keepalive-Zeiten jedes VPN-Geräts.',
            command: 'sudo wg show',
          },
          {
            id: 'fwvpn-nft',
            title: 'ArctisOS nftables-Tabelle auslesen',
            description: 'Listet die verwaltete Tabelle inet arctis_nas inkl. Handles und Zählern.',
            command: 'sudo nft list table inet arctis_nas',
          },
          {
            id: 'fwvpn-systemd',
            title: 'WireGuard Systemd-Dienst prüfen',
            description: 'Verifiziert den Autostart- und Dienststatus des primären wg0-Interfaces.',
            command: 'systemctl status wg-quick@wg0 --no-pager',
          },
        ]}
      />

      {errorMsg && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-600 dark:text-rose-300">
          {errorMsg}
        </div>
      )}

      {/* 1. Interactive nftables Firewall Manager */}
      <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0A0A0A] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Shield className="w-4 h-4 text-sky-500" />
              <span>Interaktiver nftables-Firewall-Manager</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Verwaltet die sichere Tabelle <span className="font-mono">inet arctis_nas</span> (Policy accept · Aussperrschutz für SSH/WebUI) mit Live-Paket- & Byte-Zählern.
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => void loadStatus()}
            className="min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-white/15 text-xs font-medium inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
            <span>Neu laden</span>
          </button>
        </div>

        {/* Add Rule Form */}
        <form onSubmit={handleAddRule} className="grid grid-cols-2 sm:grid-cols-6 gap-2.5">
          <select
            value={ruleVerdict}
            onChange={(e) => setRuleVerdict(e.target.value as 'accept' | 'drop')}
            className="min-h-[38px] px-2.5 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-black text-xs font-semibold"
          >
            <option value="accept">ACCEPT (Erlauben)</option>
            <option value="drop">DROP (Blockieren)</option>
          </select>
          <select
            value={ruleProto}
            onChange={(e) => setRuleProto(e.target.value as 'tcp' | 'udp')}
            className="min-h-[38px] px-2.5 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-black text-xs font-mono"
          >
            <option value="tcp">TCP</option>
            <option value="udp">UDP</option>
          </select>
          <input
            type="number"
            min={1}
            max={65535}
            value={rulePort}
            onChange={(e) => setRulePort(e.target.value)}
            placeholder="Port"
            className="min-h-[38px] px-2.5 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-black text-xs font-mono"
          />
          <input
            type="text"
            value={ruleSaddr}
            onChange={(e) => setRuleSaddr(e.target.value)}
            placeholder="Quelle CIDR (optional)"
            className="min-h-[38px] px-2.5 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-black text-xs font-mono"
          />
          <input
            type="text"
            value={ruleComment}
            onChange={(e) => setRuleComment(e.target.value)}
            placeholder="Kommentar"
            className="min-h-[38px] px-2.5 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-black text-xs"
          />
          <button
            type="submit"
            disabled={busy}
            className="min-h-[38px] px-3 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Regel aktivieren</span>
          </button>
        </form>

        {/* Rules Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-white/10 text-slate-500 dark:text-slate-400">
              <tr>
                <th className="py-2 pr-3 font-medium">Aktion</th>
                <th className="py-2 pr-3 font-medium">Protokoll / Port</th>
                <th className="py-2 pr-3 font-medium">Quelle</th>
                <th className="py-2 pr-3 font-medium">Tabelle</th>
                <th className="py-2 pr-3 font-medium text-right">Treffer (Pakete / Traffic)</th>
                <th className="py-2 pr-3 font-medium">Kommentar</th>
                <th className="py-2 text-right font-medium">Steuerung</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
              {status.nftRules.map((r) => (
                <tr key={`${r.table}-${r.chain}-${r.handle}`} className="hover:bg-slate-50 dark:hover:bg-white/[0.02]">
                  <td className="py-2.5 pr-3 font-mono font-semibold">
                    <span className={r.verdict === 'accept' ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'}>
                      {r.verdict.toUpperCase()}
                    </span>
                  </td>
                  <td className="py-2.5 pr-3 font-mono tabular-nums">
                    {r.proto}/{r.dport}
                  </td>
                  <td className="py-2.5 pr-3 font-mono">{r.saddr}</td>
                  <td className="py-2.5 pr-3 font-mono text-slate-500">{r.table}.{r.chain}</td>
                  <td className="py-2.5 pr-3 font-mono tabular-nums text-right">
                    {r.packets.toLocaleString('de-DE')} · {formatBytes(r.bytes)}
                  </td>
                  <td className="py-2.5 pr-3 text-slate-600 dark:text-slate-300">{r.comment || '—'}</td>
                  <td className="py-2.5 text-right">
                    {r.managedByArctis ? (
                      <button
                        type="button"
                        onClick={() => void handleDeleteRule(r.handle)}
                        className="text-rose-500 hover:text-rose-400 inline-flex items-center gap-1 font-medium"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Entfernen</span>
                      </button>
                    ) : (
                      <span className="text-slate-400">Extern</span>
                    )}
                  </td>
                </tr>
              ))}
              {status.nftRules.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-slate-500">
                    Noch keine nftables-Regeln geladen.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 2. Live WireGuard Peer Manager with QR-Code Provisioning */}
      <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0A0A0A] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-sky-500" />
              <span>WireGuard Live-Peer-Manager & QR-Code-Provisionierung</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Erstellt echte Curve25519-Schlüsselpaare + Preshared-Key direkt auf dem Host, synchronisiert live per <span className="font-mono">wg syncconf</span> ohne Tunnel-Abbruch und erzeugt den Smartphone-QR-Code.
            </p>
          </div>
        </div>

        <form onSubmit={handleAddWgPeer} className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
          <select
            value={wgIface}
            onChange={(e) => setWgIface(e.target.value)}
            className="min-h-[38px] px-3 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-black text-xs font-mono"
          >
            {status.wgInterfaces.length > 0 ? (
              status.wgInterfaces.map((ifc) => (
                <option key={ifc.name} value={ifc.name}>
                  {ifc.name} ({ifc.address})
                </option>
              ))
            ) : (
              <option value="wg0">wg0</option>
            )}
          </select>
          <input
            type="text"
            value={peerName}
            onChange={(e) => setPeerName(e.target.value)}
            placeholder="Gerätename (z. B. Pixel-9-Admin)"
            className="min-h-[38px] px-3 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-black text-xs"
            required
          />
          <input
            type="text"
            value={endpointHost}
            onChange={(e) => setEndpointHost(e.target.value)}
            placeholder="Öffentliche Domain / DynDNS (optional)"
            className="min-h-[38px] px-3 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-black text-xs font-mono"
          />
          <button
            type="submit"
            disabled={busy}
            className="min-h-[38px] px-3 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
          >
            <QrCode className="w-3.5 h-3.5" />
            <span>Peer + QR erzeugen</span>
          </button>
        </form>

        {/* Active Interfaces & Peers */}
        <div className="space-y-4">
          {status.wgInterfaces.map((ifc) => (
            <div key={ifc.name} className="border-t border-slate-100 dark:border-white/[0.06] pt-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="font-mono font-semibold text-slate-900 dark:text-white">
                  {ifc.name} · {ifc.address} · UDP/{ifc.listenPort}
                </div>
                <div className={ifc.active ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-slate-400'}>
                  {ifc.active ? 'AKTIV' : 'GESTOPPT'} · {ifc.peers.length} Peer(s)
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-white/[0.06]">
                    <tr>
                      <th className="py-2 pr-3 font-medium">Peer</th>
                      <th className="py-2 pr-3 font-medium">Tunnel-IP</th>
                      <th className="py-2 pr-3 font-medium">Endpoint</th>
                      <th className="py-2 pr-3 font-medium text-right">RX / TX</th>
                      <th className="py-2 pr-3 font-medium text-right">Letzter Handshake</th>
                      <th className="py-2 text-right font-medium">Aktion</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-white/[0.05]">
                    {ifc.peers.map((peer) => {
                      const agoSec = peer.latestHandshakeSec
                        ? Math.max(0, Math.floor(Date.now() / 1000) - peer.latestHandshakeSec)
                        : null;
                      return (
                        <tr key={peer.publicKey}>
                          <td className="py-2.5 pr-3">
                            <div className="font-medium text-slate-900 dark:text-white">{peer.name}</div>
                            <div className="text-[11px] font-mono text-slate-400">
                              {peer.publicKey.slice(0, 14)}… {peer.hasPsk ? '· PSK' : ''}
                            </div>
                          </td>
                          <td className="py-2.5 pr-3 font-mono tabular-nums">{peer.allowedIps}</td>
                          <td className="py-2.5 pr-3 font-mono text-slate-500">{peer.endpoint || '—'}</td>
                          <td className="py-2.5 pr-3 font-mono tabular-nums text-right">
                            {formatBytes(peer.rxBytes)} / {formatBytes(peer.txBytes)}
                          </td>
                          <td className="py-2.5 pr-3 font-mono tabular-nums text-right">
                            {agoSec === null
                              ? 'Noch nie'
                              : agoSec < 180
                              ? `vor ${agoSec}s`
                              : `vor ${Math.round(agoSec / 60)}m`}
                          </td>
                          <td className="py-2.5 text-right">
                            <button
                              type="button"
                              onClick={() => void handleRemoveWgPeer(ifc.name, peer.publicKey)}
                              className="text-rose-500 hover:text-rose-400 inline-flex items-center gap-1 font-medium"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Widerrufen</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* QR Code Modal for newly created WireGuard Peer */}
      {qrConfig && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#0A0A0A] p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-semibold">WireGuard-Konfiguration: {qrConfig.name}</h4>
              <button
                type="button"
                onClick={() => setQrConfig(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {qrConfig.qrDataUrl && (
              <div className="flex justify-center bg-white p-3 rounded-xl">
                <img
                  src={qrConfig.qrDataUrl}
                  alt={`WireGuard QR Code für ${qrConfig.name}`}
                  className="w-56 h-56"
                />
              </div>
            )}
            <pre className="p-3 rounded-lg bg-slate-950 text-slate-200 text-[11px] font-mono overflow-x-auto max-h-44">
              {qrConfig.config}
            </pre>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard.writeText(qrConfig.config);
                  onNotify?.('WireGuard-Konfiguration in die Zwischenablage kopiert.');
                }}
                className="flex-1 min-h-[40px] rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Konfiguration kopieren</span>
              </button>
              <button
                type="button"
                onClick={() => setQrConfig(null)}
                className="min-h-[40px] px-4 rounded-lg border border-slate-300 dark:border-white/15 text-xs font-medium"
              >
                Schließen
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
