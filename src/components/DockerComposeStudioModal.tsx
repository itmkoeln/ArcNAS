import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Box,
  CheckCircle2,
  Download,
  History,
  RefreshCw,
  RotateCcw,
  Save,
  Terminal,
  X,
} from 'lucide-react';
import type { NasState } from '../types/nas';
import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import {
  buildComposeStudioAuditReport,
  buildInitialComposeStacks,
  parseComposeServices,
  type ComposeStudioStack,
} from '../utils/dockerComposeStudioEngine';
import { appendEvidenceRecord } from '../utils/evidenceVaultStore';
import { sha256HexSync } from '../utils/systemHandoverPassport';
import {
  fetchLiveComposeStudioStatus,
  runLiveComposeStudioAction,
  runLiveEvidenceVaultAction,
  type LiveComposeStudioStatusResponse,
} from '../utils/liveHostClient';

export interface DockerComposeStudioModalProps {
  open: boolean;
  onClose: () => void;
  state: NasState;
  connectionMode?: string;
  adminToken?: string | null;
  onNotify?: (message: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

export const DockerComposeStudioModal: React.FC<DockerComposeStudioModalProps> = ({
  open,
  onClose,
  state,
  connectionMode = 'simulation',
  adminToken = null,
  onNotify,
}) => {
  const [stacks, setStacks] = useState<ComposeStudioStack[]>(() => buildInitialComposeStacks(state));
  const [selectedId, setSelectedId] = useState<string>('');
  const [rightTab, setRightTab] = useState<'yaml' | 'logs' | 'revisions'>('yaml');
  const [liveStatus, setLiveStatus] = useState<LiveComposeStudioStatusResponse | null>(null);
  const [liveLogs, setLiveLogs] = useState<string[] | null>(null);
  const [liveBusy, setLiveBusy] = useState(false);

  const selectedStack = useMemo(
    () => stacks.find((s) => s.id === selectedId) || stacks[0] || null,
    [stacks, selectedId]
  );

  const validation = useMemo(
    () => parseComposeServices(selectedStack?.composeYaml || ''),
    [selectedStack?.composeYaml]
  );

  const loadLive = async () => {
    if (connectionMode !== 'live-host') return;
    setLiveBusy(true);
    try {
      const res = await fetchLiveComposeStudioStatus(adminToken);
      if (res.ok) setLiveStatus(res);
    } catch {
      // fallback to local stacks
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

  const updateSelectedYaml = (nextYaml: string) => {
    if (!selectedStack) return;
    setStacks((prev) =>
      prev.map((s) => (s.id === selectedStack.id ? { ...s, composeYaml: nextYaml } : s))
    );
  };

  const handleDeployStack = async () => {
    if (!selectedStack) return;
    if (!validation.valid) {
      onNotify?.('Compose-YAML enthält Port-Konflikte oder keinen gültigen services:-Block.', 'warning');
      return;
    }
    const newRev = {
      id: `rev-${Date.now().toString(36)}`,
      label: `rev-${selectedStack.revisions.length + 1} (Neu)`,
      createdAt: 'Gerade eben',
      sha256: sha256HexSync(selectedStack.composeYaml),
      composeYaml: selectedStack.composeYaml,
      note: 'Studio-Deployment gespeichert',
    };
    setStacks((prev) =>
      prev.map((s) =>
        s.id === selectedStack.id
          ? { ...s, updatedAt: 'Gerade eben', revisions: [newRev, ...s.revisions] }
          : s
      )
    );
    if (connectionMode === 'live-host') {
      setLiveBusy(true);
      try {
        const res = await runLiveComposeStudioAction(adminToken, {
          action: 'deploy_stack',
          stackName: selectedStack.name,
          composeYaml: selectedStack.composeYaml,
        });
        onNotify?.(String(res.message || `Stack „${selectedStack.name}“ gespeichert.`), 'success');
      } catch (err) {
        onNotify?.(
          err instanceof Error ? err.message : 'Deployment erfordert Root-Kontext.',
          'warning'
        );
      } finally {
        setLiveBusy(false);
      }
    } else {
      onNotify?.(`Compose-Stack „${selectedStack.name}“ als neue Revision gesichert.`, 'success');
    }
  };

  const handleRollback = async (revisionId: string) => {
    if (!selectedStack) return;
    const rev = selectedStack.revisions.find((r) => r.id === revisionId);
    if (!rev) return;
    updateSelectedYaml(rev.composeYaml);
    if (connectionMode === 'live-host') {
      setLiveBusy(true);
      try {
        const res = await runLiveComposeStudioAction(adminToken, {
          action: 'rollback_stack',
          stackName: selectedStack.name,
          targetRevision: rev.label,
        });
        onNotify?.(String(res.message || `Rollback auf ${rev.label} ausgelöst.`), 'success');
      } catch (err) {
        onNotify?.(
          err instanceof Error ? err.message : 'Rollback erfordert Root-Kontext.',
          'warning'
        );
      } finally {
        setLiveBusy(false);
      }
    } else {
      onNotify?.(`Stack „${selectedStack.name}“ auf ${rev.label} zurückgerollt.`, 'success');
    }
  };

  const handleTailLogs = async () => {
    if (!selectedStack) return;
    setRightTab('logs');
    if (connectionMode !== 'live-host') return;
    const targetContainer = validation.services[0]?.name || selectedStack.name;
    setLiveBusy(true);
    try {
      const res = await runLiveComposeStudioAction(adminToken, {
        action: 'tail_logs',
        containerName: targetContainer,
      });
      if (Array.isArray(res.lines)) {
        setLiveLogs(res.lines.map(String));
      }
    } catch {
      setLiveLogs(null);
    } finally {
      setLiveBusy(false);
    }
  };

  const handleExportAudit = async () => {
    const report = buildComposeStudioAuditReport(stacks, state.hostname);
    appendEvidenceRecord({
      kind: 'compose-studio',
      title: `Docker-Compose-Studio (${stacks.length} Stacks)`,
      hostname: state.hostname,
      filename: report.filename,
      summary: `${stacks.length} Stacks · ${validation.services.length} Dienste im Fokus`,
      contentText: report.text,
      source: connectionMode === 'live-host' ? 'live-host' : 'local',
    });
    if (connectionMode === 'live-host') {
      try {
        await runLiveEvidenceVaultAction(adminToken, {
          action: 'record',
          kind: 'compose-studio',
          title: `Docker-Compose-Studio (${stacks.length} Stacks)`,
          filename: report.filename,
          summary: `${stacks.length} Stacks auditiert`,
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
    onNotify?.(`SHA-256 Compose-Audit (${report.filename}) im Nachweis-Tresor gesichert.`, 'success');
  };

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Visuelles Docker-Compose-Studio mit Live-Logs und Rollback"
      onClick={onClose}
    >
      <div
        className="w-full max-w-6xl max-h-[92vh] bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.12] rounded-2xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#0067C0]/10 dark:bg-[#4CC2FF]/10 border border-[#0067C0]/25 dark:border-[#4CC2FF]/25 flex items-center justify-center shrink-0">
              <Box className="w-5 h-5 text-[#0067C0] dark:text-[#4CC2FF]" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white tracking-tight truncate">
                Visuelles Docker-Compose-Studio · Live-Logs &amp; Rollback
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                v{ARCTIS_CURRENT_VERSION} ({ARCTIS_CURRENT_CODENAME}) · {state.hostname} · {stacks.length} Stacks
                {liveStatus ? ` · Live-Container: ${liveStatus.containers.length}` : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {connectionMode === 'live-host' && (
              <button
                type="button"
                onClick={() => void loadLive()}
                disabled={liveBusy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.05]"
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
              className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-white/[0.08]">
          {/* Left: Stack Selector + Parsed Service Topology */}
          <div className="lg:col-span-5 p-5 space-y-4">
            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Compose-Stacks ({stacks.length})
              </div>
              {stacks.map((s) => {
                const active = selectedStack?.id === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(s.id);
                      setLiveLogs(null);
                    }}
                    className={`w-full text-left p-3 rounded-xl border transition-colors ${
                      active
                        ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/[0.05] dark:bg-[#4CC2FF]/[0.06]'
                        : 'border-slate-200 dark:border-white/[0.08] hover:bg-slate-50 dark:hover:bg-white/[0.03]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-slate-900 dark:text-white">
                        {s.name}
                      </span>
                      <span className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400">
                        {s.status} · {s.revisions.length} Rev.
                      </span>
                    </div>
                    <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                      Aktualisiert: {s.updatedAt}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Erkannte Dienste &amp; Port-Guard ({validation.services.length})
              </div>
              {validation.services.map((svc) => (
                <div
                  key={svc.name}
                  className="p-3 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02] space-y-1"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono font-semibold text-slate-900 dark:text-white">{svc.name}</span>
                    <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      {svc.volumesCount} Volumes · {svc.hasHealthcheck ? 'Healthcheck OK' : 'Kein Healthcheck'}
                    </span>
                  </div>
                  <div className="text-[11px] font-mono text-slate-600 dark:text-slate-300 truncate">
                    Image: {svc.image}
                  </div>
                  {svc.ports.length > 0 && (
                    <div className="text-[11px] font-mono text-[#0067C0] dark:text-[#4CC2FF]">
                      Ports: {svc.ports.join(', ')}
                    </div>
                  )}
                </div>
              ))}

              {validation.portConflicts.map((c) => (
                <div
                  key={c}
                  className="p-2.5 rounded-lg border border-red-300 dark:border-red-500/40 bg-red-50 dark:bg-red-500/10 text-xs text-red-700 dark:text-red-300 flex items-center gap-2"
                >
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{c}</span>
                </div>
              ))}
              {validation.warnings.slice(0, 3).map((w) => (
                <div
                  key={w}
                  className="p-2.5 rounded-lg border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/10 text-[11px] text-amber-800 dark:text-amber-300"
                >
                  {w}
                </div>
              ))}
            </div>
          </div>

          {/* Right: YAML Editor / Live Logs / Revision Rollback */}
          <div className="lg:col-span-7 p-5 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-white/[0.06]">
                <button
                  type="button"
                  onClick={() => setRightTab('yaml')}
                  className={`px-3 py-1 rounded-md text-xs font-medium ${
                    rightTab === 'yaml'
                      ? 'bg-white dark:bg-zinc-900 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Compose-YAML
                </button>
                <button
                  type="button"
                  onClick={() => void handleTailLogs()}
                  className={`inline-flex items-center gap-1 px-3 py-1 rounded-md text-xs font-medium ${
                    rightTab === 'logs'
                      ? 'bg-white dark:bg-zinc-900 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <Terminal className="w-3 h-3" />
                  <span>Live-Logs</span>
                </button>
                <button
                  type="button"
                  onClick={() => setRightTab('revisions')}
                  className={`inline-flex items-center gap-1 px-3 py-1 rounded-md text-xs font-medium ${
                    rightTab === 'revisions'
                      ? 'bg-white dark:bg-zinc-900 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <History className="w-3 h-3" />
                  <span>Rollback ({selectedStack?.revisions.length || 0})</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => void handleDeployStack()}
                disabled={!validation.valid || liveBusy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Validieren &amp; Revision speichern</span>
              </button>
            </div>

            {rightTab === 'yaml' && selectedStack && (
              <textarea
                value={selectedStack.composeYaml}
                onChange={(e) => updateSelectedYaml(e.target.value)}
                rows={16}
                spellCheck={false}
                className="w-full flex-1 p-3.5 rounded-xl bg-slate-950 text-slate-100 font-mono text-xs border border-white/[0.1] focus:outline-none focus:border-[#4CC2FF]"
              />
            )}

            {rightTab === 'logs' && selectedStack && (
              <div className="flex-1 p-4 rounded-xl bg-slate-950 text-emerald-300 font-mono text-xs border border-white/[0.1] space-y-1.5 overflow-y-auto max-h-[380px]">
                {(liveLogs || selectedStack.sampleLogs).map((line, i) => (
                  <div key={`${i}-${line.slice(0, 16)}`}>{line}</div>
                ))}
              </div>
            )}

            {rightTab === 'revisions' && selectedStack && (
              <div className="space-y-2.5">
                {selectedStack.revisions.map((rev, idx) => (
                  <div
                    key={rev.id}
                    className="p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/60 dark:bg-white/[0.02] flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
                        {idx === 0 && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />}
                        <span>{rev.label}</span>
                        <span className="font-mono text-[10px] text-slate-500">
                          SHA-256: {rev.sha256.slice(0, 14)}…
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {rev.createdAt} · {rev.note}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleRollback(rev.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-300 dark:border-white/[0.15] text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] shrink-0"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Rollback</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
