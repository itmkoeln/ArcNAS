import React, { useEffect, useMemo, useState } from 'react';
import {
  Thermometer,
  Cpu,
  HardDrive,
  CircuitBoard,
  Fan,
  RefreshCw,
  Pause,
  Play,
  Sliders,
  Terminal,
  CheckCircle2,
  AlertTriangle,
  Copy,
  Check,
  Search,
  ShieldCheck,
  ArrowUpRight,
  Bell,
} from 'lucide-react';
import {
  FanPwmSensor,
  HardwareSensorReading,
  LmSensorsConfig,
  NasState,
  NvmeAlertingConfig,
  SensorCategory,
} from '../../types/nas';
import { NvmeThermalHeatmapPanel } from './NvmeThermalHeatmapPanel';
import { LiveThermalMatrixPanel } from './LiveThermalMatrixPanel';
import { NvmeAlertRulesPanel } from './NvmeAlertRulesPanel';
import { HardwareKernelAuditPanel } from './HardwareKernelAuditPanel';
import { executeLiveAction } from '../../utils/liveHostClient';

interface HardwareSensorsViewProps {
  state: NasState;
  onUpdateLmSensors: (cfg: LmSensorsConfig) => void;
  onUpdateNvmeAlerting: (cfg: NvmeAlertingConfig) => void;
  onNotify: (msg: string) => void;
  onOpenSmartCtl?: () => void;
  initialTab?: 'live' | 'fans' | 'alerts' | 'config' | 'hardware-audit';
  initialSubTab?: string | null;
  connectionMode?: 'live-host' | 'legacy-host' | 'preview';
  adminToken?: string | null;
  onRequireAuth?: () => void;
  onRefreshHost?: () => Promise<void> | void;
}

interface TempHistoryPoint {
  timeLabel: string;
  cpuPkg: number;
  nvmeMax: number;
  boardVrm: number;
  ambient: number;
}

const INITIAL_HISTORY: TempHistoryPoint[] = [
  { timeLabel: '-50s', cpuPkg: 44.5, nvmeMax: 43.8, boardVrm: 46.5, ambient: 24.0 },
  { timeLabel: '-45s', cpuPkg: 45.2, nvmeMax: 44.1, boardVrm: 47.0, ambient: 24.1 },
  { timeLabel: '-40s', cpuPkg: 46.8, nvmeMax: 44.6, boardVrm: 47.5, ambient: 24.1 },
  { timeLabel: '-35s', cpuPkg: 48.1, nvmeMax: 45.2, boardVrm: 48.5, ambient: 24.2 },
  { timeLabel: '-30s', cpuPkg: 47.0, nvmeMax: 45.5, boardVrm: 48.0, ambient: 24.2 },
  { timeLabel: '-25s', cpuPkg: 45.8, nvmeMax: 44.9, boardVrm: 47.5, ambient: 24.1 },
  { timeLabel: '-20s', cpuPkg: 46.4, nvmeMax: 45.3, boardVrm: 48.0, ambient: 24.2 },
  { timeLabel: '-15s', cpuPkg: 47.6, nvmeMax: 46.0, boardVrm: 48.5, ambient: 24.3 },
  { timeLabel: '-10s', cpuPkg: 46.9, nvmeMax: 45.7, boardVrm: 48.2, ambient: 24.2 },
  { timeLabel: '-5s', cpuPkg: 46.2, nvmeMax: 45.6, boardVrm: 48.0, ambient: 24.2 },
  { timeLabel: 'Jetzt', cpuPkg: 46.0, nvmeMax: 45.8, boardVrm: 48.0, ambient: 24.2 },
];

function formatTemp(celsius: number, unit: 'C' | 'F'): string {
  const val = unit === 'F' ? celsius * 1.8 + 32 : celsius;
  return `${val.toFixed(1)} °${unit}`;
}

function getSensorStatus(
  reading: HardwareSensorReading,
  thresholds: LmSensorsConfig['alertThresholds']
): 'Normal' | 'Warnung' | 'Kritisch' {
  const warn =
    reading.category === 'cpu'
      ? Math.min(reading.highC, thresholds.cpuWarnC)
      : reading.category === 'nvme'
      ? Math.min(reading.highC, thresholds.nvmeWarnC)
      : Math.min(reading.highC, thresholds.boardWarnC);
  const crit =
    reading.category === 'cpu'
      ? Math.min(reading.critC, thresholds.cpuCritC)
      : reading.category === 'nvme'
      ? Math.min(reading.critC, thresholds.nvmeCritC)
      : Math.min(reading.critC, thresholds.boardCritC);

  if (reading.currentC >= crit) return 'Kritisch';
  if (reading.currentC >= warn) return 'Warnung';
  return 'Normal';
}

