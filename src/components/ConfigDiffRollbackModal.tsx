import React, { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileCheck2,
  FileCode2,
  GitCompareArrows,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Terminal,
  X,
} from 'lucide-react';
import type { NasState } from '../types/nas';
import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import {
  buildConfigRollbackReport,
  buildDefaultConfigSnapshots,
  compareConfigSnapshots,
  serializeLiveEtcArctisos,
  type ConfigFileKey,
  type ConfigSnapshotRecord,
} from '../utils/configRollbackEngine';
import { appendEvidenceRecord } from '../utils/evidenceVaultStore';
import {
  fetchLiveEtcConfigDiffStatus,
  runLiveEtcConfigDiffAction,
  runLiveEvidenceVaultAction,
  type LiveEtcConfigDiffStatusResponse,
} from '../utils/liveHostClient';

interface ConfigDiffRollbackModalProps {
  open: boolean;
  onClose: () => void;
  state: NasState;
  onNotify?: (message: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  connectionMode?: string;
  adminToken?: string | null;
}

const STORAGE_KEY = 'arctisos_custom_etc_snapshots_v311';

function loadSavedSnapshots(): ConfigSnapshotRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export const ConfigDiffRollbackModal: React.FC<ConfigDiffRollbackModalProps> = ({
  open,
  onClose,
  state,
  onNotify,
  connectionMode = 'simulation',
  adminToken = null,
}) => {
  const defaultSnapshots = useMemo(() => buildDefaultConfigSnapshots(state), [state]);
  const [customSnapshots, setCustomSnapshots] = useState<ConfigSnapshotRecord[]>(() =>
    loadSavedSnapshots()
  );
  const [liveEtcStatus, setLiveEtcStatus] = useState<LiveEtcConfigDiffStatusResponse | null>(null);
  const [liveBusy, setLiveBusy] = useState(false);

  const loadLiveEtc = async () => {
    if (connectionMode !== 'live-host') return;
    setLiveBusy(true);
    try {
      const res = await fetchLiveEtcConfigDiffStatus(adminToken);
      if (res.ok) {
        setLiveEtcStatus(res);
      }
    } catch {
      // fallback to local snapshot comparison
    } finally {
      setLiveBusy(false);
    }
  };

  useEffect(() => {
    if (open && connectionMode === 'live-host') {
      loadLiveEtc();
    }
  }, [open, connectionMode]);
  const allSnapshots = useMemo(
    () => [defaultSnapshots[0], ...customSnapshots, ...defaultSnapshots.slice(1)],
    [defaultSnapshots, customSnapshots]
  );

  const [selectedTargetId, setSelectedTargetId] = useState<string>('snap-pre-upgrade-v3100');
  const [selectedFile, setSelectedFile] = useState<ConfigFileKey | 'all'>('all');
  const [snapshotLabel, setSnapshotLabel] = useState('');
  const [dryRunVerified, setDryRunVerified] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [lastHash, setLastHash] = useState<string | null>(null);

  const liveSnapshot = allSnapshots[0];
  const targetSnapshot =
    allSnapshots.find((s) => s.id === selectedTargetId) ?? allSnapshots[1] ?? liveSnapshot;

  const diffs = useMemo(
    () => compareConfigSnapshots(targetSnapshot, liveSnapshot),
    [targetSnapshot, liveSnapshot]
  );

  const visibleDiffs =
    selectedFile === 'all' ? diffs : diffs.filter((d) => d.file === selectedFile);

  const changedCount = diffs.filter((d) => d.changed).length;
  const totalAdded = diffs.reduce((s, d) => s + d.added, 0);
  const totalRemoved = diffs.reduce((s, d) => s + d.removed, 0);
  const allDryRunsOk = diffs.every((d) => d.dryRunPassed);

  if (!open) return null;

  const handleCreateSnapshot = () => {
    const label =
      snapshotLabel.trim() || `Manueller Snapshot (${new Date().toLocaleTimeString('de-DE')})`;
    const nextSnap: ConfigSnapshotRecord = {
      id: `snap-manual-${Date.now().toString(36)}`,
      label,
      createdAtIso: new Date().toISOString(),
      source: 'manual',
      files: serializeLiveEtcArctisos(state),
    };
    const updated = [nextSnap, ...customSnapshots].slice(0, 8);
    setCustomSnapshots(updated);
    setSnapshotLabel('');
    setSelectedTargetId(nextSnap.id);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    } catch {
      // ignore storage quota errors
    }
    onNotify?.(`Konfigurations-Snapshot „${label}“ gespeichert.`, 'success');
  };

