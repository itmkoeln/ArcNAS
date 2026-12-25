import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Check,
  Download,
  FlaskConical,
  Play,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { NasState } from '../types/nas';
import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import {
  buildBackupDrillAuditReport,
  buildDrillCliCommand,
  buildInitialBackupDrills,
  simulateBackupRestoreDrill,
  type BackupDrillEngine,
  type BackupDrillRecord,
} from '../utils/backupRestoreDrillEngine';
import { appendEvidenceRecord } from '../utils/evidenceVaultStore';
import {
  fetchLiveBackupDrillStatus,
  runLiveBackupDrillAction,
  runLiveEvidenceVaultAction,
  type LiveBackupDrillStatusResponse,
} from '../utils/liveHostClient';

export interface BackupRestoreDrillModalProps {
  open: boolean;
  onClose: () => void;
  state: NasState;
  connectionMode?: string;
  adminToken?: string | null;
  onNotify?: (message: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

export const BackupRestoreDrillModal: React.FC<BackupRestoreDrillModalProps> = ({
  open,
  onClose,
  state,
  connectionMode = 'simulation',
  adminToken = null,
  onNotify,
}) => {
  const [drills, setDrills] = useState<BackupDrillRecord[]>(() => buildInitialBackupDrills(state));
  const [engine, setEngine] = useState<BackupDrillEngine>('zfs-clone');
  const [sourceLabel, setSourceLabel] = useState(`${state.pools[0]?.name || 'tank'}/finanzen@latest`);
  const [liveStatus, setLiveStatus] = useState<LiveBackupDrillStatusResponse | null>(null);
  const [liveBusy, setLiveBusy] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const loadLive = async () => {
    if (connectionMode !== 'live-host') return;
    setLiveBusy(true);
    try {
      const res = await fetchLiveBackupDrillStatus(adminToken);
      if (res.ok) setLiveStatus(res);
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

  const avgRto = drills.length
    ? Math.round(drills.reduce((sum, d) => sum + d.rtoSeconds, 0) / drills.length)
    : 0;

  const handleRunDrill = async () => {
    const newDrill = simulateBackupRestoreDrill(state.hostname, engine, sourceLabel);
    setDrills((prev) => [newDrill, ...prev]);
    if (connectionMode === 'live-host') {
      setLiveBusy(true);
      try {
        const res = await runLiveBackupDrillAction(adminToken, {
          action: 'run_drill',
          engine,
          sourceLabel,
        });
        onNotify?.(String(res.message || 'Restore-Drill bestanden & Sandbox bereinigt.'), 'success');
      } catch (err) {
        onNotify?.(
          err instanceof Error ? err.message : 'Live-Drill erfordert Root-Kontext.',
          'warning'
        );
      } finally {
        setLiveBusy(false);
      }
    } else {
      onNotify?.(
        `Restore-Drill (${engine}) mit ${newDrill.filesVerified} geprüften Dateien bestanden (RTO ${newDrill.rtoSeconds}s).`,
        'success'
      );
    }
  };

  const handleExportAudit = async () => {
    const report = buildBackupDrillAuditReport(drills, state.hostname);
    appendEvidenceRecord({
      kind: 'backup-drill',
      title: `Backup-Restore-Drill Nachweis (${drills.length} Läufe)`,
      hostname: state.hostname,
      filename: report.filename,
      summary: `${drills.filter((d) => d.passed).length}/${drills.length} bestanden · Ø RTO ${avgRto}s`,
      contentText: report.text,
      source: connectionMode === 'live-host' ? 'live-host' : 'local',
    });
    if (connectionMode === 'live-host') {
      try {
        await runLiveEvidenceVaultAction(adminToken, {
          action: 'record',
          kind: 'backup-drill',
          title: `Backup-Restore-Drill Nachweis (${drills.length} Läufe)`,
          filename: report.filename,
          summary: `${drills.length} Drills verifiziert`,
          contentText: report.text,
          sha256: report.sha256,
        });
      } catch {
        // stored locally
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
    onNotify?.(`SHA-256 Restore-Drill-Bericht (${report.filename}) im Nachweis-Tresor gesichert.`, 'success');
  };

  const previewCmd = buildDrillCliCommand(engine, sourceLabel);

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Automatisierter Backup-Restore-Drill mit Prüfsummen-Test"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl max-h-[92vh] bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.12] rounded-2xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-center shrink-0">
              <FlaskConical className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white tracking-tight truncate">
                Automatisierter Backup-Restore-Drill &amp; Prüfsummen-Test
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                v{ARCTIS_CURRENT_VERSION} ({ARCTIS_CURRENT_CODENAME}) · {state.hostname} · Ø RTO {avgRto} Sek. · Sandbox-Auto-Cleanup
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

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Trigger Panel */}
          <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                {(['zfs-clone', 'borg', 'restic'] as const).map((eng) => (
                  <button
                    key={eng}
                    type="button"
                    onClick={() => setEngine(eng)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-mono font-medium transition-colors ${
                      engine === eng
                        ? 'bg-[#0067C0] text-white'
                        : 'bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {eng}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => void handleRunDrill()}
                disabled={liveBusy}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                <Play className="w-3.5 h-3.5" />
                <span>Restore-Drill jetzt starten</span>
              </button>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={sourceLabel}
                onChange={(e) => setSourceLabel(e.target.value)}
                placeholder="Snapshot oder Backup-Repository"
                className="flex-1 px-3 py-2 rounded-lg text-xs font-mono bg-white dark:bg-black border border-slate-300 dark:border-white/[0.15] text-slate-900 dark:text-white"
              />
              <button
                type="button"
                onClick={() => {
                  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
                    navigator.clipboard.writeText(previewCmd).catch(() => undefined);
                  }
                  setCopiedId('preview');
                  window.setTimeout(() => setCopiedId(null), 1600);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200"
              >
                {copiedId === 'preview' ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                <span>CLI kopieren</span>
              </button>
            </div>

            <pre className="p-3 rounded-lg bg-slate-950 text-emerald-300 font-mono text-[11px] overflow-x-auto">
              {previewCmd}
            </pre>
            {liveStatus && (
              <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                Host-Binaries: ZFS={liveStatus.zfsAvailable ? 'OK' : '—'} · Borg={liveStatus.borgAvailable ? 'OK' : '—'} · Restic={liveStatus.resticAvailable ? 'OK' : '—'}
              </div>
            )}
          </div>

          {/* Drill History */}
          <div className="space-y-2.5">
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Verifizierte Restore-Drills ({drills.length})
            </div>
            {drills.map((d) => (
              <div
                key={d.id}
                className="p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-white/[0.02] flex flex-wrap items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                    <span className="font-mono truncate">{d.sourceLabel}</span>
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/[0.08] text-slate-600 dark:text-slate-300">
                      {d.engine}
                    </span>
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    {d.executedAt} · {d.filesVerified} Dateien ({d.bytesVerifiedMb} MiB) · RTO {d.rtoSeconds}s · SHA-256: {d.checksumSha256.slice(0, 18)}…
                  </div>
                </div>
                <div className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                  <ShieldCheck className="w-4 h-4" />
                  <span>{d.sandboxCleaned ? 'Sandbox bereinigt' : 'Aktiv'}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
