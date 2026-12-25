import React, { useEffect, useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  Area,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  ReferenceArea,
  Brush,
} from 'recharts';
import {
  Thermometer,
  Download,
  Play,
  Pause,
  SlidersHorizontal,
  TrendingUp,
  Layers,
  Eye,
  EyeOff,
  Flame,
  ShieldCheck,
  AlertTriangle,
} from 'lucide-react';
import { DiskDevice, NasState } from '../../types/nas';
import {
  LiveConnectionMode,
  LiveTelemetryPoint,
} from '../../utils/liveHostClient';
import { useLiveTelemetryBus } from '../../hooks/useLiveTelemetryBus';

export type NvmeTempTimeframe = '15m' | '1h' | '6h' | '24h' | '7d';
type ChartViewMode = 'fleet' | 'sensors';
type ChartStyleMode = 'area' | 'line';

interface NvmeTempHistoryChartProps {
  state: NasState;
  connectionMode?: LiveConnectionMode;
  selectedDiskId: string;
  onSelectDisk: (diskId: string) => void;
  onNotify?: (msg: string) => void;
}

const DRIVE_PALETTE = [
  '#0078D4', // Arctis Blue
  '#10B981', // Emerald
  '#F59E0B', // Amber
  '#8B5CF6', // Violet
  '#EC4899', // Rose
  '#06B6D4', // Cyan
];

const SENSOR_COLORS = {
  composite: '#0078D4',
  controller: '#F97316',
  nand: '#10B981',
  movingAvg: '#94A3B8',
};

const TIMEFRAME_CONFIG: Record<
  NvmeTempTimeframe,
  { label: string; minutes: number; points: number; intervalLabel: string }
> = {
  '15m': { label: '15 Min', minutes: 15, points: 30, intervalLabel: '30 s Intervall' },
  '1h': { label: '1 Std', minutes: 60, points: 36, intervalLabel: '100 s Intervall' },
  '6h': { label: '6 Std', minutes: 360, points: 42, intervalLabel: '8,5 Min Intervall' },
  '24h': { label: '24 Std', minutes: 1440, points: 48, intervalLabel: '30 Min Intervall' },
  '7d': { label: '7 Tage', minutes: 10080, points: 56, intervalLabel: '3 Std Intervall' },
};

interface FleetPoint {
  time: string;
  isoTime: string;
  eventNote?: string;
  [key: string]: string | number | undefined;
}

interface SensorDetailPoint {
  time: string;
  isoTime: string;
  composite: number;
  controller: number;
  nand: number;
  movingAvg: number;
  eventNote?: string;
  [key: string]: string | number | undefined;
}

interface TooltipEntry {
  name?: string;
  value?: number;
  color?: string;
  dataKey?: string;
  payload?: FleetPoint | SensorDetailPoint;
}

