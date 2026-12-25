import React, { useCallback, useEffect, useState } from 'react';
import { LiveHostPendingCard, useLiveDataState } from '../LiveHostPendingCard';
import {
  Activity,
  Gauge,
  Globe,
  Network,
  Play,
  Power,
  Radio,
  RefreshCw,
  Search,
} from 'lucide-react';
import {
  fetchLiveNetDiagStatus,
  NetDiagRunResponse,
  NetDiagStatusResponse,
  runLiveNetDiagTool,
} from '../../utils/liveHostClient';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface NetworkDiagnosticsPanelProps {
  liveConnected?: boolean;
  liveAuthToken?: string | null;
  onAddLog?: (type: 'info' | 'warn' | 'error' | 'success', source: string, msg: string) => void;
  initialViewMode?: DualViewMode;
}

const PREVIEW_NET_DIAG: NetDiagStatusResponse = {
  ok: true,
  checkedAt: new Date().toISOString(),
  tools: { iperf3: true, mtr: true, dig: true, ping: true },
  iperf3ServerRunning: false,
  iperf3ServerStartedAt: null,
  localInterfaces: [
    { name: 'enp4s0f0', address: '192.168.10.20', mac: '90:e2:ba:4c:11:08' },
    { name: 'wg0', address: '10.66.0.1', mac: '-' },
  ],
  neighbors: [
    { ip: '192.168.10.1', mac: 'dc:39:6f:11:22:33', iface: 'enp4s0f0', state: 'REACHABLE' },
    { ip: '192.168.10.42', mac: '04:d4:c4:88:1a:9f', iface: 'enp4s0f0', state: 'REACHABLE' },
    { ip: '192.168.10.55', mac: 'b8:27:eb:44:9c:02', iface: 'enp4s0f0', state: 'STALE' },
    { ip: '192.168.10.90', mac: 'a8:a1:59:71:4e:20', iface: 'enp4s0f0', state: 'REACHABLE' },
  ],
};

