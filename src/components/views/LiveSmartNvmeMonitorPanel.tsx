import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  HardDrive,
  Play,
  RefreshCw,
  Save,
  ShieldAlert,
  Square,
  Thermometer,
} from 'lucide-react';
import {
  fetchLiveSmartNvmeStatus,
  runLiveSmartNvmeAction,
  type LiveConnectionMode,
  type LiveSmartNvmeStatusResponse,
} from '../../utils/liveHostClient';
import { DualViewStudioBanner, type DualViewMode } from '../DualViewStudioKit';

interface LiveSmartNvmeMonitorPanelProps {
  connectionMode?: LiveConnectionMode;
  adminToken?: string | null;
  onRequireAuth?: () => void;
  onNotify?: (msg: string) => void;
  theme?: 'dark' | 'light';
  initialViewMode?: DualViewMode;
}

function formatBytesGiB(bytes: number): string {
  if (!bytes || bytes <= 0) return '—';
  const tb = bytes / 1e12;
  if (tb >= 1) return `${tb.toFixed(2)} TB`;
  return `${(bytes / 1e9).toFixed(0)} GB`;
}

export const LiveSmartNvmeMonitorPanel: React.FC<LiveSmartNvmeMonitorPanelProps> = ({
  connectionMode = 'preview',
  adminToken = null,
  onRequireAuth,
  onNotify,
  theme,
  initialViewMode = 'guided',
}) => {
  const [viewMode, setViewMode] = useState<DualViewMode>(initialViewMode);
  const [domDark, setDomDark] = useState(() =>
    typeof document !== 'undefined' ? document.documentElement.classList.contains('dark') : true
  );
  useEffect(() => {
    if (theme || typeof document === 'undefined') return;
    const obs = new MutationObserver(() =>
      setDomDark(document.documentElement.classList.contains('dark'))
    );
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, [theme]);
  const isDark = theme ? theme === 'dark' : domDark;
  const isLiveMode = connectionMode === 'live-host';

  const [status, setStatus] = useState<LiveSmartNvmeStatusResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [maxTempC, setMaxTempC] = useState(55);
  const [maxWearPct, setMaxWearPct] = useState(80);
  const [alertOnReallocated, setAlertOnReallocated] = useState(true);

  const loadStatus = useCallback(async () => {
    if (!isLiveMode) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetchLiveSmartNvmeStatus(adminToken);
      setStatus(res);
      setMaxTempC(res.thresholds.maxTempC);
      setMaxWearPct(res.thresholds.maxWearPct);
      setAlertOnReallocated(res.thresholds.alertOnReallocated);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'S.M.A.R.T.-Status nicht erreichbar.';
      if (msg === 'AUTH_REQUIRED') onRequireAuth?.();
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [adminToken, isLiveMode, onRequireAuth]);

  useEffect(() => {
    if (isLiveMode) {
      void loadStatus();
    }
  }, [isLiveMode, loadStatus]);

  const runAction = async (key: string, payload: Record<string, unknown>) => {
    if (!isLiveMode) return;
    setBusyKey(key);
    setError(null);
    setFeedback(null);
    try {
      const res = await runLiveSmartNvmeAction(adminToken, payload);
      if (res.status) setStatus(res.status);
      setFeedback(res.message);
      onNotify?.(res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'S.M.A.R.T.-Aktion fehlgeschlagen.';
      if (msg === 'AUTH_REQUIRED' || msg === 'ROOT_CONTEXT_REQUIRED') onRequireAuth?.();
      setError(msg);
    } finally {
      setBusyKey(null);
    }
  };

  const surfaceCls = isDark
    ? 'bg-[#0A0A0A] border-white/[0.09] text-slate-100'
    : 'bg-white border-slate-200 text-slate-900';
  const subtleBgCls = isDark ? 'bg-[#050505] border-white/[0.08]' : 'bg-slate-50 border-slate-200';
  const mutedCls = isDark ? 'text-slate-400' : 'text-slate-500';
  const inputCls = isDark
    ? 'bg-black border-white/[0.14] text-slate-100 focus:border-sky-500'
    : 'bg-white border-slate-300 text-slate-900 focus:border-sky-600';

  const drives = status?.drives || [];
  const warningDrives = drives.filter((d) => d.warnings.length > 0).length;
  const maxObservedTemp = drives.reduce<number | null>(
    (acc, d) => (d.tempC !== null && (acc === null || d.tempC > acc) ? d.tempC : acc),
    null
  );

  return (
    <section className={`rounded-xl border overflow-hidden ${surfaceCls}`}>
      <div className="p-4 border-b border-slate-200/80 dark:border-white/[0.08]">
        <DualViewStudioBanner
          title="Live S.M.A.R.T.- & NVMe-Gesundheits-Studio"
          subtitle="Direkte Laufwerksdiagnostik via lsblk, smartctl & nvme-cli mit Schwellenwert-Wächter"
          versionTag="v3.10.0 Norda Tetrao"
          mode={viewMode}
          onModeChange={setViewMode}
          kpis={[
            {
              label: 'Erkannte Laufwerke',
              value: String(drives.length),
              sublabel: isLiveMode ? 'Live-Host' : 'Vorschau',
            },
            {
              label: 'Warnungen',
              value: String(warningDrives),
              sublabel: 'SMART / Wear',
              tone: warningDrives > 0 ? 'warn' : 'ok',
            },
            {
              label: 'Max. Temperatur',
              value: maxObservedTemp !== null ? `${maxObservedTemp} °C` : '—',
              sublabel: `Limit: ${maxTempC} °C`,
              tone: maxObservedTemp !== null && maxObservedTemp >= maxTempC ? 'crit' : 'ok',
            },
            {
              label: 'NVMe-Wear-Limit',
              value: `${maxWearPct} %`,
              sublabel: alertOnReallocated ? 'Reallocated aktiv' : 'Reallocated aus',
            },
          ]}
          templates={[
            {
              id: 'tpl-smart-strict',
              title: 'Strenges Server-Profil (50 °C / 75%)',
              description: 'Setzt konservative Warn-Schwellen für 24/7-NAS-Gehäuse.',
              actionLabel: 'Schwellen setzen',
              onApply: () => {
                setMaxTempC(50);
                setMaxWearPct(75);
                setAlertOnReallocated(true);
                onNotify?.('Strenges SMART/NVMe-Profil (50 °C / 75% Wear) vorgemerkt.');
              },
            },
            {
              id: 'tpl-smart-nvme-silent',
              title: 'Heim-NAS Silent-Profil (58 °C / 85%)',
              description: 'Balanciert niedrige Lüfterdrehzahlen mit sicherer Frühwarnung.',
              actionLabel: 'Silent-Profil laden',
              onApply: () => {
                setMaxTempC(58);
                setMaxWearPct(85);
                setAlertOnReallocated(true);
                onNotify?.('Silent-SMART-Profil (58 °C / 85% Wear) vorgemerkt.');
              },
            },
            {
              id: 'tpl-smart-rescan',
              title: 'Sofort-Scan anstoßen',
              description: 'Liest alle Blockgeräte und NVMe-Smart-Logs frisch vom Arch-Host.',
              actionLabel: 'Jetzt scannen',
              onApply: () => {
                void loadStatus();
                onNotify?.('SMART/NVMe-Live-Scan angestoßen.');
              },
            },
          ]}
          expertChecks={[
            {
              id: 'cli-smart-scan',
              title: 'Alle Blockgeräte & SMART-Status prüfen',
              description: 'Inventarisiert SATA-, SAS- und NVMe-Drives inkl. Seriennummern.',
              command: 'lsblk -d -o NAME,MODEL,SERIAL,SIZE,ROTA,TRAN && smartctl --scan',
            },
            {
              id: 'cli-nvme-smart',
              title: 'NVMe-Smart-Log & TBW-Verschleiß auslesen',
              description: 'Zeigt Percentage Used, Available Spare und Media Errors pro NVMe.',
              command: 'nvme list && for n in /dev/nvme?n1; do [ -e "$n" ] && nvme smart-log "$n"; done',
            },
            {
              id: 'cli-smart-selftest',
              title: 'SMART-Selbsttest-Protokoll abrufen',
              description: 'Prüft Ergebnisse abgeschlossener Short- und Long-Selbsttests.',
              command: 'for d in /dev/sd?; do [ -e "$d" ] && smartctl -l selftest "$d" | head -n 20; done',
            },
          ]}
          reportFilename="arctisos-live-smart-nvme-report.txt"
          buildReportText={() =>
            [
              'ArctisOS v3.10.0 Norda Tetrao — Live S.M.A.R.T. & NVMe Report',
              `Modus: ${isLiveMode ? 'Live-Host' : 'Vorschau'} | Laufwerke: ${drives.length} | Warnungen: ${warningDrives}`,
              `Schwellenwerte: maxTemp=${maxTempC}°C, maxWear=${maxWearPct}%, alertOnReallocated=${alertOnReallocated}`,
            ].join('\n')
          }
          onNotify={onNotify}
        />
      </div>
      <div className="px-6 py-4 border-b border-slate-200/80 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#050505] flex items-center justify-center">
            <HardDrive className="w-4 h-4 text-sky-600 dark:text-sky-400" />
          </div>
          <div>
            <h2 className="text-base font-semibold tracking-tight">
              Live S.M.A.R.T.- &amp; NVMe-Gesundheitsmonitor
            </h2>
            <p className={`text-xs ${mutedCls}`}>
              Direkte Auswertung via lsblk, smartctl &amp; nvme-cli inkl. 1-Klick-Selbsttests
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={!isLiveMode || loading}
          onClick={() => void loadStatus()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] hover:bg-slate-100 dark:hover:bg-white/[0.06] disabled:opacity-45"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Neu scannen
        </button>
      </div>

      {!isLiveMode ? (
        <div className="p-6 text-sm text-slate-600 dark:text-slate-400 flex items-center gap-3">
          <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
          <span>
            Im Vorschau-Modus inaktiv. Verbinde das WebUI mit deinem Arch-Host, um echte
            Laufwerkstemperaturen, NVMe-Verschleißwerte und S.M.A.R.T.-Selbsttests live zu steuern.
          </span>
        </div>
      ) : (
        <div className="p-6 space-y-5">
          {error && (
            <div className="p-3 rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
          {feedback && (
            <div className="p-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{feedback}</span>
            </div>
          )}

          {/* KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className={`p-3.5 rounded-lg border ${subtleBgCls}`}>
              <div className={`text-[11px] uppercase tracking-wider ${mutedCls}`}>Erkannte Laufwerke</div>
              <div className="mt-1 font-mono text-sm font-semibold tabular-nums">
                {drives.length} physisch
              </div>
            </div>
            <div className={`p-3.5 rounded-lg border ${subtleBgCls}`}>
              <div className={`text-[11px] uppercase tracking-wider ${mutedCls}`}>Max. Temperatur</div>
              <div className="mt-1 font-mono text-sm font-semibold tabular-nums flex items-center gap-1.5">
                <Thermometer className="w-3.5 h-3.5 text-amber-500" />
                {maxObservedTemp !== null ? `${maxObservedTemp} °C` : '—'}
              </div>
            </div>
            <div className={`p-3.5 rounded-lg border ${subtleBgCls}`}>
              <div className={`text-[11px] uppercase tracking-wider ${mutedCls}`}>Warnmeldungen</div>
              <div
                className={`mt-1 font-mono text-sm font-semibold tabular-nums ${
                  warningDrives > 0 ? 'text-rose-500' : 'text-emerald-500'
                }`}
              >
                {warningDrives} Laufwerke
              </div>
            </div>
            <div className={`p-3.5 rounded-lg border ${subtleBgCls}`}>
              <div className={`text-[11px] uppercase tracking-wider ${mutedCls}`}>Host-Werkzeuge</div>
              <div className="mt-1 font-mono text-xs font-medium">
                smartctl {status?.smartctlAvailable ? 'OK' : 'fehlt'} · nvme{' '}
                {status?.nvmeAvailable ? 'OK' : 'fehlt'}
              </div>
            </div>
          </div>

          {/* Threshold Form */}
          <div className={`p-4 rounded-lg border flex flex-wrap items-end gap-4 ${subtleBgCls}`}>
            <div>
              <label className={`block text-[11px] uppercase tracking-wider mb-1 ${mutedCls}`}>
                Max. Temperatur (°C)
              </label>
              <input
                type="number"
                min={30}
                max={85}
                value={maxTempC}
                onChange={(e) => setMaxTempC(Number(e.target.value))}
                className={`w-24 px-2.5 py-1.5 text-xs font-mono tabular-nums rounded-lg border outline-none ${inputCls}`}
              />
            </div>
            <div>
              <label className={`block text-[11px] uppercase tracking-wider mb-1 ${mutedCls}`}>
                Max. NVMe/SSD-Verschleiß (%)
              </label>
              <input
                type="number"
                min={50}
                max={99}
                value={maxWearPct}
                onChange={(e) => setMaxWearPct(Number(e.target.value))}
                className={`w-24 px-2.5 py-1.5 text-xs font-mono tabular-nums rounded-lg border outline-none ${inputCls}`}
              />
            </div>
            <label className="inline-flex items-center gap-2 text-xs pb-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={alertOnReallocated}
                onChange={(e) => setAlertOnReallocated(e.target.checked)}
                className="rounded border-slate-300 dark:border-white/20 accent-sky-500"
              />
              <span>Bei defekten/ausstehenden Sektoren warnen</span>
            </label>
            <button
              type="button"
              disabled={busyKey !== null}
              onClick={() =>
                void runAction('save_thresholds', {
                  action: 'save_thresholds',
                  maxTempC,
                  maxWearPct,
                  alertOnReallocated,
                })
              }
              className="ml-auto inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg bg-sky-600 hover:bg-sky-500 text-white disabled:opacity-45"
            >
              <Save className="w-3.5 h-3.5" />
              {busyKey === 'save_thresholds' ? 'Speichere…' : 'Schwellen speichern'}
            </button>
          </div>

          {/* Drives Table */}
          {drives.length === 0 ? (
            <div className={`p-6 rounded-lg border text-center text-xs ${subtleBgCls} ${mutedCls}`}>
              {loading
                ? 'Lese physische Laufwerke via lsblk & smartctl…'
                : 'Keine physischen SATA-, SAS- oder NVMe-Laufwerke auf diesem Host erkannt.'}
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-white/[0.08]">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-[#050505] text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-white/[0.08]">
                  <tr>
                    <th className="py-2.5 px-4 font-medium">Laufwerk &amp; Modell</th>
                    <th className="py-2.5 px-3 font-medium">Status</th>
                    <th className="py-2.5 px-3 font-medium text-right">Temp</th>
                    <th className="py-2.5 px-3 font-medium text-right">Betrieb</th>
                    <th className="py-2.5 px-3 font-medium text-right">Verschleiß</th>
                    <th className="py-2.5 px-3 font-medium text-right">Sektoren</th>
                    <th className="py-2.5 px-4 font-medium text-right">Selbsttest</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                  {drives.map((d) => (
                    <tr key={d.device} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.03]">
                      <td className="py-3 px-4">
                        <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                          {d.device}{' '}
                          <span className={`font-normal ${mutedCls}`}>
                            · {d.transport} · {formatBytesGiB(d.sizeBytes)}
                          </span>
                        </div>
                        <div className={`text-[11px] ${mutedCls}`}>
                          {d.model} · SN: <span className="font-mono">{d.serial}</span>
                        </div>
                        <div className={`text-[11px] mt-0.5 ${mutedCls}`}>{d.selfTestStatus}</div>
                        {d.warnings.length > 0 && (
                          <div className="mt-1 flex items-center gap-1.5 text-[11px] text-rose-500 font-medium">
                            <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                            <span>{d.warnings.join(' · ')}</span>
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 font-mono font-semibold">
                        <span
                          className={
                            d.health === 'PASSED'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : d.health === 'FAILED'
                                ? 'text-rose-500'
                                : 'text-amber-500'
                          }
                        >
                          {d.health}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">
                        {d.tempC !== null ? `${d.tempC} °C` : '—'}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">
                        {d.powerOnHours !== null ? `${d.powerOnHours.toLocaleString('de-DE')} h` : '—'}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">
                        {d.wearPct !== null ? `${d.wearPct} %` : '—'}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">
                        {d.reallocatedSectors}/{d.pendingSectors}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busyKey !== null || !status?.smartctlAvailable}
                            onClick={() =>
                              void runAction(`short_${d.device}`, {
                                action: 'run_selftest',
                                device: d.device,
                                testType: 'short',
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-white/[0.12] hover:bg-slate-100 dark:hover:bg-white/[0.06] disabled:opacity-40"
                          >
                            <Play className="w-3 h-3 text-sky-500" />
                            Kurz
                          </button>
                          <button
                            type="button"
                            disabled={busyKey !== null || !status?.smartctlAvailable}
                            onClick={() =>
                              void runAction(`long_${d.device}`, {
                                action: 'run_selftest',
                                device: d.device,
                                testType: 'long',
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-white/[0.12] hover:bg-slate-100 dark:hover:bg-white/[0.06] disabled:opacity-40"
                          >
                            <Activity className="w-3 h-3 text-amber-500" />
                            Lang
                          </button>
                          <button
                            type="button"
                            disabled={busyKey !== null || !status?.smartctlAvailable}
                            onClick={() =>
                              void runAction(`abort_${d.device}`, {
                                action: 'abort_selftest',
                                device: d.device,
                              })
                            }
                            title="Laufenden Selbsttest abbrechen"
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded-md border border-rose-500/30 text-rose-500 hover:bg-rose-500/10 disabled:opacity-40"
                          >
                            <Square className="w-3 h-3" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
