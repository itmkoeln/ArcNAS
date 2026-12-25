import React, { useState } from 'react';
import {
  Thermometer,
  Terminal,
  Play,
  Copy,
  Check,
  ShieldCheck,
  AlertTriangle,
  Activity,
  Cpu,
  HardDrive,
  Flame,
  Gauge,
  Bell,
  Download,
  FileText,
  FileJson,
  X,
  CalendarClock,
  Stethoscope,
  Lightbulb,
} from 'lucide-react';
import {
  DiskDevice,
  MaintenanceCalendarConfig,
  NasState,
  NvmeAlertingConfig,
} from '../../types/nas';
import { generateSmartCtlRawOutput } from '../../utils/archConfigGenerators';
import {
  exportSmartDiagnosticJson,
  exportSmartDiagnosticPdf,
  SmartExportScope,
} from '../../utils/smartReportExport';
import { NvmeSmartInspectorWidget } from './NvmeSmartInspectorWidget';
import { NvmeTempHistoryChart } from './NvmeTempHistoryChart';
import { LiveSmartNvmeMonitorPanel } from './LiveSmartNvmeMonitorPanel';
import { LiveThermalMatrixPanel } from './LiveThermalMatrixPanel';
import { MaintenanceCalendarPanel } from './MaintenanceCalendarPanel';
import { DiskDoctorWizardPanel } from './DiskDoctorWizardPanel';
import { DriveBayTopologyPanel } from './DriveBayTopologyPanel';
import { SmartWearGuardPanel } from './SmartWearGuardPanel';
import { SmartPredictiveAlertPanel } from './SmartPredictiveAlertPanel';
import { LiveConnectionMode } from '../../utils/liveHostClient';

interface SmartCtlViewProps {
  state: NasState;
  onRunSelfTest: (diskId: string, testType: 'short' | 'long') => void;
  onUpdateNvmeAlerting?: (cfg: NvmeAlertingConfig) => void;
  onUpdateMaintenanceCalendar?: (cfg: MaintenanceCalendarConfig) => void;
  onOpenAlertRules?: () => void;
  onNotify?: (msg: string) => void;
  connectionMode?: LiveConnectionMode;
  adminToken?: string | null;
  onRequireAuth?: () => void;
  initialSubTab?: string | null;
}

function getWearLevelTone(percentageUsed: number): {
  label: string;
  textClass: string;
  barClass: string;
} {
  if (percentageUsed >= 85) {
    return {
      label: 'Kritischer Verschleiß',
      textClass: 'text-red-600 dark:text-red-400',
      barClass: 'bg-red-500',
    };
  }
  if (percentageUsed >= 65) {
    return {
      label: 'Erhöhter Verschleiß',
      textClass: 'text-amber-600 dark:text-amber-400',
      barClass: 'bg-amber-500',
    };
  }
  return {
    label: 'Optimal',
    textClass: 'text-emerald-700 dark:text-emerald-400',
    barClass: 'bg-emerald-500',
  };
}

function getNvmeMetrics(disk: DiskDevice, isLiveHost: boolean) {
  const n = disk.nvmeLog!;
  const percentageUsed = n.percentageUsed;
  const remainingLifePct = Math.max(0, 100 - percentageUsed);
  const ratedTbwTb = n.ratedTbwTb ?? (isLiveHost ? 0 : Math.round((disk.capacityGb / 1000) * 1800));
  const tbwUsedPct = ratedTbwTb > 0 ? Math.min(100, (n.dataUnitsWrittenTb / ratedTbwTb) * 100) : percentageUsed;
  const dwpdRating = n.dwpdRating ?? (isLiveHost ? null : 1.0);
  const hostReadCommandsM = n.hostReadCommandsM ?? (isLiveHost ? 0 : Number((n.dataUnitsReadTb * 15.2).toFixed(1)));
  const hostWriteCommandsM = n.hostWriteCommandsM ?? (isLiveHost ? 0 : Number((n.dataUnitsWrittenTb * 11.4).toFixed(1)));
  const controllerBusyTimeMin = n.controllerBusyTimeMin ?? (isLiveHost ? 0 : Math.round(disk.powerOnHours * 0.65));
  const errorLogEntries = n.errorLogEntries ?? 0;
  const warningCompositeTempMin = n.warningCompositeTempMin ?? 0;
  const criticalCompositeTempMin = n.criticalCompositeTempMin ?? 0;
  const thermalMgmtT1Count = n.thermalMgmtT1Count ?? 0;
  const thermalMgmtT2Count = n.thermalMgmtT2Count ?? 0;
  const pcieLinkStatus = n.pcieLinkStatus || (isLiveHost ? 'PCIe-Link via sysfs unbekannt' : 'PCIe 4.0 x4 (64 GT/s)');
  const nandWriteAmplification = n.nandWriteAmplification ?? (isLiveHost ? null : 1.15);
  const estimatedRemainingLifeMonths =
    n.estimatedRemainingLifeMonths ??
    (percentageUsed > 0 && disk.powerOnHours > 0
      ? Math.max(1, Math.round((remainingLifePct / percentageUsed) * (disk.powerOnHours / 730)))
      : isLiveHost
        ? null
        : 60);

  return {
    n,
    percentageUsed,
    remainingLifePct,
    ratedTbwTb,
    tbwUsedPct,
    dwpdRating,
    hostReadCommandsM,
    hostWriteCommandsM,
    controllerBusyTimeMin,
    errorLogEntries,
    warningCompositeTempMin,
    criticalCompositeTempMin,
    thermalMgmtT1Count,
    thermalMgmtT2Count,
    pcieLinkStatus,
    nandWriteAmplification,
    estimatedRemainingLifeMonths,
  };
}

