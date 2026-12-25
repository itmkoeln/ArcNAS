import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Wifi,
  WifiOff,
  RefreshCw,
  Gauge,
  Save,
  Copy,
  Check,
  AlertTriangle,
  CheckCircle2,
  Play,
  Square,
  Download,
} from 'lucide-react';
import {
  fetchLiveLineMonitorStatus,
  LineMonitorStatus,
  LiveConnectionMode,
  probeLiveLineMonitor,
  saveLiveLineMonitorConfig,
} from '../../utils/liveHostClient';
import { DualViewStudioBanner, type DualViewMode } from '../DualViewStudioKit';

interface LineMonitorPanelProps {
  connectionMode: LiveConnectionMode;
  adminToken: string | null;
  onRequireAuth?: () => void;
  onNotify: (msg: string) => void;
  initialViewMode?: DualViewMode;
}

const PREVIEW_LINE_STATUS: LineMonitorStatus = {
  ok: true,
  lanIp: '192.168.178.42',
  onlineNow: true,
  activeOutageStartedAt: null,
  uptimePercent: 99.4,
  avgLatencyMs: 11.4,
  timerInstalled: true,
  timerActive: true,
  tools: { ping: true, iperf3: true, iperf3Running: false, curl: true },
  config: {
    enabled: true,
    checkIntervalMin: 5,
    targets: ['1.1.1.1', '9.9.9.9'],
    iperf3Port: 5201,
  },
  samples: [
    {
      id: 'lmon-prev-1',
      checkedAt: new Date(Date.now() - 300_000).toISOString(),
      online: true,
      avgLatencyMs: 11.2,
      packetLossPct: 0,
      targets: [
        { target: '1.1.1.1', reachable: true, latencyMs: 10.8, lossPct: 0 },
        { target: '9.9.9.9', reachable: true, latencyMs: 11.6, lossPct: 0 },
      ],
    },
    {
      id: 'lmon-prev-2',
      checkedAt: new Date(Date.now() - 600_000).toISOString(),
      online: true,
      avgLatencyMs: 11.6,
      packetLossPct: 0,
      targets: [
        { target: '1.1.1.1', reachable: true, latencyMs: 11.1, lossPct: 0 },
        { target: '9.9.9.9', reachable: true, latencyMs: 12.1, lossPct: 0 },
      ],
    },
  ],
  outages: [
    {
      id: 'outage-prev-1',
      startedAt: new Date(Date.now() - 86400_000).toISOString(),
      endedAt: new Date(Date.now() - 86400_000 + 420_000).toISOString(),
      durationSec: 420,
      status: 'BEHOBEN',
      note: 'Alle Prüfziele (1.1.1.1, 9.9.9.9) nicht erreichbar',
    },
  ],
};

function formatDuration(sec: number): string {
  if (!sec || sec < 60) return `${sec || 0} Sek.`;
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return rem > 0 ? `${mins} Min. ${rem} Sek.` : `${mins} Min.`;
}

