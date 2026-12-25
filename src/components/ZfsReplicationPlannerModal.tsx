import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  Check,
  Copy,
  Download,
  Play,
  Plus,
  RefreshCw,
  Server,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { NasState } from '../types/nas';
import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import {
  buildInitialReplicationJobs,
  buildReplicationSystemdTimer,
  buildSyncoidCommand,
  buildZfsReplicationAuditReport,
  summarizeReplicationJobs,
  type ReplicationPlanJob,
} from '../utils/zfsReplicationEngine';
import { appendEvidenceRecord } from '../utils/evidenceVaultStore';
import {
  fetchLiveZfsReplicationStatus,
  runLiveEvidenceVaultAction,
  runLiveZfsReplicationAction,
  type LiveZfsReplicationStatusResponse,
} from '../utils/liveHostClient';

export interface ZfsReplicationPlannerModalProps {
  open: boolean;
  onClose: () => void;
  state: NasState;
  connectionMode?: string;
  adminToken?: string | null;
  onNotify?: (message: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

export const ZfsReplicationPlannerModal: React.FC<ZfsReplicationPlannerModalProps> = ({
  open,
  onClose,
  state,
  connectionMode = 'simulation',
  adminToken = null,
  onNotify,
}) => {
  const [jobs, setJobs] = useState<ReplicationPlanJob[]>(() => buildInitialReplicationJobs(state));
  const [selectedId, setSelectedId] = useState<string>('');
  const [liveStatus, setLiveStatus] = useState<LiveZfsReplicationStatusResponse | null>(null);
  const [liveBusy, setLiveBusy] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [newName, setNewName] = useState('');
  const [newSource, setNewSource] = useState(`${state.pools[0]?.name || 'tank'}/backup`);
  const [newTargetHost, setNewTargetHost] = useState('offsite-nas.wg');
  const [newTargetDs, setNewTargetDs] = useState('offsite/arctis-backup');
  const [newBw, setNewBw] = useState(300);
  const [newSchedule, setNewSchedule] = useState('Stündlich (RPO 60 Min.)');

  const summary = useMemo(() => summarizeReplicationJobs(jobs), [jobs]);
  const selectedJob = useMemo(
    () => jobs.find((j) => j.id === selectedId) || jobs[0] || null,
    [jobs, selectedId]
  );

  const loadLive = async () => {
    if (connectionMode !== 'live-host') return;
    setLiveBusy(true);
    try {
      const res = await fetchLiveZfsReplicationStatus(adminToken);
      if (res.ok) setLiveStatus(res);
    } catch {
      // fallback to local planner jobs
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

  const copyText = (text: string, id: string, label: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).catch(() => undefined);
    }
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1800);
    onNotify?.(`${label} kopiert.`, 'info');
  };

  const handleAddJob = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanSource = newSource.trim();
    const cleanHost = newTargetHost.trim();
    const cleanTargetDs = newTargetDs.trim();
    if (!cleanSource || !cleanHost || !cleanTargetDs) return;
    const jobName = newName.trim() || `Sync ${cleanSource}`;
    const cmd = buildSyncoidCommand({
      sourceDataset: cleanSource,
      sshUser: 'zfs-sync',
      targetHost: cleanHost,
      targetDataset: cleanTargetDs,
      sshPort: 22,
      bandwidthMbps: newBw,
      compression: 'zstd-fast',
      useMbuffer: true,
      useBookmarks: true,
    });
    const newJob: ReplicationPlanJob = {
      id: `repl-${Date.now().toString(36)}`,
      name: jobName,
      sourceDataset: cleanSource,
      targetHost: cleanHost,
      targetDataset: cleanTargetDs,
      sshUser: 'zfs-sync',
      sshPort: 22,
      bandwidthMbps: newBw,
      compression: 'zstd-fast',
      useMbuffer: true,
      useBookmarks: true,
      schedule: newSchedule,
      rpoMinutes: /15/i.test(newSchedule) ? 15 : /stünd/i.test(newSchedule) ? 60 : 240,
      lastStatus: 'Synchron',
      transferredGb: 0,
      syncoidCommand: cmd,
      systemdTimerUnit: buildReplicationSystemdTimer(jobName, newSchedule),
    };
    setJobs((prev) => [newJob, ...prev]);
    setSelectedId(newJob.id);
    setNewName('');
    if (connectionMode === 'live-host') {
      setLiveBusy(true);
      try {
        const res = await runLiveZfsReplicationAction(adminToken, {
          action: 'save_job',
          sourceDataset: cleanSource,
          targetSpec: `zfs-sync@${cleanHost}:${cleanTargetDs}`,
          bandwidthMbps: newBw,
          schedule: newSchedule,
        });
        onNotify?.(String(res.message || `Replikations-Job „${jobName}“ gespeichert.`), 'success');
      } catch (err) {
        onNotify?.(
          err instanceof Error ? err.message : 'Speichern erfordert Root-Kontext.',
          'warning'
        );
      } finally {
        setLiveBusy(false);
      }
    } else {
      onNotify?.(`Replikations-Job „${jobName}“ hinzugefügt.`, 'success');
    }
  };

