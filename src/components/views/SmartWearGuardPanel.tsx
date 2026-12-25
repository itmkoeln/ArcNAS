import React, { useCallback, useEffect, useState } from 'react';
import { LiveHostPendingCard, useLiveDataState } from '../LiveHostPendingCard';
import {
  Activity,
  CalendarClock,
  ClipboardCheck,
  Copy,
  Download,
  HardDrive,
  Play,
  RefreshCw,
  Save,
  Terminal,
  Wand2,
} from 'lucide-react';
import {
  fetchLiveSmartWearStatus,
  runLiveSmartWearAction,
  type SmartWearHealthReport,
  type SmartWearStatusResponse,
} from '../../utils/liveHostClient';

interface SmartWearGuardPanelProps {
  connectionMode: string;
  adminToken: string | null;
  onRequireAuth?: () => void;
  onNotify: (msg: string) => void;
  initialViewMode?: 'guided' | 'expert';
}

const PREVIEW_SMART_WEAR: SmartWearStatusResponse = {
  ok: true,
  checkedAt: new Date().toISOString(),
  smartctlInstalled: true,
  disks: [
    { name: 'nvme0n1', devicePath: '/dev/nvme0n1', size: '1.8T', model: 'Samsung 990 PRO 2TB', tran: 'nvme', tempC: 39, wearPct: 8, reallocated: 0, pending: 0, powerOnHours: 4820, passed: true, risk: 'niedrig' },
    { name: 'sda', devicePath: '/dev/sda', size: '14.6T', model: 'Seagate Exos X16', tran: 'sata', tempC: 34, wearPct: 0, reallocated: 0, pending: 0, powerOnHours: 14210, passed: true, risk: 'niedrig' },
    { name: 'sdb', devicePath: '/dev/sdb', size: '14.6T', model: 'Seagate Exos X16', tran: 'sata', tempC: 36, wearPct: 0, reallocated: 0, pending: 0, powerOnHours: 14208, passed: true, risk: 'niedrig' },
    { name: 'sdc', devicePath: '/dev/sdc', size: '14.6T', model: 'WD Ultrastar DC HC550', tran: 'sata', tempC: 41, wearPct: 0, reallocated: 2, pending: 0, powerOnHours: 29400, passed: true, risk: 'hoch' },
  ],
  schedule: {
    enabled: true,
    shortCadence: 'weekly',
    longCadence: 'monthly',
  },
  samples: [
    { id: 'sm-1', recordedAt: new Date(Date.now() - 86400000).toISOString(), devicePath: '/dev/nvme0n1', tempC: 38, wearPct: 8, reallocated: 0, pending: 0, powerOnHours: 4796 },
    { id: 'sm-2', recordedAt: new Date(Date.now() - 86400000).toISOString(), devicePath: '/dev/sdc', tempC: 40, wearPct: 0, reallocated: 2, pending: 0, powerOnHours: 29376 },
  ],
};

const SMART_EXPERT_CHECKLIST = [
  {
    id: 'sectors-zero',
    title: 'Reallocated_Sector_Ct & Current_Pending_Sector dauerhaft auf 0 überwachen',
    detail: 'Bereits einzelne wiederzugewiesene Sektoren auf SATA-HDDs sind ein klares Frühwarnzeichen für baldigen Ausfall.',
  },
  {
    id: 'nvme-wear-80',
    title: 'NVMe Percentage Used (TBW-Verschleiß) unter 80 % halten',
    detail: 'Bei Erreichen von 80 % Ersatz-NVMe einplanen, bevor der Controller in den Nur-Lesen-Modus wechselt.',
  },
  {
    id: 'selftest-cadence',
    title: 'Wöchentlichen Kurztest & monatlichen Langtest automatisieren',
    detail: 'Langtests prüfen die gesamte Oberfläche proaktiv zwischen den monatlichen ZFS-Scrubs.',
  },
  {
    id: 'temp-48',
    title: 'HDD-Temperaturen unter 48 °C & NVMe unter 65 °C halten',
    detail: 'Dauerhafte Überhitzung halbiert die Lebenserwartung von Lagern und Flash-Zellen.',
  },
  {
    id: 'cold-spare',
    title: 'Bei Risiko „Hoch“ sofortiges ZFS-Backup & Cold-Spare-Tausch vorbereiten',
    detail: 'Vor einem Resilvering immer zuerst ein aktuelles Offsite- oder USB-Cold-Backup abschließen.',
  },
];