export const SmartCtlView: React.FC<SmartCtlViewProps> = ({
  state,
  onRunSelfTest,
  onUpdateNvmeAlerting,
  onUpdateMaintenanceCalendar,
  onOpenAlertRules,
  onNotify,
  connectionMode = 'preview',
  adminToken = null,
  onRequireAuth,
  initialSubTab = null,
}) => {
  const [smartTab, setSmartTab] = useState<'diagnostics' | 'predictive' | 'drive-bays' | 'doctor' | 'schedule'>(() =>
    initialSubTab === 'predictive' ||
    initialSubTab === 'drive-bays' ||
    initialSubTab === 'doctor' ||
    initialSubTab === 'schedule'
      ? initialSubTab
      : 'diagnostics'
  );
  React.useEffect(() => {
    if (
      initialSubTab === 'diagnostics' ||
      initialSubTab === 'predictive' ||
      initialSubTab === 'drive-bays' ||
      initialSubTab === 'doctor' ||
      initialSubTab === 'schedule'
    ) {
      setSmartTab(initialSubTab);
    }
  }, [initialSubTab]);
  const [selectedDiskId, setSelectedDiskId] = useState<string>(state.disks[0]?.id ?? '');
  const [viewMode, setViewMode] = useState<'structured' | 'raw'>('structured');
  const [copied, setCopied] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);
  const [exportScope, setExportScope] = useState<SmartExportScope>('all');
  const [includeRawLogs, setIncludeRawLogs] = useState(true);
  const [includeSensorAndAlertConfig, setIncludeSensorAndAlertConfig] = useState(true);
  const [exportFeedback, setExportFeedback] = useState<string | null>(null);

  const selectedDisk = state.disks.find((d) => d.id === selectedDiskId) ?? state.disks[0];
  const rawOutput = selectedDisk ? generateSmartCtlRawOutput(selectedDisk) : '';
  const nvmeDisks = state.disks.filter((d) => Boolean(d.nvmeLog));
  const avgNvmeRemainingPct =
    nvmeDisks.length > 0
      ? Math.round(
          nvmeDisks.reduce((sum, d) => sum + Math.max(0, 100 - (d.nvmeLog?.percentageUsed ?? 0)), 0) /
            nvmeDisks.length
        )
      : 100;
  const totalNvmeWrittenTb = nvmeDisks.reduce(
    (sum, d) => sum + (d.nvmeLog?.dataUnitsWrittenTb ?? 0),
    0
  );
  const totalNvmeMediaErrors = nvmeDisks.reduce(
    (sum, d) => sum + (d.nvmeLog?.mediaErrors ?? 0),
    0
  );

  const handleCopy = () => {
    navigator.clipboard?.writeText(rawOutput);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const runExport = (format: 'pdf' | 'json', scopeOverride?: SmartExportScope) => {
    const scope = scopeOverride ?? exportScope;
    const opts = {
      scope,
      selectedDiskId: selectedDisk?.id,
      includeRawLogs,
      includeSensorAndAlertConfig,
    };
    const filename =
      format === 'pdf'
        ? exportSmartDiagnosticPdf(state, opts)
        : exportSmartDiagnosticJson(state, opts);
    const msg = `Diagnosebericht "${filename}" erfolgreich erstellt und heruntergeladen.`;
    setExportFeedback(msg);
    onNotify?.(msg);
    window.setTimeout(() => setExportFeedback(null), 4500);
  };

  const nvmeDetail = selectedDisk?.nvmeLog
    ? getNvmeMetrics(selectedDisk, connectionMode === 'live-host')
    : null;
  const nvmeWearTone = nvmeDetail ? getWearLevelTone(nvmeDetail.percentageUsed) : null;

  return (
    <div className="space-y-6">
      {/* Top-Level Navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#111111] rounded-lg">
          <button
            type="button"
            onClick={() => setSmartTab('diagnostics')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
              smartTab === 'diagnostics'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <HardDrive className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
            Laufwerks-Diagnose &amp; NVMe ({state.disks.length})
          </button>
          <button
            type="button"
            onClick={() => setSmartTab('predictive')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
              smartTab === 'predictive'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Bell className="w-3.5 h-3.5 text-amber-500" />
            Ausfallprognose &amp; E-Mail-Alarme
          </button>
          <button
            type="button"
            onClick={() => setSmartTab('drive-bays')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
              smartTab === 'drive-bays'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Lightbulb className="w-3.5 h-3.5 text-amber-500" />
            Drive-Bay-Karte &amp; LED-Ortung
          </button>
          <button
            type="button"
            onClick={() => setSmartTab('doctor')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
              smartTab === 'doctor'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Stethoscope className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
            Laufwerks-Doktor &amp; Tausch
          </button>
          <button
            type="button"
            onClick={() => setSmartTab('schedule')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
              smartTab === 'schedule'
                ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <CalendarClock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            Automatische Pflege &amp; Zeitplan
          </button>
        </div>
      </div>

      {smartTab === 'predictive' ? (
        <SmartPredictiveAlertPanel
          state={state}
          onSelectDisk={(diskId) => {
            setSelectedDiskId(diskId);
            setSmartTab('diagnostics');
          }}
          onRunSelfTest={onRunSelfTest}
          onUpdateAlerting={onUpdateNvmeAlerting}
          onOpenFullAlertSettings={onOpenAlertRules}
          onNotify={onNotify}
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={onRequireAuth}
        />
      ) : smartTab === 'drive-bays' ? (
        <DriveBayTopologyPanel
          disks={state.disks}
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={() => onRequireAuth?.()}
          onNotify={(msg) => onNotify?.(msg)}
        />
      ) : smartTab === 'doctor' ? (
        <DiskDoctorWizardPanel
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={() => onRequireAuth?.()}
          onNotify={(msg) => onNotify?.(msg)}
        />
      ) : smartTab === 'schedule' ? (
        <MaintenanceCalendarPanel
          state={state}
          onUpdateMaintenanceCalendar={(cfg) => onUpdateMaintenanceCalendar?.(cfg)}
          onNotify={(msg) => onNotify?.(msg)}
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={onRequireAuth}
        />
      ) : (
        <>
      {/* NVMe Fleet Health & Wear-Level Summary Strip */}
      {nvmeDisks.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-4 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>NVMe Ø Restlebensdauer</span>
              <Gauge className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            </div>
            <div className="mt-1.5 text-2xl font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
              {avgNvmeRemainingPct}%
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {nvmeDisks.length} NVMe-SSDs aktiv · Log Page 0x02
            </p>
          </div>

          <div className="p-4 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>Gesamt geschriebene Daten (TBW)</span>
              <HardDrive className="w-4 h-4 text-[#0077e6] dark:text-[#4CC2FF]" />
            </div>
            <div className="mt-1.5 text-2xl font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
              {totalNvmeWrittenTb.toFixed(1)} TB
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              Summe über alle NVMe-Namespaces
            </p>
          </div>

          <div className="p-4 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>Medien- &amp; Integritätsfehler</span>
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            </div>
            <div
              className={`mt-1.5 text-2xl font-mono font-semibold tabular-nums ${
                totalNvmeMediaErrors > 0
                  ? 'text-red-600 dark:text-red-400'
                  : 'text-emerald-700 dark:text-emerald-400'
              }`}
            >
              {totalNvmeMediaErrors}
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono">
              Critical Warning: 0x00 (Unauffällig)
            </p>
          </div>

          <div className="p-4 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>Höchster NVMe-Verschleiß</span>
              <Activity className="w-4 h-4 text-amber-600 dark:text-amber-400" />
            </div>
            {(() => {
              const highest = [...nvmeDisks].sort(
                (a, b) => (b.nvmeLog?.percentageUsed ?? 0) - (a.nvmeLog?.percentageUsed ?? 0)
              )[0];
              const used = highest?.nvmeLog?.percentageUsed ?? 0;
              return (
                <>
                  <div className="mt-1.5 text-2xl font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                    {used}%{' '}
                    <span className="text-xs font-normal text-slate-500">genutzt</span>
                  </div>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono truncate">
                    {highest?.devicePath} · {highest?.poolName ?? 'Unzugewiesen'}
                  </p>
                </>
              );
            })()}
          </div>
        </div>
      )}

      {/* Interactive Recharts NVMe Temperature History Chart (Fleet & Per-Drive Sensors) */}
      {nvmeDisks.length > 0 && (
        <NvmeTempHistoryChart
          state={state}
          selectedDiskId={selectedDisk?.id ?? ''}
          onSelectDisk={(diskId) => setSelectedDiskId(diskId)}
          onNotify={onNotify}
          connectionMode={connectionMode}
        />
      )}

      {/* Dedicated NVMe SMART Attribute Inspector Widget (Wear-Level Gauges + Temp Sparklines) */}
      {nvmeDisks.length > 0 && (
        <NvmeSmartInspectorWidget
          state={state}
          selectedDiskId={selectedDisk?.id ?? ''}
          onSelectDisk={(diskId) => setSelectedDiskId(diskId)}
          connectionMode={connectionMode}
        />
      )}

      {/* v2.85.0 Historischer SMART- & NVMe-Verschleiß-Wächter mit Test-Zeitplan */}
      <SmartWearGuardPanel
        connectionMode={connectionMode || 'preview'}
        adminToken={adminToken ?? null}
        onRequireAuth={onRequireAuth}
        onNotify={(msg) => onNotify?.(msg)}
      />

      {/* v2.89.0 Echter S.M.A.R.T.- & NVMe-Gesundheitsmonitor mit Selbsttest */}
      <LiveSmartNvmeMonitorPanel
        connectionMode={connectionMode}
        adminToken={adminToken}
        onRequireAuth={onRequireAuth}
        onNotify={onNotify}
      />

      {/* v2.90.0 Live Thermal-Matrix (/sys/class/hwmon) & echte smartctl -a Rohdaten */}
      {connectionMode === 'live-host' && (
        <LiveThermalMatrixPanel
          connectionMode={connectionMode}
          authToken={adminToken}
          showRawSmartInspector
          onRequireAuth={onRequireAuth}
        />
      )}

      {/* Disk Inventory Table (Preview / Legacy fallback only — replaced by live engines on Arch host) */}
      {connectionMode !== 'live-host' && (
      <>
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 dark:border-white/[0.09] flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
              Physische Laufwerke &amp; S.M.A.R.T. Übersicht (smartmontools 7.4)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Wählen Sie ein Laufwerk für NVMe Wear-Level-Diagnose, <span className="font-mono">smartctl -a</span> Attribute und Selbsttests.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
              {state.disks.length} erkannte Blockgeräte · smartd aktiv
            </span>
            <button
              type="button"
              onClick={() => setShowExportModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Bericht exportieren (PDF / JSON)
            </button>
            {onOpenAlertRules && (
              <button
                type="button"
                onClick={onOpenAlertRules}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] rounded-lg whitespace-nowrap shrink-0"
              >
                <Bell className="w-3.5 h-3.5 text-[#FF6B00]" />
                Alarme ({state.nvmeAlerting.rules.filter((r) => r.enabled).length})
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 dark:bg-[#050505] text-xs text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-white/[0.09]">
              <tr>
                <th className="py-2.5 px-6 font-medium">Gerät</th>
                <th className="py-2.5 px-4 font-medium">Modell &amp; Seriennummer</th>
                <th className="py-2.5 px-4 font-medium">Pool</th>
                <th className="py-2.5 px-4 font-medium text-right">Kapazität</th>
                <th className="py-2.5 px-4 font-medium">Verschleiß (Wear-Level)</th>
                <th className="py-2.5 px-4 font-medium text-right">Temp.</th>
                <th className="py-2.5 px-4 font-medium text-right">Betriebsstunden</th>
                <th className="py-2.5 px-6 font-medium text-right">SMART Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/[0.07]">
              {state.disks.map((disk) => {
                const isSelected = disk.id === selectedDisk?.id;
                const wearPct = disk.nvmeLog?.percentageUsed;
                const tone = wearPct !== undefined ? getWearLevelTone(wearPct) : null;
                return (
                  <tr
                    key={disk.id}
                    onClick={() => setSelectedDiskId(disk.id)}
                    className={`cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-[#0077e6]/8 dark:bg-[#4CC2FF]/12'
                        : 'hover:bg-slate-50/70 dark:hover:bg-white/[0.04]'
                    }`}
                  >
                    <td className="py-3 px-6 font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {disk.devicePath}
                    </td>
                    <td className="py-3 px-4">
                      <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                        {disk.model}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                        SN: {disk.serial} · FW {disk.firmware} · {disk.interfaceType}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs font-mono text-slate-600 dark:text-slate-300">
                      {disk.poolName ?? 'Frei (Unzugewiesen)'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                      {(disk.capacityGb / 1000).toFixed(2)} TB
                    </td>
                    <td className="py-3 px-4 min-w-[160px]">
                      {wearPct !== undefined && tone ? (
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
                            <span className={`font-semibold ${tone.textClass}`}>
                              {100 - wearPct}% Rest
                            </span>
                            <span className="text-slate-500">{wearPct}% genutzt</span>
                          </div>
                          <div className="h-1.5 w-full bg-slate-100 dark:bg-white/10 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full ${tone.barClass}`}
                              style={{ width: `${Math.max(3, Math.min(100, wearPct))}%` }}
                            />
                          </div>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400 dark:text-slate-500 font-mono">
                          HDD · {disk.rpm}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                      <span
                        className={
                          disk.temperatureC >= 45
                            ? 'text-amber-600 dark:text-amber-400 font-semibold'
                            : 'text-slate-700 dark:text-slate-300'
                        }
                      >
                        {disk.temperatureC} °C
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-600 dark:text-slate-400">
                      {disk.powerOnHours.toLocaleString('de-DE')} h
                    </td>
                    <td className="py-3 px-6 text-right text-xs font-semibold">
                      <span
                        className={`inline-flex items-center gap-1 ${
                          disk.healthStatus === 'PASSED'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {disk.healthStatus === 'PASSED' ? (
                          <ShieldCheck className="w-3.5 h-3.5" />
                        ) : (
                          <AlertTriangle className="w-3.5 h-3.5" />
                        )}
                        {disk.healthStatus}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Selected Disk Deep SmartCtl Inspector */}
      {selectedDisk && (
        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-100 dark:border-white/[0.09]">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                SmartCtl Detailanalyse:{' '}
                <span className="font-mono text-[#0067C0] dark:text-[#4CC2FF]">
                  {selectedDisk.devicePath}
                </span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono">
                {selectedDisk.model} · SN {selectedDisk.serial} · Letzter Test: {selectedDisk.lastSelfTest}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#141414] rounded-lg">
                <button
                  type="button"
                  onClick={() => setViewMode('structured')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    viewMode === 'structured'
                      ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Strukturiert
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('raw')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    viewMode === 'raw'
                      ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <Terminal className="w-3.5 h-3.5" />
                  smartctl -a Ausgabe
                </button>
              </div>

              <button
                type="button"
                onClick={() => runExport('pdf', 'selected')}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.07] rounded-lg whitespace-nowrap shrink-0"
                title={`PDF-Diagnose für ${selectedDisk.devicePath} herunterladen`}
              >
                <FileText className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                PDF
              </button>
              <button
                type="button"
                onClick={() => runExport('json', 'selected')}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.07] rounded-lg whitespace-nowrap shrink-0"
                title={`JSON-Diagnose für ${selectedDisk.devicePath} herunterladen`}
              >
                <FileJson className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                JSON
              </button>
              <button
                type="button"
                onClick={() => onRunSelfTest(selectedDisk.id, 'short')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.07] rounded-lg whitespace-nowrap shrink-0"
              >
                <Play className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                Kurzer Test
              </button>
              <button
                type="button"
                onClick={() => onRunSelfTest(selectedDisk.id, 'long')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg whitespace-nowrap shrink-0"
              >
                <Play className="w-3.5 h-3.5" />
                Erweiterter Test
              </button>
            </div>
          </div>

          {viewMode === 'structured' ? (
            nvmeDetail && nvmeWearTone ? (
              <div className="mt-5 space-y-5">
                {/* NVMe Wear-Level & Endurance Hero Banner */}
                <div className="p-5 bg-slate-50 dark:bg-[#050505] border border-slate-200/80 dark:border-white/[0.09] rounded-xl space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        NVMe NAND Wear-Level Indicator (SMART Log Page 0x02)
                      </div>
                      <div className="mt-1 flex items-baseline gap-3">
                        <span className="text-3xl font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                          {nvmeDetail.remainingLifePct}%
                        </span>
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          geschätzte Restlebensdauer
                        </span>
                        <span className={`text-xs font-semibold ${nvmeWearTone.textClass}`}>
                          · {nvmeWearTone.label}
                        </span>
                      </div>
                    </div>

                    <div className="text-right font-mono text-xs tabular-nums space-y-0.5">
                      <div className="text-slate-900 dark:text-white font-semibold">
                        {nvmeDetail.ratedTbwTb > 0
                          ? `${nvmeDetail.n.dataUnitsWrittenTb.toFixed(1)} TB / ${nvmeDetail.ratedTbwTb.toLocaleString('de-DE')} TBW`
                          : `${nvmeDetail.n.dataUnitsWrittenTb.toFixed(1)} TB geschrieben`}
                      </div>
                      <div className="text-slate-500 dark:text-slate-400">
                        {nvmeDetail.dwpdRating !== null ? `DWPD ${nvmeDetail.dwpdRating.toFixed(1)} · ` : ''}
                        {nvmeDetail.nandWriteAmplification !== null
                          ? `WAF ${nvmeDetail.nandWriteAmplification.toFixed(2)}x · `
                          : ''}
                        {nvmeDetail.estimatedRemainingLifeMonths !== null
                          ? `Restlaufzeit ~${nvmeDetail.estimatedRemainingLifeMonths} Monate`
                          : `Abnutzung ${nvmeDetail.percentageUsed}% (SMART 0x02)`}
                      </div>
                    </div>
                  </div>

                  {/* Multi-Segment Wear Indicator Track */}
                  <div>
                    <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mb-1.5">
                      <span>Abnutzung (Percentage Used): {nvmeDetail.percentageUsed}%</span>
                      <span>TBW-Auslastung: {nvmeDetail.tbwUsedPct.toFixed(1)}%</span>
                    </div>
                    <div className="relative h-3 w-full bg-slate-200/80 dark:bg-white/[0.09] rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${nvmeWearTone.barClass}`}
                        style={{ width: `${Math.max(2, Math.min(100, nvmeDetail.percentageUsed))}%` }}
                      />
                      {/* Threshold markers at 65% and 85% */}
                      <span
                        title="Warnschwelle (65%)"
                        className="absolute top-0 bottom-0 left-[65%] w-px bg-amber-500/80"
                      />
                      <span
                        title="Kritische Schwelle (85%)"
                        className="absolute top-0 bottom-0 left-[85%] w-px bg-red-500/80"
                      />
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-[10px] font-mono text-slate-400 tabular-nums">
                      <span>0% (Neu)</span>
                      <span>65% Warnung</span>
                      <span>85% Tausch planen</span>
                      <span>100% TBW erreicht</span>
                    </div>
                  </div>
                </div>

                {/* 6-Metric NVMe Health Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {/* Available Spare */}
                  <div className="p-4 bg-slate-50 dark:bg-[#050505] border border-slate-100 dark:border-white/[0.09] rounded-lg">
                    <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                      <span>Verfügbare NAND-Reserve (Spare)</span>
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                    </div>
                    <div className="mt-1.5 flex items-baseline gap-2 font-mono tabular-nums">
                      <span
                        className={`text-xl font-semibold ${
                          nvmeDetail.n.availableSparePct <= nvmeDetail.n.availableSpareThresholdPct + 10
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {nvmeDetail.n.availableSparePct}%
                      </span>
                      <span className="text-xs text-slate-500">
                        Schwelle {nvmeDetail.n.availableSpareThresholdPct}%
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 w-full bg-slate-200 dark:bg-white/10 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-emerald-500 rounded-full"
                        style={{ width: `${nvmeDetail.n.availableSparePct}%` }}
                      />
                    </div>
                  </div>

                  {/* Media Errors & Critical Warning */}
                  <div className="p-4 bg-slate-50 dark:bg-[#050505] border border-slate-100 dark:border-white/[0.09] rounded-lg">
                    <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                      <span>Medienfehler &amp; Error Log</span>
                      <AlertTriangle
                        className={`w-3.5 h-3.5 ${
                          nvmeDetail.n.mediaErrors > 0 ? 'text-red-500' : 'text-emerald-500'
                        }`}
                      />
                    </div>
                    <div
                      className={`mt-1.5 text-xl font-mono font-semibold tabular-nums ${
                        nvmeDetail.n.mediaErrors > 0
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {nvmeDetail.n.mediaErrors} Fehler
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-mono tabular-nums">
                      Critical Warning: {nvmeDetail.n.criticalWarning} · Log-Einträge: {nvmeDetail.errorLogEntries}
                    </div>
                  </div>

                  {/* Thermal Throttling & Temp */}
                  <div className="p-4 bg-slate-50 dark:bg-[#050505] border border-slate-100 dark:border-white/[0.09] rounded-lg">
                    <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                      <span>Thermik &amp; Throttling</span>
                      <Flame className="w-3.5 h-3.5 text-amber-500" />
                    </div>
                    <div className="mt-1.5 flex items-baseline gap-2 font-mono tabular-nums">
                      <span className="text-xl font-semibold text-slate-900 dark:text-white">
                        {selectedDisk.temperatureC} °C
                      </span>
                      <span className="text-xs text-slate-500">
                        T1: {nvmeDetail.thermalMgmtT1Count} · T2: {nvmeDetail.thermalMgmtT2Count}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-mono tabular-nums">
                      Warnzeit: {nvmeDetail.warningCompositeTempMin} min · Kritisch: {nvmeDetail.criticalCompositeTempMin} min
                    </div>
                  </div>

                  {/* Host Read / Write Commands */}
                  <div className="p-4 bg-slate-50 dark:bg-[#050505] border border-slate-100 dark:border-white/[0.09] rounded-lg">
                    <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                      <span>Host I/O Durchsatz &amp; Befehle</span>
                      <Activity className="w-3.5 h-3.5 text-[#0077e6] dark:text-[#4CC2FF]" />
                    </div>
                    <div className="mt-1.5 text-xl font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                      {nvmeDetail.n.dataUnitsReadTb.toFixed(1)} TB <span className="text-xs font-normal text-slate-500">gelesen</span>
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-mono tabular-nums">
                      Read {nvmeDetail.hostReadCommandsM}M · Write {nvmeDetail.hostWriteCommandsM}M Cmds
                    </div>
                  </div>

                  {/* Power & Controller Busy */}
                  <div className="p-4 bg-slate-50 dark:bg-[#050505] border border-slate-100 dark:border-white/[0.09] rounded-lg">
                    <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                      <span>Stromzyklen &amp; Controller-Last</span>
                      <Thermometer className="w-3.5 h-3.5 text-slate-400" />
                    </div>
                    <div className="mt-1.5 text-xl font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                      {nvmeDetail.n.powerCycles} Zyklen
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-mono tabular-nums">
                      {nvmeDetail.n.unsafeShutdowns} unsicher · Busy {nvmeDetail.controllerBusyTimeMin.toLocaleString('de-DE')} min
                    </div>
                  </div>

                  {/* PCIe Link & Firmware */}
                  <div className="p-4 bg-slate-50 dark:bg-[#050505] border border-slate-100 dark:border-white/[0.09] rounded-lg">
                    <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                      <span>PCIe Link &amp; NAND-Effizienz</span>
                      <Cpu className="w-3.5 h-3.5 text-[#0077e6] dark:text-[#4CC2FF]" />
                    </div>
                    <div className="mt-1.5 text-base font-mono font-semibold text-slate-900 dark:text-white truncate">
                      {nvmeDetail.pcieLinkStatus}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-mono tabular-nums">
                      {nvmeDetail.nandWriteAmplification !== null
                        ? `WAF ${nvmeDetail.nandWriteAmplification.toFixed(2)}x · `
                        : ''}
                      FW {selectedDisk.firmware}
                    </div>
                  </div>
                </div>

                {/* Detailed NVMe Log Page 0x02 Table */}
                <div className="overflow-x-auto border border-slate-200/80 dark:border-white/[0.08] rounded-xl">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 dark:bg-[#050505] text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-white/[0.08]">
                      <tr>
                        <th className="py-2.5 px-4 font-medium">NVMe Log 0x02 Feld</th>
                        <th className="py-2.5 px-4 font-medium">Beschreibung</th>
                        <th className="py-2.5 px-4 font-medium text-right">Aktueller Wert</th>
                        <th className="py-2.5 px-4 font-medium text-right">Referenz / Limit</th>
                        <th className="py-2.5 px-4 font-medium text-right">Bewertung</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06] font-mono tabular-nums">
                      {[
                        {
                          field: 'critical_warning',
                          desc: 'NVMe Critical Warning Bitmask',
                          val: nvmeDetail.n.criticalWarning,
                          ref: '0x00',
                          ok: nvmeDetail.n.criticalWarning === '0x00',
                        },
                        {
                          field: 'percentage_used',
                          desc: 'Hersteller-Verschleißindikator (Wear-Level)',
                          val: `${nvmeDetail.percentageUsed}%`,
                          ref: '< 85%',
                          ok: nvmeDetail.percentageUsed < 65,
                          warn: nvmeDetail.percentageUsed >= 65 && nvmeDetail.percentageUsed < 85,
                        },
                        {
                          field: 'available_spare',
                          desc: 'Verbleibende Reserveblöcke (Over-Provisioning)',
                          val: `${nvmeDetail.n.availableSparePct}%`,
                          ref: `>= ${nvmeDetail.n.availableSpareThresholdPct}%`,
                          ok: nvmeDetail.n.availableSparePct > nvmeDetail.n.availableSpareThresholdPct + 10,
                          warn:
                            nvmeDetail.n.availableSparePct <= nvmeDetail.n.availableSpareThresholdPct + 10 &&
                            nvmeDetail.n.availableSparePct > nvmeDetail.n.availableSpareThresholdPct,
                        },
                        {
                          field: 'data_units_written',
                          desc: 'Kumulierte Host-Schreibmenge (TBW)',
                          val: `${nvmeDetail.n.dataUnitsWrittenTb.toFixed(1)} TB`,
                          ref: nvmeDetail.ratedTbwTb > 0 ? `${nvmeDetail.ratedTbwTb.toLocaleString('de-DE')} TBW` : 'SMART Log 0x02',
                          ok: nvmeDetail.tbwUsedPct < 75,
                          warn: nvmeDetail.tbwUsedPct >= 75 && nvmeDetail.tbwUsedPct < 90,
                        },
                        {
                          field: 'data_units_read',
                          desc: 'Kumulierte Host-Lesemenge',
                          val: `${nvmeDetail.n.dataUnitsReadTb.toFixed(1)} TB`,
                          ref: 'Unbegrenzt',
                          ok: true,
                        },
                        {
                          field: 'media_errors',
                          desc: 'Unkorrigierbare NAND/ECC Medienfehler',
                          val: String(nvmeDetail.n.mediaErrors),
                          ref: '0',
                          ok: nvmeDetail.n.mediaErrors === 0,
                        },
                        {
                          field: 'num_err_log_entries',
                          desc: 'Einträge im NVMe Error Information Log',
                          val: String(nvmeDetail.errorLogEntries),
                          ref: '0',
                          ok: nvmeDetail.errorLogEntries === 0,
                          warn: nvmeDetail.errorLogEntries > 0 && nvmeDetail.errorLogEntries < 10,
                        },
                        {
                          field: 'warning_temp_time',
                          desc: 'Zeit oberhalb Composite-Warntemperatur',
                          val: `${nvmeDetail.warningCompositeTempMin} min`,
                          ref: '0 min',
                          ok: nvmeDetail.warningCompositeTempMin === 0,
                          warn: nvmeDetail.warningCompositeTempMin > 0 && nvmeDetail.warningCompositeTempMin < 30,
                        },
                        {
                          field: 'critical_comp_time',
                          desc: 'Zeit oberhalb kritischer Temperatur',
                          val: `${nvmeDetail.criticalCompositeTempMin} min`,
                          ref: '0 min',
                          ok: nvmeDetail.criticalCompositeTempMin === 0,
                        },
                        {
                          field: 'thermal_mgmt_transitions',
                          desc: 'Thermal Throttling Übergänge (T1 / T2)',
                          val: `${nvmeDetail.thermalMgmtT1Count} / ${nvmeDetail.thermalMgmtT2Count}`,
                          ref: '0 / 0',
                          ok: nvmeDetail.thermalMgmtT1Count === 0 && nvmeDetail.thermalMgmtT2Count === 0,
                          warn: nvmeDetail.thermalMgmtT1Count > 0 && nvmeDetail.thermalMgmtT2Count === 0,
                        },
                        {
                          field: 'controller_busy_time',
                          desc: 'Aktive Controller-I/O-Zeit',
                          val: `${nvmeDetail.controllerBusyTimeMin.toLocaleString('de-DE')} min`,
                          ref: 'Informativ',
                          ok: true,
                        },
                        {
                          field: 'unsafe_shutdowns',
                          desc: 'Unerwartete Spannungsverluste (PLP-geschützt)',
                          val: String(nvmeDetail.n.unsafeShutdowns),
                          ref: 'Minimal',
                          ok: nvmeDetail.n.unsafeShutdowns <= 5,
                          warn: nvmeDetail.n.unsafeShutdowns > 5,
                        },
                      ].map((row) => (
                        <tr
                          key={row.field}
                          className="hover:bg-slate-50/70 dark:hover:bg-white/[0.03]"
                        >
                          <td className="py-2.5 px-4 text-[#0067C0] dark:text-[#4CC2FF] font-medium">
                            {row.field}
                          </td>
                          <td className="py-2.5 px-4 font-sans text-slate-700 dark:text-slate-300">
                            {row.desc}
                          </td>
                          <td className="py-2.5 px-4 text-right font-semibold text-slate-900 dark:text-white">
                            {row.val}
                          </td>
                          <td className="py-2.5 px-4 text-right text-slate-500">{row.ref}</td>
                          <td className="py-2.5 px-4 text-right font-sans font-semibold">
                            <span
                              className={
                                row.ok
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : row.warn
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-red-600 dark:text-red-400'
                              }
                            >
                              {row.ok ? 'Normal' : row.warn ? 'Beobachten' : 'Kritisch'}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              <div className="mt-5 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-[#050505] text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-white/[0.09]">
                    <tr>
                      <th className="py-2 px-4 font-medium">ID</th>
                      <th className="py-2 px-4 font-medium">SMART Attribut</th>
                      <th className="py-2 px-4 font-medium text-right">Wert</th>
                      <th className="py-2 px-4 font-medium text-right">Schlechtester</th>
                      <th className="py-2 px-4 font-medium text-right">Grenzwert</th>
                      <th className="py-2 px-4 font-medium text-right">Rohwert (RAW)</th>
                      <th className="py-2 px-4 font-medium text-right">Bewertung</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-white/[0.07] font-mono tabular-nums">
                    {selectedDisk.smartAttributes.map((attr) => (
                      <tr key={attr.id} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.04]">
                        <td className="py-2.5 px-4 text-slate-500">{attr.id}</td>
                        <td className="py-2.5 px-4 text-slate-900 dark:text-slate-100 font-medium">
                          {attr.name}
                        </td>
                        <td className="py-2.5 px-4 text-right text-slate-700 dark:text-slate-300">{attr.value}</td>
                        <td className="py-2.5 px-4 text-right text-slate-700 dark:text-slate-300">{attr.worst}</td>
                        <td className="py-2.5 px-4 text-right text-slate-500">{attr.thresh}</td>
                        <td className="py-2.5 px-4 text-right text-slate-900 dark:text-slate-100">
                          {attr.rawValue}
                        </td>
                        <td className="py-2.5 px-4 text-right font-sans font-semibold">
                          <span
                            className={
                              attr.status === 'OK'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : attr.status === 'WARN'
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-red-600 dark:text-red-400'
                            }
                          >
                            {attr.status === 'OK' ? 'Normal' : attr.status === 'WARN' ? 'Beobachten' : 'Kritisch'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : (
            <div className="mt-5 relative">
              <button
                type="button"
                onClick={handleCopy}
                className="absolute top-3 right-3 inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium bg-slate-800 text-slate-200 hover:bg-slate-700 rounded-md"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Kopiert' : 'Kopieren'}
              </button>
              <pre className="p-4 bg-[#050505] text-slate-200 font-mono text-xs leading-relaxed rounded-lg overflow-x-auto border border-white/[0.1]">
                {rawOutput}
              </pre>
            </div>
          )}
        </section>
      )}
      </>
      )}

      {/* Comprehensive SMART & NVMe Export Modal (PDF / JSON) */}
      {showExportModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowExportModal(false)}
          role="dialog"
          aria-modal="true"
          aria-label="SMART und NVMe Diagnosebericht exportieren"
        >
          <div
            className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.12] rounded-xl max-w-lg w-full overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-100 dark:border-white/[0.09] flex items-center justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <Download className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                  SMART- &amp; NVMe-Diagnosebericht exportieren
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowExportModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                aria-label="Schließen"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-5 text-xs">
              <div>
                <div className="text-slate-500 dark:text-slate-400 font-medium mb-2">Berichtsumfang</div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'all', label: `Alle Laufwerke (${state.disks.length})`, sub: 'NVMe + SATA/SAS' },
                      { id: 'nvme', label: `Nur NVMe (${nvmeDisks.length})`, sub: 'Wear & Log 0x02' },
                      {
                        id: 'selected',
                        label: selectedDisk?.devicePath ?? 'Auswahl',
                        sub: 'Einzelanalyse',
                      },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setExportScope(opt.id)}
                      className={`p-3 rounded-lg border text-left transition-colors ${
                        exportScope === opt.id
                          ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/10 dark:bg-[#4CC2FF]/15 text-slate-900 dark:text-slate-50'
                          : 'border-slate-200 dark:border-white/[0.1] text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-white/[0.04]'
                      }`}
                    >
                      <div className="font-mono font-semibold truncate">{opt.label}</div>
                      <div className="text-[10.5px] opacity-80 mt-0.5">{opt.sub}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-white/[0.08]">
                <div className="text-slate-500 dark:text-slate-400 font-medium">Enthaltene Diagnose-Abschnitte</div>
                <label className="flex items-start gap-2.5 cursor-pointer text-slate-700 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={includeRawLogs}
                    onChange={(e) => setIncludeRawLogs(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-[#0067C0]"
                  />
                  <span>
                    <strong className="font-medium">Vollständige <span className="font-mono">smartctl -a</span> Rohausgaben</strong>
                    <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                      Hängt das komplette Konsolen-Protokoll je Laufwerk für Audits und RMA-Fälle an.
                    </span>
                  </span>
                </label>

                <label className="flex items-start gap-2.5 cursor-pointer text-slate-700 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={includeSensorAndAlertConfig}
                    onChange={(e) => setIncludeSensorAndAlertConfig(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-[#0067C0]"
                  />
                  <span>
                    <strong className="font-medium">Temperatur-Schwellenwerte &amp; aktive Alarmregeln</strong>
                    <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                      Exportiert lm-sensors Grenzen sowie E-Mail/Webhook-Regeln im Anhang.
                    </span>
                  </span>
                </label>
              </div>

              {exportFeedback && (
                <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/25 border border-emerald-200 dark:border-emerald-500/25 text-emerald-800 dark:text-emerald-300 font-mono text-[11px]">
                  {exportFeedback}
                </div>
              )}
            </div>

            <div className="px-6 py-4 border-t border-slate-100 dark:border-white/[0.09] bg-slate-50/70 dark:bg-[#050505] flex flex-wrap items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => runExport('json')}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold border border-slate-200 dark:border-white/[0.14] bg-white dark:bg-[#0A0A0A] text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-white/[0.07] rounded-lg"
              >
                <FileJson className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                Als JSON laden (.json)
              </button>
              <button
                type="button"
                onClick={() => runExport('pdf')}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg"
              >
                <FileText className="w-4 h-4" />
                Als PDF-Bericht laden (.pdf)
              </button>
            </div>
          </div>
        </div>
      )}
        </>
      )}
    </div>
  );
};