  const handleTriggerSync = async (job: ReplicationPlanJob) => {
    if (connectionMode === 'live-host') {
      setLiveBusy(true);
      try {
        const res = await runLiveZfsReplicationAction(adminToken, {
          action: 'trigger_sync',
          sourceDataset: job.sourceDataset,
          targetSpec: `${job.sshUser}@${job.targetHost}:${job.targetDataset}`,
        });
        onNotify?.(String(res.message || `Sync für ${job.sourceDataset} gestartet.`), 'success');
      } catch (err) {
        onNotify?.(
          err instanceof Error ? err.message : 'Live-Replikation erfordert Root-Kontext.',
          'warning'
        );
      } finally {
        setLiveBusy(false);
      }
    } else {
      setJobs((prev) =>
        prev.map((j) =>
          j.id === job.id
            ? { ...j, lastStatus: 'Synchron', transferredGb: Number((j.transferredGb + 4.2).toFixed(1)) }
            : j
        )
      );
      onNotify?.(`Inkrementeller Syncoid-Lauf für ${job.sourceDataset} erfolgreich abgeschlossen.`, 'success');
    }
  };

  const handleExportAudit = async () => {
    const report = buildZfsReplicationAuditReport(jobs, state.hostname);
    appendEvidenceRecord({
      kind: 'zfs-replication',
      title: `ZFS-Replikations-Plan (${jobs.length} Jobs)`,
      hostname: state.hostname,
      filename: report.filename,
      summary: `${summary.activeJobsCount} aktiv · ${summary.totalTransferredGb} GiB · Max. RPO ${summary.maxRpoMinutes} Min.`,
      contentText: report.text,
      source: connectionMode === 'live-host' ? 'live-host' : 'local',
    });
    if (connectionMode === 'live-host') {
      try {
        await runLiveEvidenceVaultAction(adminToken, {
          action: 'record',
          kind: 'zfs-replication',
          title: `ZFS-Replikations-Plan (${jobs.length} Jobs)`,
          filename: report.filename,
          summary: `${summary.activeJobsCount} aktiv · ${summary.totalTransferredGb} GiB`,
          contentText: report.text,
          sha256: report.sha256,
        });
      } catch {
        // already stored locally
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
    onNotify?.(`SHA-256 Replikations-Bericht (${report.filename}) im Nachweis-Tresor gesichert.`, 'success');
  };

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="ZFS-Replikations- und Offsite-Sync-Planer"
      onClick={onClose}
    >
      <div
        className="w-full max-w-6xl max-h-[92vh] bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.12] rounded-2xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#0067C0]/10 dark:bg-[#4CC2FF]/10 border border-[#0067C0]/25 dark:border-[#4CC2FF]/25 flex items-center justify-center shrink-0">
              <ArrowRightLeft className="w-5 h-5 text-[#0067C0] dark:text-[#4CC2FF]" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white tracking-tight truncate">
                ZFS-Replikations- &amp; Offsite-Sync-Planer (SSH / Syncoid)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                v{ARCTIS_CURRENT_VERSION} ({ARCTIS_CURRENT_CODENAME}) · {state.hostname} ·{' '}
                {summary.activeJobsCount}/{jobs.length} aktive Sync-Jobs · Max. RPO {summary.maxRpoMinutes} Min.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {connectionMode === 'live-host' && (
              <button
                type="button"
                onClick={() => void loadLive()}
                disabled={liveBusy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.05] whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${liveBusy ? 'animate-spin' : ''}`} />
                <span>Live-Sync</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleExportAudit()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#0067C0] hover:bg-[#0055A4] dark:bg-[#0078D4] dark:hover:bg-[#1084E0] text-white whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>SHA-256 Audit</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Schließen"
              className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="px-6 py-3 border-b border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02] flex flex-wrap items-center justify-between gap-3 text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300">
          <div className="flex flex-wrap items-center gap-5">
            <span>Aktive Jobs: <strong className="text-slate-900 dark:text-white">{summary.activeJobsCount}</strong></span>
            <span>Transferiert: <strong className="text-emerald-600 dark:text-emerald-400">{summary.totalTransferredGb} GiB</strong></span>
            <span>Syncoid / SSH: <strong>{liveStatus ? (liveStatus.syncoidAvailable ? 'Bereit' : 'Installierbar') : 'Konfiguriert'}</strong></span>
          </div>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Inkrementell mit ZFS-Bookmarks &amp; mbuffer-Bandbreitenlimit
          </span>
        </div>

        <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-white/[0.08]">
          {/* Left: Jobs + New Job Form */}
          <div className="lg:col-span-6 p-5 space-y-4">
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Replikations-Topologie (Lokal → Offsite)
            </div>
            <div className="space-y-2.5">
              {jobs.map((job) => {
                const active = selectedJob?.id === job.id;
                return (
                  <div
                    key={job.id}
                    onClick={() => setSelectedId(job.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') setSelectedId(job.id);
                    }}
                    className={`p-3.5 rounded-xl border transition-colors cursor-pointer ${
                      active
                        ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/[0.05] dark:bg-[#4CC2FF]/[0.06]'
                        : 'border-slate-200 dark:border-white/[0.08] hover:bg-slate-50 dark:hover:bg-white/[0.03]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <Server className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />
                        <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                          {job.name}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleTriggerSync(job);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium bg-slate-900 dark:bg-white text-white dark:text-black hover:opacity-90 shrink-0"
                      >
                        <Play className="w-3 h-3" />
                        <span>Sync starten</span>
                      </button>
                    </div>
                    <div className="mt-2 font-mono text-[11px] text-slate-600 dark:text-slate-300 truncate">
                      {job.sourceDataset} → {job.sshUser}@{job.targetHost}:{job.targetDataset}
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      <span>{job.schedule} · {job.compression} · {job.bandwidthMbps} Mbit/s</span>
                      <span className="text-emerald-600 dark:text-emerald-400">{job.lastStatus}</span>
                    </div>
                  </div>
                );
              })}
            </div>

            <form
              onSubmit={(e) => void handleAddJob(e)}
              className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/60 dark:bg-white/[0.02] space-y-3"
            >
              <div className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Plus className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                <span>Neuen Offsite-Syncoid-Job anlegen</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Job-Name (z. B. Medien-Offsite)"
                  className="px-3 py-1.5 rounded-lg text-xs bg-white dark:bg-black border border-slate-300 dark:border-white/[0.15] text-slate-900 dark:text-white"
                />
                <input
                  type="text"
                  value={newSource}
                  onChange={(e) => setNewSource(e.target.value)}
                  placeholder="Quell-Dataset (tank/daten)"
                  className="px-3 py-1.5 rounded-lg text-xs font-mono bg-white dark:bg-black border border-slate-300 dark:border-white/[0.15] text-slate-900 dark:text-white"
                />
                <input
                  type="text"
                  value={newTargetHost}
                  onChange={(e) => setNewTargetHost(e.target.value)}
                  placeholder="Ziel-Host (offsite.wg)"
                  className="px-3 py-1.5 rounded-lg text-xs font-mono bg-white dark:bg-black border border-slate-300 dark:border-white/[0.15] text-slate-900 dark:text-white"
                />
                <input
                  type="text"
                  value={newTargetDs}
                  onChange={(e) => setNewTargetDs(e.target.value)}
                  placeholder="Ziel-Dataset (backup/daten)"
                  className="px-3 py-1.5 rounded-lg text-xs font-mono bg-white dark:bg-black border border-slate-300 dark:border-white/[0.15] text-slate-900 dark:text-white"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                  <label className="font-mono">Limit: {newBw} Mbit/s</label>
                  <input
                    type="range"
                    min={25}
                    max={2500}
                    step={25}
                    value={newBw}
                    onChange={(e) => setNewBw(Number(e.target.value))}
                    className="w-28 accent-[#0067C0]"
                  />
                  <select
                    value={newSchedule}
                    onChange={(e) => setNewSchedule(e.target.value)}
                    className="px-2 py-1 rounded-md text-xs bg-white dark:bg-black border border-slate-300 dark:border-white/[0.15]"
                  >
                    <option value="Alle 15 Min. (RPO 15 Min.)">Alle 15 Min.</option>
                    <option value="Stündlich (RPO 60 Min.)">Stündlich</option>
                    <option value="Alle 4 Stunden">Alle 4 Std.</option>
                    <option value="Täglich 02:30">Täglich 02:30</option>
                  </select>
                </div>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#0067C0] hover:bg-[#0055A4] text-white"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Job speichern</span>
                </button>
              </div>
            </form>
          </div>

          {/* Right: Syncoid CLI + systemd Timer Preview */}
          <div className="lg:col-span-6 p-5 space-y-4">
            {selectedJob && (
              <>
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-900 dark:text-white">
                      Syncoid / SSH Replikations-Befehl
                    </span>
                    <button
                      type="button"
                      onClick={() => copyText(selectedJob.syncoidCommand, 'cmd', 'Syncoid-Befehl')}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.05]"
                    >
                      {copiedId === 'cmd' ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                      <span>Kopieren</span>
                    </button>
                  </div>
                  <pre className="p-3 rounded-xl bg-slate-950 text-emerald-400 font-mono text-[11px] overflow-x-auto border border-white/[0.08]">
                    {selectedJob.syncoidCommand}
                  </pre>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-900 dark:text-white">
                      systemd Timer-Unit (Arch Linux)
                    </span>
                    <button
                      type="button"
                      onClick={() => copyText(selectedJob.systemdTimerUnit, 'timer', 'systemd-Timer')}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.05]"
                    >
                      {copiedId === 'timer' ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                      <span>Unit kopieren</span>
                    </button>
                  </div>
                  <pre className="p-3 rounded-xl bg-slate-950 text-slate-200 font-mono text-[11px] overflow-x-auto border border-white/[0.08]">
                    {selectedJob.systemdTimerUnit}
                  </pre>
                </div>

                <div className="p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02] flex items-start gap-2.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <div className="text-xs text-slate-600 dark:text-slate-300 space-y-1">
                    <div className="font-semibold text-slate-900 dark:text-white">
                      Arch-Paketvoraussetzung &amp; Zero-Trust-Transport
                    </div>
                    <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      {summary.syncoidInstallHint}
                    </p>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
