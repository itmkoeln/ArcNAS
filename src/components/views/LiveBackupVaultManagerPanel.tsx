import React, { useCallback, useEffect, useState } from 'react';
import {
  ArchiveRestore,
  Clock,
  HardDriveUpload,
  Lock,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  fetchLiveBackupVaultStatus,
  runLiveBackupVaultAction,
  type LiveBackupRepoItem,
  type LiveBackupVaultStatusResponse,
} from '../../utils/liveHostClient';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface LiveBackupVaultManagerPanelProps {
  theme?: 'dark' | 'light';
  isLiveMode: boolean;
  liveAuthToken: string | null;
  onLog: (msg: string) => void;
  initialViewMode?: DualViewMode;
}

export const LiveBackupVaultManagerPanel: React.FC<LiveBackupVaultManagerPanelProps> = ({
  theme,
  isLiveMode,
  liveAuthToken,
  onLog,
  initialViewMode = 'guided',
}) => {
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const [domDark, setDomDark] = useState(() =>
    typeof document !== 'undefined' ? document.documentElement.classList.contains('dark') : true
  );
  useEffect(() => {
    if (theme || typeof document === 'undefined') return;
    const obs = new MutationObserver(() => setDomDark(document.documentElement.classList.contains('dark')));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, [theme]);
  const isDark = theme ? theme === 'dark' : domDark;
  const [status, setStatus] = useState<LiveBackupVaultStatusResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // New repo form
  const [showAddForm, setShowAddForm] = useState(false);
  const [name, setName] = useState('USB-Tresor');
  const [engine, setEngine] = useState<'restic' | 'borg'>('restic');
  const [repoTarget, setRepoTarget] = useState('/mnt/backup-usb/arctis-repo');
  const [sourcePaths, setSourcePaths] = useState('/srv/daten, /srv/docker-stacks');
  const [passphrase, setPassphrase] = useState('');
  const [schedule, setSchedule] = useState('*-*-* 03:00:00');
  const [initNow, setInitNow] = useState(true);

  // Restore drawer state
  const [restoreRepo, setRestoreRepo] = useState<LiveBackupRepoItem | null>(null);
  const [restoreSnapId, setRestoreSnapId] = useState('');
  const [restoreTarget, setRestoreTarget] = useState('/tmp/arctis-restore');
  const [restoreInclude, setRestoreInclude] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const surface = isDark
    ? 'bg-[#0A0A0A] border border-zinc-800/90 text-zinc-100'
    : 'bg-white border border-slate-200 text-slate-900';
  const subtle = isDark ? 'text-zinc-400' : 'text-slate-500';
  const inputCls = isDark
    ? 'bg-black border border-zinc-800 text-zinc-100 placeholder-zinc-500 focus:border-sky-500'
    : 'bg-slate-50 border border-slate-300 text-slate-900 placeholder-slate-400 focus:border-sky-600';
  const btnSecondary = isDark
    ? 'bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200'
    : 'bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-800';

  const loadStatus = useCallback(async () => {
    if (!isLiveMode) return;
    setLoading(true);
    setError(null);
    try {
      const data = await fetchLiveBackupVaultStatus(liveAuthToken);
      setStatus(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Restic/Borg Status konnte nicht geladen werden.');
    } finally {
      setLoading(false);
    }
  }, [isLiveMode, liveAuthToken]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const execute = async (key: string, payload: Record<string, unknown>, onOk?: () => void) => {
    setBusyKey(key);
    setError(null);
    setFeedback(null);
    try {
      const res = await runLiveBackupVaultAction(liveAuthToken, payload);
      setStatus(res.status);
      setFeedback(res.message);
      onLog(`[Restic/Borg Vault] ${res.message}`);
      onOk?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Backup-Aktion fehlgeschlagen.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleAddRepo = async (e: React.FormEvent) => {
    e.preventDefault();
    await execute(
      'add_repo',
      {
        action: 'add_repo',
        name,
        engine,
        repoTarget,
        sourcePaths: sourcePaths.split(',').map((s) => s.trim()).filter(Boolean),
        passphrase,
        schedule,
        initNow,
      },
      () => {
        setPassphrase('');
        setShowAddForm(false);
      }
    );
  };

  const repos = status?.repos || [];
  const totalSnapshots = repos.reduce((sum, r) => sum + r.snapshots.length, 0);
  const activeTimers = repos.filter((r) => r.timerInstalled).length;

  return (
    <div className="space-y-4">
      <DualViewStudioBanner
        title="Restic & Borg Backup-Tresor-Studio"
        subtitle="Ende-zu-Ende-verschlüsselte Backup-Repositories (AES-256 / ChaCha20), systemd-Timer & Snapshot-Restore."
        versionTag="v3.9.0 Glacia Pandiono"
        mode={studioMode}
        onModeChange={setStudioMode}
        kpis={[
          {
            label: 'Backup-Repositories',
            value: String(repos.length),
            sublabel: `${activeTimers} systemd-Timer aktiv`,
            tone: repos.length > 0 ? 'ok' : 'default',
          },
          {
            label: 'Restic-Engine',
            value: status?.resticAvailable ? 'Bereit' : isLiveMode ? 'Fehlt' : 'Restic 0.17+',
            sublabel: 'USB · SFTP · S3 · rclone',
            tone: status?.resticAvailable ? 'ok' : 'default',
          },
          {
            label: 'BorgBackup-Engine',
            value: status?.borgAvailable ? 'Bereit' : isLiveMode ? 'Fehlt' : 'Borg zstd',
            sublabel: 'Deduplizierend',
            tone: status?.borgAvailable ? 'ok' : 'default',
          },
          {
            label: 'Indexierte Snapshots',
            value: String(totalSnapshots),
            sublabel: 'Schlüssel serverseitig 0600',
          },
        ]}
        templates={[
          {
            id: 'vault-usb-restic',
            title: 'USB-Tresor (Restic, täglich 03:00)',
            description: 'Öffnet den Repo-Assistenten mit vorkonfiguriertem USB-Ziel und täglichem systemd-Zeitplan.',
            actionLabel: 'USB-Vorlage öffnen',
            onApply: () => {
              setName('USB-Tresor');
              setEngine('restic');
              setRepoTarget('/mnt/backup-usb/arctis-repo');
              setSourcePaths('/srv/daten, /srv/docker-stacks');
              setSchedule('*-*-* 03:00:00');
              setInitNow(true);
              setShowAddForm(true);
              setFeedback('Vorlage „USB-Tresor (Restic)“ geöffnet.');
            },
          },
          {
            id: 'vault-borg-offsite',
            title: 'Offsite-Tresor (BorgBackup zstd)',
            description: 'Bereitet ein dedupliziertes Borg-SFTP-Repository für nächtliche Offsite-Sicherungen vor.',
            actionLabel: 'Borg-Vorlage öffnen',
            onApply: () => {
              setName('Offsite-Borg-Vault');
              setEngine('borg');
              setRepoTarget('ssh://backup@offsite.local:23/./arctis-borg');
              setSourcePaths('/srv/daten, /etc/arctis-nas');
              setSchedule('*-*-* 02:30:00');
              setInitNow(true);
              setShowAddForm(true);
              setFeedback('Vorlage „Offsite-Tresor (BorgBackup)“ geöffnet.');
            },
          },
          {
            id: 'vault-refresh',
            title: 'Tresor-Inventar synchronisieren',
            description: 'Liest alle registrierten Restic-/Borg-Repositories und Timer-Status frisch vom Host.',
            actionLabel: 'Status laden',
            onApply: () => {
              if (isLiveMode) void loadStatus();
              else onLog('[Restic/Borg Vault] Vorschau: Live-Inventar wird im Live-Host-Modus abgefragt.');
            },
          },
        ]}
        expertChecks={[
          {
            id: 'vault-bins',
            title: 'Restic & Borg Binaries verifizieren',
            description: 'Prüft installierte Versionen beider verschlüsselten Backup-Engines auf Arch Linux.',
            command: 'which restic borg && restic version && borg --version',
          },
          {
            id: 'vault-timers',
            title: 'Systemd-Backup-Timer & nächste Ausführung prüfen',
            description: 'Kontrolliert alle automatisierten ArctisOS Backup-Tresor-Timer.',
            command: "systemctl list-timers '*arctis-backup*' --all",
          },
          {
            id: 'vault-key-perms',
            title: '0600-Dateirechte der Tresor-Schlüsseldateien auditieren',
            description: 'Stellt sicher, dass Passphrase-Dateien ausschließlich für root lesbar sind.',
            command: 'ls -la /etc/arctis-nas/vault-keys/ 2>/dev/null || echo "Noch keine Schlüsseldateien"',
          },
        ]}
        reportFilename="arctis-backup-vault-audit.txt"
        buildReportText={() =>
          [
            'ArctisOS NAS v3.9.0 (Glacia Pandiono) — Restic & Borg Backup-Tresor Prüfbericht',
            `Betriebsmodus: ${isLiveMode ? 'Live-Host' : 'Vorschau'}`,
            `Repositories: ${repos.length} · Aktive Timer: ${activeTimers} · Snapshots: ${totalSnapshots}`,
            ...repos.map(
              (r) =>
                `- ${r.name} [${r.engine}] -> ${r.repoTarget} | Zeitplan: ${r.schedule} | Snapshots: ${r.snapshots.length}`
            ),
          ].join('\n')
        }
        onNotify={(msg) => onLog(`[Restic/Borg Vault] ${msg}`)}
      />

      <section className={`rounded-xl p-5 space-y-5 ${surface}`}>
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-zinc-800/60 pb-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <HardDriveUpload className="w-5 h-5 text-sky-400 shrink-0" />
            <h3 className="text-base font-semibold tracking-tight">
              Echter Restic &amp; Borg Backup-Manager
            </h3>
          </div>
          <p className={`text-xs ${subtle}`}>
            Verschlüsselte Backups auf USB, SFTP, S3 oder rclone · Schlüssel ausschließlich serverseitig (0600)
            {status && (
              <>
                {' · '}restic: {status.resticAvailable ? 'Bereit' : 'Fehlt'}
                {' · '}borg: {status.borgAvailable ? 'Bereit' : 'Fehlt'}
                {' · '}Repos: <span className="font-mono tabular-nums">{status.repos.length}</span>
              </>
            )}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowAddForm((v) => !v)}
            className="px-3 py-2 rounded-lg text-xs font-medium bg-sky-600 hover:bg-sky-500 text-white inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Repository anlegen
          </button>
          <button
            type="button"
            disabled={loading || !isLiveMode}
            onClick={() => void loadStatus()}
            className={`px-3 py-2 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap ${btnSecondary} disabled:opacity-50`}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Aktualisieren
          </button>
        </div>
      </div>

      {!isLiveMode && (
        <div className={`text-xs rounded-lg p-3 border ${isDark ? 'border-zinc-800 bg-black text-zinc-400' : 'border-slate-200 bg-slate-50 text-slate-600'}`}>
          Live-Host-Modus inaktiv. Auf dem Arch-Linux-Host verwaltet dieses Modul echte verschlüsselte Restic- und Borg-Repositories samt Snapshot-Restore, Integritätsprüfung und systemd-Timer.
        </div>
      )}

      {status && !status.resticAvailable && !status.borgAvailable && (
        <div className={`text-xs rounded-lg p-3 border ${isDark ? 'border-amber-500/40 bg-amber-500/10 text-amber-300' : 'border-amber-300 bg-amber-50 text-amber-800'}`}>
          Weder <span className="font-mono">restic</span> noch <span className="font-mono">borg</span> ist installiert. Installation:{' '}
          <span className="font-mono">pacman -S restic borg</span>
        </div>
      )}

      {error && (
        <div className="text-xs rounded-lg p-3 border border-red-500/40 bg-red-500/10 text-red-400">
          Fehler: {error}
        </div>
      )}
      {feedback && (
        <div className="text-xs rounded-lg p-3 border border-emerald-500/40 bg-emerald-500/10 text-emerald-400">
          {feedback}
        </div>
      )}

      {showAddForm && (
        <form onSubmit={handleAddRepo} className={`rounded-lg border p-4 space-y-3 ${isDark ? 'border-zinc-800 bg-black' : 'border-slate-200 bg-slate-50'}`}>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className={`block text-[11px] mb-1 ${subtle}`}>Bezeichnung</label>
              <input type="text" required value={name} onChange={(e) => setName(e.target.value)} className={`w-full px-3 py-1.5 rounded-lg text-xs outline-none ${inputCls}`} />
            </div>
            <div>
              <label className={`block text-[11px] mb-1 ${subtle}`}>Backup-Engine</label>
              <select value={engine} onChange={(e) => setEngine(e.target.value === 'borg' ? 'borg' : 'restic')} className={`w-full px-3 py-1.5 rounded-lg text-xs outline-none ${inputCls}`}>
                <option value="restic">Restic (Lokal, SFTP, S3, rclone)</option>
                <option value="borg">BorgBackup (Deduplizierend, zstd)</option>
              </select>
            </div>
            <div>
              <label className={`block text-[11px] mb-1 ${subtle}`}>Zeitplan (systemd OnCalendar)</label>
              <input type="text" value={schedule} onChange={(e) => setSchedule(e.target.value)} className={`w-full px-3 py-1.5 rounded-lg text-xs font-mono outline-none ${inputCls}`} />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className={`block text-[11px] mb-1 ${subtle}`}>Ziel-Repository (/mnt/…, sftp:…, rclone:…, s3:…)</label>
              <input type="text" required value={repoTarget} onChange={(e) => setRepoTarget(e.target.value)} className={`w-full px-3 py-1.5 rounded-lg text-xs font-mono outline-none ${inputCls}`} />
            </div>
            <div>
              <label className={`block text-[11px] mb-1 ${subtle}`}>Quellpfade (kommagetrennt)</label>
              <input type="text" required value={sourcePaths} onChange={(e) => setSourcePaths(e.target.value)} className={`w-full px-3 py-1.5 rounded-lg text-xs font-mono outline-none ${inputCls}`} />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-end">
            <div>
              <label className={`block text-[11px] mb-1 ${subtle}`}>Verschlüsselungs-Passphrase (mind. 8 Zeichen)</label>
              <input
                type="password"
                required
                minLength={8}
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
                placeholder="Wird nur als 0600-Datei auf dem Host abgelegt"
                className={`w-full px-3 py-1.5 rounded-lg text-xs outline-none ${inputCls}`}
              />
            </div>
            <label className="flex items-center gap-2 text-xs pb-1.5 cursor-pointer select-none">
              <input type="checkbox" checked={initNow} onChange={(e) => setInitNow(e.target.checked)} className="rounded" />
              Repository direkt verschlüsselt initialisieren (init)
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={() => setShowAddForm(false)} className={`px-3 py-1.5 rounded-lg text-xs ${btnSecondary}`}>
              Abbrechen
            </button>
            <button
              type="submit"
              disabled={busyKey !== null || !isLiveMode}
              className="px-4 py-1.5 rounded-lg text-xs font-medium bg-sky-600 hover:bg-sky-500 text-white disabled:opacity-50"
            >
              {busyKey === 'add_repo' ? 'Speichere…' : 'Repository speichern'}
            </button>
          </div>
        </form>
      )}

      {/* Repositories List */}
      {(status?.repos || []).length === 0 ? (
        <div className={`text-xs py-8 text-center border border-dashed rounded-lg ${isDark ? 'border-zinc-800 text-zinc-500' : 'border-slate-300 text-slate-500'}`}>
          Noch kein Restic- oder Borg-Repository eingerichtet. Klicke oben auf „Repository anlegen“, um dein erstes verschlüsseltes Backup-Ziel einzurichten.
        </div>
      ) : (
        <div className={`divide-y rounded-lg border ${isDark ? 'border-zinc-800 divide-zinc-900' : 'border-slate-200 divide-slate-100'}`}>
          {(status?.repos || []).map((repo) => (
            <div key={repo.id} className="p-4 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Lock className="w-3.5 h-3.5 text-emerald-400" />
                    <span className="text-sm font-semibold">{repo.name}</span>
                    <span className={`text-xs font-mono ${subtle}`}>
                      {repo.engine} · {repo.timerInstalled ? `Timer aktiv (${repo.schedule})` : `Zeitplan ${repo.schedule}`}
                    </span>
                  </div>
                  <div className={`text-xs font-mono ${subtle}`}>
                    Ziel: {repo.repoTarget} · Quellen: {repo.sourcePaths.join(', ')}
                  </div>
                  <div className={`text-[11px] ${subtle}`}>
                    Letzter Lauf:{' '}
                    <span className="font-mono tabular-nums">
                      {repo.lastRunAt ? new Date(repo.lastRunAt).toLocaleString('de-DE') : 'Noch nie'}
                    </span>
                    {' · '}Geprüft:{' '}
                    <span className="font-mono tabular-nums">
                      {repo.lastVerifyAt ? new Date(repo.lastVerifyAt).toLocaleString('de-DE') : 'Ausstehend'}
                    </span>
                    {repo.lastMessage ? ` · ${repo.lastMessage}` : ''}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={busyKey !== null}
                    onClick={() => void execute(`backup:${repo.id}`, { action: 'run_backup', repoId: repo.id })}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium bg-sky-600 hover:bg-sky-500 text-white inline-flex items-center gap-1 disabled:opacity-50"
                  >
                    <Play className="w-3.5 h-3.5" />
                    {busyKey === `backup:${repo.id}` ? 'Sichere…' : 'Backup starten'}
                  </button>
                  <button
                    type="button"
                    disabled={busyKey !== null}
                    onClick={() => void execute(`snaps:${repo.id}`, { action: 'list_snapshots', repoId: repo.id })}
                    className={`px-2.5 py-1.5 rounded-lg text-xs inline-flex items-center gap-1 ${btnSecondary}`}
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Snapshots ({repo.snapshots.length})
                  </button>
                  <button
                    type="button"
                    disabled={busyKey !== null}
                    onClick={() => void execute(`verify:${repo.id}`, { action: 'verify_repo', repoId: repo.id })}
                    className={`px-2.5 py-1.5 rounded-lg text-xs inline-flex items-center gap-1 ${btnSecondary}`}
                  >
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                    Prüfen
                  </button>
                  <button
                    type="button"
                    disabled={busyKey !== null}
                    onClick={() => void execute(`timer:${repo.id}`, { action: 'install_timer', repoId: repo.id })}
                    className={`px-2.5 py-1.5 rounded-lg text-xs inline-flex items-center gap-1 ${btnSecondary}`}
                  >
                    <Clock className="w-3.5 h-3.5 text-sky-400" />
                    Timer
                  </button>
                  {confirmDeleteId === repo.id ? (
                    <button
                      type="button"
                      disabled={busyKey !== null}
                      onClick={() => {
                        setConfirmDeleteId(null);
                        void execute(`del:${repo.id}`, { action: 'delete_repo', repoId: repo.id, confirmDelete: true });
                      }}
                      className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-red-600 text-white"
                    >
                      Entfernen?
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(repo.id)}
                      className={`p-1.5 rounded-lg ${btnSecondary}`}
                      title="Repository aus Liste entfernen"
                    >
                      <Trash2 className="w-3.5 h-3.5 text-red-400" />
                    </button>
                  )}
                </div>
              </div>

              {repo.snapshots.length > 0 && (
                <div className="overflow-x-auto pt-1">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead>
                      <tr className={`border-b ${isDark ? 'border-zinc-800 text-zinc-400' : 'border-slate-200 text-slate-500'}`}>
                        <th className="py-1.5 pr-3 font-medium">Snapshot-ID</th>
                        <th className="py-1.5 pr-3 font-medium">Zeitpunkt</th>
                        <th className="py-1.5 pr-3 font-medium">Host / Pfade</th>
                        <th className="py-1.5 text-right font-medium">Wiederherstellung</th>
                      </tr>
                    </thead>
                    <tbody className={`divide-y ${isDark ? 'divide-zinc-900' : 'divide-slate-100'}`}>
                      {repo.snapshots.slice(0, 8).map((s) => (
                        <tr key={s.fullId || s.id}>
                          <td className="py-1.5 pr-3 font-mono text-[11px]">{s.id}</td>
                          <td className="py-1.5 pr-3 font-mono tabular-nums text-[11px]">
                            {s.time ? new Date(s.time).toLocaleString('de-DE') : '—'}
                          </td>
                          <td className={`py-1.5 pr-3 text-[11px] truncate max-w-[260px] ${subtle}`}>
                            {s.hostname} · {s.paths.join(', ')}
                          </td>
                          <td className="py-1.5 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                setRestoreRepo(repo);
                                setRestoreSnapId(s.fullId || s.id);
                              }}
                              className={`px-2 py-1 rounded text-[11px] inline-flex items-center gap-1 ${btnSecondary}`}
                            >
                              <ArchiveRestore className="w-3 h-3 text-sky-400" />
                              Restore
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Restore Form */}
      {restoreRepo && (
        <div className={`rounded-lg border p-4 space-y-3 ${isDark ? 'border-sky-500/40 bg-black' : 'border-sky-300 bg-sky-50/40'}`}>
          <div className="flex items-center justify-between">
            <div className="text-xs font-semibold">
              Snapshot wiederherstellen · {restoreRepo.name} (<span className="font-mono">{restoreSnapId}</span>)
            </div>
            <button type="button" onClick={() => setRestoreRepo(null)} className={`px-2 py-1 rounded text-xs ${btnSecondary}`}>
              Schließen
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className={`block text-[11px] mb-1 ${subtle}`}>Zielordner auf dem Host</label>
              <input type="text" value={restoreTarget} onChange={(e) => setRestoreTarget(e.target.value)} className={`w-full px-3 py-1.5 rounded-lg text-xs font-mono outline-none ${inputCls}`} />
            </div>
            <div>
              <label className={`block text-[11px] mb-1 ${subtle}`}>Optional: Nur Datei/Ordner (Include-Pfad)</label>
              <input type="text" value={restoreInclude} onChange={(e) => setRestoreInclude(e.target.value)} placeholder="z. B. /srv/daten/Dokumente" className={`w-full px-3 py-1.5 rounded-lg text-xs font-mono outline-none ${inputCls}`} />
            </div>
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              disabled={busyKey !== null}
              onClick={() =>
                void execute(
                  'restore',
                  {
                    action: 'restore_snapshot',
                    repoId: restoreRepo.id,
                    snapshotId: restoreSnapId,
                    restoreTarget,
                    includePath: restoreInclude.trim() || undefined,
                  },
                  () => setRestoreRepo(null)
                )
              }
              className="px-4 py-1.5 rounded-lg text-xs font-medium bg-sky-600 hover:bg-sky-500 text-white disabled:opacity-50"
            >
              {busyKey === 'restore' ? 'Stelle wieder her…' : 'Wiederherstellung ausführen'}
            </button>
          </div>
        </div>
      )}
      </section>
    </div>
  );
};
