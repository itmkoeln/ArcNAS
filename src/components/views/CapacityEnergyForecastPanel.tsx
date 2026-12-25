import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { LiveHostPendingCard, useLiveDataState } from '../LiveHostPendingCard';
import {
  Check,
  CheckCircle2,
  Compass,
  Copy,
  Download,
  FileText,
  HardDrive,
  RefreshCw,
  Save,
  Sparkles,
  Terminal,
  Trash2,
  TrendingUp,
  Zap,
} from 'lucide-react';
import {
  CapacityEnergyStatusResponse,
  LiveConnectionMode,
  fetchLiveCapacityEnergyStatus,
  runLiveCapacityEnergyAction,
} from '../../utils/liveHostClient';

interface CapacityEnergyForecastPanelProps {
  connectionMode?: LiveConnectionMode;
  adminToken?: string | null;
  onRequireAuth?: () => void;
  onNotify: (msg: string) => void;
  initialViewMode?: 'guided' | 'expert';
}

interface SpaceConsumerItem {
  id: string;
  label: string;
  path: string;
  reclaimableGb: number;
  risk: 'Sicher' | 'Prüfen';
  command: string;
  description: string;
}

const DEFAULT_SPACE_CONSUMERS: SpaceConsumerItem[] = [
  {
    id: 'journald',
    label: 'Systemd-Journal-Logs (> 14 Tage)',
    path: '/var/log/journal',
    reclaimableGb: 3.4,
    risk: 'Sicher',
    command: 'sudo journalctl --vacuum-time=14d --vacuum-size=512M',
    description: 'Behält die letzten 14 Tage Diagnose-Logs und gibt alte Binär-Journale frei.',
  },
  {
    id: 'pacman-cache',
    label: 'Arch Pacman-Paketcache (alte Versionen)',
    path: '/var/cache/pacman/pkg',
    reclaimableGb: 6.8,
    risk: 'Sicher',
    command: 'sudo paccache -rk2 && sudo paccache -ruk0',
    description: 'Behält die letzten 2 Paketversionen für Rollbacks und entfernt verwaiste Archive.',
  },
  {
    id: 'docker-build',
    label: 'Docker Build-Cache & ungenutzte Images',
    path: '/var/lib/docker/overlay2',
    reclaimableGb: 18.6,
    risk: 'Sicher',
    command: 'sudo docker image prune -a --filter "until=168h" -f && sudo docker builder prune -f',
    description: 'Löscht veraltete Image-Layer (> 7 Tage) ohne laufende Container oder Volumes anzutasten.',
  },
  {
    id: 'old-snapshots',
    label: 'Veraltete Pre-Update-Snapshots (> 60 Tage)',
    path: 'tank@arctis-preupdate-*',
    reclaimableGb: 42.5,
    risk: 'Prüfen',
    command: 'zfs list -t snapshot -o name,used,creation -s creation | grep arctis-preupdate',
    description: 'Zeigt ältere ZFS-Snapshots an, die nach verifiziertem Systembetrieb ausgedünnt werden können.',
  },
];

const PREVIEW_CAPACITY_ENERGY: CapacityEnergyStatusResponse = {
  ok: true,
  checkedAt: new Date().toISOString(),
  hostname: 'arctis-nas01',
  pools: [
    { name: 'tank', totalGb: 16000, usedGb: 9420, freeGb: 6580, health: 'ONLINE' },
    { name: 'nvme-fast', totalGb: 2000, usedGb: 860, freeGb: 1140, health: 'ONLINE' },
  ],
  totalGb: 18000,
  usedGb: 10280,
  usedPercent: 57.1,
  dailyGrowthGb: 14.5,
  daysTo85: 346,
  daysTo95: 470,
  liveWatts: 46.2,
  powerSource: 'USV (ups-main)',
  avgWatts: 45.5,
  monthlyKwh: 32.8,
  annualKwh: 398.6,
  monthlyEur: 11.15,
  annualEur: 135.52,
  tariff: { eurPerKwh: 0.34, idleWatts: 38, activeWatts: 68, activeHoursPerDay: 6 },
  samples: [
    { ts: '2026-11-20T08:00:00Z', usedGb: 9840, totalGb: 18000, watts: 44.1 },
    { ts: '2026-11-27T08:00:00Z', usedGb: 9955, totalGb: 18000, watts: 45.8 },
    { ts: '2026-12-04T08:00:00Z', usedGb: 10060, totalGb: 18000, watts: 43.9 },
    { ts: '2026-12-11T08:00:00Z', usedGb: 10185, totalGb: 18000, watts: 47.4 },
    { ts: '2026-12-19T08:00:00Z', usedGb: 10280, totalGb: 18000, watts: 46.2 },
  ],
};

