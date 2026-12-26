import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowDownToLine,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FileWarning,
  Layers,
  Pause,
  Play,
  Radio,
  RefreshCw,
  Search,
  ShieldCheck,
  Square,
  Terminal,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import {
  fetchLiveJobQueue,
  LiveConnectionMode,
  LiveJobLogStreamEvent,
  runLiveJobAction,
  subscribeJobQueueStream,
  TrackedHostJob,
} from '../utils/liveHostClient';

interface GlobalJobDrawerProps {
  connectionMode: LiveConnectionMode;
  adminToken: string | null;
  primaryPoolName?: string;
  onRequireAuth?: () => void;
  onNotify?: (msg: string) => void;
  onRunningCountChange?: (count: number) => void;
}

function buildPreviewJobs(): TrackedHostJob[] {
  const now = Date.now();
  return [
    {
      id: 'preview-job-1',
      type: 'scrub',
      title: 'ZFS Scrub: tank',
      target: 'tank',
      status: 'running',
      progress: 64,
      startedAt: new Date(now - 14 * 60 * 1000).toISOString(),
      finishedAt: null,
      cancellable: true,
      error: null,
      logLines: [
        '[03:00:02] zpool scrub tank gestartet',
        '[03:06:40] Geprüft: 2.18 TiB / 3.40 TiB · 0 Prüfsummenfehler · 485 MiB/s',
        '[03:13:55] Geprüft: 2.61 TiB / 3.40 TiB · ETA ~4 Min.',
      ],
    },
    {
      id: 'preview-job-2',
      type: 'container-backup',
      title: 'Container-Backup: paperless-ngx',
      target: 'paperless-ngx-2026-12-19.tar.zst',
      status: 'succeeded',
      progress: 100,
      startedAt: new Date(now - 95 * 60 * 1000).toISOString(),
      finishedAt: new Date(now - 93 * 60 * 1000).toISOString(),
      cancellable: false,
      error: null,
      logLines: [
        '[01:35:00] Container pausiert (konsistenter Schnappschuss)',
        '[01:36:42] Archiv erstellt: 1.42 GiB (zstd)',
        '[01:36:45] Container fortgesetzt · Aufbewahrung geprüft (7 behalten)',
      ],
    },
    {
      id: 'preview-job-3',
      type: 'replication',
      title: 'ZFS Replikation: tank/media → arctis-backup-02',
      target: '10.66.66.12:offsite-zfs/media',
      status: 'succeeded',
      progress: 100,
      startedAt: new Date(now - 240 * 60 * 1000).toISOString(),
      finishedAt: new Date(now - 234 * 60 * 1000).toISOString(),
      cancellable: false,
      error: null,
      logLines: [
        '[23:10:00] Inkrementeller Snapshot tank/media@arctis-repl-2026-12-18 erstellt',
        '[23:15:52] Replikation abgeschlossen (4.82 GiB übertragen, 0 Fehler)',
      ],
    },
  ];
}

function classifyLogLine(line: string): 'error' | 'warn' | 'success' | 'normal' {
  const lower = line.toLowerCase();
  if (
    line.startsWith('[stderr]') ||
    lower.includes('error') ||
    lower.includes('fehler') ||
    lower.includes('[crit]') ||
    lower.includes('failed')
  ) {
    return 'error';
  }
  if (lower.includes('warn') || lower.includes('abbruch') || lower.includes('timeout')) {
    return 'warn';
  }
  if (
    lower.includes('erfolgreich') ||
    lower.includes('exit-code 0') ||
    lower.includes('[ok]') ||
    lower.includes('abgeschlossen')
  ) {
    return 'success';
  }
  return 'normal';
}

