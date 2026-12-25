import React, { useEffect, useMemo, useState } from 'react';
import {
  FileSearch,
  RotateCcw,
  ShieldCheck,
  X,
  HardDrive,
  Search,
  Terminal,
  Copy,
  Check,
} from 'lucide-react';
import { NasState } from '../types/nas';
import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import {
  DEFAULT_SNAPSHOT_PAIRS,
  SnapshotDeltaType,
  SnapshotDiffEntry,
  buildSnapshotDiffEvidenceReport,
  buildSnapshotRestoreCommand,
  computeSnapshotDiff,
  filterSnapshotDiffEntries,
} from '../utils/snapshotDiffEngine';
import {
  fetchLiveSnapshotDiffStatus,
  runLiveSnapshotDiffAction,
  LiveSnapshotDiffStatusResponse,
} from '../utils/liveHostClient';
import { appendEvidenceRecord } from '../utils/evidenceVaultStore';

interface SnapshotDiffSearchModalProps {
  open: boolean;
  onClose: () => void;
  nasState: NasState;
  connectionMode: 'demo' | 'live-host';
  adminToken: string | null;
  onNotify?: (msg: string) => void;
}

export const SnapshotDiffSearchModal: React.FC<SnapshotDiffSearchModalProps> = ({
  open,
  onClose,
  nasState,
  connectionMode,
  adminToken,
  onNotify,
}) => {
  const [selectedPairId, setSelectedPairId] = useState(DEFAULT_SNAPSHOT_PAIRS[0].id);
  const [deltaFilter, setDeltaFilter] = useState<'all' | SnapshotDeltaType>('all');
  const [query, setQuery] = useState('');
  const [restoreDir, setRestoreDir] = useState('/tank/restored');
  const [selectedEntryId, setSelectedEntryId] = useState('');
  const [liveStatus, setLiveStatus] = useState<LiveSnapshotDiffStatusResponse | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const selectedPair = useMemo(
    () => DEFAULT_SNAPSHOT_PAIRS.find((p) => p.id === selectedPairId) || DEFAULT_SNAPSHOT_PAIRS[0],
    [selectedPairId]
  );

  const allEntries = useMemo(() => computeSnapshotDiff(selectedPair), [selectedPair]);
  const visibleEntries = useMemo(
    () => filterSnapshotDiffEntries(allEntries, deltaFilter, query),
    [allEntries, deltaFilter, query]
  );

  const selectedEntry: SnapshotDiffEntry | null = useMemo(
    () => visibleEntries.find((e) => e.id === selectedEntryId) || visibleEntries[0] || null,
    [visibleEntries, selectedEntryId]
  );

  useEffect(() => {
    if (!open || connectionMode !== 'live-host' || !adminToken) return;
    let active = true;
    fetchLiveSnapshotDiffStatus(adminToken)
      .then((res) => {
        if (active && res?.ok) setLiveStatus(res);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [open, connectionMode, adminToken]);

  if (!open) return null;

  const deletedCount = allEntries.filter((e) => e.delta === 'deleted').length;
  const modifiedCount = allEntries.filter((e) => e.delta === 'modified').length;

  const handleRunDiffAndArchive = async () => {
    setBusy('diff');
    try {
      const report = buildSnapshotDiffEvidenceReport(nasState.hostname, selectedPair, allEntries);
      if (connectionMode === 'live-host' && adminToken) {
        await runLiveSnapshotDiffAction(adminToken, {
          action: 'run_diff',
          dataset: selectedPair.dataset,
          baseSnapshot: selectedPair.baseSnapshot,
          targetSnapshot: selectedPair.targetSnapshot,
        });
      }
      appendEvidenceRecord({
        kind: 'snapshot-diff',
        title: `Snapshot-Diff ${selectedPair.dataset}`,
        hostname: nasState.hostname,
        actor: connectionMode === 'live-host' ? 'admin@live-host' : 'admin@demo',
        filename: report.filename,
        summary: `${deletedCount} gelöscht · ${modifiedCount} geändert · Reflink ${selectedPair.reflinkSavingsPct}%`,
        contentText: report.text,
        source: connectionMode === 'live-host' ? 'live-host' : 'local',
      });
      const msg = `Snapshot-Diff ${selectedPair.dataset} mit SHA-256 im Nachweis-Tresor gesichert.`;
      setFeedback(msg);
      onNotify?.(msg);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Snapshot-Diff fehlgeschlagen.');
    } finally {
      setBusy(null);
    }
  };

  const handleRestoreFile = async (entry: SnapshotDiffEntry) => {
    setBusy(entry.id);
    try {
      if (connectionMode === 'live-host' && adminToken) {
        const res = await runLiveSnapshotDiffAction(adminToken, {
          action: 'restore_file',
          snapshot: entry.sourceSnapshot,
          filePath: entry.path,
          restoreDir,
        });
        const refreshed = await fetchLiveSnapshotDiffStatus(adminToken).catch(() => null);
        if (refreshed?.ok) setLiveStatus(refreshed);
        const msg = String(res?.message || `Datei ${entry.path} wiederhergestellt.`);
        setFeedback(msg);
        onNotify?.(msg);
      } else {
        const msg = `Wiederherstellung für „${entry.path.split('/').pop()}“ nach ${restoreDir} (Vorschau) vorbereitet.`;
        setFeedback(msg);
        onNotify?.(msg);
      }
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Wiederherstellung fehlgeschlagen.');
    } finally {
      setBusy(null);
    }
  };

  const handleCopyCommand = (entry: SnapshotDiffEntry) => {
    const cmd = buildSnapshotRestoreCommand(entry, restoreDir);
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(cmd).catch(() => {});
    }
    setCopiedId(entry.id);
    setTimeout(() => setCopiedId(null), 1600);
  };

  const deltaColor = (d: SnapshotDeltaType) => {
    if (d === 'deleted') return 'text-rose-600 dark:text-rose-400';
    if (d === 'modified') return 'text-amber-600 dark:text-amber-400';
    if (d === 'added') return 'text-emerald-600 dark:text-emerald-400';
    return 'text-sky-600 dark:text-sky-400';
  };

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Speicher-Intelligenz & Snapshot-Diff-Dateisuche"
    >
      <div className="w-full max-w-6xl max-h-[90vh] flex flex-col bg-white dark:bg-[#050507] border border-slate-200 dark:border-white/[0.14] rounded-2xl overflow-hidden shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#08080A]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#111114] flex items-center justify-center shrink-0">
              <FileSearch className="w-4.5 h-4.5 text-slate-900 dark:text-white" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white truncate">
                Speicher-Intelligenz &amp; Snapshot-Diff-Dateisuche
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-mono truncate">
                v{ARCTIS_CURRENT_VERSION} ({ARCTIS_CURRENT_CODENAME}) · ZFS/Btrfs Zeitreise-Vergleich &amp; Datei-Wiederherstellung
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleRunDiffAndArchive}
              disabled={busy === 'diff'}
              className="px-3.5 py-2 rounded-lg text-xs font-medium bg-slate-900 dark:bg-white text-white dark:text-black hover:opacity-90 transition-opacity whitespace-nowrap inline-flex items-center gap-1.5"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              {busy === 'diff' ? 'Prüfe...' : 'SHA-256 Diff archivieren'}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Schließen"
              className="p-2 rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.08]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="px-5 py-3 border-b border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#060608] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {DEFAULT_SNAPSHOT_PAIRS.map((pair) => {
              const active = pair.id === selectedPair.id;
              return (
                <button
                  key={pair.id}
                  type="button"
                  onClick={() => setSelectedPairId(pair.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-slate-900 dark:bg-white text-white dark:text-black border-slate-900 dark:border-white'
                      : 'bg-slate-50 dark:bg-[#0E0E12] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-white/[0.1]'
                  }`}
                >
                  {pair.dataset} ({pair.filesystem.toUpperCase()})
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Dateiname oder Pfad suchen..."
                aria-label="Dateiname oder Pfad suchen"
                className="w-56 pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#0D0D10] text-xs text-slate-900 dark:text-white"
              />
            </div>
            <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-[#111114] border border-slate-200 dark:border-white/[0.08]">
              {(['all', 'deleted', 'modified', 'added'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setDeltaFilter(f)}
                  className={`px-2.5 py-1 rounded text-xs font-medium whitespace-nowrap ${
                    deltaFilter === f
                      ? 'bg-white dark:bg-white text-slate-900 dark:text-black'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {f === 'all' ? 'Alle' : f === 'deleted' ? 'Gelöscht' : f === 'modified' ? 'Geändert' : 'Neu'}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 px-5 py-3 border-b border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#030305]">
          <div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Gelöschte Dateien</div>
            <div className="text-lg font-semibold font-mono tabular-nums text-rose-600 dark:text-rose-400">{deletedCount}</div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Geänderte Dateien</div>
            <div className="text-lg font-semibold font-mono tabular-nums text-amber-600 dark:text-amber-400">{modifiedCount}</div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Reflink-/Dedupe-Ersparnis</div>
            <div className="text-lg font-semibold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
              {selectedPair.reflinkSavingsPct}%
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Freigebbares Snapshot-Delta</div>
            <div className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
              {selectedPair.reclaimableMb} MiB
            </div>
          </div>
        </div>

        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[1fr_340px] overflow-hidden">
          <div className="overflow-y-auto divide-y divide-slate-200 dark:divide-white/[0.08] bg-white dark:bg-[#000000]">
            {visibleEntries.map((entry) => {
              const active = selectedEntry?.id === entry.id;
              return (
                <div
                  key={entry.id}
                  onClick={() => setSelectedEntryId(entry.id)}
                  className={`px-5 py-3 flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                    active ? 'bg-slate-100/90 dark:bg-white/[0.06]' : 'hover:bg-slate-50 dark:hover:bg-white/[0.03]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className={`text-[11px] font-mono font-semibold uppercase ${deltaColor(entry.delta)}`}>
                        {entry.delta === 'deleted'
                          ? 'GELÖSCHT'
                          : entry.delta === 'modified'
                            ? 'GEÄNDERT'
                            : entry.delta === 'added'
                              ? 'NEU'
                              : 'UMBENANNT'}
                      </span>
                      <span className="text-xs font-mono text-slate-900 dark:text-white truncate">{entry.path}</span>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
                      {entry.sourceSnapshot} · {(entry.sizeKb / 1024).toFixed(2)} MiB
                    </div>
                  </div>
                  {entry.recoverable && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleRestoreFile(entry);
                      }}
                      disabled={busy === entry.id}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.14] text-xs font-medium text-slate-900 dark:text-white hover:bg-slate-900 hover:text-white dark:hover:bg-white dark:hover:text-black transition-colors whitespace-nowrap inline-flex items-center gap-1.5 shrink-0"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      {busy === entry.id ? 'Läuft...' : 'Wiederherstellen'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          <aside className="overflow-y-auto p-4 bg-slate-50 dark:bg-[#070709] border-t lg:border-t-0 lg:border-l border-slate-200 dark:border-white/[0.1] space-y-4">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                Sicheres Wiederherstellungsziel (/tank, /mnt, /srv, /home, /data)
              </label>
              <input
                type="text"
                value={restoreDir}
                onChange={(e) => setRestoreDir(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D0D10] text-xs font-mono text-slate-900 dark:text-white"
              />
            </div>

            {selectedEntry && (
              <div className="p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0B0B0E] space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
                  <HardDrive className="w-3.5 h-3.5" />
                  <span>Ausgewählte Datei</span>
                </div>
                <div className="text-xs font-mono break-all text-slate-700 dark:text-slate-300">{selectedEntry.path}</div>
                <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  Snapshot: {selectedEntry.sourceSnapshot}
                </div>
                <div className="pt-1">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
                      <Terminal className="w-3 h-3" /> Arch-Host Restore-Befehl
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopyCommand(selectedEntry)}
                      className="text-[11px] text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white inline-flex items-center gap-1"
                    >
                      {copiedId === selectedEntry.id ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      {copiedId === selectedEntry.id ? 'Kopiert' : 'Kopieren'}
                    </button>
                  </div>
                  <pre className="p-2.5 rounded-lg bg-slate-900 text-slate-100 text-[11px] font-mono overflow-x-auto whitespace-pre-wrap break-all">
                    {buildSnapshotRestoreCommand(selectedEntry, restoreDir)}
                  </pre>
                </div>
              </div>
            )}

            {liveStatus && liveStatus.restores.length > 0 && (
              <div className="p-3 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0B0B0E]">
                <div className="text-[11px] font-semibold text-slate-900 dark:text-white mb-1.5">
                  Host-Protokoll ({liveStatus.restores.length} Wiederherstellungen)
                </div>
                {liveStatus.restores.slice(0, 3).map((r) => (
                  <div key={r.id} className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                    {r.filePath} → {r.restoreDir}
                  </div>
                ))}
              </div>
            )}

            {feedback && (
              <div className="p-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-xs text-emerald-700 dark:text-emerald-300">
                {feedback}
              </div>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
};