export const NetworkDiagnosticsPanel: React.FC<NetworkDiagnosticsPanelProps> = ({
  liveConnected = false,
  liveAuthToken = null,
  onAddLog,
  initialViewMode = 'guided',
}) => {
  const [dualViewMode, setDualViewMode] = useState<DualViewMode>(initialViewMode);
  const [status, setStatus] = useLiveDataState<NetDiagStatusResponse>(liveConnected, PREVIEW_NET_DIAG);
  const [activeTool, setActiveTool] = useState<'mtr' | 'dig' | 'port' | 'iperf3' | 'lan'>('lan');
  const [target, setTarget] = useState('1.1.1.1');
  const [dnsType, setDnsType] = useState('A');
  const [probePort, setProbePort] = useState('443');
  const [iperfPort, setIperfPort] = useState('5201');
  const [loading, setLoading] = useState(false);
  const [running, setRunning] = useState(false);
  const [lastResult, setLastResult] = useState<NetDiagRunResponse | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  const refresh = useCallback(async () => {
    if (!liveConnected) {
      setStatus(PREVIEW_NET_DIAG);
      return;
    }
    setLoading(true);
    try {
      const res = await fetchLiveNetDiagStatus(liveAuthToken);
      setStatus(res);
    } catch (err) {
      setFeedback({ tone: 'err', text: err instanceof Error ? err.message : 'Status konnte nicht geladen werden.' });
    } finally {
      setLoading(false);
    }
  }, [liveConnected, liveAuthToken]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const executeTool = async (payload: Record<string, unknown>, previewResult: NetDiagRunResponse) => {
    setRunning(true);
    setFeedback(null);
    try {
      if (!liveConnected) {
        setLastResult(previewResult);
        setFeedback({ tone: 'ok', text: previewResult.message });
        onAddLog?.('info', 'LAN-Diagnose', previewResult.message);
        if (previewResult.tool === 'iperf3_server_once') {
          setStatus((prev) => ({ ...prev, iperf3ServerRunning: Boolean(previewResult.running) }));
        }
        return;
      }
      const res = await runLiveNetDiagTool(liveAuthToken, payload);
      setLastResult(res);
      setFeedback({ tone: 'ok', text: res.message });
      onAddLog?.('success', 'LAN-Diagnose', res.message);
      if (payload.tool === 'iperf3_server_once') {
        await refresh();
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Diagnose fehlgeschlagen.';
      setFeedback({ tone: 'err', text: msg });
      onAddLog?.('error', 'LAN-Diagnose', msg);
    } finally {
      setRunning(false);
    }
  };

  if (!status) {
    return (
      <LiveHostPendingCard
        loading={loading}
        onRetry={() => void refresh()}
      />
    );
  }

  return (
    <div className="space-y-5">
      <DualViewStudioBanner
        title="Netzwerk-Diagnose-Studio (iperf3, mtr, DNS & LAN)"
        subtitle="Durchsatzmessung bis 10GbE, Pfad-Latenzanalyse, DNS-Verifikation, Port-Checks und Wake-on-LAN im Dual-View-Studio."
        versionTag="v3.5.0 Arktika Paruo"
        mode={dualViewMode}
        onModeChange={setDualViewMode}
        onNotify={(msg) => onAddLog?.('info', 'LAN-Diagnose', msg)}
        reportFilename="arctisos-network-diagnostics-v3.5.0.txt"
        buildReportText={() =>
          [
            'ArctisOS NAS v3.5.0 (Arktika Paruo) — Netzwerk-Diagnose-Bericht',
            `Interfaces: ${status.localInterfaces.map((i) => `${i.name}=${i.address}`).join(', ')}`,
            `LAN-Nachbarn erkannt: ${status.neighbors.length}`,
            `Werkzeuge: iperf3=${status.tools.iperf3}, mtr=${status.tools.mtr}, dig=${status.tools.dig}, ping=${status.tools.ping}`,
            `iperf3-Server aktiv: ${status.iperf3ServerRunning ? 'ja' : 'nein'}`,
          ].join('\n')
        }
        kpis={[
          {
            label: 'LAN-Nachbarn',
            value: `${status.neighbors.length}`,
            sublabel: `${status.neighbors.filter((n) => n.state.includes('REACHABLE')).length} aktiv erreichbar`,
            tone: 'ok',
          },
          {
            label: 'Netzwerk-Interfaces',
            value: `${status.localInterfaces.length}`,
            sublabel: status.localInterfaces[0]?.address || 'LAN',
          },
          {
            label: 'iperf3 Server',
            value: status.iperf3ServerRunning ? 'Läuft' : 'Bereit',
            sublabel: `Port ${iperfPort}`,
            tone: status.iperf3ServerRunning ? 'ok' : 'default',
          },
          {
            label: 'Diagnose-Tools',
            value: `${Object.values(status.tools).filter(Boolean).length}/4`,
            sublabel: 'iperf3 · mtr · dig · ping',
            tone: Object.values(status.tools).every(Boolean) ? 'ok' : 'warn',
          },
        ]}
        templates={[
          {
            id: 'netdiag-tpl-iperf',
            title: '10GbE / 2.5GbE iperf3-Empfänger starten',
            description: 'Wechselt direkt zum iperf3-Testmodus für schnelle Durchsatzmessungen vom Client.',
            actionLabel: 'iperf3 öffnen',
            onApply: () => {
              setActiveTool('iperf3');
              setFeedback({ tone: 'ok', text: `iperf3-Messbereich auf Port ${iperfPort} geöffnet.` });
            },
          },
          {
            id: 'netdiag-tpl-dns',
            title: 'DNS-Auflösung & Split-DNS prüfen',
            description: 'Testet Resolver-Antwortzeiten und A/AAAA-Einträge über dig.',
            actionLabel: 'DNS prüfen',
            onApply: () => {
              setActiveTool('dig');
              setTarget('archlinux.org');
              setDnsType('A');
              setFeedback({ tone: 'ok', text: 'DNS-Diagnose für archlinux.org (A-Record) vorbereitet.' });
            },
          },
          {
            id: 'netdiag-tpl-route',
            title: 'Pfad-Latenz & Paketverlust (mtr)',
            description: 'Prüft Hop-für-Hop-Latenzen zum Gateway oder externen Ziel.',
            actionLabel: 'mtr vorbereiten',
            onApply: () => {
              setActiveTool('mtr');
              setTarget('1.1.1.1');
              setFeedback({ tone: 'ok', text: 'mtr-Pfadanalyse für 1.1.1.1 vorbereitet.' });
            },
          },
        ]}
        expertChecks={[
          {
            id: 'netdiag-chk-link',
            title: 'Link-Speed, Duplex & Paketfehler pro NIC prüfen',
            description: 'Zeigt ausgehandelte Geschwindigkeit (1G/2.5G/10G) und RX/TX-Drops.',
            command: 'ip -s link show && ethtool enp4s0f0 2>/dev/null | grep -iE "Speed|Duplex|Link detected"',
          },
          {
            id: 'netdiag-chk-neigh',
            title: 'ARP-/NDP-Nachbartabelle im LAN prüfen',
            description: 'Listet alle aktiven Geräte samt MAC-Adresse im lokalen Subnetz.',
            command: 'ip neigh show',
          },
          {
            id: 'netdiag-chk-iperf',
            title: 'Einmaligen iperf3-Server im LAN starten',
            description: 'Lauscht für genau einen Benchmark-Durchlauf auf Port 5201.',
            command: `iperf3 -s -1 -p ${iperfPort}`,
          },
          {
            id: 'netdiag-chk-mtr',
            title: 'Bericht über Paketverlust & Jitter erstellen',
            description: 'Führt 20 schnelle mtr-Zyklen ohne DNS-Verzögerung aus.',
            command: `mtr -n -r -c 20 ${target || '1.1.1.1'}`,
          },
        ]}
      />
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              LAN-Diagnose-Toolkit (iperf3, mtr, DNS &amp; Netzwerkscanner)
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
            iperf3 {status.tools.iperf3 ? 'OK' : 'fehlt'} · mtr {status.tools.mtr ? 'OK' : 'fehlt'} · dig {status.tools.dig ? 'OK' : 'fehlt'} · {status.neighbors.length} LAN-Geräte erkannt
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#141414]">
            {(
              [
                { id: 'lan', label: `LAN-Geräte (${status.neighbors.length})` },
                { id: 'iperf3', label: 'iperf3' },
                { id: 'mtr', label: 'mtr / Route' },
                { id: 'dig', label: 'DNS (dig)' },
                { id: 'port', label: 'Port-Check' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTool(t.id)}
                className={`px-3 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap ${
                  activeTool === t.id
                    ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => void refresh()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </section>

      {feedback && (
        <div
          className={`px-4 py-2.5 rounded-lg border text-xs ${
            feedback.tone === 'ok'
              ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
              : 'border-rose-500/35 bg-rose-500/10 text-rose-800 dark:text-rose-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Tool 1: LAN Neighbor Scanner + 1-Click WoL */}
      {activeTool === 'lan' && (
        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-900 dark:text-white inline-flex items-center gap-2">
              <Network className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              Aktive Nachbarn im lokalen Netzwerk (ip neigh)
            </span>
            <span className="font-mono text-slate-500">
              Host-IPs: {status.localInterfaces.map((i) => `${i.name} ${i.address}`).join(' · ')}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs font-mono tabular-nums">
              <thead className="bg-slate-50 dark:bg-[#050505] text-slate-500 font-sans border-b border-slate-100 dark:border-white/[0.08]">
                <tr>
                  <th className="py-2.5 px-4 font-medium">IP-Adresse</th>
                  <th className="py-2.5 px-4 font-medium">MAC-Adresse</th>
                  <th className="py-2.5 px-4 font-medium">Interface</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                  <th className="py-2.5 px-4 font-medium text-right">Aktionen</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/[0.07]">
                {status.neighbors.map((n) => (
                  <tr key={`${n.ip}-${n.mac}`} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02]">
                    <td className="py-2.5 px-4 font-semibold text-slate-900 dark:text-white">{n.ip}</td>
                    <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">{n.mac}</td>
                    <td className="py-2.5 px-4 text-slate-500">{n.iface}</td>
                    <td className="py-2.5 px-4">
                      <span
                        className={
                          n.state.includes('REACHABLE')
                            ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                            : 'text-slate-500'
                        }
                      >
                        {n.state}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right font-sans">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setTarget(n.ip);
                            setActiveTool('mtr');
                          }}
                          className="px-2 py-1 rounded border border-slate-200 dark:border-white/[0.14] text-slate-600 dark:text-slate-300 hover:text-[#0067C0]"
                        >
                          mtr
                        </button>
                        <button
                          type="button"
                          disabled={running || n.mac === 'unbekannt'}
                          onClick={() =>
                            void executeTool(
                              { tool: 'lan_wol', mac: n.mac },
                              { ok: true, tool: 'lan_wol', mac: n.mac, message: `Wake-on-LAN Magic-Packet an ${n.mac} gesendet (Vorschau).` }
                            )
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-medium disabled:opacity-40"
                        >
                          <Power className="w-3 h-3" />
                          WoL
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

      {/* Tool 2: iperf3 */}
      {activeTool === 'iperf3' && (
        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-white/[0.08]">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white inline-flex items-center gap-2">
                <Gauge className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                iperf3 LAN-Durchsatzmessung (Client &amp; Einmal-Server)
              </h3>
              <p className="text-slate-500 mt-0.5">
                Starte einen einmaligen Server auf Port 5201 (endet nach 1 Test oder 90 s) oder messe zu einem Gegenstelle-Host.
              </p>
            </div>
            <button
              type="button"
              disabled={running}
              onClick={() =>
                void executeTool(
                  { tool: 'iperf3_server_once' },
                  {
                    ok: true,
                    tool: 'iperf3_server_once',
                    running: !status.iperf3ServerRunning,
                    message: status.iperf3ServerRunning
                      ? 'Temporärer iperf3-Server gestoppt (Vorschau).'
                      : 'Einmaliger iperf3-Server auf Port 5201 gestartet (Vorschau).',
                  }
                )
              }
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg font-semibold ${
                status.iperf3ServerRunning
                  ? 'bg-rose-600 text-white'
                  : 'border border-slate-200 dark:border-white/[0.14] text-slate-800 dark:text-slate-100'
              }`}
            >
              <Radio className="w-3.5 h-3.5" />
              {status.iperf3ServerRunning ? 'iperf3-Server stoppen' : 'Einmal-Server (:5201) starten'}
            </button>
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <div className="flex-1 min-w-[200px]">
              <label className="block text-slate-500 mb-1">Ziel-Host (iperf3 Server)</label>
              <input
                type="text"
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                placeholder="192.168.10.42"
                className="w-full px-3 py-2 font-mono rounded-lg bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] text-slate-900 dark:text-white"
              />
            </div>
            <div className="w-28">
              <label className="block text-slate-500 mb-1">Port</label>
              <input
                type="number"
                value={iperfPort}
                onChange={(e) => setIperfPort(e.target.value)}
                className="w-full px-3 py-2 font-mono rounded-lg bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] text-slate-900 dark:text-white"
              />
            </div>
            <button
              type="button"
              disabled={running}
              onClick={() =>
                void executeTool(
                  { tool: 'iperf3_client', target, port: Number(iperfPort) || 5201, seconds: 5 },
                  {
                    ok: true,
                    tool: 'iperf3_client',
                    target,
                    port: Number(iperfPort) || 5201,
                    sendMbps: 9412.4,
                    recvMbps: 9388.1,
                    retransmits: 0,
                    message: `iperf3 zu ${target}:${iperfPort}: Senden 9412.4 Mbit/s · Empfangen 9388.1 Mbit/s (Vorschau).`,
                  }
                )
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0067C0] dark:bg-[#0078D4] text-white font-semibold"
            >
              <Play className="w-3.5 h-3.5" />
              5s Messung starten
            </button>
          </div>

          {lastResult?.tool === 'iperf3_client' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 font-mono tabular-nums">
              <div className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.09]">
                <div className="text-[11px] font-sans text-slate-500">Senden (TX)</div>
                <div className="text-lg font-semibold text-slate-900 dark:text-white mt-0.5">{lastResult.sendMbps} Mbit/s</div>
              </div>
              <div className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.09]">
                <div className="text-[11px] font-sans text-slate-500">Empfangen (RX)</div>
                <div className="text-lg font-semibold text-slate-900 dark:text-white mt-0.5">{lastResult.recvMbps} Mbit/s</div>
              </div>
              <div className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.09]">
                <div className="text-[11px] font-sans text-slate-500">TCP Retransmits</div>
                <div className="text-lg font-semibold text-emerald-600 dark:text-emerald-400 mt-0.5">{lastResult.retransmits ?? 0}</div>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Tool 3: mtr */}
      {activeTool === 'mtr' && (
        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex-1 min-w-[220px]">
              <label className="block text-slate-500 mb-1">Ziel-Host oder IP für mtr (5 Zyklen)</label>
              <input
                type="text"
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                placeholder="1.1.1.1 oder archlinux.org"
                className="w-full px-3 py-2 font-mono rounded-lg bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] text-slate-900 dark:text-white"
              />
            </div>
            <button
              type="button"
              disabled={running}
              onClick={() =>
                void executeTool(
                  { tool: 'mtr', target },
                  {
                    ok: true,
                    tool: 'mtr',
                    target,
                    hops: [
                      { hop: 1, host: '192.168.10.1', lossPct: 0, sent: 5, lastMs: 0.4, avgMs: 0.4, bestMs: 0.3, worstMs: 0.5 },
                      { hop: 2, host: '62.155.242.14', lossPct: 0, sent: 5, lastMs: 6.2, avgMs: 6.4, bestMs: 5.9, worstMs: 7.1 },
                      { hop: 3, host: target, lossPct: 0, sent: 5, lastMs: 9.8, avgMs: 10.1, bestMs: 9.5, worstMs: 11.2 },
                    ],
                    message: `mtr gegen ${target} abgeschlossen (3 Hops, Vorschau).`,
                  }
                )
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0067C0] dark:bg-[#0078D4] text-white font-semibold"
            >
              <Play className="w-3.5 h-3.5" />
              Route prüfen
            </button>
          </div>

          {lastResult?.tool === 'mtr' && lastResult.hops && (
            <div className="overflow-x-auto border border-slate-200 dark:border-white/[0.08] rounded-lg">
              <table className="w-full text-left font-mono tabular-nums">
                <thead className="bg-slate-50 dark:bg-[#050505] text-slate-500 font-sans border-b border-slate-100 dark:border-white/[0.08]">
                  <tr>
                    <th className="py-2 px-3">Hop</th>
                    <th className="py-2 px-3">Host</th>
                    <th className="py-2 px-3 text-right">Verlust</th>
                    <th className="py-2 px-3 text-right">Avg (ms)</th>
                    <th className="py-2 px-3 text-right">Best</th>
                    <th className="py-2 px-3 text-right">Worst</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/[0.07]">
                  {lastResult.hops.map((h) => (
                    <tr key={h.hop}>
                      <td className="py-2 px-3 text-slate-500">{h.hop}</td>
                      <td className="py-2 px-3 font-semibold text-slate-900 dark:text-white">{h.host}</td>
                      <td className={`py-2 px-3 text-right ${h.lossPct > 0 ? 'text-amber-500' : 'text-emerald-600 dark:text-emerald-400'}`}>
                        {h.lossPct.toFixed(1)}%
                      </td>
                      <td className="py-2 px-3 text-right">{h.avgMs.toFixed(1)}</td>
                      <td className="py-2 px-3 text-right text-slate-500">{h.bestMs.toFixed(1)}</td>
                      <td className="py-2 px-3 text-right text-slate-500">{h.worstMs.toFixed(1)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Tool 4: DNS dig */}
      {activeTool === 'dig' && (
        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex-1 min-w-[200px]">
              <label className="block text-slate-500 mb-1">Domain / Hostname</label>
              <input
                type="text"
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                placeholder="archlinux.org"
                className="w-full px-3 py-2 font-mono rounded-lg bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] text-slate-900 dark:text-white"
              />
            </div>
            <div className="w-28">
              <label className="block text-slate-500 mb-1">Record</label>
              <select
                value={dnsType}
                onChange={(e) => setDnsType(e.target.value)}
                className="w-full px-3 py-2 font-mono rounded-lg bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14]"
              >
                {['A', 'AAAA', 'MX', 'TXT', 'NS', 'CNAME', 'PTR', 'SRV'].map((rt) => (
                  <option key={rt} value={rt}>{rt}</option>
                ))}
              </select>
            </div>
            <button
              type="button"
              disabled={running}
              onClick={() =>
                void executeTool(
                  { tool: 'dig', target, recordType: dnsType },
                  {
                    ok: true,
                    tool: 'dig',
                    target,
                    recordType: dnsType,
                    answers: [`${target}.\t300\tIN\t${dnsType}\t95.217.163.246`],
                    message: `DNS-Abfrage ${dnsType} für ${target}: 1 Antwort (Vorschau).`,
                  }
                )
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0067C0] dark:bg-[#0078D4] text-white font-semibold"
            >
              <Globe className="w-3.5 h-3.5" />
              Abfragen
            </button>
          </div>
          {lastResult?.tool === 'dig' && lastResult.answers && (
            <pre className="p-4 rounded-lg bg-[#06080B] text-slate-200 font-mono text-[11px] overflow-x-auto">
              {lastResult.answers.length > 0 ? lastResult.answers.join('\n') : 'Keine DNS-Einträge gefunden.'}
            </pre>
          )}
        </section>
      )}

      {/* Tool 5: TCP Port Probe */}
      {activeTool === 'port' && (
        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex-1 min-w-[200px]">
              <label className="block text-slate-500 mb-1">Ziel-Host / IP</label>
              <input
                type="text"
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                placeholder="192.168.10.1"
                className="w-full px-3 py-2 font-mono rounded-lg bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] text-slate-900 dark:text-white"
              />
            </div>
            <div className="w-28">
              <label className="block text-slate-500 mb-1">TCP-Port</label>
              <input
                type="number"
                min={1}
                max={65535}
                value={probePort}
                onChange={(e) => setProbePort(e.target.value)}
                className="w-full px-3 py-2 font-mono rounded-lg bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] text-slate-900 dark:text-white"
              />
            </div>
            <button
              type="button"
              disabled={running}
              onClick={() =>
                void executeTool(
                  { tool: 'port_probe', target, port: Number(probePort) || 443 },
                  {
                    ok: true,
                    tool: 'port_probe',
                    target,
                    port: Number(probePort) || 443,
                    open: true,
                    latencyMs: 3,
                    message: `TCP-Port ${target}:${probePort} ist OFFEN (3 ms, Vorschau).`,
                  }
                )
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0067C0] dark:bg-[#0078D4] text-white font-semibold"
            >
              <Search className="w-3.5 h-3.5" />
              Port testen
            </button>
          </div>
          {lastResult?.tool === 'port_probe' && (
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.09] font-mono flex items-center justify-between">
              <span>{lastResult.target}:{lastResult.port}</span>
              <span className={lastResult.open ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-rose-500 font-semibold'}>
                {lastResult.open ? `OFFEN (${lastResult.latencyMs} ms)` : 'GESCHLOSSEN / TIMEOUT'}
              </span>
            </div>
          )}
        </section>
      )}
    </div>
  );
};