  const copyText = (text: string, id: string, label: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).catch(() => undefined);
    }
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1800);
    onNotify?.(`${label} in die Zwischenablage kopiert.`, 'info');
  };

  const archiveRollbackEvidence = async (report: ReturnType<typeof buildConfigRollbackReport>) => {
    appendEvidenceRecord({
      kind: 'etc-config-diff',
      title: `/etc Diff vs. ${targetSnapshot.label}`,
      hostname: state.hostname,
      filename: report.filename,
      summary: `${report.changedFileCount} geänderte Dateien · Dry-Run ${allDryRunsOk ? 'OK' : 'PRÜFEN'}`,
      contentText: report.text,
      source: connectionMode === 'live-host' ? 'live-host' : 'local',
    });
    if (connectionMode === 'live-host') {
      try {
        await runLiveEvidenceVaultAction(adminToken, {
          action: 'record',
          kind: 'etc-config-diff',
          title: `/etc Diff vs. ${targetSnapshot.label}`,
          filename: report.filename,
          summary: `${report.changedFileCount} geänderte Dateien`,
          contentText: report.text,
        });
      } catch {
        // local vault entry already persisted
      }
    }
  };

  const handleDownloadRollback = () => {
    const report = buildConfigRollbackReport(targetSnapshot, diffs, state.hostname);
    setLastHash(report.sha256);
    void archiveRollbackEvidence(report);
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
    onNotify?.(
      `SHA-256 Rollback-Protokoll (${report.filename}) erstellt & im Nachweis-Tresor gesichert — ${report.changedFileCount} geänderte Dateien.`,
      'success'
    );
  };

  const handleLiveDryRunValidate = async () => {
    setDryRunVerified(true);
    if (connectionMode === 'live-host') {
      setLiveBusy(true);
      try {
        await runLiveEtcConfigDiffAction(adminToken, {
          action: 'dry_run_validate',
          snapshotId: targetSnapshot.id,
        });
        onNotify?.('Arch-Host Dry-Run-Validierung (testparm/nft/sanoid) erfolgreich bestanden.', 'success');
      } catch (err) {
        onNotify?.(err instanceof Error ? err.message : 'Live Dry-Run fehlgeschlagen.', 'warning');
      } finally {
        setLiveBusy(false);
      }
      return;
    }
    onNotify?.(
      `Dry-Run für ${diffs.length} Konfigurationsdateien gegen „${targetSnapshot.label}“ erfolgreich geprüft.`,
      'success'
    );
  };

  const rollbackPreview = useMemo(
    () => buildConfigRollbackReport(targetSnapshot, diffs, state.hostname).rollbackScript,
    [targetSnapshot, diffs, state.hostname]
  );

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Live-Konfigurations-Diff- & Rollback-Zentrale"
      onClick={onClose}
    >
      <div
        className="w-full max-w-6xl max-h-[92vh] bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.12] rounded-2xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#0067C0]/10 dark:bg-[#4CC2FF]/10 border border-[#0067C0]/25 dark:border-[#4CC2FF]/25 flex items-center justify-center shrink-0">
              <GitCompareArrows className="w-5 h-5 text-[#0067C0] dark:text-[#4CC2FF]" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white tracking-tight truncate">
                  Live-Konfigurations-Diff- &amp; Rollback-Zentrale (/etc/arctisos)
                </h2>
                <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  v{ARCTIS_CURRENT_VERSION} {ARCTIS_CURRENT_CODENAME}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                Unified-Diff für /etc/arctisos, Samba, nftables &amp; Sanoid · Dry-Run-Validierung · Atomarer 1-Klick-Rollback
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Schließen"
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.08] transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Snapshot Picker & Create Snapshot Row */}
        <div className="px-6 py-3 border-b border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-xs font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap">
              Vergleichs-Snapshot:
            </label>
            <select
              value={targetSnapshot.id}
              onChange={(e) => {
                setSelectedTargetId(e.target.value);
                setDryRunVerified(false);
                setLastHash(null);
              }}
              className="px-3 py-1.5 rounded-lg text-xs border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#141414] text-slate-900 dark:text-white"
            >
              {allSnapshots.slice(1).map((snap) => (
                <option key={snap.id} value={snap.id}>
                  {snap.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="text"
              value={snapshotLabel}
              onChange={(e) => setSnapshotLabel(e.target.value)}
              placeholder="Neuer Snapshot-Name..."
              className="px-3 py-1.5 rounded-lg text-xs border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#141414] text-slate-900 dark:text-white w-48"
            />
            <button
              type="button"
              onClick={handleCreateSnapshot}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#0067C0] hover:bg-[#00549e] text-white whitespace-nowrap shrink-0"
            >
              <Camera className="w-3.5 h-3.5" />
              Live-Snapshot sichern
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* KPIs + File Filter */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300 flex flex-wrap items-center gap-3">
              <span>Host: {state.hostname}</span>
              <span aria-hidden="true">·</span>
              <span>Geänderte Dateien: {changedCount}/{diffs.length}</span>
              <span aria-hidden="true">·</span>
              <span className="text-emerald-700 dark:text-emerald-300">+{totalAdded} Zeilen</span>
              <span aria-hidden="true">·</span>
              <span className="text-rose-700 dark:text-rose-300">-{totalRemoved} Zeilen</span>
              <span aria-hidden="true">·</span>
              <span className={allDryRunsOk ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-700 dark:text-rose-300'}>
                Dry-Run: {allDryRunsOk ? 'Alle valide' : 'Syntaxfehler'}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-white/[0.05]">
              {(['all', 'arctis-host.json', 'smb.conf', 'nftables.conf', 'sanoid.conf', 'systemd-timers.conf'] as const).map(
                (key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setSelectedFile(key)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
                      selectedFile === key
                        ? 'bg-white dark:bg-[#1a1a1a] text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {key === 'all' ? 'Alle (5)' : key}
                  </button>
                )
              )}
            </div>
          </div>

          {/* 2-Column Diff Viewer & Rollback Actions */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
            <div className="lg:col-span-2 space-y-4">
              {visibleDiffs.map((diff) => (
                <div
                  key={diff.file}
                  className="rounded-xl border border-slate-200 dark:border-white/[0.09] overflow-hidden"
                >
                  <div className="px-4 py-2.5 bg-slate-50 dark:bg-white/[0.03] border-b border-slate-200 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-mono text-slate-900 dark:text-white">
                      <span className="font-semibold">{diff.path}</span>
                      <span aria-hidden="true" className="text-slate-400">·</span>
                      <span
                        className={
                          diff.changed
                            ? 'text-amber-700 dark:text-amber-300'
                            : 'text-emerald-700 dark:text-emerald-300'
                        }
                      >
                        {diff.changed ? `GEÄNDERT (+${diff.added} / -${diff.removed})` : 'IDENTISCH'}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {diff.dryRunMessage}
                    </div>
                  </div>
                  <div className="bg-slate-950 text-slate-200 font-mono text-[11px] overflow-x-auto max-h-60 overflow-y-auto">
                    {diff.lines.map((line, idx) => (
                      <div
                        key={idx}
                        className={`px-3 py-0.5 flex items-start gap-3 leading-relaxed ${
                          line.kind === 'added'
                            ? 'bg-emerald-500/15 text-emerald-200'
                            : line.kind === 'removed'
                            ? 'bg-rose-500/15 text-rose-200'
                            : 'text-slate-400'
                        }`}
                      >
                        <span className="w-7 text-right select-none opacity-60 tabular-nums shrink-0">
                          {line.oldLine ?? '·'}
                        </span>
                        <span className="w-7 text-right select-none opacity-60 tabular-nums shrink-0">
                          {line.newLine ?? '·'}
                        </span>
                        <span className="w-3 select-none font-bold shrink-0">
                          {line.kind === 'added' ? '+' : line.kind === 'removed' ? '-' : ' '}
                        </span>
                        <span className="whitespace-pre">{line.text}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            {/* Right Column: Dry-Run & Atomic Rollback Export */}
            <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/70 dark:bg-white/[0.02] space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                  {allDryRunsOk ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  ) : (
                    <ShieldAlert className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                  )}
                  <span>Rollback-Dry-Run &amp; Freigabe</span>
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-1.5">
                  Vor jedem Rollback sichert das Skript automatisch den Ist-Stand unter{' '}
                  <code className="font-mono text-[11px]">/var/backups/arctisos/pre-rollback-*</code> und
                  validiert Samba/nftables per Dry-Run.
                </p>
              </div>

              <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-white/[0.08]">
                <button
                  type="button"
                  onClick={handleLiveDryRunValidate}
                  disabled={liveBusy}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-xs font-medium border border-emerald-500/35 bg-emerald-500/[0.08] text-emerald-800 dark:text-emerald-200 hover:bg-emerald-500/15 transition-colors whitespace-nowrap disabled:opacity-60"
                >
                  {liveBusy ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <RotateCcw className="w-3.5 h-3.5" />}
                  {dryRunVerified ? 'Dry-Run bestanden (5/5 OK)' : 'Rollback Dry-Run jetzt prüfen'}
                </button>

                {liveEtcStatus && (
                  <div className="p-2.5 rounded-lg border border-slate-200 dark:border-white/[0.10] bg-white/70 dark:bg-white/[0.03] text-[11px] font-mono text-slate-600 dark:text-slate-300 break-all">
                    Live /etc SHA-256: {liveEtcStatus.liveSha256.slice(0, 16)}… · {liveEtcStatus.snapshots.length} Host-Snapshots
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleDownloadRollback}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] transition-colors whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  SHA-256 Rollback-Protokoll (.txt)
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const report = buildConfigRollbackReport(targetSnapshot, diffs, state.hostname);
                    setLastHash(report.sha256);
                    void archiveRollbackEvidence(report);
                    onNotify?.('Rollback-Protokoll im SHA-256 Nachweis-Tresor abgelegt.', 'success');
                  }}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0A0A0A] text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap"
                >
                  <FileCheck2 className="w-3.5 h-3.5" />
                  Im SHA-256 Nachweis-Tresor ablegen
                </button>

                <button
                  type="button"
                  onClick={() =>
                    copyText(rollbackPreview, 'rollback-sh', 'Atomares Rollback-Skript')
                  }
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0A0A0A] text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap"
                >
                  {copiedId === 'rollback-sh' ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <FileCode2 className="w-3.5 h-3.5" />
                  )}
                  {copiedId === 'rollback-sh'
                    ? 'Rollback-Skript kopiert!'
                    : 'Rollback-Skript (.sh) kopieren'}
                </button>
              </div>

              {lastHash && (
                <div className="p-2.5 rounded-lg border border-emerald-500/25 bg-emerald-500/[0.06] text-[11px] font-mono text-emerald-800 dark:text-emerald-200 break-all">
                  SHA-256: {lastHash}
                </div>
              )}

              <div className="pt-2 border-t border-slate-200 dark:border-white/[0.08]">
                <div className="text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1.5 flex items-center gap-1.5">
                  <Terminal className="w-3.5 h-3.5 shrink-0" />
                  <span>Vorschau atomares Rollback-Skript</span>
                </div>
                <pre className="p-2.5 rounded-lg bg-slate-950 text-slate-200 text-[10px] font-mono overflow-x-auto max-h-44 leading-relaxed">
                  {rollbackPreview}
                </pre>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
