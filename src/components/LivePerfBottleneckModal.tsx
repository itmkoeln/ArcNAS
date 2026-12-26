import React, { useEffect, useMemo, useState } from 'react';
import { Gauge, ShieldCheck, Save, X, Activity } from 'lucide-react';
import { NasState } from '../types/nas';
import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import {
  DEFAULT_PERF_PROBES,
  DEFAULT_PERF_PROFILE,
  LivePerfProbe,
  LivePerfProfile,
  buildLivePerfEvidenceReport,
  evaluatePerfBottlenecks,
  generatePerfTuningScript,
} from '../utils/livePerfBottleneckEngine';
import {
  fetchLivePerfBottleneckStatus,
  runLivePerfBottleneckAction,
} from '../utils/liveHostClient';
import { appendEvidenceRecord } from '../utils/evidenceVaultStore';

interface LivePerfBottleneckModalProps {
  open: boolean;
  onClose: () => void;
  nasState: NasState;
  connectionMode: 'demo' | 'live-host';
  adminToken: string | null;
  onNotify?: (msg: string) => void;
}

export const LivePerfBottleneckModal: React.FC<LivePerfBottleneckModalProps> = ({
  open,
  onClose,
  nasState,
  connectionMode,
  adminToken,
  onNotify,
}) => {
  const [profile, setProfile] = useState<LivePerfProfile>(DEFAULT_PERF_PROFILE);
  const [probes, setProbes] = useState<LivePerfProbe[]>(DEFAULT_PERF_PROBES);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!open || connectionMode !== 'live-host' || !adminToken) return;
    let active = true;
    fetchLivePerfBottleneckStatus(adminToken)
      .then((res) => {
        if (!active || !res?.ok) return;
        if (res.profile) setProfile(res.profile);
        if (Array.isArray(res.probes) && res.probes.length > 0) setProbes(res.probes);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [open, connectionMode, adminToken]);

  const evaluation = useMemo(() => evaluatePerfBottlenecks(profile, probes), [profile, probes]);
  const tuningScript = useMemo(() => generatePerfTuningScript(profile), [profile]);

  if (!open) return null;

  const handleApplyProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (profile.mtu < 1500 || profile.mtu > 9000 || profile.containerMemGuardPct < 50 || profile.containerMemGuardPct > 95) {
      setFeedback('Ungültige Profilwerte: MTU muss zwischen 1500 und 9000 liegen, Container-RAM-Guard zwischen 50 % und 95 %.');
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      if (connectionMode === 'live-host' && adminToken) {
        const res = await runLivePerfBottleneckAction(adminToken, {
          action: 'apply_perf_profile',
          ...profile,
        });
        const msg = String(res.message || 'Performance- & Netzwerk-Profil gespeichert.');
        setFeedback(msg);
        onNotify?.(msg);
      } else {
        const msg = `Performance-Profil (MTU ${profile.mtu}, RAM-Guard ${profile.containerMemGuardPct} %) lokal übernommen.`;
        setFeedback(msg);
        onNotify?.(msg);
      }
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Profil konnte nicht gespeichert werden.');
    } finally {
      setBusy(false);
    }
  };

  const handleArchiveReport = async () => {
    const report = buildLivePerfEvidenceReport(nasState.hostname, profile, probes);
    appendEvidenceRecord({
      kind: 'live-perf-bottleneck',
      title: `Performance- & Netzwerk-Engpass-Diagnose (${nasState.hostname})`,
      hostname: nasState.hostname,
      actor: 'admin',
      filename: report.filename,
      summary: `Score ${evaluation.healthScore}/100 (${evaluation.statusLabel}) · MTU ${profile.mtu} · RAM-Guard ${profile.containerMemGuardPct}%`,
      contentText: report.text,
      source: connectionMode === 'live-host' ? 'live-host' : 'local',
    });
    if (connectionMode === 'live-host' && adminToken) {
      await runLivePerfBottleneckAction(adminToken, { action: 'perf_report' }).catch(() => {});
    }
    const msg = `Performance-Diagnose mit SHA-256 ${report.sha256.slice(0, 12)}… archiviert.`;
    setFeedback(msg);
    onNotify?.(msg);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Live-Performance- und Netzwerk-Engpass-Detektor"
    >
      <div className="w-full max-w-5xl max-h-[90vh] flex flex-col rounded-xl border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#000000] text-slate-900 dark:text-slate-100 overflow-hidden">
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-slate-200 dark:border-white/[0.1]">
          <div className="min-w-0">
            <h2 className="text-base font-semibold tracking-tight text-slate-900 dark:text-white truncate">
              Live-Performance- &amp; Netzwerk-Engpass-Detektor
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              ArctisOS NAS v{ARCTIS_CURRENT_VERSION} ({ARCTIS_CURRENT_CODENAME}) · {nasState.hostname} · 2.5/10GbE-Durchsatz, SMB3-Multichannel, ZFS-I/O &amp; RAM-Guard
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleArchiveReport}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.14] text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] whitespace-nowrap"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              SHA-256 Nachweis
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Schließen"
              className="p-2 min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {feedback && (
            <div className="px-4 py-2.5 rounded-lg border border-sky-500/30 bg-sky-500/10 text-xs text-sky-900 dark:text-sky-200">
              {feedback}
            </div>
          )}

          {/* KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/70 dark:bg-[#0A0A0D]">
              <div className="text-xs text-slate-500 dark:text-slate-400">Performance-Score</div>
              <div className="text-xl font-semibold font-mono tabular-nums mt-1 text-emerald-600 dark:text-emerald-400">
                {evaluation.healthScore} / 100
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{evaluation.statusLabel}</div>
            </div>
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/70 dark:bg-[#0A0A0D]">
              <div className="text-xs text-slate-500 dark:text-slate-400">Erkannte Engpässe</div>
              <div className="text-xl font-semibold font-mono tabular-nums mt-1 text-slate-900 dark:text-white">
                {evaluation.bottleneckCount}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Live-Messpunkte aktiv</div>
            </div>
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/70 dark:bg-[#0A0A0D]">
              <div className="text-xs text-slate-500 dark:text-slate-400">Netzwerk MTU</div>
              <div className="text-xl font-semibold font-mono tabular-nums mt-1 text-slate-900 dark:text-white">
                {profile.mtu} B
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                SMB3 Multichannel: {profile.smbMultichannel ? 'An' : 'Aus'}
              </div>
            </div>
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/70 dark:bg-[#0A0A0D]">
              <div className="text-xs text-slate-500 dark:text-slate-400">Container-RAM-Guard</div>
              <div className="text-xl font-semibold font-mono tabular-nums mt-1 text-slate-900 dark:text-white">
                {profile.containerMemGuardPct} %
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                ZFS Prefetch: {profile.zfsPrefetch ? 'An' : 'Aus'}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Probes */}
            <div className="p-4 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/50 dark:bg-[#08080B] space-y-3">
              <div className="flex items-center gap-2 text-sm font-medium">
                <Activity className="w-4 h-4 text-sky-500" />
                Live-Engpass-Sonden
              </div>
              <div className="space-y-2.5">
                {probes.map((probe) => (
                  <div
                    key={probe.id}
                    className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0D0D10]"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-900 dark:text-white">{probe.domain}</span>
                      <span className="font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                        {probe.valueLabel}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                      Zielwert: {probe.thresholdLabel} · {probe.hint}
                    </div>
                  </div>
                ))}
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-300 px-3 py-2 rounded-md border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0D0D10]">
                Empfehlung: {evaluation.topRecommendation}
              </div>
            </div>

            {/* Tuning Profile & Script */}
            <form onSubmit={handleApplyProfile} className="p-4 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/50 dark:bg-[#08080B] space-y-3.5 text-xs">
              <div className="flex items-center gap-2 text-sm font-medium">
                <Gauge className="w-4 h-4 text-sky-500" />
                Netzwerk- &amp; I/O-Tuning-Profil
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-slate-600 dark:text-slate-400">MTU-Größe (1500–9000)</span>
                  <input
                    type="number"
                    min={1500}
                    max={9000}
                    step={500}
                    value={profile.mtu}
                    onChange={(e) => setProfile((p) => ({ ...p, mtu: Number(e.target.value) || 1500 }))}
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D0D10] font-mono tabular-nums text-xs"
                  />
                </label>
                <label className="block">
                  <span className="text-slate-600 dark:text-slate-400">Container-RAM-Limit (%)</span>
                  <input
                    type="number"
                    min={50}
                    max={95}
                    value={profile.containerMemGuardPct}
                    onChange={(e) => setProfile((p) => ({ ...p, containerMemGuardPct: Number(e.target.value) || 80 }))}
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D0D10] font-mono tabular-nums text-xs"
                  />
                </label>
              </div>
              <div className="space-y-2">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={profile.smbMultichannel}
                    onChange={(e) => setProfile((p) => ({ ...p, smbMultichannel: e.target.checked }))}
                  />
                  <span>SMB3 Multichannel aktivieren (parallele TCP-Streams)</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={profile.zfsPrefetch}
                    onChange={(e) => setProfile((p) => ({ ...p, zfsPrefetch: e.target.checked }))}
                  />
                  <span>ZFS Sequential Prefetch für große Medien- &amp; Backup-Streams</span>
                </label>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[40px] px-4 py-2 rounded-lg bg-[#0067C0] dark:bg-[#0078D4] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 hover:opacity-95 disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                {busy ? 'Speichere Profil…' : 'Performance-Profil anwenden'}
              </button>
              <pre className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#030305] text-[11px] font-mono text-slate-800 dark:text-slate-200 overflow-x-auto whitespace-pre-wrap leading-relaxed">
                {tuningScript}
              </pre>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};