export const GlobalJobDrawer: React.FC<GlobalJobDrawerProps> = ({
  connectionMode,
  adminToken,
  primaryPoolName = 'tank',
  onRequireAuth,
  onNotify,
  onRunningCountChange,
}) => {
  const isLive = connectionMode === 'live-host';
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<'all' | 'running' | 'failed'>('all');
  // Zero-Mockup Guarantee: never seed preview jobs when connected to a live Arch host
  const [jobs, setJobs] = useState<TrackedHostJob[]>(() => (isLive ? [] : buildPreviewJobs()));
  const [expandedId, setExpandedId] = useState<string | null>(() => (isLive ? null : 'preview-job-1'));
  const [busyId, setBusyId] = useState<string | null>(null);
  const [streamState, setStreamState] = useState<'connecting' | 'live' | 'fallback' | 'offline'>('connecting');
  const [autoScroll, setAutoScroll] = useState(true);
  const [logSearch, setLogSearch] = useState('');
  const [errorsOnly, setErrorsOnly] = useState(false);
  const [copiedJobId, setCopiedJobId] = useState<string | null>(null);
  const [liveLoadedOnce, setLiveLoadedOnce] = useState(!isLive);
  const consoleRef = useRef<HTMLPreElement | null>(null);

  useEffect(() => {
    if (isLive) {
      setJobs((prev) => prev.filter((j) => !j.id.startsWith('preview-job-')));
    } else {
      setJobs((prev) => (prev.length === 0 ? buildPreviewJobs() : prev));
      setLiveLoadedOnce(true);
    }
  }, [isLive]);

  const loadJobs = useCallback(async () => {
    if (!isLive || !adminToken) return;
    try {
      const res = await fetchLiveJobQueue(adminToken);
      const nextJobs = Array.isArray(res.jobs) ? res.jobs : [];
      setJobs(nextJobs);
      setLiveLoadedOnce(true);
      setExpandedId((prev) => prev ?? nextJobs[0]?.id ?? null);
    } catch {
      // Non-fatal in background poll
    }
  }, [adminToken, isLive]);

  // Listen for global open requests (from Strg+K Quick Actions & Mobile Bottom Nav)
  useEffect(() => {
    const handleOpenEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<{ jobId?: string }>).detail;
      setOpen(true);
      if (detail?.jobId) {
        setExpandedId(detail.jobId);
        setAutoScroll(true);
      }
    };
    window.addEventListener('arctis:open-jobs', handleOpenEvent);
    return () => window.removeEventListener('arctis:open-jobs', handleOpenEvent);
  }, []);

  // v2.91.0 Real-Time SSE Job Queue & Line-by-Line Console Stream
  useEffect(() => {
    if (!isLive || !adminToken) return;
    const unsubscribe = subscribeJobQueueStream(adminToken, {
      onStateChange: (nextState) => {
        setStreamState(nextState);
      },
      onSnapshot: (snapshot) => {
        const nextJobs = Array.isArray(snapshot.jobs) ? snapshot.jobs : [];
        setJobs(nextJobs);
        setLiveLoadedOnce(true);
        setExpandedId((prev) => {
          if (prev && nextJobs.some((j) => j.id === prev)) return prev;
          return nextJobs.find((j) => j.status === 'running')?.id ?? nextJobs[0]?.id ?? null;
        });
      },
      onJobUpdate: (updatedJob) => {
        setLiveLoadedOnce(true);
        setJobs((prev) => {
          const exists = prev.some((j) => j.id === updatedJob.id);
          if (exists) {
            return prev.map((j) => (j.id === updatedJob.id ? updatedJob : j));
          }
          return [updatedJob, ...prev].slice(0, 60);
        });
        if (updatedJob.status === 'running') {
          setExpandedId((prev) => prev ?? updatedJob.id);
        }
      },
      onJobLog: (entry: LiveJobLogStreamEvent) => {
        setJobs((prev) =>
          prev.map((j) => {
            if (j.id !== entry.jobId) return j;
            const nextLines = [...(j.logLines || []), entry.line].slice(-300);
            return {
              ...j,
              progress: typeof entry.progress === 'number' ? entry.progress : j.progress,
              logLines: nextLines,
            };
          })
        );
      },
    });
    return () => {
      unsubscribe();
    };
  }, [adminToken, isLive]);

  // Adaptive HTTP fallback poll ONLY if SSE falls back (never double-polls during active SSE!)
  useEffect(() => {
    if (!isLive || !adminToken) return;
    if (streamState === 'live' || streamState === 'offline') return;
    void loadJobs();
    const timer = window.setInterval(() => void loadJobs(), open ? 3500 : 12000);
    return () => window.clearInterval(timer);
  }, [adminToken, isLive, loadJobs, open, streamState]);

  const runningCount = useMemo(() => jobs.filter((j) => j.status === 'running').length, [jobs]);
  const failedCount = useMemo(() => jobs.filter((j) => j.status === 'failed').length, [jobs]);

  useEffect(() => {
    onRunningCountChange?.(runningCount);
  }, [onRunningCountChange, runningCount]);

  const visibleJobs = useMemo(
    () =>
      jobs.filter((j) => {
        if (filter === 'running') return j.status === 'running';
        if (filter === 'failed') return j.status === 'failed';
        return true;
      }),
    [filter, jobs]
  );

  const activeExpandedJob = useMemo(
    () => visibleJobs.find((j) => j.id === expandedId) ?? null,
    [expandedId, visibleJobs]
  );

  // Auto-scroll active console to bottom whenever new SSE log lines stream in
  useEffect(() => {
    if (!open || !autoScroll || !consoleRef.current) return;
    consoleRef.current.scrollTop = consoleRef.current.scrollHeight;
  }, [open, autoScroll, activeExpandedJob?.logLines?.length]);

  const handleConsoleScroll = () => {
    const el = consoleRef.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 28;
    if (!nearBottom && autoScroll) setAutoScroll(false);
    if (nearBottom && !autoScroll) setAutoScroll(true);
  };

  const handleCopyLog = async (job: TrackedHostJob) => {
    const text = (job.logLines || []).join('\n');
    try {
      await navigator.clipboard.writeText(text || 'Keine Protokollausgabe.');
      setCopiedJobId(job.id);
      window.setTimeout(() => setCopiedJobId((cur) => (cur === job.id ? null : cur)), 1800);
      onNotify?.('Job-Protokoll in die Zwischenablage kopiert.');
    } catch {
      onNotify?.('Kopieren in die Zwischenablage nicht möglich.');
    }
  };

  const handleDownloadLog = (job: TrackedHostJob) => {
    const header = `# ArctisOS Live-Job Log\n# Job: ${job.title}\n# Ziel: ${job.target}\n# Status: ${job.status}\n# Start: ${job.startedAt}\n\n`;
    const body = (job.logLines || []).join('\n');
    const blob = new Blob([header + body], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${job.id.replace(/[^a-zA-Z0-9._-]/g, '_')}.log`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleAction = async (payload: {
    action: 'cancel' | 'clear_finished' | 'quick_job';
    id?: string;
    kind?: string;
    poolName?: string;
  }) => {
    setBusyId(payload.id || payload.kind || payload.action);
    try {
      if (!isLive) {
        if (payload.action === 'cancel' && payload.id) {
          setJobs((prev) =>
            prev.map((j) =>
              j.id === payload.id
                ? {
                    ...j,
                    status: 'cancelled',
                    cancellable: false,
                    finishedAt: new Date().toISOString(),
                    logLines: [...j.logLines, 'Vom Administrator abgebrochen (Vorschau).'],
                  }
                : j
            )
          );
          onNotify?.('Laufender Job abgebrochen (Vorschau).');
        } else if (payload.action === 'clear_finished') {
          setJobs((prev) => prev.filter((j) => j.status === 'running'));
          onNotify?.('Abgeschlossene Jobs entfernt.');
        } else if (payload.action === 'quick_job') {
          const id = `preview-job-${Date.now()}`;
          const titles: Record<string, string> = {
            zfs_scrub: `ZFS Scrub: ${payload.poolName || primaryPoolName}`,
            pacman_check: 'Arch-Linux Paket-Update-Prüfung',
            preflight_scan: 'Host Pre-Flight Systemdiagnose',
            journal_errors: 'Systemd Journal-Fehlerdiagnose',
          };
          const newJob: TrackedHostJob = {
            id,
            type: payload.kind === 'zfs_scrub' ? 'scrub' : payload.kind === 'preflight_scan' ? 'preflight' : 'pacman',
            title: titles[payload.kind || ''] || 'Hintergrund-Aufgabe',
            target: payload.kind === 'zfs_scrub' ? payload.poolName || primaryPoolName : 'localhost',
            status: 'running',
            progress: 24,
            startedAt: new Date().toISOString(),
            finishedAt: null,
            cancellable: true,
            error: null,
            logLines: [
              `[${new Date().toLocaleTimeString('de-DE')}] Gestartet: ${titles[payload.kind || ''] || 'Live-Job'}`,
              `[${new Date().toLocaleTimeString('de-DE')}] Live-Konsolenstream aktiv (Vorschau)…`,
            ],
          };
          setJobs((prev) => [newJob, ...prev]);
          setExpandedId(id);
          setAutoScroll(true);
          onNotify?.(`${newJob.title} gestartet (Vorschau).`);
        }
        return;
      }
      if (!adminToken) {
        onRequireAuth?.();
        return;
      }
      const res = await runLiveJobAction(adminToken, payload);
      onNotify?.(res.message);
      if (res.job?.id) {
        setExpandedId(res.job.id);
        setAutoScroll(true);
      }
      if (streamState !== 'live') {
        await loadJobs();
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Job-Aktion fehlgeschlagen.';
      if (msg === 'AUTH_REQUIRED' || msg === 'ROOT_CONTEXT_REQUIRED') {
        onRequireAuth?.();
      }
      onNotify?.(msg);
    } finally {
      setBusyId(null);
    }
  };

  const streamLabel = !isLive
    ? 'Vorschau'
    : !adminToken
    ? 'Login erforderlich'
    : streamState === 'live'
    ? 'SSE Echtzeit'
    : streamState === 'offline'
    ? 'Offline'
    : streamState === 'connecting'
    ? 'Verbindet…'
    : 'Polling-Fallback';

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title="Interaktiver Live-Job-Monitor & Echtzeit-Konsole"
        aria-label="Live-Job-Monitor öffnen"
        className={`h-8 px-2 rounded-md inline-flex items-center gap-1.5 text-[11px] font-mono tabular-nums transition-colors whitespace-nowrap shrink-0 ${
          runningCount > 0
            ? 'text-[#0067C0] dark:text-[#4CC2FF] hover:bg-[#0077e6]/12 font-semibold'
            : failedCount > 0
            ? 'text-red-600 dark:text-red-400 hover:bg-red-500/10 font-semibold'
            : 'text-slate-600 dark:text-slate-300 hover:bg-black/[0.06] dark:hover:bg-white/[0.1]'
        }`}
      >
        <Layers className="w-3.5 h-3.5" />
        <span className="hidden xl:inline">
          {runningCount > 0 ? `${runningCount} aktiv` : 'Jobs'}
        </span>
        {runningCount > 0 && <span className="xl:hidden">{runningCount}</span>}
      </button>

      {open && (
        <div
          className="fixed inset-0 z-[85] bg-black/60 backdrop-blur-xs flex justify-end"
          onClick={() => setOpen(false)}
        >
          <aside
            data-arctis-drawer
            className="w-full max-w-2xl h-full bg-white/92 dark:bg-[#0A0A0A]/92 border-l border-slate-200 dark:border-white/12 flex flex-col shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-900/10 dark:border-white/10 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Terminal className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />
                  <h2 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-white truncate">
                    Live-Job-Monitor & Echtzeit-Konsole
                  </h2>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] font-mono tabular-nums text-slate-500 dark:text-zinc-400">
                  <span className="inline-flex items-center gap-1.5">
                    <Radio
                      className={`w-3 h-3 ${
                        streamState === 'live' && isLive
                          ? 'text-emerald-500'
                          : streamState === 'offline'
                          ? 'text-amber-500'
                          : 'text-slate-400'
                      }`}
                    />
                    {streamLabel}
                  </span>
                  <span>·</span>
                  <span>{runningCount} aktiv</span>
                  <span>·</span>
                  <span className={failedCount > 0 ? 'text-red-500 dark:text-red-400' : ''}>
                    {failedCount} Fehler
                  </span>
                  <span>·</span>
                  <span>{jobs.length} gesamt</span>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => void loadJobs()}
                  title="Job-Liste synchronisieren"
                  aria-label="Job-Liste synchronisieren"
                  className="min-w-[38px] min-h-[38px] rounded-lg border border-slate-900/12 dark:border-white/14 inline-flex items-center justify-center text-slate-600 dark:text-zinc-300 hover:border-[#0067C0]/60 dark:hover:border-[#4CC2FF]/60 hover:bg-slate-900/[0.05] dark:hover:bg-white/10"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Schließen"
                  className="min-w-[38px] min-h-[38px] rounded-lg border border-slate-900/12 dark:border-white/14 inline-flex items-center justify-center text-slate-600 dark:text-zinc-300 hover:border-[#0067C0]/60 dark:hover:border-[#4CC2FF]/60 hover:bg-slate-900/[0.05] dark:hover:bg-white/10"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Filter & Quick-Launch Toolbar */}
            <div className="px-4 sm:px-5 py-3 border-b border-slate-900/10 dark:border-white/10 flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-900/[0.06] dark:bg-white/[0.06] border border-slate-900/10 dark:border-white/[0.12]">
                {(['all', 'running', 'failed'] as const).map((tabId) => (
                  <button
                    key={tabId}
                    type="button"
                    onClick={() => setFilter(tabId)}
                    className={`px-2.5 py-1.5 text-xs rounded-md font-medium transition-colors whitespace-nowrap shrink-0 ${
                      filter === tabId
                        ? 'bg-white dark:bg-white/[0.14] text-[#0067C0] dark:text-[#4CC2FF] font-semibold shadow-2xs border border-slate-900/10 dark:border-[#4CC2FF]/35'
                        : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {tabId === 'all' ? 'Alle' : tabId === 'running' ? `Aktiv (${runningCount})` : `Fehler (${failedCount})`}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={busyId !== null}
                  onClick={() => void handleAction({ action: 'quick_job', kind: 'pacman_check' })}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/10 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Play className="w-3 h-3" />
                  Updates
                </button>
                <button
                  type="button"
                  disabled={busyId !== null}
                  onClick={() =>
                    void handleAction({ action: 'quick_job', kind: 'zfs_scrub', poolName: primaryPoolName })
                  }
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/10 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Activity className="w-3 h-3" />
                  Scrub
                </button>
                <button
                  type="button"
                  disabled={busyId !== null}
                  onClick={() => void handleAction({ action: 'quick_job', kind: 'preflight_scan' })}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/10 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <ShieldCheck className="w-3 h-3" />
                  Pre-Flight
                </button>
                <button
                  type="button"
                  disabled={busyId !== null}
                  onClick={() => void handleAction({ action: 'quick_job', kind: 'journal_errors' })}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/10 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <FileWarning className="w-3 h-3" />
                  Journal
                </button>
                <button
                  type="button"
                  disabled={busyId !== null}
                  onClick={() => void handleAction({ action: 'clear_finished' })}
                  title="Abgeschlossene Jobs leeren"
                  aria-label="Abgeschlossene Jobs leeren"
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-white/10 text-slate-500 hover:text-slate-900 dark:hover:text-white shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Job Queue & Interactive Live Console */}
            <div className="flex-1 overflow-y-auto divide-y divide-slate-200 dark:divide-white/10">
              {isLive && !adminToken ? (
                <div className="p-8 text-center">
                  <p className="text-sm font-medium text-slate-900 dark:text-white">
                    Admin-Anmeldung für Echtzeit-Job-Stream erforderlich
                  </p>
                  <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                    Melde dich am Arch-Host an, um laufende Systemprozesse und Live-Konsolenausgaben einzusehen.
                  </p>
                  {onRequireAuth && (
                    <button
                      type="button"
                      onClick={() => onRequireAuth()}
                      className="mt-4 px-4 min-h-[40px] rounded-lg bg-[#0077e6] hover:bg-[#0064c4] text-white text-xs font-semibold whitespace-nowrap"
                    >
                      Am Live-Host anmelden
                    </button>
                  )}
                </div>
              ) : !liveLoadedOnce ? (
                <div className="p-8 space-y-3">
                  <div className="h-14 rounded-lg bg-slate-100 dark:bg-white/[0.05] animate-pulse" />
                  <div className="h-14 rounded-lg bg-slate-100 dark:bg-white/[0.05] animate-pulse" />
                </div>
              ) : visibleJobs.length === 0 ? (
                <div className="p-10 text-center">
                  <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                    Keine Hintergrund-Jobs in dieser Ansicht vorhanden.
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Starte oben direkt einen Update-Check, ZFS-Scrub oder Pre-Flight-Scan, um die Echtzeit-Konsole zu verfolgen.
                  </p>
                </div>
              ) : (
                visibleJobs.map((job) => {
                  const expanded = expandedId === job.id;
                  const rawLines = job.logLines && job.logLines.length > 0 ? job.logLines : [];
                  const filteredLines = expanded
                    ? rawLines.filter((line) => {
                        if (errorsOnly && classifyLogLine(line) !== 'error' && classifyLogLine(line) !== 'warn') {
                          return false;
                        }
                        if (logSearch.trim() && !line.toLowerCase().includes(logSearch.trim().toLowerCase())) {
                          return false;
                        }
                        return true;
                      })
                    : [];

                  return (
                    <div key={job.id} className="p-4">
                      <div className="flex items-start justify-between gap-3">
                        <button
                          type="button"
                          onClick={() => {
                            setExpandedId(expanded ? null : job.id);
                            setAutoScroll(true);
                          }}
                          className="min-w-0 flex-1 text-left"
                        >
                          <div className="flex items-center gap-2 text-sm font-medium text-slate-900 dark:text-white">
                            {job.status === 'running' ? (
                              <Activity className="w-4 h-4 text-[#0077e6] dark:text-[#4CC2FF] shrink-0" />
                            ) : job.status === 'succeeded' ? (
                              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            ) : (
                              <XCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
                            )}
                            <span className="truncate">{job.title}</span>
                          </div>
                          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums flex flex-wrap items-center gap-2">
                            <span>{job.target}</span>
                            <span>·</span>
                            <span>
                              {job.status === 'running'
                                ? `Läuft (${job.progress} %)`
                                : job.status === 'succeeded'
                                ? 'Erfolgreich'
                                : job.status === 'cancelled'
                                ? 'Abgebrochen'
                                : 'Fehlgeschlagen'}
                            </span>
                            <span>·</span>
                            <span>{new Date(job.startedAt).toLocaleTimeString('de-DE')}</span>
                            <span>·</span>
                            <span>{rawLines.length} Zeilen</span>
                          </div>
                        </button>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {job.status === 'running' && job.cancellable && (
                            <button
                              type="button"
                              disabled={busyId === job.id}
                              onClick={() => void handleAction({ action: 'cancel', id: job.id })}
                              className="px-2.5 min-h-[34px] rounded-md border border-red-300 dark:border-red-500/30 text-xs text-red-700 dark:text-red-400 hover:bg-red-500/10 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                            >
                              <Square className="w-3 h-3" />
                              Stopp
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setExpandedId(expanded ? null : job.id);
                              setAutoScroll(true);
                            }}
                            className="min-w-[34px] min-h-[34px] rounded-md border border-slate-200 dark:border-white/10 inline-flex items-center justify-center text-slate-500 hover:text-slate-900 dark:hover:text-white"
                            aria-label="Konsole umschalten"
                          >
                            {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      </div>

                      {job.status === 'running' && (
                        <div className="mt-2.5 h-1.5 w-full rounded-full bg-slate-100 dark:bg-white/10 overflow-hidden">
                          <div
                            className="h-full bg-[#0077e6] dark:bg-[#4CC2FF] transition-all duration-300"
                            style={{ width: `${Math.max(8, job.progress)}%` }}
                          />
                        </div>
                      )}

                      {job.error && (
                        <div className="mt-2 text-xs text-red-600 dark:text-red-400 font-mono">
                          Fehler: {job.error}
                        </div>
                      )}

                      {expanded && (
                        <div className="mt-3 rounded-xl border border-slate-200 dark:border-white/10 overflow-hidden bg-slate-950">
                          {/* Console Controls Bar */}
                          <div className="px-3 py-2 border-b border-white/10 bg-black/60 flex flex-wrap items-center justify-between gap-2">
                            <div className="relative flex-1 min-w-[140px]">
                              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                              <input
                                type="text"
                                value={logSearch}
                                onChange={(e) => setLogSearch(e.target.value)}
                                placeholder="Ausgabe filtern…"
                                className="w-full h-7 pl-8 pr-2 rounded-md bg-white/[0.06] border border-white/10 text-[11px] font-mono text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-[#4CC2FF]"
                              />
                            </div>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => setErrorsOnly((v) => !v)}
                                className={`px-2 h-7 rounded-md text-[11px] font-mono transition-colors whitespace-nowrap shrink-0 ${
                                  errorsOnly
                                    ? 'bg-red-500/20 text-red-300 border border-red-500/40'
                                    : 'text-slate-400 hover:text-white border border-white/10'
                                }`}
                              >
                                Fehler/Warn
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const next = !autoScroll;
                                  setAutoScroll(next);
                                  if (next && consoleRef.current) {
                                    consoleRef.current.scrollTop = consoleRef.current.scrollHeight;
                                  }
                                }}
                                title={autoScroll ? 'Auto-Scroll pausieren' : 'Auto-Scroll fortsetzen'}
                                className={`px-2 h-7 rounded-md text-[11px] font-mono inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 ${
                                  autoScroll
                                    ? 'bg-[#0077e6]/25 text-[#4CC2FF] border border-[#4CC2FF]/40'
                                    : 'text-slate-400 hover:text-white border border-white/10'
                                }`}
                              >
                                {autoScroll ? <Pause className="w-3 h-3" /> : <ArrowDownToLine className="w-3 h-3" />}
                                {autoScroll ? 'Folgt' : 'Pausiert'}
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleCopyLog(job)}
                                title="Log kopieren"
                                aria-label="Log kopieren"
                                className="w-7 h-7 rounded-md border border-white/10 inline-flex items-center justify-center text-slate-400 hover:text-white"
                              >
                                {copiedJobId === job.id ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDownloadLog(job)}
                                title="Als .log herunterladen"
                                aria-label="Als .log herunterladen"
                                className="w-7 h-7 rounded-md border border-white/10 inline-flex items-center justify-center text-slate-400 hover:text-white"
                              >
                                <Download className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {/* Live Console Output */}
                          <pre
                            ref={consoleRef}
                            onScroll={handleConsoleScroll}
                            className="p-3 text-[11px] font-mono tabular-nums overflow-x-auto max-h-64 overflow-y-auto leading-relaxed space-y-0.5"
                          >
                            {filteredLines.length === 0 ? (
                              <span className="text-slate-500">
                                {rawLines.length === 0
                                  ? 'Warte auf erste Konsolenausgabe vom Host…'
                                  : 'Keine Zeilen entsprechen dem aktiven Filter.'}
                              </span>
                            ) : (
                              filteredLines.map((line, idx) => {
                                const tone = classifyLogLine(line);
                                const toneClass =
                                  tone === 'error'
                                    ? 'text-red-400'
                                    : tone === 'warn'
                                    ? 'text-amber-300'
                                    : tone === 'success'
                                    ? 'text-emerald-400'
                                    : 'text-slate-200';
                                return (
                                  <div key={`${job.id}-${idx}`} className="flex gap-2.5">
                                    <span className="text-slate-600 select-none w-6 text-right shrink-0">
                                      {idx + 1}
                                    </span>
                                    <span className={`${toneClass} whitespace-pre-wrap break-all`}>{line}</span>
                                  </div>
                                );
                              })
                            )}
                          </pre>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </aside>
        </div>
      )}
    </>
  );
};
