import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Layers,
  Maximize2,
  Minimize2,
  Play,
  RefreshCw,
  Search,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import {
  executeHostTerminal,
  fetchLiveJobQueue,
  fetchLiveUnifiedLogSearch,
  LiveConnectionMode,
  runLiveJobAction,
  TrackedHostJob,
  UnifiedLogSearchItem,
} from '../utils/liveHostClient';

export interface GlobalLiveConsoleDrawerProps {
  open: boolean;
  onClose: () => void;
  connectionMode: LiveConnectionMode;
  adminToken: string | null;
  hostname?: string;
  primaryPoolName?: string;
  onRequireAuth?: () => void;
  onNotify?: (msg: string) => void;
  initialTab?: 'console' | 'jobs' | 'logs';
}

interface ConsoleEntry {
  id: string;
  cmd: string;
  output: string;
  at: string;
  tone: 'ok' | 'err';
}

const QUICK_CHIPS = [
  'zpool status',
  'lsblk -f',
  'df -h',
  'systemctl --failed',
  'uname -a',
];

function buildPreviewCommandOutput(cmd: string, hostname: string, pool: string): string {
  const c = cmd.trim();
  if (c === 'zpool status' || c.startsWith('zpool status ')) {
    return [
      `  pool: ${pool}`,
      ` state: ONLINE`,
      `  scan: scrub repaired 0B in 01:42:10 with 0 errors on Sun Dec 20 03:42:10 2026`,
      `config:`,
      `        NAME        STATE     READ WRITE CKSUM`,
      `        ${pool.padEnd(10)}  ONLINE       0     0     0`,
      `          raidz1-0  ONLINE       0     0     0`,
      `            sda     ONLINE       0     0     0`,
      `            sdb     ONLINE       0     0     0`,
      `            sdc     ONLINE       0     0     0`,
      `            sdd     ONLINE       0     0     0`,
      `errors: No known data errors`,
    ].join('\n');
  }
  if (c.startsWith('lsblk')) {
    return [
      `NAME        FSTYPE     LABEL      MOUNTPOINTS`,
      `nvme0n1p1   vfat       EFI        /boot`,
      `nvme0n1p2   btrfs      arctisroot /`,
      `sda         zfs_member ${pool}`,
      `sdb         zfs_member ${pool}`,
      `sdc         zfs_member ${pool}`,
      `sdd         zfs_member ${pool}`,
    ].join('\n');
  }
  if (c.startsWith('df')) {
    return [
      `Filesystem      Size  Used Avail Use% Mounted on`,
      `/dev/nvme0n1p2  465G   38G  422G   9% /`,
      `${pool}/daten      22T   14T  7.6T  65% /mnt/${pool}/daten`,
      `${pool}/backups    22T  3.8T  7.6T  33% /mnt/${pool}/backups`,
    ].join('\n');
  }
  if (c.startsWith('systemctl')) {
    return `0 loaded units listed.\nAlle ArctisOS Kerndienste (arctis-server, smbd, nfs-server, docker, zfs-zed) laufen fehlerfrei.`;
  }
  if (c.startsWith('uname')) {
    return `Linux ${hostname} 6.12.6-arch1-1 #1 SMP PREEMPT_DYNAMIC x86_64 GNU/Linux`;
  }
  return `[Vorschau @ ${hostname}] Befehl „${c}“ quittiert. Im Live-Host-Modus wird die Ausgabe direkt vom Arch-Linux-Server gestreamt.`;
}

function buildPreviewDockedJobs(pool: string): TrackedHostJob[] {
  const now = Date.now();
  return [
    {
      id: 'dock-job-scrub',
      type: 'scrub',
      title: `ZFS Scrub: ${pool}`,
      target: pool,
      status: 'running',
      progress: 68,
      startedAt: new Date(now - 12 * 60000).toISOString(),
      finishedAt: null,
      cancellable: true,
      error: null,
      logLines: [
        `[03:00:02] zpool scrub ${pool} gestartet`,
        `[03:11:45] Geprüft: 2.34 TiB / 3.40 TiB · 0 Prüfsummenfehler · 492 MiB/s`,
      ],
    },
    {
      id: 'dock-job-preflight',
      type: 'preflight',
      title: 'Host Pre-Flight Systemdiagnose',
      target: 'arch-host',
      status: 'succeeded',
      progress: 100,
      startedAt: new Date(now - 45 * 60000).toISOString(),
      finishedAt: new Date(now - 44 * 60000).toISOString(),
      cancellable: false,
      error: null,
      logLines: [
        '[OK] Kein hängender Pacman-Lock (/var/lib/pacman/db.lck)',
        '[OK] /boot frei: 842 MiB · Keyring & ZFS-Module synchron',
      ],
    },
  ];
}

