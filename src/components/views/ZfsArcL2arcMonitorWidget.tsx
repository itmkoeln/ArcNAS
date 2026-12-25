import React, { useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  Cpu,
  Gauge,
  HardDrive,
  Pause,
  Play,
  SlidersHorizontal,
  Zap,
} from 'lucide-react';
import { NasState } from '../../types/nas';
import {
  executeHostAction,
  LiveConnectionMode,
  LiveSystemMetricsPayload,
} from '../../utils/liveHostClient';
import { useLiveTelemetryBus } from '../../hooks/useLiveTelemetryBus';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface ZfsArcL2arcMonitorWidgetProps {
  state: NasState;
  connectionMode?: LiveConnectionMode;
  adminToken?: string | null;
  onRequireAuth?: () => void;
  onOpenAddVdev: (poolName: string) => void;
  onNotify: (msg: string) => void;
  initialViewMode?: DualViewMode;
}

type WindowRange = '1m' | '15m' | '1h';

interface TelemetryPoint {
  time: string;
  arcHitPct: number;
  l2arcHitPct: number;
  demandHitPct: number;
  mruGb: number;
  mfuGb: number;
  metaGb: number;
  arcTotalGb: number;
  pressurePct: number;
  evictionsPerSec: number;
  l2arcFeedMbs: number;
}

const TOTAL_HOST_RAM_GB = 64;

function buildInitialSeries(
  baseArcHit: number,
  arcMaxGb: number,
  hasL2arc: boolean,
  range: WindowRange
): TelemetryPoint[] {
  const count = 24;
  const stepSec = range === '1m' ? 3 : range === '15m' ? 38 : 150;
  const now = Date.now();
  const points: TelemetryPoint[] = [];

  for (let i = count - 1; i >= 0; i--) {
    const idx = count - 1 - i;
    const ts = new Date(now - i * stepSec * 1000);
    const label = ts.toLocaleTimeString('de-DE', {
      hour: '2-digit',
      minute: '2-digit',
      second: range === '1m' ? '2-digit' : undefined,
    });

    const wave1 = Math.sin(idx * 0.45);
    const wave2 = Math.cos(idx * 0.32 + 1.1);
    const burst = idx % 7 === 5 ? 1 : 0;

    const arcHitPct = Number(
      Math.min(99.6, Math.max(84, baseArcHit + wave1 * 1.15 - burst * 1.6)).toFixed(1)
    );
    const demandHitPct = Number(Math.min(99.8, arcHitPct + 1.1 + wave2 * 0.4).toFixed(1));
    const l2arcHitPct = hasL2arc
      ? Number(Math.min(68, Math.max(18, 34.5 + wave2 * 5.2 + burst * 6.4)).toFixed(1))
      : 0;

    const fillFactor = Math.min(0.97, 0.78 + wave1 * 0.08 + burst * 0.09);
    const arcTotalGb = Number((arcMaxGb * fillFactor).toFixed(2));
    const mfuGb = Number((arcTotalGb * (0.56 + wave2 * 0.03)).toFixed(2));
    const metaGb = Number((arcTotalGb * 0.14).toFixed(2));
    const mruGb = Number(Math.max(1.2, arcTotalGb - mfuGb - metaGb).toFixed(2));

    const ratioToHost = (arcTotalGb + 11.5) / TOTAL_HOST_RAM_GB;
    const pressurePct = Math.min(
      96,
      Math.max(
        12,
        Math.round(ratioToHost * 62 + (fillFactor > 0.9 ? 22 : 6) + burst * 14 + wave1 * 7)
      )
    );
    const evictionsPerSec = Math.max(
      12,
      Math.round((pressurePct * 4.8 + burst * 180) * (arcMaxGb < 32 ? 1.45 : 1))
    );
    const l2arcFeedMbs = hasL2arc
      ? Number(Math.max(4, 24 + pressurePct * 0.42 + burst * 19 + wave2 * 6).toFixed(1))
      : 0;

    points.push({
      time: label,
      arcHitPct,
      l2arcHitPct,
      demandHitPct,
      mruGb,
      mfuGb,
      metaGb,
      arcTotalGb,
      pressurePct,
      evictionsPerSec,
      l2arcFeedMbs,
    });
  }

  return points;
}

