import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  HardDrive,
  RefreshCw,
  Terminal,
  Thermometer,
} from 'lucide-react';
import {
  fetchLiveThermalMatrixStatus,
  runLiveThermalMatrixAction,
  type LiveConnectionMode,
  type LiveThermalMatrixStatusResponse,
} from '../../utils/liveHostClient';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface LiveThermalMatrixPanelProps {
  connectionMode?: LiveConnectionMode;
  authToken?: string | null;
  theme?: 'dark' | 'light';
  showRawSmartInspector?: boolean;
  onRequireAuth?: () => void;
  onNotify?: (msg: string) => void;
  initialViewMode?: DualViewMode;
}

function useResolvedDark(theme?: 'dark' | 'light'): boolean {
  const [domDark, setDomDark] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.documentElement.classList.contains('dark') : true
  );
  useEffect(() => {
    if (theme || typeof document === 'undefined') return;
    const sync = () => setDomDark(document.documentElement.classList.contains('dark'));
    sync();
    const obs = new MutationObserver(sync);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, [theme]);
  return theme ? theme === 'dark' : domDark;
}

function formatGiB(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '—';
  const tb = bytes / 1024 ** 4;
  if (tb >= 1) return `${tb.toFixed(2)} TiB`;
  return `${(bytes / 1024 ** 3).toFixed(0)} GiB`;
}

