import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileCheck2,
  FileCode2,
  Network,
  Plus,
  RefreshCw,
  Terminal,
  X,
} from 'lucide-react';
import type { NasState } from '../types/nas';
import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import {
  COMPLIANCE_BASELINES,
  type ComplianceBaselineId,
} from '../utils/complianceDriftAuditor';
import {
  buildFleetComplianceReport,
  evaluateFleetComplianceMatrix,
  type FleetNodeDriftStatus,
} from '../utils/fleetComplianceEngine';
import { appendEvidenceRecord } from '../utils/evidenceVaultStore';
import {
  fetchLiveFleetComplianceStatus,
  runLiveEvidenceVaultAction,
  runLiveFleetComplianceAction,
  type LiveFleetComplianceStatusResponse,
} from '../utils/liveHostClient';

interface FleetComplianceDriftModalProps {
  open: boolean;
  onClose: () => void;
  state: NasState;
  onNotify?: (message: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  initialBaseline?: ComplianceBaselineId;
  connectionMode?: string;
  adminToken?: string | null;
}

export const FleetComplianceDriftModal: React.FC<FleetComplianceDriftModalProps> = ({
  open,
  onClose,
  state,
  onNotify,
  initialBaseline = 'studio-production',
  connectionMode = 'simulation',
  adminToken = null,
}) => {
  const [baselineId, setBaselineId] = useState<ComplianceBaselineId>(initialBaseline);
  const [statusFilter, setStatusFilter] = useState<'all' | 'drifted' | 'compliant'>('all');
  const [extraPeers, setExtraPeers] = useState<
    Array<{ hostname: string; endpoint: string; osVersion?: string }>
  >([]);
  const [newPeerHost, setNewPeerHost] = useState('');
  const [newPeerIp, setNewPeerIp] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [lastHash, setLastHash] = useState<string | null>(null);
  const [liveFleet, setLiveFleet] = useState<LiveFleetComplianceStatusResponse | null>(null);
  const [liveBusy, setLiveBusy] = useState(false);

  const loadLiveFleet = async (baseline: ComplianceBaselineId) => {
    if (connectionMode !== 'live-host') return;
    setLiveBusy(true);
    try {
      const res = await fetchLiveFleetComplianceStatus(adminToken, baseline);
      if (res.ok) {
        setLiveFleet(res);
      }
    } catch {
      // fallback to local fleet matrix
    } finally {
      setLiveBusy(false);
    }
  };

  useEffect(() => {
    if (open && connectionMode === 'live-host') {
      loadLiveFleet(baselineId);
    }
  }, [open, connectionMode, baselineId]);

  const matrix = useMemo(
    () => evaluateFleetComplianceMatrix(state, baselineId, extraPeers),
    [state, baselineId, extraPeers]
  );

  const visibleNodes = useMemo(() => {
    if (statusFilter === 'drifted') return matrix.nodes.filter((n) => n.status !== 'compliant');
    if (statusFilter === 'compliant') return matrix.nodes.filter((n) => n.status === 'compliant');
    return matrix.nodes;
  }, [matrix.nodes, statusFilter]);

  if (!open) return null;

  const handleAddPeer = (e: React.FormEvent) => {
    e.preventDefault();
    const host = newPeerHost.trim();
    const ip = newPeerIp.trim() || '10.66.66.40:3000';
    if (!host) return;
    setExtraPeers((prev) => [...prev, { hostname: host, endpoint: `${ip} (WireGuard)` }]);
    setNewPeerHost('');
    setNewPeerIp('');
    onNotify?.(`Flotten-Knoten „${host}“ zur Vergleichsmatrix hinzugefügt.`, 'info');
  };

  const copyText = (text: string, id: string, label: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).catch(() => undefined);
    }
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1800);
    onNotify?.(`${label} in die Zwischenablage kopiert.`, 'info');
  };

  const archiveFleetEvidence = async (report: ReturnType<typeof buildFleetComplianceReport>) => {
    appendEvidenceRecord({
      kind: 'fleet-compliance',
      title: `Flotten-Drift (${baselineId})`,
      hostname: state.hostname,
      filename: report.filename,
      summary: `Ø ${report.avgCompliancePct}% Compliance · ${matrix.nodes.length} Knoten · ${matrix.driftedNodesCount} Drift`,
      contentText: report.text,
      source: connectionMode === 'live-host' ? 'live-host' : 'local',
    });
    if (connectionMode === 'live-host') {
      try {
        await runLiveEvidenceVaultAction(adminToken, {
          action: 'record',
          kind: 'fleet-compliance',
          title: `Flotten-Drift (${baselineId})`,
          filename: report.filename,
          summary: `Ø ${report.avgCompliancePct}% · ${matrix.nodes.length} Knoten`,
          contentText: report.text,
        });
      } catch {
        // local vault entry already persisted
      }
    }
  };

  const handleDownloadReport = () => {
    const report = buildFleetComplianceReport(matrix, state.hostname);
    setLastHash(report.sha256);
    void archiveFleetEvidence(report);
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
      `SHA-256 Flotten-Auditbericht (${report.filename}) exportiert & im Nachweis-Tresor gesichert — Ø ${report.avgCompliancePct}%.`,
      'success'
    );
  };

  const handleRunLiveFleetAudit = async () => {
    if (connectionMode !== 'live-host') {
      const report = buildFleetComplianceReport(matrix, state.hostname);
      setLastHash(report.sha256);
      await archiveFleetEvidence(report);
      onNotify?.('Flotten-Auditbericht im SHA-256 Nachweis-Tresor abgelegt.', 'success');
      return;
    }
    setLiveBusy(true);
    try {
      const res = await runLiveFleetComplianceAction(adminToken, {
        action: 'fleet_report',
        baselineId,
      });
      const hash = typeof res.sha256 === 'string' ? res.sha256 : null;
      if (hash) setLastHash(hash);
      onNotify?.('Live-Flotten-Audit auf dem Arch-Host signiert & im Nachweis-Tresor gesichert.', 'success');
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Live-Flotten-Audit fehlgeschlagen.', 'warning');
    } finally {
      setLiveBusy(false);
    }
  };

  const statusLabel = (status: FleetNodeDriftStatus) => {
    if (status === 'compliant') {
      return { text: 'KONFORM', cls: 'text-emerald-700 dark:text-emerald-300' };
    }
    if (status === 'drift') {
      return { text: 'DRIFT', cls: 'text-amber-700 dark:text-amber-300' };
    }
    return { text: 'KRITISCH', cls: 'text-rose-700 dark:text-rose-300' };
  };

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Flottenweiter Compliance- & Patch-Drift-Vergleich"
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
              <Network className="w-5 h-5 text-[#0067C0] dark:text-[#4CC2FF]" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white tracking-tight truncate">
                  Flottenweiter Compliance- &amp; Patch-Drift-Vergleich
                </h2>
                <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  v{ARCTIS_CURRENT_VERSION} {ARCTIS_CURRENT_CODENAME}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                Multi-NAS Versions-, Kernel-, Pacman-Patch- &amp; Baseline-Matrix · WireGuard-Batch-Sync · SHA-256 Flotten-Audit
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

        {/* Baseline & Filter Bar */}
        <div className="px-6 py-3 border-b border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {COMPLIANCE_BASELINES.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => {
                  setBaselineId(b.id);
                  setLastHash(null);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  baselineId === b.id
                    ? 'bg-[#0067C0] text-white dark:bg-[#0078D4]'
                    : 'bg-white dark:bg-[#141414] text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-white/[0.10] hover:bg-slate-100 dark:hover:bg-white/[0.06]'
                }`}
              >
                {b.shortTitle}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-white/[0.06]">
            {([
              ['all', `Alle (${matrix.nodes.length})`],
              ['drifted', `Drift / Veraltet (${matrix.driftedNodesCount})`],
              ['compliant', `Konform (${matrix.nodes.length - matrix.driftedNodesCount})`],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setStatusFilter(key)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  statusFilter === key
                    ? 'bg-white dark:bg-[#141414] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02]">
              <div className="text-xs text-slate-500 dark:text-slate-400">Flotten-Compliance (Ø)</div>
              <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                {matrix.avgCompliancePct}%
              </div>
              <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                Ziel-Release: v{matrix.targetVersion}
              </div>
            </div>
            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02]">
              <div className="text-xs text-slate-500 dark:text-slate-400">Überwachte Knoten</div>
              <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                {matrix.nodes.length}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Primär + WireGuard-Peers
              </div>
            </div>
            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02]">
              <div className="text-xs text-slate-500 dark:text-slate-400">Knoten mit Drift</div>
              <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                {matrix.driftedNodesCount}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Version, Patches oder Baseline
              </div>
            </div>
            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02]">
              <div className="text-xs text-slate-500 dark:text-slate-400">Offene Sicherheitspatches</div>
              <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                {matrix.totalPendingPatches}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                pacman -Syu Ausstände
              </div>
            </div>
          </div>

          {/* 2-Column Matrix & Batch Sync */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
            <div className="lg:col-span-2 space-y-4">
              <div className="rounded-xl border border-slate-200 dark:border-white/[0.09] overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-white/[0.03] text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 px-3 font-medium">Knoten / Rolle</th>
                      <th className="py-2.5 px-3 font-medium">Version / Kernel</th>
                      <th className="py-2.5 px-3 font-medium text-right">Patches</th>
                      <th className="py-2.5 px-3 font-medium text-right">Score</th>
                      <th className="py-2.5 px-3 font-medium">Status</th>
                      <th className="py-2.5 px-3 font-medium text-right">Aktion</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                    {visibleNodes.map((node) => {
                      const st = statusLabel(node.status);
                      return (
                        <tr
                          key={node.id}
                          className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02] transition-colors"
                        >
                          <td className="py-3 px-3">
                            <div className="font-semibold text-slate-900 dark:text-white">
                              {node.hostname}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              {node.role} · {node.lastSeenLabel}
                            </div>
                          </td>
                          <td className="py-3 px-3 font-mono tabular-nums">
                            <div
                              className={
                                node.versionDrifted
                                  ? 'text-amber-700 dark:text-amber-300 font-semibold'
                                  : 'text-slate-900 dark:text-white'
                              }
                            >
                              v{node.osVersion}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              {node.kernelVersion}
                            </div>
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-900 dark:text-white">
                            {node.pendingSecurityPatches}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums">
                            <span className="font-semibold text-slate-900 dark:text-white">
                              {node.complianceScorePct}%
                            </span>{' '}
                            <span className="text-slate-500 dark:text-slate-400">({node.grade})</span>
                          </td>
                          <td className="py-3 px-3">
                            <span className={`font-mono text-[11px] font-semibold ${st.cls}`}>
                              {st.text}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-right">
                            <button
                              type="button"
                              onClick={() =>
                                copyText(node.patchCommand, node.id, `Sync-Befehl für ${node.hostname}`)
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#141414] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] whitespace-nowrap"
                            >
                              {copiedId === node.id ? (
                                <Check className="w-3 h-3" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                              {copiedId === node.id ? 'Kopiert' : 'CLI'}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Add Peer Inline Form */}
              <form
                onSubmit={handleAddPeer}
                className="p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/60 dark:bg-white/[0.02] flex flex-wrap items-center gap-2"
              >
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300 mr-1">
                  Knoten aufnehmen:
                </span>
                <input
                  type="text"
                  value={newPeerHost}
                  onChange={(e) => setNewPeerHost(e.target.value)}
                  placeholder="Hostname (z. B. arctis-buero-04)"
                  className="px-3 py-1.5 rounded-lg text-xs border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-white flex-1 min-w-[160px]"
                />
                <input
                  type="text"
                  value={newPeerIp}
                  onChange={(e) => setNewPeerIp(e.target.value)}
                  placeholder="WireGuard-IP:Port (10.66.66.40:3000)"
                  className="px-3 py-1.5 rounded-lg text-xs font-mono border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-white w-52"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#0067C0] hover:bg-[#00549e] text-white whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Hinzufügen
                </button>
              </form>
            </div>

            {/* Right Column: SHA-256 Fleet Report & Batch Script */}
            <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/70 dark:bg-white/[0.02] space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Flotten-Sync &amp; SHA-256 Nachweis
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                  Erzeugt ein geordnetes SSH-/WireGuard-Patch-Skript mit ZFS-Pre-Snapshot für alle
                  Knoten mit Versions- oder Patch-Drift.
                </p>
              </div>

              <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-white/[0.08]">
                <button
                  type="button"
                  onClick={handleDownloadReport}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] transition-colors whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  SHA-256 Flotten-Audit (.txt)
                </button>

                <button
                  type="button"
                  onClick={handleRunLiveFleetAudit}
                  disabled={liveBusy}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-xs font-medium border border-emerald-500/35 bg-emerald-500/[0.08] text-emerald-800 dark:text-emerald-200 hover:bg-emerald-500/15 transition-colors whitespace-nowrap disabled:opacity-60"
                >
                  {liveBusy ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <FileCheck2 className="w-3.5 h-3.5" />
                  )}
                  {connectionMode === 'live-host'
                    ? 'Live-Host Flotten-Audit signieren'
                    : 'Im SHA-256 Nachweis-Tresor ablegen'}
                </button>

                {liveFleet && (
                  <div className="p-2.5 rounded-lg border border-slate-200 dark:border-white/[0.10] bg-white/70 dark:bg-white/[0.03] text-[11px] font-mono text-slate-600 dark:text-slate-300">
                    Arch-Backend: {liveFleet.nodeCount} Knoten · Ø {liveFleet.avgCompliancePct}% ({liveFleet.baselineId})
                  </div>
                )}

                <button
                  type="button"
                  onClick={() =>
                    copyText(matrix.fleetSyncScript, 'fleet-sync-sh', 'Flotten-Sync-Skript')
                  }
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0A0A0A] text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap"
                >
                  {copiedId === 'fleet-sync-sh' ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <FileCode2 className="w-3.5 h-3.5" />
                  )}
                  {copiedId === 'fleet-sync-sh'
                    ? 'Sync-Skript kopiert!'
                    : 'Flotten-Patch-Skript kopieren'}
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
                  <span>Vorschau Flotten-Patch-Skript</span>
                </div>
                <pre className="p-2.5 rounded-lg bg-slate-950 text-slate-200 text-[10px] font-mono overflow-x-auto max-h-44 leading-relaxed">
                  {matrix.fleetSyncScript}
                </pre>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
