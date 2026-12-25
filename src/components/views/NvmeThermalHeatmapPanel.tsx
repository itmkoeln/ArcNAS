import React, { useEffect, useMemo, useState } from 'react';
import {
  Flame,
  Grid2x2,
  Clock,
  Wind,
  HardDrive,
  AlertTriangle,
  Thermometer,
  Activity,
} from 'lucide-react';
import {
  DiskDevice,
  FanPwmSensor,
  HardwareSensorReading,
  LmSensorsConfig,
} from '../../types/nas';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface NvmeThermalHeatmapPanelProps {
  nvmeSensors: HardwareSensorReading[];
  disks: DiskDevice[];
  fans: FanPwmSensor[];
  ambientTempC: number;
  unit: 'C' | 'F';
  thresholds: LmSensorsConfig['alertThresholds'];
  onOpenSmartCtl?: () => void;
  initialViewMode?: DualViewMode;
  onNotify?: (msg: string) => void;
}

interface ThermalTrackRow {
  id: string;
  sensorId: string;
  devicePath: string;
  model: string;
  poolName: string;
  chip: string;
  zoneLabel: string;
  currentC: number;
  maxC: number;
  wearPct: number;
  throttlingT1: number;
  throttlingT2: number;
  historyC: number[];
}

function formatTemp(celsius: number, unit: 'C' | 'F'): string {
  const val = unit === 'F' ? celsius * 1.8 + 32 : celsius;
  return `${val.toFixed(1)} °${unit}`;
}

function formatDelta(deltaC: number, unit: 'C' | 'F'): string {
  const val = unit === 'F' ? deltaC * 1.8 : deltaC;
  return `${val >= 0 ? '+' : ''}${val.toFixed(1)} °${unit}`;
}

// Perceptual thermal color mapping calibrated for high legibility on both Light & OLED Dark
function getHeatCellStyle(tempC: number, warnC: number, critC: number): {
  bg: string;
  text: string;
  border: string;
  levelLabel: string;
} {
  if (tempC >= critC) {
    return {
      bg: 'rgba(220, 38, 38, 0.88)',
      text: '#FFFFFF',
      border: 'rgba(248, 113, 113, 0.7)',
      levelLabel: 'Kritisch',
    };
  }
  if (tempC >= warnC) {
    return {
      bg: 'rgba(234, 88, 12, 0.84)',
      text: '#FFFFFF',
      border: 'rgba(251, 146, 60, 0.65)',
      levelLabel: 'Warnung',
    };
  }
  if (tempC >= 52) {
    return {
      bg: 'rgba(217, 119, 6, 0.78)',
      text: '#FFFFFF',
      border: 'rgba(251, 191, 36, 0.55)',
      levelLabel: 'Erhöht',
    };
  }
  if (tempC >= 44) {
    return {
      bg: 'rgba(202, 138, 4, 0.64)',
      text: '#FFFFFF',
      border: 'rgba(234, 179, 8, 0.45)',
      levelLabel: 'Warm',
    };
  }
  if (tempC >= 38) {
    return {
      bg: 'rgba(16, 185, 129, 0.68)',
      text: '#FFFFFF',
      border: 'rgba(52, 211, 153, 0.45)',
      levelLabel: 'Optimal',
    };
  }
  return {
    bg: 'rgba(2, 132, 199, 0.72)',
    text: '#FFFFFF',
    border: 'rgba(56, 189, 248, 0.45)',
    levelLabel: 'Kühl',
  };
}

const BUCKET_COUNT = 16;

function seedInitialRowHistory(baseC: number, seed: number): number[] {
  const arr: number[] = [];
  for (let i = 0; i < BUCKET_COUNT; i++) {
    const wave = Math.sin((i + seed * 2.1) * 0.45) * 1.4 + Math.cos(i * 0.85 + seed) * 0.7;
    const trend = ((i - BUCKET_COUNT + 1) / BUCKET_COUNT) * 0.9;
    arr.push(Number(Math.max(24, baseC + wave + trend).toFixed(1)));
  }
  arr[BUCKET_COUNT - 1] = Number(baseC.toFixed(1));
  return arr;
}

