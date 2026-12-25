import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Cpu,
  Flame,
  Gauge,
  Pause,
  Play,
  Search,
  ShieldCheck,
  AlertTriangle,
  Thermometer,
} from 'lucide-react';
import { DiskDevice, NasState } from '../../types/nas';
import { LiveConnectionMode } from '../../utils/liveHostClient';
import { useLiveTelemetryBus } from '../../hooks/useLiveTelemetryBus';

interface NvmeSmartInspectorWidgetProps {
  state: NasState;
  connectionMode?: LiveConnectionMode;
  selectedDiskId: string;
  onSelectDisk: (diskId: string) => void;
}

type TempWindow = '15m' | '1h' | '24h';
type AttrCategory = 'all' | 'wear' | 'thermal' | 'errors' | 'io';

interface TempPoint {
  label: string;
  tempC: number;
}

interface SemicircleGaugeProps {
  valuePct: number;
  displayValue: string;
  title: string;
  subtitle: string;
  detailLine: string;
  strokeColor: string;
  warnMarkerPct?: number;
  critMarkerPct?: number;
}

const SemicircleGauge: React.FC<SemicircleGaugeProps> = ({
  valuePct,
  displayValue,
  title,
  subtitle,
  detailLine,
  strokeColor,
  warnMarkerPct,
  critMarkerPct,
}) => {
  const clamped = Math.max(0, Math.min(100, valuePct));
  const r = 46;
  const cx = 64;
  const cy = 58;
  const circumference = Math.PI * r;
  const dashOffset = circumference * (1 - clamped / 100);

  const markerCoords = (pct: number) => {
    const angle = Math.PI * (1 - pct / 100);
    return {
      x1: cx + (r - 6) * Math.cos(angle),
      y1: cy - (r - 6) * Math.sin(angle),
      x2: cx + (r + 6) * Math.cos(angle),
      y2: cy - (r + 6) * Math.sin(angle),
    };
  };

  return (
    <div className="p-4 rounded-xl bg-slate-50/70 dark:bg-[#050505] border border-slate-200/80 dark:border-white/[0.08] flex flex-col items-center text-center">
      <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{title}</div>
      <svg viewBox="0 0 128 74" className="w-36 h-20 mt-1 overflow-visible" role="img" aria-label={`${title}: ${displayValue}`}>
        {/* Background Arc */}
        <path
          d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
          fill="none"
          className="stroke-slate-200 dark:stroke-white/[0.1]"
          strokeWidth="8"
          strokeLinecap="round"
        />
        {/* Value Arc */}
        <path
          d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
          fill="none"
          stroke={strokeColor}
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          style={{ transition: 'stroke-dashoffset 320ms ease' }}
        />
        {warnMarkerPct !== undefined && (() => {
          const m = markerCoords(warnMarkerPct);
          return <line x1={m.x1} y1={m.y1} x2={m.x2} y2={m.y2} stroke="#f59e0b" strokeWidth="1.6" />;
        })()}
        {critMarkerPct !== undefined && (() => {
          const m = markerCoords(critMarkerPct);
          return <line x1={m.x1} y1={m.y1} x2={m.x2} y2={m.y2} stroke="#ef4444" strokeWidth="1.6" />;
        })()}
        <text
          x={cx}
          y={cy - 6}
          textAnchor="middle"
          className="fill-slate-900 dark:fill-white text-[18px] font-mono font-semibold"
        >
          {displayValue}
        </text>
        <text
          x={cx}
          y={cy + 9}
          textAnchor="middle"
          className="fill-slate-500 dark:fill-slate-400 text-[9.5px] font-mono"
        >
          {subtitle}
        </text>
      </svg>
      <div className="mt-1 text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300">
        {detailLine}
      </div>
    </div>
  );
};

