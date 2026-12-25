import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  Copy,
  Download,
  FileCheck2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  X,
} from 'lucide-react';
import type { NasState } from '../types/nas';
import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import {
  buildPacmanCveReport,
  evaluatePacmanCveRadar,
  type CveSeverity,
} from '../utils/pacmanCveRadarEngine';
import { appendEvidenceRecord } from '../utils/evidenceVaultStore';
import {
  fetchLivePacmanCveStatus,
  runLiveEvidenceVaultAction,
  runLivePacmanCveAction,
  type LivePacmanCveStatusResponse,
} from '../utils/liveHostClient';

export interface PacmanCveRadarModalProps {
  open: boolean;
  onClose: () => void;
  state: NasState;
  onNotify?: (message: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  connectionMode?: string;
  adminToken?: string | null;
}

export const PacmanCveRadarModal: React.FC<PacmanCveRadarModalProps> = ({
  open,
  onClose,
  state,
  onNotify,
  connectionMode = 'simulation',
  adminToken = null,
}) => {
  const [severityFilter, setSeverityFilter] = useState<'all' | CveSeverity>('all');
  const [liveStatus, setLiveStatus] = useState<LivePacmanCveStatusResponse | null>(null);
  const [liveBusy, setLiveBusy] = useState(false);
  const [preSnapshotTaken, setPreSnapshotTaken] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [lastHash, setLastHash] = useState<string | null>(null);

  const loadLiveRadar = async () => {
    if (connectionMode !== 'live-host') return;
    setLiveBusy(true);
    try {
      const res = await fetchLivePacmanCveStatus(adminToken);
      if (res.ok) setLiveStatus(res);
    } catch {
      // fallback to state package assessment
    } finally {
      setLiveBusy(false);
    }
  };

  useEffect(() => {
    if (open && connectionMode === 'live-host') {
      void loadLiveRadar();
    }
  }, [open, connectionMode]);

  const assessment = useMemo(
    () => evaluatePacmanCveRadar(state, liveStatus?.packages),
    [state, liveStatus]
  );

  const visibleItems = useMemo(
    () =>
      severityFilter === 'all'
        ? assessment.items
        : assessment.items.filter((item) => item.severity === severityFilter),
    [assessment.items, severityFilter]
  );

  if (!open) return null;

  const copyText = (text: string, id: string, label: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).catch(() => undefined);
    }
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1800);
    onNotify?.(`${label} in die Zwischenablage kopiert.`, 'info');
  };

  const handlePreUpdateSnapshot = async () => {
    const label = `pre-pacman-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}`;
    if (connectionMode === 'live-host') {
      setLiveBusy(true);
      try {
        const res = await runLivePacmanCveAction(adminToken, {
          action: 'pre_update_snapshot',
          label,
        });
        setPreSnapshotTaken(label);
        if (typeof res.sha256 === 'string') setLastHash(res.sha256);
        onNotify?.(String(res.message || `Pre-Update-Snapshot „${label}“ erstellt.`), 'success');
      } catch (err) {
        onNotify?.(
          err instanceof Error ? err.message : 'Pre-Update-Snapshot erfordert Root-Kontext.',
          'warning'
        );
      } finally {
        setLiveBusy(false);
      }
      return;
    }
    setPreSnapshotTaken(label);
    onNotify?.(
      `Pre-Update-Snapshot „${label}“ vorbereitet — System ist für pacman -Syu abgesichert.`,
      'success'
    );
  };

  const handleExportReport = async () => {
    const report = buildPacmanCveReport(assessment, preSnapshotTaken || undefined);
    setLastHash(report.sha256);
    appendEvidenceRecord({
      kind: 'pacman-cve',
      title: `Pacman & CVE-Radar (${assessment.criticalCount} kritisch)`,
      hostname: state.hostname,
      filename: report.filename,
      summary: `${assessment.totalPending} Updates · Risiko ${assessment.overallRisk.toUpperCase()} · Pre-Snap ${
        preSnapshotTaken ? 'OK' : 'offen'
      }`,
      contentText: report.text,
      source: connectionMode === 'live-host' ? 'live-host' : 'local',
    });
    if (connectionMode === 'live-host') {
      try {
        await runLiveEvidenceVaultAction(adminToken, {
          action: 'record',
          kind: 'pacman-cve',
          title: `Pacman & CVE-Radar (${assessment.criticalCount} kritisch)`,
          filename: report.filename,
          summary: `${assessment.totalPending} Updates · ${assessment.overallRisk}`,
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
      `SHA-256 CVE-Prüfbericht (${report.filename}) exportiert & im Nachweis-Tresor gesichert.`,
      'success'
    );
  };

  const severityLabel = (sev: CveSeverity) => {
    if (sev === 'critical') return { text: 'KRITISCH', cls: 'text-rose-600 dark:text-rose-400' };
    if (sev === 'high') return { text: 'HOCH', cls: 'text-amber-600 dark:text-amber-400' };
    if (sev === 'medium') return { text: 'MITTEL', cls: 'text-[#0067C0] dark:text-[#4CC2FF]' };
    return { text: 'NIEDRIG', cls: 'text-slate-500 dark:text-slate-400' };
  };

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Arch Pacman und CVE Sicherheits-Radar"
      onClick={onClose}
    >
      <div
        className="w-full max-w-6xl max-h-[92vh] bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.12] rounded-2xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-rose-500/10 border border-rose-500/25 flex items-center justify-center shrink-0">
              <ShieldAlert className="w-5 h-5 text-rose-600 dark:text-rose-400" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white tracking-tight truncate">
                Arch-Pacman- &amp; CVE-Sicherheits-Radar
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                v{ARCTIS_CURRENT_VERSION} ({ARCTIS_CURRENT_CODENAME}) · Kernel{' '}
                {liveStatus?.kernel || assessment.kernelVersion} · 1-Klick-Pre-Update-Snapshot vor pacman -Syu
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {connectionMode === 'live-host' && (
              <button
                type="button"
                onClick={() => void loadLiveRadar()}
                disabled={liveBusy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${liveBusy ? 'animate-spin' : ''}`} />
                <span>Live-Scan</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void handlePreUpdateSnapshot()}
              disabled={liveBusy}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium bg-emerald-600 hover:bg-emerald-700 text-white whitespace-nowrap"
            >
              <Camera className="w-3.5 h-3.5" />
              <span>1-Klick Pre-Update-Snapshot</span>
            </button>
            <button
              type="button"
              onClick={() => void handleExportReport()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium bg-[#0067C0] hover:bg-[#0057A3] text-white whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>SHA-256 Bericht</span>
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

        {/* Summary & Filter Bar */}
        <div className="px-6 py-3 border-b border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-5 text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300">
            <span>
              Kritisch: <strong className="text-rose-600 dark:text-rose-400">{assessment.criticalCount}</strong>
            </span>
            <span>
              Hoch: <strong className="text-amber-600 dark:text-amber-400">{assessment.highCount}</strong>
            </span>
            <span>
              Pakete: <strong className="text-slate-900 dark:text-white">{assessment.totalPending}</strong>
            </span>
            <span>
              ZFS-DKMS: <strong>{assessment.zfsDkmsAffected ? 'Betroffen (Snapshot Pflicht)' : 'Unkritisch'}</strong>
            </span>
            <span>
              Neustart: <strong>{assessment.rebootRequired ? 'Erforderlich' : 'Kein Neustart'}</strong>
            </span>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-white/[0.06]">
            {(
              [
                ['all', 'Alle'],
                ['critical', 'Kritisch'],
                ['high', 'Hoch'],
                ['medium', 'Mittel'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setSeverityFilter(key)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap ${
                  severityFilter === key
                    ? 'bg-white dark:bg-zinc-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Pre-Update Safety Workflow Banner */}
          <div className="p-4 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-slate-50/60 dark:bg-white/[0.02] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
                {preSnapshotTaken ? (
                  <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                )}
                <span>
                  {preSnapshotTaken
                    ? `Pre-Update-Snapshot „${preSnapshotTaken}“ abgesichert — Upgrade bereit`
                    : 'Empfohlener Sicherheits-Ablauf: Erst Snapshot sichern, dann Pacman + DKMS ausführen'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => copyText(assessment.safeUpgradeCommand, 'safe-cmd', 'Sicherer Upgrade-Befehl')}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-white/[0.06]"
              >
                {copiedId === 'safe-cmd' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-500" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>Befehl kopieren</span>
              </button>
            </div>
            <div className="p-3 rounded-lg bg-slate-950 text-slate-100 font-mono text-[11px] flex items-center gap-2 overflow-x-auto">
              <Terminal className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <code className="whitespace-nowrap">{assessment.safeUpgradeCommand}</code>
            </div>
          </div>

          {/* Package & CVE Table */}
          <div className="border border-slate-200 dark:border-white/[0.08] rounded-xl overflow-hidden">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-white/[0.03] text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-4 font-medium">Paket &amp; Repo</th>
                  <th className="py-2.5 px-4 font-medium">Version</th>
                  <th className="py-2.5 px-4 font-medium">CVE / Advisory</th>
                  <th className="py-2.5 px-4 font-medium">Risiko &amp; Hinweis</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-white/[0.06]">
                {visibleItems.map((item) => {
                  const sev = severityLabel(item.severity);
                  return (
                    <tr
                      key={item.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02]"
                    >
                      <td className="py-3 px-4 align-top">
                        <div className="font-mono font-semibold text-slate-900 dark:text-white">
                          {item.packageName}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {item.repo}
                          {item.zfsDkmsImpact ? ' · ZFS-DKMS' : ''}
                          {item.requiresReboot ? ' · Neustart' : ''}
                        </div>
                      </td>
                      <td className="py-3 px-4 align-top font-mono tabular-nums text-[11px] text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {item.currentVersion} →{' '}
                        <strong className="text-slate-900 dark:text-white">{item.targetVersion}</strong>
                      </td>
                      <td className="py-3 px-4 align-top font-mono text-[11px] text-slate-700 dark:text-slate-300">
                        {item.cveIds.length > 0 ? item.cveIds.join(', ') : 'Reguläres Update'}
                      </td>
                      <td className="py-3 px-4 align-top">
                        <div className={`font-mono text-[11px] font-semibold ${sev.cls}`}>
                          {sev.text}
                        </div>
                        <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                          {item.summary}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {lastHash && (
            <div className="p-2.5 rounded-lg border border-emerald-500/25 bg-emerald-500/[0.05] text-[11px] font-mono text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
              <FileCheck2 className="w-4 h-4 shrink-0" />
              <span className="truncate">SHA-256: {lastHash}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