function buildPreviewUnifiedLogs(hostname: string, pool: string): UnifiedLogSearchItem[] {
  const now = Date.now();
  return [
    {
      id: 'prev-log-1',
      timestamp: new Date(now - 120_000).toISOString(),
      source: 'audit',
      severity: 'INFO',
      category: 'backup',
      actor: 'admin',
      action: 'restore_drill:run_drill',
      target: `/mnt/${pool}/documents`,
      message: '12 Dateien isoliert wiederhergestellt & per SHA-256 bytegenau verifiziert.',
    },
    {
      id: 'prev-log-2',
      timestamp: new Date(now - 540_000).toISOString(),
      source: 'audit',
      severity: 'INFO',
      category: 'security',
      actor: 'admin',
      action: 'nginx_proxy:probe_vhost',
      target: 'http://127.0.0.1:8096',
      message: 'Erreichbarkeitstest OK: HTTP 200 in 9 ms (jellyfin.nas.local).',
    },
    {
      id: 'prev-log-3',
      timestamp: new Date(now - 1_800_000).toISOString(),
      source: 'incidents',
      severity: 'WARN',
      category: 'security',
      actor: 'system',
      action: 'tls_expiry_notice',
      target: 'vault.nas.local',
      message: 'TLS-Zertifikat läuft in 19 Tagen ab — Auto-Erneuerung empfohlen.',
    },
    {
      id: 'prev-log-4',
      timestamp: new Date(now - 3_600_000).toISOString(),
      source: 'journal',
      severity: 'INFO',
      category: 'systemd',
      actor: 'zfs-zed.service',
      action: 'journal',
      target: pool,
      message: `${hostname}: zpool scrub ${pool} abgeschlossen (0 Prüfsummenfehler).`,
    },
    {
      id: 'prev-log-5',
      timestamp: new Date(now - 7_200_000).toISOString(),
      source: 'incidents',
      severity: 'ERROR',
      category: 'network',
      actor: 'system',
      action: 'ssh_auth_blocked',
      target: 'nftables',
      message: '5 fehlgeschlagene SSH-Logins von 198.51.100.42 durch IPS-Regel temporär blockiert.',
    },
  ];
}