interface CustomTempTooltipProps {
  active?: boolean;
  payload?: TooltipEntry[];
  label?: string;
  warnC: number;
  critC: number;
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function formatAxisTimestamp(date: Date, timeframe: NvmeTempTimeframe): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  if (timeframe === '7d') {
    const weekdays = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
    return `${weekdays[date.getDay()]} ${pad(date.getHours())}:00`;
  }
  if (timeframe === '15m') {
    return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
  }
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function getThermalBadge(tempC: number, warnC: number, critC: number): {
  label: string;
  textClass: string;
} {
  if (tempC >= critC) {
    return { label: 'Kritisch', textClass: 'text-red-600 dark:text-red-400' };
  }
  if (tempC >= warnC) {
    return { label: 'Warnung', textClass: 'text-amber-600 dark:text-amber-400' };
  }
  if (tempC >= warnC - 8) {
    return { label: 'Erhöht', textClass: 'text-sky-600 dark:text-sky-400' };
  }
  return { label: 'Optimal', textClass: 'text-emerald-600 dark:text-emerald-400' };
}

function useIsDarkMode(): boolean {
  const [isDark, setIsDark] = useState<boolean>(() =>
    typeof document !== 'undefined'
      ? document.documentElement.classList.contains('dark')
      : true
  );

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    const update = () => setIsDark(root.classList.contains('dark'));
    update();
    const observer = new MutationObserver(update);
    observer.observe(root, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  return isDark;
}

const NvmeTemperatureTooltip: React.FC<CustomTempTooltipProps> = ({
  active,
  payload,
  label,
  warnC,
  critC,
}) => {
  if (!active || !payload || payload.length === 0) return null;

  const eventNote = payload[0]?.payload?.eventNote;
  const sorted = [...payload].sort((a, b) => Number(b.value ?? 0) - Number(a.value ?? 0));

  return (
    <div className="bg-white/98 dark:bg-[#0D0D0D]/98 backdrop-blur-md border border-slate-200 dark:border-white/[0.15] rounded-lg px-3.5 py-2.5 shadow-xl text-[11px] font-mono min-w-[245px]">
      <div className="flex items-center justify-between gap-3 pb-1.5 mb-2 border-b border-slate-100 dark:border-white/[0.08]">
        <span className="font-semibold text-slate-800 dark:text-slate-100 tabular-nums">
          {label}
        </span>
        <span className="text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
          Warn {warnC} °C · Krit {critC} °C
        </span>
      </div>

      {eventNote && (
        <div className="mb-2 text-[10px] text-amber-700 dark:text-amber-300 font-sans">
          Ereignis: {eventNote}
        </div>
      )}

      <div className="space-y-1.5">
        {sorted.map((entry, idx) => {
          const val = Number(entry.value ?? 0);
          const margin = warnC - val;
          const badge = getThermalBadge(val, warnC, critC);
          return (
            <div
              key={`${entry.dataKey ?? idx}`}
              className="flex items-center justify-between gap-3"
            >
              <span className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-200 truncate max-w-[135px]">
                <span
                  className="w-2.5 h-1 rounded-full shrink-0"
                  style={{ backgroundColor: entry.color ?? '#0078D4' }}
                />
                <span className="truncate">{entry.name}</span>
              </span>
              <span className="inline-flex items-center gap-2 shrink-0 tabular-nums">
                <span className="font-semibold text-slate-950 dark:text-white">
                  {val.toFixed(1)} °C
                </span>
                <span className={`text-[10px] ${badge.textClass}`}>
                  {margin >= 0 ? `-${margin.toFixed(1)}K` : `+${Math.abs(margin).toFixed(1)}K`} ·{' '}
                  {badge.label}
                </span>
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const NvmeTempHistoryChart: React.FC<NvmeTempHistoryChartProps> = ({
  state,
  connectionMode = 'preview',
  selectedDiskId,
  onSelectDisk,
  onNotify,
}) => {
  const isLiveHost = connectionMode === 'live-host';
  const isDark = useIsDarkMode();
  const nvmeDisks = useMemo(
    () => state.disks.filter((d) => Boolean(d.nvmeLog) || d.devicePath.includes('nvme')),
    [state.disks]
  );

  const [timeframe, setTimeframe] = useState<NvmeTempTimeframe>('6h');
  const [viewMode, setViewMode] = useState<ChartViewMode>('fleet');
  const [chartStyle, setChartStyle] = useState<ChartStyleMode>('area');
  const [showThresholds, setShowThresholds] = useState<boolean>(true);
  const [showBrush, setShowBrush] = useState<boolean>(false);
  const [isLive, setIsLive] = useState<boolean>(true);
  const [liveTick, setLiveTick] = useState<number>(0);
  const [baseNowMs, setBaseNowMs] = useState<number>(() => Date.now());
  const [liveHistory, setLiveHistory] = useState<LiveTelemetryPoint[]>([]);
  const [hiddenDiskIds, setHiddenDiskIds] = useState<Record<string, boolean>>({});
  const [hiddenSensors, setHiddenSensors] = useState<Record<string, boolean>>({});

  const telemetryBus = useLiveTelemetryBus(isLive && isLiveHost ? 'live-host' : 'preview', 3500, 36);

  useEffect(() => {
    if (!isLive) return;
    if (isLiveHost) {
      if (telemetryBus.history.length > 0) {
        setLiveHistory(telemetryBus.history);
        setBaseNowMs(Date.now());
      }
      return;
    }
    const timer = window.setInterval(() => {
      setLiveTick((prev) => prev + 1);
      setBaseNowMs(Date.now());
    }, 2500);
    return () => window.clearInterval(timer);
  }, [isLive, isLiveHost, telemetryBus.history]);

  const warnC = state.lmSensors?.alertThresholds?.nvmeWarnC ?? 65;
  const critC = state.lmSensors?.alertThresholds?.nvmeCritC ?? 78;

  const activeNvmeDisk: DiskDevice | undefined = useMemo(() => {
    return nvmeDisks.find((d) => d.id === selectedDiskId) ?? nvmeDisks[0];
  }, [nvmeDisks, selectedDiskId]);

  const visibleFleetDisks = useMemo(
    () => nvmeDisks.filter((d) => !hiddenDiskIds[d.id]),
    [nvmeDisks, hiddenDiskIds]
  );

  // Build real thermal series from host hwmon ring buffer in live-host mode, or preview series
  const fleetSeries = useMemo<FleetPoint[]>(() => {
    if (isLiveHost) {
      if (liveHistory.length === 0) {
        const now = new Date(baseNowMs);
        const row: FleetPoint = {
          time: formatAxisTimestamp(now, '15m'),
          isoTime: now.toISOString(),
        };
        nvmeDisks.forEach((disk) => {
          row[disk.id] = disk.temperatureC;
        });
        return [row];
      }
      return liveHistory.map((pt) => {
        const row: FleetPoint = {
          time: pt.label,
          isoTime: new Date(pt.ts).toISOString(),
        };
        nvmeDisks.forEach((disk) => {
          row[disk.id] = pt.nvmeTemps?.[disk.devicePath] ?? disk.temperatureC;
        });
        return row;
      });
    }

    const cfg = TIMEFRAME_CONFIG[timeframe];
    const spanMs = cfg.minutes * 60_000;
    const stepMs = spanMs / Math.max(1, cfg.points - 1);
    const points: FleetPoint[] = [];

    for (let i = 0; i < cfg.points; i += 1) {
      const sampleTime = new Date(baseNowMs - (cfg.points - 1 - i) * stepMs);
      const progress = i / Math.max(1, cfg.points - 1);
      const shiftedIdx = i + liveTick;

      const scrubWave =
        Math.exp(-Math.pow((progress - 0.62) / 0.11, 2)) *
        (timeframe === '15m' ? 3.2 : timeframe === '1h' ? 5.1 : 8.4);
      const secondaryBurst =
        Math.exp(-Math.pow((progress - 0.28) / 0.08, 2)) *
        (timeframe === '15m' ? 1.8 : 4.2);

      let eventNote: string | undefined;
      if (Math.abs(progress - 0.62) < 0.035 && timeframe !== '15m') {
        eventNote = 'ZFS Scrub / Hohe NVMe-Schreiblast';
      } else if (Math.abs(progress - 0.28) < 0.03 && (timeframe === '24h' || timeframe === '7d')) {
        eventNote = 'Geplanter Snapshot-Replikationslauf';
      }

      const row: FleetPoint = {
        time: formatAxisTimestamp(sampleTime, timeframe),
        isoTime: sampleTime.toISOString(),
        eventNote,
      };

      nvmeDisks.forEach((disk, dIdx) => {
        const seed = hashSeed(disk.id + disk.devicePath);
        const phase = (seed % 100) / 15;
        const throttleFactor = (disk.nvmeLog?.thermalMgmtT1Count ?? 0) > 0 ? 1.28 : 0.92;
        const diurnal =
          timeframe === '24h' || timeframe === '7d'
            ? Math.sin(progress * Math.PI * (timeframe === '7d' ? 14 : 2) + phase) * 2.1
            : 0;
        const microOsc =
          Math.sin(shiftedIdx * 0.48 + phase) * 1.15 +
          Math.cos(shiftedIdx * 0.23 + dIdx * 1.4) * 0.75;

        const liveBlend = i === cfg.points - 1 ? 0.35 : 1;
        const offsetFromBase =
          (scrubWave * throttleFactor + secondaryBurst * (0.75 + dIdx * 0.12) + diurnal + microOsc) *
          liveBlend;

        const computed = Math.max(
          26,
          Math.min(critC + 4, Number((disk.temperatureC - 1.6 + offsetFromBase).toFixed(1)))
        );
        row[disk.id] = computed;
      });

      points.push(row);
    }

    return points;
  }, [nvmeDisks, timeframe, liveTick, baseNowMs, critC, isLiveHost, liveHistory]);

  // Build single-drive thermal series (exact hwmon composite in live-host mode)
  const sensorDetailSeries = useMemo<SensorDetailPoint[]>(() => {
    if (!activeNvmeDisk) return [];
    const seed = hashSeed(activeNvmeDisk.serial);
    const phase = (seed % 50) / 10;

    const rawPoints = fleetSeries.map((pt, idx) => {
      const composite = Number(pt[activeNvmeDisk.id] ?? activeNvmeDisk.temperatureC);
      if (isLiveHost) {
        return {
          time: pt.time,
          isoTime: pt.isoTime,
          composite,
          controller: composite,
          nand: composite,
          movingAvg: composite,
          eventNote: undefined,
        };
      }
      const ctrlDelta =
        7.8 +
        Math.max(0, (composite - activeNvmeDisk.temperatureC) * 0.42) +
        Math.sin((idx + liveTick) * 0.55 + phase) * 1.1;
      const controller = Number(Math.min(critC + 10, composite + ctrlDelta).toFixed(1));
      const nandDelta = 2.6 + Math.cos((idx + liveTick) * 0.32 + phase) * 0.6;
      const nand = Number(Math.max(24, composite - nandDelta).toFixed(1));

      return {
        time: pt.time,
        isoTime: pt.isoTime,
        composite,
        controller,
        nand,
        movingAvg: composite,
        eventNote: pt.eventNote,
      };
    });

    return rawPoints.map((pt, idx) => {
      const start = Math.max(0, idx - 4);
      const slice = rawPoints.slice(start, idx + 1);
      const avg = slice.reduce((sum, item) => sum + item.composite, 0) / slice.length;
      return {
        ...pt,
        movingAvg: Number(avg.toFixed(1)),
      };
    });
  }, [activeNvmeDisk, fleetSeries, liveTick, critC, isLiveHost]);

  // Aggregate summary statistics for the active view & timeframe
  const stats = useMemo(() => {
    if (viewMode === 'sensors' && activeNvmeDisk && sensorDetailSeries.length > 0) {
      const latest = sensorDetailSeries[sensorDetailSeries.length - 1];
      const avgComposite =
        sensorDetailSeries.reduce((s, p) => s + p.composite, 0) / sensorDetailSeries.length;
      let peakPoint = sensorDetailSeries[0];
      sensorDetailSeries.forEach((p) => {
        if (p.controller > peakPoint.controller) peakPoint = p;
      });
      const reserveC = warnC - latest.composite;
      return {
        currentVal: latest.composite,
        currentSub: `${activeNvmeDisk.devicePath} · Controller ${latest.controller.toFixed(1)} °C`,
        avgVal: avgComposite,
        avgSub: `Composite Ø · NAND ${latest.nand.toFixed(1)} °C`,
        peakVal: peakPoint.controller,
        peakSub: `Controller-Peak um ${peakPoint.time}`,
        reserveC,
      };
    }

    const activeList = visibleFleetDisks.length > 0 ? visibleFleetDisks : nvmeDisks;
    const latestPoint = fleetSeries[fleetSeries.length - 1];
    let currentPeak = 0;
    let currentPeakDisk = activeList[0];

    activeList.forEach((d) => {
      const val = Number(latestPoint?.[d.id] ?? d.temperatureC);
      if (val > currentPeak) {
        currentPeak = val;
        currentPeakDisk = d;
      }
    });

    let sum = 0;
    let count = 0;
    let maxVal = 0;
    let maxTime = latestPoint?.time ?? '—';
    let maxDiskPath = currentPeakDisk?.devicePath ?? '—';

    fleetSeries.forEach((pt) => {
      activeList.forEach((d) => {
        const v = Number(pt[d.id] ?? d.temperatureC);
        sum += v;
        count += 1;
        if (v > maxVal) {
          maxVal = v;
          maxTime = pt.time;
          maxDiskPath = d.devicePath;
        }
      });
    });

    return {
      currentVal: currentPeak,
      currentSub: `${currentPeakDisk?.devicePath ?? '—'} · ${currentPeakDisk?.poolName ?? 'Unzugewiesen'}`,
      avgVal: count > 0 ? sum / count : 0,
      avgSub: `${activeList.length} von ${nvmeDisks.length} NVMe-Sensoren`,
      peakVal: maxVal,
      peakSub: `${maxDiskPath} um ${maxTime}`,
      reserveC: warnC - currentPeak,
    };
  }, [viewMode, activeNvmeDisk, sensorDetailSeries, visibleFleetDisks, nvmeDisks, fleetSeries, warnC]);

  const yDomain = useMemo<[number, number]>(() => {
    let minV = 30;
    let maxV = showThresholds ? critC + 4 : 58;

    if (viewMode === 'sensors') {
      sensorDetailSeries.forEach((p) => {
        minV = Math.min(minV, p.nand - 4);
        maxV = Math.max(maxV, p.controller + 5);
      });
    } else {
      const activeList = visibleFleetDisks.length > 0 ? visibleFleetDisks : nvmeDisks;
      fleetSeries.forEach((pt) => {
        activeList.forEach((d) => {
          const v = Number(pt[d.id] ?? d.temperatureC);
          minV = Math.min(minV, v - 5);
          maxV = Math.max(maxV, v + 6);
        });
      });
    }

    return [Math.max(15, Math.floor(minV / 5) * 5), Math.ceil(maxV / 5) * 5];
  }, [viewMode, sensorDetailSeries, fleetSeries, visibleFleetDisks, nvmeDisks, showThresholds, critC]);

  const toggleDiskVisibility = (diskId: string) => {
    setHiddenDiskIds((prev) => {
      const next = { ...prev, [diskId]: !prev[diskId] };
      // Prevent hiding all drives simultaneously
      const remaining = nvmeDisks.filter((d) => !next[d.id]).length;
      if (remaining === 0) return prev;
      return next;
    });
  };

  const toggleSensorVisibility = (key: string) => {
    setHiddenSensors((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleExportCsv = () => {
    let header: string[];
    let rows: string[][];

    if (viewMode === 'sensors' && activeNvmeDisk) {
      header = [
        'Zeitstempel_ISO',
        'Zeit',
        `${activeNvmeDisk.devicePath}_Composite_C`,
        `${activeNvmeDisk.devicePath}_Controller_Sensor1_C`,
        `${activeNvmeDisk.devicePath}_NAND_Sensor2_C`,
        'Gleitender_Durchschnitt_C',
        'Ereignis',
      ];
      rows = sensorDetailSeries.map((p) => [
        p.isoTime,
        p.time,
        p.composite.toFixed(1),
        p.controller.toFixed(1),
        p.nand.toFixed(1),
        p.movingAvg.toFixed(1),
        p.eventNote ?? '',
      ]);
    } else {
      const exportDisks = visibleFleetDisks.length > 0 ? visibleFleetDisks : nvmeDisks;
      header = [
        'Zeitstempel_ISO',
        'Zeit',
        ...exportDisks.map((d) => `${d.devicePath}_${d.model.replace(/\s+/g, '_')}_C`),
        'Warn_Schwelle_C',
        'Krit_Schwelle_C',
        'Ereignis',
      ];
      rows = fleetSeries.map((pt) => [
        pt.isoTime,
        pt.time,
        ...exportDisks.map((d) => Number(pt[d.id] ?? d.temperatureC).toFixed(1)),
        String(warnC),
        String(critC),
        pt.eventNote ?? '',
      ]);
    }

    const csvContent = [header, ...rows]
      .map((cols) => cols.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))
      .join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const filename = `arctis-nvme-temp-${viewMode}-${timeframe}.csv`;
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    onNotify?.(`NVMe-Temperaturverlauf als "${filename}" exportiert.`);
  };

  if (nvmeDisks.length === 0) return null;

  const gridColor = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)';
  const axisTickColor = isDark ? '#94A3B8' : '#64748B';
  const reserveTone = getThermalBadge(stats.currentVal, warnC, critC);

  return (
    <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
      {/* Header & Interactive Toolbar */}
      <div className="px-6 py-4 border-b border-slate-100 dark:border-white/[0.09] flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Thermometer className="w-4 h-4 text-[#0077e6] dark:text-[#4CC2FF] shrink-0" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50 truncate">
              NVMe Temperaturverlauf (S.M.A.R.T. Log Page 0x02)
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-mono tabular-nums">
            {nvmeDisks.length} NVMe-Laufwerke · {TIMEFRAME_CONFIG[timeframe].intervalLabel} ·
            Warnung ≥ {warnC} °C · Kritisch ≥ {critC} °C
          </p>
        </div>

        {/* Control Cluster */}
        <div className="flex flex-wrap items-center gap-2">
          {/* View Mode: Fleet vs Sensor Detail */}
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#050505] p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('fleet')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                viewMode === 'fleet'
                  ? 'bg-white dark:bg-[#171717] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              Flotte
            </button>
            <button
              type="button"
              onClick={() => setViewMode('sensors')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                viewMode === 'sensors'
                  ? 'bg-white dark:bg-[#171717] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5" />
              Sensoren
            </button>
          </div>

          {/* Timeframe Selector */}
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#050505] p-0.5">
            {(Object.keys(TIMEFRAME_CONFIG) as NvmeTempTimeframe[]).map((tf) => (
              <button
                key={tf}
                type="button"
                onClick={() => setTimeframe(tf)}
                className={`px-2.5 py-1 text-xs font-mono font-medium rounded-md transition-colors whitespace-nowrap ${
                  timeframe === tf
                    ? 'bg-[#0067C0] dark:bg-[#0078D4] text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {tf}
              </button>
            ))}
          </div>

          {/* Chart Style Toggle */}
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#050505] p-0.5">
            <button
              type="button"
              onClick={() => setChartStyle('area')}
              className={`px-2 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                chartStyle === 'area'
                  ? 'bg-white dark:bg-[#171717] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Fläche
            </button>
            <button
              type="button"
              onClick={() => setChartStyle('line')}
              className={`px-2 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                chartStyle === 'line'
                  ? 'bg-white dark:bg-[#171717] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Linie
            </button>
          </div>

          {/* Threshold Toggle */}
          <button
            type="button"
            onClick={() => setShowThresholds((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
              showThresholds
                ? 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                : 'border-slate-200 dark:border-white/[0.12] text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-white/[0.05]'
            }`}
          >
            <Flame className="w-3.5 h-3.5" />
            Limits
          </button>

          {/* Zoom Brush Toggle */}
          <button
            type="button"
            onClick={() => setShowBrush((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
              showBrush
                ? 'border-[#0078D4]/50 bg-[#0078D4]/10 text-[#0067C0] dark:text-[#4CC2FF]'
                : 'border-slate-200 dark:border-white/[0.12] text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-white/[0.05]'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Zoom
          </button>

          {/* Live Stream Toggle */}
          <button
            type="button"
            onClick={() => setIsLive((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
              isLive
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                : 'border-slate-200 dark:border-white/[0.12] text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-white/[0.05]'
            }`}
          >
            {isLive ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {isLive ? 'Live' : 'Pausiert'}
          </button>

          {/* CSV Export */}
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            CSV
          </button>
        </div>
      </div>

      {/* Hairline-separated Thermal KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-slate-100 dark:divide-white/[0.08] border-b border-slate-100 dark:border-white/[0.08]">
        <div className="px-6 py-3.5">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {viewMode === 'sensors' ? 'Aktuell (Composite)' : 'Aktuell (Max. NVMe)'}
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-xl font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
              {stats.currentVal.toFixed(1)} °C
            </span>
            <span className={`text-xs font-medium ${reserveTone.textClass}`}>
              {reserveTone.label}
            </span>
          </div>
          <div className="mt-0.5 text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
            {stats.currentSub}
          </div>
        </div>

        <div className="px-6 py-3.5">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Durchschnitt ({TIMEFRAME_CONFIG[timeframe].label})
          </div>
          <div className="mt-1 text-xl font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
            {stats.avgVal.toFixed(1)} °C
          </div>
          <div className="mt-0.5 text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
            {stats.avgSub}
          </div>
        </div>

        <div className="px-6 py-3.5">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Maximaler Peak
          </div>
          <div className="mt-1 text-xl font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
            {stats.peakVal.toFixed(1)} °C
          </div>
          <div className="mt-0.5 text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
            {stats.peakSub}
          </div>
        </div>

        <div className="px-6 py-3.5">
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
            <span>Thermische Reserve</span>
            {stats.reserveC > 5 ? (
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            )}
          </div>
          <div
            className={`mt-1 text-xl font-mono font-semibold tabular-nums ${
              stats.reserveC <= 0
                ? 'text-red-600 dark:text-red-400'
                : stats.reserveC <= 8
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-emerald-700 dark:text-emerald-400'
            }`}
          >
            {stats.reserveC >= 0 ? `+${stats.reserveC.toFixed(1)}` : stats.reserveC.toFixed(1)} K
          </div>
          <div className="mt-0.5 text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
            Abstand bis Warnschwelle ({warnC} °C)
          </div>
        </div>
      </div>

      {/* Interactive Series Bar / Drive Selector */}
      <div className="px-6 py-3 border-b border-slate-100 dark:border-white/[0.08] bg-slate-50/60 dark:bg-[#050505] flex flex-wrap items-center justify-between gap-3">
        {viewMode === 'fleet' ? (
          <div className="flex flex-wrap items-center gap-2">
            {nvmeDisks.map((disk, idx) => {
              const color = DRIVE_PALETTE[idx % DRIVE_PALETTE.length];
              const isHidden = Boolean(hiddenDiskIds[disk.id]);
              const isSelected = disk.id === activeNvmeDisk?.id;
              const liveTemp = Number(
                fleetSeries[fleetSeries.length - 1]?.[disk.id] ?? disk.temperatureC
              );

              return (
                <div
                  key={disk.id}
                  className={`inline-flex items-center rounded-lg border text-xs transition-colors ${
                    isSelected
                      ? 'border-[#0078D4] bg-[#0078D4]/8 dark:bg-[#4CC2FF]/12 text-slate-900 dark:text-white'
                      : 'border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0A0A0A] text-slate-700 dark:text-slate-300'
                  } ${isHidden ? 'opacity-50' : ''}`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectDisk(disk.id)}
                    className="inline-flex items-center gap-2 px-2.5 py-1.5 text-left"
                    title="Laufwerk im SMART-Inspektor fokussieren"
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-sm shrink-0"
                      style={{ backgroundColor: color }}
                    />
                    <span className="font-mono font-semibold">{disk.devicePath}</span>
                    <span className="hidden sm:inline text-slate-500 dark:text-slate-400 truncate max-w-[130px]">
                      {disk.model.replace(/^Samsung\s+SSD\s+/i, '').replace(/^WD\s+/i, '')}
                    </span>
                    <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                      {liveTemp.toFixed(1)} °C
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleDiskVisibility(disk.id)}
                    className="px-2 py-1.5 border-l border-slate-200 dark:border-white/[0.1] text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                    title={isHidden ? 'Kurve einblenden' : 'Kurve ausblenden'}
                    aria-label={
                      isHidden
                        ? `${disk.devicePath} einblenden`
                        : `${disk.devicePath} ausblenden`
                    }
                  >
                    {isHidden ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3 w-full">
            {/* Drive switcher for Sensor Detail */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mr-1">
                Laufwerk:
              </span>
              {nvmeDisks.map((disk) => {
                const isSelected = disk.id === activeNvmeDisk?.id;
                return (
                  <button
                    key={disk.id}
                    type="button"
                    onClick={() => onSelectDisk(disk.id)}
                    className={`px-2.5 py-1 text-xs font-mono rounded-lg border transition-colors ${
                      isSelected
                        ? 'border-[#0078D4] bg-[#0078D4] text-white'
                        : 'border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0A0A0A] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06]'
                    }`}
                  >
                    {disk.devicePath} ({disk.temperatureC} °C)
                  </button>
                );
              })}
            </div>

            {/* Individual thermal channel toggles */}
            <div className="flex flex-wrap items-center gap-2">
              {[
                { key: 'composite', label: 'Composite', color: SENSOR_COLORS.composite },
                { key: 'controller', label: 'Sensor 1 (Controller)', color: SENSOR_COLORS.controller },
                { key: 'nand', label: 'Sensor 2 (NAND)', color: SENSOR_COLORS.nand },
                { key: 'movingAvg', label: 'Ø Trend', color: SENSOR_COLORS.movingAvg },
              ].map((ch) => {
                const hidden = Boolean(hiddenSensors[ch.key]);
                return (
                  <button
                    key={ch.key}
                    type="button"
                    onClick={() => toggleSensorVisibility(ch.key)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-lg border transition-colors ${
                      hidden
                        ? 'border-slate-200 dark:border-white/[0.08] text-slate-400 opacity-50'
                        : 'border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0A0A0A] text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    <span
                      className="w-2.5 h-1 rounded-full shrink-0"
                      style={{ backgroundColor: ch.color }}
                    />
                    {ch.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Main Recharts Canvas */}
      <div className="px-4 sm:px-6 pt-5 pb-4">
        <div className="h-[310px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              data={viewMode === 'fleet' ? fleetSeries : sensorDetailSeries}
              margin={{ top: 10, right: 16, left: 0, bottom: showBrush ? 8 : 2 }}
            >
              <defs>
                {nvmeDisks.map((disk, idx) => {
                  const color = DRIVE_PALETTE[idx % DRIVE_PALETTE.length];
                  return (
                    <linearGradient
                      key={`grad-${disk.id}`}
                      id={`nvmeTempGrad-${disk.id}`}
                      x1="0"
                      y1="0"
                      x2="0"
                      y2="1"
                    >
                      <stop offset="5%" stopColor={color} stopOpacity={isDark ? 0.34 : 0.24} />
                      <stop offset="95%" stopColor={color} stopOpacity={0.01} />
                    </linearGradient>
                  );
                })}
                <linearGradient id="nvmeGradComposite" x1="0" y1="0" x2="0" y2="1">
                  <stop
                    offset="5%"
                    stopColor={SENSOR_COLORS.composite}
                    stopOpacity={isDark ? 0.35 : 0.25}
                  />
                  <stop offset="95%" stopColor={SENSOR_COLORS.composite} stopOpacity={0.02} />
                </linearGradient>
                <linearGradient id="nvmeGradController" x1="0" y1="0" x2="0" y2="1">
                  <stop
                    offset="5%"
                    stopColor={SENSOR_COLORS.controller}
                    stopOpacity={isDark ? 0.28 : 0.2}
                  />
                  <stop offset="95%" stopColor={SENSOR_COLORS.controller} stopOpacity={0.01} />
                </linearGradient>
                <linearGradient id="nvmeGradNand" x1="0" y1="0" x2="0" y2="1">
                  <stop
                    offset="5%"
                    stopColor={SENSOR_COLORS.nand}
                    stopOpacity={isDark ? 0.26 : 0.18}
                  />
                  <stop offset="95%" stopColor={SENSOR_COLORS.nand} stopOpacity={0.01} />
                </linearGradient>
              </defs>

              <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />

              <XAxis
                dataKey="time"
                tick={{ fill: axisTickColor, fontSize: 11, fontFamily: 'ui-monospace, monospace' }}
                tickLine={false}
                axisLine={{ stroke: gridColor }}
                minTickGap={28}
              />

              <YAxis
                domain={yDomain}
                unit=" °C"
                width={52}
                tick={{ fill: axisTickColor, fontSize: 11, fontFamily: 'ui-monospace, monospace' }}
                tickLine={false}
                axisLine={false}
              />

              <Tooltip
                content={<NvmeTemperatureTooltip warnC={warnC} critC={critC} />}
                cursor={{
                  stroke: isDark ? 'rgba(255,255,255,0.25)' : 'rgba(15,23,42,0.22)',
                  strokeWidth: 1,
                  strokeDasharray: '4 4',
                }}
              />

              {showThresholds && (
                <>
                  <ReferenceArea
                    y1={warnC}
                    y2={critC}
                    fill="#F59E0B"
                    fillOpacity={isDark ? 0.06 : 0.07}
                  />
                  <ReferenceLine
                    y={warnC}
                    stroke="#F59E0B"
                    strokeDasharray="5 4"
                    strokeWidth={1.3}
                    label={{
                      value: `Warn ${warnC} °C`,
                      position: 'insideTopRight',
                      fill: isDark ? '#FBBF24' : '#B45309',
                      fontSize: 10,
                      fontFamily: 'ui-monospace, monospace',
                    }}
                  />
                  <ReferenceLine
                    y={critC}
                    stroke="#EF4444"
                    strokeDasharray="5 4"
                    strokeWidth={1.4}
                    label={{
                      value: `Krit ${critC} °C`,
                      position: 'insideTopRight',
                      fill: isDark ? '#F87171' : '#B91C1C',
                      fontSize: 10,
                      fontFamily: 'ui-monospace, monospace',
                    }}
                  />
                </>
              )}

              {viewMode === 'fleet'
                ? nvmeDisks.map((disk, idx) => {
                    if (hiddenDiskIds[disk.id]) return null;
                    const color = DRIVE_PALETTE[idx % DRIVE_PALETTE.length];
                    const isFocused = disk.id === activeNvmeDisk?.id;
                    const strokeWidth = isFocused ? 2.6 : 1.75;

                    if (chartStyle === 'area') {
                      return (
                        <Area
                          key={disk.id}
                          type="monotone"
                          dataKey={disk.id}
                          name={disk.devicePath}
                          stroke={color}
                          strokeWidth={strokeWidth}
                          fill={`url(#nvmeTempGrad-${disk.id})`}
                          dot={false}
                          activeDot={{ r: 4.5, strokeWidth: 2, stroke: isDark ? '#0A0A0A' : '#FFFFFF' }}
                          isAnimationActive={false}
                        />
                      );
                    }

                    return (
                      <Line
                        key={disk.id}
                        type="monotone"
                        dataKey={disk.id}
                        name={disk.devicePath}
                        stroke={color}
                        strokeWidth={strokeWidth}
                        dot={false}
                        activeDot={{ r: 4.5, strokeWidth: 2, stroke: isDark ? '#0A0A0A' : '#FFFFFF' }}
                        isAnimationActive={false}
                      />
                    );
                  })
                : (
                  <>
                    {!hiddenSensors.controller &&
                      (chartStyle === 'area' ? (
                        <Area
                          type="monotone"
                          dataKey="controller"
                          name="Sensor 1 (Controller)"
                          stroke={SENSOR_COLORS.controller}
                          strokeWidth={2}
                          fill="url(#nvmeGradController)"
                          dot={false}
                          activeDot={{ r: 4, strokeWidth: 2, stroke: isDark ? '#0A0A0A' : '#FFFFFF' }}
                          isAnimationActive={false}
                        />
                      ) : (
                        <Line
                          type="monotone"
                          dataKey="controller"
                          name="Sensor 1 (Controller)"
                          stroke={SENSOR_COLORS.controller}
                          strokeWidth={2}
                          dot={false}
                          activeDot={{ r: 4, strokeWidth: 2, stroke: isDark ? '#0A0A0A' : '#FFFFFF' }}
                          isAnimationActive={false}
                        />
                      ))}

                    {!hiddenSensors.composite &&
                      (chartStyle === 'area' ? (
                        <Area
                          type="monotone"
                          dataKey="composite"
                          name="Composite Temp"
                          stroke={SENSOR_COLORS.composite}
                          strokeWidth={2.5}
                          fill="url(#nvmeGradComposite)"
                          dot={false}
                          activeDot={{ r: 4.5, strokeWidth: 2, stroke: isDark ? '#0A0A0A' : '#FFFFFF' }}
                          isAnimationActive={false}
                        />
                      ) : (
                        <Line
                          type="monotone"
                          dataKey="composite"
                          name="Composite Temp"
                          stroke={SENSOR_COLORS.composite}
                          strokeWidth={2.5}
                          dot={false}
                          activeDot={{ r: 4.5, strokeWidth: 2, stroke: isDark ? '#0A0A0A' : '#FFFFFF' }}
                          isAnimationActive={false}
                        />
                      ))}

                    {!hiddenSensors.nand &&
                      (chartStyle === 'area' ? (
                        <Area
                          type="monotone"
                          dataKey="nand"
                          name="Sensor 2 (NAND)"
                          stroke={SENSOR_COLORS.nand}
                          strokeWidth={1.85}
                          fill="url(#nvmeGradNand)"
                          dot={false}
                          activeDot={{ r: 4, strokeWidth: 2, stroke: isDark ? '#0A0A0A' : '#FFFFFF' }}
                          isAnimationActive={false}
                        />
                      ) : (
                        <Line
                          type="monotone"
                          dataKey="nand"
                          name="Sensor 2 (NAND)"
                          stroke={SENSOR_COLORS.nand}
                          strokeWidth={1.85}
                          dot={false}
                          activeDot={{ r: 4, strokeWidth: 2, stroke: isDark ? '#0A0A0A' : '#FFFFFF' }}
                          isAnimationActive={false}
                        />
                      ))}

                    {!hiddenSensors.movingAvg && (
                      <Line
                        type="monotone"
                        dataKey="movingAvg"
                        name="Gleitender Ø (5P)"
                        stroke={SENSOR_COLORS.movingAvg}
                        strokeWidth={1.5}
                        strokeDasharray="4 4"
                        dot={false}
                        isAnimationActive={false}
                      />
                    )}
                  </>
                )}

              {showBrush && (
                <Brush
                  dataKey="time"
                  height={24}
                  stroke="#0078D4"
                  fill={isDark ? '#050505' : '#F8FAFC'}
                  travellerWidth={8}
                />
              )}
            </ComposedChart>
          </ResponsiveContainer>
        </div>

        {/* Footer Telemetry Hint */}
        <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
          <span className="font-mono">
            Quelle: smartctl -a /dev/nvme* · nvme-cli smart-log · hwmon/nvme
          </span>
          <span className="font-mono tabular-nums">
            {viewMode === 'fleet'
              ? 'Klick auf ein Laufwerk oben hebt die Kurve hervor & synchronisiert die Detailansicht'
              : `Aktiver Sensor-Fokus: ${activeNvmeDisk?.devicePath ?? '—'} (${activeNvmeDisk?.model ?? '—'})`}
          </span>
        </div>
      </div>
    </section>
  );
};
