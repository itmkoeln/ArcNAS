import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Calculator,
  Cpu,
  HardDrive,
  RefreshCw,
  ShieldAlert,
  Sliders,
  TrendingUp,
} from 'lucide-react';
import { PoolForecastRecord, SsdWearRecord, StorageForecastStatus } from '../../types/nas';
import {
  fetchLiveStorageForecastStatus,
  LiveConnectionMode,
  runLiveStorageForecastAction,
} from '../../utils/liveHostClient';
import { DsmQnapWizard, WizardSummaryGrid } from '../DsmQnapWizard';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface StorageForecastPanelProps {
  token: string | null;
  connectionMode?: LiveConnectionMode;
  onNotify: (msg: string) => void;
  onRequireAuth?: () => void;
  initialViewMode?: DualViewMode;
}

interface RaidSimulationResult {
  diskCount: number;
  diskSizeTb: number;
  raidLevel: string;
  rawTb: number;
  usableTb: number;
  parityOverheadTb: number;
  faultTolerance: string;
}

const RAID_LEVEL_OPTIONS = [
  { id: 'raidz1', label: 'ZFS RAIDZ1 (1x Parität)', minDisks: 3 },
  { id: 'raidz2', label: 'ZFS RAIDZ2 (2x Parität)', minDisks: 4 },
  { id: 'raidz3', label: 'ZFS RAIDZ3 (3x Parität)', minDisks: 5 },
  { id: 'mirror', label: 'ZFS Mirror / Btrfs RAID1', minDisks: 2 },
  { id: 'btrfs-raid1c3', label: 'Btrfs RAID1C3 (3 Kopien)', minDisks: 3 },
  { id: 'btrfs-raid1c4', label: 'Btrfs RAID1C4 (4 Kopien)', minDisks: 4 },
  { id: 'btrfs-raid10', label: 'RAID10 (Striped Mirrors)', minDisks: 4 },
  { id: 'md-raid5', label: 'mdadm RAID5', minDisks: 3 },
  { id: 'md-raid6', label: 'mdadm RAID6', minDisks: 4 },
];

function computeLocalRaidFallback(diskCount: number, diskSizeTb: number, raidLevel: string): RaidSimulationResult {
  const rawTb = Number((diskCount * diskSizeTb).toFixed(2));
  let usableTb = rawTb;
  let faultTolerance = '0 Laufwerke';
  if (raidLevel === 'mirror' || raidLevel === 'btrfs-raid1') {
    usableTb = Number(((diskCount * diskSizeTb) / 2).toFixed(2));
    faultTolerance = '1 Laufwerk pro Paar';
  } else if (raidLevel === 'btrfs-raid1c3') {
    usableTb = Number(((diskCount * diskSizeTb) / 3).toFixed(2));
    faultTolerance = '2 beliebige Laufwerke';
  } else if (raidLevel === 'btrfs-raid1c4') {
    usableTb = Number(((diskCount * diskSizeTb) / 4).toFixed(2));
    faultTolerance = '3 beliebige Laufwerke';
  } else if (raidLevel === 'raidz1' || raidLevel === 'md-raid5') {
    usableTb = Number((Math.max(0, diskCount - 1) * diskSizeTb).toFixed(2));
    faultTolerance = '1 Laufwerk';
  } else if (raidLevel === 'raidz2' || raidLevel === 'md-raid6') {
    usableTb = Number((Math.max(0, diskCount - 2) * diskSizeTb).toFixed(2));
    faultTolerance = '2 Laufwerke';
  } else if (raidLevel === 'raidz3') {
    usableTb = Number((Math.max(0, diskCount - 3) * diskSizeTb).toFixed(2));
    faultTolerance = '3 Laufwerke';
  } else if (raidLevel === 'btrfs-raid10' || raidLevel === 'raid10') {
    usableTb = Number(((diskCount / 2) * diskSizeTb).toFixed(2));
    faultTolerance = '1 Laufwerk pro Spiegel-Paar';
  }
  return {
    diskCount,
    diskSizeTb,
    raidLevel,
    rawTb,
    usableTb,
    parityOverheadTb: Number(Math.max(0, rawTb - usableTb).toFixed(2)),
    faultTolerance,
  };
}