export const GlobalLiveConsoleDrawer: React.FC<GlobalLiveConsoleDrawerProps> = ({
  open,
  onClose,
  connectionMode,
  adminToken,
  hostname = 'arctisos-nas',
  primaryPoolName = 'tank',
  onRequireAuth,
  onNotify,
  initialTab = 'console',
}) => {
  const [activeTab, setActiveTab] = useState<'console' | 'jobs' | 'logs'>(initialTab);
  const [tall, setTall] = useState(false);
  const [command, setCommand] = useState('');
  const [history, setHistory] = useState<string[]>(['zpool status', 'df -h']);
  const [historyIdx, setHistoryIdx] = useState<number>(-1);
  const [runningCmd, setRunningCmd] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [entries, setEntries] = useState<ConsoleEntry[]>([
    {
      id: 'welcome',
      cmd: 'uname -a',
      output: buildPreviewCommandOutput('uname -a', hostname, primaryPoolName),
      at: 'Bereit',
      tone: 'ok',
    },
  ]);

  const [jobs, setJobs] = useState<TrackedHostJob[]>(() => buildPreviewDockedJobs(primaryPoolName));
  const [jobsLoading, setJobsLoading] = useState(false);
  const [busyJobAction, setBusyJobAction] = useState<string | null>(null);
  const [expandedJobId, setExpandedJobId] = useState<string | null>('dock-job-scrub');
  const [logQuery, setLogQuery] = useState('');
  const [logSource, setLogSource] = useState<'all' | 'audit' | 'incidents' | 'journal'>('all');
  const [logSeverity, setLogSeverity] = useState<'all' | 'INFO' | 'WARN' | 'ERROR'>('all');
  const [logItems, setLogItems] = useState<UnifiedLogSearchItem[]>(() =>
    buildPreviewUnifiedLogs(hostname, primaryPoolName)
  );
  const [logsLoading, setLogsLoading] = useState(false);
  const outputRef = useRef<HTMLDivElement | null>(null);

  const isLive = connectionMode === 'live-host';

  const refreshUnifiedLogs = useCallback(
    async (qOverride?: string, srcOverride?: 'all' | 'audit' | 'incidents' | 'journal', sevOverride?: 'all' | 'INFO' | 'WARN' | 'ERROR') => {
      const qVal = (qOverride ?? logQuery).trim();
      const srcVal = srcOverride ?? logSource;
      const sevVal = sevOverride ?? logSeverity;
      if (!isLive) {
        const base = buildPreviewUnifiedLogs(hostname, primaryPoolName);
        const qLow = qVal.toLowerCase();
        setLogItems(
          base.filter((it) => {
            if (srcVal !== 'all' && it.source !== srcVal) return false;
            if (sevVal !== 'all' && it.severity !== sevVal) return false;
            if (qLow) {
              const hay = `${it.message} ${it.action} ${it.target} ${it.category} ${it.actor} ${it.source}`.toLowerCase();
              if (!hay.includes(qLow)) return false;
            }
            return true;
          })
        );
        return;
      }
      if (!adminToken) return;
      setLogsLoading(true);
      try {
        const res = await fetchLiveUnifiedLogSearch(adminToken, {
          q: qVal,
          source: srcVal,
          severity: sevVal,
          limit: 80,
        });
        if (Array.isArray(res.items)) setLogItems(res.items);
      } catch {
        // keep last results on transient error
      } finally {
        setLogsLoading(false);
      }
    },
    [isLive, adminToken, hostname, primaryPoolName, logQuery, logSource, logSeverity]
  );

  const refreshJobs = useCallback(async () => {
    if (!isLive) {
      setJobs((prev) => (prev.length > 0 ? prev : buildPreviewDockedJobs(primaryPoolName)));
      return;
    }
    if (!adminToken) return;
    setJobsLoading(true);
    try {
      const res = await fetchLiveJobQueue(adminToken);
      if (Array.isArray(res.jobs)) setJobs(res.jobs);
    } catch {
      // keep previous list on transient error
    } finally {
      setJobsLoading(false);
    }
  }, [isLive, adminToken, primaryPoolName]);

  useEffect(() => {
    if (!open) return;
    if (activeTab === 'jobs') {
      void refreshJobs();
    } else if (activeTab === 'logs') {
      void refreshUnifiedLogs();
    }
  }, [open, activeTab, refreshJobs, refreshUnifiedLogs]);

  useEffect(() => {
    if (!open || typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (outputRef.current) {
      outputRef.current.scrollTop = outputRef.current.scrollHeight;
    }
  }, [entries]);

  const runCommand = async (rawCmd?: string) => {
    const cmd = (rawCmd ?? command).trim();
    if (!cmd) return;
    if (cmd === 'clear') {
      setEntries([]);
      setCommand('');
      return;
    }
    setHistory((prev) => [cmd, ...prev.filter((h) => h !== cmd)].slice(0, 30));
    setHistoryIdx(-1);
    setCommand('');
    setRunningCmd(true);
    const nowLabel = new Date().toLocaleTimeString('de-DE');

    try {
      if (!isLive) {
        const output = buildPreviewCommandOutput(cmd, hostname, primaryPoolName);
        setEntries((prev) => [
          ...prev.slice(-24),
          { id: `${Date.now()}-${Math.random()}`, cmd, output, at: nowLabel, tone: 'ok' },
        ]);
        return;
      }
      if (!adminToken) {
        onRequireAuth?.();
        setEntries((prev) => [
          ...prev.slice(-24),
          {
            id: `${Date.now()}-${Math.random()}`,
            cmd,
            output: 'Admin-Anmeldung erforderlich, um Befehle auf dem Live-Host auszuführen.',
            at: nowLabel,
            tone: 'err',
          },
        ]);
        return;
      }
      const output = await executeHostTerminal(adminToken, cmd);
      setEntries((prev) => [
        ...prev.slice(-24),
        { id: `${Date.now()}-${Math.random()}`, cmd, output: output || '(keine Ausgabe)', at: nowLabel, tone: 'ok' },
      ]);
    } catch (err) {
      setEntries((prev) => [
        ...prev.slice(-24),
        {
          id: `${Date.now()}-${Math.random()}`,
          cmd,
          output: err instanceof Error ? err.message : 'Befehl fehlgeschlagen.',
          at: nowLabel,
          tone: 'err',
        },
      ]);
    } finally {
      setRunningCmd(false);
    }
  };

  const triggerQuickJob = async (
    actionKey: 'preflight_scan' | 'pacman_check' | 'start_scrub' | 'journal_errors',
    label: string
  ) => {
    setBusyJobAction(actionKey);
    try {
      if (!isLive) {
        const previewJob: TrackedHostJob = {
          id: `dock-preview-${Date.now()}`,
          type: actionKey,
          title: label,
          target: actionKey === 'start_scrub' ? primaryPoolName : hostname,
          status: 'succeeded',
          progress: 100,
          startedAt: new Date().toISOString(),
          finishedAt: new Date().toISOString(),
          cancellable: false,
          error: null,
          logLines: [
            `[${new Date().toLocaleTimeString('de-DE')}] ${label} gestartet (Vorschau)`,
            `[OK] Keine Fehler gemeldet · Ziel ${actionKey === 'start_scrub' ? primaryPoolName : hostname}`,
          ],
        };
        setJobs((prev) => [previewJob, ...prev.slice(0, 14)]);
        setExpandedJobId(previewJob.id);
        onNotify?.(`${label} im Vorschaumodus ausgeführt.`);
        return;
      }
      if (!adminToken) {
        onRequireAuth?.();
        return;
      }
      const kind = actionKey === 'start_scrub' ? 'zfs_scrub' : actionKey;
      const payload =
        kind === 'zfs_scrub'
          ? { action: 'quick_job' as const, kind, poolName: primaryPoolName }
          : { action: 'quick_job' as const, kind };
      const res = await runLiveJobAction(adminToken, payload);
      if (res.job) {
        setJobs((prev) => [res.job!, ...prev.filter((j) => j.id !== res.job!.id)].slice(0, 20));
        setExpandedJobId(res.job.id);
      } else {
        void refreshJobs();
      }
      onNotify?.(res.message || `${label} gestartet.`);
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : `${label} fehlgeschlagen.`);
    } finally {
      setBusyJobAction(null);
    }
  };

  if (!open) return null;

  const activeJobsCount = jobs.filter((j) => j.status === 'running').length;

  return (
    <aside
      data-arctis-drawer
      role="region"
      aria-label="Andockbare globale Live-Konsole und Job-Leiste"
      className={`fixed inset-x-0 bottom-0 z-[90] border-t border-slate-300 dark:border-white/[0.14] bg-white/95 dark:bg-[#050505]/94 backdrop-blur-2xl shadow-2xl flex flex-col transition-all ${
        tall ? 'h-[390px]' : 'h-[244px]'
      }`}
    >
      {/* Top Dock Bar */}
      <div className="h-9 px-3 border-b border-slate-900/10 dark:border-white/[0.1] flex items-center justify-between gap-2 shrink-0 bg-slate-900/[0.03] dark:bg-white/[0.03]">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setActiveTab('console')}
            className={`h-7 px-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
              activeTab === 'console'
                ? 'bg-[#0067C0] dark:bg-[#0077e6] text-white font-semibold'
                : 'text-slate-600 dark:text-zinc-300 hover:bg-black/[0.05] dark:hover:bg-white/[0.08]'
            }`}
          >
            <Terminal className="w-3.5 h-3.5" />
            Schnell-Konsole
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('jobs')}
            className={`h-7 px-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
              activeTab === 'jobs'
                ? 'bg-[#0067C0] dark:bg-[#0077e6] text-white font-semibold'
                : 'text-slate-600 dark:text-zinc-300 hover:bg-black/[0.05] dark:hover:bg-white/[0.08]'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            Live-Job-Leiste
            {activeJobsCount > 0 && (
              <span className="font-mono tabular-nums text-[10px] px-1.5 py-0.5 rounded bg-white/20">
                {activeJobsCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('logs')}
            className={`h-7 px-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
              activeTab === 'logs'
                ? 'bg-[#0067C0] dark:bg-[#0077e6] text-white font-semibold'
                : 'text-slate-600 dark:text-zinc-300 hover:bg-black/[0.05] dark:hover:bg-white/[0.08]'
            }`}
          >
            <Search className="w-3.5 h-3.5" />
            Logs &amp; Audits Suche
          </button>
          <span className="hidden md:inline text-[11px] font-mono text-slate-400 dark:text-zinc-500 ml-2">
            {isLive ? `Live-Host · ${hostname}` : `Vorschau · ${hostname}`} · Strg+J zum Umschalten
          </span>
        </div>

        <div className="flex items-center gap-1">
          {activeTab === 'console' && (
            <button
              type="button"
              onClick={() => setEntries([])}
              title="Konsole leeren"
              className="h-7 px-2 rounded-md text-[11px] text-slate-600 dark:text-slate-300 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] inline-flex items-center gap-1"
            >
              <Trash2 className="w-3 h-3" />
              <span className="hidden sm:inline">Leeren</span>
            </button>
          )}
          {activeTab === 'jobs' && (
            <button
              type="button"
              onClick={() => void refreshJobs()}
              title="Jobs aktualisieren"
              className="h-7 px-2 rounded-md text-[11px] text-slate-600 dark:text-slate-300 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] inline-flex items-center gap-1"
            >
              <RefreshCw className={`w-3 h-3 ${jobsLoading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Neu laden</span>
            </button>
          )}
          {activeTab === 'logs' && (
            <button
              type="button"
              onClick={() => {
                if (typeof document === 'undefined' || typeof URL === 'undefined') return;
                const blob = new Blob([JSON.stringify(logItems, null, 2)], { type: 'application/json;charset=utf-8' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `arctisos-logs-audit-${new Date().toISOString().slice(0, 10)}.json`;
                document.body.appendChild(a);
                a.click();
                a.remove();
                URL.revokeObjectURL(url);
                onNotify?.('Gefilterte Logs & Audits als JSON exportiert.');
              }}
              title="Gefilterte Einträge als JSON exportieren"
              className="h-7 px-2 rounded-md text-[11px] text-slate-600 dark:text-slate-300 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] inline-flex items-center gap-1"
            >
              <Download className="w-3 h-3" />
              <span className="hidden sm:inline">JSON</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setTall((v) => !v)}
            title={tall ? 'Kompakte Höhe' : 'Vergrößern'}
            className="w-7 h-7 rounded-md inline-flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-black/[0.05] dark:hover:bg-white/[0.08]"
          >
            {tall ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Globale Konsole schließen"
            title="Schließen (Esc / Strg+J)"
            className="w-7 h-7 rounded-md inline-flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-rose-500/15 hover:text-rose-500"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Body */}
      {activeTab === 'console' ? (
        <div className="flex-1 min-h-0 flex flex-col">
          {/* Quick Arch Diagnostic Chips */}
          <div className="px-3 py-1.5 border-b border-slate-100 dark:border-white/[0.06] flex items-center gap-1.5 overflow-x-auto shrink-0">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 shrink-0 mr-1">
              Schnellbefehle:
            </span>
            {QUICK_CHIPS.map((chip) => (
              <button
                key={chip}
                type="button"
                disabled={runningCmd}
                onClick={() => void runCommand(chip)}
                className="px-2 py-0.5 rounded bg-slate-100 dark:bg-white/[0.07] hover:bg-[#0067C0]/15 dark:hover:bg-[#4CC2FF]/15 text-[11px] font-mono text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0 transition-colors"
              >
                {chip}
              </button>
            ))}
          </div>

          {/* Scrollable Output */}
          <div
            ref={outputRef}
            className="flex-1 min-h-0 overflow-y-auto px-3 py-2 space-y-2 bg-slate-950 text-slate-100 font-mono text-[11px]"
          >
            {entries.length === 0 ? (
              <div className="text-slate-500 py-4 text-center">
                Konsole geleert — tippe einen Arch-Befehl ein oder wähle oben einen Schnellbefehl.
              </div>
            ) : (
              entries.map((entry) => (
                <div key={entry.id} className="space-y-1 border-b border-white/[0.06] pb-2 last:border-b-0">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-sky-400 font-semibold">
                      root@{hostname}:~# {entry.cmd}
                    </span>
                    <div className="flex items-center gap-2 text-slate-500">
                      <span>{entry.at}</span>
                      <button
                        type="button"
                        onClick={() => {
                          if (typeof navigator !== 'undefined' && navigator.clipboard) {
                            void navigator.clipboard.writeText(entry.output);
                          }
                          setCopiedId(entry.id);
                          setTimeout(() => setCopiedId((p) => (p === entry.id ? null : p)), 1500);
                        }}
                        className="hover:text-slate-200 inline-flex items-center gap-1"
                        title="Ausgabe kopieren"
                      >
                        {copiedId === entry.id ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                      </button>
                    </div>
                  </div>
                  <pre
                    className={`whitespace-pre-wrap leading-relaxed ${
                      entry.tone === 'err' ? 'text-rose-400' : 'text-slate-200'
                    }`}
                  >
                    {entry.output}
                  </pre>
                </div>
              ))
            )}
          </div>

          {/* Command Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runCommand();
            }}
            className="h-9 px-3 border-t border-white/[0.09] bg-[#0A0A0A] flex items-center gap-2 shrink-0"
          >
            <span className="font-mono text-xs text-sky-400 shrink-0">root@{hostname}:~#</span>
            <input
              type="text"
              value={command}
              onChange={(e) => setCommand(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowUp' && history.length > 0) {
                  e.preventDefault();
                  const next = Math.min(history.length - 1, historyIdx + 1);
                  setHistoryIdx(next);
                  setCommand(history[next] || '');
                } else if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  if (historyIdx <= 0) {
                    setHistoryIdx(-1);
                    setCommand('');
                  } else {
                    const next = historyIdx - 1;
                    setHistoryIdx(next);
                    setCommand(history[next] || '');
                  }
                }
              }}
              placeholder="Arch-Diagnosebefehl eingeben (↑/↓ Verlauf, Enter ausführen)…"
              className="flex-1 bg-transparent text-xs font-mono text-white placeholder-slate-500 outline-none"
            />
            <button
              type="submit"
              disabled={runningCmd || !command.trim()}
              className="px-2.5 py-1 rounded bg-[#0067C0] dark:bg-[#0078D4] text-white text-[11px] font-semibold disabled:opacity-40"
            >
              {runningCmd ? 'Läuft…' : 'Ausführen'}
            </button>
          </form>
        </div>
      ) : (
        /* TAB 2: Live-Job-Leiste */
        activeTab === 'jobs' ? (
        <div className="flex-1 min-h-0 flex flex-col">
          <div className="px-3 py-1.5 border-b border-slate-100 dark:border-white/[0.06] flex flex-wrap items-center gap-1.5 shrink-0">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mr-1">
              1-Klick-Jobs:
            </span>
            {(
              [
                ['preflight_scan', 'Pre-Flight'],
                ['pacman_check', 'Update-Check'],
                ['start_scrub', `ZFS Scrub (${primaryPoolName})`],
                ['journal_errors', 'Journal Fehler'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                disabled={busyJobAction !== null}
                onClick={() => void triggerQuickJob(key, label)}
                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded bg-slate-100 dark:bg-white/[0.07] hover:bg-[#0067C0]/15 dark:hover:bg-[#4CC2FF]/15 text-[11px] font-medium text-slate-700 dark:text-slate-200 disabled:opacity-40"
              >
                <Play className="w-2.5 h-2.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                {label}
              </button>
            ))}
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-2">
            {jobs.length === 0 ? (
              <div className="text-xs text-slate-500 py-6 text-center">
                Noch keine Hintergrund-Jobs protokolliert. Starte oben einen 1-Klick-Job.
              </div>
            ) : (
              jobs.map((job) => {
                const expanded = expandedJobId === job.id;
                return (
                  <div
                    key={job.id}
                    className="rounded-lg border border-slate-200 dark:border-white/[0.09] bg-slate-50/70 dark:bg-[#0C0C0C] p-2.5 space-y-2 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setExpandedJobId(expanded ? null : job.id)}
                        className="flex items-center gap-2 text-left font-medium text-slate-900 dark:text-white"
                      >
                        <Activity
                          className={`w-3.5 h-3.5 ${
                            job.status === 'running'
                              ? 'text-sky-500 animate-pulse'
                              : job.status === 'failed'
                                ? 'text-rose-500'
                                : 'text-emerald-500'
                          }`}
                        />
                        <span>{job.title}</span>
                        {expanded ? <ChevronUp className="w-3.5 h-3.5 opacity-60" /> : <ChevronDown className="w-3.5 h-3.5 opacity-60" />}
                      </button>

                      <div className="flex items-center gap-2 font-mono tabular-nums text-[11px]">
                        <span className="text-slate-500">{job.target}</span>
                        <span
                          className={`font-semibold ${
                            job.status === 'running'
                              ? 'text-sky-500'
                              : job.status === 'failed'
                                ? 'text-rose-500'
                                : 'text-emerald-500'
                          }`}
                        >
                          {job.status} · {job.progress}%
                        </span>
                      </div>
                    </div>

                    {expanded && job.logLines && job.logLines.length > 0 && (
                      <pre className="text-[11px] font-mono bg-slate-950 text-slate-200 p-2 rounded border border-white/[0.07] max-h-28 overflow-auto whitespace-pre-wrap">
                        {job.logLines.join('\n')}
                      </pre>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
        ) : (
        /* TAB 3: Globale Such- & Filterleiste für Logs, Audits & Ereignisse */
        <div className="flex-1 min-h-0 flex flex-col">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void refreshUnifiedLogs();
            }}
            className="px-3 py-1.5 border-b border-slate-100 dark:border-white/[0.06] flex flex-wrap items-center gap-2 shrink-0 text-xs"
          >
            <div className="flex-1 min-w-[200px] flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-black">
              <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <input
                type="text"
                value={logQuery}
                onChange={(e) => {
                  const next = e.target.value;
                  setLogQuery(next);
                  void refreshUnifiedLogs(next, logSource, logSeverity);
                }}
                placeholder="Globale Log-, Audit- & Ereignissuche (Dienst, Pool, IP, Aktion)…"
                className="flex-1 bg-transparent text-xs outline-none text-slate-900 dark:text-white placeholder-slate-500"
              />
            </div>

            <select
              aria-label="Log-Quelle filtern"
              value={logSource}
              onChange={(e) => {
                const next = e.target.value as 'all' | 'audit' | 'incidents' | 'journal';
                setLogSource(next);
                void refreshUnifiedLogs(logQuery, next, logSeverity);
              }}
              className="px-2 py-1 rounded-md border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-black text-[11px]"
            >
              <option value="all">Quelle: Alle</option>
              <option value="audit">Admin-Audit</option>
              <option value="incidents">Ereignisse</option>
              <option value="journal">Systemd-Journal</option>
            </select>

            <select
              aria-label="Schweregrad filtern"
              value={logSeverity}
              onChange={(e) => {
                const next = e.target.value as 'all' | 'INFO' | 'WARN' | 'ERROR';
                setLogSeverity(next);
                void refreshUnifiedLogs(logQuery, logSource, next);
              }}
              className="px-2 py-1 rounded-md border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-black text-[11px]"
            >
              <option value="all">Level: Alle</option>
              <option value="INFO">INFO</option>
              <option value="WARN">WARN</option>
              <option value="ERROR">ERROR</option>
            </select>

            <button
              type="submit"
              disabled={logsLoading}
              className="px-2.5 py-1 rounded-md bg-[#0067C0] dark:bg-[#0078D4] text-white text-[11px] font-semibold inline-flex items-center gap-1"
            >
              <RefreshCw className={`w-3 h-3 ${logsLoading ? 'animate-spin' : ''}`} />
              <span>{logItems.length} Treffer</span>
            </button>
          </form>

          <div className="flex-1 min-h-0 overflow-y-auto px-3 py-2 bg-slate-950 text-slate-200 font-mono text-[11px] divide-y divide-white/[0.06]">
            {logItems.length === 0 ? (
              <div className="py-6 text-center text-slate-500">
                Keine passenden Log-, Audit- oder Ereigniseinträge für diesen Filter gefunden.
              </div>
            ) : (
              logItems.map((it) => (
                <div key={it.id} className="py-1.5 flex flex-wrap items-baseline gap-2">
                  <span className="text-slate-500 tabular-nums shrink-0">
                    {new Date(it.timestamp).toLocaleTimeString('de-DE')}
                  </span>
                  <span
                    className={`font-bold shrink-0 ${
                      it.severity === 'ERROR'
                        ? 'text-rose-400'
                        : it.severity === 'WARN'
                          ? 'text-amber-400'
                          : 'text-emerald-400'
                    }`}
                  >
                    {it.severity}
                  </span>
                  <span className="text-sky-400 shrink-0">[{it.source}]</span>
                  <span className="text-slate-400 shrink-0">{it.target}</span>
                  <span className="text-slate-100 break-all">{it.message}</span>
                </div>
              ))
            )}
          </div>
        </div>
        )
      )}
    </aside>
  );
};
