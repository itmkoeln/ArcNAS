import React, { useEffect, useState } from 'react';
import {
  Activity,
  Ban,
  Check,
  Compass,
  Copy,
  Lock,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Trash2,
  Unlock,
  Zap,
} from 'lucide-react';
import {
  fetchLiveFirewallStatus,
  FirewallBlockedIpItem,
  LiveFirewallStatusResponse,
  LiveTrafficSnapshotResult,
  runLiveFirewallAction,
} from '../../utils/liveHostClient';

interface LiveFirewallGuardPanelProps {
  connectionMode: 'live-host' | 'offline-preview' | string;
  adminToken: string | null;
  onRequireAuth?: () => void;
  onNotify: (msg: string) => void;
  initialViewMode?: 'guided' | 'expert';
}

const PREVIEW_FIREWALL_STATUS: LiveFirewallStatusResponse = {
  ok: true,
  checkedAt: new Date().toISOString(),
  backend: 'nftables',
  nftAvailable: true,
  ufwAvailable: false,
  active: true,
  antiLockoutEnabled: true,
  protectedPorts: [22, 80, 443, 3000],
  defaultInputPolicy: 'drop',
  rules: [
    { id: 'lock-22', port: 22, proto: 'tcp', action: 'accept', source: 'any', comment: 'SSH Admin', locked: true },
    { id: 'lock-443', port: 443, proto: 'tcp', action: 'accept', source: 'any', comment: 'HTTPS Reverse-Proxy', locked: true },
    { id: 'fw-smb', port: 445, proto: 'tcp', action: 'accept', source: '192.168.178.0/24', comment: 'SMB Heimnetz', locked: false },
    { id: 'fw-wg', port: 51820, proto: 'udp', action: 'accept', source: 'any', comment: 'WireGuard VPN', locked: false },
  ],
  blockedIps: [
    {
      id: 'ips-prev-1',
      ip: '198.51.100.44',
      family: 'ipv4',
      reason: 'Wiederholte SSH-Brute-Force-Versuche',
      bannedAt: new Date(Date.now() - 3600_000).toISOString(),
      expiresAt: new Date(Date.now() + 23 * 3600_000).toISOString(),
      source: 'ips-auto',
    },
  ],
  lastAppliedAt: new Date(Date.now() - 7200_000).toISOString(),
  liveRulesetPreview:
    'table inet arctis_v287 {\n  chain input {\n    type filter hook input priority 0; policy drop;\n    iifname "lo" accept\n    ct state established,related accept\n    tcp dport { 22, 80, 443, 3000 } accept\n    ip saddr 198.51.100.44 drop\n  }\n}',
};

const PREVIEW_TRAFFIC_SNAPSHOT: LiveTrafficSnapshotResult = {
  capturedAt: new Date().toISOString(),
  ssAvailable: true,
  activeConnections: 9,
  uniqueClients: 4,
  clients: [
    { remoteIp: '192.168.178.24', localPort: 445, service: 'SMB/CIFS', proto: 'tcp', state: 'ESTABLISHED', connections: 3 },
    { remoteIp: '192.168.178.51', localPort: 8096, service: 'Jellyfin', proto: 'tcp', state: 'ESTABLISHED', connections: 2 },
    { remoteIp: '10.8.0.2', localPort: 2283, service: 'Immich', proto: 'tcp', state: 'ESTABLISHED', connections: 2 },
    { remoteIp: '203.0.113.88', localPort: 22, service: 'SSH', proto: 'tcp', state: 'ESTABLISHED', connections: 2 },
  ],
  interfaces: [
    { iface: 'enp4s0f0', rxMb: 4820.4, txMb: 12490.8 },
    { iface: 'wg0', rxMb: 312.6, txMb: 940.2 },
  ],
};