const SMART_CLI_SNIPPETS = [
  {
    label: 'Vollständigen S.M.A.R.T.-Status & Attribute eines Laufwerks prüfen',
    cmd: 'sudo smartctl -H -A /dev/sda',
  },
  {
    label: 'NVMe-TBW, Percentage Used, Temperatur & Media-Errors auslesen',
    cmd: 'sudo nvme smart-log /dev/nvme0n1',
  },
  {
    label: 'SMART-Kurztest starten & Test-Protokoll anzeigen',
    cmd: 'sudo smartctl -t short /dev/sda && sudo smartctl -l selftest /dev/sda',
  },
  {
    label: 'smartd-Dienststatus & Kernel-Blockfehler im Journal prüfen',
    cmd: 'systemctl status smartd --no-pager && dmesg -T | grep -iE "ata|nvme|i/o error" | tail -n 20',
  },
];

function computeTbwForecast(wearPct: number, powerOnHours: number, tran: string): string {
  if (tran.toLowerCase() !== 'nvme' && wearPct <= 0) return 'HDD (SMART)';
  const remainingPct = Math.max(0, 100 - wearPct);
  if (wearPct <= 0 || powerOnHours < 24) return `${remainingPct} % Rest (> 10 J.)`;
  const remainingHours = (powerOnHours / wearPct) * remainingPct;
  const remainingYears = Math.min(15, remainingHours / 8760);
  return `${remainingPct} % Rest · ca. ${remainingYears.toFixed(1).replace('.', ',')} J.`;
}