export const HardwareSensorsView: React.FC<HardwareSensorsViewProps> = ({
  state,
  onUpdateLmSensors,
  onUpdateNvmeAlerting,
  onNotify,
  onOpenSmartCtl,
  initialTab = 'live',
  initialSubTab = null,
  connectionMode = 'preview',
  adminToken = null,
  onRequireAuth,
  onRefreshHost,
}) => {
  const isLiveHost = connectionMode === 'live-host';
  const cfg = state.lmSensors;
  const [activeTab, setActiveTab] = useState<'live' | 'fans' | 'alerts' | 'config' | 'hardware-audit'>(() => {
    if (
      initialSubTab === 'hardware-audit' ||
      initialSubTab === 'live' ||
      initialSubTab === 'fans' ||
      initialSubTab === 'alerts' ||
      initialSubTab === 'config'
    ) {
      return initialSubTab;
    }
    return initialTab;
  });
  const [categoryFilter, setCategoryFilter] = useState<'all' | SensorCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [livePolling, setLivePolling] = useState(true);
  const [detecting, setDetecting] = useState(false);
  const [cliFormat, setCliFormat] = useState<'text' | 'json' | 'conf'>('text');
  const [copiedCli, setCopiedCli] = useState(false);

  useEffect(() => {
    if (
      initialSubTab === 'hardware-audit' ||
      initialSubTab === 'live' ||
      initialSubTab === 'fans' ||
      initialSubTab === 'alerts' ||
      initialSubTab === 'config'
    ) {
      setActiveTab(initialSubTab);
    } else {
      setActiveTab(initialTab);
    }
  }, [initialTab, initialSubTab]);

  // Local live sensor telemetry state synced with persisted config
  const [liveSensors, setLiveSensors] = useState<HardwareSensorReading[]>(cfg.sensors);
  const [history, setHistory] = useState<TempHistoryPoint[]>(() =>
    connectionMode === 'live-host' ? [] : INITIAL_HISTORY
  );

  // Clear preview history immediately when connectionMode transitions to live-host
  useEffect(() => {
    if (connectionMode === 'live-host') {
      setHistory([]);
    }
  }, [connectionMode]);

  useEffect(() => {
    setLiveSensors(cfg.sensors);
    if (connectionMode === 'live-host' && cfg.sensors.length > 0) {
      const cpuPkg =
        cfg.sensors.find((x) => x.category === 'cpu')?.currentC ?? 0;
      const nvmeVals = cfg.sensors.filter((x) => x.category === 'nvme').map((x) => x.currentC);
      const nvmeMax = nvmeVals.length > 0 ? Math.max(...nvmeVals) : 0;
      const boardVrm =
        cfg.sensors.find((x) => x.category === 'motherboard')?.currentC ?? 0;
      setHistory((prevHist) => [
        ...prevHist.slice(-15),
        {
          timeLabel: new Date().toLocaleTimeString('de-DE', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          }),
          cpuPkg,
          nvmeMax,
          boardVrm,
          ambient: 0,
        },
      ]);
    }
  }, [cfg.sensors, connectionMode]);

  const sampleOnce = (currentList: HardwareSensorReading[]): HardwareSensorReading[] => {
    return currentList.map((s) => {
      const jitter = (Math.random() - 0.49) * (s.category === 'cpu' ? 1.8 : 0.8);
      const next = Number(
        Math.max(s.minC - 1, Math.min(s.critC - 2, s.currentC + jitter)).toFixed(1)
      );
      return {
        ...s,
        currentC: next,
        minC: Number(Math.min(s.minC, next).toFixed(1)),
        maxC: Number(Math.max(s.maxC, next).toFixed(1)),
      };
    });
  };

  useEffect(() => {
    if (!cfg.enabled || !livePolling || connectionMode === 'live-host') return;
    const interval = window.setInterval(() => {
      setLiveSensors((prev) => {
        const nextList = sampleOnce(prev);
        const cpuPkg =
          nextList.find((x) => x.id === 'sen-cpu-pkg')?.currentC ??
          nextList.find((x) => x.category === 'cpu')?.currentC ??
          45;
        const nvmeVals = nextList.filter((x) => x.category === 'nvme').map((x) => x.currentC);
        const nvmeMax = nvmeVals.length > 0 ? Math.max(...nvmeVals) : 42;
        const boardVrm =
          nextList.find((x) => x.id === 'sen-mb-vrm')?.currentC ??
          nextList.find((x) => x.category === 'motherboard')?.currentC ??
          46;
        const ambient = nextList.find((x) => x.id === 'sen-mb-amb')?.currentC ?? 24;

        setHistory((prevHist) => [
          ...prevHist.slice(1),
          {
            timeLabel: new Date().toLocaleTimeString('de-DE', {
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
            }),
            cpuPkg,
            nvmeMax,
            boardVrm,
            ambient,
          },
        ]);
        return nextList;
      });
    }, cfg.pollingIntervalSec * 1000);
    return () => window.clearInterval(interval);
  }, [cfg.enabled, cfg.pollingIntervalSec, livePolling, connectionMode]);

  const cpuSensors = useMemo(
    () => liveSensors.filter((s) => s.category === 'cpu'),
    [liveSensors]
  );
  const nvmeSensors = useMemo(
    () => liveSensors.filter((s) => s.category === 'nvme'),
    [liveSensors]
  );
  const boardSensors = useMemo(
    () => liveSensors.filter((s) => s.category === 'motherboard'),
    [liveSensors]
  );

  const cpuPkgTemp =
    cpuSensors.find((s) => s.id === 'sen-cpu-pkg')?.currentC ??
    cpuSensors[0]?.currentC ??
    (isLiveHost ? null : 46);
  const cpuPeakTemp =
    cpuSensors.length > 0
      ? Math.max(...cpuSensors.map((s) => s.currentC))
      : isLiveHost
      ? null
      : 46;
  const nvmePeakTemp =
    nvmeSensors.length > 0
      ? Math.max(...nvmeSensors.map((s) => s.currentC))
      : isLiveHost
      ? null
      : 41;
  const nvmeAvgTemp =
    nvmeSensors.length > 0
      ? nvmeSensors.reduce((sum, s) => sum + s.currentC, 0) / nvmeSensors.length
      : isLiveHost
      ? null
      : 40;
  const boardVrmTemp =
    boardSensors.find((s) => s.id === 'sen-mb-vrm')?.currentC ??
    boardSensors[0]?.currentC ??
    (isLiveHost ? null : 48);
  const boardPchTemp =
    boardSensors.find((s) => s.id === 'sen-mb-pch')?.currentC ??
    boardSensors[1]?.currentC ??
    (isLiveHost ? null : 44);
  const boardAmbientTemp =
    boardSensors.find((s) => s.id === 'sen-mb-amb')?.currentC ??
    (isLiveHost ? null : 24);

  const fmtMaybe = (val: number | null) => (val === null ? '—' : formatTemp(val, cfg.unit));

  const warningCount = liveSensors.filter(
    (s) => getSensorStatus(s, cfg.alertThresholds) !== 'Normal'
  ).length;
  const avgFanRpm =
    cfg.fans.length > 0
      ? Math.round(cfg.fans.reduce((acc, f) => acc + f.rpm, 0) / cfg.fans.length)
      : 0;

  const filteredSensors = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return liveSensors.filter((s) => {
      if (categoryFilter !== 'all' && s.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        s.label.toLowerCase().includes(q) ||
        s.chip.toLowerCase().includes(q) ||
        (s.deviceRef && s.deviceRef.toLowerCase().includes(q))
      );
    });
  }, [liveSensors, categoryFilter, searchQuery]);

  const handleManualRefresh = async () => {
    if (isLiveHost) {
      try {
        const res = await executeLiveAction(adminToken, 'sensors_detect', { runDetect: false });
        await onRefreshHost?.();
        onNotify(res.message || 'Hardware-Sensoren frisch ausgelesen.');
      } catch (err) {
        if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
          onRequireAuth?.();
        } else {
          onNotify(err instanceof Error ? err.message : 'Sensoren konnten nicht ausgelesen werden.');
        }
      }
      return;
    }
    setLiveSensors((prev) => sampleOnce(prev));
    onNotify('lm-sensors Messwerte erfolgreich über /sys/class/hwmon aktualisiert.');
  };

  const handleRunSensorsDetect = async () => {
    setDetecting(true);
    if (isLiveHost) {
      try {
        const res = await executeLiveAction(adminToken, 'sensors_detect', { runDetect: true });
        await onRefreshHost?.();
        const now = new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
        onUpdateLmSensors({
          ...cfg,
          lastDetectRun: `Heute ${now} (sensors-detect --auto)`,
        });
        onNotify(res.message || 'sensors-detect --auto abgeschlossen.');
      } catch (err) {
        if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
          onRequireAuth?.();
        } else {
          onNotify(err instanceof Error ? err.message : 'sensors-detect fehlgeschlagen.');
        }
      } finally {
        setDetecting(false);
      }
      return;
    }
    window.setTimeout(() => {
      const now = new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
      onUpdateLmSensors({
        ...cfg,
        lastDetectRun: `Heute ${now} (sensors-detect --auto · ${cfg.modules.filter((m) => m.loaded).length} Module aktiv)`,
      });
      setDetecting(false);
      onNotify('sensors-detect --auto abgeschlossen: coretemp, nct6775, nvme, drivetemp & jc42 verifiziert.');
    }, 900);
  };

  const handleFanModeChange = (fanId: string, mode: FanPwmSensor['mode']) => {
    const modeMap: Record<FanPwmSensor['mode'], { pwm: number; rpm: number }> = {
      'Auto (SmartFan)': { pwm: 48, rpm: 1580 },
      Silent: { pwm: 30, rpm: 1080 },
      Performance: { pwm: 82, rpm: 2540 },
      Manuell: { pwm: 60, rpm: 1920 },
    };
    onUpdateLmSensors({
      ...cfg,
      fans: cfg.fans.map((f) =>
        f.id === fanId
          ? { ...f, mode, pwmPct: modeMap[mode].pwm, rpm: modeMap[mode].rpm }
          : f
      ),
    });
    onNotify(`Lüfterprofil aktualisiert (${mode}).`);
  };

  const handleFanPwmSlider = (fanId: string, pwmPct: number) => {
    const rpm = Math.round(620 + (pwmPct / 100) * 2450);
    onUpdateLmSensors({
      ...cfg,
      fans: cfg.fans.map((f) =>
        f.id === fanId ? { ...f, mode: 'Manuell', pwmPct, rpm } : f
      ),
    });
  };

  // Build authentic `sensors`, `sensors -j`, and `/etc/sensors.d/` outputs
  const sensorsCliOutput = useMemo(() => {
    if (cliFormat === 'conf') {
      return `# /etc/sensors.d/arctisos-hwmon.conf — Generiert durch ArctisOS NAS
# Schwellenwerte für coretemp, NVMe PCIe hwmon & Nuvoton NCT6798D

chip "coretemp-isa-0000"
    label temp1 "CPU Package id 0"
    set temp1_max ${cfg.alertThresholds.cpuWarnC}.0
    set temp1_crit ${cfg.alertThresholds.cpuCritC}.0

chip "nvme-pci-*"
    label temp1 "NVMe Composite"
    set temp1_max ${cfg.alertThresholds.nvmeWarnC}.0
    set temp1_crit ${cfg.alertThresholds.nvmeCritC}.0

chip "nct6798-isa-0290"
    label temp1 "Mainboard SYSTIN"
    label temp2 "VRM MOS"
    label temp3 "PCH Chipset"
    set temp1_max ${cfg.alertThresholds.boardWarnC}.0
    set temp1_max_hyst ${cfg.alertThresholds.boardWarnC - 5}.0
    set fan1_min ${cfg.alertThresholds.fanMinRpm}
    set fan2_min ${cfg.alertThresholds.fanMinRpm}

# /etc/modules-load.d/lm_sensors.conf
${cfg.modules
  .filter((m) => m.autoload)
  .map((m) => m.name)
  .join('\n')}`;
    }

    if (cliFormat === 'json') {
      const grouped: Record<string, Record<string, unknown>> = {};
      liveSensors.forEach((s) => {
        if (!grouped[s.chip]) {
          grouped[s.chip] = { Adapter: s.adapter };
        }
        grouped[s.chip][s.label] = {
          temp_input: s.currentC,
          temp_min: s.minC,
          temp_max: s.highC,
          temp_crit: s.critC,
        };
      });
      return JSON.stringify(grouped, null, 2);
    }

    // Classic `sensors` output grouped by chip
    const chips = Array.from(new Set(liveSensors.map((s) => s.chip)));
    return chips
      .map((chip) => {
        const rows = liveSensors.filter((s) => s.chip === chip);
        const adapter = rows[0]?.adapter ?? 'ISA adapter';
        const lines = rows.map(
          (r) =>
            `${r.label.padEnd(32, ' ')} +${r.currentC.toFixed(1)}°C  (high = +${r.highC.toFixed(1)}°C, crit = +${r.critC.toFixed(1)}°C)`
        );
        if (chip === 'nct6798-isa-0290') {
          cfg.fans.forEach((f) => {
            lines.push(`${f.label.padEnd(32, ' ')} ${String(f.rpm).padStart(4, ' ')} RPM  (min = ${f.minRpm} RPM, PWM = ${f.pwmPct}%)`);
          });
        }
        return `${chip}\nAdapter: ${adapter}\n${lines.join('\n')}`;
      })
      .join('\n\n');
  }, [cliFormat, liveSensors, cfg]);

  const handleCopyCli = async () => {
    try {
      await navigator.clipboard.writeText(sensorsCliOutput);
      setCopiedCli(true);
      window.setTimeout(() => setCopiedCli(false), 1800);
      onNotify('lm-sensors Ausgabe in die Zwischenablage kopiert.');
    } catch {
      onNotify('Zwischenablage nicht verfügbar.');
    }
  };

  // Chart geometry
  const svgW = 720;
  const svgH = 188;
  const minChartC = 15;
  const maxChartC = 85;
  const toChartPoints = (getter: (pt: TempHistoryPoint) => number) =>
    history
      .map((pt, idx) => {
        const x = (idx / Math.max(1, history.length - 1)) * svgW;
        const clamped = Math.max(minChartC, Math.min(maxChartC, getter(pt)));
        const y = svgH - ((clamped - minChartC) / (maxChartC - minChartC)) * (svgH - 22) - 10;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');

  const warnY =
    svgH -
    ((Math.min(maxChartC, cfg.alertThresholds.cpuWarnC) - minChartC) / (maxChartC - minChartC)) *
      (svgH - 22) -
    10;

  return (
    <div className="space-y-6">
      {/* Top Toolbar: Tabs + Live Polling Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-[#111111] rounded-lg">
          <button
            type="button"
            onClick={() => setActiveTab('live')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'live'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Thermometer className="w-3.5 h-3.5" />
            CPU, NVMe &amp; Mainboard ({liveSensors.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('fans')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'fans'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Fan className="w-3.5 h-3.5" />
            Lüfter &amp; PWM ({cfg.fans.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('alerts')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'alerts'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Bell className="w-3.5 h-3.5 text-[#FF6B00]" />
            Alarme &amp; Webhooks ({state.nvmeAlerting.rules.filter((r) => r.enabled).length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('config')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'config'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            lm-sensors &amp; Schwellenwerte
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('hardware-audit')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'hardware-audit'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            ECC, PCIe &amp; Kernel-Audit
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="flex items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-[#111111] rounded-lg">
            {(['C', 'F'] as const).map((unit) => (
              <button
                key={unit}
                type="button"
                onClick={() => onUpdateLmSensors({ ...cfg, unit })}
                className={`px-2.5 py-1 rounded-md font-mono font-medium transition-colors ${
                  cfg.unit === unit
                    ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                °{unit}
              </button>
            ))}
          </div>

          <select
            aria-label="Abfrageintervall"
            value={cfg.pollingIntervalSec}
            onChange={(e) =>
              onUpdateLmSensors({
                ...cfg,
                pollingIntervalSec: Number(e.target.value) as LmSensorsConfig['pollingIntervalSec'],
              })
            }
            className="px-2.5 py-1.5 font-mono bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.12] rounded-lg text-slate-700 dark:text-slate-200"
          >
            <option value={1}>Intervall: 1 s</option>
            <option value={2}>Intervall: 2 s</option>
            <option value={5}>Intervall: 5 s</option>
            <option value={10}>Intervall: 10 s</option>
          </select>

          <button
            type="button"
            onClick={() => setLivePolling((p) => !p)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 font-medium bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.12] rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] whitespace-nowrap shrink-0"
          >
            {livePolling ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {livePolling ? 'Pausieren' : 'Fortsetzen'}
          </button>

          <button
            type="button"
            onClick={handleManualRefresh}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 font-medium bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.12] rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] whitespace-nowrap shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Aktualisieren
          </button>

          <button
            type="button"
            onClick={handleRunSensorsDetect}
            disabled={detecting}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 font-semibold text-white bg-[#0077e6] hover:bg-[#0062bd] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            <Terminal className="w-3.5 h-3.5" />
            {detecting ? 'Prüfe Busse...' : 'sensors-detect'}
          </button>
        </div>
      </div>

      {/* Top 4 KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="p-5 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>CPU Package (coretemp)</span>
            <Cpu className="w-4 h-4 text-[#0077e6] dark:text-[#4CC2FF]" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
              {fmtMaybe(cpuPkgTemp)}
            </span>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              Spitze {fmtMaybe(cpuPeakTemp)}
            </span>
          </div>
          <div className="mt-3 h-1.5 w-full bg-slate-100 dark:bg-white/10 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                (cpuPkgTemp ?? 0) >= cfg.alertThresholds.cpuCritC
                  ? 'bg-red-500'
                  : (cpuPkgTemp ?? 0) >= cfg.alertThresholds.cpuWarnC
                  ? 'bg-amber-500'
                  : 'bg-[#0077e6] dark:bg-[#4CC2FF]'
              }`}
              style={{ width: `${Math.min(100, Math.round(((cpuPkgTemp ?? 0) / 100) * 100))}%` }}
            />
          </div>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {cpuSensors.length} Kanäle · Warnung ab {formatTemp(cfg.alertThresholds.cpuWarnC, cfg.unit)}
          </p>
        </div>

        <div className="p-5 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>NVMe SSDs (PCIe hwmon)</span>
            <HardDrive className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
              {fmtMaybe(nvmePeakTemp)}
            </span>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              Ø {fmtMaybe(nvmeAvgTemp)}
            </span>
          </div>
          <div className="mt-3 h-1.5 w-full bg-slate-100 dark:bg-white/10 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                (nvmePeakTemp ?? 0) >= cfg.alertThresholds.nvmeCritC
                  ? 'bg-red-500'
                  : (nvmePeakTemp ?? 0) >= cfg.alertThresholds.nvmeWarnC
                  ? 'bg-amber-500'
                  : 'bg-emerald-500'
              }`}
              style={{ width: `${Math.min(100, Math.round(((nvmePeakTemp ?? 0) / 85) * 100))}%` }}
            />
          </div>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {nvmeSensors.length} NVMe Sensoren · Reserve{' '}
            {nvmePeakTemp === null
              ? '—'
              : `${Math.max(0, Math.round(cfg.alertThresholds.nvmeWarnC - nvmePeakTemp))} K`}
          </p>
        </div>

        <div className="p-5 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Mainboard &amp; VRM (hwmon)</span>
            <CircuitBoard className="w-4 h-4 text-amber-600 dark:text-amber-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
              {fmtMaybe(boardVrmTemp)}
            </span>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              PCH {fmtMaybe(boardPchTemp)}
            </span>
          </div>
          <div className="mt-3 h-1.5 w-full bg-slate-100 dark:bg-white/10 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                (boardVrmTemp ?? 0) >= cfg.alertThresholds.boardCritC
                  ? 'bg-red-500'
                  : (boardVrmTemp ?? 0) >= cfg.alertThresholds.boardWarnC
                  ? 'bg-amber-500'
                  : 'bg-amber-500/80'
              }`}
              style={{ width: `${Math.min(100, Math.round(((boardVrmTemp ?? 0) / 95) * 100))}%` }}
            />
          </div>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            Zuluft {fmtMaybe(boardAmbientTemp)} · {boardSensors.length} Mainboard-Sensoren
          </p>
        </div>

        <div className="p-5 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Thermik &amp; Lüfterstatus</span>
            {warningCount > 0 ? (
              <AlertTriangle className="w-4 h-4 text-amber-500" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-500" />
            )}
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
              {avgFanRpm}
            </span>
            <span className="text-xs font-mono text-slate-500">Ø RPM ({cfg.fans.length} PWM)</span>
          </div>
          <p
            className={`mt-3 text-xs font-medium ${
              warningCount > 0
                ? 'text-amber-600 dark:text-amber-400'
                : 'text-emerald-700 dark:text-emerald-400'
            }`}
          >
            {warningCount > 0
              ? `${warningCount} Sensor(en) über Warnschwelle`
              : 'Alle Temperaturen im Normalbereich'}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono truncate">
            {cfg.modules.filter((m) => m.loaded).length} hwmon Module geladen
          </p>
        </div>
      </div>

      {/* TAB 1: LIVE SENSORS */}
      {activeTab === 'live' && (
        <div className="space-y-6">
          {/* Live Multi-Channel Thermal Trend Chart */}
          <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6">
            <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-white/[0.08]">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  Temperaturverlauf (lm-sensors / sysfs hwmon)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
                  CPU {fmtMaybe(cpuPkgTemp)} · NVMe Max {fmtMaybe(nvmePeakTemp)} · VRM {fmtMaybe(boardVrmTemp)} · Zuluft {fmtMaybe(boardAmbientTemp)}
                </p>
              </div>
              <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                Letzter Scan: {cfg.lastDetectRun}
              </div>
            </div>

            <div className="mt-5">
              <svg
                viewBox={`0 0 ${svgW} ${svgH}`}
                className="w-full h-48 overflow-visible"
                role="img"
                aria-label="Live Hardware-Temperaturverlauf"
              >
                {[25, 45, 65, 80].map((tempTick) => {
                  const y =
                    svgH - ((tempTick - minChartC) / (maxChartC - minChartC)) * (svgH - 22) - 10;
                  return (
                    <g key={tempTick}>
                      <line
                        x1="0"
                        y1={y}
                        x2={svgW}
                        y2={y}
                        className="stroke-slate-200 dark:stroke-slate-800"
                        strokeDasharray="3 4"
                        strokeWidth="1"
                      />
                      <text
                        x="0"
                        y={y - 4}
                        className="fill-slate-400 dark:fill-slate-500 text-[10px] font-mono"
                      >
                        {formatTemp(tempTick, cfg.unit)}
                      </text>
                    </g>
                  );
                })}

                {/* CPU Warn Threshold Line */}
                <line
                  x1="0"
                  y1={warnY}
                  x2={svgW}
                  y2={warnY}
                  stroke="#D97706"
                  strokeOpacity="0.55"
                  strokeDasharray="6 4"
                  strokeWidth="1.2"
                />

                {/* CPU Package Line */}
                <polyline
                  fill="none"
                  stroke="#0077e6"
                  strokeWidth="2.3"
                  strokeLinejoin="round"
                  points={toChartPoints((p) => p.cpuPkg)}
                />
                {/* Mainboard VRM Line */}
                <polyline
                  fill="none"
                  stroke="#d97706"
                  strokeWidth="2"
                  strokeLinejoin="round"
                  points={toChartPoints((p) => p.boardVrm)}
                />
                {/* NVMe Max Line */}
                <polyline
                  fill="none"
                  stroke="#10b981"
                  strokeWidth="2"
                  strokeLinejoin="round"
                  points={toChartPoints((p) => p.nvmeMax)}
                />
                {/* Ambient Line */}
                <polyline
                  fill="none"
                  stroke="#64748b"
                  strokeWidth="1.5"
                  strokeDasharray="4 3"
                  strokeLinejoin="round"
                  points={toChartPoints((p) => p.ambient)}
                />
              </svg>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600 dark:text-slate-400">
                <div className="flex flex-wrap items-center gap-5">
                  <span className="inline-flex items-center gap-2">
                    <span className="w-3 h-0.5 bg-[#0077e6] inline-block" />
                    CPU Package
                  </span>
                  <span className="inline-flex items-center gap-2">
                    <span className="w-3 h-0.5 bg-amber-600 inline-block" />
                    Mainboard VRM MOS
                  </span>
                  <span className="inline-flex items-center gap-2">
                    <span className="w-3 h-0.5 bg-emerald-500 inline-block" />
                    NVMe SSD Spitze
                  </span>
                  <span className="inline-flex items-center gap-2">
                    <span className="w-3 h-0.5 bg-slate-500 inline-block" />
                    Gehäuse-Zuluft
                  </span>
                </div>
                <span className="font-mono tabular-nums text-[11px] text-amber-600 dark:text-amber-400">
                  Gestrichelt: CPU-Warnschwelle ({formatTemp(cfg.alertThresholds.cpuWarnC, cfg.unit)})
                </span>
              </div>
            </div>
          </section>

          {/* 3-Column Domain Breakdown: CPU / NVMe SSD / Motherboard */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* CPU Panel */}
            <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between pb-2.5 border-b border-slate-100 dark:border-white/[0.08]">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    CPU Kerne &amp; Package
                  </h3>
                  <p className="text-[11px] font-mono text-slate-500">coretemp-isa-0000</p>
                </div>
                <Cpu className="w-4 h-4 text-[#0077e6] dark:text-[#4CC2FF]" />
              </div>
              <div className="space-y-2.5">
                {cpuSensors.map((s) => {
                  const status = getSensorStatus(s, cfg.alertThresholds);
                  const pct = Math.min(100, Math.round((s.currentC / s.critC) * 100));
                  return (
                    <div key={s.id} className="text-xs">
                      <div className="flex items-center justify-between font-mono">
                        <span className="text-slate-700 dark:text-slate-200 truncate pr-2">
                          {s.label}
                        </span>
                        <span
                          className={`tabular-nums font-semibold ${
                            status === 'Kritisch'
                              ? 'text-red-600 dark:text-red-400'
                              : status === 'Warnung'
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-slate-900 dark:text-white'
                          }`}
                        >
                          {formatTemp(s.currentC, cfg.unit)}
                        </span>
                      </div>
                      <div className="mt-1 h-1.5 rounded-full bg-slate-100 dark:bg-white/10 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            status === 'Kritisch'
                              ? 'bg-red-500'
                              : status === 'Warnung'
                              ? 'bg-amber-500'
                              : 'bg-[#0077e6] dark:bg-[#4CC2FF]'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* NVMe SSD Panel */}
            <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between pb-2.5 border-b border-slate-100 dark:border-white/[0.08]">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    NVMe SSD Sensoren
                  </h3>
                  <p className="text-[11px] font-mono text-slate-500">nvme-pci-0100 / 0200 / 0400</p>
                </div>
                <HardDrive className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              </div>
              <div className="space-y-3">
                {nvmeSensors.map((s) => {
                  const status = getSensorStatus(s, cfg.alertThresholds);
                  const pct = Math.min(100, Math.round((s.currentC / s.critC) * 100));
                  return (
                    <div key={s.id} className="text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-medium text-slate-800 dark:text-slate-100 truncate">
                            {s.label}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500">
                            {s.deviceRef} · {s.chip}
                          </div>
                        </div>
                        <div className="text-right font-mono shrink-0">
                          <div
                            className={`tabular-nums font-semibold ${
                              status === 'Kritisch'
                                ? 'text-red-600 dark:text-red-400'
                                : status === 'Warnung'
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-emerald-700 dark:text-emerald-400'
                            }`}
                          >
                            {formatTemp(s.currentC, cfg.unit)}
                          </div>
                          <div className="text-[10px] text-slate-500 tabular-nums">
                            Max {formatTemp(s.maxC, cfg.unit)}
                          </div>
                        </div>
                      </div>
                      <div className="mt-1.5 h-1.5 rounded-full bg-slate-100 dark:bg-white/10 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            status === 'Kritisch'
                              ? 'bg-red-500'
                              : status === 'Warnung'
                              ? 'bg-amber-500'
                              : 'bg-emerald-500'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Motherboard & VRM Panel */}
            <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between pb-2.5 border-b border-slate-100 dark:border-white/[0.08]">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Mainboard, VRM &amp; Chipsatz
                  </h3>
                  <p className="text-[11px] font-mono text-slate-500">nct6798-isa-0290 · jc42</p>
                </div>
                <CircuitBoard className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              </div>
              <div className="space-y-3">
                {boardSensors.map((s) => {
                  const status = getSensorStatus(s, cfg.alertThresholds);
                  const pct = Math.min(100, Math.round((s.currentC / s.critC) * 100));
                  return (
                    <div key={s.id} className="text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-medium text-slate-800 dark:text-slate-100 truncate">
                            {s.label}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500">
                            {s.chip} · {s.adapter}
                          </div>
                        </div>
                        <div className="text-right font-mono shrink-0">
                          <div
                            className={`tabular-nums font-semibold ${
                              status === 'Kritisch'
                                ? 'text-red-600 dark:text-red-400'
                                : status === 'Warnung'
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-slate-900 dark:text-white'
                            }`}
                          >
                            {formatTemp(s.currentC, cfg.unit)}
                          </div>
                          <div className="text-[10px] text-slate-500 tabular-nums">
                            Krit {formatTemp(s.critC, cfg.unit)}
                          </div>
                        </div>
                      </div>
                      <div className="mt-1.5 h-1.5 rounded-full bg-slate-100 dark:bg-white/10 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            status === 'Kritisch'
                              ? 'bg-red-500'
                              : status === 'Warnung'
                              ? 'bg-amber-500'
                              : 'bg-amber-500/80'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>

          {/* Multi-Drive NVMe Array Temperature Heatmap (Live hwmon/smartctl on Arch host, interactive preview otherwise) */}
          {connectionMode === 'live-host' ? (
            <LiveThermalMatrixPanel
              connectionMode={connectionMode}
              authToken={adminToken}
              showRawSmartInspector={false}
              onRequireAuth={onRequireAuth}
            />
          ) : (
            <NvmeThermalHeatmapPanel
              nvmeSensors={nvmeSensors}
              disks={state.disks}
              fans={cfg.fans}
              ambientTempC={boardAmbientTemp ?? 24}
              unit={cfg.unit}
              thresholds={cfg.alertThresholds}
              onOpenSmartCtl={onOpenSmartCtl}
            />
          )}

          {/* Dedicated NVMe SMART Health & Wear-Level Indicator Monitoring */}
          {(() => {
            const nvmeDisks = state.disks.filter((d) => Boolean(d.nvmeLog));
            if (nvmeDisks.length === 0) return null;
            const avgRemainingPct = Math.round(
              nvmeDisks.reduce(
                (sum, d) => sum + Math.max(0, 100 - (d.nvmeLog?.percentageUsed ?? 0)),
                0
              ) / nvmeDisks.length
            );
            const totalWrittenTb = nvmeDisks.reduce(
              (sum, d) => sum + (d.nvmeLog?.dataUnitsWrittenTb ?? 0),
              0
            );
            const totalMediaErrors = nvmeDisks.reduce(
              (sum, d) => sum + (d.nvmeLog?.mediaErrors ?? 0),
              0
            );

            return (
              <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-100 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                      NVMe S.M.A.R.T. Health &amp; Wear-Level Monitor (Log Page 0x02)
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
                      Ø Restlebensdauer {avgRemainingPct}% · TBW gesamt {totalWrittenTb.toFixed(1)} TB · Medienfehler {totalMediaErrors} · Korreliert mit nvme-pci hwmon
                    </p>
                  </div>
                  {onOpenSmartCtl && (
                    <button
                      type="button"
                      onClick={onOpenSmartCtl}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] rounded-lg whitespace-nowrap shrink-0"
                    >
                      Vollständige SmartCtl Diagnose
                      <ArrowUpRight className="w-3.5 h-3.5 text-[#0077e6] dark:text-[#4CC2FF]" />
                    </button>
                  )}
                </div>

                <div className="p-5 grid grid-cols-1 lg:grid-cols-3 gap-4">
                  {nvmeDisks.map((disk) => {
                    const n = disk.nvmeLog!;
                    const matchedSensors = nvmeSensors.filter((s) => s.deviceRef === disk.devicePath);
                    const liveTempC =
                      matchedSensors.length > 0
                        ? Math.max(...matchedSensors.map((s) => s.currentC))
                        : disk.temperatureC;
                    const remainingLife = Math.max(0, 100 - n.percentageUsed);
                    const ratedTbw = n.ratedTbwTb ?? Math.round((disk.capacityGb / 1000) * 1800);
                    const tbwPct = ratedTbw > 0 ? Math.min(100, (n.dataUnitsWrittenTb / ratedTbw) * 100) : n.percentageUsed;
                    const warnMin = n.warningCompositeTempMin ?? 0;
                    const critMin = n.criticalCompositeTempMin ?? 0;
                    const t1Count = n.thermalMgmtT1Count ?? 0;
                    const t2Count = n.thermalMgmtT2Count ?? 0;
                    const waf = n.nandWriteAmplification ?? 1.15;
                    const estMonths = n.estimatedRemainingLifeMonths ?? 72;
                    const pcieLink = n.pcieLinkStatus ?? 'PCIe 4.0 x4';

                    const wearBarClass =
                      n.percentageUsed >= 85
                        ? 'bg-red-500'
                        : n.percentageUsed >= 65
                        ? 'bg-amber-500'
                        : 'bg-emerald-500';
                    const wearTextClass =
                      n.percentageUsed >= 85
                        ? 'text-red-600 dark:text-red-400'
                        : n.percentageUsed >= 65
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-emerald-700 dark:text-emerald-400';

                    return (
                      <div
                        key={disk.id}
                        className="p-4 rounded-xl bg-slate-50 dark:bg-[#050505] border border-slate-200/80 dark:border-white/[0.08] space-y-3.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                              {disk.model}
                            </div>
                            <div className="text-[11px] font-mono text-slate-500 truncate">
                              {disk.devicePath} · {disk.poolName ?? 'Unzugewiesen'} · {pcieLink.split(' ')[0]} {pcieLink.split(' ')[1] ?? ''}
                            </div>
                          </div>
                          <div className="text-right font-mono shrink-0">
                            <div
                              className={`text-sm font-semibold tabular-nums ${
                                liveTempC >= cfg.alertThresholds.nvmeWarnC
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-slate-900 dark:text-white'
                              }`}
                            >
                              {formatTemp(liveTempC, cfg.unit)}
                            </div>
                            <div className="text-[10px] text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-0.5">
                              <ShieldCheck className="w-3 h-3" />
                              {disk.healthStatus}
                            </div>
                          </div>
                        </div>

                        {/* Wear-Level Progress Indicator */}
                        <div>
                          <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                            <span className="text-slate-600 dark:text-slate-300">
                              Wear-Level ({n.percentageUsed}% genutzt)
                            </span>
                            <span className={`font-semibold ${wearTextClass}`}>
                              {remainingLife}% Rest
                            </span>
                          </div>
                          <div className="mt-1.5 relative h-2 w-full bg-slate-200 dark:bg-white/10 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-300 ${wearBarClass}`}
                              style={{ width: `${Math.max(3, Math.min(100, n.percentageUsed))}%` }}
                            />
                            <span className="absolute top-0 bottom-0 left-[65%] w-px bg-amber-500/70" />
                            <span className="absolute top-0 bottom-0 left-[85%] w-px bg-red-500/70" />
                          </div>
                          <div className="mt-1 flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500">
                            <span>
                              {n.dataUnitsWrittenTb.toFixed(1)} / {ratedTbw.toLocaleString('de-DE')} TBW ({tbwPct.toFixed(1)}%)
                            </span>
                            <span>~{estMonths} Mon.</span>
                          </div>
                        </div>

                        {/* Detailed NVMe Health Sub-Metrics */}
                        <div className="pt-2.5 border-t border-slate-200/70 dark:border-white/[0.07] grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px] font-mono tabular-nums">
                          <div className="flex items-center justify-between">
                            <span className="text-slate-500">Spare</span>
                            <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                              {n.availableSparePct}% (≥{n.availableSpareThresholdPct}%)
                            </span>
                          </div>
                          <div className="flex items-center justify-between">
                            <span className="text-slate-500">Media Err</span>
                            <span
                              className={
                                n.mediaErrors > 0
                                  ? 'text-red-500 font-semibold'
                                  : 'text-slate-800 dark:text-slate-200'
                              }
                            >
                              {n.mediaErrors} · {n.criticalWarning}
                            </span>
                          </div>
                          <div className="flex items-center justify-between">
                            <span className="text-slate-500">Throttling</span>
                            <span
                              className={
                                warnMin > 0 || critMin > 0
                                  ? 'text-amber-600 dark:text-amber-400 font-semibold'
                                  : 'text-slate-700 dark:text-slate-300'
                              }
                            >
                              {warnMin}m · T1:{t1Count}/T2:{t2Count}
                            </span>
                          </div>
                          <div className="flex items-center justify-between">
                            <span className="text-slate-500">WAF / Gelesen</span>
                            <span className="text-slate-700 dark:text-slate-300">
                              {waf.toFixed(2)}x · {n.dataUnitsReadTb.toFixed(0)} TB
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })()}

          {/* Full Filterable hwmon Sensor Matrix */}
          <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-[#141414] rounded-lg">
                {(
                  [
                    { id: 'all', label: 'Alle Sensoren' },
                    { id: 'cpu', label: 'CPU' },
                    { id: 'nvme', label: 'NVMe SSD' },
                    { id: 'motherboard', label: 'Mainboard' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setCategoryFilter(item.id)}
                    className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      categoryFilter === item.id
                        ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-white shadow-2xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Sensor oder Chip filtern..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.12] rounded-lg"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-[#050505] text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-white/[0.08]">
                  <tr>
                    <th className="py-2.5 px-6 font-medium">Sensor</th>
                    <th className="py-2.5 px-4 font-medium">hwmon Chip / Bus</th>
                    <th className="py-2.5 px-4 font-medium text-right">Aktuell</th>
                    <th className="py-2.5 px-4 font-medium text-right">Min / Max</th>
                    <th className="py-2.5 px-4 font-medium text-right">High / Crit</th>
                    <th className="py-2.5 px-6 font-medium text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                  {filteredSensors.map((s) => {
                    const status = getSensorStatus(s, cfg.alertThresholds);
                    return (
                      <tr
                        key={s.id}
                        className="hover:bg-slate-50/70 dark:hover:bg-white/[0.03] transition-colors"
                      >
                        <td className="py-2.5 px-6">
                          <div className="font-medium text-slate-900 dark:text-slate-100">
                            {s.label}
                          </div>
                          {s.deviceRef && (
                            <div className="text-[11px] font-mono text-slate-500">
                              Gerät: {s.deviceRef}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-4 font-mono text-slate-600 dark:text-slate-400">
                          {s.chip} · {s.adapter}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                          {formatTemp(s.currentC, cfg.unit)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                          {formatTemp(s.minC, cfg.unit)} / {formatTemp(s.maxC, cfg.unit)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                          {formatTemp(s.highC, cfg.unit)} / {formatTemp(s.critC, cfg.unit)}
                        </td>
                        <td className="py-2.5 px-6 text-right font-medium">
                          <span
                            className={
                              status === 'Kritisch'
                                ? 'text-red-600 dark:text-red-400'
                                : status === 'Warnung'
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-emerald-700 dark:text-emerald-400'
                            }
                          >
                            {status}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredSensors.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-500">
                        Keine Sensoren für diese Filterauswahl gefunden.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: FANS & PWM CONTROL */}
      {activeTab === 'fans' && (
        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-100 dark:border-white/[0.08]">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                PWM-Lüftersteuerung (lm-sensors / fancontrol.service)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Steuerung über Nuvoton Super-I/O (<span className="font-mono">nct6798-isa-0290</span>) mit Ausfallschutz unter {cfg.alertThresholds.fanMinRpm} RPM.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                onNotify('PWM-Kalibrierung (pwmconfig) erfolgreich geprüft — alle 4 Kanäle reagieren.')
              }
              className="px-3.5 py-2 text-xs font-semibold text-white bg-[#0077e6] dark:bg-[#0078D4] rounded-lg whitespace-nowrap shrink-0"
            >
              pwmconfig prüfen
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {cfg.fans.map((fan) => (
              <div
                key={fan.id}
                className="p-4 rounded-xl bg-slate-50 dark:bg-[#050505] border border-slate-200 dark:border-white/[0.08] space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-white">
                      {fan.label}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500">
                      {fan.chip} · Minimum {fan.minRpm} RPM
                    </div>
                  </div>
                  <div className="text-right font-mono">
                    <div className="text-lg font-semibold tabular-nums text-slate-900 dark:text-white">
                      {fan.rpm} RPM
                    </div>
                    <div className="text-[11px] tabular-nums text-[#0077e6] dark:text-[#4CC2FF]">
                      PWM {fan.pwmPct}%
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {(['Auto (SmartFan)', 'Silent', 'Performance', 'Manuell'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => handleFanModeChange(fan.id, m)}
                      className={`px-2.5 py-1 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                        fan.mode === m
                          ? 'bg-[#0077e6] border-[#0077e6] text-white'
                          : 'bg-white dark:bg-[#0A0A0A] border-slate-200 dark:border-white/[0.12] text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>

                <div className="pt-1">
                  <div className="flex items-center justify-between text-[11px] text-slate-500 mb-1">
                    <span>Manuelle PWM-Vorgabe</span>
                    <span className="font-mono tabular-nums">{fan.pwmPct}%</span>
                  </div>
                  <input
                    type="range"
                    min={20}
                    max={100}
                    value={fan.pwmPct}
                    onChange={(e) => handleFanPwmSlider(fan.id, Number(e.target.value))}
                    className="w-full accent-[#0077e6]"
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* TAB 3: CONFIG, KERNEL MODULES & LIVE CLI */}
      {activeTab === 'config' && (
        <div
          className={`grid grid-cols-1 gap-6 ${
            connectionMode !== 'live-host' ? 'lg:grid-cols-2' : ''
          }`}
        >
          {/* Thresholds & Kernel Modules */}
          <div className="space-y-6">
            <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-4">
              <div className="pb-3 border-b border-slate-100 dark:border-white/[0.08]">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Temperatur-Schwellenwerte &amp; Alarmierung
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Löst DSM-Benachrichtigungen, E-Mail-Warnungen und SNMP-Traps bei Überschreitung aus.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block text-slate-500 mb-1">CPU Warnung (°C)</label>
                  <input
                    type="number"
                    min={50}
                    max={95}
                    value={cfg.alertThresholds.cpuWarnC}
                    onChange={(e) =>
                      onUpdateLmSensors({
                        ...cfg,
                        alertThresholds: {
                          ...cfg.alertThresholds,
                          cpuWarnC: Number(e.target.value),
                        },
                      })
                    }
                    className="w-full px-3 py-2 font-mono tabular-nums bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">CPU Kritisch (°C)</label>
                  <input
                    type="number"
                    min={65}
                    max={105}
                    value={cfg.alertThresholds.cpuCritC}
                    onChange={(e) =>
                      onUpdateLmSensors({
                        ...cfg,
                        alertThresholds: {
                          ...cfg.alertThresholds,
                          cpuCritC: Number(e.target.value),
                        },
                      })
                    }
                    className="w-full px-3 py-2 font-mono tabular-nums bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">NVMe SSD Warnung (°C)</label>
                  <input
                    type="number"
                    min={45}
                    max={80}
                    value={cfg.alertThresholds.nvmeWarnC}
                    onChange={(e) =>
                      onUpdateLmSensors({
                        ...cfg,
                        alertThresholds: {
                          ...cfg.alertThresholds,
                          nvmeWarnC: Number(e.target.value),
                        },
                      })
                    }
                    className="w-full px-3 py-2 font-mono tabular-nums bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">NVMe SSD Kritisch (°C)</label>
                  <input
                    type="number"
                    min={60}
                    max={90}
                    value={cfg.alertThresholds.nvmeCritC}
                    onChange={(e) =>
                      onUpdateLmSensors({
                        ...cfg,
                        alertThresholds: {
                          ...cfg.alertThresholds,
                          nvmeCritC: Number(e.target.value),
                        },
                      })
                    }
                    className="w-full px-3 py-2 font-mono tabular-nums bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Mainboard / VRM Warnung (°C)</label>
                  <input
                    type="number"
                    min={45}
                    max={85}
                    value={cfg.alertThresholds.boardWarnC}
                    onChange={(e) =>
                      onUpdateLmSensors({
                        ...cfg,
                        alertThresholds: {
                          ...cfg.alertThresholds,
                          boardWarnC: Number(e.target.value),
                        },
                      })
                    }
                    className="w-full px-3 py-2 font-mono tabular-nums bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Lüfter Alarm unter (RPM)</label>
                  <input
                    type="number"
                    min={200}
                    max={1500}
                    step={50}
                    value={cfg.alertThresholds.fanMinRpm}
                    onChange={(e) =>
                      onUpdateLmSensors({
                        ...cfg,
                        alertThresholds: {
                          ...cfg.alertThresholds,
                          fanMinRpm: Number(e.target.value),
                        },
                      })
                    }
                    className="w-full px-3 py-2 font-mono tabular-nums bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.14] rounded-lg"
                  />
                </div>
              </div>

              <div className="pt-2 flex flex-wrap gap-4 text-xs">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={cfg.alertThresholds.emailAlerts}
                    onChange={(e) =>
                      onUpdateLmSensors({
                        ...cfg,
                        alertThresholds: {
                          ...cfg.alertThresholds,
                          emailAlerts: e.target.checked,
                        },
                      })
                    }
                    className="rounded accent-[#0077e6]"
                  />
                  <span>E-Mail-Warnung bei Übertemperatur</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={cfg.alertThresholds.snmpTraps}
                    onChange={(e) =>
                      onUpdateLmSensors({
                        ...cfg,
                        alertThresholds: {
                          ...cfg.alertThresholds,
                          snmpTraps: e.target.checked,
                        },
                      })
                    }
                    className="rounded accent-[#0077e6]"
                  />
                  <span>SNMPv3 Trap bei Alarm senden</span>
                </label>
              </div>
            </section>

            <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-100 dark:border-white/[0.08]">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Erkannte Linux hwmon Kernel-Module
                </h3>
                <p className="text-xs text-slate-500 mt-0.5 font-mono">
                  /etc/modules-load.d/lm_sensors.conf
                </p>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-white/[0.07] text-xs">
                {cfg.modules.map((mod) => (
                  <div
                    key={mod.name}
                    className="px-6 py-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                        {mod.name}{' '}
                        <span className="font-normal text-slate-500">· {mod.bus}</span>
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">{mod.chip}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateLmSensors({
                          ...cfg,
                          modules: cfg.modules.map((m) =>
                            m.name === mod.name
                              ? { ...m, autoload: !m.autoload, loaded: !m.autoload }
                              : m
                          ),
                        })
                      }
                      className={`px-2.5 py-1 rounded-md text-[11px] font-medium border whitespace-nowrap shrink-0 ${
                        mod.autoload
                          ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400'
                          : 'border-slate-200 dark:border-white/[0.14] text-slate-500'
                      }`}
                    >
                      {mod.autoload ? 'Geladen' : 'Inaktiv'}
                    </button>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* Live lm-sensors CLI / JSON / sensors.d Preview (Mockup/Preview only) */}
          {connectionMode !== 'live-host' && (
            <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 flex flex-col space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-white/[0.08]">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                    lm-sensors Live-Ausgabe &amp; Konfiguration
                  </h2>
                  <p className="text-xs font-mono text-slate-500 mt-0.5">
                    Arch Paket: lm_sensors (sensord.service)
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <div className="flex items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-[#141414] rounded-lg text-[11px]">
                    {(
                      [
                        { id: 'text', label: 'sensors' },
                        { id: 'json', label: 'sensors -j' },
                        { id: 'conf', label: 'sensors.d' },
                      ] as const
                    ).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setCliFormat(item.id)}
                        className={`px-2.5 py-1 rounded-md font-mono ${
                          cliFormat === item.id
                            ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-white font-semibold'
                            : 'text-slate-500'
                        }`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyCli}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg hover:bg-slate-50 dark:hover:bg-white/[0.06]"
                  >
                    {copiedCli ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedCli ? 'Kopiert' : 'Kopieren'}
                  </button>
                </div>
              </div>

              <pre className="flex-1 max-h-[560px] overflow-auto p-4 bg-[#050505] text-slate-200 font-mono text-[11px] leading-relaxed rounded-lg border border-white/[0.1]">
                {sensorsCliOutput}
              </pre>
            </section>
          )}
        </div>
      )}

      {/* TAB 4: AUTOMATED NVME EMAIL & WEBHOOK ALERT RULES */}
      {activeTab === 'alerts' && (
        <NvmeAlertRulesPanel
          state={state}
          liveNvmeSensors={nvmeSensors}
          onUpdateAlerting={onUpdateNvmeAlerting}
          onNotify={onNotify}
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={onRequireAuth}
        />
      )}

      {/* TAB 5: ECC-RAM, PCIe-AER, KERNEL-AUDIT & ANONYMES DIAGNOSE-BUNDLE */}
      {activeTab === 'hardware-audit' && (
        <HardwareKernelAuditPanel
          liveConnected={isLiveHost}
          liveAuthToken={adminToken}
          onAddLog={(_type, _src, msg) => onNotify(msg)}
        />
      )}
    </div>
  );
};
