import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  RefreshCw,
  Pause,
  Play,
  HardDrive,
  Gauge,
  AlertCircle,
  Cpu,
  Flame,
} from 'lucide-react';
import { DiskIoMetric, IoLatencyProfilerStatus } from '../../types/nas';
import { fetchLiveIoProfilerStatus } from '../../utils/liveHostClient';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface IoLatencyProfilerPanelProps {
  token: string | null;
  onNotify?: (msg: string) => void;
  initialViewMode?: DualViewMode;
}

const HEAT_STYLES: Record<
  DiskIoMetric['heatLevel'],
  { border: string; badge: string; bar: string; label: string }
> = {
  cool: {
    border: 'border-emerald-500/25 bg-emerald-500/[0.04]',
    badge: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
    bar: 'bg-emerald-500',
    label: 'Optimal',
  },
  warm: {
    border: 'border-sky-500/30 bg-sky-500/[0.05]',
    badge: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30',
    bar: 'bg-sky-500',
    label: 'Aktiv',
  },
  hot: {
    border: 'border-amber-500/35 bg-amber-500/[0.06]',
    badge: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
    bar: 'bg-amber-500',
    label: 'Hochlast',
  },
  critical: {
    border: 'border-rose-500/45 bg-rose-500/[0.08]',
    badge: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/35',
    bar: 'bg-rose-500',
    label: 'Engpass',
  },
};