export const LiveFirewallGuardPanel: React.FC<LiveFirewallGuardPanelProps> = ({
  connectionMode,
  adminToken,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const isLive = connectionMode === 'live-host';
  const [viewMode, setViewMode] = useState<'guided' | 'expert'>(initialViewMode);
  const [status, setStatus] = useState<LiveFirewallStatusResponse | null>(isLive ? null : PREVIEW_FIREWALL_STATUS);
  const [traffic, setTraffic] = useState<LiveTrafficSnapshotResult | null>(isLive ? null : PREVIEW_TRAFFIC_SNAPSHOT);
  const [busy, setBusy] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);

  // Firewall Rule Form
  const [port, setPort] = useState(8096);
  const [proto, setProto] = useState<'tcp' | 'udp'>('tcp');
  const [ruleAction, setRuleAction] = useState<'accept' | 'drop'>('accept');
  const [source, setSource] = useState('any');
  const [comment, setComment] = useState('');
  const [policy, setPolicy] = useState<'drop' | 'accept'>('drop');

  // IPS Blocklist Form
  const [banIpInput, setBanIpInput] = useState('');
  const [banReason, setBanReason] = useState('Verdächtiger Zugriff / Port-Scan');
  const [banDurationHours, setBanDurationHours] = useState(24);

  const load = async () => {
    if (!isLive) {
      setTraffic({ ...PREVIEW_TRAFFIC_SNAPSHOT, capturedAt: new Date().toISOString() });
      return;
    }
    if (!adminToken) return;
    setBusy(true);
    try {
      const [res, snap] = await Promise.all([
        fetchLiveFirewallStatus(adminToken),
        runLiveFirewallAction(adminToken, { action: 'traffic_snapshot' }).catch(() => null),
      ]);
      setStatus(res);
      if (snap?.trafficSnapshot) setTraffic(snap.trafficSnapshot);
      if (res.defaultInputPolicy === 'accept' || res.defaultInputPolicy === 'drop') {
        setPolicy(res.defaultInputPolicy);
      }
    } catch (err) {
      if ((err as Error).message === 'AUTH_REQUIRED') onRequireAuth?.();
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    void load();
  }, [isLive, adminToken]);

  const runAction = async (payload: Record<string, unknown>) => {
    if (!isLive) {
      const act = String(payload.action || '');
      if (act === 'traffic_snapshot') {
        setTraffic({ ...PREVIEW_TRAFFIC_SNAPSHOT, capturedAt: new Date().toISOString() });
        onNotify('Vorschau: Live Client-Traffic-Snapshot aktualisiert.');
        return;
      }
      if (act === 'ban_ip') {
        const ip = String(payload.ip || '').trim();
        if (!ip || ip === '127.0.0.1' || ip === '::1') {
          onNotify('Anti-Aussperr-Schutz: Loopback- oder ungültige IP darf nicht gesperrt werden.');
          return;
        }
        const entry: FirewallBlockedIpItem = {
          id: `ips-${Date.now()}`,
          ip,
          family: ip.includes(':') ? 'ipv6' : 'ipv4',
          reason: String(payload.reason || 'Manuelle IPS-Sperre'),
          bannedAt: new Date().toISOString(),
          expiresAt: Number(payload.durationHours) > 0 ? new Date(Date.now() + Number(payload.durationHours) * 3600_000).toISOString() : null,
          source: 'manual',
        };
        setStatus((prev) =>
          prev ? { ...prev, blockedIps: [entry, ...(prev.blockedIps || []).filter((b) => b.ip !== ip)] } : prev
        );
        onNotify(`Vorschau: IP ${ip} auf die IPS-Sperrliste gesetzt.`);
        return;
      }
      if (act === 'unban_ip') {
        const ip = String(payload.ip || '');
        const id = String(payload.id || '');
        setStatus((prev) =>
          prev
            ? { ...prev, blockedIps: (prev.blockedIps || []).filter((b) => b.id !== id && b.ip !== ip) }
            : prev
        );
        onNotify(`Vorschau: IP ${ip || id} erfolgreich entsperrt.`);
        return;
      }
      onNotify('Live nftables/ufw Firewall-Steuerung erfordert eine aktive Host-Verbindung.');
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusy(true);
    try {
      const res = await runLiveFirewallAction(adminToken, payload);
      setStatus(res.status);
      if (res.trafficSnapshot) setTraffic(res.trafficSnapshot);
      onNotify(res.message);
    } catch (err) {
      const msg = (err as Error).message;
      if (msg === 'AUTH_REQUIRED') onRequireAuth?.();
      else onNotify(msg);
    } finally {
      setBusy(false);
    }
  };

  const copyCommand = (cmd: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(cmd);
    }
    setCopiedCmd(cmd);
    onNotify('Firewall-/Traffic-Befehl in die Zwischenablage kopiert.');
    setTimeout(() => setCopiedCmd(null), 1800);
  };

  const blockedIps = status?.blockedIps || [];
  const activeClients = traffic?.clients || [];

  return (
    <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-100 dark:border-white/[0.08]">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Live Client-Traffic-Monitor, Interaktive IPS-Sperrliste &amp; Firewall
            </h2>
          </div>
          <p className="text-xs font-mono text-slate-500 mt-1">
            Backend: {status?.backend || 'nftables/ufw'} · Anti-Aussperr-Schutz aktiv (SSH/WebUI &amp; eigene Admin-IP geschützt)
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-white/[0.12] p-0.5 bg-slate-50 dark:bg-[#141414]">
            <button
              type="button"
              onClick={() => setViewMode('guided')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                viewMode === 'guided'
                  ? 'bg-[#0067C0] dark:bg-[#0078D4] text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Compass className="w-3.5 h-3.5" />
              Ansicht 1: Traffic &amp; IPS-Assistent
            </button>
            <button
              type="button"
              onClick={() => setViewMode('expert')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                viewMode === 'expert'
                  ? 'bg-[#0067C0] dark:bg-[#0078D4] text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Terminal className="w-3.5 h-3.5" />
              Ansicht 2: Experten-nftables &amp; ss
            </button>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => void runAction({ action: 'traffic_snapshot' })}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.14]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
            Traffic-Snapshot
          </button>
        </div>
      </div>

      {viewMode === 'guided' ? (
        <div className="space-y-5">
          {/* Live Client-Traffic-Monitor + Interactive IPS Blocklist Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Live Client-Traffic-Monitor */}
            <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white inline-flex items-center gap-2">
                  <Activity className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                  Live Client-Traffic-Monitor
                </h3>
                <span className="font-mono text-[11px] tabular-nums text-slate-500">
                  {traffic?.uniqueClients ?? 0} Clients · {traffic?.activeConnections ?? 0} Verb.
                </span>
              </div>

              {(traffic?.interfaces || []).length > 0 && (
                <div className="flex flex-wrap gap-3 text-[11px] font-mono tabular-nums text-slate-500 border-b border-slate-100 dark:border-white/[0.06] pb-2">
                  {(traffic?.interfaces || []).map((ifc) => (
                    <span key={ifc.iface}>
                      {ifc.iface}: RX {ifc.rxMb} MB · TX {ifc.txMb} MB
                    </span>
                  ))}
                </div>
              )}

              {activeClients.length === 0 ? (
                <div className="py-5 text-center text-xs text-slate-500">
                  Keine aktiven externen TCP/UDP-Clientverbindungen erkannt.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-white/[0.06] text-xs max-h-60 overflow-y-auto">
                  {activeClients.map((c, idx) => (
                    <div
                      key={`${c.remoteIp}-${c.localPort}-${idx}`}
                      className="py-2 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0 font-mono">
                        <div className="font-semibold text-slate-900 dark:text-white">{c.remoteIp}</div>
                        <div className="text-[11px] text-slate-500">
                          {c.service} ({c.localPort}/{c.proto}) · {c.connections}x {c.state}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void runAction({
                            action: 'ban_ip',
                            ip: c.remoteIp,
                            reason: `Live-Monitor Sperre (${c.service} Port ${c.localPort})`,
                            durationHours: 24,
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium border border-rose-300 dark:border-rose-500/40 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-500/10 shrink-0"
                      >
                        <Ban className="w-3 h-3" />
                        Sperren
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Interactive IPS Blocklist */}
            <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white inline-flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                  Interaktive IPS-Sperrliste ({blockedIps.length})
                </h3>
                <span className="font-mono text-[11px] text-amber-600 dark:text-amber-400">
                  Admin-IP geschützt
                </span>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!banIpInput.trim()) return;
                  void runAction({
                    action: 'ban_ip',
                    ip: banIpInput.trim(),
                    reason: banReason.trim(),
                    durationHours: banDurationHours,
                  });
                  setBanIpInput('');
                }}
                className="grid grid-cols-1 sm:grid-cols-6 gap-2 text-xs"
              >
                <input
                  type="text"
                  value={banIpInput}
                  onChange={(e) => setBanIpInput(e.target.value)}
                  placeholder="IPv4 / IPv6 (z. B. 203.0.113.5)"
                  className="sm:col-span-2 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.14] bg-white dark:bg-black font-mono"
                />
                <input
                  type="text"
                  value={banReason}
                  onChange={(e) => setBanReason(e.target.value)}
                  placeholder="Sperrgrund"
                  className="sm:col-span-2 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.14] bg-white dark:bg-black"
                />
                <select
                  value={banDurationHours}
                  onChange={(e) => setBanDurationHours(Number(e.target.value))}
                  className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.14] bg-white dark:bg-black font-mono"
                >
                  <option value={1}>1 Std.</option>
                  <option value={24}>24 Std.</option>
                  <option value={168}>7 Tage</option>
                  <option value={0}>Dauerhaft</option>
                </select>
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold"
                >
                  <Ban className="w-3.5 h-3.5" />
                  Sperren
                </button>
              </form>

              {blockedIps.length === 0 ? (
                <div className="py-5 text-center text-xs text-slate-500">
                  Aktuell sind keine IP-Adressen auf der IPS-Sperrliste eingetragen.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-white/[0.06] text-xs max-h-48 overflow-y-auto">
                  {blockedIps.map((entry) => (
                    <div key={entry.id} className="py-2 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-mono font-semibold text-rose-600 dark:text-rose-400">
                          {entry.ip}{' '}
                          <span className="font-normal text-slate-500 text-[11px]">
                            · {entry.expiresAt ? `bis ${new Date(entry.expiresAt).toLocaleString('de-DE')}` : 'Dauerhaft'}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">{entry.reason}</div>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void runAction({ action: 'unban_ip', id: entry.id, ip: entry.ip })}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium border border-emerald-300 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-500/10 shrink-0"
                      >
                        <Unlock className="w-3 h-3" />
                        Entsperren
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Firewall Policy & Port Rules */}
          <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-white/[0.08]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Port-Regeln &amp; Standard-Policy (nftables / ufw)
              </h3>
              <div className="flex items-center gap-2">
                <select
                  value={policy}
                  onChange={(e) => setPolicy(e.target.value as 'drop' | 'accept')}
                  className="px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-white/[0.14] bg-white dark:bg-black"
                >
                  <option value="drop">Standard-Input: DROP</option>
                  <option value="accept">Standard-Input: ACCEPT</option>
                </select>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void runAction({ action: 'apply_ruleset', defaultInputPolicy: policy })}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#0067C0] dark:bg-[#0078D4] text-white"
                >
                  <Zap className="w-3.5 h-3.5" />
                  Live anwenden
                </button>
              </div>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void runAction({ action: 'add_rule', port, proto, ruleAction, source, comment });
                setComment('');
              }}
              className="grid grid-cols-2 sm:grid-cols-6 gap-2 text-xs"
            >
              <input
                type="number"
                min={1}
                max={65535}
                value={port}
                onChange={(e) => setPort(Number(e.target.value))}
                placeholder="Port"
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.14] bg-white dark:bg-black font-mono tabular-nums"
              />
              <select
                value={proto}
                onChange={(e) => setProto(e.target.value as 'tcp' | 'udp')}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.14] bg-white dark:bg-black font-mono"
              >
                <option value="tcp">TCP</option>
                <option value="udp">UDP</option>
              </select>
              <select
                value={ruleAction}
                onChange={(e) => setRuleAction(e.target.value as 'accept' | 'drop')}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.14] bg-white dark:bg-black font-mono"
              >
                <option value="accept">ALLOW / ACCEPT</option>
                <option value="drop">BLOCK / DROP</option>
              </select>
              <input
                type="text"
                value={source}
                onChange={(e) => setSource(e.target.value)}
                placeholder="any oder 192.168.1.0/24"
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.14] bg-white dark:bg-black font-mono"
              />
              <input
                type="text"
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Kommentar (z. B. Jellyfin)"
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.14] bg-white dark:bg-black"
              />
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.14] font-semibold hover:bg-slate-50 dark:hover:bg-white/[0.05]"
              >
                <Plus className="w-3.5 h-3.5" /> Regel
              </button>
            </form>

            <div className="divide-y divide-slate-100 dark:divide-white/[0.06] border border-slate-200 dark:border-white/[0.08] rounded-lg">
              {(status?.rules || []).map((r) => (
                <div key={r.id} className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-3 font-mono">
                    <span
                      className={
                        r.action === 'accept'
                          ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                          : 'text-red-500 font-semibold'
                      }
                    >
                      {r.action.toUpperCase()}
                    </span>
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {r.port}/{r.proto}
                    </span>
                    <span className="text-slate-500">Quelle: {r.source}</span>
                    <span className="font-sans text-slate-600 dark:text-slate-300">{r.comment}</span>
                  </div>
                  {r.locked ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-mono text-amber-600 dark:text-amber-400">
                      <Lock className="w-3 h-3" /> Anti-Aussperr-Schutz
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void runAction({ action: 'delete_rule', id: r.id })}
                      className="p-1 rounded-md border border-red-200 dark:border-red-900/50 text-red-500"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        /* Ansicht 2: Experten-nftables, ss & Fail2ban/IPS-Diagnose */
        <div className="space-y-4">
          <div className="space-y-2.5">
            {[
              {
                label: 'Aktive TCP/UDP-Clientverbindungen inkl. Prozess anzeigen',
                cmd: 'sudo ss -tunap state established',
              },
              {
                label: 'Aktives nftables-Regelwerk inkl. Handle-Nummern ausgeben',
                cmd: 'sudo nft -a list ruleset',
              },
              {
                label: 'Einzelne IP sofort per nftables blockieren (Beispiel)',
                cmd: 'sudo nft add rule inet arctis_v287 input ip saddr 203.0.113.5 drop',
              },
              {
                label: 'SSH-Fehlanmeldungen & Brute-Force-Quellen aus journald prüfen',
                cmd: 'sudo journalctl -u sshd -n 50 --no-pager | grep -E "Failed|Invalid"',
              },
            ].map((entry) => (
              <div
                key={entry.label}
                className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#111111] flex flex-wrap items-center justify-between gap-2"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="text-xs font-medium text-slate-800 dark:text-slate-200">{entry.label}</div>
                  <code className="block font-mono text-[11px] text-[#0067C0] dark:text-[#4CC2FF] break-all">
                    {entry.cmd}
                  </code>
                </div>
                <button
                  type="button"
                  onClick={() => copyCommand(entry.cmd)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium border border-slate-200 dark:border-white/[0.14] hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                >
                  {copiedCmd === entry.cmd ? (
                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  Kopieren
                </button>
              </div>
            ))}
          </div>

          {status?.liveRulesetPreview && (
            <pre className="p-3 rounded-lg bg-slate-950 text-slate-300 font-mono text-[11px] max-h-56 overflow-auto">
              {status.liveRulesetPreview}
            </pre>
          )}
        </div>
      )}
    </section>
  );
};
