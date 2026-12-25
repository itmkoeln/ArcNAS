import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { LiveHostPendingCard, useLiveDataState } from '../LiveHostPendingCard';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Copy,
  Cpu,
  Gauge,
  Network,
  Play,
  RefreshCw,
  Terminal,
  Trash2,
  Wand2,
} from 'lucide-react';
import {
  LanBottleneckReport,
  LiveConnectionMode,
  StorageBenchStatusResponse,
  fetchLiveStorageBenchStatus,
  runLiveStorageBenchAction,
} from '../../utils/liveHostClient';

interface StorageBenchArcPanelProps {
  connectionMode?: LiveConnectionMode;
  adminToken?: string | null;
  onRequireAuth?: () => void;
  onNotify: (msg: string) => void;
  initialViewMode?: 'guided' | 'expert';
}

const PREVIEW_BENCH_ARC: StorageBenchStatusResponse = {
  ok: true,
  checkedAt: new Date().toISOString(),
  fioInstalled: true,
  targets: [
    { label: 'tank (/tank)', path: '/tank' },
    { label: 'nvme-fast (/srv/nvme-fast)', path: '/srv/nvme-fast' },
    { label: '/tmp', path: '/tmp' },
  ],
  arc: {
    available: true,
    sizeGb: 14.2,
    targetGb: 16.0,
    maxGb: 24.0,
    hitRatioPct: 96.4,
    metadataHitPct: 98.1,
    l2SizeGb: 118.4,
    l2HitRatioPct: 34.8,
    recommendations: [
      'Exzellente ARC-Trefferquote (96.4%): RAM-Cache deckt den Arbeitsdatensatz optimal ab.',
    ],
  },
  history: [
    {
      id: 'bench-prev-1',
      completedAt: '2026-12-21T02:15:00Z',
      targetPath: '/srv/nvme-fast',
      sizeMb: 256,
      engine: 'fio',
      seqReadMb: 2840.5,
      seqWriteMb: 2190.2,
      rand4kReadIops: 68400,
      rand4kWriteIops: 41200,
      avgLatencyMs: 0.14,
    },
    {
      id: 'bench-prev-2',
      completedAt: '2026-12-20T19:40:00Z',
      targetPath: '/tank',
      sizeMb: 256,
      engine: 'fio',
      seqReadMb: 712.4,
      seqWriteMb: 548.8,
      rand4kReadIops: 9420,
      rand4kWriteIops: 4180,
      avgLatencyMs: 1.08,
    },
  ],
};

const PREVIEW_BOTTLENECK: LanBottleneckReport = {
  checkedAt: new Date().toISOString(),
  nicLinks: [
    { iface: 'enp4s0', operstate: 'up', speedMbps: 2500 },
    { iface: 'enp5s0', operstate: 'down', speedMbps: 1000 },
  ],
  maxLinkMbps: 2500,
  theoreticalLanMbPerSec: 288,
  iperf3Available: true,
  latestBenchMbPerSec: 630.6,
  latestSeqReadMb: 712.4,
  latestSeqWriteMb: 548.8,
  bottleneck: 'network',
  summary:
    'Netzwerk-Flaschenhals erkannt: Dein Speicher-Pool schafft ~630.6 MB/s, der aktive 2500-MBit/s-Link liefert jedoch maximal ~288 MB/s netto.',
  recommendations: [
    'Dein Pool sättigt 2.5GbE komplett (285 MB/s) — erst mit 10GbE (1.120 MB/s) oder SMB3 Multichannel erreichst du volle Pool-Geschwindigkeit.',
    'Für reine Client-zu-NAS-LAN-Messungen kannst du „iperf3 -s“ auf dem NAS starten.',
  ],
  targets: [
    { label: '1GbE LAN', linkMbps: 1000, netMbPerSec: 115 },
    { label: '2.5GbE LAN', linkMbps: 2500, netMbPerSec: 285 },
    { label: '10GbE LAN', linkMbps: 10000, netMbPerSec: 1120 },
  ],
};

