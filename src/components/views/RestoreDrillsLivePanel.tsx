import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Copy,
  Download,
  FileCheck2,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Terminal,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  fetchLiveRestoreDrillsStatus,
  LiveConnectionMode,
  RestoreDrillsStatusResponse,
  runLiveRestoreDrillAction,
} from '../../utils/liveHostClient';

interface RestoreDrillsLivePanelProps {
  connectionMode: LiveConnectionMode;
  adminToken: string | null;
  onRequireAuth?: () => void;
  onNotify?: (msg: string) => void;
  initialViewMode?: 'guided' | 'expert';
}

const EXPERT_CHECKLIST_ITEMS = [
  {
    id: 'snap_verify',
    title: 'Snapshot-Quelle & Read-Only-Mount prüfen',
    detail: 'Sicherstellen, dass ZFS- (.zfs/snapshot/*) oder Btrfs-Snapshots lesbar und unveränderlich sind.',
    command: 'zfs list -t snapshot -o name,used,creation | tail -n 15',
  },
  {
    id: 'sandbox_restore',
    title: 'Isolierte Sandbox-Wiederherstellung mit SHA-256-Abgleich',
    detail: 'Stichprobe in /tmp/arctis-restore-drill-* kopieren und Quell-/Ziel-Hash bytegenau vergleichen.',
    command: 'sha256sum /mnt/tank/documents/.zfs/snapshot/latest/* | head -n 10',
  },
  {
    id: 'restic_integrity',
    title: 'Restic-/Borg-Repository-Prüfsummen verifizieren',
    detail: 'Regelmäßige Stichprobenprüfung von verschlüsselten Offsite-Backups (5% Daten-Subset).',
    command: 'restic check --read-data-subset=5%',
  },
  {
    id: 'timer_verify',
    title: 'Systemd-Timer & letzte Protokolle kontrollieren',
    detail: 'Prüfen, ob arctis-restore-drill.timer aktiv eingeplant ist und fehlerfrei durchlief.',
    command: 'systemctl status arctis-restore-drill.timer --no-pager',
  },
  {
    id: 'proof_archive',
    title: 'SHA-256-Prüfbericht als Backup-Beweis archivieren',
    detail: 'Revisionssicheren JSON- oder Markdown-Report lokal ablegen (Compliance / Notfall-Ordner).',
    command: 'journalctl -u arctis-restore-drill.service -n 40 --no-pager',
  },
];

function buildPreviewDrills(): RestoreDrillsStatusResponse {
  const now = new Date().toISOString();
  return {
    ok: true,
    checkedAt: now,
    schedule: {
      enabled: true,
      timerActive: true,
      cadence: 'weekly',
      maxSampleFiles: 12,
      alertOnFailure: true,
      alertEmail: 'admin@arctisos.local',
    },
    targets: [
      { id: 't1', label: 'ZFS tank/documents', sourcePath: '/mnt/tank/documents', enabled: true },
      { id: 't2', label: 'ZFS tank/backups', sourcePath: '/mnt/tank/backups', enabled: true },
    ],
    discoveredSources: [
      { kind: 'zfs-snapshot', label: 'ZFS tank/documents@auto-daily-2026-12-21', sourcePath: '/mnt/tank/documents/.zfs/snapshot/auto-daily-2026-12-21' },
      { kind: 'btrfs-snapshot', label: 'Btrfs media/2026-12-20', sourcePath: '/mnt/media/.snapshots/2026-12-20' },
    ],
    history: [
      {
        id: 'prev-drill-1',
        timestamp: new Date(Date.now() - 3600_000 * 6).toISOString(),
        targetLabel: 'ZFS tank/documents',
        sourcePath: '/mnt/tank/documents',
        filesChecked: 12,
        bytesChecked: 48_910_240,
        sampleSha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
        durationMs: 245,
        status: 'PASS',
        message: '12 Dateien isoliert wiederhergestellt & per SHA-256 bytegenau verifiziert.',
      },
    ],
    summary: {
      totalRuns: 1,
      passCount: 1,
      failCount: 0,
      passRatePct: 100,
      lastRunAt: new Date(Date.now() - 3600_000 * 6).toISOString(),
      lastStatus: 'PASS',
    },
  };
}

