import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { LiveHostPendingCard, useLiveDataState } from '../LiveHostPendingCard';
import {
  Activity,
  Ban,
  CheckCircle2,
  Network,
  Pause,
  Play,
  RefreshCw,
  Search,
  Server,
  ShieldAlert,
} from 'lucide-react';
import {
  blockLiveTrafficClientIp,
  fetchLiveTrafficTopology,
  LiveTrafficTopologyResponse,
  TrafficClientNode,
} from '../../utils/liveHostClient';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface LiveTrafficTopologyPanelProps {
  liveConnected?: boolean;
  liveAuthToken?: string | null;
  onAddLog?: (type: 'info' | 'warn' | 'error' | 'success', source: string, msg: string) => void;
  initialViewMode?: DualViewMode;
}

const PREVIEW_TOPOLOGY: LiveTrafficTopologyResponse = {
  ok: true,
  checkedAt: new Date().toISOString(),
  ssAvailable: true,
  totalConnections: 19,
  uniqueClients: 5,
  clients: [
    {
      clientIp: '192.168.10.24',
      connections: 7,
      bytesSent: 184_500_000,
      bytesReceived: 12_400_000,
      totalBytes: 196_900_000,
      avgRttMs: 0.42,
      protocols: ['tcp'],
      services: [
        { port: 445, name: 'SMB', count: 5 },
        { port: 3000, name: 'ArctisOS WebUI', count: 2 },
      ],
    },
    {
      clientIp: '192.168.10.42',
      connections: 5,
      bytesSent: 92_300_000,
      bytesReceived: 4_120_000,
      totalBytes: 96_420_000,
      avgRttMs: 0.68,
      protocols: ['tcp'],
      services: [
        { port: 2049, name: 'NFS', count: 4 },
        { port: 22, name: 'SSH', count: 1 },
      ],
    },
    {
      clientIp: '10.66.0.3',
      connections: 3,
      bytesSent: 38_700_000,
      bytesReceived: 1_950_000,
      totalBytes: 40_650_000,
      avgRttMs: 14.3,
      protocols: ['tcp'],
      services: [
        { port: 443, name: 'HTTPS', count: 2 },
        { port: 8096, name: 'Jellyfin', count: 1 },
      ],
    },
    {
      clientIp: '192.168.10.88',
      connections: 3,
      bytesSent: 14_200_000,
      bytesReceived: 980_000,
      totalBytes: 15_180_000,
      avgRttMs: 0.95,
      protocols: ['tcp'],
      services: [
        { port: 3260, name: 'iSCSI', count: 2 },
        { port: 9100, name: 'Metrics', count: 1 },
      ],
    },
    {
      clientIp: '192.168.10.105',
      connections: 1,
      bytesSent: 540_000,
      bytesReceived: 190_000,
      totalBytes: 730_000,
      avgRttMs: 1.84,
      protocols: ['tcp'],
      services: [{ port: 22, name: 'SSH', count: 1 }],
    },
  ],
  portBreakdown: [
    { port: 445, service: 'SMB', connections: 5, uniqueClients: 1, bytesTotal: 194_100_000 },
    { port: 2049, service: 'NFS', connections: 4, uniqueClients: 1, bytesTotal: 95_800_000 },
    { port: 443, service: 'HTTPS', connections: 2, uniqueClients: 1, bytesTotal: 29_200_000 },
    { port: 3260, service: 'iSCSI', connections: 2, uniqueClients: 1, bytesTotal: 14_900_000 },
    { port: 3000, service: 'ArctisOS WebUI', connections: 2, uniqueClients: 1, bytesTotal: 2_800_000 },
    { port: 22, service: 'SSH', connections: 2, uniqueClients: 2, bytesTotal: 1_350_000 },
    { port: 8096, service: 'Jellyfin', connections: 1, uniqueClients: 1, bytesTotal: 11_450_000 },
  ],
};