export const StorageBenchArcPanel: React.FC<StorageBenchArcPanelProps> = ({
  connectionMode = 'preview',
  adminToken = null,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const isLive = connectionMode === 'live-host';
  const [viewMode, setViewMode] = useState<'guided' | 'expert'>(initialViewMode);
  const [data, setData] = useLiveDataState<StorageBenchStatusResponse>(isLive, PREVIEW_BENCH_ARC);
  const [bottleneck, setBottleneck] = useState<LanBottleneckReport | null>(isLive ? null : PREVIEW_BOTTLENECK);
  const [loading, setLoading] = useState(false);
  const [running, setRunning] = useState(false);
  const [checkingLan, setCheckingLan] = useState(false);
  const [targetPath, setTargetPath] = useState('/tank');
  const [sizeMb, setSizeMb] = useState(128);

  const refresh = useCallback(async () => {
    if (!isLive || !adminToken) return;
    setLoading(true);
    try {
      const res = await fetchLiveStorageBenchStatus(adminToken);
      setData(res);
      if (res.targets.length > 0 && !res.targets.some((t) => t.path === targetPath)) {
        setTargetPath(res.targets[0].path);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'ARC- & Benchmark-Daten konnten nicht geladen werden.');
    } finally {
      setLoading(false);
    }
  }, [adminToken, isLive, onNotify, targetPath]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const runBottleneckCheck = async () => {
    if (isLive && !adminToken) {
      onRequireAuth?.();
      return;
    }
    setCheckingLan(true);
    try {
      if (isLive && adminToken) {
        const res = await runLiveStorageBenchAction(adminToken, { action: 'lan_bottleneck_check' });
        setData(res.status);
        if (res.bottleneckReport) setBottleneck(res.bottleneckReport);
        onNotify(res.message);
      } else {
        const latest = data?.history?.[0];
        const avgPool = latest ? Math.round(((latest.seqReadMb + latest.seqWriteMb) / 2) * 10) / 10 : 630.6;
        const nextReport: LanBottleneckReport = {
          ...PREVIEW_BOTTLENECK,
          checkedAt: new Date().toISOString(),
          latestBenchMbPerSec: avgPool,
          latestSeqReadMb: latest?.seqReadMb ?? 712.4,
          latestSeqWriteMb: latest?.seqWriteMb ?? 548.8,
          bottleneck: avgPool > 288 * 1.25 ? 'network' : avgPool < 288 * 0.72 ? 'storage' : 'balanced',
          summary:
            avgPool > 288 * 1.25
              ? `Netzwerk-Flaschenhals erkannt: Pool schafft ~${avgPool} MB/s, aktiver 2.5GbE-Link limitiert auf ~288 MB/s.`
              : `Ausgewogenes Verhältnis zwischen Pool (~${avgPool} MB/s) und 2.5GbE-LAN (~288 MB/s).`,
        };
        setBottleneck(nextReport);
        onNotify(nextReport.summary);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Flaschenhals-Check fehlgeschlagen.');
    } finally {
      setCheckingLan(false);
    }
  };

  const runBench = async () => {
    if (isLive && !adminToken) {
      onRequireAuth?.();
      return;
    }
    setRunning(true);
    try {
      if (isLive && adminToken) {
        const res = await runLiveStorageBenchAction(adminToken, {
          action: 'run_benchmark',
          targetPath,
          sizeMb,
        });
        setData(res.status);
        onNotify(res.message);
      } else {
        const isNvme = targetPath.includes('nvme');
        const nextRec = {
          id: `bench-${Date.now()}`,
          completedAt: new Date().toISOString(),
          targetPath,
          sizeMb,
          engine: 'fio',
          seqReadMb: isNvme ? 2910.4 : 745.2,
          seqWriteMb: isNvme ? 2250.8 : 562.1,
          rand4kReadIops: isNvme ? 71200 : 10150,
          rand4kWriteIops: isNvme ? 43900 : 4490,
          avgLatencyMs: isNvme ? 0.13 : 0.96,
        };
        setData((prev) => ({ ...prev, history: [nextRec, ...prev.history] }));
        onNotify(`Sicherer fio-Benchmark auf ${targetPath} abgeschlossen (${nextRec.seqReadMb} MB/s Lesen).`);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Storage-Benchmark fehlgeschlagen.');
    } finally {
      setRunning(false);
    }
  };

  const clearHistory = async () => {
    if (isLive && !adminToken) {
      onRequireAuth?.();
      return;
    }
    try {
      if (isLive && adminToken) {
        const res = await runLiveStorageBenchAction(adminToken, { action: 'clear_history' });
        setData(res.status);
        onNotify(res.message);
      } else {
        setData((prev) => ({ ...prev, history: [] }));
        onNotify('Benchmark-Verlauf geleert.');
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Fehler beim Leeren.');
    }
  };

  const copyCommand = (cmd: string, label: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(cmd);
    }
    onNotify(`Befehl „${label}“ kopiert.`);
  };

  const expertCommands = useMemo(
    () => [
      {
        title: '1. LAN-Durchsatz Server auf dem NAS starten (iperf3)',
        cmd: 'iperf3 -s -p 5201',
      },
      {
        title: '2. Client-zu-NAS 2.5G/10G Messung (4 parallele Streams)',
        cmd: 'iperf3 -c arctis-nas.local -P 4 -t 15 --omit 2',
      },
      {
        title: '3. Zerstörungsfreier fio Sequenziell- & 4K-IOPS-Check',
        cmd: `fio --name=seq --filename=${targetPath}/__bench.tmp --size=${sizeMb}M --bs=1M --rw=readwrite --direct=1 --runtime=10 && rm -f ${targetPath}/__bench.tmp`,
      },
      {
        title: '4. NIC-Link-Geschwindigkeit, Duplex & ZFS ARC live prüfen',
        cmd: 'ethtool enp4s0 | grep -E "Speed|Duplex|Link detected" && arc_summary -s arc',
      },
    ],
    [targetPath, sizeMb]
  );

  if (!data) {
    return (
      <LiveHostPendingCard
        loading={loading}
        needsAuth={isLive && !adminToken}
        onRequireAuth={onRequireAuth}
        onRetry={() => void refresh()}
      />
    );
  }

  const latestPoolSpeed = bottleneck?.latestBenchMbPerSec || (data.history[0] ? Math.round((data.history[0].seqReadMb + data.history[0].seqWriteMb) / 2) : 0);

  return (
    <div className="space-y-4">
      {/* Studio Header + Dual-View Switch */}
      <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white inline-flex items-center gap-2">
              <Gauge className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              LAN- &amp; Pool-Benchmark-Studio (2.5G/10G Durchsatz, IOPS &amp; Flaschenhals-Check)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Vergleicht reale Pool-Leistung (<span className="font-mono">fio</span>) &amp; ZFS ARC direkt mit deinen aktiven 1G-/2.5G-/10G-Netzwerklinks und identifiziert sofort den echten Flaschenhals.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setViewMode('guided')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium transition-colors ${
                  viewMode === 'guided'
                    ? 'bg-[#0067C0] text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Wand2 className="w-3.5 h-3.5" />
                Ansicht 1: Geführter Assistent
              </button>
              <button
                type="button"
                onClick={() => setViewMode('expert')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium transition-colors ${
                  viewMode === 'expert'
                    ? 'bg-[#0067C0] text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Terminal className="w-3.5 h-3.5" />
                Ansicht 2: Experten-Checkliste
              </button>
            </div>
            <button
              type="button"
              onClick={() => void refresh()}
              disabled={loading}
              className="px-2.5 py-1.5 rounded-lg text-xs border border-slate-200 dark:border-white/[0.12] hover:bg-slate-50 dark:hover:bg-white/[0.06] inline-flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Aktualisieren
            </button>
          </div>
        </div>

        {viewMode === 'expert' ? (
          <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-white/[0.08]">
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/60 dark:bg-[#111111] text-xs space-y-1">
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                Performance-Diagnose-Checkliste (2.5GbE / 10GbE &amp; ZFS)
              </div>
              <ul className="list-disc pl-4 text-slate-600 dark:text-slate-300 space-y-1">
                <li>Netto-Referenzwerte: <span className="font-mono">1GbE ≈ 115 MB/s</span> · <span className="font-mono">2.5GbE ≈ 285 MB/s</span> · <span className="font-mono">10GbE ≈ 1.120 MB/s</span>.</li>
                <li>Bei ZFS immer mit <span className="font-mono">--direct=1</span> oder Dateigröße &gt; ARC messen, um realistische Plattenwerte zu erhalten.</li>
                <li>Für SMB3 Multichannel <span className="font-mono">server multi channel support = yes</span> aktivieren und mindestens 2 NICs oder RSS-fähige 2.5G/10G-Karten verwenden.</li>
              </ul>
            </div>
            {expertCommands.map((item) => (
              <div
                key={item.title}
                className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111111] space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">{item.title}</span>
                  <button
                    type="button"
                    onClick={() => copyCommand(item.cmd, item.title)}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200"
                  >
                    <Copy className="w-3 h-3" />
                    Kopieren
                  </button>
                </div>
                <pre className="p-2.5 rounded-md bg-slate-950 text-slate-200 font-mono text-[11px] overflow-x-auto">
                  {item.cmd}
                </pre>
              </div>
            ))}
          </div>
        ) : (
          <>
            {/* LAN vs Pool Flaschenhals-Check */}
            <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/50 dark:bg-[#111111] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
                  <Network className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                  LAN-vs.-Pool Flaschenhals-Analyse (1G / 2.5G / 10G)
                </div>
                <button
                  type="button"
                  disabled={checkingLan}
                  onClick={() => void runBottleneckCheck()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#0067C0] hover:bg-[#0057a3] text-white disabled:opacity-50"
                >
                  <Activity className="w-3.5 h-3.5" />
                  {checkingLan ? 'Prüfe Links…' : 'Flaschenhals-Check starten'}
                </button>
              </div>

              {bottleneck ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0A0A0A] text-xs">
                    <div className="flex items-center gap-2">
                      {bottleneck.bottleneck === 'balanced' ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                      )}
                      <span className="text-slate-800 dark:text-slate-200">{bottleneck.summary}</span>
                    </div>
                    <span className="font-mono text-[11px] tabular-nums text-slate-500">
                      NIC: {bottleneck.maxLinkMbps} MBit/s · iperf3: {bottleneck.iperf3Available ? 'bereit' : 'fehlt'}
                    </span>
                  </div>

                  {/* 1G / 2.5G / 10G Line-Rate Comparison Bars */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs">
                    {bottleneck.targets.map((t) => {
                      const pct = Math.min(100, Math.round((latestPoolSpeed / t.netMbPerSec) * 100));
                      const saturated = latestPoolSpeed >= t.netMbPerSec;
                      return (
                        <div
                          key={t.label}
                          className="p-2.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0A0A0A] space-y-1.5"
                        >
                          <div className="flex items-center justify-between font-mono tabular-nums">
                            <span className="font-semibold text-slate-900 dark:text-slate-100">{t.label}</span>
                            <span className="text-[11px] text-slate-500">Ziel: {t.netMbPerSec} MB/s</span>
                          </div>
                          <div className="h-1.5 rounded-full bg-slate-200 dark:bg-white/[0.1] overflow-hidden">
                            <div
                              className={`h-full rounded-full ${saturated ? 'bg-emerald-500' : 'bg-[#0067C0] dark:bg-[#4CC2FF]'}`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <div className="text-[11px] font-mono tabular-nums text-slate-500">
                            Pool ({latestPoolSpeed} MB/s): {saturated ? 'Sättigt Leitung voll' : `${pct}% Auslastung`}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Klicke auf „Flaschenhals-Check starten“, um aktive NIC-Link-Raten direkt mit deinem Speicher-Pool zu vergleichen.
                </p>
              )}
            </div>

            {/* ZFS ARC / L2ARC KPIs */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/60 dark:bg-[#111111]">
                <div className="text-[11px] text-slate-500 inline-flex items-center gap-1">
                  <Cpu className="w-3 h-3" /> ARC Trefferquote
                </div>
                <div className="mt-1 font-mono text-base font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                  {data.arc.hitRatioPct}%
                </div>
                <div className="mt-0.5 text-[11px] font-mono text-slate-500 tabular-nums">
                  Metadaten: {data.arc.metadataHitPct}%
                </div>
              </div>
              <div className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/60 dark:bg-[#111111]">
                <div className="text-[11px] text-slate-500">ARC Belegung / Limit</div>
                <div className="mt-1 font-mono text-base font-semibold tabular-nums text-slate-900 dark:text-white">
                  {data.arc.sizeGb} GB
                </div>
                <div className="mt-0.5 text-[11px] font-mono text-slate-500 tabular-nums">
                  Ziel: {data.arc.targetGb} GB · Max: {data.arc.maxGb} GB
                </div>
              </div>
              <div className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/60 dark:bg-[#111111]">
                <div className="text-[11px] text-slate-500">L2ARC Cache</div>
                <div className="mt-1 font-mono text-base font-semibold tabular-nums text-slate-900 dark:text-white">
                  {data.arc.l2SizeGb > 0 ? `${data.arc.l2SizeGb} GB` : 'Nicht aktiv'}
                </div>
                <div className="mt-0.5 text-[11px] font-mono text-slate-500 tabular-nums">
                  L2-Hit-Ratio: {data.arc.l2HitRatioPct}%
                </div>
              </div>
              <div className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/60 dark:bg-[#111111]">
                <div className="text-[11px] text-slate-500">Benchmark-Engine</div>
                <div className="mt-1 font-mono text-base font-semibold text-slate-900 dark:text-white">
                  {data.fioInstalled ? 'fio (Direct I/O)' : 'Node-FS Fallback'}
                </div>
                <div className="mt-0.5 text-[11px] font-mono text-slate-500">
                  Temp-Datei wird auto-gelöscht
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              {data.arc.recommendations.map((rec, i) => (
                <div
                  key={i}
                  className="px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/40 dark:bg-[#111111] text-xs text-slate-700 dark:text-slate-300 flex items-center gap-2"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />
                  <span>{rec}</span>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Safe fio Storage Benchmark Runner (visible in Guided View) */}
      {viewMode === 'guided' && (
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white inline-flex items-center gap-2">
              <Gauge className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              Zerstörungsfreier Storage-Benchmark (Seq. MB/s &amp; 4K-IOPS)
            </h3>
            {data.history.length > 0 && (
              <button
                type="button"
                onClick={() => void clearHistory()}
                className="text-xs text-slate-500 hover:text-rose-600 inline-flex items-center gap-1"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Verlauf leeren
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-end gap-3 text-xs">
            <label className="space-y-1 min-w-[220px] flex-1">
              <span className="text-slate-500">Ziel-Mountpoint / Pool</span>
              <select
                value={targetPath}
                onChange={(e) => setTargetPath(e.target.value)}
                className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#141414] font-mono"
              >
                {data.targets.map((t) => (
                  <option key={t.path} value={t.path}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1 w-36">
              <span className="text-slate-500">Testdatei-Größe</span>
              <select
                value={sizeMb}
                onChange={(e) => setSizeMb(Number(e.target.value))}
                className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#141414] font-mono"
              >
                <option value={64}>64 MB (Schnell)</option>
                <option value={128}>128 MB (Standard)</option>
                <option value={256}>256 MB</option>
                <option value={512}>512 MB (Tiefe)</option>
              </select>
            </label>
            <button
              type="button"
              onClick={() => void runBench()}
              disabled={running}
              className="px-4 py-2 rounded-lg text-xs font-medium bg-[#0067C0] hover:bg-[#0057a3] disabled:opacity-60 text-white inline-flex items-center gap-1.5"
            >
              <Play className="w-3.5 h-3.5" />
              {running ? 'Benchmark läuft…' : 'Benchmark starten'}
            </button>
          </div>

          {data.history.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-white/[0.1] text-left text-[11px] font-mono uppercase text-slate-500">
                    <th className="py-2 pr-3">Ziel</th>
                    <th className="py-2 pr-3">Seq. Lesen</th>
                    <th className="py-2 pr-3">Seq. Schreiben</th>
                    <th className="py-2 pr-3">4K Read IOPS</th>
                    <th className="py-2 pr-3">4K Write IOPS</th>
                    <th className="py-2">Ø Latenz</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06] font-mono tabular-nums">
                  {data.history.map((h) => (
                    <tr key={h.id}>
                      <td className="py-2 pr-3 text-slate-900 dark:text-slate-100">
                        {h.targetPath}{' '}
                        <span className="text-[10px] text-slate-500">
                          · {h.engine} · {h.sizeMb}M
                        </span>
                      </td>
                      <td className="py-2 pr-3 text-emerald-600 dark:text-emerald-400 font-semibold">
                        {h.seqReadMb} MB/s
                      </td>
                      <td className="py-2 pr-3 text-[#0067C0] dark:text-[#4CC2FF] font-semibold">
                        {h.seqWriteMb} MB/s
                      </td>
                      <td className="py-2 pr-3">{h.rand4kReadIops.toLocaleString('de-DE')}</td>
                      <td className="py-2 pr-3">{h.rand4kWriteIops.toLocaleString('de-DE')}</td>
                      <td className="py-2 text-slate-500">{h.avgLatencyMs} ms</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
