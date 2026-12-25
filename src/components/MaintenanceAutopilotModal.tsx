import React, { useEffect, useMemo, useState } from 'react';
import { CalendarClock, ShieldCheck, Wrench, X, Moon, CheckCircle2 } from 'lucide-react';
import { NasState } from '../types/nas';
import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import {
  AutopilotPolicy,
  DEFAULT_AUTOPILOT_POLICY,
  buildAutopilotTimeline,
  buildMaintenanceAutopilotEvidenceReport,
  generateAutopilotSystemdBundle,
} from '../utils/maintenanceAutopilotEngine';
import {
  fetchLiveMaintenanceAutopilotStatus,
  runLiveMaintenanceAutopilotAction,
} from '../utils/liveHostClient';
import { appendEvidenceRecord } from '../utils/evidenceVaultStore';

interface MaintenanceAutopilotModalProps {
  open: boolean;
  onClose: () => void;
  nasState: NasState;
  connectionMode: 'demo' | 'live-host';
  adminToken: string | null;
  onNotify?: (msg: string) => void;
}

export const MaintenanceAutopilotModal: React.FC<MaintenanceAutopilotModalProps> = ({
  open,
  onClose,
  nasState,
  connectionMode,
  adminToken,
  onNotify,
}) => {
  const [policy, setPolicy] = useState<AutopilotPolicy>(DEFAULT_AUTOPILOT_POLICY);
  const [busy, setBusy] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!open || connectionMode !== 'live-host' || !adminToken) return;
    let active = true;
    fetchLiveMaintenanceAutopilotStatus(adminToken)
      .then((res) => {
        if (active && res?.ok && res.policy) setPolicy(res.policy);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [open, connectionMode, adminToken]);

  const timeline = useMemo(() => buildAutopilotTimeline(policy), [policy]);
  const systemdUnit = useMemo(() => generateAutopilotSystemdBundle(policy), [policy]);

  if (!open) return null;

  const handleSavePolicy = async () => {
    setBusy('save');
    try {
      if (connectionMode === 'live-host' && adminToken) {
        const res = await runLiveMaintenanceAutopilotAction(adminToken, {
          action: 'save_autopilot_policy',
          ...policy,
        });
        setFeedback(String(res?.message || 'Autopilot-Richtlinie gespeichert.'));
      } else {
        setFeedback(`Wartungs-Autopilot (Ruhezeit ${policy.quietStart}–${policy.quietEnd}) übernommen.`);
      }
      onNotify?.(`Wartungs-Autopilot (${policy.quietStart}–${policy.quietEnd}) aktualisiert.`);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Speichern fehlgeschlagen.');
    } finally {
      setBusy(null);
    }
  };

  const handleSimulateSelfHeal = async () => {
    setBusy('heal');
    try {
      const report = buildMaintenanceAutopilotEvidenceReport(nasState.hostname, policy, timeline);
      if (connectionMode === 'live-host' && adminToken) {
        const res = await runLiveMaintenanceAutopilotAction(adminToken, { action: 'simulate_self_heal' });
        setFeedback(String(res?.message || 'Selbstheilungs-Prüfung abgeschlossen.'));
      } else {
        setFeedback('Selbstheilungs-Trockenlauf bestanden: 0 Pacman-Locks, alle Kerndienste stabil.');
      }
      appendEvidenceRecord({
        kind: 'maintenance-autopilot',
        title: `Wartungs-Autopilot (${policy.quietStart}–${policy.quietEnd})`,
        hostname: nasState.hostname,
        actor: connectionMode === 'live-host' ? 'admin@live-host' : 'admin@demo',
        filename: report.filename,
        summary: `Ruhezeit ${policy.quietStart}–${policy.quietEnd} · I/O-Schutz ${policy.blockDuringActiveIo ? 'aktiv' : 'aus'}`,
        contentText: report.text,
        source: connectionMode === 'live-host' ? 'live-host' : 'local',
      });
      onNotify?.('Wartungs-Autopilot & Selbstheilung im Nachweis-Tresor protokolliert.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Prüfung fehlgeschlagen.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Wartungs- und Selbstheilungs-Autopilot"
    >
      <div className="w-full max-w-5xl max-h-[90vh] flex flex-col bg-white dark:bg-[#050507] border border-slate-200 dark:border-white/[0.14] rounded-2xl overflow-hidden shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#08080A]">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#111114] flex items-center justify-center">
              <CalendarClock className="w-4.5 h-4.5 text-slate-900 dark:text-white" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Wartungs- &amp; Selbstheilungs-Autopilot mit Ruhezeiten
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                v{ARCTIS_CURRENT_VERSION} ({ARCTIS_CURRENT_CODENAME}) · Scrubs, SMART, Backup-Verify &amp; Auto-Heal
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleSimulateSelfHeal}
              disabled={busy === 'heal'}
              className="px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/[0.14] text-slate-900 dark:text-white hover:bg-slate-100 dark:hover:bg-white/[0.08] whitespace-nowrap inline-flex items-center gap-1.5"
            >
              <Wrench className="w-3.5 h-3.5" />
              {busy === 'heal' ? 'Prüfe...' : 'Selbstheilung testen'}
            </button>
            <button
              type="button"
              onClick={handleSavePolicy}
              disabled={busy === 'save'}
              className="px-3.5 py-2 rounded-lg text-xs font-medium bg-slate-900 dark:bg-white text-white dark:text-black hover:opacity-90 whitespace-nowrap inline-flex items-center gap-1.5"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              {busy === 'save' ? 'Speichere...' : 'Richtlinie sichern'}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Schließen"
              className="p-2 rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-600 dark:text-slate-300"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 grid grid-cols-1 lg:grid-cols-2 gap-5 bg-white dark:bg-[#000000]">
          <div className="space-y-4">
            <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#08080A] space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                  <Moon className="w-3.5 h-3.5" /> Ruhezeiten &amp; I/O-Schutz
                </span>
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={policy.enabled}
                    onChange={(e) => setPolicy({ ...policy, enabled: e.target.checked })}
                  />
                  Autopilot aktiv
                </label>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Ruhezeit Beginn</label>
                  <input
                    type="time"
                    value={policy.quietStart}
                    onChange={(e) => setPolicy({ ...policy, quietStart: e.target.value })}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0E0E12] text-xs font-mono tabular-nums text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Ruhezeit Ende</label>
                  <input
                    type="time"
                    value={policy.quietEnd}
                    onChange={(e) => setPolicy({ ...policy, quietEnd: e.target.value })}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0E0E12] text-xs font-mono tabular-nums text-slate-900 dark:text-white"
                  />
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={policy.blockDuringActiveIo}
                  onChange={(e) => setPolicy({ ...policy, blockDuringActiveIo: e.target.checked })}
                />
                Keine Scrubs oder Neustarts bei aktivem SMB-/KVM-Verkehr
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={policy.autoHealLocksAndUnits}
                  onChange={(e) => setPolicy({ ...policy, autoHealLocksAndUnits: e.target.checked })}
                />
                Sichere Selbstheilung (db.lck, DNS, hängende Units) aktivieren
              </label>
            </div>

            <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#08080A]">
              <div className="text-xs font-semibold text-slate-900 dark:text-white mb-2">
                Systemd-Timer Artefakt (/etc/systemd/system/arctis-autopilot.timer)
              </div>
              <pre className="p-3 rounded-lg bg-slate-900 text-slate-100 text-[11px] font-mono overflow-x-auto">
                {systemdUnit}
              </pre>
            </div>
          </div>

          <div className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Geplante Wartungs-Timeline
            </h3>
            {timeline.map((job) => (
              <div
                key={job.id}
                className="p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#08080A] flex items-start justify-between gap-3"
              >
                <div>
                  <div className="text-xs font-semibold text-slate-900 dark:text-white">{job.title}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{job.scheduleLabel}</div>
                  <div className="text-[11px] font-mono text-slate-700 dark:text-slate-300 mt-1">{job.nextWindow}</div>
                </div>
                <span className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1 shrink-0">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {job.guardStatus === 'ready' ? 'Bereit' : job.guardStatus === 'deferred-quiet' ? 'Ruhezeit' : 'I/O-Schutz'}
                </span>
              </div>
            ))}

            {feedback && (
              <div className="p-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-xs text-emerald-700 dark:text-emerald-300">
                {feedback}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