function formatBytesCompact(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(2)} GiB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MiB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${Math.round(bytes)} B`;
}

export const LiveTrafficTopologyPanel: React.FC<LiveTrafficTopologyPanelProps> = ({
  liveConnected = false,
  liveAuthToken = null,
  onAddLog,
  initialViewMode = 'guided',
}) => {
  const [viewMode, setViewMode] = useState<DualViewMode>(initialViewMode);
  const [data, setData] = useLiveDataState<LiveTrafficTopologyResponse>(liveConnected, PREVIEW_TOPOLOGY);
  const [loading, setLoading] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedPort, setSelectedPort] = useState<number | null>(null);
  const [confirmBlockIp, setConfirmBlockIp] = useState<string | null>(null);
  const [blockedPreviewIps, setBlockedPreviewIps] = useState<string[]>([]);
  const [busyIp, setBusyIp] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  const loadTopology = useCallback(async () => {
    if (!liveConnected) {
      setData((prev) => ({ ...prev, checkedAt: new Date().toISOString() }));
      return;
    }
    setLoading(true);
    try {
      const resp = await fetchLiveTrafficTopology(liveAuthToken);
      setData(resp);
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Live-Traffic konnte nicht geladen werden.',
      });
    } finally {
      setLoading(false);
    }
  }, [liveConnected, liveAuthToken]);

  useEffect(() => {
    void loadTopology();
  }, [loadTopology]);

  useEffect(() => {
    if (!autoRefresh || !liveConnected) return;
    const timer = window.setInterval(() => {
      void loadTopology();
    }, 3000);
    return () => window.clearInterval(timer);
  }, [autoRefresh, liveConnected, loadTopology]);

  const filteredClients = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data?.clients || [])
      .filter((c) => !blockedPreviewIps.includes(c.clientIp))
      .filter((client) => {
        if (selectedPort !== null && !client.services.some((s) => s.port === selectedPort)) {
          return false;
        }
        if (!q) return true;
        return (
          client.clientIp.toLowerCase().includes(q) ||
          client.services.some(
            (s) => s.name.toLowerCase().includes(q) || String(s.port).includes(q)
          )
        );
      });
  }, [data, blockedPreviewIps, selectedPort, search]);

  const totalTrafficBytes = useMemo(
    () => (data?.clients || []).reduce((sum, c) => sum + (c.totalBytes || 0), 0),
    [data]
  );

  const topPort = data?.portBreakdown[0] || null;

  const handleBlockIp = async (client: TrafficClientNode) => {
    setBusyIp(client.clientIp);
    setFeedback(null);
    try {
      if (!liveConnected) {
        setBlockedPreviewIps((prev) => [...prev, client.clientIp]);
        setConfirmBlockIp(null);
        const msg = `Vorschau: Client ${client.clientIp} über nftables-Sperrregel blockiert.`;
        setFeedback({ tone: 'ok', text: msg });
        onAddLog?.('warn', 'Traffic-Topologie', msg);
        return;
      }
      const resp = await blockLiveTrafficClientIp(
        liveAuthToken,
        client.clientIp,
        `Gesperrt aus Live-Traffic-Topologie (${client.services.map((s) => s.port).join(',')})`
      );
      setConfirmBlockIp(null);
      setFeedback({ tone: 'ok', text: resp.message });
      onAddLog?.('warn', 'Traffic-Topologie', resp.message);
      await loadTopology();
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Client-IP konnte nicht gesperrt werden.',
      });
    } finally {
      setBusyIp(null);
    }
  };

  if (!data) {
    return (
      <LiveHostPendingCard
        loading={loading}
      />
    );
  }

  return (
    <div className="space-y-4">
      <DualViewStudioBanner
        title="Live-Traffic-Topologie & Client-Sperr-Studio"
        subtitle="Socket-Aggregation pro Client-IP und Port via ss -tinpH mit sofortiger nftables-Blockade verdächtiger Zugriffe."
        versionTag="v3.9.0 Glacia Pandiono"
        mode={viewMode}
        onModeChange={setViewMode}
        onNotify={(msg: string) => onAddLog?.('info', 'Traffic-Topologie', msg)}
        reportFilename="arctisos-live-traffic-topology-report.txt"
        buildReportText={() =>
          [
            `ArctisOS v3.9.0 Glacia Pandiono — Live-Traffic-Topologiebericht`,
            `Aktive Verbindungen: ${data.totalConnections} · Eindeutige Clients: ${filteredClients.length}`,
            `Aktiver Durchsatz: ${formatBytesCompact(totalTrafficBytes)} · Top-Port: ${topPort ? `${topPort.service}:${topPort.port}` : 'k. A.'}`,
          ].join('\n')
        }
        kpis={[
          { label: 'Aktive Sockets', value: `${data.totalConnections}`, sublabel: 'TCP/UDP aggregiert' },
          { label: 'Client-IPs', value: `${filteredClients.length}`, sublabel: 'Im aktiven Filter' },
          { label: 'Datendurchsatz', value: formatBytesCompact(totalTrafficBytes), tone: 'ok' },
          { label: 'Stärkster Port', value: topPort ? `:${topPort.port}` : '—', sublabel: topPort?.service || 'Kein Traffic' },
        ]}
        templates={[
          {
            id: 'tt-filter-smb',
            title: 'SMB-Dateizugriffe (:445) isolieren',
            description: 'Zeigt ausschließlich aktive Windows-/macOS-Dateifreigabe-Clients mit RTT & Bandbreite.',
            actionLabel: 'SMB :445 filtern',
            onApply: () => {
              setSelectedPort(445);
              setSearch('');
            },
          },
          {
            id: 'tt-filter-ssh',
            title: 'SSH-Admin-Sitzungen (:22) prüfen',
            description: 'Filtert auf SSH-Clients zur sofortigen Zero-Trust-Kontrolle fremder IPs.',
            actionLabel: 'SSH :22 filtern',
            onApply: () => {
              setSelectedPort(22);
              setSearch('');
            },
          },
          {
            id: 'tt-reset-filters',
            title: 'Alle Ports & Clients anzeigen',
            description: 'Hebt aktive Port- und Suchfilter auf und liest die Live-Topologie frisch ein.',
            actionLabel: 'Alle zeigen',
            onApply: () => {
              setSelectedPort(null);
              setSearch('');
              void loadTopology();
            },
          },
        ]}
        expertChecks={[
          {
            id: 'tt-ss',
            title: 'Kernel Socket-Tabelle mit RTT & Bytes',
            command: 'ss -tinpH state established',
            description: 'Liest TCP-RTT, gesendete/empfangene Bytes und Prozesszuordnung direkt vom Kernel.',
          },
          {
            id: 'tt-nft',
            title: 'Aktive nftables-Sperrregeln prüfen',
            command: 'nft list ruleset',
            description: 'Verifiziert sofort greifende Client-IP-Sperren in der Arch-Firewall.',
          },
          {
            id: 'tt-smbstatus',
            title: 'Offene Samba-Sitzungen & Dateisperren',
            command: 'smbstatus --brief',
            description: 'Ordnet SMB-Client-IPs den jeweiligen Benutzernamen und Protokollversionen zu.',
          },
        ]}
      />

      {/* Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-zinc-800 pb-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-100 flex items-center gap-2">
            <Network className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            Live-Traffic-Topologie nach Client-IP &amp; aktivem Port
          </h3>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
            Socket-Aggregation über <span className="font-mono">ss -tinpH</span> · Direkte nftables-Sperre verdächtiger Clients
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setAutoRefresh((v) => !v)}
            className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors inline-flex items-center gap-1.5 ${
              autoRefresh
                ? 'border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300'
                : 'border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#0A0A0A] text-slate-600 dark:text-zinc-400'
            }`}
          >
            {autoRefresh ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {autoRefresh ? 'Live 3s aktiv' : 'Live pausiert'}
          </button>
          <button
            type="button"
            onClick={() => void loadTopology()}
            disabled={loading}
            className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#0A0A0A] text-slate-700 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-900 inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Aktualisieren
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`px-3 py-2 rounded-lg border text-xs flex items-center gap-2 ${
            feedback.tone === 'ok'
              ? 'border-emerald-500/30 bg-emerald-500/5 text-emerald-700 dark:text-emerald-300'
              : 'border-rose-500/30 bg-rose-500/5 text-rose-700 dark:text-rose-300'
          }`}
        >
          {feedback.tone === 'ok' ? (
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Flat KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 dark:border-zinc-800 rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-zinc-800 bg-white dark:bg-[#0A0A0A]">
        <div className="p-3">
          <div className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-zinc-500">
            Aktive Verbindungen
          </div>
          <div className="text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-zinc-100 mt-1">
            {data.totalConnections}
          </div>
        </div>
        <div className="p-3">
          <div className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-zinc-500">
            Eindeutige Client-IPs
          </div>
          <div className="text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-zinc-100 mt-1">
            {filteredClients.length}
          </div>
        </div>
        <div className="p-3">
          <div className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-zinc-500">
            Aktiver Datendurchsatz
          </div>
          <div className="text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-zinc-100 mt-1">
            {formatBytesCompact(totalTrafficBytes)}
          </div>
        </div>
        <div className="p-3">
          <div className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-zinc-500">
            Stärkster Dienst-Port
          </div>
          <div className="text-sm font-semibold font-mono tabular-nums text-slate-900 dark:text-zinc-100 mt-1.5 truncate">
            {topPort ? `${topPort.service} :${topPort.port} (${topPort.connections})` : 'Keine Daten'}
          </div>
        </div>
      </div>

      {/* Port Filter Strip */}
      <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-zinc-800 rounded-lg p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-medium text-slate-700 dark:text-zinc-300 flex items-center gap-1.5">
            <Server className="w-3.5 h-3.5 text-slate-400" />
            Aktive Dienst-Ports (Klick zum Filtern)
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="IP, Port oder Dienst suchen..."
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-black text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-sky-500"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedPort(null)}
            className={`px-2.5 py-1 text-xs rounded-md border font-mono transition-colors ${
              selectedPort === null
                ? 'border-sky-500 bg-sky-500/10 text-sky-700 dark:text-sky-300 font-semibold'
                : 'border-slate-200 dark:border-zinc-800 text-slate-600 dark:text-zinc-400 hover:bg-slate-50 dark:hover:bg-zinc-900'
            }`}
          >
            Alle Ports ({data.portBreakdown.length})
          </button>
          {data.portBreakdown.map((p) => (
            <button
              key={p.port}
              type="button"
              onClick={() => setSelectedPort((cur) => (cur === p.port ? null : p.port))}
              className={`px-2.5 py-1 text-xs rounded-md border font-mono tabular-nums transition-colors ${
                selectedPort === p.port
                  ? 'border-sky-500 bg-sky-500/10 text-sky-700 dark:text-sky-300 font-semibold'
                  : 'border-slate-200 dark:border-zinc-800 text-slate-600 dark:text-zinc-400 hover:bg-slate-50 dark:hover:bg-zinc-900'
              }`}
            >
              {p.service} :{p.port} · {p.connections}
            </button>
          ))}
        </div>
      </div>

      {/* Client Topology Table */}
      <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-zinc-800 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950 text-[11px] uppercase tracking-wider text-slate-500 dark:text-zinc-500">
                <th className="py-2.5 px-3 font-medium">Client-IP</th>
                <th className="py-2.5 px-3 font-medium">Aktive Dienste &amp; Ports</th>
                <th className="py-2.5 px-3 font-medium text-right">Sockets</th>
                <th className="py-2.5 px-3 font-medium text-right">Gesendet / Empfangen</th>
                <th className="py-2.5 px-3 font-medium text-right">RTT</th>
                <th className="py-2.5 px-3 font-medium text-right">Firewall</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-zinc-900 text-xs">
              {filteredClients.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500 dark:text-zinc-500">
                    Keine aktiven Client-Verbindungen für diesen Filter gefunden.
                  </td>
                </tr>
              ) : (
                filteredClients.map((client) => {
                  const sharePct =
                    totalTrafficBytes > 0
                      ? Math.min(100, Math.round((client.totalBytes / totalTrafficBytes) * 100))
                      : 0;
                  return (
                    <tr
                      key={client.clientIp}
                      className="hover:bg-slate-50/80 dark:hover:bg-zinc-900/40 transition-colors"
                    >
                      <td className="py-2.5 px-3 align-top">
                        <div className="font-mono font-semibold text-slate-900 dark:text-zinc-100">
                          {client.clientIp}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-zinc-500 font-mono mt-0.5">
                          {client.protocols.join(' · ').toUpperCase()} · {sharePct}% Anteil
                        </div>
                        <div className="w-28 h-1 bg-slate-100 dark:bg-zinc-900 rounded-full mt-1 overflow-hidden">
                          <div
                            className="h-full bg-sky-500"
                            style={{ width: `${Math.max(4, sharePct)}%` }}
                          />
                        </div>
                      </td>
                      <td className="py-2.5 px-3 align-top">
                        <div className="font-mono text-slate-700 dark:text-zinc-300 space-y-0.5">
                          {client.services.map((svc) => (
                            <div key={`${client.clientIp}-${svc.port}`}>
                              {svc.name}{' '}
                              <span className="text-slate-400 dark:text-zinc-500">
                                :{svc.port} · {svc.count}x
                              </span>
                            </div>
                          ))}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right align-top font-mono tabular-nums font-medium text-slate-900 dark:text-zinc-100">
                        {client.connections}
                      </td>
                      <td className="py-2.5 px-3 text-right align-top font-mono tabular-nums">
                        <div className="text-slate-900 dark:text-zinc-100">
                          ↑ {formatBytesCompact(client.bytesSent)}
                        </div>
                        <div className="text-slate-500 dark:text-zinc-500">
                          ↓ {formatBytesCompact(client.bytesReceived)}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right align-top font-mono tabular-nums text-slate-700 dark:text-zinc-300">
                        {client.avgRttMs !== null ? `${client.avgRttMs.toFixed(2)} ms` : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right align-top">
                        {confirmBlockIp === client.clientIp ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={busyIp === client.clientIp}
                              onClick={() => void handleBlockIp(client)}
                              className="px-2 py-1 text-[11px] font-medium rounded bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-50"
                            >
                              {busyIp === client.clientIp ? 'Sperre...' : 'Sperren'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmBlockIp(null)}
                              className="px-2 py-1 text-[11px] rounded border border-slate-200 dark:border-zinc-700 text-slate-600 dark:text-zinc-300"
                            >
                              Abbruch
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmBlockIp(client.clientIp)}
                            className="px-2 py-1 text-[11px] font-medium rounded border border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 inline-flex items-center gap-1"
                          >
                            <Ban className="w-3 h-3" />
                            Blocken
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <div className="px-3 py-2 border-t border-slate-200 dark:border-zinc-800 text-[11px] text-slate-500 dark:text-zinc-500 flex items-center justify-between font-mono">
          <span className="inline-flex items-center gap-1.5">
            <Activity className="w-3 h-3" />
            {liveConnected
              ? data.ssAvailable
                ? 'Live-Host Socket-Inspektion aktiv'
                : 'ss nicht gefunden — Fallback aktiv'
              : 'Vorschau-Modus (Beispieldaten)'}
          </span>
          <span>Stand: {new Date(data.checkedAt).toLocaleTimeString('de-DE')}</span>
        </div>
      </div>
    </div>
  );
};
