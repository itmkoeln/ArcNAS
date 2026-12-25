import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  KeyRound,
  Lock,
  Network,
  Play,
  RefreshCw,
  ShieldCheck,
  Terminal,
  XCircle,
} from 'lucide-react';
import {
  executeHostAction,
  fetchLiveNetworkVpn,
  fetchLiveOperations,
  LiveConnectionMode,
  LiveNetworkVpnStatus,
  LiveOperationsStatus,
  queryLiveGrafanaTelemetry,
} from '../../utils/liveHostClient';

interface LiveSubsystemBaseProps {
  connectionMode?: LiveConnectionMode;
  adminToken?: string | null;
  onRequireAuth?: () => void;
  onNotify: (msg: string) => void;
}

// =============================================================================
// 1. Live Network & VPN Host Bar (systemd-networkd, WireGuard, Tailscale)
// =============================================================================
interface LiveNetworkVpnBarProps extends LiveSubsystemBaseProps {
  interfaces: string[];
  onRefreshLiveHost?: () => void;
}

export const LiveNetworkVpnBar: React.FC<LiveNetworkVpnBarProps> = ({
  connectionMode = 'preview',
  adminToken = null,
  onRequireAuth,
  onNotify,
  interfaces,
  onRefreshLiveHost,
}) => {
  const isLive = connectionMode === 'live-host';
  const [status, setStatus] = useState<LiveNetworkVpnStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [iface, setIface] = useState(interfaces[0] || 'eth0');
  const [ipMode, setIpMode] = useState<'dhcp' | 'static'>('dhcp');
  const [ipv4Cidr, setIpv4Cidr] = useState('192.168.10.50/24');
  const [gateway, setGateway] = useState('192.168.10.1');
  const [dns, setDns] = useState('1.1.1.1');
  const [genPubKey, setGenPubKey] = useState<string | null>(null);
  const [rawExpanded, setRawExpanded] = useState(false);

  useEffect(() => {
    if (interfaces.length > 0 && !interfaces.includes(iface)) {
      setIface(interfaces[0]);
    }
  }, [interfaces, iface]);

  const refresh = useCallback(async () => {
    if (!isLive) return;
    setLoading(true);
    try {
      const data = await fetchLiveNetworkVpn();
      setStatus(data);
    } catch {
      // Silent fallback in preview/offline
    } finally {
      setLoading(false);
    }
  }, [isLive]);

  useEffect(() => {
    if (isLive) void refresh();
  }, [isLive, refresh]);

  const runAction = async (key: string, action: string, params: Record<string, unknown>) => {
    if (!isLive) {
      onNotify(`Vorschau-Modus: Auf einem echten Arch-Host wird "${action}" direkt ausgeführt.`);
      return;
    }
    setBusyAction(key);
    try {
      const res = await executeHostAction(adminToken, action, params);
      if (key === 'wg_genkey' && res.output) {
        setGenPubKey(res.output);
      }
      onNotify(res.message);
      await refresh();
      onRefreshLiveHost?.();
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
      } else {
        onNotify(err instanceof Error ? err.message : 'Netzwerk-Aktion fehlgeschlagen.');
      }
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <Network className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <span>Arch Live-Netzwerk &amp; VPN Steuerung</span>
              <span className="font-mono text-[11px] font-normal text-slate-500">
                {isLive ? 'systemd-networkd · wg · tailscale' : 'Vorschau'}
              </span>
            </div>
            <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              WireGuard: {isLive ? (status?.wireguardActive ? 'aktiv' : 'inaktiv') : 'bereit'} ·
              Tailscale: {isLive ? status?.tailscale.backendState || 'offline' : 'bereit'}
              {status?.tailscale.selfIp ? ` (${status.tailscale.selfIp})` : ''}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {isLive && !adminToken && onRequireAuth && (
            <button
              type="button"
              onClick={onRequireAuth}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 font-medium text-[#0067C0] dark:text-[#4CC2FF] border border-[#0067C0]/30 dark:border-[#4CC2FF]/30 rounded-lg"
            >
              <Lock className="w-3.5 h-3.5" />
              Admin anmelden
            </button>
          )}
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void runAction('wg_genkey', 'wireguard_action', { subAction: 'genkey' })}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 font-medium border border-slate-200 dark:border-white/[0.12] rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] disabled:opacity-50"
          >
            <KeyRound className="w-3.5 h-3.5" />
            wg genkey
          </button>
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void runAction('ts_up', 'tailscale_action', { subAction: 'up' })}
            className="px-2.5 py-1.5 font-medium border border-slate-200 dark:border-white/[0.12] rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] disabled:opacity-50"
          >
            tailscale up
          </button>
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void runAction('ts_down', 'tailscale_action', { subAction: 'down' })}
            className="px-2.5 py-1.5 font-medium border border-slate-200 dark:border-white/[0.12] rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] disabled:opacity-50"
          >
            tailscale down
          </button>
          {isLive && (
            <>
              <button
                type="button"
                onClick={() => setRawExpanded((v) => !v)}
                className="px-2.5 py-1.5 font-mono text-[11px] border border-slate-200 dark:border-white/[0.12] rounded-lg text-slate-600 dark:text-slate-300"
              >
                {rawExpanded ? 'Ausgabe ausblenden' : 'wg / networkctl'}
              </button>
              <button
                type="button"
                onClick={() => void refresh()}
                disabled={loading}
                className="p-1.5 border border-slate-200 dark:border-white/[0.12] rounded-lg text-slate-600 dark:text-slate-300"
                title="Live-Status aktualisieren"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </>
          )}
        </div>
      </div>

      {/* systemd-networkd Quick Static / DHCP Apply */}
      <div className="pt-3 border-t border-slate-100 dark:border-white/[0.07] flex flex-wrap items-center gap-2 text-xs">
        <span className="font-medium text-slate-600 dark:text-slate-400">systemd-networkd:</span>
        <select
          value={iface}
          onChange={(e) => setIface(e.target.value)}
          className="px-2.5 py-1.5 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.12] rounded-lg"
        >
          {(interfaces.length > 0 ? interfaces : ['eth0']).map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
        <select
          value={ipMode}
          onChange={(e) => setIpMode(e.target.value as 'dhcp' | 'static')}
          className="px-2.5 py-1.5 bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.12] rounded-lg"
        >
          <option value="dhcp">DHCP (Automatisch)</option>
          <option value="static">Statische IPv4</option>
        </select>
        {ipMode === 'static' && (
          <>
            <input
              type="text"
              value={ipv4Cidr}
              onChange={(e) => setIpv4Cidr(e.target.value)}
              placeholder="192.168.10.50/24"
              className="w-36 px-2.5 py-1.5 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.12] rounded-lg"
            />
            <input
              type="text"
              value={gateway}
              onChange={(e) => setGateway(e.target.value)}
              placeholder="Gateway"
              className="w-32 px-2.5 py-1.5 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.12] rounded-lg"
            />
            <input
              type="text"
              value={dns}
              onChange={(e) => setDns(e.target.value)}
              placeholder="DNS"
              className="w-28 px-2.5 py-1.5 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.12] rounded-lg"
            />
          </>
        )}
        <button
          type="button"
          disabled={busyAction !== null}
          onClick={() =>
            void runAction('networkd', 'apply_networkd_config', {
              iface,
              mode: ipMode,
              ipv4Cidr: ipMode === 'static' ? ipv4Cidr : '',
              gateway: ipMode === 'static' ? gateway : '',
              dns,
            })
          }
          className="px-3 py-1.5 font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] rounded-lg disabled:opacity-50"
        >
          {busyAction === 'networkd' ? 'Schreibe .network...' : 'Auf Host anwenden'}
        </button>
      </div>

      {genPubKey && (
        <div className="px-3 py-2 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-xs font-mono text-emerald-700 dark:text-emerald-300 break-all">
          Erzeugter WireGuard Public Key: {genPubKey}
        </div>
      )}

      {rawExpanded && status && (
        <pre className="p-3 bg-[#050505] text-slate-200 font-mono text-[11px] rounded-lg border border-white/[0.08] max-h-48 overflow-auto whitespace-pre-wrap">
          {`=== networkctl list ===\n${status.networkctlRaw || '(nicht verfügbar)'}\n\n=== wg show ===\n${status.wireguardRaw || '(kein aktiver Tunnel)'}`}
        </pre>
      )}
    </section>
  );
};

