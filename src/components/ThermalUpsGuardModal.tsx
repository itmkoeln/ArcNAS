import React, { useEffect, useMemo, useState } from 'react';
import {
  BatteryCharging,
  Download,
  Fan,
  RefreshCw,
  Save,
  ShieldAlert,
  Thermometer,
  X,
} from 'lucide-react';
import type { NasState } from '../types/nas';
import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import {
  FAN_CURVE_PRESETS,
  buildThermalUpsAuditReport,
  buildUpsGracefulShutdownScript,
  evaluateThermalUpsSnapshot,
  type FanCurvePoint,
  type FanCurveProfileId,
  type UpsShutdownPolicy,
} from '../utils/thermalUpsGuardEngine';
import { appendEvidenceRecord } from '../utils/evidenceVaultStore';
import {
  fetchLiveThermalUpsStatus,
  runLiveEvidenceVaultAction,
  runLiveThermalUpsAction,
  type LiveThermalUpsStatusResponse,
} from '../utils/liveHostClient';

export interface ThermalUpsGuardModalProps {
  open: boolean;
  onClose: () => void;
  state: NasState;
  connectionMode?: string;
  adminToken?: string | null;
  onNotify?: (message: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

export const ThermalUpsGuardModal: React.FC<ThermalUpsGuardModalProps> = ({
  open,
  onClose,
  state,
  connectionMode = 'simulation',
  adminToken = null,
  onNotify,
}) => {
  const [profile, setProfile] = useState<FanCurveProfileId>('balanced');
  const [points, setPoints] = useState<FanCurvePoint[]>(FAN_CURVE_PRESETS.balanced);
  const [upsPolicy, setUpsPolicy] = useState<UpsShutdownPolicy>({
    shutdownBatteryPct: state.upsNut?.shutdownBatteryPct ?? 25,
    shutdownRuntimeMin: 6,
    stopDockerBeforePoweroff: true,
    zfsSyncBeforePoweroff: true,
  });
  const [liveStatus, setLiveStatus] = useState<LiveThermalUpsStatusResponse | null>(null);
  const [liveBusy, setLiveBusy] = useState(false);

  const snapshot = useMemo(() => evaluateThermalUpsSnapshot(state, points), [state, points]);
  const shutdownScript = useMemo(() => buildUpsGracefulShutdownScript(upsPolicy), [upsPolicy]);

  const loadLive = async () => {
    if (connectionMode !== 'live-host') return;
    setLiveBusy(true);
    try {
      const res = await fetchLiveThermalUpsStatus(adminToken);
      if (res.ok) {
        setLiveStatus(res);
        if (res.fanCurve?.points?.length >= 2) {
          setPoints(res.fanCurve.points);
        }
        if (res.upsPolicy) {
          setUpsPolicy(res.upsPolicy);
        }
      }
    } catch {
      // local fallback
    } finally {
      setLiveBusy(false);
    }
  };

  useEffect(() => {
    if (open && connectionMode === 'live-host') {
      void loadLive();
    }
  }, [open, connectionMode]);

  if (!open) return null;

  const selectPreset = (preset: Exclude<FanCurveProfileId, 'custom'>) => {
    setProfile(preset);
    setPoints(FAN_CURVE_PRESETS[preset].map((p) => ({ ...p })));
  };

  const updatePointPwm = (index: number, pwmPct: number) => {
    setProfile('custom');
    setPoints((prev) =>
      prev.map((p, i) => (i === index ? { ...p, pwmPct: Math.max(20, Math.min(100, pwmPct)) } : p))
    );
  };

  const handleSaveCurve = async () => {
    if (connectionMode === 'live-host') {
      setLiveBusy(true);
      try {
        const res = await runLiveThermalUpsAction(adminToken, {
          action: 'apply_fan_curve',
          profile,
          points,
        });
        onNotify?.(String(res.message || `Lüfterkurve „${profile}“ angewendet.`), 'success');
      } catch (err) {
        onNotify?.(
          err instanceof Error ? err.message : 'Lüfterkurve erfordert Root-Kontext.',
          'warning'
        );
      } finally {
        setLiveBusy(false);
      }
    } else {
      onNotify?.(`PWM-Lüfterkurve „${profile}“ (Ziel-PWM ${snapshot.targetPwmPct}%) gespeichert.`, 'success');
    }
  };

  const handleSaveUps = async () => {
    if (connectionMode === 'live-host') {
      setLiveBusy(true);
      try {
        const res = await runLiveThermalUpsAction(adminToken, {
          action: 'save_ups_policy',
          ...upsPolicy,
        });
        onNotify?.(String(res.message || 'USV-Notabschaltungs-Richtlinie gespeichert.'), 'success');
      } catch (err) {
        onNotify?.(
          err instanceof Error ? err.message : 'USV-Richtlinie erfordert Root-Kontext.',
          'warning'
        );
      } finally {
        setLiveBusy(false);
      }
    } else {
      onNotify?.(
        `USV-Notabschaltung (< ${upsPolicy.shutdownBatteryPct}% / < ${upsPolicy.shutdownRuntimeMin} Min.) aktiviert.`,
        'success'
      );
    }
  };

  const handleExportAudit = async () => {
    const report = buildThermalUpsAuditReport(state.hostname, profile, points, upsPolicy, snapshot);
    appendEvidenceRecord({
      kind: 'thermal-ups',
      title: `Thermik, Lüfter & USV (${profile})`,
      hostname: state.hostname,
      filename: report.filename,
      summary: `Max. ${snapshot.maxDiskTempC}°C · PWM ${snapshot.targetPwmPct}% · USV <${upsPolicy.shutdownBatteryPct}%`,
      contentText: report.text,
      source: connectionMode === 'live-host' ? 'live-host' : 'local',
    });
    if (connectionMode === 'live-host') {
      try {
        await runLiveEvidenceVaultAction(adminToken, {
          action: 'record',
          kind: 'thermal-ups',
          title: `Thermik, Lüfter & USV (${profile})`,
          filename: report.filename,
          summary: `PWM ${snapshot.targetPwmPct}% · USV ${snapshot.upsBatteryPct}%`,
          contentText: report.text,
          sha256: report.sha256,
        });
      } catch {
        // local copy saved
      }
    }
    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
      const blob = new Blob([report.text], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = report.filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }
    onNotify?.(`SHA-256 Thermik/USV-Bericht (${report.filename}) im Nachweis-Tresor gesichert.`, 'success');
  };

  // SVG Fan Curve Geometry (20°C..80°C on X, 0..100% PWM on Y)
  const svgW = 360;
  const svgH = 140;
  const toX = (tempC: number) => 24 + ((Math.max(20, Math.min(80, tempC)) - 20) / 60) * (svgW - 44);
  const toY = (pwm: number) => svgH - 22 - (Math.max(0, Math.min(100, pwm)) / 100) * (svgH - 36);
  const polylinePts = points.map((p) => `${toX(p.tempC).toFixed(1)},${toY(p.pwmPct).toFixed(1)}`).join(' ');

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Thermik-, Lüfter- und USV-Notabschaltungs-Steuerung"
      onClick={onClose}
    >
      <div
        className="w-full max-w-6xl max-h-[92vh] bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.12] rounded-2xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/25 flex items-center justify-center shrink-0">
              <Thermometer className="w-5 h-5 text-amber-600 dark:text-amber-400" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white tracking-tight truncate">
                Thermik-, PWM-Lüfter- &amp; USV-Notabschaltungs-Steuerung
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                v{ARCTIS_CURRENT_VERSION} ({ARCTIS_CURRENT_CODENAME}) · {state.hostname} · Max. {snapshot.maxDiskTempC} °C · Ziel-PWM {snapshot.targetPwmPct}%
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {connectionMode === 'live-host' && (
              <button
                type="button"
                onClick={() => void loadLive()}
                disabled={liveBusy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${liveBusy ? 'animate-spin' : ''}`} />
                <span>Live-Sync</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleExportAudit()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#0067C0] hover:bg-[#0055A4] text-white whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>SHA-256 Audit</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Schließen"
              className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-white/[0.08]">
          {/* Left: Interactive PWM Fan Curve */}
          <div className="lg:col-span-6 p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Fan className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                <span>Interaktive PWM-Lüfterkurve</span>
              </div>
              <div className="flex items-center gap-1">
                {(['silent', 'balanced', 'performance'] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => selectPreset(p)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium capitalize ${
                      profile === p
                        ? 'bg-[#0067C0] text-white'
                        : 'bg-slate-100 dark:bg-white/[0.06] text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>

            <div className="p-3 rounded-xl bg-slate-950 border border-white/[0.08]">
              <svg viewBox={`0 0 ${svgW} ${svgH}`} className="w-full h-36" role="img" aria-label="PWM Lüfterkurve">
                <line x1="24" y1={svgH - 22} x2={svgW - 14} y2={svgH - 22} stroke="rgba(255,255,255,0.2)" />
                <line x1="24" y1="14" x2="24" y2={svgH - 22} stroke="rgba(255,255,255,0.2)" />
                <polyline
                  fill="none"
                  stroke="#4CC2FF"
                  strokeWidth="2.5"
                  points={polylinePts}
                />
                {points.map((pt) => (
                  <g key={`${pt.tempC}-${pt.pwmPct}`}>
                    <circle cx={toX(pt.tempC)} cy={toY(pt.pwmPct)} r="4.5" fill="#FFFFFF" stroke="#0067C0" strokeWidth="2" />
                    <text
                      x={toX(pt.tempC)}
                      y={toY(pt.pwmPct) - 8}
                      textAnchor="middle"
                      fill="#E2E8F0"
                      fontSize="9"
                      fontFamily="monospace"
                    >
                      {pt.pwmPct}%
                    </text>
                  </g>
                ))}
                {/* Live current temperature marker */}
                <circle
                  cx={toX(snapshot.maxDiskTempC)}
                  cy={toY(snapshot.targetPwmPct)}
                  r="5.5"
                  fill="#10B981"
                />
              </svg>
              <div className="mt-1 flex items-center justify-between text-[11px] font-mono text-slate-400">
                <span>Aktuell: {snapshot.maxDiskTempC} °C ({snapshot.hottestDiskLabel})</span>
                <span className="text-emerald-400">Ziel-PWM: {snapshot.targetPwmPct}%</span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {points.map((pt, idx) => (
                <div
                  key={idx}
                  className="p-2.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02]"
                >
                  <div className="flex items-center justify-between text-xs font-mono">
                    <span className="text-slate-500">{pt.tempC} °C</span>
                    <strong className="text-slate-900 dark:text-white">{pt.pwmPct}% PWM</strong>
                  </div>
                  <input
                    type="range"
                    min={20}
                    max={100}
                    value={pt.pwmPct}
                    onChange={(e) => updatePointPwm(idx, Number(e.target.value))}
                    className="w-full mt-1.5 accent-[#0067C0]"
                  />
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={() => void handleSaveCurve()}
              disabled={liveBusy}
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-[#0067C0] hover:bg-[#0055A4] text-white"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Lüfterkurve aktivieren</span>
            </button>
          </div>

          {/* Right: UPS Emergency Shutdown Guard */}
          <div className="lg:col-span-6 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                <BatteryCharging className="w-4 h-4 text-emerald-500" />
                <span>USV-Notabschaltungs-Guard (NUT)</span>
              </div>
              <span className="text-xs font-mono text-emerald-600 dark:text-emerald-400">
                {snapshot.upsStatus} · {snapshot.upsBatteryPct}% ({snapshot.upsRuntimeMin} Min.)
              </span>
            </div>

            <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02] space-y-3">
              <div className="grid grid-cols-2 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="text-slate-600 dark:text-slate-300 font-medium">
                    Akku-Schwelle ({upsPolicy.shutdownBatteryPct}%)
                  </span>
                  <input
                    type="range"
                    min={10}
                    max={60}
                    value={upsPolicy.shutdownBatteryPct}
                    onChange={(e) =>
                      setUpsPolicy((p) => ({ ...p, shutdownBatteryPct: Number(e.target.value) }))
                    }
                    className="w-full accent-[#0067C0]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-600 dark:text-slate-300 font-medium">
                    Restlaufzeit ({upsPolicy.shutdownRuntimeMin} Min.)
                  </span>
                  <input
                    type="range"
                    min={2}
                    max={30}
                    value={upsPolicy.shutdownRuntimeMin}
                    onChange={(e) =>
                      setUpsPolicy((p) => ({ ...p, shutdownRuntimeMin: Number(e.target.value) }))
                    }
                    className="w-full accent-[#0067C0]"
                  />
                </label>
              </div>

              <div className="space-y-2 pt-1 text-xs">
                <label className="flex items-center gap-2 text-slate-700 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={upsPolicy.stopDockerBeforePoweroff}
                    onChange={(e) =>
                      setUpsPolicy((p) => ({ ...p, stopDockerBeforePoweroff: e.target.checked }))
                    }
                  />
                  <span>Alle Docker-Container vor Shutdown sauber stoppen</span>
                </label>
                <label className="flex items-center gap-2 text-slate-700 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={upsPolicy.zfsSyncBeforePoweroff}
                    onChange={(e) =>
                      setUpsPolicy((p) => ({ ...p, zfsSyncBeforePoweroff: e.target.checked }))
                    }
                  />
                  <span>ZFS-Transaktionsgruppen (zpool sync) vor Stromverlust flushen</span>
                </label>
              </div>

              <button
                type="button"
                onClick={() => void handleSaveUps()}
                disabled={liveBusy}
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-slate-900 dark:bg-white text-white dark:text-black"
              >
                <ShieldAlert className="w-3.5 h-3.5" />
                <span>USV-Notabschaltungs-Richtlinie speichern</span>
              </button>
            </div>

            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Generiertes Notabschaltungs-Skript (NUT SHUTDOWNCMD)
              </div>
              <pre className="p-3 rounded-xl bg-slate-950 text-slate-200 font-mono text-[11px] overflow-x-auto border border-white/[0.08]">
                {shutdownScript}
              </pre>
              {liveStatus && (
                <div className="text-[11px] font-mono text-slate-500">
                  lm-sensors: {liveStatus.sensorsAvailable ? 'aktiv' : '—'} · NUT upsc: {liveStatus.nutAvailable ? 'aktiv' : '—'}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