export const SmartWearGuardPanel: React.FC<SmartWearGuardPanelProps> = ({
  connectionMode,
  adminToken,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const isLive = connectionMode === 'live-host';
  const [viewMode, setViewMode] = useState<'guided' | 'expert'>(initialViewMode);
  const [data, setData] = useLiveDataState<SmartWearStatusResponse>(isLive, PREVIEW_SMART_WEAR);
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [lastReport, setLastReport] = useState<SmartWearHealthReport | null>(null);
  const [schedEnabled, setSchedEnabled] = useState(isLive ? false : PREVIEW_SMART_WEAR.schedule.enabled);
  const [shortCadence, setShortCadence] = useState(isLive ? 'weekly' : PREVIEW_SMART_WEAR.schedule.shortCadence);
  const [longCadence, setLongCadence] = useState(isLive ? 'monthly' : PREVIEW_SMART_WEAR.schedule.longCadence);
  const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>({
    'sectors-zero': true,
    'selftest-cadence': true,
  });

  const loadStatus = useCallback(async () => {
    if (!isLive) {
      setData(PREVIEW_SMART_WEAR);
      return;
    }
    setLoading(true);
    try {
      const res = await fetchLiveSmartWearStatus(adminToken);
      setData(res);
      setSchedEnabled(res.schedule.enabled);
      setShortCadence(res.schedule.shortCadence);
      setLongCadence(res.schedule.longCadence);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'SMART-Verschleiß-Wächter konnte nicht geladen werden.');
    } finally {
      setLoading(false);
    }
  }, [isLive, adminToken, onNotify]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const handleRecordSnapshot = async () => {
    if (!isLive) {
      const now = new Date().toISOString();
      setData((prev) => ({
        ...prev,
        samples: [
          ...prev.disks.map((d) => ({
            id: `sm-${d.name}-${Date.now()}`,
            recordedAt: now,
            devicePath: d.devicePath,
            tempC: d.tempC,
            wearPct: d.wearPct,
            reallocated: d.reallocated,
            pending: d.pending,
            powerOnHours: d.powerOnHours,
          })),
          ...prev.samples,
        ].slice(0, 48),
      }));
      onNotify('Vorschau: SMART-/NVMe-Messpunkt für alle Laufwerke im Langzeit-Trend gespeichert.');
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusyKey('snapshot');
    try {
      const res = await runLiveSmartWearAction(adminToken, { action: 'record_snapshot' });
      setData(res.status);
      onNotify(res.message);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Messpunkt fehlgeschlagen.');
    } finally {
      setBusyKey(null);
    }
  };

  const downloadHealthReportTxt = (report: SmartWearHealthReport) => {
    const lines = [
      'ArctisOS NAS — S.M.A.R.T.- & NVMe-Verschleiß-Gesundheitsbericht',
      `Berichts-ID: ${report.reportId}`,
      `Erstellt: ${new Date(report.generatedAt).toLocaleString('de-DE')} · Host: ${report.hostname}`,
      `Release: v${report.version} (${report.codename})`,
      `Laufwerke: ${report.diskCount} · Max. Temp: ${report.maxTempC} °C · Max. NVMe-Wear: ${report.maxWearPct}%`,
      `Risiko Hoch: ${report.highRiskCount} · Risiko Mittel: ${report.warnRiskCount}`,
      `SHA-256 Integritäts-Hash: ${report.sha256Digest}`,
      '--------------------------------------------------------------------',
      ...report.disks.map(
        (d) =>
          `${d.devicePath} (${d.model} · ${d.size} · ${d.tran.toUpperCase()}) | ${d.tempC} °C | Wear ${d.wearPct}% (${computeTbwForecast(d.wearPct, d.powerOnHours, d.tran)}) | Defekt/Pending: ${d.reallocated}/${d.pending} | ${d.powerOnHours}h | Risiko: ${d.risk.toUpperCase()}`
      ),
    ];
    const blob = new Blob([lines.join('\n') + '\n'], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `arctisos-smart-report-${report.reportId.toLowerCase()}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleGenerateHealthReport = async () => {
    if (!data) return;
    if (!isLive) {
      const previewReport: SmartWearHealthReport = {
        reportId: `SMART-RPT-${Date.now().toString(36).toUpperCase()}`,
        generatedAt: new Date().toISOString(),
        hostname: 'arctisos-preview',
        version: '3.1.0',
        codename: 'Arktika Piko',
        smartctlInstalled: data.smartctlInstalled,
        diskCount: data.disks.length,
        maxTempC: data.disks.reduce((m, d) => Math.max(m, d.tempC), 0),
        maxWearPct: data.disks.reduce((m, d) => Math.max(m, d.wearPct), 0),
        highRiskCount: data.disks.filter((d) => d.risk === 'hoch').length,
        warnRiskCount: data.disks.filter((d) => d.risk === 'mittel').length,
        sha256Digest: '9c3a7e10b4d528f61e04a8c39d2f71b50e84a2c6f1d903b7e4a5c8f21d6b093e',
        disks: data.disks,
      };
      setLastReport(previewReport);
      downloadHealthReportTxt(previewReport);
      onNotify(`SMART-Gesundheitsbericht ${previewReport.reportId} (.txt) erstellt.`);
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusyKey('health_report');
    try {
      const res = await runLiveSmartWearAction(adminToken, { action: 'health_report' });
      setData(res.status);
      if (res.healthReport) {
        setLastReport(res.healthReport);
        downloadHealthReportTxt(res.healthReport);
      }
      onNotify(res.message);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gesundheitsbericht konnte nicht erstellt werden.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleSelfTest = async (devicePath: string, testType: 'short' | 'long') => {
    if (!isLive) {
      onNotify(`Vorschau: SMART-${testType === 'long' ? 'Langtest' : 'Kurztest'} auf ${devicePath} gestartet.`);
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusyKey(`${testType}-${devicePath}`);
    try {
      const res = await runLiveSmartWearAction(adminToken, { action: 'run_selftest', devicePath, testType });
      setData(res.status);
      onNotify(res.message);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'SMART-Test fehlgeschlagen.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleSaveSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isLive) {
      setData((prev) => ({ ...prev, schedule: { enabled: schedEnabled, shortCadence, longCadence } }));
      onNotify('Vorschau: SMART-Test-Zeitplan gespeichert.');
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusyKey('schedule');
    try {
      const res = await runLiveSmartWearAction(adminToken, {
        action: 'save_schedule',
        enabled: schedEnabled,
        shortCadence,
        longCadence,
      });
      setData(res.status);
      onNotify(res.message);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Zeitplan konnte nicht gespeichert werden.');
    } finally {
      setBusyKey(null);
    }
  };

  const copyCmd = async (cmd: string) => {
    try {
      await navigator.clipboard.writeText(cmd);
      onNotify('SMART-/NVMe-Befehl in die Zwischenablage kopiert.');
    } catch {
      onNotify('Kopieren fehlgeschlagen.');
    }
  };

  if (!data) {
    return (
      <LiveHostPendingCard
        loading={loading}
        needsAuth={isLive && !adminToken}
        onRequireAuth={onRequireAuth}
        onRetry={() => void loadStatus()}
      />
    );
  }

  const maxTempC = data.disks.reduce((m, d) => Math.max(m, d.tempC || 0), 0);
  const maxWearPct = data.disks.reduce((m, d) => Math.max(m, d.wearPct || 0), 0);
  const riskCount = data.disks.filter((d) => d.risk === 'hoch' || d.risk === 'mittel').length;
  const completedChecks = SMART_EXPERT_CHECKLIST.filter((i) => checkedItems[i.id]).length;

  return (
    <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100 dark:border-white/[0.08]">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              S.M.A.R.T.- &amp; NVMe-Verschleiß-Wächter mit TBW-Prognose &amp; Selbsttests
            </h3>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Protokolliert Fehlersektoren, NVMe-TBW-Restlebensdauer, Temperatur und Betriebsstunden, startet gezielte Selbsttests und exportiert signierte SHA-256-Gesundheitsberichte.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#141414] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setViewMode('guided')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-medium transition-colors ${
                viewMode === 'guided'
                  ? 'bg-white dark:bg-[#222222] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Wand2 className="w-3.5 h-3.5" />
              Geführter Assistent
            </button>
            <button
              type="button"
              onClick={() => setViewMode('expert')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-medium transition-colors ${
                viewMode === 'expert'
                  ? 'bg-white dark:bg-[#222222] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <ClipboardCheck className="w-3.5 h-3.5" />
              Experten-Checkliste
            </button>
          </div>
          <button
            type="button"
            disabled={busyKey !== null}
            onClick={() => void handleGenerateHealthReport()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#181818]"
          >
            <Download className="w-3.5 h-3.5" />
            Gesundheitsbericht (.txt)
          </button>
          <button
            type="button"
            disabled={busyKey !== null}
            onClick={() => void handleRecordSnapshot()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#181818]"
          >
            <HardDrive className="w-3.5 h-3.5" />
            Messpunkt sichern
          </button>
          <button
            type="button"
            onClick={() => void loadStatus()}
            disabled={loading}
            className="p-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-600 dark:text-slate-300"
            title="Aktualisieren"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02]">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Überwachte Laufwerke</div>
          <div className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
            {data.disks.length}
          </div>
        </div>
        <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02]">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Max. Temperatur</div>
          <div className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
            {maxTempC > 0 ? `${maxTempC} °C` : '–'}
          </div>
        </div>
        <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02]">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Höchster NVMe-Verschleiß</div>
          <div className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
            {maxWearPct}%
          </div>
        </div>
        <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02]">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Frühwarn-Auffälligkeiten</div>
          <div
            className={`text-lg font-semibold font-mono tabular-nums mt-0.5 ${
              riskCount > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {riskCount}
          </div>
        </div>
      </div>

      {lastReport && (
        <div className="p-3 rounded-lg border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/60 dark:bg-emerald-500/10 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="font-mono text-[11px] text-emerald-800 dark:text-emerald-300">
            Bericht {lastReport.reportId} · {lastReport.diskCount} Laufwerke · SHA-256: {lastReport.sha256Digest.slice(0, 20)}…
          </div>
          <button
            type="button"
            onClick={() => void copyCmd(lastReport.sha256Digest)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-emerald-300 dark:border-emerald-500/40 text-[11px] text-emerald-800 dark:text-emerald-200"
          >
            <Copy className="w-3 h-3" />
            Hash kopieren
          </button>
        </div>
      )}

      {viewMode === 'expert' ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-sm font-semibold text-slate-900 dark:text-white inline-flex items-center gap-2">
              <Terminal className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              Experten-Checkliste: S.M.A.R.T. &amp; NVMe-Verschleißdiagnose
            </h4>
            <span className="font-mono text-xs tabular-nums text-slate-500">
              {completedChecks}/{SMART_EXPERT_CHECKLIST.length} geprüft
            </span>
          </div>

          <div className="space-y-2">
            {SMART_EXPERT_CHECKLIST.map((item) => (
              <label
                key={item.id}
                className="flex items-start gap-3 p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/50 dark:bg-[#111111] cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={Boolean(checkedItems[item.id])}
                  onChange={(e) => setCheckedItems((prev) => ({ ...prev, [item.id]: e.target.checked }))}
                  className="mt-0.5"
                />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 dark:text-white">{item.title}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{item.detail}</div>
                </div>
              </label>
            ))}
          </div>

          <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-white/[0.08]">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              smartmontools &amp; nvme-cli Diagnose-Befehle
            </div>
            {SMART_CLI_SNIPPETS.map((snippet) => (
              <div
                key={snippet.label}
                className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/60 dark:bg-[#111111] space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-200">{snippet.label}</span>
                  <button
                    type="button"
                    onClick={() => void copyCmd(snippet.cmd)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] border border-slate-200 dark:border-white/[0.12] hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                  >
                    <Copy className="w-3 h-3" />
                    Kopieren
                  </button>
                </div>
                <pre className="text-[11px] font-mono text-slate-800 dark:text-slate-200 overflow-x-auto whitespace-pre-wrap break-all">
                  {snippet.cmd}
                </pre>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <>
          {/* Live Laufwerks-Tabelle mit TBW-Prognose */}
          <div className="border border-slate-200 dark:border-white/[0.08] rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-[#111111] text-[11px] text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-white/[0.08]">
                  <tr>
                    <th className="px-3.5 py-2.5 font-medium">Laufwerk &amp; Modell</th>
                    <th className="px-3.5 py-2.5 font-medium text-right">Temp.</th>
                    <th className="px-3.5 py-2.5 font-medium text-right">Wear / TBW-Prognose</th>
                    <th className="px-3.5 py-2.5 font-medium text-right">Defekt / Pending</th>
                    <th className="px-3.5 py-2.5 font-medium text-right">Stunden</th>
                    <th className="px-3.5 py-2.5 font-medium">Risiko</th>
                    <th className="px-3.5 py-2.5 font-medium text-right">SMART-Test</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06] font-mono tabular-nums">
                  {data.disks.map((d) => (
                    <tr key={d.devicePath} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02]">
                      <td className="px-3.5 py-2.5 font-sans">
                        <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                          {d.devicePath} · {d.size}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {d.model} · {d.tran.toUpperCase()}
                        </div>
                      </td>
                      <td className="px-3.5 py-2.5 text-right text-slate-700 dark:text-slate-300">
                        {d.tempC > 0 ? `${d.tempC} °C` : '–'}
                      </td>
                      <td className="px-3.5 py-2.5 text-right">
                        <div className="text-slate-800 dark:text-slate-200">{d.wearPct}%</div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400">
                          {computeTbwForecast(d.wearPct, d.powerOnHours, d.tran)}
                        </div>
                      </td>
                      <td className="px-3.5 py-2.5 text-right text-slate-700 dark:text-slate-300">
                        {d.reallocated} / {d.pending}
                      </td>
                      <td className="px-3.5 py-2.5 text-right text-slate-500 dark:text-slate-400">
                        {d.powerOnHours.toLocaleString('de-DE')} h
                      </td>
                      <td className="px-3.5 py-2.5 font-sans">
                        <span
                          className={`text-xs font-medium ${
                            d.risk === 'hoch'
                              ? 'text-rose-600 dark:text-rose-400'
                              : d.risk === 'mittel'
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-emerald-700 dark:text-emerald-400'
                          }`}
                        >
                          {d.risk === 'hoch' ? 'Hoch (prüfen)' : d.risk === 'mittel' ? 'Mittel' : 'Niedrig'}
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5 text-right whitespace-nowrap font-sans">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            disabled={busyKey !== null}
                            onClick={() => void handleSelfTest(d.devicePath, 'short')}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:border-[#0067C0]"
                          >
                            <Play className="w-3 h-3" />
                            Kurz
                          </button>
                          <button
                            type="button"
                            disabled={busyKey !== null}
                            onClick={() => void handleSelfTest(d.devicePath, 'long')}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:border-[#0067C0]"
                          >
                            Lang
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Zeitplan + Historie */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-1">
            <form onSubmit={(e) => void handleSaveSchedule(e)} className="border border-slate-200 dark:border-white/[0.08] rounded-lg p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <CalendarClock className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                  Automatischer SMART-Test-Zeitplan
                </span>
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input type="checkbox" checked={schedEnabled} onChange={(e) => setSchedEnabled(e.target.checked)} />
                  Aktiv
                </label>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Kurztest-Intervall</label>
                  <select
                    value={shortCadence}
                    onChange={(e) => setShortCadence(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-900 dark:text-slate-100"
                  >
                    <option value="daily">Täglich</option>
                    <option value="weekly">Wöchentlich</option>
                    <option value="biweekly">Alle 14 Tage</option>
                    <option value="off">Aus</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Langtest-Intervall</label>
                  <select
                    value={longCadence}
                    onChange={(e) => setLongCadence(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-900 dark:text-slate-100"
                  >
                    <option value="weekly">Wöchentlich</option>
                    <option value="biweekly">Alle 14 Tage</option>
                    <option value="monthly">Monatlich</option>
                    <option value="off">Aus</option>
                  </select>
                </div>
              </div>
              <button
                type="submit"
                disabled={busyKey !== null}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] rounded-lg"
              >
                <Save className="w-3.5 h-3.5" />
                Zeitplan speichern
              </button>
            </form>

            <div className="border border-slate-200 dark:border-white/[0.08] rounded-lg p-4 space-y-2">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Letzte gespeicherte Verschleiß-Messpunkte ({data.samples.length})
              </div>
              <div className="divide-y divide-slate-100 dark:divide-white/[0.06] text-[11px] font-mono tabular-nums max-h-36 overflow-y-auto">
                {data.samples.length === 0 ? (
                  <div className="py-3 text-slate-500 font-sans">Noch keine Verlaufspunkte erfasst.</div>
                ) : (
                  data.samples.slice(0, 8).map((s) => (
                    <div key={s.id} className="py-1.5 flex items-center justify-between gap-2">
                      <span className="text-slate-800 dark:text-slate-200">
                        {s.devicePath} · {s.tempC}°C · Wear {s.wearPct}% · Defekt {s.reallocated}
                      </span>
                      <span className="text-slate-400 shrink-0">
                        {new Date(s.recordedAt).toLocaleDateString('de-DE')}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </section>
  );
};