export const RestoreDrillsLivePanel: React.FC<RestoreDrillsLivePanelProps> = ({
  connectionMode,
  adminToken,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const isLive = connectionMode === 'live-host';
  const [viewMode, setViewMode] = useState<'guided' | 'expert'>(initialViewMode);
  const [data, setData] = useState<RestoreDrillsStatusResponse>(() => buildPreviewDrills());
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [customPath, setCustomPath] = useState('/mnt/tank/documents');
  const [customLabel, setCustomLabel] = useState('ZFS Dokumente');
  const [cadence, setCadence] = useState<'daily' | 'weekly' | 'monthly'>('weekly');
  const [schedEnabled, setSchedEnabled] = useState(true);
  const [maxSamples, setMaxSamples] = useState(12);
  const [alertEmail, setAlertEmail] = useState('');
  const [checkedSteps, setCheckedSteps] = useState<Record<string, boolean>>({});

  const loadStatus = useCallback(async () => {
    if (!isLive || !adminToken) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetchLiveRestoreDrillsStatus(adminToken);
      setData(res);
      setCadence((res.schedule.cadence as 'daily' | 'weekly' | 'monthly') || 'weekly');
      setSchedEnabled(res.schedule.enabled);
      setMaxSamples(res.schedule.maxSampleFiles || 10);
      setAlertEmail(res.schedule.alertEmail || '');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Restore-Drills konnten nicht geladen werden.';
      if (msg === 'AUTH_REQUIRED') onRequireAuth?.();
      else setErrorMsg(msg);
    } finally {
      setBusy(false);
    }
  }, [adminToken, isLive, onRequireAuth]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const handleRunDrill = async (sourcePath: string, targetLabel: string) => {
    if (!isLive) {
      const mockRun = {
        id: `prev-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
        timestamp: new Date().toISOString(),
        targetLabel,
        sourcePath,
        filesChecked: maxSamples,
        bytesChecked: 18_420_000,
        sampleSha256: 'a94a8fe5ccb19ba61c4c0873d391e987982fbbd3d9b5835f8c7a3e67c94210aa',
        durationMs: 192,
        status: 'PASS' as const,
        message: `${maxSamples} Dateien in isolierter Sandbox wiederhergestellt & per SHA-256 geprüft (Vorschau).`,
      };
      setData((prev) => {
        const totalRuns = prev.summary.totalRuns + 1;
        const passCount = prev.summary.passCount + 1;
        return {
          ...prev,
          history: [mockRun, ...prev.history],
          summary: {
            totalRuns,
            passCount,
            failCount: prev.summary.failCount,
            passRatePct: Math.round((passCount / totalRuns) * 100),
            lastRunAt: mockRun.timestamp,
            lastStatus: 'PASS',
          },
        };
      });
      onNotify?.(mockRun.message);
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await runLiveRestoreDrillAction(adminToken, {
        action: 'run_drill',
        sourcePath,
        targetLabel,
        maxSampleFiles: maxSamples,
      });
      setData(res.status);
      onNotify?.(res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Restore-Drill fehlgeschlagen.';
      if (msg === 'AUTH_REQUIRED' || msg === 'ROOT_CONTEXT_REQUIRED') onRequireAuth?.();
      else setErrorMsg(msg);
    } finally {
      setBusy(false);
    }
  };

  const handleRunAllTargets = async () => {
    const enabledTargets = data.targets.filter((t) => t.enabled);
    if (enabledTargets.length === 0) {
      onNotify?.('Keine aktiven Drill-Ziele konfiguriert.');
      return;
    }
    for (const target of enabledTargets) {
      await handleRunDrill(target.sourcePath, target.label);
    }
    onNotify?.(`Sammel-Restore-Drill für ${enabledTargets.length} Ziel(e) abgeschlossen.`);
  };

  const triggerDownload = (filename: string, content: string, mime: string) => {
    if (typeof document === 'undefined' || typeof URL === 'undefined') return;
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleExportProofReport = (format: 'json' | 'md') => {
    const stamp = new Date().toISOString().slice(0, 10);
    if (format === 'json') {
      const payload = {
        reportType: 'ARCTISOS-RESTORE-DRILL-PROOF-V1',
        generatedAt: new Date().toISOString(),
        mode: isLive ? 'live-host' : 'preview',
        summary: data.summary,
        schedule: data.schedule,
        targets: data.targets,
        proofHistory: data.history,
      };
      triggerDownload(
        `arctisos-restore-drill-nachweis-${stamp}.json`,
        JSON.stringify(payload, null, 2),
        'application/json;charset=utf-8'
      );
      onNotify?.('SHA-256 Restore-Drill-Nachweis als JSON exportiert.');
      return;
    }

    const lines = [
      '# ArctisOS NAS — Restore-Drill Prüfsummen-Nachweis (SHA-256)',
      '',
      `- Erstellt am: ${new Date().toLocaleString('de-DE')}`,
      `- Erfolgsquote: ${data.summary.passRatePct ?? 0}% (${data.summary.passCount}/${data.summary.totalRuns} Läufe)`,
      `- Zeitplan: ${data.schedule.enabled ? `Aktiv (${data.schedule.cadence})` : 'Inaktiv'}`,
      '',
      '## Verifizierte Restore-Läufe',
      '',
      '| Status | Zeitpunkt | Ziel | Dateien | Dauer | SHA-256 Stichprobe |',
      '| --- | --- | --- | ---: | ---: | --- |',
      ...data.history.map(
        (h) =>
          `| ${h.status} | ${new Date(h.timestamp).toLocaleString('de-DE')} | ${h.targetLabel} | ${h.filesChecked} | ${h.durationMs} ms | \`${h.sampleSha256 || '—'}\` |`
      ),
      '',
    ];
    triggerDownload(
      `arctisos-restore-drill-zertifikat-${stamp}.md`,
      lines.join('\n'),
      'text/markdown;charset=utf-8'
    );
    onNotify?.('SHA-256 Restore-Drill-Zertifikat als Markdown exportiert.');
  };

  const handleSaveTarget = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customPath.trim()) return;
    if (!isLive) {
      setData((prev) => ({
        ...prev,
        targets: [
          ...prev.targets,
          { id: `t-${Date.now()}`, label: customLabel.trim() || customPath.trim(), sourcePath: customPath.trim(), enabled: true },
        ],
      }));
      onNotify?.('Restore-Drill-Ziel gespeichert (Vorschau).');
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusy(true);
    try {
      const res = await runLiveRestoreDrillAction(adminToken, {
        action: 'save_target',
        sourcePath: customPath.trim(),
        label: customLabel.trim() || customPath.trim(),
      });
      setData(res.status);
      onNotify?.(res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Ziel konnte nicht gespeichert werden.';
      if (msg === 'AUTH_REQUIRED' || msg === 'ROOT_CONTEXT_REQUIRED') onRequireAuth?.();
      else setErrorMsg(msg);
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteTarget = async (sourcePath: string) => {
    if (!isLive) {
      setData((prev) => ({
        ...prev,
        targets: prev.targets.filter((t) => t.sourcePath !== sourcePath),
      }));
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusy(true);
    try {
      const res = await runLiveRestoreDrillAction(adminToken, { action: 'delete_target', sourcePath });
      setData(res.status);
      onNotify?.(res.message);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Entfernen fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSchedule = async () => {
    if (!isLive) {
      setData((prev) => ({
        ...prev,
        schedule: {
          ...prev.schedule,
          enabled: schedEnabled,
          timerActive: schedEnabled,
          cadence,
          maxSampleFiles: maxSamples,
          alertEmail,
        },
      }));
      onNotify?.('Restore-Drill-Zeitplan gespeichert (Vorschau).');
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusy(true);
    try {
      const res = await runLiveRestoreDrillAction(adminToken, {
        action: 'configure_schedule',
        enabled: schedEnabled,
        cadence,
        maxSampleFiles: maxSamples,
        alertOnFailure: true,
        alertEmail: alertEmail.trim(),
      });
      setData(res.status);
      onNotify?.(res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Zeitplan konnte nicht gespeichert werden.';
      if (msg === 'AUTH_REQUIRED' || msg === 'ROOT_CONTEXT_REQUIRED') onRequireAuth?.();
      else setErrorMsg(msg);
    } finally {
      setBusy(false);
    }
  };

  const copyCommand = (cmd: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(cmd);
      onNotify?.('Befehl in die Zwischenablage kopiert.');
    }
  };

  const latestPass = data.history.find((h) => h.status === 'PASS') || null;
  const completedChecklistCount = EXPERT_CHECKLIST_ITEMS.filter((it) => checkedSteps[it.id]).length;

  return (
    <div className="space-y-5">
      {errorMsg && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-600 dark:text-rose-300">
          {errorMsg}
        </div>
      )}

      {/* Header, Dual-View Switcher & Readiness KPI */}
      <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0A0A0A] p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-500" />
              <span>Automatischer Restore-Drill mit Prüfsummen-Nachweis &amp; Report</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Stellt Stichproben aus ZFS-/Btrfs-Snapshots isoliert in einer Sandbox wieder her, verifiziert bytegenau per SHA-256 und erstellt exportierbare Backup-Beweise.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-black p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setViewMode('guided')}
                className={`px-2.5 py-1.5 rounded-md font-semibold inline-flex items-center gap-1.5 transition-colors ${
                  viewMode === 'guided'
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Ansicht 1: Geführter Assistent</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('expert')}
                className={`px-2.5 py-1.5 rounded-md font-semibold inline-flex items-center gap-1.5 transition-colors ${
                  viewMode === 'expert'
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <ClipboardCheck className="w-3.5 h-3.5" />
                <span>Ansicht 2: Experten-Checkliste</span>
              </button>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleRunAllTargets()}
              className="min-h-[34px] px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Play className="w-3.5 h-3.5" />
              <span>Alle Ziele prüfen</span>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void loadStatus()}
              className="min-h-[34px] px-3 rounded-lg border border-slate-200 dark:border-white/15 text-xs font-medium inline-flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
              <span>Aktualisieren</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="rounded-lg border border-slate-200 dark:border-white/10 px-3 py-2.5">
            <div className="text-slate-500 dark:text-slate-400">Erfolgsquote</div>
            <div className="text-xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5">
              {data.summary.passRatePct !== null ? `${data.summary.passRatePct}%` : '—'}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-white/10 px-3 py-2.5">
            <div className="text-slate-500 dark:text-slate-400">Geprüfte Läufe</div>
            <div className="text-xl font-bold font-mono tabular-nums mt-0.5">{data.summary.totalRuns}</div>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-white/10 px-3 py-2.5">
            <div className="text-slate-500 dark:text-slate-400">Systemd-Timer</div>
            <div className="text-sm font-semibold mt-1">
              {data.schedule.timerActive ? `Aktiv (${data.schedule.cadence})` : 'Inaktiv'}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-white/10 px-3 py-2.5">
            <div className="text-slate-500 dark:text-slate-400">Letzter Nachweis</div>
            <div className={`text-sm font-bold mt-1 ${data.summary.lastStatus === 'PASS' ? 'text-emerald-500' : data.summary.lastStatus === 'FAIL' ? 'text-rose-500' : ''}`}>
              {data.summary.lastStatus || 'Noch kein Test'}
            </div>
          </div>
        </div>

        {/* Latest SHA-256 Proof Banner + Report Export */}
        <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/[0.05] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-start gap-2.5 min-w-0">
            <FileCheck2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="font-semibold text-slate-900 dark:text-white">
                {latestPass
                  ? `Aktueller SHA-256 Backup-Beweis: ${latestPass.targetLabel} (${latestPass.filesChecked} Dateien OK)`
                  : 'Noch kein SHA-256 Backup-Beweis erstellt'}
              </div>
              <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                {latestPass?.sampleSha256
                  ? `SHA-256: ${latestPass.sampleSha256}`
                  : 'Starte einen Restore-Drill, um einen prüfbaren SHA-256-Nachweis zu erzeugen.'}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleExportProofReport('md')}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-black hover:bg-slate-50 dark:hover:bg-white/[0.06] font-semibold inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Markdown-Report</span>
            </button>
            <button
              type="button"
              onClick={() => handleExportProofReport('json')}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-black hover:bg-slate-50 dark:hover:bg-white/[0.06] font-semibold inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>JSON-Nachweis</span>
            </button>
          </div>
        </div>
      </div>

      {viewMode === 'guided' ? (
        <>
          {/* Guided View: Discovered Snapshots & Configured Targets + Schedule */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0A0A0A] p-5 space-y-3">
              <h4 className="text-sm font-semibold">1. Drill-Ziele &amp; erkannte Snapshots prüfen</h4>
              <form onSubmit={handleSaveTarget} className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  value={customLabel}
                  onChange={(e) => setCustomLabel(e.target.value)}
                  placeholder="Bezeichnung"
                  className="min-h-[36px] px-2.5 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-black text-xs"
                />
                <input
                  type="text"
                  value={customPath}
                  onChange={(e) => setCustomPath(e.target.value)}
                  placeholder="/mnt/tank/backup"
                  className="min-h-[36px] px-2.5 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-black text-xs font-mono"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="min-h-[36px] px-3 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Ziel merken</span>
                </button>
              </form>

              <div className="divide-y divide-slate-100 dark:divide-white/[0.06] text-xs">
                {data.targets.map((t) => (
                  <div key={t.sourcePath} className="py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-medium truncate">{t.label}</div>
                      <div className="font-mono text-[11px] text-slate-400 truncate">{t.sourcePath}</div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleRunDrill(t.sourcePath, t.label)}
                        className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold inline-flex items-center gap-1"
                      >
                        <Play className="w-3 h-3" />
                        <span>Testen</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteTarget(t.sourcePath)}
                        className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10"
                        title="Entfernen"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
                {data.discoveredSources.map((src) => (
                  <div key={src.sourcePath} className="py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-medium truncate">{src.label}</div>
                      <div className="font-mono text-[11px] text-slate-400 truncate">
                        {src.kind} · {src.sourcePath}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleRunDrill(src.sourcePath, src.label)}
                      className="px-2.5 py-1.5 rounded-lg border border-emerald-500/40 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 font-semibold inline-flex items-center gap-1 shrink-0"
                    >
                      <Play className="w-3 h-3" />
                      <span>Jetzt prüfen</span>
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Schedule Configuration */}
            <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0A0A0A] p-5 space-y-3">
              <h4 className="text-sm font-semibold flex items-center gap-2">
                <Clock className="w-4 h-4 text-sky-500" />
                <span>2. Automatischer Restore-Drill-Zeitplan (systemd Timer)</span>
              </h4>
              <label className="flex items-center gap-2.5 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={schedEnabled}
                  onChange={(e) => setSchedEnabled(e.target.checked)}
                  className="rounded"
                />
                <span>Geplante Wiederherstellungs-Tests automatisch ausführen</span>
              </label>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block text-slate-500 mb-1">Intervall</label>
                  <select
                    value={cadence}
                    onChange={(e) => setCadence(e.target.value as 'daily' | 'weekly' | 'monthly')}
                    className="w-full min-h-[38px] px-2.5 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-black"
                  >
                    <option value="daily">Täglich</option>
                    <option value="weekly">Wöchentlich (Sonntag 04:30)</option>
                    <option value="monthly">Monatlich</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Stichproben-Dateien je Ziel</label>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={maxSamples}
                    onChange={(e) => setMaxSamples(Number(e.target.value) || 10)}
                    className="w-full min-h-[38px] px-2.5 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-black font-mono"
                  />
                </div>
              </div>
              <div className="text-xs">
                <label className="block text-slate-500 mb-1">Alarm-E-Mail bei fehlgeschlagenem Drill (optional)</label>
                <input
                  type="email"
                  value={alertEmail}
                  onChange={(e) => setAlertEmail(e.target.value)}
                  placeholder="admin@beispiel.de"
                  className="w-full min-h-[38px] px-2.5 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-black"
                />
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSaveSchedule()}
                className="min-h-[38px] px-4 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold"
              >
                Zeitplan anwenden
              </button>
            </div>
          </div>
        </>
      ) : (
        /* Expert View: Interactive Checklist + Direct Arch Linux CLI Commands */
        <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0A0A0A] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-semibold flex items-center gap-2">
                <Terminal className="w-4 h-4 text-sky-500" />
                <span>Experten-Checkliste: Restore-Verifikation &amp; direkte Arch-Befehle</span>
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Hake jeden Prüfschritt nach manueller oder automatisierter Kontrolle ab ({completedChecklistCount}/{EXPERT_CHECKLIST_ITEMS.length} erledigt).
              </p>
            </div>
            <button
              type="button"
              onClick={() => setCheckedSteps({})}
              className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-white/15 text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white"
            >
              Zurücksetzen
            </button>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
            {EXPERT_CHECKLIST_ITEMS.map((item, idx) => {
              const done = Boolean(checkedSteps[item.id]);
              return (
                <div key={item.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <label className="flex items-start gap-2.5 cursor-pointer flex-1">
                    <input
                      type="checkbox"
                      checked={done}
                      onChange={(e) => setCheckedSteps((prev) => ({ ...prev, [item.id]: e.target.checked }))}
                      className="mt-0.5 rounded"
                    />
                    <div className="text-xs">
                      <div className={`font-semibold ${done ? 'line-through text-slate-400' : 'text-slate-900 dark:text-white'}`}>
                        {idx + 1}. {item.title}
                      </div>
                      <div className="text-slate-500 dark:text-slate-400 mt-0.5">{item.detail}</div>
                    </div>
                  </label>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <code className="px-2.5 py-1.5 rounded-md bg-slate-100 dark:bg-black border border-slate-200 dark:border-white/10 font-mono text-[11px] text-slate-700 dark:text-slate-300 max-w-[340px] truncate">
                      {item.command}
                    </code>
                    <button
                      type="button"
                      onClick={() => copyCommand(item.command)}
                      className="p-1.5 rounded-md border border-slate-200 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                      title="Befehl kopieren"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Proof History Table (always visible in both views) */}
      <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0A0A0A] p-5 space-y-3">
        <h4 className="text-sm font-semibold">SHA-256 Prüfnachweise (Drill-Historie)</h4>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-white/10 text-slate-500 dark:text-slate-400">
              <tr>
                <th className="py-2 pr-3 font-medium">Status</th>
                <th className="py-2 pr-3 font-medium">Zeitpunkt</th>
                <th className="py-2 pr-3 font-medium">Ziel</th>
                <th className="py-2 pr-3 font-medium text-right">Dateien / Dauer</th>
                <th className="py-2 pr-3 font-medium">SHA-256 Nachweis</th>
                <th className="py-2 font-medium">Ergebnis</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
              {data.history.map((h) => (
                <tr key={h.id}>
                  <td className="py-2.5 pr-3">
                    <span className={`inline-flex items-center gap-1 font-bold ${h.status === 'PASS' ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'}`}>
                      {h.status === 'PASS' ? <CheckCircle2 className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
                      {h.status}
                    </span>
                  </td>
                  <td className="py-2.5 pr-3 font-mono tabular-nums whitespace-nowrap">
                    {new Date(h.timestamp).toLocaleString('de-DE')}
                  </td>
                  <td className="py-2.5 pr-3 font-medium">{h.targetLabel}</td>
                  <td className="py-2.5 pr-3 font-mono tabular-nums text-right">
                    {h.filesChecked} · {h.durationMs} ms
                  </td>
                  <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-400">
                    {h.sampleSha256 ? `${h.sampleSha256.slice(0, 16)}…` : '—'}
                  </td>
                  <td className="py-2.5 text-slate-600 dark:text-slate-300">{h.message}</td>
                </tr>
              ))}
              {data.history.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-slate-500">
                    Noch keine Restore-Drills durchgeführt. Starte oben deinen ersten Wiederherstellungstest.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