export const LiveThermalMatrixPanel: React.FC<LiveThermalMatrixPanelProps> = ({
  connectionMode = 'preview',
  authToken = null,
  theme,
  showRawSmartInspector = true,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const [viewMode, setViewMode] = useState<DualViewMode>(initialViewMode);
  const isDark = useResolvedDark(theme);
  const isLive = connectionMode === 'live-host';
  const [data, setData] = useState<LiveThermalMatrixStatusResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedDevice, setSelectedDevice] = useState<string>('');
  const [rawSmartOutput, setRawSmartOutput] = useState<string>('');
  const [rawLoading, setRawLoading] = useState(false);

  const loadStatus = useCallback(async () => {
    if (!isLive) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetchLiveThermalMatrixStatus(authToken);
      setData(res);
      if (res.drives.length > 0 && !selectedDevice) {
        setSelectedDevice(res.drives[0].device);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg === 'AUTH_REQUIRED' && onRequireAuth) onRequireAuth();
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [isLive, authToken, selectedDevice, onRequireAuth]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const loadRawSmart = async (device: string) => {
    if (!isLive || !device) return;
    setSelectedDevice(device);
    setRawLoading(true);
    setError(null);
    try {
      const res = await runLiveThermalMatrixAction(authToken, { action: 'raw_smart', device });
      setRawSmartOutput(res.output || 'Keine smartctl-Ausgabe erhalten.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg === 'AUTH_REQUIRED' && onRequireAuth) onRequireAuth();
      setError(msg);
    } finally {
      setRawLoading(false);
    }
  };

  const cardCls = isDark
    ? 'bg-[#0A0A0A] border border-white/[0.08] text-zinc-100'
    : 'bg-white border border-slate-200 text-slate-900 shadow-xs';
  const subCardCls = isDark
    ? 'bg-[#050505] border border-white/[0.07]'
    : 'bg-slate-50 border border-slate-200';
  const mutedCls = isDark ? 'text-zinc-400' : 'text-slate-500';

  const maxTempThreshold = data?.thresholds?.maxTempC ?? 55;
  const temps = (data?.drives || []).map((d) => d.tempC).filter((t): t is number => typeof t === 'number');
  const peakDriveTemp = temps.length > 0 ? Math.max(...temps) : null;
  const hotCount = temps.filter((t) => t >= maxTempThreshold).length;

  const studioBanner = (
    <DualViewStudioBanner
      title="Live Thermal-Matrix & smartctl Inspektor Studio"
      subtitle="Echte /sys/class/hwmon Chipsatz-Sensoren, NVMe-/HDD-Temperaturmatrix und unveränderte smartctl -a Rohdaten."
      versionTag="v3.9.0 Glacia Pandiono"
      mode={viewMode}
      onModeChange={setViewMode}
      onNotify={onNotify}
      reportFilename="arctisos-thermal-matrix-report.txt"
      buildReportText={() =>
        [
          `ArctisOS v3.9.0 Glacia Pandiono — Thermal-Matrix & hwmon Bericht`,
          `Modus: ${isLive ? 'Arch-Host Live' : 'Vorschau'} · Laufwerke: ${data?.drives.length ?? 0}`,
          `Max. Laufwerkstemperatur: ${peakDriveTemp !== null ? `${peakDriveTemp} °C` : 'k. A.'} · Schwelle: ${maxTempThreshold} °C`,
          `hwmon-Sensoren: ${data?.hwmonTemps.length ?? 0} · Über Schwelle: ${hotCount}`,
        ].join('\n')
      }
      kpis={[
        { label: 'Laufwerks-Sensoren', value: `${data?.drives.length ?? 0}`, sublabel: 'NVMe / SATA / SAS' },
        {
          label: 'Spitzentemperatur',
          value: peakDriveTemp !== null ? `${peakDriveTemp} °C` : 'Bereit',
          sublabel: `Schwelle ${maxTempThreshold} °C`,
          tone: peakDriveTemp !== null && peakDriveTemp >= maxTempThreshold ? 'warn' : 'ok',
        },
        { label: 'Über Schwelle', value: `${hotCount}`, tone: hotCount > 0 ? 'crit' : 'ok' },
        { label: 'hwmon-Kanäle', value: `${data?.hwmonTemps.length ?? 0}`, sublabel: '/sys/class/hwmon' },
      ]}
      templates={[
        {
          id: 'tm-refresh-hwmon',
          title: 'Alle hwmon- & SMART-Sensoren abrufen',
          description: 'Liest aktuelle Chipsatz-, CPU- und Laufwerkstemperaturen frisch vom Host.',
          actionLabel: 'Sensoren lesen',
          onApply: () => {
            if (isLive) void loadStatus();
            else onNotify?.('Sensoren-Abruf im Live-Host-Betrieb aktiv.');
          },
        },
        {
          id: 'tm-raw-smart',
          title: 'smartctl -a Rohdaten des ersten Laufwerks',
          description: 'Ruft die vollständige Kernel-/Controller-Ausgabe ohne Kürzung ab.',
          actionLabel: 'Rohdaten laden',
          onApply: () => {
            if (isLive && selectedDevice) void loadRawSmart(selectedDevice);
            else onNotify?.('Wähle auf dem Live-Host ein Laufwerk für smartctl -a.');
          },
        },
        {
          id: 'tm-expert-cli',
          title: 'Experten-Sensorprüfung öffnen',
          description: 'Wechselt in die Arch-CLI-Ansicht für sensors -u und smartctl-Direktdiagnose.',
          actionLabel: 'Expertenmodus',
          onApply: () => {
            setViewMode('expert');
          },
        },
      ]}
      expertChecks={[
        {
          id: 'tm-sensors',
          title: 'Alle lm_sensors / hwmon-Kanäle auslesen',
          command: 'sensors -u | head -n 45',
          description: 'Zeigt ungerundete Rohwerte inkl. kritischer Grenzwerte für CPU, VRM und Chipsatz.',
        },
        {
          id: 'tm-smartctl',
          title: 'Vollständiges smartctl -a Protokoll',
          command: `smartctl -a ${selectedDevice || '/dev/nvme0n1'}`,
          description: 'Liefert komplette SMART-Attribute, NVMe-Log-Pages und Selbsttest-Historie.',
        },
        {
          id: 'tm-hwmon-sysfs',
          title: 'Sysfs hwmon-Gerätenamen prüfen',
          command: 'for d in /sys/class/hwmon/hwmon*; do echo "$d: $(cat $d/name)"; done',
          description: 'Ordnet Kernel-hwmon-Indizes exakt den physischen Sensor-Treibern zu (k10temp, coretemp, nvme).',
        },
      ]}
    />
  );

  if (!isLive) {
    return (
      <div className="space-y-4">
        {studioBanner}
        <div className={`${cardCls} rounded-lg p-5`}>
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Thermometer className="w-4 h-4 text-sky-400" />
              <h3 className="text-sm font-semibold tracking-tight">Live NVMe/Disk Thermal-Matrix &amp; smartctl Rohdaten</h3>
            </div>
            <span className={`text-[11px] font-mono ${mutedCls}`}>Nur im Arch-Host Live-Betrieb aktiv</span>
          </div>
          <p className={`mt-2 text-xs ${mutedCls}`}>
            Auf einem echten Arch-Linux-Host liest dieses Modul ohne simulierte Lastwerte direkt <code className="font-mono">/sys/class/hwmon</code> und <code className="font-mono">smartctl -a</code>.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {studioBanner}
      <section className={`${cardCls} rounded-lg p-5 space-y-5`}>
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] pb-3.5">
        <div>
          <div className="flex items-center gap-2">
            <Thermometer className="w-4 h-4 text-sky-400" />
            <h3 className="text-sm font-semibold tracking-tight">Live Thermal-Matrix & smartctl -a Inspektor</h3>
          </div>
          <p className={`text-xs mt-1 ${mutedCls}`}>
            Echte Hardware-Sensoren aus <span className="font-mono">/sys/class/hwmon</span> und Live-Laufwerkstemperaturen via <span className="font-mono">smartctl</span> (keine simulierte Last).
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadStatus()}
          disabled={loading}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium transition-colors ${
            isDark
              ? 'bg-white/[0.06] hover:bg-white/[0.12] text-zinc-100 border border-white/[0.1]'
              : 'bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300'
          }`}
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Sensoren aktualisieren
        </button>
      </header>

      {error && (
        <div className="flex items-center gap-2 px-3 py-2 rounded border border-red-500/30 bg-red-500/10 text-xs text-red-400">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className={`${subCardCls} rounded p-3`}>
          <div className={`text-[11px] uppercase tracking-wider ${mutedCls}`}>Erkannte Laufwerke</div>
          <div className="mt-1 text-lg font-mono tabular-nums font-semibold">{data?.drives.length ?? 0}</div>
        </div>
        <div className={`${subCardCls} rounded p-3`}>
          <div className={`text-[11px] uppercase tracking-wider ${mutedCls}`}>Max. Disk-Temperatur</div>
          <div className={`mt-1 text-lg font-mono tabular-nums font-semibold ${
            peakDriveTemp !== null && peakDriveTemp >= maxTempThreshold ? 'text-amber-400' : 'text-emerald-400'
          }`}>
            {peakDriveTemp !== null ? `${peakDriveTemp} °C` : '—'}
          </div>
        </div>
        <div className={`${subCardCls} rounded p-3`}>
          <div className={`text-[11px] uppercase tracking-wider ${mutedCls}`}>Über Schwelle ({maxTempThreshold} °C)</div>
          <div className={`mt-1 text-lg font-mono tabular-nums font-semibold ${hotCount > 0 ? 'text-red-400' : ''}`}>
            {hotCount}
          </div>
        </div>
        <div className={`${subCardCls} rounded p-3`}>
          <div className={`text-[11px] uppercase tracking-wider ${mutedCls}`}>hwmon-Sensoren</div>
          <div className="mt-1 text-lg font-mono tabular-nums font-semibold">{data?.hwmonTemps.length ?? 0}</div>
        </div>
      </div>

      {/* Live Drive Thermal Matrix */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-semibold uppercase tracking-wider flex items-center gap-1.5">
            <HardDrive className="w-3.5 h-3.5 text-sky-400" />
            Laufwerks-Temperaturmatrix (NVMe / SATA / SAS)
          </h4>
          <span className={`text-[11px] font-mono tabular-nums ${mutedCls}`}>
            Stand: {data?.checkedAt ? new Date(data.checkedAt).toLocaleTimeString('de-DE') : '—'}
          </span>
        </div>

        {!data || data.drives.length === 0 ? (
          <div className={`${subCardCls} rounded p-4 text-xs ${mutedCls}`}>
            {loading ? 'Lese SMART- & NVMe-Sensoren vom Arch-Host…' : 'Keine physischen Blockgeräte mit Temperaturtelemetrie gefunden.'}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {data.drives.map((drive) => {
              const temp = drive.tempC;
              const ratio = temp !== null ? Math.min(100, Math.max(0, ((temp - 20) / 55) * 100)) : 0;
              const barColor =
                temp === null
                  ? 'bg-zinc-600'
                  : temp >= maxTempThreshold + 10
                  ? 'bg-red-500'
                  : temp >= maxTempThreshold
                  ? 'bg-amber-400'
                  : 'bg-emerald-400';

              return (
                <div key={drive.device} className={`${subCardCls} rounded p-3.5 flex flex-col justify-between gap-3`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-mono text-xs font-semibold truncate">{drive.device}</div>
                      <div className={`text-[11px] truncate ${mutedCls}`}>{drive.model || 'Unbekanntes Modell'}</div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-mono tabular-nums text-base font-semibold">
                        {temp !== null ? `${temp} °C` : '—'}
                      </div>
                      <div className={`text-[10px] font-mono uppercase ${mutedCls}`}>
                        {drive.transport || (drive.rotational ? 'HDD' : 'SSD')} · {formatGiB(drive.sizeBytes)}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className={`h-1.5 w-full rounded-sm overflow-hidden ${isDark ? 'bg-white/[0.06]' : 'bg-slate-200'}`}>
                      <div className={`h-full ${barColor} transition-all`} style={{ width: `${ratio}%` }} />
                    </div>
                    <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
                      <span className={drive.health === 'PASSED' ? 'text-emerald-400' : 'text-amber-400'}>
                        SMART: {drive.health}
                      </span>
                      <span className={mutedCls}>
                        Wear: {drive.wearPct !== null ? `${drive.wearPct}%` : '—'} · POH: {drive.powerOnHours ?? '—'}h
                      </span>
                    </div>
                  </div>

                  {showRawSmartInspector && (
                    <button
                      type="button"
                      onClick={() => void loadRawSmart(drive.device)}
                      className={`w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded text-[11px] font-medium transition-colors ${
                        selectedDevice === drive.device && rawSmartOutput
                          ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                          : isDark
                          ? 'bg-white/[0.04] hover:bg-white/[0.09] text-zinc-200 border border-white/[0.08]'
                          : 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-300'
                      }`}
                    >
                      <Terminal className="w-3 h-3" />
                      smartctl -a live auslesen
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Host hwmon sensors */}
      {data && data.hwmonTemps.length > 0 && (
        <div className="space-y-2.5">
          <h4 className="text-xs font-semibold uppercase tracking-wider flex items-center gap-1.5">
            <Activity className="w-3.5 h-3.5 text-sky-400" />
            System- & Chipsatz-Sensoren (/sys/class/hwmon)
          </h4>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
            {data.hwmonTemps.map((s) => (
              <div key={s.id} className={`${subCardCls} rounded px-3 py-2 flex items-center justify-between gap-2`}>
                <div className="min-w-0">
                  <div className="text-xs font-medium truncate">{s.label}</div>
                  <div className={`text-[10px] font-mono truncate ${mutedCls}`}>{s.chip}</div>
                </div>
                <div className="text-right shrink-0 font-mono tabular-nums">
                  <div className={`text-sm font-semibold ${s.critC && s.tempC >= s.critC - 10 ? 'text-red-400' : ''}`}>
                    {s.tempC.toFixed(1)} °C
                  </div>
                  {s.critC !== null && (
                    <div className={`text-[10px] ${mutedCls}`}>Crit {s.critC.toFixed(0)}°</div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Live smartctl -a Raw Output */}
      {showRawSmartInspector && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-semibold uppercase tracking-wider flex items-center gap-1.5">
              <Terminal className="w-3.5 h-3.5 text-sky-400" />
              Echte smartctl -a Rohausgabe {selectedDevice ? `(${selectedDevice})` : ''}
            </h4>
            {selectedDevice && (
              <button
                type="button"
                disabled={rawLoading}
                onClick={() => void loadRawSmart(selectedDevice)}
                className={`text-[11px] px-2.5 py-1 rounded font-mono ${
                  isDark
                    ? 'bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 border border-white/[0.08]'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300'
                }`}
              >
                {rawLoading ? 'Lese smartctl -a…' : `Neu abrufen: smartctl -a ${selectedDevice}`}
              </button>
            )}
          </div>
          <pre
            className={`rounded p-3.5 text-[11px] font-mono overflow-x-auto max-h-80 whitespace-pre leading-relaxed ${
              isDark
                ? 'bg-black border border-white/[0.08] text-zinc-200'
                : 'bg-slate-950 border border-slate-300 text-slate-100'
            }`}
          >
            {rawLoading
              ? `Führe smartctl -a ${selectedDevice} auf dem Host aus…`
              : rawSmartOutput || 'Wähle oben ein Laufwerk aus, um die echte smartctl -a Ausgabe vom Kernel/Controller abzurufen.'}
          </pre>
        </div>
      )}
    </section>
    </div>
  );
};