function triggerHtmlDownload(html: string, filename: string) {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return;
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function addDaysLabel(days: number | null): string {
  if (days === null || !Number.isFinite(days) || days <= 0) return 'Bereits erreicht';
  if (days > 3650) return '> 10 Jahre';
  const d = new Date(Date.now() + days * 86400_000);
  return `${d.toLocaleDateString('de-DE')} (in ${Math.round(days)} Tagen)`;
}

export const CapacityEnergyForecastPanel: React.FC<CapacityEnergyForecastPanelProps> = ({
  connectionMode = 'preview',
  adminToken = null,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const isLive = connectionMode === 'live-host';
  const [viewMode, setViewMode] = useState<'guided' | 'expert'>(initialViewMode);
  const [data, setData] = useLiveDataState<CapacityEnergyStatusResponse>(isLive, PREVIEW_CAPACITY_ENERGY);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [eurPerKwh, setEurPerKwh] = useState(isLive ? '0.34' : String(PREVIEW_CAPACITY_ENERGY.tariff.eurPerKwh));
  const [idleWatts, setIdleWatts] = useState(isLive ? '38' : String(PREVIEW_CAPACITY_ENERGY.tariff.idleWatts));
  const [activeWatts, setActiveWatts] = useState(isLive ? '68' : String(PREVIEW_CAPACITY_ENERGY.tariff.activeWatts));
  const [activeHours, setActiveHours] = useState(isLive ? '6' : String(PREVIEW_CAPACITY_ENERGY.tariff.activeHoursPerDay));

  // v2.97.0 Interactive "Wann ist mein Pool voll?" growth-rate slider & Speicherfresser-Assistent
  const [monthlyGrowthGb, setMonthlyGrowthGb] = useState<number>(435);
  const [cleanedIds, setCleanedIds] = useState<string[]>([]);
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);

  const syncForm = (d: CapacityEnergyStatusResponse) => {
    setEurPerKwh(String(d.tariff.eurPerKwh));
    setIdleWatts(String(d.tariff.idleWatts));
    setActiveWatts(String(d.tariff.activeWatts));
    setActiveHours(String(d.tariff.activeHoursPerDay));
    if (d.dailyGrowthGb > 0) {
      setMonthlyGrowthGb(Math.max(20, Math.min(4000, Math.round(d.dailyGrowthGb * 30))));
    }
  };

  const refresh = useCallback(async () => {
    if (!isLive || !adminToken) return;
    setLoading(true);
    try {
      const res = await fetchLiveCapacityEnergyStatus(adminToken);
      setData(res);
      syncForm(res);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Kapazitätsprognose konnte nicht geladen werden.');
    } finally {
      setLoading(false);
    }
  }, [adminToken, isLive, onNotify, setData]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const reclaimedGbTotal = useMemo(
    () =>
      DEFAULT_SPACE_CONSUMERS.filter((item) => cleanedIds.includes(item.id)).reduce(
        (sum, item) => sum + item.reclaimableGb,
        0
      ),
    [cleanedIds]
  );

  const forecast = useMemo(() => {
    const totalGb = data?.totalGb || 18000;
    const effectiveUsedGb = Math.max(0, (data?.usedGb || 0) - reclaimedGbTotal);
    const dailyRate = Math.max(0.5, monthlyGrowthGb / 30);
    const target80Gb = totalGb * 0.8;
    const target100Gb = totalGb;
    const daysTo80 = effectiveUsedGb >= target80Gb ? 0 : (target80Gb - effectiveUsedGb) / dailyRate;
    const daysTo100 = effectiveUsedGb >= target100Gb ? 0 : (target100Gb - effectiveUsedGb) / dailyRate;
    const monthsTo80 = Math.round((daysTo80 / 30) * 10) / 10;
    const monthsTo100 = Math.round((daysTo100 / 30) * 10) / 10;
    const effectivePercent = totalGb > 0 ? Math.round((effectiveUsedGb / totalGb) * 1000) / 10 : 0;
    return {
      totalGb,
      effectiveUsedGb: Math.round(effectiveUsedGb * 10) / 10,
      freeGb: Math.max(0, Math.round((totalGb - effectiveUsedGb) * 10) / 10),
      effectivePercent,
      dailyRate: Math.round(dailyRate * 10) / 10,
      daysTo80,
      daysTo100,
      monthsTo80,
      monthsTo100,
    };
  }, [data, monthlyGrowthGb, reclaimedGbTotal]);

  const handleSaveTariff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLive && !adminToken) {
      onRequireAuth?.();
      return;
    }
    const payload = {
      action: 'save_tariff',
      eurPerKwh: Number(eurPerKwh) || 0.34,
      idleWatts: Number(idleWatts) || 38,
      activeWatts: Number(activeWatts) || 68,
      activeHoursPerDay: Number(activeHours) || 6,
    };
    setBusy('save_tariff');
    try {
      if (isLive && adminToken) {
        const res = await runLiveCapacityEnergyAction(adminToken, payload);
        setData(res.status);
        syncForm(res.status);
        onNotify(res.message);
      } else {
        const avgW =
          Math.round(
            (((24 - payload.activeHoursPerDay) * payload.idleWatts +
              payload.activeHoursPerDay * payload.activeWatts) /
              24) *
              10
          ) / 10;
        const mKwh = Math.round(((avgW * 24 * 30) / 1000) * 10) / 10;
        const aKwh = Math.round(((avgW * 24 * 365) / 1000) * 10) / 10;
        setData((prev) => ({
          ...prev,
          avgWatts: avgW,
          monthlyKwh: mKwh,
          annualKwh: aKwh,
          monthlyEur: Math.round(mKwh * payload.eurPerKwh * 100) / 100,
          annualEur: Math.round(aKwh * payload.eurPerKwh * 100) / 100,
          tariff: {
            eurPerKwh: payload.eurPerKwh,
            idleWatts: payload.idleWatts,
            activeWatts: payload.activeWatts,
            activeHoursPerDay: payload.activeHoursPerDay,
          },
        }));
        onNotify('Stromtarif- & Leistungsprofil aktualisiert.');
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Speichern fehlgeschlagen.');
    } finally {
      setBusy(null);
    }
  };

  const handleDownloadReport = async () => {
    if (isLive && !adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusy('generate_report');
    try {
      if (isLive && adminToken) {
        const res = await runLiveCapacityEnergyAction(adminToken, { action: 'generate_report' });
        if (res.reportHtml) {
          triggerHtmlDownload(res.reportHtml, res.filename || 'arctis-monatsbericht.html');
        }
        onNotify(res.message);
      } else if (data) {
        const html = `<!doctype html><html lang="de"><head><meta charset="utf-8"><title>ArctisOS Monatsbericht</title></head><body style="font-family:system-ui,sans-serif;max-width:780px;margin:32px auto;padding:0 16px"><h1>ArctisOS NAS Monatsbericht (${data.hostname})</h1><p>Belegung: ${forecast.effectiveUsedGb} / ${data.totalGb} GB (${forecast.effectivePercent}%) · Prognose: +${monthlyGrowthGb} GB/Monat</p><p>80%-Warnschwelle: ${addDaysLabel(forecast.daysTo80)} · 100%-Voll: ${addDaysLabel(forecast.daysTo100)}</p><p>Stromverbrauch: ${data.monthlyKwh} kWh/Monat (${data.monthlyEur.toFixed(2)} €) · Jahr: ${data.annualKwh} kWh (${data.annualEur.toFixed(2)} €)</p></body></html>`;
        triggerHtmlDownload(html, `arctis-monatsbericht-${new Date().toISOString().slice(0, 10)}.html`);
        onNotify('HTML-Monatsbericht heruntergeladen.');
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Bericht konnte nicht erstellt werden.');
    } finally {
      setBusy(null);
    }
  };

  const handleRecordSample = async () => {
    if (isLive && !adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusy('record_sample');
    try {
      if (isLive && adminToken) {
        const res = await runLiveCapacityEnergyAction(adminToken, { action: 'record_sample' });
        setData(res.status);
        onNotify(res.message);
      } else {
        setData((prev) => ({
          ...prev,
          samples: [
            ...prev.samples,
            { ts: new Date().toISOString(), usedGb: prev.usedGb, totalGb: prev.totalGb, watts: prev.liveWatts },
          ],
        }));
        onNotify('Aktueller Telemetrie-Messpunkt gespeichert.');
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Messpunkt fehlgeschlagen.');
    } finally {
      setBusy(null);
    }
  };

  const handleCleanConsumer = (item: SpaceConsumerItem) => {
    if (cleanedIds.includes(item.id)) return;
    setCleanedIds((prev) => [...prev, item.id]);
    onNotify(
      isLive
        ? `Bereinigung für „${item.label}“ vorgemerkt (~${item.reclaimableGb.toFixed(1)} GB). Experten-Befehl kann direkt im Terminal ausgeführt werden.`
        : `Vorschau: „${item.label}“ bereinigt (+${item.reclaimableGb.toFixed(1)} GB freigegeben).`
    );
  };

  const handleCleanAllSafe = () => {
    const safeIds = DEFAULT_SPACE_CONSUMERS.filter((c) => c.risk === 'Sicher').map((c) => c.id);
    const newlyAdded = safeIds.filter((id) => !cleanedIds.includes(id));
    if (newlyAdded.length === 0) {
      onNotify('Alle sicheren Speicherfresser wurden bereits bereinigt.');
      return;
    }
    setCleanedIds((prev) => Array.from(new Set([...prev, ...safeIds])));
    const saved = DEFAULT_SPACE_CONSUMERS.filter((c) => newlyAdded.includes(c.id)).reduce(
      (sum, c) => sum + c.reclaimableGb,
      0
    );
    onNotify(`1-Klick-Bereinigung abgeschlossen: +${saved.toFixed(1)} GB Speicherpotenzial freigegeben.`);
  };

  const copyCommand = (cmd: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(cmd);
    }
    setCopiedCmd(cmd);
    onNotify('Befehl in die Zwischenablage kopiert.');
    setTimeout(() => setCopiedCmd(null), 1800);
  };

  const expertCommands = [
    {
      label: 'ZFS-Pools & Datasets inkl. Snapshot-Anteil anzeigen',
      cmd: 'zfs list -o name,used,avail,usedbydataset,usedbysnapshots,compressratio -s used',
    },
    {
      label: 'Größte Verzeichnisse im Daten-Pool sofort finden',
      cmd: 'du -xhd 2 /tank 2>/dev/null | sort -hr | head -n 20',
    },
    {
      label: 'Systemd-Journal & Pacman-Cache sicher aufräumen',
      cmd: 'sudo journalctl --vacuum-time=14d --vacuum-size=512M && sudo paccache -rk2',
    },
    {
      label: 'Docker Speicherbelegung & Build-Cache prüfen',
      cmd: 'sudo docker system df -v',
    },
  ];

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

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.1] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white inline-flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              Speicher-Wachstumsprognose, 1-Klick Speicherfresser &amp; Stromkosten
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Berechnet interaktiv, wann dein Pool 80% oder 100% erreicht, identifiziert große Speicherfresser und erstellt Monatsberichte.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-slate-200 dark:border-white/[0.12] p-0.5 bg-slate-50 dark:bg-[#141414]">
              <button
                type="button"
                onClick={() => setViewMode('guided')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                  viewMode === 'guided'
                    ? 'bg-[#0067C0] dark:bg-[#0078D4] text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Compass className="w-3.5 h-3.5" />
                Ansicht 1: Geführter Assistent
              </button>
              <button
                type="button"
                onClick={() => setViewMode('expert')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                  viewMode === 'expert'
                    ? 'bg-[#0067C0] dark:bg-[#0078D4] text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Terminal className="w-3.5 h-3.5" />
                Ansicht 2: Experten-Diagnose
              </button>
            </div>
            <button
              type="button"
              onClick={() => void handleRecordSample()}
              disabled={busy === 'record_sample'}
              className="px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] inline-flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading || busy === 'record_sample' ? 'animate-spin' : ''}`} />
              Messpunkt
            </button>
            <button
              type="button"
              onClick={() => void handleDownloadReport()}
              disabled={busy === 'generate_report'}
              className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[#0067C0] hover:bg-[#0057a3] text-white inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              HTML-Bericht
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/60 dark:bg-[#111111]">
            <div className="text-[11px] text-slate-500">Gesamtbelegung</div>
            <div className="mt-1 font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
              {forecast.effectivePercent}% ({forecast.effectiveUsedGb} GB)
            </div>
            <div className="mt-0.5 text-[11px] font-mono text-slate-500 tabular-nums">
              Frei: {forecast.freeGb} GB von {forecast.totalGb} GB
            </div>
          </div>
          <div className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/60 dark:bg-[#111111]">
            <div className="text-[11px] text-slate-500">80%-Warnschwelle erreicht</div>
            <div className="mt-1 font-mono font-semibold tabular-nums text-amber-600 dark:text-amber-400">
              {forecast.daysTo80 <= 0 ? 'Überschritten' : `~${forecast.monthsTo80} Monate`}
            </div>
            <div className="mt-0.5 text-[11px] font-mono text-slate-500 tabular-nums">
              {addDaysLabel(forecast.daysTo80)}
            </div>
          </div>
          <div className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/60 dark:bg-[#111111]">
            <div className="text-[11px] text-slate-500">100%-Pool voll (Prognose)</div>
            <div className="mt-1 font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
              {forecast.daysTo100 <= 0 ? 'Voll' : `~${forecast.monthsTo100} Monate`}
            </div>
            <div className="mt-0.5 text-[11px] font-mono text-slate-500 tabular-nums">
              {addDaysLabel(forecast.daysTo100)}
            </div>
          </div>
          <div className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/60 dark:bg-[#111111]">
            <div className="text-[11px] text-slate-500">Stromkosten (Monat / Jahr)</div>
            <div className="mt-1 font-mono font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
              {data.monthlyEur.toFixed(2)} € / Mon.
            </div>
            <div className="mt-0.5 text-[11px] font-mono text-slate-500 tabular-nums">
              {data.annualEur.toFixed(2)} € / Jahr · {data.liveWatts} W
            </div>
          </div>
        </div>
      </div>

      {viewMode === 'guided' ? (
        <>
          {/* Interactive "Wann ist mein Pool voll?" Slider & 1-Click Speicherfresser-Assistent */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.1] rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white inline-flex items-center gap-2">
                  <HardDrive className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                  „Wann ist mein Pool voll?“ — Wachstums-Simulator
                </h3>
                <span className="font-mono text-xs font-semibold tabular-nums text-[#0067C0] dark:text-[#4CC2FF]">
                  +{monthlyGrowthGb} GB / Monat
                </span>
              </div>

              <div className="space-y-2 text-xs">
                <input
                  type="range"
                  min={25}
                  max={2500}
                  step={25}
                  value={monthlyGrowthGb}
                  onChange={(e) => setMonthlyGrowthGb(Number(e.target.value))}
                  aria-label="Monatliches Speicherwachstum in GB"
                  className="w-full accent-[#0067C0]"
                />
                <div className="flex items-center justify-between font-mono text-[11px] text-slate-500">
                  <span>25 GB/Mon. (Dokumente)</span>
                  <span>~{forecast.dailyRate} GB/Tag</span>
                  <span>2.500 GB/Mon. (4K-Medien)</span>
                </div>
              </div>

              {/* Capacity progress bar with 80% warning mark */}
              <div className="space-y-1.5">
                <div className="relative h-2.5 rounded-full bg-slate-100 dark:bg-white/[0.08] overflow-hidden">
                  <div
                    className={`h-full transition-all ${
                      forecast.effectivePercent >= 80
                        ? 'bg-amber-500'
                        : 'bg-[#0067C0] dark:bg-[#4CC2FF]'
                    }`}
                    style={{ width: `${Math.min(100, forecast.effectivePercent)}%` }}
                  />
                  <div
                    className="absolute top-0 bottom-0 w-0.5 bg-amber-600/80 dark:bg-amber-400"
                    style={{ left: '80%' }}
                    title="80%-ZFS-Empfehlungsgrenze"
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] font-mono text-slate-500">
                  <span>Aktuell: {forecast.effectivePercent}%</span>
                  <span>ZFS-Empfehlung: 80%</span>
                  <span>Max: 100%</span>
                </div>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-white/[0.06] text-xs">
                {(data.pools || []).map((p) => {
                  const pct = p.totalGb > 0 ? Math.round((p.usedGb / p.totalGb) * 100) : 0;
                  return (
                    <div key={p.name} className="py-2 flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-slate-800 dark:text-slate-100">
                        {p.name} <span className="font-normal text-slate-500">· {p.health}</span>
                      </span>
                      <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {p.usedGb} / {p.totalGb} GB ({pct}%)
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* 1-Click Speicherfresser-Assistent */}
            <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.1] rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white inline-flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    1-Klick Speicherfresser-Assistent
                  </h3>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Bereits freigegeben: <span className="font-mono tabular-nums font-semibold">{reclaimedGbTotal.toFixed(1)} GB</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleCleanAllSafe}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Alle sicheren bereinigen
                </button>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-white/[0.06] text-xs">
                {DEFAULT_SPACE_CONSUMERS.map((item) => {
                  const done = cleanedIds.includes(item.id);
                  return (
                    <div key={item.id} className="py-2.5 flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-0.5">
                        <div className="font-semibold text-slate-900 dark:text-white flex flex-wrap items-center gap-2">
                          <span>{item.label}</span>
                          <span
                            className={`font-mono text-[11px] ${
                              item.risk === 'Sicher'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-amber-600 dark:text-amber-400'
                            }`}
                          >
                            · {item.risk} · {item.reclaimableGb.toFixed(1)} GB
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">{item.description}</div>
                        <div className="font-mono text-[10px] text-slate-400 truncate">{item.path}</div>
                      </div>
                      <button
                        type="button"
                        disabled={done}
                        onClick={() => handleCleanConsumer(item)}
                        className={`shrink-0 px-2.5 py-1.5 rounded-lg text-[11px] font-medium border ${
                          done
                            ? 'border-emerald-300 dark:border-emerald-500/30 text-emerald-600 dark:text-emerald-400'
                            : 'border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]'
                        }`}
                      >
                        {done ? 'Bereinigt' : 'Aufräumen'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <form
              onSubmit={(e) => void handleSaveTariff(e)}
              className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.1] rounded-xl p-5 space-y-3"
            >
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white inline-flex items-center gap-2">
                <Zap className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                Stromtarif &amp; Leistungsprofil
              </h3>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="text-slate-500">Strompreis (€ / kWh)</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0.05"
                    max="2"
                    value={eurPerKwh}
                    onChange={(e) => setEurPerKwh(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#141414] font-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-500">Aktivstunden / Tag</span>
                  <input
                    type="number"
                    min="0"
                    max="24"
                    value={activeHours}
                    onChange={(e) => setActiveHours(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#141414] font-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-500">Leerlauf-Leistung (Watt)</span>
                  <input
                    type="number"
                    min="5"
                    max="1000"
                    value={idleWatts}
                    onChange={(e) => setIdleWatts(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#141414] font-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-500">Last-Leistung (Watt)</span>
                  <input
                    type="number"
                    min="10"
                    max="2000"
                    value={activeWatts}
                    onChange={(e) => setActiveWatts(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#141414] font-mono"
                  />
                </label>
              </div>
              <div className="pt-1 flex justify-end">
                <button
                  type="submit"
                  disabled={busy === 'save_tariff'}
                  className="px-3.5 py-1.5 rounded-lg text-xs font-medium bg-[#0067C0] hover:bg-[#0057a3] text-white inline-flex items-center gap-1.5"
                >
                  <Save className="w-3.5 h-3.5" />
                  Tarifprofil speichern
                </button>
              </div>
            </form>

            <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.1] rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white inline-flex items-center gap-2">
                  <HardDrive className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                  Erfasster Speicher- &amp; Watt-Verlauf ({data.samples.length} Messpunkte)
                </h3>
                <FileText className="w-4 h-4 text-slate-400" />
              </div>
              <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 dark:divide-white/[0.06] text-xs font-mono">
                {[...data.samples].reverse().slice(0, 10).map((s, idx) => (
                  <div key={`${s.ts}-${idx}`} className="py-1.5 flex items-center justify-between gap-2">
                    <span className="text-slate-500">{new Date(s.ts).toLocaleDateString('de-DE')}</span>
                    <span className="text-slate-800 dark:text-slate-200 tabular-nums">
                      {s.usedGb} / {s.totalGb} GB
                    </span>
                    <span className="text-[#0067C0] dark:text-[#4CC2FF] tabular-nums">{s.watts} W</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </>
      ) : (
        /* Ansicht 2: Experten-Diagnose & direkte du/zfs/ncdu-Befehle */
        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.1] rounded-xl p-5 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white inline-flex items-center gap-2">
              <Terminal className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              Experten-Checkliste &amp; Direkte Speicher-Diagnosebefehle (du / zfs / paccache)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Direkte CLI-Befehle für detaillierte Dataset-Auswertung, Cache-Bereinigung und Snapshot-Kontrolle auf Arch Linux.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            {[
              'ZFS-Belegung unter 80% halten (sonst Fragmentierung & Schreib-Einbruch)',
              'Journal-Logs & Pacman-Cache regelmäßig auf 2 Generationen begrenzen',
              'Docker-Build-Cache nach großen App-Updates mit docker builder prune prüfen',
              'Monatlichen Kapazitäts-Messpunkt & HTML-Bericht für Trendanalyse sichern',
            ].map((item) => (
              <div
                key={item}
                className="flex items-start gap-2 p-2.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/50 dark:bg-white/[0.02]"
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                <span className="text-slate-700 dark:text-slate-200">{item}</span>
              </div>
            ))}
          </div>

          <div className="space-y-2.5">
            {[...expertCommands, ...DEFAULT_SPACE_CONSUMERS.map((c) => ({ label: `Speicherfresser: ${c.label}`, cmd: c.command }))].map(
              (entry) => (
                <div
                  key={entry.label}
                  className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#111111] flex flex-wrap items-center justify-between gap-2"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-xs font-medium text-slate-800 dark:text-slate-200">{entry.label}</div>
                    <code className="block font-mono text-[11px] text-[#0067C0] dark:text-[#4CC2FF] break-all">
                      {entry.cmd}
                    </code>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyCommand(entry.cmd)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium border border-slate-200 dark:border-white/[0.14] hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                  >
                    {copiedCmd === entry.cmd ? (
                      <Check className="w-3.5 h-3.5 text-emerald-500" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    Kopieren
                  </button>
                </div>
              )
            )}
          </div>
        </section>
      )}
    </div>
  );
};
