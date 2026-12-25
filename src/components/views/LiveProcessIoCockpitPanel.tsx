import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  HardDrive,
  Network,
  RefreshCw,
  ShieldCheck,
  Skull,
  XOctagon,
} from 'lucide-react';
import {
  fetchLiveProcessIoStatus,
  runLiveProcessIoAction,
  type LiveConnectionMode,
  type LiveProcessIoStatusResponse,
} from '../../utils/liveHostClient';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface LiveProcessIoCockpitPanelProps {
  connectionMode?: LiveConnectionMode;
  adminToken?: string | null;
  onRequireAuth?: () => void;
  onNotify?: (msg: string) => void;
  theme?: 'dark' | 'light';
  initialViewMode?: DualViewMode;
}

function formatGiB(bytes: number): string {
  if (!bytes || bytes <= 0) return '0.0 GiB';
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GiB`;
}

function formatMiB(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 MiB';
  const gib = bytes / (1024 * 1024 * 1024);
  if (gib >= 1) return `${gib.toFixed(2)} GiB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
}

export const LiveProcessIoCockpitPanel: React.FC<LiveProcessIoCockpitPanelProps> = ({
  connectionMode = 'preview',
  adminToken = null,
  onRequireAuth,
  onNotify,
  theme,
  initialViewMode = 'guided',
}) => {
  const [viewMode, setViewMode] = useState<DualViewMode>(initialViewMode);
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

  const [status, setStatus] = useState<LiveProcessIoStatusResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyPid, setBusyPid] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [confirmPid, setConfirmPid] = useState<number | null>(null);
  const [autoRefresh, setAutoRefresh] = useState(true);

  const loadStatus = useCallback(async () => {
    if (!isLiveMode) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetchLiveProcessIoStatus(adminToken);
      setStatus(res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Live-Telemetrie nicht erreichbar.';
      if (msg === 'AUTH_REQUIRED') onRequireAuth?.();
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [adminToken, isLiveMode, onRequireAuth]);

  useEffect(() => {
    if (!isLiveMode) return;
    void loadStatus();
    if (!autoRefresh) return;
    const id = setInterval(() => {
      void loadStatus();
    }, 5000);
    return () => clearInterval(id);
  }, [autoRefresh, isLiveMode, loadStatus]);

  const sendSignal = async (pid: number, signal: 'SIGTERM' | 'SIGKILL') => {
    setBusyPid(pid);
    setError(null);
    setFeedback(null);
    try {
      const res = await runLiveProcessIoAction(adminToken, {
        action: 'signal_process',
        pid,
        signal,
      });
      if (res.status) setStatus(res.status);
      setFeedback(res.message);
      onNotify?.(res.message);
      setConfirmPid(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Signal fehlgeschlagen.';
      if (msg === 'AUTH_REQUIRED' || msg === 'ROOT_CONTEXT_REQUIRED') onRequireAuth?.();
      setError(msg);
    } finally {
      setBusyPid(null);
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

  const history = status?.history || [];
  const chartWidth = 560;
  const chartHeight = 110;
  const buildPolyline = (getter: (p: { cpuPct: number; ramPct: number }) => number) => {
    if (history.length === 0) return '';
    if (history.length === 1) {
      const y = chartHeight - (Math.min(100, Math.max(0, getter(history[0]))) / 100) * (chartHeight - 16) - 8;
      return `0,${y.toFixed(1)} ${chartWidth},${y.toFixed(1)}`;
    }
    return history
      .map((pt, idx) => {
        const x = (idx / (history.length - 1)) * chartWidth;
        const val = Math.min(100, Math.max(0, getter(pt)));
        const y = chartHeight - (val / 100) * (chartHeight - 16) - 8;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  };

  const filteredProcs = (status?.processes || []).filter((p) =>
    !search.trim()
      ? true
      : p.comm.toLowerCase().includes(search.trim().toLowerCase()) ||
        p.args.toLowerCase().includes(search.trim().toLowerCase()) ||
        p.user.toLowerCase().includes(search.trim().toLowerCase()) ||
        String(p.pid).includes(search.trim())
  );

  return (
    <div className="space-y-4">
      <DualViewStudioBanner
        title="Live-Prozess- & I/O-Cockpit Studio"
        subtitle="Echtzeit-CPU-Kern-Telemetrie, RAM/ZFS-ARC-Ringpuffer, /proc/diskstats und geschützte Prozess-Signale."
        versionTag="v3.9.0 Glacia Pandiono"
        mode={viewMode}
        onModeChange={setViewMode}
        onNotify={onNotify}
        reportFilename="arctisos-process-io-cockpit-report.txt"
        buildReportText={() =>
          [
            `ArctisOS v3.9.0 Glacia Pandiono — Live-Prozess- & I/O-Telemetriebericht`,
            `Betriebsmodus: ${isLiveMode ? 'Live-Host' : 'Vorschau'}`,
            `CPU Gesamt: ${status ? `${status.cpuTotalPct.toFixed(1)} %` : 'k. A.'} · RAM: ${status ? `${status.ramPct.toFixed(1)} %` : 'k. A.'}`,
            `ZFS ARC: ${status ? formatGiB(status.zfsArcBytes) : 'k. A.'} · 24h-Ringpuffer: ${history.length}/288 Punkte`,
          ].join('\n')
        }
        kpis={[
          { label: 'CPU Gesamt', value: status ? `${status.cpuTotalPct.toFixed(1)} %` : 'Bereit', sublabel: status ? `Load ${status.loadAvg[0]}` : 'Live /proc/stat' },
          { label: 'Arbeitsspeicher', value: status ? `${status.ramPct.toFixed(1)} %` : 'Bereit', sublabel: status ? formatGiB(status.memUsedBytes) : 'RAM-Auslastung' },
          { label: 'ZFS ARC Cache', value: status ? formatGiB(status.zfsArcBytes) : 'Aktiv', sublabel: 'Kernel-Cache' },
          { label: 'Auto-Refresh', value: autoRefresh ? '5s Live' : 'Pausiert', tone: autoRefresh ? 'ok' : 'default' },
        ]}
        templates={[
          {
            id: 'proc-filter-nas',
            title: 'Speicher- & SMB-Prozesse fokussieren',
            description: 'Filtert die Prozesstabelle gezielt auf Samba (smbd) zur Engpass-Analyse.',
            actionLabel: 'smbd filtern',
            onApply: () => {
              setSearch('smbd');
              onNotify?.('Prozessfilter auf „smbd“ gesetzt.');
            },
          },
          {
            id: 'proc-filter-containers',
            title: 'Container- & VM-Workloads fokussieren',
            description: 'Filtert die Prozessliste auf Docker/containerd-Prozesse.',
            actionLabel: 'docker filtern',
            onApply: () => {
              setSearch('docker');
              onNotify?.('Prozessfilter auf „docker“ gesetzt.');
            },
          },
          {
            id: 'proc-toggle-live',
            title: '5-Sekunden-Live-Polling umschalten',
            description: 'Aktiviert oder pausiert die automatische /proc-Ringpuffer-Abfrage.',
            actionLabel: autoRefresh ? 'Polling pausieren' : 'Polling starten',
            onApply: () => {
              setAutoRefresh((prev) => !prev);
              onNotify?.(autoRefresh ? 'Live-Polling pausiert.' : 'Live-Polling (5s) aktiviert.');
            },
          },
        ]}
        expertChecks={[
          {
            id: 'proc-top-cpu',
            title: 'Top-20 CPU-Verbraucher via ps abfragen',
            command: 'ps -eo pid,user,pcpu,pmem,comm --sort=-pcpu | head -n 20',
            description: 'Zeigt die ressourcenintensivsten Prozesse sofort ohne interaktives TUI.',
          },
          {
            id: 'proc-iotop',
            title: 'Aktive Disk-I/O-Verursacher (iotop)',
            command: 'iotop -b -n 1 -o',
            description: 'Identifiziert Prozesse mit hoher Lese-/Schreiblast direkt auf Blockgeräte-Ebene.',
          },
          {
            id: 'proc-mem-load',
            title: 'RAM, Swap & Load-Average prüfen',
            command: 'cat /proc/loadavg && free -h',
            description: 'Verifiziert Speicherdruck, Puffer-Cache und Systemlast über 1/5/15 Minuten.',
          },
        ]}
      />
      <section className={`rounded-xl border overflow-hidden ${surfaceCls}`}>
      <div className="px-6 py-4 border-b border-slate-200/80 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#050505] flex items-center justify-center">
            <Activity className="w-4 h-4 text-sky-600 dark:text-sky-400" />
          </div>
          <div>
            <h2 className="text-base font-semibold tracking-tight">
              Echtes Live-Prozess- &amp; I/O-Cockpit (24h-Verlauf)
            </h2>
            <p className={`text-xs ${mutedCls}`}>
              Direkte /proc-Auswertung pro CPU-Kern, RAM/ZFS-ARC, Disk-/Netz-I/O &amp; geschützte Prozesskontrolle
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer select-none mr-1">
            <input
              type="checkbox"
              checked={autoRefresh}
              onChange={(e) => setAutoRefresh(e.target.checked)}
              className="rounded border-slate-300 dark:border-white/20 accent-sky-500"
            />
            <span>Auto 5s</span>
          </label>
          <button
            type="button"
            disabled={!isLiveMode || loading}
            onClick={() => void loadStatus()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] hover:bg-slate-100 dark:hover:bg-white/[0.06] disabled:opacity-45"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Abrufen
          </button>
        </div>
      </div>

      {!isLiveMode ? (
        <div className="p-6 text-sm text-slate-600 dark:text-slate-400 flex items-center gap-3">
          <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
          <span>
            Im Vorschau-Modus inaktiv. Verbinde das WebUI mit deinem Arch-Host, um echte
            CPU-Kern-Lasten, ZFS-ARC-Speicher, 24h-Verlaufsdaten und laufende Host-Prozesse anzuzeigen.
          </span>
        </div>
      ) : (
        <div className="p-6 space-y-5">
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
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className={`p-3.5 rounded-lg border ${subtleBgCls}`}>
              <div className={`text-[11px] uppercase tracking-wider ${mutedCls}`}>CPU Gesamt</div>
              <div className="mt-1 font-mono text-base font-semibold tabular-nums">
                {status ? `${status.cpuTotalPct.toFixed(1)} %` : '—'}
              </div>
              <div className={`text-[11px] font-mono tabular-nums ${mutedCls}`}>
                Load: {status ? status.loadAvg.join(' / ') : '—'}
              </div>
            </div>
            <div className={`p-3.5 rounded-lg border ${subtleBgCls}`}>
              <div className={`text-[11px] uppercase tracking-wider ${mutedCls}`}>Arbeitsspeicher</div>
              <div className="mt-1 font-mono text-base font-semibold tabular-nums">
                {status ? `${status.ramPct.toFixed(1)} %` : '—'}
              </div>
              <div className={`text-[11px] font-mono tabular-nums ${mutedCls}`}>
                {status ? `${formatGiB(status.memUsedBytes)} / ${formatGiB(status.memTotalBytes)}` : '—'}
              </div>
            </div>
            <div className={`p-3.5 rounded-lg border ${subtleBgCls}`}>
              <div className={`text-[11px] uppercase tracking-wider ${mutedCls}`}>ZFS ARC Cache</div>
              <div className="mt-1 font-mono text-base font-semibold tabular-nums">
                {status ? formatGiB(status.zfsArcBytes) : '—'}
              </div>
              <div className={`text-[11px] ${mutedCls}`}>Kernel-Filesystem-Cache</div>
            </div>
            <div className={`p-3.5 rounded-lg border ${subtleBgCls}`}>
              <div className={`text-[11px] uppercase tracking-wider ${mutedCls}`}>24h-Datenpunkte</div>
              <div className="mt-1 font-mono text-base font-semibold tabular-nums">
                {history.length} / 288
              </div>
              <div className={`text-[11px] ${mutedCls}`}>Persistenter Ringpuffer</div>
            </div>
          </div>

          {/* 24h SVG Sparkline + Per-Core Bars */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className={`p-4 rounded-lg border space-y-2.5 ${subtleBgCls}`}>
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold">24h CPU- &amp; RAM-Verlauf</span>
                <div className="flex items-center gap-3 text-[11px] font-mono">
                  <span className="text-sky-500">— CPU %</span>
                  <span className="text-emerald-500">— RAM %</span>
                </div>
              </div>
              <svg
                viewBox={`0 0 ${chartWidth} ${chartHeight}`}
                className="w-full h-28 overflow-visible"
                role="img"
                aria-label="24 Stunden CPU und RAM Verlauf"
              >
                {[25, 50, 75].map((pct) => {
                  const y = chartHeight - (pct / 100) * (chartHeight - 16) - 8;
                  return (
                    <line
                      key={pct}
                      x1={0}
                      y1={y}
                      x2={chartWidth}
                      y2={y}
                      stroke={isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)'}
                      strokeDasharray="3 3"
                    />
                  );
                })}
                {history.length > 0 && (
                  <>
                    <polyline
                      fill="none"
                      stroke="#10b981"
                      strokeWidth="1.75"
                      points={buildPolyline((p) => p.ramPct)}
                    />
                    <polyline
                      fill="none"
                      stroke="#0ea5e9"
                      strokeWidth="2"
                      points={buildPolyline((p) => p.cpuPct)}
                    />
                  </>
                )}
              </svg>
            </div>

            <div className={`p-4 rounded-lg border space-y-2.5 ${subtleBgCls}`}>
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold inline-flex items-center gap-1.5">
                  <Cpu className="w-3.5 h-3.5 text-sky-500" />
                  CPU-Kerne ({status?.perCore.length ?? 0})
                </span>
                <span className={`text-[11px] font-mono ${mutedCls}`}>/proc/stat</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 max-h-28 overflow-y-auto pr-1">
                {(status?.perCore || []).map((c) => (
                  <div key={c.core} className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
                      <span className={mutedCls}>{c.core}</span>
                      <span>{c.pct.toFixed(0)}%</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-200 dark:bg-white/[0.08] overflow-hidden">
                      <div
                        className="h-full bg-sky-500 transition-all duration-300"
                        style={{ width: `${Math.min(100, Math.max(2, c.pct))}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Disk & Network I/O Counters */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className={`p-3.5 rounded-lg border space-y-2 ${subtleBgCls}`}>
              <div className="text-xs font-semibold inline-flex items-center gap-1.5">
                <HardDrive className="w-3.5 h-3.5 text-sky-500" />
                Block-I/O seit Boot (/proc/diskstats)
              </div>
              <div className="space-y-1 font-mono text-[11px] tabular-nums">
                {(status?.diskIo || []).length === 0 ? (
                  <span className={mutedCls}>Keine Blockgeräte gemeldet.</span>
                ) : (
                  (status?.diskIo || []).slice(0, 6).map((d) => (
                    <div key={d.device} className="flex items-center justify-between">
                      <span>{d.device}</span>
                      <span className={mutedCls}>
                        R: {d.readMiB.toLocaleString('de-DE')} MiB · W:{' '}
                        {d.writeMiB.toLocaleString('de-DE')} MiB
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className={`p-3.5 rounded-lg border space-y-2 ${subtleBgCls}`}>
              <div className="text-xs font-semibold inline-flex items-center gap-1.5">
                <Network className="w-3.5 h-3.5 text-emerald-500" />
                Netzwerk-Transfer seit Boot (/proc/net/dev)
              </div>
              <div className="space-y-1 font-mono text-[11px] tabular-nums">
                {(status?.netStats || []).length === 0 ? (
                  <span className={mutedCls}>Keine aktiven Schnittstellen.</span>
                ) : (
                  (status?.netStats || []).slice(0, 6).map((n) => (
                    <div key={n.iface} className="flex items-center justify-between">
                      <span>{n.iface}</span>
                      <span className={mutedCls}>
                        RX: {formatMiB(n.rxBytes)} · TX: {formatMiB(n.txBytes)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Top Processes Table */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold">Top-Prozesse (nach CPU sortiert)</div>
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Prozess, PID oder Benutzer filtern…"
                className={`px-3 py-1.5 text-xs rounded-lg border outline-none w-full sm:w-64 ${inputCls}`}
              />
            </div>

            <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-white/[0.08]">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-[#050505] text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-white/[0.08]">
                  <tr>
                    <th className="py-2 px-3 font-medium">PID</th>
                    <th className="py-2 px-3 font-medium">Benutzer</th>
                    <th className="py-2 px-3 font-medium text-right">CPU %</th>
                    <th className="py-2 px-3 font-medium text-right">RAM %</th>
                    <th className="py-2 px-3 font-medium">Befehl</th>
                    <th className="py-2 px-3 font-medium text-right">Steuerung</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06] font-mono tabular-nums">
                  {filteredProcs.slice(0, 20).map((p) => (
                    <tr key={p.pid} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.03]">
                      <td className="py-2 px-3 text-slate-500 dark:text-slate-400">{p.pid}</td>
                      <td className="py-2 px-3">{p.user}</td>
                      <td className="py-2 px-3 text-right text-sky-600 dark:text-sky-400">
                        {p.cpuPct.toFixed(1)}
                      </td>
                      <td className="py-2 px-3 text-right">{p.memPct.toFixed(1)}</td>
                      <td className="py-2 px-3 max-w-xs truncate" title={p.args}>
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {p.comm}
                        </span>{' '}
                        <span className={`text-[11px] ${mutedCls}`}>{p.args}</span>
                      </td>
                      <td className="py-2 px-3 text-right font-sans">
                        {p.protected ? (
                          <span className={`inline-flex items-center gap-1 text-[11px] ${mutedCls}`}>
                            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                            Geschützt
                          </span>
                        ) : confirmPid === p.pid ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busyPid === p.pid}
                              onClick={() => void sendSignal(p.pid, 'SIGTERM')}
                              className="px-2 py-0.5 text-[11px] rounded bg-amber-600 hover:bg-amber-500 text-white"
                            >
                              TERM
                            </button>
                            <button
                              type="button"
                              disabled={busyPid === p.pid}
                              onClick={() => void sendSignal(p.pid, 'SIGKILL')}
                              className="px-2 py-0.5 text-[11px] rounded bg-rose-600 hover:bg-rose-500 text-white inline-flex items-center gap-0.5"
                            >
                              <Skull className="w-3 h-3" /> KILL
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmPid(null)}
                              className="px-2 py-0.5 text-[11px] rounded border border-slate-300 dark:border-white/[0.15]"
                            >
                              ×
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmPid(p.pid)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] rounded border border-rose-500/30 text-rose-500 hover:bg-rose-500/10"
                          >
                            <XOctagon className="w-3 h-3" /> Beenden
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </section>
    </div>
  );
};