export const StorageForecastPanel: React.FC<StorageForecastPanelProps> = ({
  token,
  connectionMode = 'preview',
  onNotify,
  onRequireAuth,
  initialViewMode = 'guided',
}) => {
  const [viewMode, setViewMode] = useState<DualViewMode>(initialViewMode);
  const [status, setStatus] = useState<StorageForecastStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Interactive RAID Capacity Planner
  const [diskCount, setDiskCount] = useState(6);
  const [diskSizeTb, setDiskSizeTb] = useState(12);
  const [raidLevel, setRaidLevel] = useState('raidz2');
  const [raidPlan, setRaidPlan] = useState<RaidSimulationResult>(() =>
    computeLocalRaidFallback(6, 12, 'raidz2')
  );

  // 2-Step Threshold Wizard
  const [showThresholdWizard, setShowThresholdWizard] = useState(false);
  const [wizStep, setWizStep] = useState(0);
  const [wWarnPct, setWWarnPct] = useState(80);
  const [wCritPct, setWCritPct] = useState(90);

  const loadStatus = useCallback(async () => {
    if (connectionMode !== 'live-host') return;
    setLoading(true);
    setError(null);
    try {
      const data = await fetchLiveStorageForecastStatus(token);
      setStatus(data);
      setWWarnPct(data.warnThresholdPct);
      setWCritPct(data.criticalThresholdPct);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
      } else {
        setError(err instanceof Error ? err.message : 'Speicher-Prognose konnte nicht geladen werden.');
      }
    } finally {
      setLoading(false);
    }
  }, [connectionMode, token, onRequireAuth]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const handleRecordSample = async () => {
    if (connectionMode !== 'live-host') {
      onNotify('Kapazitäts-Messpunkt erfasst (Vorschau-Modus).');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await runLiveStorageForecastAction(token, { action: 'record-sample' });
      if (res.status) setStatus(res.status);
      else await loadStatus();
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth?.();
      else setError(err instanceof Error ? err.message : 'Messpunkt konnte nicht erfasst werden.');
    } finally {
      setBusy(false);
    }
  };

  const handleSimulateRaid = async () => {
    if (connectionMode !== 'live-host') {
      const sim = computeLocalRaidFallback(diskCount, diskSizeTb, raidLevel);
      setRaidPlan(sim);
      onNotify(`RAID-Plan berechnet: ${sim.usableTb} TB nutzbar (${sim.faultTolerance}).`);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await runLiveStorageForecastAction(token, {
        action: 'simulate-raid',
        diskCount,
        diskSizeTb,
        raidLevel,
      });
      if (res.raidPlan) setRaidPlan(res.raidPlan);
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth?.();
      else setError(err instanceof Error ? err.message : 'RAID-Berechnung fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveThresholds = async () => {
    if (connectionMode !== 'live-host') {
      onNotify(`Warnschwellen auf ${wWarnPct}% / ${wCritPct}% gesetzt (Vorschau-Modus).`);
      setShowThresholdWizard(false);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await runLiveStorageForecastAction(token, {
        action: 'set-thresholds',
        warnThresholdPct: wWarnPct,
        criticalThresholdPct: wCritPct,
      });
      if (res.status) setStatus(res.status);
      onNotify(res.message);
      setShowThresholdWizard(false);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth?.();
      else setError(err instanceof Error ? err.message : 'Warnschwellen konnten nicht gespeichert werden.');
    } finally {
      setBusy(false);
    }
  };

  const pools: PoolForecastRecord[] = status?.pools || [];
  const ssds: SsdWearRecord[] = status?.ssds || [];
  const efficiencyPct = raidPlan.rawTb > 0 ? Math.round((raidPlan.usableTb / raidPlan.rawTb) * 100) : 0;

  return (
    <div className="space-y-5">
      <DualViewStudioBanner
        title="Kapazitäts- & SSD-Lebensdauer-Prognose Studio"
        subtitle="Wachstumstrend bis 85 %/95 % Füllstand, NVMe/SATA-TBW-Restlebensdauer und interaktiver RAID-Planer."
        versionTag="v3.9.0 Glacia Pandiono"
        mode={viewMode}
        onModeChange={setViewMode}
        onNotify={onNotify}
        reportFilename="arctisos-storage-forecast-report.txt"
        buildReportText={() =>
          [
            `ArctisOS v3.9.0 Glacia Pandiono — Kapazitäts- & SSD-Prognosebericht`,
            `Überwachte Pools: ${pools.length} · Erfasste SSDs/NVMe: ${ssds.length}`,
            `Warnschwellen: Warn=${status?.warnThresholdPct ?? wWarnPct} % · Kritisch=${status?.criticalThresholdPct ?? wCritPct} %`,
            `RAID-Planer: ${raidPlan.diskCount}x ${raidPlan.diskSizeTb} TB (${raidPlan.raidLevel}) => ${raidPlan.usableTb} TB nutzbar (${efficiencyPct} %)`,
          ].join('\n')
        }
        kpis={[
          { label: 'Überwachte Pools', value: `${pools.length}`, sublabel: `Warn ab ${status?.warnThresholdPct ?? wWarnPct} %` },
          { label: 'Erfasste Flash-SSDs', value: `${ssds.length}`, sublabel: 'TBW & Wearout' },
          { label: 'RAID-Plan Nutzbar', value: `${raidPlan.usableTb} TB`, sublabel: `${efficiencyPct} % Effizienz`, tone: 'ok' },
          { label: 'Ausfalltoleranz', value: raidPlan.faultTolerance, sublabel: raidPlan.raidLevel.toUpperCase() },
        ]}
        templates={[
          {
            id: 'sf-raidz2-6x12',
            title: 'Enterprise ZFS RAIDZ2 (6 × 12 TB)',
            description: 'Simuliert doppelte Parität für hohe Ausfallsicherheit bei großen Medienspeichern.',
            actionLabel: 'RAIDZ2 simulieren',
            onApply: () => {
              setDiskCount(6);
              setDiskSizeTb(12);
              setRaidLevel('raidz2');
              setRaidPlan(computeLocalRaidFallback(6, 12, 'raidz2'));
              onNotify('RAIDZ2-Plan (6 × 12 TB → 48 TB nutzbar) berechnet.');
            },
          },
          {
            id: 'sf-raid10-4x8',
            title: 'IOPS-Fokus RAID10 (4 × 8 TB)',
            description: 'Simuliert gespiegelte Stripes für VMs, Datenbanken und schnelle Resilver-Zeiten.',
            actionLabel: 'RAID10 simulieren',
            onApply: () => {
              setDiskCount(4);
              setDiskSizeTb(8);
              setRaidLevel('btrfs-raid10');
              setRaidPlan(computeLocalRaidFallback(4, 8, 'btrfs-raid10'));
              onNotify('RAID10-Plan (4 × 8 TB → 16 TB nutzbar) berechnet.');
            },
          },
          {
            id: 'sf-record-sample',
            title: 'Neuen Wachstums-Messpunkt erfassen',
            description: 'Speichert den aktuellen Pool-Füllstand für präzisere 85 %/95 %-Prognosen.',
            actionLabel: 'Messpunkt sichern',
            onApply: () => {
              void handleRecordSample();
            },
          },
        ]}
        expertChecks={[
          {
            id: 'sf-zpool-cap',
            title: 'ZFS Pool-Belegung & Fragmentierung prüfen',
            command: 'zpool list -o name,size,alloc,free,frag,cap',
            description: 'Zeigt exakte Füllgrade und Fragmentierung — ab 80 % sinkt ZFS Copy-on-Write spürbar.',
          },
          {
            id: 'sf-nvme-wear',
            title: 'NVMe Percentage Used & Data Units Written',
            command: 'nvme smart-log /dev/nvme0n1 | grep -E "percentage_used|data_units_written|available_spare"',
            description: 'Liest Hersteller-TBW-Verbrauch und verbleibende Reserveblöcke direkt vom NVMe-Controller.',
          },
          {
            id: 'sf-btrfs-usage',
            title: 'Btrfs Real-Allokation & Metadaten-Reserve',
            command: 'btrfs filesystem usage -h /mnt/data',
            description: 'Prüft unzugewiesenen Chunk-Speicher gegen ENOSPC-Metadaten-Engpässe.',
          },
        ]}
      />

      {/* DSM/QNAP Header */}
      <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-[#0067C0]/10 dark:bg-[#4CC2FF]/12 border border-[#0067C0]/20 dark:border-[#4CC2FF]/25 flex items-center justify-center text-[#0067C0] dark:text-[#4CC2FF] shrink-0">
            <TrendingUp className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Kapazitäts- & SSD-Lebensdauer-Prognose
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Wachstums-Trendanalyse für Speicherpools, NVMe/SATA-SSD-Abnutzungsprognose (TBW & SMART Wearout) sowie interaktiver RAID-Kapazitätsplaner.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={busy || loading}
            onClick={() => void handleRecordSample()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.05] disabled:opacity-50"
          >
            <Activity className="w-3.5 h-3.5" />
            Messpunkt erfassen
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setWizStep(0);
              setShowThresholdWizard(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] text-white disabled:opacity-50"
          >
            <Sliders className="w-3.5 h-3.5" />
            Schwellenwerte
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-300 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-xs text-rose-800 dark:text-rose-200 flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Überwachte Pools</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {pools.length}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Warnung ab {status?.warnThresholdPct ?? wWarnPct}%
          </div>
        </div>
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Erfasste SSDs / NVMe</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {ssds.length}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            SMART Wearout & TBW
          </div>
        </div>
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Historien-Messpunkte</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {status?.sampleCount ?? 0}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
            {status?.lastSampleAt ? new Date(status.lastSampleAt).toLocaleString('de-DE') : 'Noch kein Messpunkt'}
          </div>
        </div>
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Kritische Schwelle</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {status?.criticalThresholdPct ?? wCritPct}%
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Rechtzeitige Erweiterungs-Warnung
          </div>
        </div>
      </div>

      {/* Pool Growth Forecast */}
      <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <HardDrive className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Pool-Kapazitätsprognose & Füllstand-Trend
            </h3>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadStatus()}
            className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 inline-flex items-center gap-1"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Aktualisieren
          </button>
        </div>

        {pools.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
            {connectionMode === 'live-host'
              ? 'Keine eingebundenen Datenpools gefunden.'
              : 'Auf dem Live-NAS werden hier alle Pools unter /mnt/ und /srv/ samt täglichem Zuwachs und Resttagen bis 85% / 95% Füllstand angezeigt.'}
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-white/[0.07]">
            {pools.map((pool) => (
              <div key={pool.mountpoint} className="p-5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-sm font-semibold text-slate-900 dark:text-white">
                      {pool.poolName}
                    </span>
                    <span className="ml-2 font-mono text-xs text-slate-500 dark:text-slate-400">
                      {pool.mountpoint}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 text-xs font-mono tabular-nums">
                    <span className="text-slate-600 dark:text-slate-300">
                      {pool.usedGb} / {pool.totalGb} GB ({pool.usedPct}%)
                    </span>
                    <span
                      className={`font-semibold ${
                        pool.status === 'critical'
                          ? 'text-rose-600 dark:text-rose-400'
                          : pool.status === 'watch'
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {pool.status === 'critical' ? 'Kritisch' : pool.status === 'watch' ? 'Beobachten' : 'Gesund'}
                    </span>
                  </div>
                </div>
                <div className="h-2 rounded-full bg-slate-100 dark:bg-white/[0.08] overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      pool.status === 'critical'
                        ? 'bg-rose-500'
                        : pool.status === 'watch'
                        ? 'bg-amber-500'
                        : 'bg-[#0067C0] dark:bg-[#4CC2FF]'
                    }`}
                    style={{ width: `${Math.min(100, Math.max(2, pool.usedPct))}%` }}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  <span>Frei: {pool.freeGb} GB</span>
                  <span>Ø Wachstum: {pool.avgDailyGrowthGb} GB/Tag</span>
                  <span>
                    85%-Grenze: {pool.daysTo85Pct === null ? 'Trend sammelt Daten' : pool.daysTo85Pct === 0 ? 'Erreicht' : `ca. ${pool.daysTo85Pct} Tage`}
                  </span>
                  <span>
                    95%-Grenze: {pool.daysTo95Pct === null ? 'Trend sammelt Daten' : pool.daysTo95Pct === 0 ? 'Erreicht' : `ca. ${pool.daysTo95Pct} Tage`}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* SSD / NVMe SMART Wearout */}
      <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-white/[0.08] flex items-center gap-2">
          <Cpu className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            NVMe- & SATA-SSD-Lebensdauer (SMART Wearout & TBW)
          </h3>
        </div>
        {ssds.length === 0 ? (
          <div className="p-7 text-center text-xs text-slate-500 dark:text-slate-400">
            Keine Flash-Laufwerke mit auslesbarem SMART-Wearout erkannt.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-5">
            {ssds.map((ssd) => (
              <div
                key={ssd.device}
                className="rounded-xl border border-slate-200 dark:border-white/[0.08] p-4 bg-slate-50/50 dark:bg-[#06080B] space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-slate-900 dark:text-white">
                      {ssd.model}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      {ssd.device} · {ssd.iface}
                    </div>
                  </div>
                  <span
                    className={`text-xs font-mono font-bold tabular-nums ${
                      ssd.status === 'replace'
                        ? 'text-rose-600 dark:text-rose-400'
                        : ssd.status === 'warn'
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {ssd.remainingLifePct}% Restleben
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-slate-200 dark:bg-white/[0.09] overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      ssd.status === 'replace' ? 'bg-rose-500' : ssd.status === 'warn' ? 'bg-amber-500' : 'bg-emerald-500'
                    }`}
                    style={{ width: `${Math.max(4, ssd.remainingLifePct)}%` }}
                  />
                </div>
                <div className="grid grid-cols-2 gap-2 text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300">
                  <div>Verschleiß: {ssd.wearUsedPct}%</div>
                  <div>TBW geschrieben: {ssd.tbwWrittenTb} TB</div>
                  <div>Betriebsstunden: {ssd.powerOnHours} h</div>
                  <div>
                    Restdauer:{' '}
                    {ssd.estimatedRemainingDays !== null ? `~${ssd.estimatedRemainingDays} Tage` : 'sehr hoch'}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Interactive RAID Capacity Planner */}
      <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.08] rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Calculator className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Interaktiver RAID- & Pool-Erweiterungs-Planer
          </h3>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Anzahl Laufwerke
            </label>
            <input
              type="number"
              min={2}
              max={64}
              value={diskCount}
              onChange={(e) => setDiskCount(Math.max(2, Math.min(64, Number(e.target.value) || 2)))}
              className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D1016] text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Kapazität je Disk (TB)
            </label>
            <input
              type="number"
              min={0.5}
              max={40}
              step={0.5}
              value={diskSizeTb}
              onChange={(e) => setDiskSizeTb(Math.max(0.5, Math.min(40, Number(e.target.value) || 4)))}
              className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D1016] text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              RAID-Verbund
            </label>
            <select
              value={raidLevel}
              onChange={(e) => setRaidLevel(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D1016] text-slate-900 dark:text-white"
            >
              {RAID_LEVEL_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleSimulateRaid()}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] text-white disabled:opacity-50"
          >
            Kapazität berechnen
          </button>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-2">
          <div className="rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/60 dark:bg-[#06080B] p-3.5">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Rohkapazität</div>
            <div className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
              {raidPlan.rawTb} TB
            </div>
          </div>
          <div className="rounded-lg border border-emerald-200 dark:border-emerald-500/25 bg-emerald-50/50 dark:bg-emerald-500/10 p-3.5">
            <div className="text-[11px] text-emerald-700 dark:text-emerald-300">Nutzbare Kapazität</div>
            <div className="text-lg font-bold font-mono tabular-nums text-emerald-800 dark:text-emerald-200 mt-0.5">
              {raidPlan.usableTb} TB ({efficiencyPct}%)
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/60 dark:bg-[#06080B] p-3.5">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Parität / Schutz</div>
            <div className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
              {raidPlan.parityOverheadTb} TB
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/60 dark:bg-[#06080B] p-3.5">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Ausfalltoleranz</div>
            <div className="text-sm font-semibold text-slate-900 dark:text-white mt-1">
              {raidPlan.faultTolerance}
            </div>
          </div>
        </div>
      </div>

      {/* 2-Step Threshold Wizard */}
      {showThresholdWizard && (
        <DsmQnapWizard
          variant="modal"
          title="Kapazitäts-Warnschwellen konfigurieren"
          subtitle="Frühwarn- und Kritisch-Grenzen für die Pool-Prognose festlegen"
          icon={<Sliders className="w-4 h-4" />}
          currentStep={wizStep}
          onStepChange={setWizStep}
          onClose={() => setShowThresholdWizard(false)}
          onSubmit={handleSaveThresholds}
          submitLabel="Schwellen speichern"
          busy={busy}
          steps={[
            {
              id: 'limits',
              title: 'Grenzwerte wählen',
              subtitle: 'Prozentuale Füllstand-Schwellen',
              canProceed: wWarnPct >= 50 && wCritPct >= wWarnPct + 5 && wCritPct <= 99,
              content: (
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Warn-Schwelle ({wWarnPct}%)
                    </label>
                    <input
                      type="range"
                      min={50}
                      max={90}
                      value={wWarnPct}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setWWarnPct(v);
                        if (wCritPct < v + 5) setWCritPct(Math.min(99, v + 5));
                      }}
                      className="w-full"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Kritische Schwelle ({wCritPct}%)
                    </label>
                    <input
                      type="range"
                      min={Math.min(95, wWarnPct + 5)}
                      max={99}
                      value={wCritPct}
                      onChange={(e) => setWCritPct(Number(e.target.value))}
                      className="w-full"
                    />
                  </div>
                </div>
              ),
            },
            {
              id: 'confirm',
              title: 'Bestätigung',
              subtitle: 'Neue Prognose-Schwellen übernehmen',
              content: (
                <WizardSummaryGrid
                  items={[
                    { label: 'Status „Beobachten“ ab', value: `${wWarnPct}% Pool-Auslastung`, mono: true },
                    { label: 'Status „Kritisch“ ab', value: `${wCritPct}% Pool-Auslastung`, mono: true },
                  ]}
                />
              ),
            },
          ]}
        />
      )}
    </div>
  );
};