function buildInitialTempHistory(baseTempC: number, seed: number, windowMode: TempWindow): TempPoint[] {
  const count = 16;
  const points: TempPoint[] = [];
  for (let i = 0; i < count; i++) {
    const idxFromEnd = count - 1 - i;
    const wave =
      Math.sin((i + seed * 1.7) * 0.65) * 2.1 +
      Math.cos((i + seed) * 0.35) * 1.4 +
      (windowMode === '24h' ? Math.sin(i * 0.4) * 2.5 : 0);
    const val = Math.max(24, Math.min(78, Math.round((baseTempC + wave) * 10) / 10));
    let label = 'Jetzt';
    if (idxFromEnd > 0) {
      if (windowMode === '15m') label = `-${idxFromEnd}m`;
      else if (windowMode === '1h') label = `-${idxFromEnd * 4}m`;
      else label = `-${Math.round(idxFromEnd * 1.5)}h`;
    }
    points.push({ label, tempC: idxFromEnd === 0 ? baseTempC : val });
  }
  return points;
}

export const NvmeSmartInspectorWidget: React.FC<NvmeSmartInspectorWidgetProps> = ({
  state,
  connectionMode = 'preview',
  selectedDiskId,
  onSelectDisk,
}) => {
  const isLiveHost = connectionMode === 'live-host';
  const nvmeDisks = useMemo(
    () => state.disks.filter((d) => Boolean(d.nvmeLog)),
    [state.disks]
  );

  const [activeNvmeId, setActiveNvmeId] = useState<string>(() => {
    const match = nvmeDisks.find((d) => d.id === selectedDiskId);
    return match?.id ?? nvmeDisks[0]?.id ?? '';
  });
  const [tempWindow, setTempWindow] = useState<TempWindow>('1h');
  const [liveSampling, setLiveSampling] = useState(true);
  const [attrCategory, setAttrCategory] = useState<AttrCategory>('all');
  const [attrQuery, setAttrQuery] = useState('');
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [histories, setHistories] = useState<Record<string, TempPoint[]>>({});

  // Keep synced when user selects an NVMe disk in the main inventory table
  useEffect(() => {
    if (nvmeDisks.some((d) => d.id === selectedDiskId)) {
      setActiveNvmeId(selectedDiskId);
    }
  }, [selectedDiskId, nvmeDisks]);

  const nvmeWarnC = state.lmSensors?.alertThresholds?.nvmeWarnC ?? 65;
  const nvmeCritC = state.lmSensors?.alertThresholds?.nvmeCritC ?? 75;

  const getLiveTempForDisk = (disk: DiskDevice) => {
    const sensor = (state.lmSensors?.sensors ?? []).find(
      (s) => s.category === 'nvme' && s.deviceRef === disk.devicePath
    );
    return sensor?.currentC ?? disk.temperatureC;
  };

  // Seed temperature histories per disk & timeframe
  useEffect(() => {
    const next: Record<string, TempPoint[]> = {};
    nvmeDisks.forEach((disk, idx) => {
      const base = getLiveTempForDisk(disk);
      next[disk.id] = isLiveHost
        ? [{ label: 'Jetzt', tempC: base }]
        : buildInitialTempHistory(base, idx + 1, tempWindow);
    });
    setHistories(next);
    setHoveredIdx(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tempWindow, nvmeDisks.length, isLiveHost]);

  const telemetryBus = useLiveTelemetryBus(
    liveSampling && isLiveHost ? 'live-host' : 'preview',
    3500,
    24
  );

  // Live sampling: 1s SSE telemetry bus in live-host mode, synthetic in preview
  useEffect(() => {
    if (!liveSampling || nvmeDisks.length === 0) return;
    if (isLiveHost) {
      if (telemetryBus.history.length === 0) return;
      const recent = telemetryBus.history.slice(-24);
      const next: Record<string, TempPoint[]> = {};
      nvmeDisks.forEach((disk) => {
        const fallbackTemp = getLiveTempForDisk(disk);
        const pts = recent.map((pt, idx) => ({
          label: idx === recent.length - 1 ? 'Jetzt' : pt.label,
          tempC: pt.nvmeTemps?.[disk.devicePath] ?? fallbackTemp,
        }));
        next[disk.id] = pts.length > 0 ? pts : [{ label: 'Jetzt', tempC: fallbackTemp }];
      });
      setHistories(next);
      return;
    }

    const timer = window.setInterval(() => {
      setHistories((prev) => {
        const updated: Record<string, TempPoint[]> = { ...prev };
        nvmeDisks.forEach((disk) => {
          const base = getLiveTempForDisk(disk);
          const list = prev[disk.id] ?? buildInitialTempHistory(base, 1, tempWindow);
          const lastVal = list[list.length - 1]?.tempC ?? base;
          const drift = (Math.random() - 0.48) * 1.4 + (base - lastVal) * 0.25;
          const nextVal = Math.max(25, Math.min(79, Math.round((lastVal + drift) * 10) / 10));
          updated[disk.id] = [
            ...list.slice(1).map((pt, i) => ({
              ...pt,
              label:
                tempWindow === '15m'
                  ? `-${list.length - 1 - i}m`
                  : tempWindow === '1h'
                  ? `-${(list.length - 1 - i) * 4}m`
                  : `-${Math.round((list.length - 1 - i) * 1.5)}h`,
            })),
            { label: 'Jetzt', tempC: nextVal },
          ];
        });
        return updated;
      });
    }, 2800);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveSampling, tempWindow, nvmeDisks, isLiveHost, telemetryBus.history]);

  const activeDisk = nvmeDisks.find((d) => d.id === activeNvmeId) ?? nvmeDisks[0];
  if (!activeDisk || !activeDisk.nvmeLog) return null;

  const log = activeDisk.nvmeLog;
  const wearPct = log.percentageUsed ?? 0;
  const remainingLifePct = Math.max(0, 100 - wearPct);
  const ratedTbwTb = log.ratedTbwTb ?? Math.round((activeDisk.capacityGb / 1000) * 1800);
  const tbwUsedPct = ratedTbwTb > 0 ? Math.min(100, (log.dataUnitsWrittenTb / ratedTbwTb) * 100) : wearPct;
  const dwpd = log.dwpdRating ?? 1.0;
  const waf = log.nandWriteAmplification ?? 1.25;
  const estMonths =
    log.estimatedRemainingLifeMonths ??
    Math.max(12, Math.round((remainingLifePct / Math.max(1, wearPct)) * 12));

  const activeSeries =
    histories[activeDisk.id] ??
    (isLiveHost
      ? [{ label: 'Jetzt', tempC: getLiveTempForDisk(activeDisk) }]
      : buildInitialTempHistory(getLiveTempForDisk(activeDisk), 1, tempWindow));

  const currentTemp = activeSeries[activeSeries.length - 1]?.tempC ?? getLiveTempForDisk(activeDisk);
  const minTemp = Math.min(...activeSeries.map((p) => p.tempC));
  const maxTemp = Math.max(...activeSeries.map((p) => p.tempC));
  const avgTemp = Number(
    (activeSeries.reduce((sum, p) => sum + p.tempC, 0) / activeSeries.length).toFixed(1)
  );

  // Build NVMe SMART Log Page 0x02 Inspector Rows with Hex Offsets & Categories
  const smartRows = useMemo(() => {
    const n = activeDisk.nvmeLog!;
    const rows: Array<{
      offset: string;
      key: string;
      label: string;
      category: Exclude<AttrCategory, 'all'>;
      rawValue: string;
      threshold: string;
      status: 'OK' | 'WARN' | 'CRIT';
    }> = [
      {
        offset: '0x00',
        key: 'critical_warning',
        label: 'Critical Warning Bitmask',
        category: 'errors',
        rawValue: n.criticalWarning,
        threshold: '0x00',
        status: n.criticalWarning === '0x00' ? 'OK' : 'CRIT',
      },
      {
        offset: '0x01',
        key: 'composite_temp',
        label: 'Composite Temperature (Live)',
        category: 'thermal',
        rawValue: `${currentTemp.toFixed(1)} °C (${Math.round(currentTemp + 273.15)} K)`,
        threshold: `< ${nvmeWarnC} °C`,
        status: currentTemp >= nvmeCritC ? 'CRIT' : currentTemp >= nvmeWarnC ? 'WARN' : 'OK',
      },
      {
        offset: '0x03',
        key: 'available_spare',
        label: 'Available Spare (NAND Reserve)',
        category: 'wear',
        rawValue: `${n.availableSparePct}%`,
        threshold: `>= ${n.availableSpareThresholdPct}%`,
        status:
          n.availableSparePct <= n.availableSpareThresholdPct
            ? 'CRIT'
            : n.availableSparePct <= n.availableSpareThresholdPct + 10
            ? 'WARN'
            : 'OK',
      },
      {
        offset: '0x05',
        key: 'percentage_used',
        label: 'Percentage Used (Wear-Level)',
        category: 'wear',
        rawValue: `${wearPct}% (${remainingLifePct}% Rest)`,
        threshold: '< 85%',
        status: wearPct >= 85 ? 'CRIT' : wearPct >= 65 ? 'WARN' : 'OK',
      },
      {
        offset: '0x20',
        key: 'data_units_read',
        label: 'Data Units Read (kumuliert)',
        category: 'io',
        rawValue: `${n.dataUnitsReadTb.toFixed(1)} TB`,
        threshold: 'Informativ',
        status: 'OK',
      },
      {
        offset: '0x30',
        key: 'data_units_written',
        label: 'Data Units Written (TBW)',
        category: 'wear',
        rawValue: `${n.dataUnitsWrittenTb.toFixed(1)} / ${ratedTbwTb.toLocaleString('de-DE')} TB`,
        threshold: `${tbwUsedPct.toFixed(1)}% TBW`,
        status: tbwUsedPct >= 90 ? 'CRIT' : tbwUsedPct >= 75 ? 'WARN' : 'OK',
      },
      {
        offset: '0x40',
        key: 'host_read_commands',
        label: 'Host Read / Write Commands',
        category: 'io',
        rawValue: `${(n.hostReadCommandsM ?? 0).toFixed(1)}M / ${(n.hostWriteCommandsM ?? 0).toFixed(1)}M`,
        threshold: `WAF ${waf.toFixed(2)}×`,
        status: waf > 2.5 ? 'WARN' : 'OK',
      },
      {
        offset: '0x60',
        key: 'controller_busy_time',
        label: 'Controller Busy Time',
        category: 'io',
        rawValue: `${(n.controllerBusyTimeMin ?? 0).toLocaleString('de-DE')} min`,
        threshold: `${activeDisk.powerOnHours.toLocaleString('de-DE')} h POH`,
        status: 'OK',
      },
      {
        offset: '0x70',
        key: 'power_cycles',
        label: 'Power Cycles / Unsafe Shutdowns',
        category: 'io',
        rawValue: `${n.powerCycles} / ${n.unsafeShutdowns}`,
        threshold: '<= 5 Unsafe',
        status: n.unsafeShutdowns > 5 ? 'WARN' : 'OK',
      },
      {
        offset: '0xA0',
        key: 'media_errors',
        label: 'Media & Data Integrity Errors',
        category: 'errors',
        rawValue: String(n.mediaErrors),
        threshold: '0',
        status: n.mediaErrors > 0 ? 'CRIT' : 'OK',
      },
      {
        offset: '0xB0',
        key: 'num_err_log_entries',
        label: 'Error Information Log Entries',
        category: 'errors',
        rawValue: String(n.errorLogEntries ?? 0),
        threshold: '0',
        status: (n.errorLogEntries ?? 0) > 10 ? 'CRIT' : (n.errorLogEntries ?? 0) > 0 ? 'WARN' : 'OK',
      },
      {
        offset: '0xC0',
        key: 'warning_temp_time',
        label: 'Warning / Critical Composite Temp Time',
        category: 'thermal',
        rawValue: `${n.warningCompositeTempMin ?? 0} min / ${n.criticalCompositeTempMin ?? 0} min`,
        threshold: '0 min',
        status:
          (n.criticalCompositeTempMin ?? 0) > 0
            ? 'CRIT'
            : (n.warningCompositeTempMin ?? 0) > 0
            ? 'WARN'
            : 'OK',
      },
      {
        offset: '0xD8',
        key: 'thermal_mgmt_t1_t2',
        label: 'Thermal Management Transitions (T1 / T2)',
        category: 'thermal',
        rawValue: `${n.thermalMgmtT1Count ?? 0}× / ${n.thermalMgmtT2Count ?? 0}×`,
        threshold: '0 / 0',
        status:
          (n.thermalMgmtT2Count ?? 0) > 0
            ? 'CRIT'
            : (n.thermalMgmtT1Count ?? 0) > 0
            ? 'WARN'
            : 'OK',
      },
    ];

    const q = attrQuery.trim().toLowerCase();
    return rows.filter((r) => {
      if (attrCategory !== 'all' && r.category !== attrCategory) return false;
      if (!q) return true;
      return (
        r.key.toLowerCase().includes(q) ||
        r.label.toLowerCase().includes(q) ||
        r.offset.toLowerCase().includes(q)
      );
    });
  }, [activeDisk, currentTemp, nvmeWarnC, nvmeCritC, wearPct, remainingLifePct, ratedTbwTb, tbwUsedPct, waf, attrCategory, attrQuery]);

  // Sparkline geometry for active NVMe
  const sparkW = 460;
  const sparkH = 116;
  const yMin = Math.min(25, Math.floor(minTemp - 4));
  const yMax = Math.max(nvmeWarnC + 4, Math.ceil(maxTemp + 5));

  const mapX = (idx: number, total: number) =>
    total <= 1 ? 0 : (idx / (total - 1)) * (sparkW - 16) + 8;
  const mapY = (val: number) =>
    sparkH - 16 - ((val - yMin) / Math.max(1, yMax - yMin)) * (sparkH - 28);

  const activePolyline = activeSeries
    .map((pt, idx) => `${mapX(idx, activeSeries.length).toFixed(1)},${mapY(pt.tempC).toFixed(1)}`)
    .join(' ');
  const activeArea = `8,${sparkH - 16} ${activePolyline} ${mapX(activeSeries.length - 1, activeSeries.length).toFixed(1)},${sparkH - 16}`;
  const warnLineY = mapY(nvmeWarnC);

  const inspectedPoint = hoveredIdx !== null ? activeSeries[hoveredIdx] : activeSeries[activeSeries.length - 1];

  const wearStroke = wearPct >= 85 ? '#ef4444' : wearPct >= 65 ? '#f59e0b' : '#10b981';
  const spareStroke =
    log.availableSparePct <= log.availableSpareThresholdPct + 10 ? '#f59e0b' : '#10b981';
  const tbwStroke = tbwUsedPct >= 85 ? '#ef4444' : tbwUsedPct >= 60 ? '#f59e0b' : '#1793D1';

  return (
    <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
      {/* Header Bar */}
      <div className="px-6 py-4 border-b border-slate-100 dark:border-white/[0.09] flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <Gauge className="w-4 h-4 mt-0.5 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
              NVMe SMART Attribute Inspector · Wear-Level Gauges &amp; Temperatur-Sparklines
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono">
              {activeDisk.devicePath} · {activeDisk.model} · {log.pcieLinkStatus ?? 'PCIe Gen4 x4'} · FW {activeDisk.firmware}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-[#141414] rounded-lg text-xs">
            {nvmeDisks.map((disk) => {
              const isSelected = disk.id === activeDisk.id;
              return (
                <button
                  key={disk.id}
                  type="button"
                  onClick={() => {
                    setActiveNvmeId(disk.id);
                    onSelectDisk(disk.id);
                  }}
                  className={`px-2.5 py-1 font-mono rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    isSelected
                      ? 'bg-white dark:bg-[#0A0A0A] text-[#0067C0] dark:text-[#4CC2FF] font-semibold shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {disk.devicePath.replace('/dev/', '')}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setLiveSampling((v) => !v)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] whitespace-nowrap shrink-0"
          >
            {liveSampling ? <Pause className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" /> : <Play className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />}
            {liveSampling ? 'Live' : 'Pausiert'}
          </button>
        </div>
      </div>

      {/* Top Visual Row: 3 Wear-Leveling Gauges + Live Temperature History Sparkline */}
      <div className="p-6 grid grid-cols-1 xl:grid-cols-12 gap-5 border-b border-slate-100 dark:border-white/[0.08]">
        {/* 3 Semicircular Wear-Level & Endurance Gauges */}
        <div className="xl:col-span-6 grid grid-cols-1 sm:grid-cols-3 gap-3">
          <SemicircleGauge
            valuePct={wearPct}
            displayValue={`${wearPct}%`}
            title="NAND Wear-Level"
            subtitle={`${remainingLifePct}% Rest`}
            detailLine={wearPct >= 65 ? 'Tausch einplanen' : 'Abnutzung im Soll'}
            strokeColor={wearStroke}
            warnMarkerPct={65}
            critMarkerPct={85}
          />
          <SemicircleGauge
            valuePct={log.availableSparePct}
            displayValue={`${log.availableSparePct}%`}
            title="Available Spare"
            subtitle={`Min ${log.availableSpareThresholdPct}%`}
            detailLine="Over-Provisioning aktiv"
            strokeColor={spareStroke}
            critMarkerPct={log.availableSpareThresholdPct}
          />
          <SemicircleGauge
            valuePct={tbwUsedPct}
            displayValue={`${tbwUsedPct.toFixed(1)}%`}
            title="TBW-Auslastung"
            subtitle={`~${estMonths} Mon.`}
            detailLine={`${log.dataUnitsWrittenTb.toFixed(0)}/${ratedTbwTb} TB · ${dwpd.toFixed(1)} DWPD`}
            strokeColor={tbwStroke}
            warnMarkerPct={75}
            critMarkerPct={90}
          />
        </div>

        {/* Temperature History Sparkline Panel */}
        <div className="xl:col-span-6 p-4 rounded-xl bg-slate-50/70 dark:bg-[#050505] border border-slate-200/80 dark:border-white/[0.08] flex flex-col justify-between">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Thermometer className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              <div>
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Temperaturverlauf ({activeDisk.devicePath})
                </div>
                <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {inspectedPoint?.label}:{' '}
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {inspectedPoint?.tempC.toFixed(1)} °C
                  </span>{' '}
                  · Min {minTemp.toFixed(1)} °C · Ø {avgTemp.toFixed(1)} °C · Max {maxTemp.toFixed(1)} °C
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1 p-0.5 bg-slate-200/70 dark:bg-[#141414] rounded-md text-[11px]">
              {(['15m', '1h', '24h'] as const).map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => setTempWindow(w)}
                  className={`px-2 py-0.5 rounded font-mono transition-colors ${
                    tempWindow === w
                      ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 font-semibold shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {w}
                </button>
              ))}
            </div>
          </div>

          {/* Primary Interactive Sparkline */}
          <div className="mt-2.5">
            <svg
              viewBox={`0 0 ${sparkW} ${sparkH}`}
              className="w-full h-28 overflow-visible"
              onMouseLeave={() => setHoveredIdx(null)}
              role="img"
              aria-label={`Temperatur-Sparkline für ${activeDisk.devicePath}`}
            >
              {/* Warning Threshold Line */}
              <line
                x1="8"
                y1={warnLineY}
                x2={sparkW - 8}
                y2={warnLineY}
                stroke="#f59e0b"
                strokeOpacity="0.6"
                strokeDasharray="4 4"
                strokeWidth="1"
              />
              <text
                x={sparkW - 10}
                y={warnLineY - 3}
                textAnchor="end"
                className="fill-amber-600 dark:fill-amber-400 text-[9px] font-mono"
              >
                Warn {nvmeWarnC} °C
              </text>

              <polygon points={activeArea} fill="#1793D1" fillOpacity="0.14" />
              <polyline
                fill="none"
                stroke="#1793D1"
                strokeWidth="2.2"
                strokeLinejoin="round"
                strokeLinecap="round"
                points={activePolyline}
              />

              {/* Interactive Hit Points */}
              {activeSeries.map((pt, idx) => {
                const cx = mapX(idx, activeSeries.length);
                const cy = mapY(pt.tempC);
                const isActive = hoveredIdx === idx || (hoveredIdx === null && idx === activeSeries.length - 1);
                return (
                  <g
                    key={`${pt.label}-${idx}`}
                    onMouseEnter={() => setHoveredIdx(idx)}
                    className="cursor-crosshair"
                  >
                    <rect x={cx - 12} y={0} width={24} height={sparkH} fill="transparent" />
                    <circle
                      cx={cx}
                      cy={cy}
                      r={isActive ? 3.8 : 2}
                      className={
                        pt.tempC >= nvmeWarnC
                          ? 'fill-amber-500'
                          : isActive
                          ? 'fill-[#0067C0] dark:fill-[#4CC2FF]'
                          : 'fill-[#1793D1]/60'
                      }
                    />
                  </g>
                );
              })}

              {/* X-axis endpoints */}
              <text x="8" y={sparkH - 2} className="fill-slate-400 dark:fill-slate-500 text-[9px] font-mono">
                {activeSeries[0]?.label}
              </text>
              <text x={sparkW - 8} y={sparkH - 2} textAnchor="end" className="fill-slate-400 dark:fill-slate-500 text-[9px] font-mono">
                Jetzt
              </text>
            </svg>
          </div>

          {/* Mini Fleet Sparkline Comparison Strip */}
          {nvmeDisks.length > 1 && (
            <div className="mt-2 pt-2.5 border-t border-slate-200/70 dark:border-white/[0.08] grid grid-cols-1 sm:grid-cols-3 gap-2">
              {nvmeDisks.map((disk, dIdx) => {
                const series =
                  histories[disk.id] ?? buildInitialTempHistory(getLiveTempForDisk(disk), dIdx + 1, tempWindow);
                const cur = series[series.length - 1]?.tempC ?? disk.temperatureC;
                const sMin = Math.min(...series.map((p) => p.tempC)) - 1;
                const sMax = Math.max(...series.map((p) => p.tempC)) + 1;
                const miniPts = series
                  .map((p, i) => {
                    const x = (i / Math.max(1, series.length - 1)) * 68;
                    const y = 18 - ((p.tempC - sMin) / Math.max(1, sMax - sMin)) * 16;
                    return `${x.toFixed(1)},${y.toFixed(1)}`;
                  })
                  .join(' ');
                const selected = disk.id === activeDisk.id;
                return (
                  <button
                    key={disk.id}
                    type="button"
                    onClick={() => {
                      setActiveNvmeId(disk.id);
                      onSelectDisk(disk.id);
                    }}
                    className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border text-left transition-colors ${
                      selected
                        ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-white dark:bg-[#0A0A0A]'
                        : 'border-slate-200/70 dark:border-white/[0.07] hover:bg-white/70 dark:hover:bg-white/[0.03]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-[10.5px] font-mono font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {disk.devicePath.replace('/dev/', '')}
                      </div>
                      <div className="text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {cur.toFixed(0)} °C · {disk.nvmeLog?.percentageUsed ?? 0}% Wear
                      </div>
                    </div>
                    <svg viewBox="0 0 68 20" className="w-16 h-5 shrink-0">
                      <polyline
                        fill="none"
                        stroke={cur >= nvmeWarnC ? '#f59e0b' : '#1793D1'}
                        strokeWidth="1.6"
                        strokeLinejoin="round"
                        points={miniPts}
                      />
                    </svg>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Filterable NVMe SMART Log Page 0x02 Attribute Inspector */}
      <div className="p-6 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 text-xs">
            {(
              [
                { id: 'all', label: 'Alle Attribute' },
                { id: 'wear', label: 'Verschleiß & NAND' },
                { id: 'thermal', label: 'Thermik' },
                { id: 'errors', label: 'Fehler & Integrität' },
                { id: 'io', label: 'I/O & Strom' },
              ] as const
            ).map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setAttrCategory(cat.id)}
                className={`px-2.5 py-1 rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                  attrCategory === cat.id
                    ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/10 dark:bg-[#4CC2FF]/15 text-[#0067C0] dark:text-[#4CC2FF] font-semibold'
                    : 'border-slate-200 dark:border-white/[0.09] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-56">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={attrQuery}
              onChange={(e) => setAttrQuery(e.target.value)}
              placeholder="Attribut oder Offset (0x05)..."
              className="w-full pl-8 pr-3 py-1.5 text-xs font-mono bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.12] rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
            />
          </div>
        </div>

        <div className="overflow-x-auto rounded-lg border border-slate-200/80 dark:border-white/[0.08]">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-[#050505] text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-white/[0.08]">
              <tr>
                <th className="py-2 px-3.5 font-medium">Offset</th>
                <th className="py-2 px-3.5 font-medium">NVMe Attribut</th>
                <th className="py-2 px-3.5 font-medium">Beschreibung</th>
                <th className="py-2 px-3.5 font-medium text-right">Wert</th>
                <th className="py-2 px-3.5 font-medium text-right">Referenz</th>
                <th className="py-2 px-3.5 font-medium text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06] font-mono tabular-nums">
              {smartRows.map((row) => (
                <tr
                  key={row.offset}
                  className={
                    row.status === 'CRIT'
                      ? 'bg-rose-50/70 dark:bg-rose-950/20'
                      : row.status === 'WARN'
                      ? 'bg-amber-50/70 dark:bg-amber-950/15'
                      : 'hover:bg-slate-50/70 dark:hover:bg-white/[0.03]'
                  }
                >
                  <td className="py-2 px-3.5 text-slate-400 dark:text-slate-500">{row.offset}</td>
                  <td className="py-2 px-3.5 text-[#0067C0] dark:text-[#4CC2FF] font-medium">{row.key}</td>
                  <td className="py-2 px-3.5 font-sans text-slate-700 dark:text-slate-300">{row.label}</td>
                  <td className="py-2 px-3.5 text-right font-semibold text-slate-900 dark:text-slate-100">
                    {row.rawValue}
                  </td>
                  <td className="py-2 px-3.5 text-right text-slate-500 dark:text-slate-400">{row.threshold}</td>
                  <td className="py-2 px-3.5 text-right font-sans font-semibold">
                    <span
                      className={`inline-flex items-center gap-1 ${
                        row.status === 'CRIT'
                          ? 'text-rose-600 dark:text-rose-400'
                          : row.status === 'WARN'
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {row.status === 'OK' ? (
                        <ShieldCheck className="w-3 h-3" />
                      ) : (
                        <AlertTriangle className="w-3 h-3" />
                      )}
                      {row.status === 'OK' ? 'Normal' : row.status === 'WARN' ? 'Beobachten' : 'Kritisch'}
                    </span>
                  </td>
                </tr>
              ))}
              {smartRows.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-6 text-center font-sans text-slate-500 dark:text-slate-400">
                    Keine NVMe SMART-Attribute passend zum Filter gefunden.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
          <span className="inline-flex items-center gap-1.5">
            <Cpu className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
            nvme smart-log {activeDisk.devicePath} · Log Page 0x02
          </span>
          <span className="inline-flex items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <Flame className="w-3 h-3 text-amber-500" />
              T1/T2: {log.thermalMgmtT1Count ?? 0}/{log.thermalMgmtT2Count ?? 0}
            </span>
            <span className="inline-flex items-center gap-1">
              <Activity className="w-3 h-3 text-[#0067C0] dark:text-[#4CC2FF]" />
              WAF {waf.toFixed(2)}× · Pool {activeDisk.poolName ?? 'Unzugewiesen'}
            </span>
          </span>
        </div>
      </div>
    </section>
  );
};
