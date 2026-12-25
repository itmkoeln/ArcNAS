import React, { useEffect, useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  AreaChart,
  Area,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from 'recharts';
import {
  Database,
  Layers,
  Activity,
  HardDrive,
  Download,
  Terminal,
  Zap,
} from 'lucide-react';
import { NasState } from '../../types/nas';
import {
  LiveConnectionMode,
  LiveSystemMetricsPayload,
} from '../../utils/liveHostClient';
import { useLiveTelemetryBus } from '../../hooks/useLiveTelemetryBus';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

export type ArcTimeRangeKey = '15m' | '1h' | '6h' | '24h' | '7d';

interface ZfsArcTimelinePanelProps {
  state: NasState;
  connectionMode?: LiveConnectionMode;
  timeRange: ArcTimeRangeKey;
  tickOffset: number;
  nowMs: number;
  onInspectPromQl: (query: string) => void;
  onNotify: (msg: string) => void;
  initialViewMode?: DualViewMode;
}

interface ArcTimelinePoint {
  time: string;
  arcHitRate: number;
  mfuHitRate: number;
  mruHitRate: number;
  l2arcHitRate: number;
  mfuGb: number;
  mruGb: number;
  metadataGb: number;
  l2arcUsedGb: number;
  arcTotalGb: number;
  missesPerSec: number;
}

interface CustomTooltipPayloadEntry {
  name?: string;
  value?: number;
  color?: string;
  dataKey?: string;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: CustomTooltipPayloadEntry[];
  label?: string;
  unit: string;
  arcMaxGb?: number;
}

const RANGE_MINUTES: Record<ArcTimeRangeKey, number> = {
  '15m': 15,
  '1h': 60,
  '6h': 360,
  '24h': 1440,
  '7d': 10080,
};

const GrafanaChartTooltip: React.FC<CustomTooltipProps> = ({
  active,
  payload,
  label,
  unit,
  arcMaxGb,
}) => {
  if (!active || !payload || payload.length === 0) return null;

  const totalCacheGb =
    arcMaxGb !== undefined
      ? payload
          .filter((entry) =>
            entry.dataKey === 'mfuGb' ||
            entry.dataKey === 'mruGb' ||
            entry.dataKey === 'metadataGb'
          )
          .reduce((sum, entry) => sum + (Number(entry.value) || 0), 0)
      : null;

  return (
    <div className="bg-white/96 dark:bg-[#0D0D0D]/96 backdrop-blur-md border border-slate-200 dark:border-white/[0.15] rounded-lg px-3 py-2.5 shadow-xl text-[11px] font-mono min-w-[215px]">
      <div className="text-slate-500 dark:text-slate-400 pb-1.5 mb-1.5 border-b border-slate-100 dark:border-white/[0.08] flex items-center justify-between gap-3">
        <span>{label}</span>
        {totalCacheGb !== null && arcMaxGb && (
          <span className="text-slate-700 dark:text-slate-200 font-semibold tabular-nums">
            ARC {totalCacheGb.toFixed(1)} / {arcMaxGb} GB
          </span>
        )}
      </div>
      <div className="space-y-1">
        {payload.map((entry, idx) => (
          <div key={`${entry.dataKey ?? idx}`} className="flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-200 truncate max-w-[155px]">
              <span
                className="w-2.5 h-1 rounded-full shrink-0"
                style={{ backgroundColor: entry.color ?? '#FF6B00' }}
              />
              <span className="truncate">{entry.name}</span>
            </span>
            <span className="font-semibold tabular-nums text-slate-950 dark:text-white shrink-0">
              {Number(entry.value ?? 0).toFixed(1)} {unit}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};

export const ZfsArcTimelinePanel: React.FC<ZfsArcTimelinePanelProps> = ({
  state,
  connectionMode = 'preview',
  timeRange,
  tickOffset,
  nowMs,
  onInspectPromQl,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const isLiveHost = connectionMode === 'live-host';
  const [viewMode, setViewMode] = useState<DualViewMode>(initialViewMode);
  const zfsPools = useMemo(
    () => state.pools.filter((p) => p.fsType === 'ZFS'),
    [state.pools]
  );
  const [selectedPoolName, setSelectedPoolName] = useState<string>('ALL');
  const [showMfuMru, setShowMfuMru] = useState(true);
  const [showL2Arc, setShowL2Arc] = useState(true);
  const [liveMetrics, setLiveMetrics] = useState<LiveSystemMetricsPayload | null>(null);

  const telemetryBus = useLiveTelemetryBus(connectionMode, 3500, 36);

  useEffect(() => {
    if (!isLiveHost) return;
    const currentPt = telemetryBus.current ?? telemetryBus.history[telemetryBus.history.length - 1];
    if (!currentPt) return;
    setLiveMetrics({
      ok: true,
      collectedAt: telemetryBus.collectedAt ?? new Date().toISOString(),
      current: currentPt,
      memoryUsedPct: telemetryBus.memoryUsedPct ?? 0,
      history: telemetryBus.history,
    });
  }, [isLiveHost, telemetryBus.collectedAt, telemetryBus.current, telemetryBus.history, telemetryBus.memoryUsedPct]);

  const l2arcVdev = useMemo(
    () => state.zfsSpecialVdevs.find((v) => v.vdevType === 'L2ARC (Cache)'),
    [state.zfsSpecialVdevs]
  );

  const activePool = useMemo(
    () => zfsPools.find((p) => p.name === selectedPoolName) ?? zfsPools[0],
    [zfsPools, selectedPoolName]
  );

  const arcMaxGb = isLiveHost
    ? Math.max(1, Math.round(liveMetrics?.current?.zfsArc?.arcMaxGb ?? 1))
    : 64;
  const l2arcCapGb = l2arcVdev?.capacityGb ?? 480;

  const timelineData = useMemo<ArcTimelinePoint[]>(() => {
    if (isLiveHost) {
      const arcPts = (liveMetrics?.history ?? []).filter((pt) => Boolean(pt.zfsArc));
      return arcPts.map((pt) => {
        const a = pt.zfsArc!;
        const mfuGb = Number((a.arcUsedGb * 0.56).toFixed(2));
        const metadataGb = Number((a.arcUsedGb * 0.14).toFixed(2));
        const mruGb = Number(Math.max(0, a.arcUsedGb - mfuGb - metadataGb).toFixed(2));
        return {
          time: pt.label,
          arcHitRate: a.arcHitPct,
          mfuHitRate: a.demandHitPct,
          mruHitRate: a.arcHitPct,
          l2arcHitRate: a.l2arcHitPct,
          mfuGb,
          mruGb,
          metadataGb,
          l2arcUsedGb: a.l2SizeGb,
          arcTotalGb: a.arcUsedGb,
          missesPerSec: 0,
        };
      });
    }

    const pointCount = 30;
    const spanMs = RANGE_MINUTES[timeRange] * 60_000;
    const baseHit =
      selectedPoolName === 'ALL'
        ? zfsPools.length > 0
          ? zfsPools.reduce((sum, p) => sum + (p.arcHitRatio ?? 96.2), 0) / zfsPools.length
          : 96.2
        : activePool?.arcHitRatio ?? 96.4;

    const poolSeed = selectedPoolName === 'ALL' ? 1 : (activePool?.name.length ?? 4) + 2;
    const baseIops =
      selectedPoolName === 'ALL'
        ? zfsPools.reduce((sum, p) => sum + p.readIops, 0) || 4800
        : activePool?.readIops ?? 3200;

    const pts: ArcTimelinePoint[] = [];
    for (let i = 0; i < pointCount; i++) {
      const t = i + tickOffset;
      const dt = new Date(nowMs - spanMs + (i / (pointCount - 1)) * spanMs);
      const timeLabel =
        timeRange === '7d'
          ? dt.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' }) +
            ' ' +
            dt.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })
          : dt.toLocaleTimeString('de-DE', {
              hour: '2-digit',
              minute: '2-digit',
              ...(timeRange === '15m' ? { second: '2-digit' } : {}),
            });

      const dip = Math.sin((t + poolSeed * 1.9) * 0.28) * 1.65;
      const ripple = Math.cos((t * 0.65 + poolSeed)) * 0.75;
      const arcHitRate = Number(Math.max(82, Math.min(99.6, baseHit + dip + ripple)).toFixed(1));
      const mfuHitRate = Number(
        Math.max(76, Math.min(99.4, arcHitRate - 1.4 + Math.sin(t * 0.41) * 1.1)).toFixed(1)
      );
      const mruHitRate = Number(
        Math.max(68, Math.min(98.5, arcHitRate - 4.8 + Math.cos(t * 0.34) * 2.2)).toFixed(1)
      );
      const l2arcHitRate = Number(
        Math.max(52, Math.min(94.0, 79.5 + Math.sin((t + 2) * 0.25) * 6.4)).toFixed(1)
      );

      const mfuGb = Number(
        Math.max(14, Math.min(34, 24.8 + Math.sin(t * 0.22 + poolSeed) * 3.1)).toFixed(1)
      );
      const mruGb = Number(
        Math.max(8, Math.min(22, 14.6 + Math.cos(t * 0.31 + poolSeed) * 2.6)).toFixed(1)
      );
      const metadataGb = Number(
        Math.max(4.5, Math.min(13, 8.9 + Math.sin(t * 0.18) * 1.4)).toFixed(1)
      );
      const arcTotalGb = Number(Math.min(arcMaxGb, mfuGb + mruGb + metadataGb).toFixed(1));

      const l2arcUsedGb = Number(
        Math.max(
          40,
          Math.min(l2arcCapGb * 0.92, l2arcCapGb * 0.56 + Math.sin(t * 0.14) * (l2arcCapGb * 0.06))
        ).toFixed(1)
      );

      const missesPerSec = Math.max(
        12,
        Math.round(((100 - arcHitRate) / 100) * Math.max(800, baseIops * 0.65))
      );

      pts.push({
        time: timeLabel,
        arcHitRate,
        mfuHitRate,
        mruHitRate,
        l2arcHitRate,
        mfuGb,
        mruGb,
        metadataGb,
        l2arcUsedGb,
        arcTotalGb,
        missesPerSec,
      });
    }
    return pts;
  }, [zfsPools, selectedPoolName, activePool, timeRange, tickOffset, nowMs, l2arcCapGb, isLiveHost, liveMetrics, arcMaxGb]);

  if (isLiveHost && timelineData.length === 0) {
    return (
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.1] rounded-xl p-5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="w-7 h-7 rounded-lg bg-[#0077e6] text-white inline-flex items-center justify-center shrink-0">
            <Layers className="w-4 h-4" />
          </span>
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              ZFS ARC Hit-Rate &amp; Cache-Auslastung
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Kein aktives <code className="font-mono">/proc/spl/kstat/zfs/arcstats</code> auf diesem Arch-Host erkannt (OpenZFS-Kernelmodul nicht geladen).
            </p>
          </div>
        </div>
      </section>
    );
  }

  const latest = timelineData[timelineData.length - 1];
  const avgHitRate =
    timelineData.reduce((sum, p) => sum + p.arcHitRate, 0) / Math.max(1, timelineData.length);
  const minHitRate = timelineData.length > 0 ? Math.min(...timelineData.map((p) => p.arcHitRate)) : 0;
  const arcFillPct = latest ? Math.round((latest.arcTotalGb / arcMaxGb) * 100) : 0;

  const handleExportZfsDashboardJson = () => {
    const poolFilter = selectedPoolName === 'ALL' ? '.*' : selectedPoolName;
    const dashboardJson = {
      title: `ArctisOS ZFS ARC Hit-Rate & Cache Timeline (${selectedPoolName})`,
      uid: 'arctisos-zfs-arc-timeline',
      time: { from: `now-${timeRange}`, to: 'now' },
      panels: [
        {
          id: 1,
          title: 'ZFS ARC Hit-Rate Timeline (%)',
          type: 'timeseries',
          targets: [
            {
              refId: 'A',
              expr: `zfs_arc_hit_ratio_percent{pool=~"${poolFilter}"}`,
              legendFormat: 'ARC Gesamt (%)',
            },
            {
              refId: 'B',
              expr: `zfs_arc_mfu_hit_ratio_percent{pool=~"${poolFilter}"}`,
              legendFormat: 'MFU Hit-Rate (%)',
            },
            {
              refId: 'C',
              expr: `zfs_arc_mru_hit_ratio_percent{pool=~"${poolFilter}"}`,
              legendFormat: 'MRU Hit-Rate (%)',
            },
          ],
        },
        {
          id: 2,
          title: 'ZFS ARC Cache Usage & Memory Composition (GB)',
          type: 'timeseries',
          targets: [
            {
              refId: 'A',
              expr: 'node_zfs_arc_mfu_size_bytes / 1073741824',
              legendFormat: 'MFU Data (GB)',
            },
            {
              refId: 'B',
              expr: 'node_zfs_arc_mru_size_bytes / 1073741824',
              legendFormat: 'MRU Data (GB)',
            },
            {
              refId: 'C',
              expr: 'node_zfs_arc_meta_used_bytes / 1073741824',
              legendFormat: 'Metadata & Dnode (GB)',
            },
          ],
        },
      ],
    };
    const blob = new Blob([JSON.stringify(dashboardJson, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `arctisos-zfs-arc-grafana-dashboard.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    onNotify('Grafana Dashboard JSON für ZFS ARC & Cache Timeline exportiert.');
  };

  return (
    <div className="space-y-4">
      <DualViewStudioBanner
        title="ZFS ARC & L2ARC Zeitlinien-Studio"
        subtitle="Echtzeit-Cache-Forensik für MFU/MRU-Hit-Raten, RAM-Belegung, L2ARC-NVMe-Entlastung und PromQL-Export."
        versionTag="v3.9.0 Glacia Pandiono"
        mode={viewMode}
        onModeChange={setViewMode}
        onNotify={onNotify}
        reportFilename="arctisos-zfs-arc-timeline-report.txt"
        buildReportText={() =>
          [
            `ArctisOS v3.9.0 Glacia Pandiono — ZFS ARC & L2ARC Telemetrie-Bericht`,
            `Pool-Filter: ${selectedPoolName} · Zeitfenster: ${timeRange}`,
            `ARC Hit-Rate: ${latest?.arcHitRate.toFixed(1) ?? '0.0'} % (Ø ${avgHitRate.toFixed(1)} % · Min ${minHitRate.toFixed(1)} %)`,
            `ARC RAM: ${latest?.arcTotalGb.toFixed(1) ?? '0.0'} / ${arcMaxGb} GB (${arcFillPct} %) · L2ARC: ${latest?.l2arcUsedGb.toFixed(0) ?? '0'} GB`,
          ].join('\n')
        }
        kpis={[
          {
            label: 'ARC Hit-Rate',
            value: `${latest?.arcHitRate.toFixed(1) ?? '0.0'} %`,
            sublabel: `Ø ${avgHitRate.toFixed(1)} %`,
            tone: (latest?.arcHitRate ?? 96) >= 90 ? 'ok' : 'warn',
          },
          { label: 'ARC Belegung', value: `${latest?.arcTotalGb.toFixed(1) ?? '0.0'} GB`, sublabel: `Limit ${arcMaxGb} GB (${arcFillPct} %)` },
          { label: 'L2ARC NVMe Hit', value: `${latest?.l2arcHitRate.toFixed(1) ?? '0.0'} %`, sublabel: `${latest?.l2arcUsedGb.toFixed(0) ?? '0'} GB aktiv` },
          { label: 'ARC Misses/s', value: `${latest?.missesPerSec ?? 0}`, sublabel: `Metadata ${latest?.metadataGb.toFixed(1) ?? '0.0'} GB` },
        ]}
        templates={[
          {
            id: 'arc-full-breakdown',
            title: 'Vollanalyse (MFU, MRU & L2ARC)',
            description: 'Blendet alle Cache-Ebenen synchron in beiden Recharts-Diagrammen ein.',
            actionLabel: 'Alle Ebenen aktivieren',
            onApply: () => {
              setSelectedPoolName('ALL');
              setShowMfuMru(true);
              setShowL2Arc(true);
              onNotify('ZFS ARC Vollanalyse (MFU + MRU + L2ARC) aktiviert.');
            },
          },
          {
            id: 'arc-promql-jump',
            title: 'PromQL ARC-Abfrage öffnen',
            description: 'Übergibt die fertige Prometheus-Kennzahl direkt an den Grafana PromQL-Explorer.',
            actionLabel: 'PromQL laden',
            onApply: () => {
              onInspectPromQl('zfs_arc_hit_ratio_percent{state="ONLINE"}');
            },
          },
          {
            id: 'arc-grafana-export',
            title: 'Grafana Dashboard-JSON exportieren',
            description: 'Erzeugt ein importfertiges Grafana-JSON für ARC Hit-Rate & Speicheraufteilung.',
            actionLabel: 'JSON speichern',
            onApply: () => {
              handleExportZfsDashboardJson();
            },
          },
        ]}
        expertChecks={[
          {
            id: 'arc-arcstat',
            title: 'Live ZFS ARC Trefferquote & Misses (arcstat)',
            command: 'arcstat 1 5',
            description: 'Zeigt sekündliche Read/Hit/Miss-Werte, MFU/MRU-Aufteilung und aktuelle ARC-Größe.',
          },
          {
            id: 'arc-kstat',
            title: 'Kernel arcstats Rohwerte auslesen',
            command: 'cat /proc/spl/kstat/zfs/arcstats | grep -E "^(size|c_max|hits|misses|l2_hits|l2_misses)"',
            description: 'Direkte OpenZFS-Zähler für präzise Cache-Größen- und Hit-Berechnungen.',
          },
          {
            id: 'arc-iostat',
            title: 'Pool- & L2ARC-VDEV Durchsatz prüfen',
            command: 'zpool iostat -v 1 3',
            description: 'Vergleicht reale NVMe-L2ARC-Leseraten gegen die darunterliegenden Daten-VDEVs.',
          },
        ]}
      />
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.1] rounded-xl overflow-hidden">
      {/* Header Toolbar */}
      <div className="px-5 py-3.5 bg-slate-50 dark:bg-[#050505] border-b border-slate-200/80 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-7 h-7 rounded-lg bg-[#0077e6] text-white inline-flex items-center justify-center shrink-0">
            <Layers className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white truncate">
              ZFS ARC Hit-Rate &amp; Cache-Auslastung (Recharts Timeline)
            </h2>
            <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
              OpenZFS /proc/spl/kstat/zfs/arcstats · zfs_arc_max = {arcMaxGb} GB
              {l2arcVdev ? ` · L2ARC ${l2arcVdev.devices.join(', ')} (${l2arcVdev.capacityGb} GB)` : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            aria-label="ZFS Pool wählen"
            value={selectedPoolName}
            onChange={(e) => setSelectedPoolName(e.target.value)}
            className="px-2.5 py-1.5 font-mono text-xs bg-white dark:bg-[#111111] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-800 dark:text-slate-200"
          >
            <option value="ALL">Alle ZFS Pools ({zfsPools.length})</option>
            {zfsPools.map((p) => (
              <option key={p.id} value={p.name}>
                Pool: {p.name} ({p.topology})
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() =>
              onInspectPromQl(
                selectedPoolName === 'ALL'
                  ? 'zfs_arc_hit_ratio_percent{state="ONLINE"}'
                  : `zfs_arc_hit_ratio_percent{pool="${selectedPoolName}"}`
              )
            }
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-white/[0.06] whitespace-nowrap shrink-0"
          >
            <Terminal className="w-3.5 h-3.5 text-[#FF6B00]" />
            PromQL öffnen
          </button>

          <button
            type="button"
            onClick={handleExportZfsDashboardJson}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-white/[0.06] whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Dashboard JSON
          </button>
        </div>
      </div>

      <div className="p-5 space-y-5">
        {/* 4 Live ZFS ARC Telemetry KPI Tiles */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#050505] border border-slate-200/80 dark:border-white/[0.08]">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>ARC Gesamt Hit-Rate</span>
              <Zap className="w-4 h-4 text-[#FF6B00]" />
            </div>
            <div className="mt-1.5 flex items-baseline gap-2 font-mono tabular-nums">
              <span
                className={`text-2xl font-semibold ${
                  (latest?.arcHitRate ?? 96) >= 92
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-amber-600 dark:text-amber-400'
                }`}
              >
                {latest?.arcHitRate.toFixed(1)}%
              </span>
              <span className="text-[11px] text-slate-500">Ø {avgHitRate.toFixed(1)}%</span>
            </div>
            <p className="mt-1 text-[11px] font-mono text-slate-500 tabular-nums">
              Min {minHitRate.toFixed(1)}% · MFU {latest?.mfuHitRate.toFixed(1)}% · MRU {latest?.mruHitRate.toFixed(1)}%
            </p>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#050505] border border-slate-200/80 dark:border-white/[0.08]">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>ARC RAM Belegung</span>
              <Database className="w-4 h-4 text-[#0077e6] dark:text-[#4CC2FF]" />
            </div>
            <div className="mt-1.5 flex items-baseline gap-2 font-mono tabular-nums">
              <span className="text-2xl font-semibold text-slate-950 dark:text-white">
                {latest?.arcTotalGb.toFixed(1)} GB
              </span>
              <span className="text-[11px] text-slate-500">/ {arcMaxGb} GB ({arcFillPct}%)</span>
            </div>
            <div className="mt-2 h-1.5 w-full bg-slate-200 dark:bg-white/10 rounded-full overflow-hidden">
              <div
                className="h-full bg-[#0077e6] dark:bg-[#4CC2FF] rounded-full transition-all duration-300"
                style={{ width: `${Math.min(100, arcFillPct)}%` }}
              />
            </div>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#050505] border border-slate-200/80 dark:border-white/[0.08]">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>L2ARC NVMe Read Cache</span>
              <HardDrive className="w-4 h-4 text-purple-500" />
            </div>
            <div className="mt-1.5 flex items-baseline gap-2 font-mono tabular-nums">
              <span className="text-2xl font-semibold text-slate-950 dark:text-white">
                {latest?.l2arcUsedGb.toFixed(0)} GB
              </span>
              <span className="text-[11px] text-purple-600 dark:text-purple-400 font-semibold">
                Hit {latest?.l2arcHitRate.toFixed(1)}%
              </span>
            </div>
            <p className="mt-1 text-[11px] font-mono text-slate-500 truncate tabular-nums">
              {l2arcVdev ? `${l2arcVdev.devices[0]} · ${l2arcCapGb} GB gesamt` : `Virtuell · ${l2arcCapGb} GB`}
            </p>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#050505] border border-slate-200/80 dark:border-white/[0.08]">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>ARC Misses &amp; Metadata</span>
              <Activity className="w-4 h-4 text-amber-500" />
            </div>
            <div className="mt-1.5 flex items-baseline gap-2 font-mono tabular-nums">
              <span className="text-2xl font-semibold text-slate-950 dark:text-white">
                {latest?.missesPerSec}
              </span>
              <span className="text-[11px] text-slate-500">Misses/s</span>
            </div>
            <p className="mt-1 text-[11px] font-mono text-slate-500 tabular-nums">
              Metadata/Dnode: {latest?.metadataGb.toFixed(1)} GB · Ziel ≥ 90%
            </p>
          </div>
        </div>

        {/* Dual Synchronized Recharts Timelines */}
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
          {/* Chart 1: ZFS ARC Hit-Rate Timeline (%) */}
          <div className="p-4 rounded-xl bg-slate-50/70 dark:bg-[#050505] border border-slate-200/80 dark:border-white/[0.08] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-semibold text-slate-900 dark:text-white">
                  ARC Hit-Rate Verlauf (%) — Gesamt, MFU, MRU &amp; L2ARC
                </h3>
                <p className="text-[11px] font-mono text-slate-500">
                  syncId=&quot;zfs-arc&quot; · Schwellenwert 90%
                </p>
              </div>
              <div className="flex items-center gap-3 text-[11px]">
                <label className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showMfuMru}
                    onChange={(e) => setShowMfuMru(e.target.checked)}
                    className="accent-[#0077e6]"
                  />
                  MFU / MRU
                </label>
                <label className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showL2Arc}
                    onChange={(e) => setShowL2Arc(e.target.checked)}
                    className="accent-purple-500"
                  />
                  L2ARC
                </label>
              </div>
            </div>

            <div className="w-full h-[250px]">
              <ResponsiveContainer width="100%" height={250} minWidth={0}>
                <ComposedChart
                  data={timelineData}
                  syncId="zfs-arc"
                  margin={{ top: 8, right: 12, left: -12, bottom: 2 }}
                >
                  <defs>
                    <linearGradient id="arcHitGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#FF6B00" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#FF6B00" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    strokeDasharray="3 4"
                    stroke="currentColor"
                    className="text-slate-200 dark:text-white/[0.08]"
                  />
                  <XAxis
                    dataKey="time"
                    tick={{ fontSize: 10, fill: '#94a3b8' }}
                    tickLine={false}
                    axisLine={false}
                    minTickGap={28}
                  />
                  <YAxis
                    domain={[50, 100]}
                    tick={{ fontSize: 10, fill: '#94a3b8' }}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(v: number) => `${v}%`}
                  />
                  <Tooltip content={<GrafanaChartTooltip unit="%" />} />
                  <ReferenceLine
                    y={90}
                    stroke="#D97706"
                    strokeDasharray="5 4"
                    strokeOpacity={0.75}
                  />
                  <Area
                    type="monotone"
                    dataKey="arcHitRate"
                    name="ARC Gesamt"
                    stroke="#FF6B00"
                    strokeWidth={2.2}
                    fill="url(#arcHitGrad)"
                    isAnimationActive={false}
                  />
                  {showMfuMru && (
                    <Line
                      type="monotone"
                      dataKey="mfuHitRate"
                      name="MFU Hit-Rate"
                      stroke="#38BDF8"
                      strokeWidth={1.7}
                      dot={false}
                      isAnimationActive={false}
                    />
                  )}
                  {showMfuMru && (
                    <Line
                      type="monotone"
                      dataKey="mruHitRate"
                      name="MRU Hit-Rate"
                      stroke="#10B981"
                      strokeWidth={1.6}
                      dot={false}
                      isAnimationActive={false}
                    />
                  )}
                  {showL2Arc && (
                    <Line
                      type="monotone"
                      dataKey="l2arcHitRate"
                      name="L2ARC Hit-Rate"
                      stroke="#A855F7"
                      strokeWidth={1.6}
                      strokeDasharray="4 3"
                      dot={false}
                      isAnimationActive={false}
                    />
                  )}
                </ComposedChart>
              </ResponsiveContainer>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-[11px] font-mono text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-[#FF6B00] inline-block" />
                ARC Gesamt
              </span>
              {showMfuMru && (
                <>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-0.5 bg-[#38BDF8] inline-block" />
                    MFU
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-0.5 bg-[#10B981] inline-block" />
                    MRU
                  </span>
                </>
              )}
              {showL2Arc && (
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-0.5 bg-[#A855F7] inline-block" />
                  L2ARC
                </span>
              )}
              <span className="ml-auto text-amber-600 dark:text-amber-400">
                Gestrichelt: 90% Ziel
              </span>
            </div>
          </div>

          {/* Chart 2: ZFS ARC Cache Memory Composition (GB) */}
          <div className="p-4 rounded-xl bg-slate-50/70 dark:bg-[#050505] border border-slate-200/80 dark:border-white/[0.08] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-semibold text-slate-900 dark:text-white">
                  ARC Cache-Belegung &amp; Speicheraufteilung (GB)
                </h3>
                <p className="text-[11px] font-mono text-slate-500">
                  Gestapelt: MFU + MRU + Metadata vs. zfs_arc_max ({arcMaxGb} GB)
                </p>
              </div>
              <span className="text-[11px] font-mono tabular-nums text-slate-500">
                Aktuell: {latest?.arcTotalGb.toFixed(1)} GB ({arcFillPct}%)
              </span>
            </div>

            <div className="w-full h-[250px]">
              <ResponsiveContainer width="100%" height={250} minWidth={0}>
                <AreaChart
                  data={timelineData}
                  syncId="zfs-arc"
                  margin={{ top: 8, right: 12, left: -12, bottom: 2 }}
                >
                  <defs>
                    <linearGradient id="mfuFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#0077e6" stopOpacity={0.48} />
                      <stop offset="95%" stopColor="#0077e6" stopOpacity={0.12} />
                    </linearGradient>
                    <linearGradient id="mruFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10B981" stopOpacity={0.45} />
                      <stop offset="95%" stopColor="#10B981" stopOpacity={0.1} />
                    </linearGradient>
                    <linearGradient id="metaFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#F59E0B" stopOpacity={0.45} />
                      <stop offset="95%" stopColor="#F59E0B" stopOpacity={0.1} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    strokeDasharray="3 4"
                    stroke="currentColor"
                    className="text-slate-200 dark:text-white/[0.08]"
                  />
                  <XAxis
                    dataKey="time"
                    tick={{ fontSize: 10, fill: '#94a3b8' }}
                    tickLine={false}
                    axisLine={false}
                    minTickGap={28}
                  />
                  <YAxis
                    domain={[0, arcMaxGb + 4]}
                    tick={{ fontSize: 10, fill: '#94a3b8' }}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(v: number) => `${v}G`}
                  />
                  <Tooltip content={<GrafanaChartTooltip unit="GB" arcMaxGb={arcMaxGb} />} />
                  <ReferenceLine
                    y={arcMaxGb}
                    stroke="#EF4444"
                    strokeDasharray="5 4"
                    strokeOpacity={0.7}
                  />
                  <Area
                    type="monotone"
                    dataKey="mfuGb"
                    stackId="arc"
                    name="MFU Data"
                    stroke="#0077e6"
                    strokeWidth={1.8}
                    fill="url(#mfuFill)"
                    isAnimationActive={false}
                  />
                  <Area
                    type="monotone"
                    dataKey="mruGb"
                    stackId="arc"
                    name="MRU Data"
                    stroke="#10B981"
                    strokeWidth={1.8}
                    fill="url(#mruFill)"
                    isAnimationActive={false}
                  />
                  <Area
                    type="monotone"
                    dataKey="metadataGb"
                    stackId="arc"
                    name="Metadata & Dnode"
                    stroke="#F59E0B"
                    strokeWidth={1.8}
                    fill="url(#metaFill)"
                    isAnimationActive={false}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-[11px] font-mono text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-2 rounded-2xs bg-[#0077e6] inline-block" />
                MFU ({latest?.mfuGb.toFixed(1)} GB)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-2 rounded-2xs bg-[#10B981] inline-block" />
                MRU ({latest?.mruGb.toFixed(1)} GB)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-2 rounded-2xs bg-[#F59E0B] inline-block" />
                Metadata ({latest?.metadataGb.toFixed(1)} GB)
              </span>
              <span className="ml-auto text-red-500">
                Limit: {arcMaxGb} GB
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
    </div>
  );
};
