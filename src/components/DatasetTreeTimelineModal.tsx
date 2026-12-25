import React, { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  Check,
  Copy,
  Download,
  FileCheck2,
  GitBranch,
  HardDrive,
  Lock,
  RefreshCw,
  Shield,
  Terminal,
  X,
} from 'lucide-react';
import type { NasState } from '../types/nas';
import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import {
  buildDatasetTreeAuditReport,
  buildDatasetTreeSummary,
  type DatasetTreeNode,
} from '../utils/datasetTreeEngine';
import { appendEvidenceRecord } from '../utils/evidenceVaultStore';
import {
  fetchLiveDatasetTreeStatus,
  runLiveDatasetTreeAction,
  runLiveEvidenceVaultAction,
  type LiveDatasetTreeStatusResponse,
} from '../utils/liveHostClient';

export interface DatasetTreeTimelineModalProps {
  open: boolean;
  onClose: () => void;
  state: NasState;
  onNotify?: (message: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  connectionMode?: string;
  adminToken?: string | null;
}

export const DatasetTreeTimelineModal: React.FC<DatasetTreeTimelineModalProps> = ({
  open,
  onClose,
  state,
  onNotify,
  connectionMode = 'simulation',
  adminToken = null,
}) => {
  const [poolFilter, setPoolFilter] = useState<string>('all');
  const [selectedDatasetId, setSelectedDatasetId] = useState<string>('');
  const [customSnaps, setCustomSnaps] = useState<
    Record<string, Array<{ id: string; name: string; createdAt: string; deltaGb: number }>>
  >({});
  const [liveStatus, setLiveStatus] = useState<LiveDatasetTreeStatusResponse | null>(null);
  const [liveBusy, setLiveBusy] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [lastHash, setLastHash] = useState<string | null>(null);

  const summary = useMemo(() => buildDatasetTreeSummary(state), [state]);

  const poolNames = useMemo(
    () => Array.from(new Set(summary.nodes.map((n) => n.poolName))),
    [summary.nodes]
  );

  const visibleNodes = useMemo(
    () =>
      poolFilter === 'all'
        ? summary.nodes
        : summary.nodes.filter((n) => n.poolName === poolFilter),
    [summary.nodes, poolFilter]
  );

  const selectedNode: DatasetTreeNode | undefined = useMemo(
    () => visibleNodes.find((n) => n.id === selectedDatasetId) || visibleNodes[0],
    [visibleNodes, selectedDatasetId]
  );

  const loadLiveTree = async () => {
    if (connectionMode !== 'live-host') return;
    setLiveBusy(true);
    try {
      const res = await fetchLiveDatasetTreeStatus(adminToken);
      if (res.ok) setLiveStatus(res);
    } catch {
      // fallback to local NasState dataset summary
    } finally {
      setLiveBusy(false);
    }
  };

  useEffect(() => {
    if (open && connectionMode === 'live-host') {
      void loadLiveTree();
    }
  }, [open, connectionMode]);

  if (!open) return null;

  const copyText = (text: string, id: string, label: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).catch(() => undefined);
    }
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1800);
    onNotify?.(`${label} in die Zwischenablage kopiert.`, 'info');
  };

  const handleQuickSnapshot = async (node: DatasetTreeNode) => {
    const tag = `manual-${new Date().toISOString().slice(11, 16).replace(':', '')}`;
    const snapName = `${node.path}@arctis-${tag}`;
    if (connectionMode === 'live-host') {
      setLiveBusy(true);
      try {
        const res = await runLiveDatasetTreeAction(adminToken, {
          action: 'snapshot_dataset',
          dataset: node.path,
          tag,
        });
        onNotify?.(String(res.message || `Snapshot ${snapName} angelegt.`), 'success');
      } catch (err) {
        onNotify?.(
          err instanceof Error ? err.message : 'Live-Snapshot erfordert Root-Kontext.',
          'warning'
        );
      } finally {
        setLiveBusy(false);
      }
    } else {
      onNotify?.(`Snapshot „${snapName}“ lokal im Zeitstrahl hinzugefügt.`, 'success');
    }
    setCustomSnaps((prev) => ({
      ...prev,
      [node.id]: [
        {
          id: `custom-${Date.now()}`,
          name: snapName,
          createdAt: 'Gerade eben',
          deltaGb: 0.1,
        },
        ...(prev[node.id] || []),
      ],
    }));
  };

  const handleExportAudit = async () => {
    const report = buildDatasetTreeAuditReport(summary, state.hostname);
    setLastHash(report.sha256);
    appendEvidenceRecord({
      kind: 'dataset-tree',
      title: `Dataset-Baum (${summary.totalDatasets} Datasets)`,
      hostname: state.hostname,
      filename: report.filename,
      summary: `${summary.totalUsedGb} GiB belegt · +${summary.totalSavedCompressionGb} GiB Kompression · ${summary.totalSnapshots} Snapshots`,
      contentText: report.text,
      source: connectionMode === 'live-host' ? 'live-host' : 'local',
    });
    if (connectionMode === 'live-host') {
      try {
        await runLiveEvidenceVaultAction(adminToken, {
          action: 'record',
          kind: 'dataset-tree',
          title: `Dataset-Baum (${summary.totalDatasets} Datasets)`,
          filename: report.filename,
          summary: `${summary.totalUsedGb} GiB · Ø ${summary.avgCompressRatio.toFixed(2)}x`,
          contentText: report.text,
        });
      } catch {
        // local vault entry already persisted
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
    onNotify?.(
      `SHA-256 Dataset-Audit (${report.filename}) exportiert & im Nachweis-Tresor gesichert.`,
      'success'
    );
  };

  const activeSnaps = selectedNode
    ? [...(customSnaps[selectedNode.id] || []), ...selectedNode.snapshots]
    : [];

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Interaktiver ZFS/Btrfs Dataset-Baum und Snapshot-Zeitstrahl"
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
              <GitBranch className="w-5 h-5 text-[#0067C0] dark:text-[#4CC2FF]" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white tracking-tight truncate">
                Interaktiver ZFS/Btrfs-Dataset-Baum &amp; Snapshot-Zeitstrahl
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                v{ARCTIS_CURRENT_VERSION} ({ARCTIS_CURRENT_CODENAME}) · {state.hostname} ·{' '}
                {summary.totalDatasets} Datasets · +{summary.totalSavedCompressionGb} GiB Kompressions-Gewinn
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {connectionMode === 'live-host' && (
              <button
                type="button"
                onClick={() => void loadLiveTree()}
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
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium bg-[#0067C0] hover:bg-[#0057A3] text-white whitespace-nowrap"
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

        {/* KPI Bar + Pool Filter */}
        <div className="px-6 py-3 border-b border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-5 text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300">
            <span>
              Belegt: <strong className="text-slate-900 dark:text-white">{summary.totalUsedGb} GiB</strong>
            </span>
            <span>
              Kompression: <strong className="text-emerald-600 dark:text-emerald-400">Ø {summary.avgCompressRatio.toFixed(2)}× (+{summary.totalSavedCompressionGb} GiB)</strong>
            </span>
            <span>
              Snapshots: <strong className="text-slate-900 dark:text-white">{summary.totalSnapshots}</strong>
            </span>
            <span>
              Verschlüsselt / WORM: <strong>{summary.encryptedCount} / {summary.wormProtectedCount}</strong>
            </span>
            {liveStatus && (
              <span className="text-[#0067C0] dark:text-[#4CC2FF]">
                Arch-Host live: {liveStatus.datasets.length} ZFS-Datasets
              </span>
            )}
          </div>

          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-white/[0.06]">
            <button
              type="button"
              onClick={() => setPoolFilter('all')}
              className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap ${
                poolFilter === 'all'
                  ? 'bg-white dark:bg-zinc-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Alle Pools
            </button>
            {poolNames.map((name) => (
              <button
                key={name}
                type="button"
                onClick={() => setPoolFilter(name)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap ${
                  poolFilter === name
                    ? 'bg-white dark:bg-zinc-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {name}
              </button>
            ))}
          </div>
        </div>

        {/* Main 2-Column Tree + Snapshot Timeline */}
        <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-white/[0.08]">
          {/* Left: Dataset Hierarchy Tree */}
          <div className="lg:col-span-7 p-5 space-y-2.5">
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
              Dataset-Hierarchie, Quotas &amp; Kompressions-Gewinn
            </div>
            {visibleNodes.map((node) => {
              const selected = selectedNode?.id === node.id;
              return (
                <button
                  key={node.id}
                  type="button"
                  onClick={() => setSelectedDatasetId(node.id)}
                  className={`w-full text-left p-3.5 rounded-xl border transition-colors ${
                    node.depth > 0 ? 'ml-4 w-[calc(100%-1rem)]' : ''
                  } ${
                    selected
                      ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/[0.05] dark:bg-[#4CC2FF]/[0.06]'
                      : 'border-slate-200 dark:border-white/[0.08] hover:bg-slate-50 dark:hover:bg-white/[0.03]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <HardDrive className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
                      <span className="font-mono text-xs font-semibold text-slate-900 dark:text-white truncate">
                        {node.path}
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        · {node.fsType} · {node.compressionAlgo} ({node.compressRatio.toFixed(2)}×)
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-[11px] font-mono tabular-nums shrink-0">
                      {node.encrypted && (
                        <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                          <Lock className="w-3 h-3" /> AES
                        </span>
                      )}
                      {node.wormProtected && (
                        <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400">
                          <Shield className="w-3 h-3" /> WORM
                        </span>
                      )}
                      <span className="text-slate-900 dark:text-white font-semibold">
                        {node.usedGb} GiB
                      </span>
                    </div>
                  </div>

                  {/* Quota Usage Bar */}
                  <div className="mt-2.5 flex items-center gap-3">
                    <div className="flex-1 h-1.5 rounded-full bg-slate-200 dark:bg-white/[0.08] overflow-hidden">
                      <div
                        style={{ width: `${node.quotaPct ?? 12}%` }}
                        className={`h-full rounded-full ${
                          (node.quotaPct ?? 0) >= 85
                            ? 'bg-rose-500'
                            : (node.quotaPct ?? 0) >= 70
                            ? 'bg-amber-500'
                            : 'bg-[#0067C0] dark:bg-[#4CC2FF]'
                        }`}
                      />
                    </div>
                    <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                      Quota {node.quotaGb ? `${node.quotaGb} GiB (${node.quotaPct}%)` : 'unbegrenzt'} · +
                      {node.savedByCompressionGb} GiB gespart
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right: Snapshot Timeline & Direct CLI Actions */}
          <div className="lg:col-span-5 p-5 flex flex-col gap-4">
            {selectedNode ? (
              <>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Ausgewähltes Dataset · {selectedNode.mountpoint}
                    </div>
                    <h3 className="text-sm font-mono font-semibold text-slate-900 dark:text-white mt-0.5">
                      {selectedNode.path}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleQuickSnapshot(selectedNode)}
                    disabled={liveBusy}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-emerald-600 hover:bg-emerald-700 text-white whitespace-nowrap shrink-0"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>Snapshot jetzt</span>
                  </button>
                </div>

                {/* Snapshot Timeline */}
                <div>
                  <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                    Snapshot-Zeitstrahl ({activeSnaps.length})
                  </div>
                  <div className="space-y-2 max-h-[260px] overflow-y-auto pr-1">
                    {activeSnaps.map((snap) => (
                      <div
                        key={snap.id}
                        className="p-2.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02] flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="font-mono text-[11px] font-medium text-slate-900 dark:text-white truncate">
                            {snap.name}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {snap.createdAt}
                          </div>
                        </div>
                        <span className="font-mono tabular-nums text-[11px] text-slate-600 dark:text-slate-300 shrink-0">
                          Δ {snap.deltaGb} GiB
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Direct Copyable CLI Commands */}
                <div className="space-y-2.5 pt-2 border-t border-slate-200 dark:border-white/[0.08]">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                    <Terminal className="w-3.5 h-3.5" />
                    <span>Direkte Arch-CLI-Befehle</span>
                  </div>
                  {[
                    { id: 'cli-snap', label: 'Snapshot-Befehl', cmd: selectedNode.cliSnapshotCmd },
                    { id: 'cli-quota', label: 'Quota-Befehl', cmd: selectedNode.cliQuotaCmd },
                  ].map((entry) => (
                    <div
                      key={entry.id}
                      className="p-2.5 rounded-lg bg-slate-950 text-slate-100 font-mono text-[11px] flex items-center justify-between gap-2"
                    >
                      <code className="truncate">{entry.cmd}</code>
                      <button
                        type="button"
                        onClick={() => copyText(entry.cmd, entry.id, entry.label)}
                        className="p-1.5 rounded bg-white/10 hover:bg-white/20 text-white shrink-0"
                        aria-label={`${entry.label} kopieren`}
                      >
                        {copiedId === entry.id ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  ))}
                </div>

                {lastHash && (
                  <div className="p-2.5 rounded-lg border border-emerald-500/25 bg-emerald-500/[0.05] text-[11px] font-mono text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                    <FileCheck2 className="w-4 h-4 shrink-0" />
                    <span className="truncate">SHA-256: {lastHash}</span>
                  </div>
                )}
              </>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
};