export const LineMonitorPanel: React.FC<LineMonitorPanelProps> = ({
  connectionMode,
  adminToken,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const [viewMode, setViewMode] = useState<DualViewMode>(initialViewMode);
  const isLive = connectionMode === 'live-host';
  const [status, setStatus] = useState<LineMonitorStatus | null>(isLive ? null : PREVIEW_LINE_STATUS);
  const [loading, setLoading] = useState(isLive);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedCmd, setCopiedCmd] = useState(false);

  // Config
  const [enabled, setEnabled] = useState(true);
  const [checkIntervalMin, setCheckIntervalMin] = useState('5');
  const [targetsCsv, setTargetsCsv] = useState('1.1.1.1, 9.9.9.9');
  const [iperf3Port, setIperf3Port] = useState('5201');

  const syncForm = (d: LineMonitorStatus) => {
    setEnabled(d.config.enabled);
    setCheckIntervalMin(String(d.config.checkIntervalMin));
    setTargetsCsv(d.config.targets.join(', '));
    setIperf3Port(String(d.config.iperf3Port));
  };

  const loadStatus = useCallback(async () => {
    if (!isLive) return;
    setLoading(true);
    setError(null);
    try {
      const data = await fetchLiveLineMonitorStatus(adminToken);
      setStatus(data);
      syncForm(data);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
        setError('Anmeldung erforderlich für das Leitungs-Protokoll.');
      } else {
        setError(err instanceof Error ? err.message : 'Leitungs-Protokoll konnte nicht geladen werden.');
      }
    } finally {
      setLoading(false);
    }
  }, [isLive, adminToken, onRequireAuth]);

  useEffect(() => {
    if (isLive) void loadStatus();
    else syncForm(PREVIEW_LINE_STATUS);
  }, [isLive, loadStatus]);

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isLive) {
      onNotify('Vorschau: Leitungs-Überwachung gespeichert.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await saveLiveLineMonitorConfig(adminToken, {
        enabled,
        checkIntervalMin: Number(checkIntervalMin) || 5,
        targetsCsv,
        iperf3Port: Number(iperf3Port) || 5201,
      });
      setStatus(res.status);
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth?.();
      else setError(err instanceof Error ? err.message : 'Einstellungen konnten nicht gespeichert werden.');
    } finally {
      setBusy(false);
    }
  };

  const handleProbe = async (action?: 'start-iperf3' | 'stop-iperf3') => {
    if (!isLive) {
      if (action === 'start-iperf3' || action === 'stop-iperf3') {
        setStatus((prev) =>
          prev ? { ...prev, tools: { ...prev.tools, iperf3Running: action === 'start-iperf3' } } : prev
        );
        onNotify(action === 'start-iperf3' ? 'Vorschau: LAN-Speedtest-Server gestartet.' : 'Vorschau: Server gestoppt.');
      } else {
        onNotify('Vorschau: Leitungstest erfolgreich (Ø 11,4 ms · 0 % Paketverlust).');
      }
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await probeLiveLineMonitor(adminToken, action ? { action } : {});
      setStatus(res.status);
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth?.();
      else {
        const msg = err instanceof Error ? err.message : 'Leitungstest fehlgeschlagen.';
        setError(msg);
        onNotify(msg);
      }
    } finally {
      setBusy(false);
    }
  };

  const iperfCmd = `iperf3 -c ${status?.lanIp || '192.168.1.10'} -p ${status?.config.iperf3Port || 5201}`;

  const handleCopyIperf = () => {
    if (navigator.clipboard) void navigator.clipboard.writeText(iperfCmd);
    setCopiedCmd(true);
    onNotify('iperf3-Befehl kopiert.');
    setTimeout(() => setCopiedCmd(false), 1800);
  };

  const handleDownloadOutageCsv = () => {
    const rows = [
      'Start;Ende;Dauer_Sekunden;Status;Hinweis',
      ...(status?.outages || []).map(
        (o) =>
          `${o.startedAt};${o.endedAt || 'offen'};${o.durationSec};${o.status};"${(o.note || '').replace(/"/g, '""')}"`
      ),
    ];
    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `arctisos-leitungs-protokoll-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onNotify('Störungs-Protokoll als CSV für den Internetanbieter exportiert.');
  };

  return (
    <div className="space-y-6">
      <DualViewStudioBanner
        title="Leitungs-Protokoll, Ausfall-Wächter & iperf3 Speedtest Studio"
        subtitle="Dauerhafte WAN-Verfügbarkeitsmessung, ISP-Ausfall-CSV-Nachweis & lokaler Multi-Gigabit iperf3-Server"
        versionTag="v3.10.0 Norda Tetrao"
        mode={viewMode}
        onModeChange={setViewMode}
        kpis={[
          {
            label: 'WAN-Status',
            value: status?.onlineNow ? 'Online' : 'Offline',
            sublabel: status ? `${status.uptimePercent.toFixed(1)} % Uptime` : '—',
            tone: status?.onlineNow ? 'ok' : 'crit',
          },
          {
            label: 'Ø Latenz',
            value:
              status && status.avgLatencyMs !== null ? `${status.avgLatencyMs.toFixed(1)} ms` : '—',
            sublabel: `Intervall: ${checkIntervalMin} Min.`,
          },
          {
            label: 'Ausfälle',
            value: String(status?.outages.length ?? 0),
            sublabel: 'CSV-Nachweis bereit',
            tone: (status?.outages.length ?? 0) > 0 ? 'warn' : 'ok',
          },
          {
            label: 'iperf3-Server',
            value: status?.tools.iperf3Running ? 'Läuft' : 'Bereit',
            sublabel: `Port ${iperf3Port}`,
            tone: status?.tools.iperf3Running ? 'ok' : 'default',
          },
        ]}
        templates={[
          {
            id: 'tpl-line-probe',
            title: 'Sofort-Leitungstest ausführen',
            description: 'Misst Latenz und Paketverlust zu allen konfigurierten WAN-Zielen.',
            actionLabel: 'Jetzt testen',
            onApply: () => void handleProbe(),
          },
          {
            id: 'tpl-line-iperf',
            title: 'LAN-Speedtest-Server (iperf3) starten',
            description: 'Startet den lokalen iperf3-Server für 1G/2.5G/10G-Heimnetz-Benchmarks.',
            actionLabel: 'iperf3 starten',
            onApply: () => void handleProbe('start-iperf3'),
          },
          {
            id: 'tpl-line-strict',
            title: 'Engmaschiges ISP-Störungsprotokoll (2 Min.)',
            description: 'Setzt Prüfintervall auf 2 Minuten gegen 1.1.1.1, 9.9.9.9 & 8.8.8.8.',
            actionLabel: '2-Min-Profil',
            onApply: () => {
              setEnabled(true);
              setCheckIntervalMin('2');
              setTargetsCsv('1.1.1.1, 9.9.9.9, 8.8.8.8');
              onNotify('Engmaschiges 2-Minuten-ISP-Störungsprofil vorgemerkt.');
            },
          },
        ]}
        expertChecks={[
          {
            id: 'cli-line-ping',
            title: 'Multi-Target-Ping & Paketverlust prüfen',
            description: 'Testet Erreichbarkeit und Jitter gegen Cloudflare & Quad9.',
            command: 'ping -c 5 -W 2 1.1.1.1 && ping -c 5 -W 2 9.9.9.9',
          },
          {
            id: 'cli-line-iperf',
            title: 'LAN-Durchsatz via iperf3 gegen das NAS messen',
            description: 'Client-Befehl zum Messen der echten 2.5GbE/10GbE-Bandbreite.',
            command: iperfCmd,
          },
          {
            id: 'cli-line-route',
            title: 'Default-Gateway, DNS & Link-Geschwindigkeit prüfen',
            description: 'Zeigt aktive Routen und physische NIC-Verbindungsparameter.',
            command: 'ip route show default && ip -br link',
          },
        ]}
        reportFilename="arctisos-line-monitor-audit.txt"
        buildReportText={() =>
          [
            'ArctisOS v3.10.0 Norda Tetrao — Line Monitor & Outage Audit',
            `Status: ${status?.onlineNow ? 'Online' : 'Offline'} | Uptime: ${status?.uptimePercent ?? 0}% | Latenz: ${status?.avgLatencyMs ?? 0} ms | Ausfälle: ${status?.outages.length ?? 0}`,
            `Ziele: ${targetsCsv} | iperf3: ${iperfCmd}`,
          ].join('\n')
        }
        onNotify={onNotify}
      />
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Internet-Ausfall-Wächter &amp; Heimnetz-Speedtest („Leitungs-Protokoll“)
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Protokolliert Internet-Verfügbarkeit, Ping und Paketverlust dauerhaft mit Zeitstempel (als Nachweis für DSL-/Glasfaser-Anbieter) und startet auf Knopfdruck einen lokalen <span className="font-mono">iperf3</span>-Durchsatztest fürs Heimnetz.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleProbe()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${busy || loading ? 'animate-spin' : ''}`} />
              Leitung jetzt messen
            </button>
            <button
              type="button"
              onClick={handleDownloadOutageCsv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] rounded-lg"
            >
              <Download className="w-3.5 h-3.5" />
              CSV-Nachweis
            </button>
          </div>
        </div>

        {error && (
          <div className="flex items-start gap-2.5 p-3 rounded-lg border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 text-xs text-rose-700 dark:text-rose-300">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02]">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Internet-Status</div>
            <div
              className={`text-sm font-semibold mt-1 flex items-center gap-1.5 ${
                status?.onlineNow ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {status?.onlineNow ? <Wifi className="w-4 h-4" /> : <WifiOff className="w-4 h-4" />}
              {status?.onlineNow ? 'Online & stabil' : 'Ausfall aktiv!'}
            </div>
          </div>
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02]">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Verfügbarkeit</div>
            <div className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
              {(status?.uptimePercent ?? 100).toFixed(1)} %
            </div>
          </div>
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02]">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Ø Ping-Latenz</div>
            <div className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
              {status?.avgLatencyMs !== null && status?.avgLatencyMs !== undefined ? `${status.avgLatencyMs} ms` : '–'}
            </div>
          </div>
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02]">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Erfasste Ausfälle</div>
            <div className="text-lg font-semibold font-mono tabular-nums text-amber-600 dark:text-amber-400 mt-0.5">
              {status?.outages.length ?? 0}
            </div>
          </div>
        </div>
      </section>

      {/* LAN Speedtest (iperf3) + Monitoring Settings */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Gauge className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Heimnetz-Speedtest Server (iperf3)
              </h3>
            </div>
            <span
              className={`text-[11px] font-semibold ${
                status?.tools.iperf3Running
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-slate-400'
              }`}
            >
              {status?.tools.iperf3Running ? 'Server aktiv' : 'Bereitschaft'}
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Testet den echten 1G/2.5G/10G-LAN-Durchsatz zwischen Ihrem PC/Laptop und dem NAS ohne Internet-Flaschenhals.
          </p>
          <div className="flex items-center gap-2 p-2.5 rounded-lg bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.1] font-mono text-xs text-slate-800 dark:text-slate-200">
            <span className="flex-1 truncate">{iperfCmd}</span>
            <button
              type="button"
              onClick={handleCopyIperf}
              className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-white"
              title="Befehl kopieren"
            >
              {copiedCmd ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
          </div>
          <div className="flex items-center gap-2">
            {!status?.tools.iperf3Running ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleProbe('start-iperf3')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg disabled:opacity-50"
              >
                <Play className="w-3.5 h-3.5" />
                iperf3-Server starten
              </button>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleProbe('stop-iperf3')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg disabled:opacity-50"
              >
                <Square className="w-3.5 h-3.5" />
                iperf3-Server stoppen
              </button>
            )}
          </div>
        </section>

        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Überwachungs-Einstellungen</h3>
          <form onSubmit={handleSaveConfig} className="space-y-3">
            <label className="block space-y-1 text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-300">Externe Prüfziele (kommagetrennt)</span>
              <input
                type="text"
                value={targetsCsv}
                onChange={(e) => setTargetsCsv(e.target.value)}
                placeholder="1.1.1.1, 9.9.9.9"
                className="w-full px-3 py-2 rounded-lg font-mono border border-slate-200 dark:border-white/[0.14] bg-slate-50 dark:bg-[#141414] text-slate-900 dark:text-white"
              />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1 text-xs">
                <span className="font-medium text-slate-700 dark:text-slate-300">Prüfintervall (Minuten)</span>
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={checkIntervalMin}
                  onChange={(e) => setCheckIntervalMin(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg font-mono border border-slate-200 dark:border-white/[0.14] bg-slate-50 dark:bg-[#141414] text-slate-900 dark:text-white"
                />
              </label>
              <label className="block space-y-1 text-xs">
                <span className="font-medium text-slate-700 dark:text-slate-300">iperf3 Port</span>
                <input
                  type="number"
                  min={1024}
                  max={65535}
                  value={iperf3Port}
                  onChange={(e) => setIperf3Port(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg font-mono border border-slate-200 dark:border-white/[0.14] bg-slate-50 dark:bg-[#141414] text-slate-900 dark:text-white"
                />
              </label>
            </div>
            <div className="flex items-center justify-between pt-1">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
                Dauerhafte Hintergrund-Prüfung (Timer)
              </label>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                Speichern
              </button>
            </div>
          </form>
        </section>
      </div>

      {/* Outage Log + Recent Samples */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Protokollierte Internet-Ausfälle
          </h3>
          {(status?.outages || []).length === 0 ? (
            <div className="py-6 text-center text-xs text-emerald-600 dark:text-emerald-400">
              Keine Internet-Ausfälle im Protokoll verzeichnet.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-white/[0.06] text-xs">
              {(status?.outages || []).slice(0, 12).map((o) => (
                <div key={o.id} className="py-2.5 flex items-start justify-between gap-3">
                  <div className="space-y-0.5 min-w-0">
                    <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                      <span>{o.status === 'AKTIV' ? 'Aktiver Ausfall' : `Ausfall · ${formatDuration(o.durationSec)}`}</span>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">{o.note}</div>
                  </div>
                  <span className="text-[11px] font-mono text-slate-400 shrink-0">
                    {new Date(o.startedAt).toLocaleString('de-DE')}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Letzte Ping-Messungen
          </h3>
          {(status?.samples || []).length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-500">Noch keine Messungen durchgeführt.</div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-white/[0.06] text-xs">
              {(status?.samples || []).slice(0, 10).map((s) => (
                <div key={s.id} className="py-2 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {s.online ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                    ) : (
                      <WifiOff className="w-3.5 h-3.5 text-rose-500" />
                    )}
                    <span className="font-mono text-slate-800 dark:text-slate-100">
                      {s.online ? `${s.avgLatencyMs ?? '–'} ms · ${s.packetLossPct}% Verlust` : 'Offline (100% Verlust)'}
                    </span>
                  </div>
                  <span className="text-[11px] font-mono text-slate-400">
                    {new Date(s.checkedAt).toLocaleTimeString('de-DE')}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