export const ZfsArcL2arcMonitorWidget: React.FC<ZfsArcL2arcMonitorWidgetProps> = ({
  state,
  connectionMode = 'preview',
  adminToken = null,
  onRequireAuth,
  onOpenAddVdev,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const isLiveHost = connectionMode === 'live-host';
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const zfsPools = useMemo(
    () => state.pools.filter((p) => p.fsType === 'ZFS'),
    [state.pools]
  );

  const [selectedPoolId, setSelectedPoolId] = useState<string>(zfsPools[0]?.id ?? '');
  const [range, setRange] = useState<WindowRange>('1m');
  const [live, setLive] = useState(true);
  const [showTuning, setShowTuning] = useState(false);
  const [tuningBusy, setTuningBusy] = useState(false);

  // OpenZFS tunable parameters
  const [arcMaxGb, setArcMaxGb] = useState<number>(48);
  const [l2arcWriteMaxMbs, setL2arcWriteMaxMbs] = useState<number>(64);
  const [l2arcNoPrefetch, setL2arcNoPrefetch] = useState<boolean>(true);
  const [tick, setTick] = useState(0);
  const [liveMetrics, setLiveMetrics] = useState<LiveSystemMetricsPayload | null>(null);

  const activeZfsPool =
    zfsPools.find((p) => p.id === selectedPoolId) ?? zfsPools[0];

  const l2arcVdev = useMemo(() => {
    if (!activeZfsPool) return undefined;
    return state.zfsSpecialVdevs.find(
      (v) => v.poolName === activeZfsPool.name && v.vdevType === 'L2ARC (Cache)'
    );
  }, [state.zfsSpecialVdevs, activeZfsPool]);

  const baseArcHit = activeZfsPool?.arcHitRatio ?? 96.4;
  const hasL2arc = Boolean(l2arcVdev) || Boolean(liveMetrics?.current?.zfsArc && liveMetrics.current.zfsArc.l2SizeGb > 0);

  const [series, setSeries] = useState<TelemetryPoint[]>(() =>
    isLiveHost ? [] : buildInitialSeries(baseArcHit, arcMaxGb, hasL2arc, range)
  );

  useEffect(() => {
    if (isLiveHost) return;
    setSeries(buildInitialSeries(baseArcHit, arcMaxGb, hasL2arc, range));
  }, [baseArcHit, arcMaxGb, hasL2arc, range, isLiveHost]);

  const telemetryBus = useLiveTelemetryBus(live && isLiveHost ? 'live-host' : 'preview', 3500, 36);

  useEffect(() => {
    if (!live) return;
    if (isLiveHost) {
      const currentPt = telemetryBus.current ?? telemetryBus.history[telemetryBus.history.length - 1];
      if (!currentPt) return;
      const payload: LiveSystemMetricsPayload = {
        ok: true,
        collectedAt: telemetryBus.collectedAt ?? new Date().toISOString(),
        current: currentPt,
        memoryUsedPct: telemetryBus.memoryUsedPct ?? 0,
        history: telemetryBus.history,
      };
      setLiveMetrics(payload);
      const arcPts = telemetryBus.history.filter((pt) => Boolean(pt.zfsArc));
      if (arcPts.length > 0) {
        const latestArc = arcPts[arcPts.length - 1].zfsArc!;
        if (latestArc.arcMaxGb > 0) {
          setArcMaxGb(Math.max(1, Math.round(latestArc.arcMaxGb)));
        }
        setSeries(
          arcPts.map((pt) => {
            const a = pt.zfsArc!;
            const arcTotalGb = a.arcUsedGb;
            const mfuGb = Number((arcTotalGb * 0.56).toFixed(2));
            const metaGb = Number((arcTotalGb * 0.14).toFixed(2));
            const mruGb = Number(Math.max(0, arcTotalGb - mfuGb - metaGb).toFixed(2));
            return {
              time: pt.label,
              arcHitPct: a.arcHitPct,
              l2arcHitPct: a.l2arcHitPct,
              demandHitPct: a.demandHitPct,
              mruGb,
              mfuGb,
              metaGb,
              arcTotalGb,
              pressurePct: payload.memoryUsedPct,
              evictionsPerSec: 0,
              l2arcFeedMbs: 0,
            };
          })
        );
      } else {
        setSeries([]);
      }
      return;
    }

    const intervalMs = range === '1m' ? 2200 : 3200;
    const id = window.setInterval(() => {
      setTick((t) => t + 1);
      setSeries((prev) => {
        const last = prev[prev.length - 1];
        const nextIdx = prev.length + Math.floor(Date.now() / 1000);
        const wave1 = Math.sin(nextIdx * 0.52);
        const wave2 = Math.cos(nextIdx * 0.37);
        const spike = nextIdx % 9 === 0 ? 1 : 0;

        const nowLabel = new Date().toLocaleTimeString('de-DE', {
          hour: '2-digit',
          minute: '2-digit',
          second: range === '1m' ? '2-digit' : undefined,
        });

        const arcHitPct = Number(
          Math.min(
            99.7,
            Math.max(83.5, baseArcHit + wave1 * 1.2 - spike * 1.8 + (arcMaxGb >= 48 ? 0.3 : -1.1))
          ).toFixed(1)
        );
        const demandHitPct = Number(Math.min(99.9, arcHitPct + 1.0 + wave2 * 0.35).toFixed(1));
        const l2arcHitPct = hasL2arc
          ? Number(
              Math.min(
                72,
                Math.max(16, (last?.l2arcHitPct ?? 34) * 0.55 + (35 + wave2 * 6 + spike * 8) * 0.45)
              ).toFixed(1)
            )
          : 0;

        const fillFactor = Math.min(0.98, 0.79 + wave1 * 0.08 + spike * 0.1);
        const arcTotalGb = Number((arcMaxGb * fillFactor).toFixed(2));
        const mfuGb = Number((arcTotalGb * (0.56 + wave2 * 0.03)).toFixed(2));
        const metaGb = Number((arcTotalGb * 0.14).toFixed(2));
        const mruGb = Number(Math.max(1.2, arcTotalGb - mfuGb - metaGb).toFixed(2));

        const ratioToHost = (arcTotalGb + 11.5) / TOTAL_HOST_RAM_GB;
        const pressurePct = Math.min(
          97,
          Math.max(
            12,
            Math.round(ratioToHost * 62 + (fillFactor > 0.9 ? 22 : 6) + spike * 15 + wave1 * 7)
          )
        );
        const evictionsPerSec = Math.max(
          10,
          Math.round((pressurePct * 4.9 + spike * 195) * (arcMaxGb < 32 ? 1.45 : 1))
        );
        const l2arcFeedMbs = hasL2arc
          ? Number(
              Math.min(
                l2arcWriteMaxMbs,
                Math.max(4, 22 + pressurePct * 0.45 + spike * 20 + wave2 * 5)
              ).toFixed(1)
            )
          : 0;

        const nextPoint: TelemetryPoint = {
          time: nowLabel,
          arcHitPct,
          l2arcHitPct,
          demandHitPct,
          mruGb,
          mfuGb,
          metaGb,
          arcTotalGb,
          pressurePct,
          evictionsPerSec,
          l2arcFeedMbs,
        };

        return [...prev.slice(1), nextPoint];
      });
    }, intervalMs);

    return () => window.clearInterval(id);
  }, [live, range, baseArcHit, arcMaxGb, hasL2arc, l2arcWriteMaxMbs, isLiveHost, telemetryBus.collectedAt, telemetryBus.current, telemetryBus.history, telemetryBus.memoryUsedPct]);

  if (!activeZfsPool) {
    return null;
  }

  if (isLiveHost && series.length === 0) {
    return (
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 flex items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <Gauge className="w-4 h-4 mt-0.5 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
              ZFS ARC Hit-Ratio &amp; L2ARC Monitor
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Auf diesem Host liefert <code className="font-mono">/proc/spl/kstat/zfs/arcstats</code> aktuell keine Live-Daten (ZFS-Kernelmodul nicht geladen oder noch kein Messpunkt).
            </p>
          </div>
        </div>
      </section>
    );
  }

  const latest = series[series.length - 1];
  const safeArcMaxGb = Math.max(1, arcMaxGb);
  const arcFillPct = Math.min(100, Math.round((latest.arcTotalGb / safeArcMaxGb) * 100));
  const mfuSharePct = latest.arcTotalGb > 0 ? Math.round((latest.mfuGb / latest.arcTotalGb) * 100) : 0;
  const mruSharePct = latest.arcTotalGb > 0 ? Math.max(0, 100 - mfuSharePct - Math.round((latest.metaGb / latest.arcTotalGb) * 100)) : 0;
  const l2arcCapacityGb = l2arcVdev?.capacityGb ?? 0;
  const l2arcUsedGb = isLiveHost
    ? Number((liveMetrics?.current?.zfsArc?.l2SizeGb ?? 0).toFixed(2))
    : hasL2arc
    ? Number((l2arcCapacityGb * (0.64 + Math.sin(tick * 0.2) * 0.02)).toFixed(0))
    : 0;
  const l2arcCompressedRatio = isLiveHost
    ? 'Live'
    : hasL2arc
    ? (1.66 + Math.cos(tick * 0.25) * 0.04).toFixed(2)
    : '—';

  const pressureTone =
    latest.pressurePct >= 78
      ? 'text-rose-600 dark:text-rose-400'
      : latest.pressurePct >= 55
      ? 'text-amber-600 dark:text-amber-400'
      : 'text-emerald-700 dark:text-emerald-400';

  const pressureLabel =
    latest.pressurePct >= 78
      ? 'Kritischer Druck'
      : latest.pressurePct >= 55
      ? 'Erhöht (Reclaim aktiv)'
      : 'Stabil (Normal)';

  const handleApplyTuning = async () => {
    if (!isLiveHost) {
      onNotify(
        `ZFS ARC-Parameter aktualisiert (Vorschau): zfs_arc_max=${arcMaxGb}G · l2arc_write_max=${l2arcWriteMaxMbs}M · noprefetch=${l2arcNoPrefetch ? 1 : 0}`
      );
      setShowTuning(false);
      return;
    }
    setTuningBusy(true);
    try {
      const res = await executeHostAction(adminToken, 'zfs_apply_arc_tuning', {
        arcMaxGb,
        l2arcWriteMaxMbs,
        l2arcNoPrefetch,
      });
      onNotify(res.message);
      if (res.ok) setShowTuning(false);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
      } else {
        onNotify(err instanceof Error ? err.message : 'ZFS ARC-Tuning fehlgeschlagen.');
      }
    } finally {
      setTuningBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <DualViewStudioBanner
        title="ZFS ARC, L2ARC & Speicherdruck-Studio"
        subtitle="Echtzeit-Trefferrate (MRU/MFU), NVMe-L2ARC-Feed und sicheres RAM-Obergrenzen-Tuning."
        versionTag="v3.6.0 Norda Kardelo"
        mode={studioMode}
        onModeChange={setStudioMode}
        onNotify={onNotify}
        reportFilename={`arctis-zfs-arc-${activeZfsPool.name}.txt`}
        buildReportText={() =>
          [
            `ArctisOS ZFS ARC/L2ARC-Diagnosebericht`,
            `Pool: ${activeZfsPool.name}`,
            `ARC Max Limit: ${arcMaxGb} GB · L2ARC Write Max: ${l2arcWriteMaxMbs} MB/s`,
            `L2ARC No-Prefetch: ${l2arcNoPrefetch ? 'aktiv' : 'aus'} · Zeitfenster: ${range}`,
          ].join('\n')
        }
        kpis={[
          {
            label: 'ARC Obergrenze',
            value: `${arcMaxGb} GB`,
            sublabel: `Host-RAM ${TOTAL_HOST_RAM_GB} GB`,
            tone: arcMaxGb > 52 ? 'warn' : 'ok',
          },
          {
            label: 'L2ARC Feed-Limit',
            value: `${l2arcWriteMaxMbs} MB/s`,
            sublabel: l2arcNoPrefetch ? 'Prefetch gefiltert (schonend)' : 'Inkl. Prefetch',
          },
          {
            label: 'ZFS-Pool',
            value: activeZfsPool.name,
            sublabel: `${zfsPools.length} ZFS-Pool(s) erkannt`,
          },
          {
            label: 'Telemetrie-Fenster',
            value: range,
            sublabel: live ? 'Echtzeit-Abtastung aktiv' : 'Pausiert',
            tone: live ? 'ok' : 'default',
          },
        ]}
        templates={[
          {
            id: 'arc-balanced-nas',
            title: 'Ausgewogener NAS-Cache (50 % RAM)',
            description: 'Setzt zfs_arc_max auf 32 GB und schont NVMe-L2ARC mit 32 MB/s Feed.',
            actionLabel: 'Profil setzen',
            onApply: () => {
              setArcMaxGb(32);
              setL2arcWriteMaxMbs(32);
              setL2arcNoPrefetch(true);
              setShowTuning(true);
              onNotify('ARC-Profil „Ausgewogener NAS-Cache“ (32 GB / 32 MB/s) geladen.');
            },
          },
          {
            id: 'arc-max-perf',
            title: 'High-Hitrate Media & VM (75 % RAM)',
            description: 'Erhöht zfs_arc_max auf 48 GB für maximale MRU/MFU-Trefferraten.',
            actionLabel: 'High-Hitrate laden',
            onApply: () => {
              setArcMaxGb(48);
              setL2arcWriteMaxMbs(64);
              setL2arcNoPrefetch(true);
              setShowTuning(true);
              onNotify('ARC-Profil „High-Hitrate Media & VM“ (48 GB) geladen.');
            },
          },
          {
            id: 'arc-add-l2arc',
            title: 'NVMe-L2ARC VDEV ergänzen',
            description: 'Startet den VDEV-Assistenten für dedizierten NVMe-Lese-Cache.',
            actionLabel: 'L2ARC öffnen',
            onApply: () => onOpenAddVdev(activeZfsPool.name),
          },
        ]}
        expertChecks={[
          {
            id: 'arcstat-live',
            title: 'Live ARC Hit-Rate & Misses auslesen',
            description: 'Überwacht Demand-Hits, Prefetch und ARC-Größe direkt im Kernel.',
            command: 'arcstat -f time,read,miss,miss%,dhit,dmis,arcsz,c 2',
          },
          {
            id: 'arc-sysfs-max',
            title: 'Aktuelles zfs_arc_max Kernel-Limit prüfen',
            description: 'Zeigt das konfigurierte ARC-Speicherlimit in Bytes aus sysfs.',
            command: 'cat /sys/module/zfs/parameters/zfs_arc_max',
          },
          {
            id: 'arc-summary',
            title: 'Vollständigen ARC/L2ARC-Steckbrief abrufen',
            description: 'Gibt MRU/MFU-Verteilung, L2ARC-Kompression und Evictions aus.',
            command: 'arc_summary -s arc -s l2arc',
          },
        ]}
      />

      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
      {/* Header Bar */}
      <div className="px-6 py-4 border-b border-slate-100 dark:border-white/[0.09] flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <Gauge className="w-4 h-4 mt-0.5 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                ZFS ARC Hit-Ratio, L2ARC &amp; Speicherdruck-Monitor
              </h2>
              <span className="text-slate-300 dark:text-slate-700">·</span>
              <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                arcstat · Pool {activeZfsPool.name}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Echtzeit-Überwachung von RAM-ARC (MRU/MFU), NVMe-L2ARC-Trefferrate und Kernel-Speicherdruck.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {zfsPools.length > 1 && (
            <select
              aria-label="ZFS Pool wählen"
              value={activeZfsPool.id}
              onChange={(e) => setSelectedPoolId(e.target.value)}
              className="px-2.5 py-1.5 text-xs font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-800 dark:text-slate-200"
            >
              {zfsPools.map((p) => (
                <option key={p.id} value={p.id}>
                  Pool: {p.name}
                </option>
              ))}
            </select>
          )}

          <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-[#141414] text-xs">
            {(
              [
                { id: '1m', label: '1 Min' },
                { id: '15m', label: '15 Min' },
                { id: '1h', label: '1 Std' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setRange(opt.id)}
                className={`px-2.5 py-1 rounded-md font-mono text-[11px] transition-colors ${
                  range === opt.id
                    ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-white font-semibold shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setLive((v) => !v)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.07] whitespace-nowrap"
          >
            {live ? (
              <Pause className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
            ) : (
              <Play className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            )}
            <span>{live ? 'Live' : 'Pausiert'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowTuning((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium border rounded-lg transition-colors whitespace-nowrap ${
              showTuning
                ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/10 dark:bg-[#4CC2FF]/15 text-[#0067C0] dark:text-[#4CC2FF]'
                : 'border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.07]'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>ARC-Tuning</span>
          </button>
        </div>
      </div>

      {/* Optional Inline OpenZFS ARC Tuning Bar */}
      {showTuning && (
        <div className="px-6 py-4 bg-slate-50/80 dark:bg-[#050505] border-b border-slate-200/80 dark:border-white/[0.08] flex flex-wrap items-end justify-between gap-4 text-xs">
          <div className="flex flex-wrap items-end gap-5">
            <div>
              <label className="block text-slate-500 dark:text-slate-400 font-mono text-[11px] mb-1">
                zfs_arc_max (von {TOTAL_HOST_RAM_GB} GB Host-RAM)
              </label>
              <div className="flex items-center gap-3">
                <input
                  type="range"
                  min={16}
                  max={56}
                  step={4}
                  value={arcMaxGb}
                  onChange={(e) => setArcMaxGb(Number(e.target.value))}
                  className="w-36 accent-[#0067C0]"
                />
                <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white w-14">
                  {arcMaxGb} GB
                </span>
              </div>
            </div>

            <div>
              <label className="block text-slate-500 dark:text-slate-400 font-mono text-[11px] mb-1">
                l2arc_write_max
              </label>
              <select
                value={l2arcWriteMaxMbs}
                onChange={(e) => setL2arcWriteMaxMbs(Number(e.target.value))}
                className="px-2.5 py-1.5 rounded-lg font-mono bg-white dark:bg-[#0E0E0E] border border-slate-300 dark:border-white/[0.14] text-slate-900 dark:text-white"
              >
                <option value={32}>32 MB/s (Schonend)</option>
                <option value={64}>64 MB/s (Standard)</option>
                <option value={128}>128 MB/s (NVMe Aggressiv)</option>
                <option value={256}>256 MB/s (Warmup Burst)</option>
              </select>
            </div>

            <label className="inline-flex items-center gap-2 py-1.5 text-slate-700 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={l2arcNoPrefetch}
                onChange={(e) => setL2arcNoPrefetch(e.target.checked)}
                className="rounded border-slate-300 dark:border-white/20 text-[#0067C0]"
              />
              <span className="font-mono text-[11px]">l2arc_noprefetch=1</span>
            </label>
          </div>

          <button
            type="button"
            disabled={tuningBusy}
            onClick={() => void handleApplyTuning()}
            className="px-3.5 py-1.5 rounded-lg bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] text-white font-semibold disabled:opacity-60"
          >
            {tuningBusy ? 'Schreibe /etc/modprobe.d/zfs.conf...' : 'In /etc/modprobe.d/zfs.conf übernehmen'}
          </button>
        </div>
      )}

      {/* 4-KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-100 dark:divide-white/[0.08] border-b border-slate-100 dark:border-white/[0.08]">
        {/* KPI 1: ARC Hit-Ratio */}
        <div className="p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>ARC Hit-Ratio (RAM)</span>
            <Zap className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-semibold font-mono tabular-nums text-slate-950 dark:text-white">
              {latest.arcHitPct.toFixed(1)}%
            </span>
            <span className="text-xs font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
              Demand {latest.demandHitPct.toFixed(1)}%
            </span>
          </div>
          <div className="mt-1.5 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
            MFU {mfuSharePct}% · MRU {mruSharePct}% · Misses {(100 - latest.arcHitPct).toFixed(1)}%
          </div>
        </div>

        {/* KPI 2: L2ARC Performance */}
        <div className="p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>L2ARC Hit-Ratio (NVMe)</span>
            <HardDrive className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
          </div>
          {hasL2arc ? (
            <>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-2xl font-semibold font-mono tabular-nums text-slate-950 dark:text-white">
                  {latest.l2arcHitPct.toFixed(1)}%
                </span>
                <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  Feed {latest.l2arcFeedMbs} MB/s
                </span>
              </div>
              <div className="mt-1.5 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate">
                {l2arcVdev?.devices[0]} · {l2arcUsedGb}/{l2arcCapacityGb} GB · {l2arcCompressedRatio}× LZ4
              </div>
            </>
          ) : (
            <div className="mt-2 space-y-1.5">
              <div className="text-sm font-semibold text-slate-500 dark:text-slate-400">
                Kein L2ARC konfiguriert
              </div>
              <button
                type="button"
                onClick={() => onOpenAddVdev(activeZfsPool.name)}
                className="text-xs font-medium text-[#0067C0] dark:text-[#4CC2FF] hover:underline"
              >
                + NVMe L2ARC-VDEV hinzufügen
              </button>
            </div>
          )}
        </div>

        {/* KPI 3: ARC Memory Allocation */}
        <div className="p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>ARC RAM-Belegung (c / c_max)</span>
            <Cpu className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-semibold font-mono tabular-nums text-slate-950 dark:text-white">
              {latest.arcTotalGb.toFixed(1)} GB
            </span>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              / {arcMaxGb} GB ({arcFillPct}%)
            </span>
          </div>
          <div className="mt-2 h-1.5 w-full bg-slate-100 dark:bg-[#161616] rounded-full overflow-hidden flex">
            <div
              className="h-full bg-[#0077e6] dark:bg-[#4CC2FF]"
              style={{ width: `${Math.round((latest.mfuGb / arcMaxGb) * 100)}%` }}
              title={`MFU: ${latest.mfuGb} GB`}
            />
            <div
              className="h-full bg-emerald-500"
              style={{ width: `${Math.round((latest.mruGb / arcMaxGb) * 100)}%` }}
              title={`MRU: ${latest.mruGb} GB`}
            />
            <div
              className="h-full bg-amber-500"
              style={{ width: `${Math.round((latest.metaGb / arcMaxGb) * 100)}%` }}
              title={`Metadaten: ${latest.metaGb} GB`}
            />
          </div>
        </div>

        {/* KPI 4: Memory Pressure */}
        <div className="p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Speicherdruck (Memory Pressure)</span>
            <Activity className="w-3.5 h-3.5 text-amber-500" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className={`text-2xl font-semibold font-mono tabular-nums ${pressureTone}`}>
              {latest.pressurePct}%
            </span>
            <span className={`text-xs font-medium ${pressureTone}`}>{pressureLabel}</span>
          </div>
          <div className="mt-1.5 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
            Evictions {latest.evictionsPerSec}/s · Frei {(TOTAL_HOST_RAM_GB - latest.arcTotalGb - 9.2).toFixed(1)} GB
          </div>
        </div>
      </div>

      {/* Dual Real-Time Charts */}
      <div className="p-6 grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Chart 1: ARC & L2ARC Hit-Ratio */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              ARC &amp; L2ARC Trefferrate (%)
            </span>
            <div className="flex items-center gap-3 text-[11px] font-mono text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-0.5 bg-[#0077e6] dark:bg-[#4CC2FF] inline-block" />
                ARC Hit
              </span>
              {hasL2arc && (
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-0.5 bg-emerald-500 inline-block" />
                  L2ARC Hit
                </span>
              )}
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-0.5 border-t border-dashed border-slate-400 inline-block" />
                Demand
              </span>
            </div>
          </div>

          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={series} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                <defs>
                  <linearGradient id="zfsArcFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0077e6" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#0077e6" stopOpacity={0.01} />
                  </linearGradient>
                  <linearGradient id="zfsL2arcFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.25} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.16)" vertical={false} />
                <XAxis
                  dataKey="time"
                  tick={{ fontSize: 10, fill: '#94a3b8' }}
                  tickLine={false}
                  axisLine={false}
                  minTickGap={26}
                />
                <YAxis
                  domain={[0, 100]}
                  tick={{ fontSize: 10, fill: '#94a3b8' }}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v) => `${v}%`}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0A0A0A',
                    border: '1px solid rgba(255,255,255,0.14)',
                    borderRadius: '8px',
                    fontSize: '11px',
                    color: '#f8fafc',
                  }}
                  formatter={(value, name) => {
                    const label =
                      name === 'arcHitPct'
                        ? 'ARC Hit-Ratio'
                        : name === 'l2arcHitPct'
                        ? 'L2ARC Hit-Ratio'
                        : 'Demand Data Hit';
                    return [`${Number(value).toFixed(1)}%`, label];
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="arcHitPct"
                  stroke="#0077e6"
                  strokeWidth={2}
                  fill="url(#zfsArcFill)"
                  isAnimationActive={false}
                />
                {hasL2arc && (
                  <Area
                    type="monotone"
                    dataKey="l2arcHitPct"
                    stroke="#10b981"
                    strokeWidth={2}
                    fill="url(#zfsL2arcFill)"
                    isAnimationActive={false}
                  />
                )}
                <Line
                  type="monotone"
                  dataKey="demandHitPct"
                  stroke="#94a3b8"
                  strokeWidth={1.25}
                  strokeDasharray="4 4"
                  dot={false}
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Chart 2: Real-Time Memory Pressure & ARC Composition */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              Echtzeit-Speicherdruck &amp; ARC-Aufteilung (GB / %)
            </span>
            <div className="flex items-center gap-3 text-[11px] font-mono text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2 rounded-[2px] bg-[#0077e6]/70 inline-block" />
                MFU
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2 rounded-[2px] bg-emerald-500/70 inline-block" />
                MRU
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-0.5 bg-amber-500 inline-block" />
                Druck %
              </span>
            </div>
          </div>

          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={series} margin={{ top: 8, right: -10, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.16)" vertical={false} />
                <XAxis
                  dataKey="time"
                  tick={{ fontSize: 10, fill: '#94a3b8' }}
                  tickLine={false}
                  axisLine={false}
                  minTickGap={26}
                />
                <YAxis
                  yAxisId="gb"
                  domain={[0, TOTAL_HOST_RAM_GB]}
                  tick={{ fontSize: 10, fill: '#94a3b8' }}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v) => `${v}G`}
                />
                <YAxis
                  yAxisId="pct"
                  orientation="right"
                  domain={[0, 100]}
                  tick={{ fontSize: 10, fill: '#f59e0b' }}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v) => `${v}%`}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0A0A0A',
                    border: '1px solid rgba(255,255,255,0.14)',
                    borderRadius: '8px',
                    fontSize: '11px',
                    color: '#f8fafc',
                  }}
                  formatter={(value, name) => {
                    if (name === 'pressurePct') return [`${value}%`, 'Speicherdruck'];
                    if (name === 'mfuGb') return [`${Number(value).toFixed(1)} GB`, 'MFU (Häufig)'];
                    if (name === 'mruGb') return [`${Number(value).toFixed(1)} GB`, 'MRU (Aktuell)'];
                    return [`${Number(value).toFixed(1)} GB`, 'ARC Metadaten'];
                  }}
                />
                <ReferenceLine
                  yAxisId="gb"
                  y={arcMaxGb}
                  stroke="#64748b"
                  strokeDasharray="4 4"
                  label={{
                    value: `c_max ${arcMaxGb}G`,
                    position: 'insideTopRight',
                    fill: '#94a3b8',
                    fontSize: 10,
                  }}
                />
                <Area
                  yAxisId="gb"
                  type="monotone"
                  dataKey="mfuGb"
                  stackId="arc"
                  stroke="#0077e6"
                  fill="#0077e6"
                  fillOpacity={0.28}
                  isAnimationActive={false}
                />
                <Area
                  yAxisId="gb"
                  type="monotone"
                  dataKey="mruGb"
                  stackId="arc"
                  stroke="#10b981"
                  fill="#10b981"
                  fillOpacity={0.26}
                  isAnimationActive={false}
                />
                <Area
                  yAxisId="gb"
                  type="monotone"
                  dataKey="metaGb"
                  stackId="arc"
                  stroke="#6366f1"
                  fill="#6366f1"
                  fillOpacity={0.25}
                  isAnimationActive={false}
                />
                <Line
                  yAxisId="pct"
                  type="monotone"
                  dataKey="pressurePct"
                  stroke="#f59e0b"
                  strokeWidth={2}
                  dot={false}
                  isAnimationActive={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Bottom Compact Breakdown Strip */}
      <div className="px-6 py-3 bg-slate-50/70 dark:bg-[#050505] border-t border-slate-100 dark:border-white/[0.08] grid grid-cols-2 sm:grid-cols-4 gap-4 text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-400">
        <div>
          <span className="text-slate-400 dark:text-slate-500">MFU / MRU: </span>
          <span className="text-slate-900 dark:text-slate-200 font-semibold">
            {latest.mfuGb.toFixed(1)} / {latest.mruGb.toFixed(1)} GB
          </span>
        </div>
        <div>
          <span className="text-slate-400 dark:text-slate-500">ARC Metadaten: </span>
          <span className="text-slate-900 dark:text-slate-200 font-semibold">
            {latest.metaGb.toFixed(1)} GB
          </span>
        </div>
        <div>
          <span className="text-slate-400 dark:text-slate-500">L2ARC Feed / Limit: </span>
          <span className="text-slate-900 dark:text-slate-200 font-semibold">
            {hasL2arc ? `${latest.l2arcFeedMbs} / ${l2arcWriteMaxMbs} MB/s` : 'Inaktiv'}
          </span>
        </div>
        <div>
          <span className="text-slate-400 dark:text-slate-500">Reclaim / Evictions: </span>
          <span className="text-slate-900 dark:text-slate-200 font-semibold">
            {latest.evictionsPerSec} Blöcke/s
          </span>
        </div>
      </div>
      </section>
    </div>
  );
};