// =============================================================================
// 2. Live Operations Bar (NUT upsc, IPMI sdr, Certbot Renew)
// =============================================================================
export const LiveOperationsBar: React.FC<LiveSubsystemBaseProps> = ({
  connectionMode = 'preview',
  adminToken = null,
  onRequireAuth,
  onNotify,
}) => {
  const isLive = connectionMode === 'live-host';
  const [status, setStatus] = useState<LiveOperationsStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [showRaw, setShowRaw] = useState(false);

  const refresh = useCallback(async () => {
    if (!isLive) return;
    setLoading(true);
    try {
      const data = await fetchLiveOperations();
      setStatus(data);
    } catch {
      // Ignore
    } finally {
      setLoading(false);
    }
  }, [isLive]);

  useEffect(() => {
    if (isLive) void refresh();
  }, [isLive, refresh]);

  const runOps = async (key: string, params: Record<string, unknown>) => {
    if (!isLive) {
      onNotify(`Vorschau-Modus: Auf einem echten Arch-Host wird "${String(params.subsystem)}" live ausgeführt.`);
      return;
    }
    setBusy(key);
    try {
      const res = await executeHostAction(adminToken, 'operations_action', params);
      onNotify(res.message);
      await refresh();
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
      } else {
        onNotify(err instanceof Error ? err.message : 'Betriebsaktion fehlgeschlagen.');
      }
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <ShieldCheck className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-900 dark:text-white">
              Arch Live-Betrieb (NUT · IPMI · SNMP · Certbot)
            </div>
            <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              {isLive && status
                ? `NUT: ${status.services['nut-server'] || 'inactive'} (${status.upsNames.length} USV) · SNMP: ${status.services['snmpd'] || 'inactive'}`
                : 'Vorschau-Modus · Auf dem Arch-Host direkt mit upsc, ipmitool, snmpd & certbot verbunden'}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {isLive && !adminToken && onRequireAuth && (
            <button
              type="button"
              onClick={onRequireAuth}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 font-medium text-[#0067C0] dark:text-[#4CC2FF] border border-[#0067C0]/30 dark:border-[#4CC2FF]/30 rounded-lg"
            >
              <Lock className="w-3.5 h-3.5" />
              Admin anmelden
            </button>
          )}
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void runOps('certbot', { subsystem: 'certbot', subAction: 'renew' })}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 font-medium border border-slate-200 dark:border-white/[0.12] rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${busy === 'certbot' ? 'animate-spin' : ''}`} />
            Zertifikate prüfen
          </button>
          {isLive && (
            <>
              <button
                type="button"
                onClick={() => setShowRaw((v) => !v)}
                className="px-2.5 py-1.5 text-[11px] font-medium border border-slate-200 dark:border-white/[0.12] rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
              >
                {showRaw ? 'Diagnose schließen' : 'Live-Diagnose'}
              </button>
              <button
                type="button"
                onClick={() => void refresh()}
                disabled={loading}
                className="p-1.5 border border-slate-200 dark:border-white/[0.12] rounded-lg text-slate-600 dark:text-slate-300"
                title="Live-Status aktualisieren"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </>
          )}
        </div>
      </div>

      {showRaw && status && (
        <pre className="p-3 bg-[#050505] text-slate-200 font-mono text-[11px] rounded-lg border border-white/[0.08] max-h-56 overflow-auto whitespace-pre-wrap">
          {`=== NUT (upsc) ===\n${status.upsMetrics || '(keine USV erkannt)'}\n\n=== IPMI SDR ===\n${status.ipmiSensorsRaw || '(kein BMC/ipmitool)'}\n\n=== Certbot Zertifikate ===\n${status.certbotRaw || '(keine Zertifikate)'}`}
        </pre>
      )}
    </section>
  );
};

// =============================================================================
// 3. Live Loopback-Pinned Grafana / Prometheus / Loki Query Runner Bar
// =============================================================================
export const LiveGrafanaProxyBar: React.FC<LiveSubsystemBaseProps> = ({
  connectionMode = 'preview',
  adminToken = null,
  onRequireAuth,
  onNotify,
}) => {
  const isLive = connectionMode === 'live-host';
  const [engine, setEngine] = useState<'prometheus' | 'loki'>('prometheus');
  const [query, setQuery] = useState('up');
  const [busy, setBusy] = useState(false);
  const [resultText, setResultText] = useState<string | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);

  const handleRun = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorText(null);
    if (!isLive) {
      setResultText(
        engine === 'prometheus'
          ? JSON.stringify(
              {
                status: 'success',
                note: 'Vorschau — auf dem Arch-Host erfolgt eine echte Loopback-Abfrage an http://127.0.0.1:9090/api/v1/query',
                query,
              },
              null,
              2
            )
          : JSON.stringify(
              {
                status: 'success',
                note: 'Vorschau — auf dem Arch-Host erfolgt eine echte Loopback-Abfrage an http://127.0.0.1:3100/loki/api/v1/query',
                query,
              },
              null,
              2
            )
      );
      onNotify('Vorschau-Abfrage ausgeführt (auf dem Arch-Host aktiv mit lokalem Prometheus/Loki).');
      return;
    }

    setBusy(true);
    try {
      const res = await queryLiveGrafanaTelemetry(adminToken, engine, query);
      setResultText(JSON.stringify(res.data, null, 2).slice(0, 6000));
      onNotify(`Live ${engine === 'prometheus' ? 'Prometheus' : 'Loki'}-Abfrage abgeschlossen (HTTP ${res.statusCode}).`);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
      } else {
        setErrorText(err instanceof Error ? err.message : 'Lokaler Dienst nicht erreichbar.');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-4 space-y-3">
      <form onSubmit={handleRun} className="flex flex-wrap items-center gap-2 text-xs">
        <div className="flex items-center gap-2 mr-1">
          <Activity className="w-4 h-4 text-[#FF6B00] shrink-0" />
          <span className="font-semibold text-slate-900 dark:text-white whitespace-nowrap">
            Live-Host Telemetrie-Proxy
          </span>
        </div>

        <select
          value={engine}
          onChange={(e) => {
            const next = e.target.value as 'prometheus' | 'loki';
            setEngine(next);
            setQuery(next === 'prometheus' ? 'up' : '{job="systemd-journal"}');
          }}
          className="px-2.5 py-1.5 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.12] rounded-lg"
        >
          <option value="prometheus">Prometheus (127.0.0.1:9090)</option>
          <option value="loki">Loki (127.0.0.1:3100)</option>
        </select>

        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="PromQL oder LogQL Ausdruck..."
          className="flex-1 min-w-[220px] px-3 py-1.5 font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.12] rounded-lg"
        />

        <button
          type="submit"
          disabled={busy}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] rounded-lg disabled:opacity-50"
        >
          <Play className="w-3.5 h-3.5" />
          {busy ? 'Frage ab...' : 'Live abfragen'}
        </button>

        {isLive && !adminToken && onRequireAuth && (
          <button
            type="button"
            onClick={onRequireAuth}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 font-medium text-[#0067C0] dark:text-[#4CC2FF] border border-[#0067C0]/30 dark:border-[#4CC2FF]/30 rounded-lg"
          >
            <Lock className="w-3.5 h-3.5" />
            Admin
          </button>
        )}
      </form>

      {errorText && (
        <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-rose-500/10 border border-rose-500/25 text-xs text-rose-700 dark:text-rose-300">
          <XCircle className="w-4 h-4 shrink-0" />
          <span>{errorText}</span>
        </div>
      )}

      {resultText && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-mono text-slate-500">
            <span className="inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Antwort vom lokalen Loopback-Endpunkt
            </span>
            <button
              type="button"
              onClick={() => setResultText(null)}
              className="hover:text-slate-900 dark:hover:text-white"
            >
              Schließen
            </button>
          </div>
          <pre className="p-3 bg-[#050505] text-slate-200 font-mono text-[11px] rounded-lg border border-white/[0.08] max-h-48 overflow-auto">
            {resultText}
          </pre>
        </div>
      )}
    </section>
  );
};

// Re-export Terminal icon helper if needed by callers
export { Terminal };
