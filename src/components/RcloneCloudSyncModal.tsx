import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CloudUpload,
  Copy,
  FileCheck2,
  Lock,
  Play,
  Plus,
  RefreshCw,
  X,
} from 'lucide-react';
import type { NasState } from '../types/nas';
import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import { appendEvidenceRecord } from '../utils/evidenceVaultStore';
import {
  fetchLiveRcloneCloudStatus,
  runLiveEvidenceVaultAction,
  runLiveRcloneCloudAction,
} from '../utils/liveHostClient';
import {
  buildRcloneCloudEvidenceReport,
  DEFAULT_RCLONE_CLOUD_JOBS,
  generateRcloneConfAndTimer,
  type RcloneProviderId,
  type RcloneSyncJobDraft,
} from '../utils/rcloneCloudSyncEngine';

interface RcloneCloudSyncModalProps {
  open: boolean;
  onClose: () => void;
  nasState: NasState;
  connectionMode: 'demo' | 'live-host';
  adminToken: string | null;
  onNotify?: (message: string) => void;
}

const PROVIDER_LABELS: Record<RcloneProviderId, string> = {
  's3-hetzner': 'Hetzner Object Storage (S3)',
  's3-backblaze': 'Backblaze B2 (S3)',
  's3-wasabi': 'Wasabi Hot Cloud (S3)',
  's3-aws': 'Amazon S3 (Glacier/Standard)',
  'webdav-nextcloud': 'Nextcloud / StorageBox (WebDAV)',
  'sftp-offsite': 'Offsite-NAS (SFTP)',
};