export const NvmeThermalHeatmapPanel: React.FC<NvmeThermalHeatmapPanelProps> = ({
  nvmeSensors,
  disks,
  fans,
  ambientTempC,
  unit,
  thresholds,
  onOpenSmartCtl,
  initialViewMode = 'guided',
  onNotify,
}) => {
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const [viewMode, setViewMode] = useState<'timeline' | 'chassis'>('timeline');
  const [poolFilter, setPoolFilter] = useState<string>('ALL');
  const [thermalLoadBoost, setThermalLoadBoost] = useState<boolean>(false);
  const [selectedCell, setSelectedCell] = useState<{
    rowId: string;
    bucketIdx: number;
  } | null>(null);

  // Rolling 16-bucket thermal history per NVMe sensor id
  const [historyMap, setHistoryMap] = useState<Record<string, number[]>>(() => {
    const initial: Record<string, number[]> = {};
    nvmeSensors.forEach((s, idx) => {
      initial[s.id] = seedInitialRowHistory(s.currentC, idx + 1);
    });
    return initial;
  });

  const [bucketTimes, setBucketTimes] = useState<string[]>(() => {
    const now = Date.now();
    return Array.from({ length: BUCKET_COUNT }, (_, idx) => {
      if (idx === BUCKET_COUNT - 1) return 'Jetzt';
      const secAgo = (BUCKET_COUNT - 1 - idx) * 5;
      const dt = new Date(now - secAgo * 1000);
      return dt.toLocaleTimeString('de-DE', { minute: '2-digit', second: '2-digit' });
    });
  });

  // Append each live hwmon update into the heatmap rolling history
  useEffect(() => {
    if (nvmeSensors.length === 0) return;
    setHistoryMap((prev) => {
      const next: Record<string, number[]> = { ...prev };
      nvmeSensors.forEach((s, idx) => {
        const existing = prev[s.id] ?? seedInitialRowHistory(s.currentC, idx + 1);
        const lastVal = existing[existing.length - 1];
        if (lastVal !== s.currentC) {
          next[s.id] = [...existing.slice(1), Number(s.currentC.toFixed(1))];
        }
      });
      return next;
    });
    setBucketTimes((prev) => {
      const stamp = new Date().toLocaleTimeString('de-DE', {
        minute: '2-digit',
        second: '2-digit',
      });
      return [...prev.slice(1, -1), stamp, 'Jetzt'];
    });
  }, [nvmeSensors]);

  const nvmeDisks = useMemo(
    () => disks.filter((d) => Boolean(d.nvmeLog)),
    [disks]
  );

  const poolNames = useMemo(
    () =>
      Array.from(
        new Set(nvmeDisks.map((d) => d.poolName ?? 'Unzugewiesen'))
      ),
    [nvmeDisks]
  );

  // Build unified thermal rows (NVMe drive + thermal sensor zone)
  const rows = useMemo<ThermalTrackRow[]>(() => {
    return nvmeSensors
      .map((s, idx) => {
        const disk = nvmeDisks.find((d) => d.devicePath === s.deviceRef);
        const poolName = disk?.poolName ?? 'Unzugewiesen';
        const boostOffset = thermalLoadBoost
          ? (idx % 3 === 2 ? 19.5 : idx % 3 === 1 ? 12.0 : 8.5)
          : 0;
        const rawHist = historyMap[s.id] ?? seedInitialRowHistory(s.currentC, idx + 1);
        const adjustedHist = rawHist.map((v, bIdx) => {
          if (!thermalLoadBoost) return v;
          const ramp = ((bIdx + 1) / BUCKET_COUNT) * boostOffset;
          return Number((v + ramp).toFixed(1));
        });
        const currentC = adjustedHist[adjustedHist.length - 1] ?? s.currentC;
        const zoneLabel = s.label.includes('Controller')
          ? 'Controller ASIC'
          : s.label.includes('NAND')
          ? 'NAND Flash Die'
          : 'Composite';

        return {
          id: s.id,
          sensorId: s.id,
          devicePath: s.deviceRef ?? `/dev/nvme${idx}n1`,
          model: disk?.model ?? s.label,
          poolName,
          chip: s.chip,
          zoneLabel,
          currentC,
          maxC: Math.max(s.maxC, ...adjustedHist),
          wearPct: disk?.nvmeLog?.percentageUsed ?? 0,
          throttlingT1: disk?.nvmeLog?.thermalMgmtT1Count ?? 0,
          throttlingT2: disk?.nvmeLog?.thermalMgmtT2Count ?? 0,
          historyC: adjustedHist,
        };
      })
      .filter((r) => poolFilter === 'ALL' || r.poolName === poolFilter);
  }, [nvmeSensors, nvmeDisks, historyMap, poolFilter, thermalLoadBoost]);

  // Aggregate per-drive bay metrics for 8-Bay Multi-Drive NVMe Chassis Backplane view
  const chassisBays = useMemo(() => {
    const bays: Array<{
      bayNumber: number;
      slotLabel: string;
      populated: boolean;
      disk?: DiskDevice;
      compositeC?: number;
      hotSpotC?: number;
      chip?: string;
    }> = [];

    for (let i = 0; i < 8; i++) {
      const disk = nvmeDisks[i];
      if (!disk) {
        bays.push({
          bayNumber: i + 1,
          slotLabel: i < 4 ? `U.2 Bay 0${i + 1}` : `M.2 Slot 0${i - 3}`,
          populated: false,
        });
        continue;
      }
      const matchedRows = rows.filter((r) => r.devicePath === disk.devicePath);
      const comp =
        matchedRows.find((r) => r.zoneLabel === 'Composite')?.currentC ??
        matchedRows[0]?.currentC ??
        disk.temperatureC;
      const hotSpot =
        matchedRows.length > 0
          ? Math.max(...matchedRows.map((r) => r.currentC))
          : disk.temperatureC;
      bays.push({
        bayNumber: i + 1,
        slotLabel: i < 4 ? `U.2 Bay 0${i + 1}` : `M.2 Slot 0${i - 3}`,
        populated: true,
        disk,
        compositeC: comp,
        hotSpotC: hotSpot,
        chip: matchedRows[0]?.chip ?? `nvme-pci-0${i + 1}00`,
      });
    }
    return bays;
  }, [nvmeDisks, rows]);

  const allCurrentTemps = rows.map((r) => r.currentC);
  const coolestC = allCurrentTemps.length > 0 ? Math.min(...allCurrentTemps) : 35;
  const hottestC = allCurrentTemps.length > 0 ? Math.max(...allCurrentTemps) : 45;
  const spreadDeltaC = Number((hottestC - coolestC).toFixed(1));
  const nvmeFan = fans.find((f) => f.label.toLowerCase().includes('nvme')) ?? fans[2] ?? fans[0];

  const inspectedInfo = useMemo(() => {
    if (rows.length === 0) return null;
    if (selectedCell) {
      const row = rows.find((r) => r.id === selectedCell.rowId);
      if (row) {
        const tempC = row.historyC[selectedCell.bucketIdx] ?? row.currentC;
        return {
          row,
          tempC,
          timeLabel: bucketTimes[selectedCell.bucketIdx] ?? 'Jetzt',
        };
      }
    }
    // Default to hottest row's latest reading
    const hottestRow = [...rows].sort((a, b) => b.currentC - a.currentC)[0];
    return {
      row: hottestRow,
      tempC: hottestRow.currentC,
      timeLabel: 'Jetzt (Hotspot)',
    };
  }, [rows, selectedCell, bucketTimes]);

  if (nvmeSensors.length === 0) return null;

  return (
    <div className="space-y-5">
      <DualViewStudioBanner
        title="NVMe-Thermik-Heatmap & Backplane Studio"
        subtitle="Multi-Drive Temperaturmatrix, 8-Bay Luftstrom-Analyse und NVMe-Throttling-Überwachung (T1/T2)."
        versionTag="v3.5.0 Arktika Paruo"
        mode={studioMode}
        onModeChange={setStudioMode}
        onNotify={onNotify}
        reportFilename="arctis-nvme-heatmap-pruefbericht.txt"
        buildReportText={() =>
          [
            'ArctisOS NAS — NVMe-Thermik-Heatmap Prüfbericht',
            `Hotspot: ${formatTemp(hottestC, unit)} · Kühlster: ${formatTemp(coolestC, unit)} · Array-Spread: ${formatDelta(spreadDeltaC, unit)}`,
            `Zuluft-Referenz: ${formatTemp(ambientTempC, unit)} · Warnschwelle: ${formatTemp(thresholds.nvmeWarnC, unit)} · Kritisch: ${formatTemp(thresholds.nvmeCritC, unit)}`,
            `Aktive NVMe-Sensoren: ${rows.length} · Belegte NVMe-Bays: ${nvmeDisks.length}/8`,
            `Lüfter: ${nvmeFan ? `${nvmeFan.label} (${nvmeFan.rpm} RPM)` : 'Standard-PWM'}`,
          ].join('\n')
        }
        kpis={[
          {
            label: 'NVMe Hotspot',
            value: formatTemp(hottestC, unit),
            sublabel: `Warnung ab ${formatTemp(thresholds.nvmeWarnC, unit)}`,
            tone: hottestC >= thresholds.nvmeCritC ? 'crit' : hottestC >= thresholds.nvmeWarnC ? 'warn' : 'ok',
          },
          {
            label: 'Array-Spread (Δ)',
            value: formatDelta(spreadDeltaC, unit),
            sublabel: `Kühlster: ${formatTemp(coolestC, unit)}`,
            tone: spreadDeltaC >= 12 ? 'warn' : 'default',
          },
          {
            label: 'NVMe-Sensoren',
            value: `${rows.length}`,
            sublabel: `${nvmeDisks.length} Laufwerke erkannt`,
          },
          {
            label: 'NVMe-Lüfter',
            value: nvmeFan ? `${nvmeFan.rpm} RPM` : 'PWM aktiv',
            sublabel: `Zuluft ${formatTemp(ambientTempC, unit)}`,
          },
        ]}
        templates={[
          {
            id: 'nvme-chassis',
            title: '8-Bay Backplane-Karte öffnen',
            description: 'Wechselt in die physische U.2/M.2 Einschub-Ansicht mit Zuluft-Delta und thermischer Reserve.',
            actionLabel: 'Backplane-Ansicht',
            onApply: () => {
              setViewMode('chassis');
              onNotify?.('8-Bay NVMe-Backplane-Ansicht aktiviert.');
            },
          },
          {
            id: 'nvme-stress',
            title: thermalLoadBoost ? 'Last-Simulation beenden' : 'Scrub-Wärmelast simulieren',
            description: 'Testet die Farb- und Warnschwellen der NVMe-Heatmap unter erhöhter Rebuild-/Scrub-Temperatur.',
            actionLabel: thermalLoadBoost ? 'Simulation stoppen' : 'Last-Simulation umschalten',
            onApply: () => {
              setThermalLoadBoost((v) => !v);
              onNotify?.('NVMe-Thermik-Lastsimulation umgeschaltet.');
            },
          },
          {
            id: 'nvme-timeline',
            title: 'Zeit-Matrix & SmartCtl',
            description: 'Zeigt alle 16 Zeitfenster nebeneinander und springt bei Bedarf direkt in die NVMe SMART-Logs.',
            actionLabel: onOpenSmartCtl ? 'SmartCtl Details' : 'Zeit-Matrix zeigen',
            onApply: () => {
              setViewMode('timeline');
              setPoolFilter('ALL');
              if (onOpenSmartCtl) onOpenSmartCtl();
              else onNotify?.('NVMe Zeit-Matrix für alle Arrays aktiviert.');
            },
          },
        ]}
        expertChecks={[
          {
            id: 'nvme-list',
            title: 'Alle NVMe-Namespaces und Controller listen',
            description: 'Zeigt Modell, Firmware-Stand und Kapazität aller angeschlossenen PCIe-NVMe-Laufwerke.',
            command: 'sudo nvme list',
          },
          {
            id: 'nvme-smart',
            title: 'NVMe SMART-Log & Throttling-Zähler (T1/T2) lesen',
            description: 'Prüft Composite-/Sensor-Temperaturen, Critical Warning Flags und Thermal Management Events.',
            command: 'sudo nvme smart-log /dev/nvme0n1',
          },
          {
            id: 'nvme-sensors',
            title: 'JSON-Rohdaten der hwmon-Temperatursensoren',
            description: 'Liest alle NVMe-PCI-Sensoren maschinenlesbar über lm_sensors aus.',
            command: 'sensors -j nvme-*',
          },
          {
            id: 'nvme-smartctl',
            title: 'Vollständigen SMART-Gesundheitsbericht abrufen',
            description: 'Prüft Percentage Used (TBW), Available Spare und Media Errors über smartmontools.',
            command: 'sudo smartctl -a /dev/nvme0n1',
          },
        ]}
      />
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
      {/* Header Toolbar */}
      <div className="px-6 py-4 border-b border-slate-100 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Flame className="w-4 h-4 text-[#FF6B00]" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              NVMe-Array Temperatur-Heatmap (Multi-Drive Thermal Matrix)
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
            Hotspot {formatTemp(hottestC, unit)} · Kühlster {formatTemp(coolestC, unit)} · Array-Spread Δ{formatDelta(spreadDeltaC, unit)} · {nvmeFan ? `${nvmeFan.label}: ${nvmeFan.rpm} RPM` : 'PWM aktiv'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {/* View Mode Toggle */}
          <div className="flex items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-[#141414] rounded-lg">
            <button
              type="button"
              onClick={() => setViewMode('timeline')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap shrink-0 ${
                viewMode === 'timeline'
                  ? 'bg-white dark:bg-[#0A0A0A] text-slate-950 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              Zeit-Matrix
            </button>
            <button
              type="button"
              onClick={() => setViewMode('chassis')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap shrink-0 ${
                viewMode === 'chassis'
                  ? 'bg-white dark:bg-[#0A0A0A] text-slate-950 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Grid2x2 className="w-3.5 h-3.5" />
              Backplane (8-Bay)
            </button>
          </div>

          <select
            aria-label="NVMe Array Pool Filter"
            value={poolFilter}
            onChange={(e) => setPoolFilter(e.target.value)}
            className="px-2.5 py-1.5 font-mono text-xs bg-white dark:bg-[#111111] border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-700 dark:text-slate-200"
          >
            <option value="ALL">Alle Arrays ({nvmeDisks.length} NVMe)</option>
            {poolNames.map((pool) => (
              <option key={pool} value={pool}>
                Pool: {pool}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setThermalLoadBoost((v) => !v)}
            title="Simuliert erhöhte Scrub-/Rebuild-Wärmelast zur Schwellenwertprüfung"
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
              thermalLoadBoost
                ? 'bg-amber-500/15 border-amber-500/45 text-amber-700 dark:text-amber-300'
                : 'bg-white dark:bg-[#111111] border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]'
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            {thermalLoadBoost ? 'Scrub-Last aktiv' : 'Last-Simulation'}
          </button>
        </div>
      </div>

      <div className="p-5 space-y-5">
        {viewMode === 'timeline' ? (
          /* MODE 1: DRIVE x TIME THERMAL HEATMAP MATRIX */
          <div className="space-y-3">
            <div className="overflow-x-auto">
              <div className="min-w-[680px] space-y-1.5">
                {/* Column Time Header */}
                <div className="grid grid-cols-[210px_1fr_68px] gap-2 items-center text-[10px] font-mono text-slate-400 dark:text-slate-500 pb-1">
                  <span>NVMe Laufwerk / Zone</span>
                  <div className="grid grid-cols-16 gap-1 text-center">
                    {bucketTimes.map((t, i) => (
                      <span key={i} className="truncate">
                        {i === 0 || i === 5 || i === 10 || i === BUCKET_COUNT - 1 ? t : ''}
                      </span>
                    ))}
                  </div>
                  <span className="text-right">Aktuell</span>
                </div>

                {/* Thermal Rows */}
                {rows.map((row) => {
                  const latestStyle = getHeatCellStyle(
                    row.currentC,
                    thresholds.nvmeWarnC,
                    thresholds.nvmeCritC
                  );
                  return (
                    <div
                      key={row.id}
                      className="grid grid-cols-[210px_1fr_68px] gap-2 items-center"
                    >
                      <div className="min-w-0 pr-1">
                        <div className="text-xs font-mono font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {row.devicePath}{' '}
                          <span className="font-normal text-slate-500">· {row.zoneLabel}</span>
                        </div>
                        <div className="text-[10px] font-mono text-slate-500 truncate">
                          {row.poolName} · {row.chip}
                        </div>
                      </div>

                      <div className="grid grid-cols-16 gap-1">
                        {row.historyC.map((tempVal, bIdx) => {
                          const cellStyle = getHeatCellStyle(
                            tempVal,
                            thresholds.nvmeWarnC,
                            thresholds.nvmeCritC
                          );
                          const isSelected =
                            selectedCell?.rowId === row.id && selectedCell?.bucketIdx === bIdx;
                          return (
                            <button
                              key={bIdx}
                              type="button"
                              onMouseEnter={() =>
                                setSelectedCell({ rowId: row.id, bucketIdx: bIdx })
                              }
                              onClick={() =>
                                setSelectedCell({ rowId: row.id, bucketIdx: bIdx })
                              }
                              aria-label={`${row.devicePath} ${row.zoneLabel} ${bucketTimes[bIdx]}: ${formatTemp(tempVal, unit)}`}
                              className={`h-8 rounded-[4px] font-mono text-[10px] font-semibold tabular-nums flex items-center justify-center transition-transform ${
                                isSelected
                                  ? 'ring-2 ring-slate-900 dark:ring-white scale-[1.06] z-10'
                                  : 'hover:scale-[1.05]'
                              }`}
                              style={{
                                backgroundColor: cellStyle.bg,
                                color: cellStyle.text,
                                border: `1px solid ${cellStyle.border}`,
                              }}
                            >
                              {Math.round(unit === 'F' ? tempVal * 1.8 + 32 : tempVal)}
                            </button>
                          );
                        })}
                      </div>

                      <div className="text-right font-mono text-xs font-semibold tabular-nums">
                        <span
                          className={
                            row.currentC >= thresholds.nvmeCritC
                              ? 'text-red-600 dark:text-red-400'
                              : row.currentC >= thresholds.nvmeWarnC
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-slate-900 dark:text-white'
                          }
                          title={latestStyle.levelLabel}
                        >
                          {formatTemp(row.currentC, unit)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          /* MODE 2: 8-BAY MULTI-DRIVE NVME CHASSIS BACKPLANE THERMAL MAP */
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono">
              <span className="inline-flex items-center gap-1.5">
                <Wind className="w-3.5 h-3.5 text-[#0077e6] dark:text-[#4CC2FF]" />
                Luftstrom: Front Intake ({formatTemp(ambientTempC, unit)}) → NVMe Mid-Plane → Rear Exhaust
              </span>
              <span>
                {nvmeDisks.length} / 8 NVMe-Bays belegt
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {chassisBays.map((bay) => {
                if (!bay.populated || !bay.disk || bay.hotSpotC === undefined) {
                  return (
                    <div
                      key={bay.bayNumber}
                      className="p-3.5 rounded-xl border border-dashed border-slate-200 dark:border-white/[0.12] bg-slate-50/50 dark:bg-[#050505] flex flex-col justify-between min-h-[118px]"
                    >
                      <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
                        <span>{bay.slotLabel}</span>
                        <span>PCIe 4.0 x4</span>
                      </div>
                      <div className="text-xs text-slate-400 dark:text-slate-500 font-mono mt-4">
                        Freier Einschub (Unbelegt)
                      </div>
                    </div>
                  );
                }

                const style = getHeatCellStyle(
                  bay.hotSpotC,
                  thresholds.nvmeWarnC,
                  thresholds.nvmeCritC
                );
                const deltaAmb = bay.hotSpotC - ambientTempC;
                const headroom = Math.max(0, thresholds.nvmeWarnC - bay.hotSpotC);

                return (
                  <button
                    key={bay.bayNumber}
                    type="button"
                    onClick={() => {
                      const matched = rows.find((r) => r.devicePath === bay.disk?.devicePath);
                      if (matched) {
                        setSelectedCell({ rowId: matched.id, bucketIdx: BUCKET_COUNT - 1 });
                      }
                    }}
                    className="text-left p-3.5 rounded-xl transition-transform hover:scale-[1.01] min-h-[118px] flex flex-col justify-between"
                    style={{
                      backgroundColor: style.bg,
                      color: style.text,
                      border: `1px solid ${style.border}`,
                    }}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] font-mono opacity-90">
                      <span className="font-semibold">{bay.slotLabel}</span>
                      <span>{bay.disk.devicePath}</span>
                    </div>

                    <div className="my-2 flex items-baseline justify-between gap-2">
                      <span className="text-2xl font-mono font-semibold tabular-nums">
                        {formatTemp(bay.hotSpotC, unit)}
                      </span>
                      <span className="text-[11px] font-mono tabular-nums opacity-90">
                        Δ{formatDelta(deltaAmb, unit)}
                      </span>
                    </div>

                    <div className="text-[11px] font-mono opacity-90 flex items-center justify-between gap-2 truncate">
                      <span className="truncate">{bay.disk.model.split(' ').slice(0, 2).join(' ')}</span>
                      <span className="shrink-0 tabular-nums">
                        Res {Math.round(headroom)} K
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Thermal Scale Legend + Selected Cell Telemetry Inspector */}
        <div className="pt-4 border-t border-slate-100 dark:border-white/[0.08] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          {/* Selected Cell Inspector */}
          {inspectedInfo && (
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs font-mono">
              <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
                <Thermometer className="w-3.5 h-3.5 text-[#FF6B00]" />
                {inspectedInfo.row.devicePath} ({inspectedInfo.row.zoneLabel})
              </span>
              <span className="text-slate-600 dark:text-slate-300 tabular-nums">
                {inspectedInfo.timeLabel}: <strong>{formatTemp(inspectedInfo.tempC, unit)}</strong>
              </span>
              <span className="text-slate-500 tabular-nums">
                Δ Zuluft {formatDelta(inspectedInfo.tempC - ambientTempC, unit)}
              </span>
              <span className="text-slate-500 tabular-nums">
                Wear {inspectedInfo.row.wearPct}% · T1:{inspectedInfo.row.throttlingT1}/T2:{inspectedInfo.row.throttlingT2}
              </span>
              {inspectedInfo.tempC >= thresholds.nvmeWarnC && (
                <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-semibold">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  Über NVMe-Warnschwelle
                </span>
              )}
              {onOpenSmartCtl && (
                <button
                  type="button"
                  onClick={onOpenSmartCtl}
                  className="inline-flex items-center gap-1 font-sans text-xs font-medium text-[#0077e6] dark:text-[#4CC2FF] hover:underline"
                >
                  <HardDrive className="w-3.5 h-3.5" />
                  SmartCtl Details
                </button>
              )}
            </div>
          )}

          {/* Continuous Calibrated Color Scale Legend */}
          <div className="flex items-center gap-2.5 shrink-0">
            <span className="text-[10px] font-mono text-slate-500 tabular-nums">
              {formatTemp(28, unit)}
            </span>
            <div
              className="w-36 h-2.5 rounded-full"
              style={{
                background:
                  'linear-gradient(90deg, rgba(2,132,199,0.85) 0%, rgba(16,185,129,0.85) 28%, rgba(202,138,4,0.85) 54%, rgba(234,88,12,0.9) 78%, rgba(220,38,38,0.95) 100%)',
              }}
              aria-label="Temperatur-Farbskala"
            />
            <span className="text-[10px] font-mono text-red-500 tabular-nums">
              {formatTemp(thresholds.nvmeCritC, unit)}
            </span>
          </div>
        </div>
      </div>
      </section>
    </div>
  );
};