export const IoLatencyProfilerPanel: React.FC<IoLatencyProfilerPanelProps> = ({
  token,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const [status, setStatus] = useState<IoLatencyProfilerStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [livePolling, setLivePolling] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadSnapshot = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchLiveIoProfilerStatus(token);
      setStatus(res);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'I/O-Profiler konnte nicht abgefragt werden.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadSnapshot();
  }, [loadSnapshot]);

  useEffect(() => {
    if (!livePolling) return undefined;
    const timer = window.setInterval(() => {
      void loadSnapshot();
    }, 2500);
    return () => window.clearInterval(timer);
  }, [livePolling, loadSnapshot]);

  const summary = status?.poolSummary;

  const hotDiskCount = (status?.disks || []).filter((d) => d.heatLevel === 'hot' || d.heatLevel === 'critical').length;

  return (
    <div className="space-y-5">
      <DualViewStudioBanner
        title="Echtzeit-I/O- & Latenz-Profiler Studio"
        subtitle="Blockgeräte-Heatmap aus /proc/diskstats, Warteschlangentiefe (QD), await-Latenz und Top-Prozess-I/O in Echtzeit."
        versionTag="v3.7.0 Polusa Alaudo"
        mode={studioMode}
        onModeChange={setStudioMode}
        onNotify={onNotify}
        reportFilename="arctis-io-latency-profile-report.txt"
        buildReportText={() =>
          [
            'ArctisOS NAS — I/O- & Latenz-Profiler Prüfbericht',
            `Gesamt Lesen: ${(summary?.totalReadMbSec ?? 0).toFixed(1)} MB/s · Gesamt Schreiben: ${(summary?.totalWriteMbSec ?? 0).toFixed(1)} MB/s`,
            `Gesamt-IOPS: ${summary?.totalIops ?? 0} · Max. await-Latenz: ${(summary?.maxAwaitMs ?? 0).toFixed(1)} ms`,
            `Überwachte Blockgeräte: ${status?.disks.length ?? 0} (${hotDiskCount} unter Hochlast/Engpass)`,
            ...(status?.disks || []).map(
              (d) => `- ${d.device}: await=${d.awaitMs.toFixed(1)}ms QD=${d.queueDepth} Util=${d.utilPct}% R=${d.readMbSec.toFixed(1)}MB/s W=${d.writeMbSec.toFixed(1)}MB/s`
            ),
          ].join('\n')
        }
        kpis={[
          {
            label: 'Durchsatz R / W',
            value: `${(summary?.totalReadMbSec ?? 0).toFixed(0)} / ${(summary?.totalWriteMbSec ?? 0).toFixed(0)} MB/s`,
            sublabel: `${summary?.totalIops ?? 0} IOPS`,
          },
          {
            label: 'Max. Latenz (await)',
            value: `${(summary?.maxAwaitMs ?? 0).toFixed(1)} ms`,
            sublabel: hotDiskCount > 0 ? `${hotDiskCount} Engpass-Disks` : 'Laufwerke entspannt',
            tone:
              (summary?.maxAwaitMs ?? 0) >= 35
                ? 'crit'
                : (summary?.maxAwaitMs ?? 0) >= 15
                ? 'warn'
                : 'ok',
          },
          {
            label: 'Blockgeräte',
            value: String(status?.disks.length ?? 0),
            sublabel: status?.tools.iostat ? 'iostat aktiv' : '/proc/diskstats',
          },
          {
            label: 'Live-Abtastung',
            value: livePolling ? 'Aktiv (2,5s)' : 'Pausiert',
            sublabel: `${status?.topProcesses.length ?? 0} I/O-Prozesse`,
            tone: livePolling ? 'ok' : 'default',
          },
        ]}
        templates={[
          {
            id: 'tpl-io-live',
            title: 'Live-Heatmap (2,5s) aktivieren',
            description: 'Aktiviert kontinuierliches Echtzeit-Profiling aller Blockgeräte und Top-Prozesse.',
            actionLabel: 'Live starten',
            onApply: () => {
              setLivePolling(true);
              void loadSnapshot();
              onNotify?.('Echtzeit-I/O-Profiling (2,5s-Intervall) aktiviert.');
            },
          },
          {
            id: 'tpl-io-freeze',
            title: 'Messpunkt einfrieren (Analyse)',
            description: 'Pausiert das Polling, um einen Latenz-Peak oder Top-I/O-Prozess in Ruhe auszuwerten.',
            actionLabel: 'Einfrieren',
            onApply: () => {
              setLivePolling(false);
              onNotify?.('I/O-Heatmap für Detailanalyse eingefroren.');
            },
          },
          {
            id: 'tpl-io-snapshot',
            title: 'Einzel-Snapshot sofort ziehen',
            description: 'Erfasst sofort einen frischen /proc/diskstats- und Prozess-I/O-Messpunkt.',
            actionLabel: 'Snapshot ziehen',
            onApply: () => void loadSnapshot(),
          },
        ]}
        expertChecks={[
          {
            id: 'chk-io-iostat',
            title: 'Erweiterte Blockgeräte-Latenzen (iostat)',
            description: 'Zeigt r_await, w_await, aqu-sz und %util über 3 Sekunden am Arch-Host.',
            command: 'iostat -xz 1 3',
          },
          {
            id: 'chk-io-iotop',
            title: 'Kumulierte Prozess-I/O-Verursacher (iotop)',
            description: 'Identifiziert Prozesse mit der höchsten realen Schreib-/Leselast.',
            command: 'sudo iotop -aoP -n 3',
          },
          {
            id: 'chk-io-zpool',
            title: 'ZFS VDEV- & Pool-IOPS live messen',
            description: 'Zeigt IOPS und Bandbreite pro physischem VDEV und Pool.',
            command: 'zpool iostat -v 1 3',
          },
        ]}
      />
      {/* Header */}
      <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-[#0067C0]/10 dark:bg-[#4CC2FF]/12 border border-[#0067C0]/20 dark:border-[#4CC2FF]/25 flex items-center justify-center text-[#0067C0] dark:text-[#4CC2FF]">
            <Activity className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              Echtzeit-I/O- &amp; Latenz-Profiler (Pool-Heatmap)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Live-Auswertung von <code className="font-mono">/proc/diskstats</code>, <code className="font-mono">iostat</code> und Prozess-I/O zur sofortigen Erkennung von Laufwerks-Engpässen.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setLivePolling((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border ${
              livePolling
                ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                : 'border-slate-200 dark:border-white/[0.12] text-slate-600 dark:text-slate-300'
            }`}
          >
            {livePolling ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {livePolling ? 'Live (2,5s)' : 'Pausiert'}
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadSnapshot()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Snapshot
          </button>
        </div>
      </div>

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Gesamt Lesen</div>
          <div className="text-xl font-bold font-mono tabular-nums text-[#0067C0] dark:text-[#4CC2FF] mt-1">
            {(summary?.totalReadMbSec ?? 0).toFixed(1)} MB/s
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Alle Blockgeräte</div>
        </div>
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Gesamt Schreiben</div>
          <div className="text-xl font-bold font-mono tabular-nums text-indigo-600 dark:text-indigo-400 mt-1">
            {(summary?.totalWriteMbSec ?? 0).toFixed(1)} MB/s
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Alle Blockgeräte</div>
        </div>
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Gesamt-IOPS</div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
            {(summary?.totalIops ?? 0).toLocaleString('de-DE')}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Read + Write Ops/s</div>
        </div>
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Max. Latenz (await)</div>
          <div
            className={`text-xl font-bold font-mono tabular-nums mt-1 ${
              (summary?.maxAwaitMs ?? 0) >= 35
                ? 'text-rose-600 dark:text-rose-400'
                : (summary?.maxAwaitMs ?? 0) >= 15
                ? 'text-amber-600 dark:text-amber-400'
                : 'text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {(summary?.maxAwaitMs ?? 0).toFixed(1)} ms
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            iostat {status?.tools.iostat ? 'aktiv' : 'Fallback'} · iotop {status?.tools.iotop ? 'aktiv' : '/proc'}
          </div>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Per-Disk Latency Heatmap */}
      <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Flame className="w-4 h-4 text-amber-500" />
            <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
              Laufwerks-Latenz-Heatmap
            </h4>
          </div>
          <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
            Letzte Messung: {status?.sampledAt ? new Date(status.sampledAt).toLocaleTimeString('de-DE') : '—'}
          </span>
        </div>

        {(status?.disks.length ?? 0) === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
            Keine physischen Blockgeräte in <code className="font-mono">/proc/diskstats</code> erkannt.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {status?.disks.map((disk) => {
              const style = HEAT_STYLES[disk.heatLevel];
              return (
                <div
                  key={disk.device}
                  className={`rounded-xl border p-4 space-y-3 transition-colors ${style.border}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <HardDrive className="w-4 h-4 text-slate-600 dark:text-slate-300 shrink-0" />
                      <span className="font-mono text-xs font-bold text-slate-900 dark:text-white truncate">
                        {disk.device.startsWith('/dev/') ? disk.device : `/dev/${disk.device}`}
                      </span>
                    </div>
                    <span className={`px-2 py-0.5 rounded text-[10.5px] font-semibold border ${style.badge}`}>
                      {style.label}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-center bg-white/70 dark:bg-black/30 rounded-lg p-2.5 border border-slate-200/60 dark:border-white/[0.06]">
                    <div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">Latenz</div>
                      <div className="font-mono text-xs font-bold tabular-nums text-slate-900 dark:text-white">
                        {disk.awaitMs.toFixed(1)} ms
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">Queue</div>
                      <div className="font-mono text-xs font-bold tabular-nums text-slate-900 dark:text-white">
                        QD {disk.queueDepth}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">Auslastung</div>
                      <div className="font-mono text-xs font-bold tabular-nums text-slate-900 dark:text-white">
                        {disk.utilPct}%
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-white/[0.08] overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${style.bar}`}
                        style={{ width: `${Math.min(100, Math.max(2, disk.utilPct))}%` }}
                      />
                    </div>
                    <div className="flex justify-between text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      <span>R: {disk.readMbSec.toFixed(1)} MB/s ({disk.readIops} IOPS)</span>
                      <span>W: {disk.writeMbSec.toFixed(1)} MB/s ({disk.writeIops} IOPS)</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Top I/O Processes */}
      <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Cpu className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
            <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
              Top-I/O-Prozesse (iotop / <code className="font-mono text-xs">/proc/&lt;pid&gt;/io</code>)
            </h4>
          </div>
          <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
            <Gauge className="w-3.5 h-3.5" /> Kumulierte Prozess-I/O
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-[#11141B] text-[11px] text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-white/[0.08]">
              <tr>
                <th className="px-4 py-2.5 font-semibold">PID</th>
                <th className="px-4 py-2.5 font-semibold">Prozess</th>
                <th className="px-4 py-2.5 font-semibold">Benutzer</th>
                <th className="px-4 py-2.5 font-semibold text-right">Gelesen (MB)</th>
                <th className="px-4 py-2.5 font-semibold text-right">Geschrieben (MB)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
              {(status?.topProcesses.length ?? 0) === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-slate-500 dark:text-slate-400">
                    Keine aktiven I/O-Prozesse mit lesbaren Prozess-Statistiken gefunden.
                  </td>
                </tr>
              ) : (
                status?.topProcesses.map((proc) => (
                  <tr key={proc.pid} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02]">
                    <td className="px-4 py-2.5 font-mono tabular-nums text-slate-600 dark:text-slate-400">
                      {proc.pid}
                    </td>
                    <td className="px-4 py-2.5 font-mono font-semibold text-slate-900 dark:text-white">
                      {proc.comm}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">{proc.user}</td>
                    <td className="px-4 py-2.5 font-mono tabular-nums text-right text-[#0067C0] dark:text-[#4CC2FF]">
                      {proc.readMb.toFixed(1)}
                    </td>
                    <td className="px-4 py-2.5 font-mono tabular-nums text-right text-indigo-600 dark:text-indigo-400">
                      {proc.writeMb.toFixed(1)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