export const RcloneCloudSyncModal: React.FC<RcloneCloudSyncModalProps> = ({
  open,
  onClose,
  nasState,
  connectionMode,
  adminToken,
  onNotify,
}) => {
  const [jobs, setJobs] = useState<RcloneSyncJobDraft[]>(DEFAULT_RCLONE_CLOUD_JOBS);
  const [selectedJobId, setSelectedJobId] = useState<string>(DEFAULT_RCLONE_CLOUD_JOBS[0].id);
  const [newName, setNewName] = useState('Offsite Buchhaltung S3 Crypt');
  const [newProvider, setNewProvider] = useState<RcloneProviderId>('s3-hetzner');
  const [newSourcePath, setNewSourcePath] = useState('/tank/buchhaltung');
  const [newRemoteTarget, setNewRemoteTarget] = useState('hetzner-crypt:arctis-offsite/buchhaltung');
  const [newCrypt, setNewCrypt] = useState(true);
  const [newBwDay, setNewBwDay] = useState(25);
  const [newBwNight, setNewBwNight] = useState(250);
  const [newSchedule, setNewSchedule] = useState('02:30 täglich');
  const [rcloneVersion, setRcloneVersion] = useState('rclone v1.68 (Arch Linux)');
  const [runs, setRuns] = useState<
    Array<{ id: string; jobId: string; mode: string; filesChecked: number; bytesDeltaMb: number; executedAtIso: string }>
  >([]);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const selectedJob = useMemo(
    () => jobs.find((j) => j.id === selectedJobId) || jobs[0],
    [jobs, selectedJobId]
  );

  const rcloneSnippet = useMemo(
    () => (selectedJob ? generateRcloneConfAndTimer(selectedJob) : ''),
    [selectedJob]
  );

  const evidence = useMemo(
    () => buildRcloneCloudEvidenceReport(nasState.hostname, jobs),
    [nasState.hostname, jobs]
  );

  useEffect(() => {
    if (!open || connectionMode !== 'live-host' || !adminToken) return;
    let cancelled = false;
    setBusy(true);
    fetchLiveRcloneCloudStatus(adminToken)
      .then((res) => {
        if (cancelled) return;
        setRcloneVersion(res.rcloneVersion || 'nicht installiert');
        setRuns(Array.isArray(res.runs) ? res.runs : []);
        if (Array.isArray(res.jobs) && res.jobs.length > 0) {
          const mapped: RcloneSyncJobDraft[] = res.jobs.map((j) => ({
            id: j.id,
            name: j.name,
            provider: (j.provider in PROVIDER_LABELS ? j.provider : 's3-hetzner') as RcloneProviderId,
            sourcePath: j.sourcePath,
            remoteTarget: j.remoteTarget,
            cryptEnabled: j.cryptEnabled,
            bwLimitDayMbps: j.bwLimitDayMbps,
            bwLimitNightMbps: j.bwLimitNightMbps,
            scheduleCron: j.scheduleCron,
            retentionDays: 90,
          }));
          setJobs(mapped);
          setSelectedJobId(mapped[0].id);
        }
      })
      .catch(() => {
        // Keep defaults
      })
      .finally(() => {
        if (!cancelled) setBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, connectionMode, adminToken]);

  if (!open) return null;

  const handleSaveJob = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setFeedback(null);
    if (!newName.trim() || !newSourcePath.startsWith('/') || newSourcePath.includes('..') || !newRemoteTarget.trim()) {
      setErrorMsg('Gültiger Job-Name, absoluter Quellpfad (ohne ..) und Remote-Ziel erforderlich.');
      return;
    }
    const draft: RcloneSyncJobDraft = {
      id: `rcl-${Date.now().toString(36)}`,
      name: newName.trim(),
      provider: newProvider,
      sourcePath: newSourcePath.trim(),
      remoteTarget: newRemoteTarget.trim(),
      cryptEnabled: newCrypt,
      bwLimitDayMbps: newBwDay,
      bwLimitNightMbps: newBwNight,
      scheduleCron: newSchedule.trim() || '02:30 täglich',
      retentionDays: 90,
    };
    if (connectionMode === 'live-host' && adminToken) {
      setBusy(true);
      try {
        const res = await runLiveRcloneCloudAction(adminToken, {
          action: 'save_sync_job',
          ...draft,
        });
        setJobs((prev) => [draft, ...prev.filter((j) => j.name !== draft.name)]);
        setSelectedJobId(draft.id);
        const msg = String(res.message || `Cloud-Sync-Job „${draft.name}“ gespeichert.`);
        setFeedback(msg);
        onNotify?.(msg);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Sync-Job konnte nicht gespeichert werden.');
      } finally {
        setBusy(false);
      }
    } else {
      setJobs((prev) => [draft, ...prev.filter((j) => j.name !== draft.name)]);
      setSelectedJobId(draft.id);
      const msg = `Cloud-Sync-Job „${draft.name}“ (${draft.cryptEnabled ? 'Zero-Knowledge Crypt' : 'Standard'}, ${draft.bwLimitDayMbps}/${draft.bwLimitNightMbps} Mbit/s) angelegt.`;
      setFeedback(msg);
      onNotify?.(msg);
    }
  };

  const handleDryRun = async (jobId: string) => {
    setErrorMsg(null);
    setFeedback(null);
    if (connectionMode === 'live-host' && adminToken) {
      setBusy(true);
      try {
        const res = await runLiveRcloneCloudAction(adminToken, {
          action: 'run_dry_sync',
          jobId,
        });
        const refreshed = await fetchLiveRcloneCloudStatus(adminToken);
        setRuns(refreshed.runs || []);
        const msg = String(res.message || 'Rclone Dry-Run abgeschlossen.');
        setFeedback(msg);
        onNotify?.(msg);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Rclone Dry-Run fehlgeschlagen.');
      } finally {
        setBusy(false);
      }
    } else {
      const run = {
        id: `run-${Date.now().toString(36)}`,
        jobId,
        mode: 'dry-run',
        filesChecked: 1420,
        bytesDeltaMb: 384,
        executedAtIso: new Date().toISOString(),
      };
      setRuns((prev) => [run, ...prev].slice(0, 12));
      const msg = `Rclone Dry-Run für ${jobId} abgeschlossen (1.420 Dateien geprüft · 384 MB Delta · Crypt verifiziert).`;
      setFeedback(msg);
      onNotify?.(msg);
    }
  };

  const handleArchiveVault = async () => {
    const filename = `rclone-cloud-sync-${nasState.hostname}.txt`;
    appendEvidenceRecord({
      kind: 'rclone-cloud',
      title: `Rclone & S3 Multi-Cloud-Sync Nachweis (${nasState.hostname})`,
      hostname: nasState.hostname,
      actor: 'admin',
      filename,
      summary: `${jobs.length} Sync-Jobs · ${jobs.filter((j) => j.cryptEnabled).length} Zero-Knowledge Crypt`,
      contentText: evidence.text,
      source: connectionMode === 'live-host' ? 'live-host' : 'local',
    });
    if (connectionMode === 'live-host' && adminToken) {
      try {
        await runLiveEvidenceVaultAction(adminToken, {
          action: 'record',
          kind: 'rclone-cloud',
          title: `Rclone & S3 Multi-Cloud-Sync Nachweis (${nasState.hostname})`,
          hostname: nasState.hostname,
          filename,
          summary: `${jobs.length} Sync-Jobs`,
          contentText: evidence.text,
          sha256: evidence.sha256,
        });
      } catch {
        // Local archive already saved
      }
    }
    const msg = `Multi-Cloud-Sync-Nachweis (${evidence.sha256.slice(0, 12)}…) archiviert.`;
    setFeedback(msg);
    onNotify?.(msg);
  };

  const handleCopyConfig = async () => {
    try {
      await navigator.clipboard.writeText(rcloneSnippet);
      setFeedback('Rclone-Konfiguration & Bandbreiten-Zeitplan kopiert.');
    } catch {
      setFeedback('Konfiguration bereit zur Übernahme.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Rclone- und S3-Multi-Cloud-Sync-Studio"
    >
      <div className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-white/[0.1] bg-[#0A0A0A] text-slate-100 shadow-2xl">
        <div className="flex items-center justify-between gap-4 border-b border-white/[0.08] px-6 py-4">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-white">
              Rclone- &amp; S3-Multi-Cloud-Sync-Studio
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              <span>ArctisOS v{ARCTIS_CURRENT_VERSION} ({ARCTIS_CURRENT_CODENAME})</span>
              <span aria-hidden="true"> · </span>
              <span>Zero-Knowledge Crypt (env_auth), Tag/Nacht-Bandbreiten-Zeitplan &amp; Dry-Run · {rcloneVersion}</span>
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleArchiveVault()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#141414] px-3 py-2 text-xs font-medium text-slate-200 hover:bg-[#1C1C1C] whitespace-nowrap shrink-0"
            >
              <FileCheck2 className="h-3.5 w-3.5" />
              SHA-256 archivieren
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Dialog schließen"
              className="rounded-lg border border-white/[0.1] p-2 text-slate-400 hover:bg-[#161616] hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex flex-1 flex-col gap-5 overflow-y-auto p-6">
          <form onSubmit={handleSaveJob} className="grid grid-cols-1 gap-3 border-b border-white/[0.08] pb-5 md:grid-cols-12">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Job-Bezeichnung"
              className="rounded-lg border border-white/[0.12] bg-[#050505] px-3 py-2 text-xs text-white md:col-span-4"
            />
            <select
              value={newProvider}
              onChange={(e) => setNewProvider(e.target.value as RcloneProviderId)}
              className="rounded-lg border border-white/[0.12] bg-[#050505] px-3 py-2 text-xs text-white md:col-span-4"
            >
              {(Object.keys(PROVIDER_LABELS) as RcloneProviderId[]).map((key) => (
                <option key={key} value={key}>
                  {PROVIDER_LABELS[key]}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={newSchedule}
              onChange={(e) => setNewSchedule(e.target.value)}
              placeholder="02:30 täglich"
              className="rounded-lg border border-white/[0.12] bg-[#050505] px-3 py-2 font-mono text-xs text-white md:col-span-4"
            />
            <input
              type="text"
              value={newSourcePath}
              onChange={(e) => setNewSourcePath(e.target.value)}
              placeholder="/tank/freigabe"
              className="rounded-lg border border-white/[0.12] bg-[#050505] px-3 py-2 font-mono text-xs text-white md:col-span-4"
            />
            <input
              type="text"
              value={newRemoteTarget}
              onChange={(e) => setNewRemoteTarget(e.target.value)}
              placeholder="hetzner-crypt:bucket/pfad"
              className="rounded-lg border border-white/[0.12] bg-[#050505] px-3 py-2 font-mono text-xs text-white md:col-span-4"
            />
            <div className="flex items-center gap-2 md:col-span-4">
              <input
                type="number"
                min={1}
                max={10000}
                value={newBwDay}
                onChange={(e) => setNewBwDay(Number(e.target.value))}
                title="Tag-Limit Mbit/s"
                className="w-20 rounded-lg border border-white/[0.12] bg-[#050505] px-2.5 py-2 font-mono text-xs tabular-nums text-white"
              />
              <span className="text-[11px] text-slate-400">/</span>
              <input
                type="number"
                min={1}
                max={10000}
                value={newBwNight}
                onChange={(e) => setNewBwNight(Number(e.target.value))}
                title="Nacht-Limit Mbit/s"
                className="w-20 rounded-lg border border-white/[0.12] bg-[#050505] px-2.5 py-2 font-mono text-xs tabular-nums text-white"
              />
              <button
                type="submit"
                disabled={busy}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#0078D4] px-3 py-2 text-xs font-semibold text-white hover:bg-[#0067C0] disabled:opacity-50 whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                Job anlegen
              </button>
            </div>
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-300 md:col-span-12">
              <input
                type="checkbox"
                checked={newCrypt}
                onChange={(e) => setNewCrypt(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-700 bg-black"
              />
              <Lock className="h-3.5 w-3.5 text-emerald-400" />
              Zero-Knowledge Client-Verschlüsselung (rclone crypt + Dateinamen-Verschlüsselung, Schlüssel nur via EnvironmentFile)
            </label>
          </form>

          {errorMsg && (
            <div className="flex items-center gap-2 rounded-lg border border-rose-800/70 bg-rose-950/40 px-3 py-2 text-xs text-rose-200">
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
              <span>{errorMsg}</span>
            </div>
          )}
          {feedback && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-800/70 bg-emerald-950/40 px-3 py-2 text-xs text-emerald-200">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
              <span>{feedback}</span>
            </div>
          )}

          <div className="overflow-x-auto rounded-lg border border-white/[0.08]">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-white/[0.08] bg-[#111111] text-slate-400">
                <tr>
                  <th className="px-3 py-2.5 font-medium">Sync-Job</th>
                  <th className="px-3 py-2.5 font-medium">Quelle → Ziel</th>
                  <th className="px-3 py-2.5 font-medium">Tag / Nacht</th>
                  <th className="px-3 py-2.5 font-medium">Verschlüsselung</th>
                  <th className="px-3 py-2.5 text-right font-medium">Aktion</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.07]">
                {jobs.map((job) => (
                  <tr
                    key={job.id}
                    onClick={() => setSelectedJobId(job.id)}
                    className={`cursor-pointer transition-colors ${
                      selectedJob?.id === job.id ? 'bg-white/[0.05]' : 'hover:bg-white/[0.03]'
                    }`}
                  >
                    <td className="px-3 py-2.5">
                      <div className="font-medium text-white">{job.name}</div>
                      <div className="font-mono text-[11px] text-slate-400">{job.scheduleCron}</div>
                    </td>
                    <td className="px-3 py-2.5 font-mono text-[11px] text-slate-300">
                      {job.sourcePath} → {job.remoteTarget}
                    </td>
                    <td className="px-3 py-2.5 font-mono tabular-nums text-slate-200">
                      {job.bwLimitDayMbps} / {job.bwLimitNightMbps} Mbit/s
                    </td>
                    <td className="px-3 py-2.5 font-medium text-emerald-400">
                      {job.cryptEnabled ? 'Zero-Knowledge Crypt' : 'Standard TLS'}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={(ev) => {
                          ev.stopPropagation();
                          void handleDryRun(job.id);
                        }}
                        className="inline-flex items-center gap-1 rounded-md border border-white/[0.14] bg-[#141414] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#1E1E1E]"
                      >
                        {busy ? <RefreshCw className="h-3 w-3 animate-spin" /> : <Play className="h-3 w-3" />}
                        Dry-Run
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300">
                  <CloudUpload className="h-3.5 w-3.5 text-sky-400" />
                  Gehärtete rclone.conf &amp; Zeitplan ({selectedJob?.name})
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopyConfig()}
                  className="inline-flex items-center gap-1 text-xs text-sky-400 hover:text-sky-300"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Kopieren
                </button>
              </div>
              <pre className="max-h-48 overflow-auto rounded-lg border border-white/[0.08] bg-black p-3 font-mono text-xs text-slate-200">
                {rcloneSnippet}
              </pre>
            </div>

            <div className="flex flex-col gap-2">
              <span className="text-xs font-medium text-slate-300">Letzte Dry-Run- &amp; Sync-Prüfläufe</span>
              {runs.length === 0 ? (
                <div className="rounded-lg border border-white/[0.08] bg-[#050505] p-4 text-xs text-slate-400">
                  Starte „Dry-Run“ bei einem Job, um Dateianzahl, Delta und Crypt-Verbindung ohne Datenänderung zu testen.
                </div>
              ) : (
                <div className="divide-y divide-white/[0.07] rounded-lg border border-white/[0.08] bg-[#050505] text-xs">
                  {runs.slice(0, 5).map((r) => (
                    <div key={r.id} className="flex items-center justify-between px-3 py-2.5">
                      <span className="font-mono text-slate-200">
                        {r.jobId} · {r.mode}
                      </span>
                      <span className="font-mono tabular-nums text-emerald-400">
                        {r.filesChecked} Dateien · {r.bytesDeltaMb} MB
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
