import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  Cloud,
  Play,
  Plus,
  RefreshCw,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Terminal,
  Copy,
  ShieldCheck,
  Wand2,
  ClipboardCheck,
} from 'lucide-react';
import {
  CloudSyncDirection,
  CloudSyncProvider,
  CloudTwoWaySyncJob,
  CloudTwoWaySyncStatus,
  fetchLiveCloudTwoWaySyncStatus,
  LiveConnectionMode,
  runLiveCloudTwoWaySyncJob,
  saveLiveCloudTwoWaySyncJob,
} from '../../utils/liveHostClient';

interface CloudTwoWaySyncPanelProps {
  connectionMode: LiveConnectionMode;
  adminToken: string | null;
  onRequireAuth?: () => void;
  onNotify: (msg: string) => void;
  initialViewMode?: 'guided' | 'expert';
}

const PREVIEW_SYNC_STATUS: CloudTwoWaySyncStatus = {
  ok: true,
  rcloneAvailable: true,
  configuredRemotes: ['hetzner-crypt', 'nextcloud-familie', 'b2-crypt-vault', 'onedrive-privat'],
  timerInstalled: true,
  timerActive: true,
  availableRoots: [
    { path: '/srv/tank', label: 'tank (/srv/tank)' },
    { path: '/srv/daten', label: 'daten (/srv/daten)' },
  ],
  jobs: [
    {
      id: 'csync-prev-1',
      name: 'Familien-Dokumente (Nextcloud)',
      provider: 'Nextcloud',
      remoteName: 'nextcloud-familie',
      remotePath: 'Dokumente',
      localPath: '/srv/tank/Dokumente',
      direction: 'bidirectional',
      schedule: 'hourly',
      bandwidthLimitMbps: 50,
      enabled: true,
      lastRunAt: new Date(Date.now() - 1800_000).toISOString(),
      lastStatus: 'OK',
    },
    {
      id: 'csync-prev-2',
      name: 'Hetzner Storage Box Tresor (crypt)',
      provider: 'WebDAV',
      remoteName: 'hetzner-crypt',
      remotePath: 'backup/nas',
      localPath: '/srv/tank/WichtigeDaten',
      direction: 'upload-only',
      schedule: 'daily',
      bandwidthLimitMbps: 40,
      enabled: true,
      lastRunAt: new Date(Date.now() - 14400_000).toISOString(),
      lastStatus: 'OK',
    },
  ],
  history: [
    {
      id: 'csrun-prev-1',
      jobId: 'csync-prev-1',
      jobName: 'Familien-Dokumente (Nextcloud)',
      provider: 'Nextcloud',
      direction: 'bidirectional',
      status: 'OK',
      durationSec: 6,
      finishedAt: new Date(Date.now() - 1800_000).toISOString(),
      message: 'Beidseitiger Abgleich erfolgreich (12 Dateien geprüft, 2 aktualisiert).',
    },
    {
      id: 'csrun-prev-2',
      jobId: 'csync-prev-2',
      jobName: 'Hetzner Storage Box Tresor (crypt)',
      provider: 'WebDAV',
      direction: 'upload-only',
      status: 'OK',
      durationSec: 19,
      finishedAt: new Date(Date.now() - 14400_000).toISOString(),
      message: 'Clientseitig verschlüsselter Upload zur Hetzner Storage Box abgeschlossen (482 MiB).',
    },
  ],
};

const DIRECTION_LABEL: Record<CloudSyncDirection, string> = {
  bidirectional: 'Zwei-Wege (Beidseitig)',
  'upload-only': 'Nur NAS → Cloud',
  'download-only': 'Nur Cloud → NAS',
};

interface ProviderPreset {
  id: string;
  title: string;
  subtitle: string;
  name: string;
  provider: CloudSyncProvider;
  remoteName: string;
  remotePath: string;
  localPathSuffix: string;
  direction: CloudSyncDirection;
  schedule: 'hourly' | 'daily' | 'manual';
  bandwidthLimitMbps: string;
}

const PROVIDER_PRESETS: ProviderPreset[] = [
  {
    id: 'hetzner-box',
    title: 'Hetzner Storage Box (WebDAV / crypt)',
    subtitle: 'Tägliches Offsite-Backup mit clientseitiger Verschlüsselung · 40 Mbit/s',
    name: 'Hetzner Storage Box Backup',
    provider: 'WebDAV',
    remoteName: 'hetzner-crypt',
    remotePath: 'backup/nas',
    localPathSuffix: 'WichtigeDaten',
    direction: 'upload-only',
    schedule: 'daily',
    bandwidthLimitMbps: '40',
  },
  {
    id: 'nextcloud-2way',
    title: 'Nextcloud 2-Wege-Sync (Familie)',
    subtitle: 'Stündlicher bidirektionaler Abgleich per rclone bisync · 50 Mbit/s',
    name: 'Familien-Dokumente (Nextcloud)',
    provider: 'Nextcloud',
    remoteName: 'nextcloud-familie',
    remotePath: 'Dokumente',
    localPathSuffix: 'Dokumente',
    direction: 'bidirectional',
    schedule: 'hourly',
    bandwidthLimitMbps: '50',
  },
  {
    id: 's3-b2-vault',
    title: 'S3 / Backblaze B2 Tresor',
    subtitle: 'Täglicher NAS → Cloud Objekt-Tresor für Fotos & Archive · 30 Mbit/s',
    name: 'S3 / B2 Offsite-Tresor',
    provider: 'S3',
    remoteName: 'b2-crypt-vault',
    remotePath: 'arctisos-offsite',
    localPathSuffix: 'Archiv',
    direction: 'upload-only',
    schedule: 'daily',
    bandwidthLimitMbps: '30',
  },
  {
    id: 'onedrive-office',
    title: 'OneDrive / Google Drive (Büro)',
    subtitle: 'Täglicher 2-Wege-Abgleich für mobile Arbeitsdateien · 25 Mbit/s',
    name: 'Büro-Ordner (OneDrive)',
    provider: 'OneDrive',
    remoteName: 'onedrive-privat',
    remotePath: 'Arbeit',
    localPathSuffix: 'Arbeit',
    direction: 'bidirectional',
    schedule: 'daily',
    bandwidthLimitMbps: '25',
  },
];

const EXPERT_CHECKLIST_ITEMS = [
  {
    id: 'bisync-resync',
    title: 'Erstlauf für Zwei-Wege-Sync mit --resync initialisieren',
    detail: 'rclone bisync benötigt vor dem regulären Timer-Betrieb einmalig --resync, um beide Dateilisten sauber zu verankern.',
  },
  {
    id: 'rclone-crypt',
    title: 'Clientseitige rclone-crypt-Verschlüsselung vor Hetzner/S3/Nextcloud schalten',
    detail: 'Sensible NAS-Daten werden bereits lokal mit NaCl SecretBox (XSalsa20 + Poly1305) verschlüsselt, bevor ein Byte das LAN verlässt.',
  },
  {
    id: 'bwlimit',
    title: 'Upload-Bandbreitenlimit (--bwlimit) für flüssiges Home-Office setzen',
    detail: 'Verhindert Bufferbloat und blockierte Videokonferenzen während großer Foto- oder Archiv-Uploads.',
  },
  {
    id: 'excludes',
    title: 'Temporäre Dateien (.Trash, .recycle, @eaDir, .DS_Store) ausschließen',
    detail: 'Hält Cloud-Speicherplatz sauber und vermeidet unnötige Konfliktdaten im Zwei-Wege-Abgleich.',
  },
  {
    id: 'verify-check',
    title: 'Monatliche Stichprobe mit rclone check --one-way durchführen',
    detail: 'Vergleicht Prüfsummen zwischen lokalem ZFS-Dataset und Remote-Tresor ohne erneute Datenübertragung.',
  },
];

const EXPERT_CLI_SNIPPETS = [
  {
    label: 'Neues Hetzner / S3 / Nextcloud Remote oder crypt-Layer einrichten',
    cmd: 'rclone config',
  },
  {
    label: 'Zwei-Wege-Sync (Erstlauf mit --resync und Bandbreitenlimit)',
    cmd: 'rclone bisync /srv/tank/Dokumente nextcloud-familie:Dokumente --resync --bwlimit 6M --verbose',
  },
  {
    label: 'Verschlüsseltes Backup zur Hetzner Storage Box inkl. Integritätscheck',
    cmd: 'rclone sync /srv/tank/WichtigeDaten hetzner-crypt:backup/nas --bwlimit 5M --transfers 4 --checkers 8',
  },
  {
    label: 'Prüfsummen-Verifikation & Systemd-Timer-Status prüfen',
    cmd: 'rclone check /srv/tank/WichtigeDaten hetzner-crypt:backup/nas --one-way && systemctl status arctis-cloud-sync.timer',
  },
];

export const CloudTwoWaySyncPanel: React.FC<CloudTwoWaySyncPanelProps> = ({
  connectionMode,
  adminToken,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const isLive = connectionMode === 'live-host';
  const [viewMode, setViewMode] = useState<'guided' | 'expert'>(initialViewMode);
  const [status, setStatus] = useState<CloudTwoWaySyncStatus | null>(isLive ? null : PREVIEW_SYNC_STATUS);
  const [loading, setLoading] = useState(isLive);
  const [busy, setBusy] = useState(false);
  const [runningJobId, setRunningJobId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>({
    'rclone-crypt': true,
    bwlimit: true,
  });

  // Form
  const [name, setName] = useState('');
  const [provider, setProvider] = useState<CloudSyncProvider>('Nextcloud');
  const [remoteName, setRemoteName] = useState('');
  const [remotePath, setRemotePath] = useState('');
  const [localPath, setLocalPath] = useState('/srv/tank/CloudSync');
  const [direction, setDirection] = useState<CloudSyncDirection>('bidirectional');
  const [schedule, setSchedule] = useState<'hourly' | 'daily' | 'manual'>('hourly');
  const [bandwidthLimitMbps, setBandwidthLimitMbps] = useState('0');

  const loadStatus = useCallback(async () => {
    if (!isLive) return;
    setLoading(true);
    setError(null);
    try {
      const data = await fetchLiveCloudTwoWaySyncStatus(adminToken);
      setStatus(data);
      if (data.availableRoots[0]?.path) {
        setLocalPath((prev) => (prev === '/srv/tank/CloudSync' ? `${data.availableRoots[0].path}/CloudSync` : prev));
      }
      if (data.configuredRemotes[0]) {
        setRemoteName((prev) => prev || data.configuredRemotes[0]);
      }
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
        setError('Anmeldung erforderlich, um Zwei-Wege-Cloud-Sync zu verwalten.');
      } else {
        setError(err instanceof Error ? err.message : 'Cloud-Sync-Status konnte nicht geladen werden.');
      }
    } finally {
      setLoading(false);
    }
  }, [isLive, adminToken, onRequireAuth]);

  useEffect(() => {
    if (isLive) void loadStatus();
  }, [isLive, loadStatus]);

  const applyPreset = (preset: ProviderPreset) => {
    const rootBase = status?.availableRoots[0]?.path || '/srv/tank';
    setName(preset.name);
    setProvider(preset.provider);
    setRemoteName(preset.remoteName);
    setRemotePath(preset.remotePath);
    setLocalPath(`${rootBase}/${preset.localPathSuffix}`);
    setDirection(preset.direction);
    setSchedule(preset.schedule);
    setBandwidthLimitMbps(preset.bandwidthLimitMbps);
    onNotify(`Vorlage „${preset.title}“ in das Auftragsformular geladen.`);
  };

  const copyCommand = async (cmd: string) => {
    try {
      await navigator.clipboard.writeText(cmd);
      onNotify('rclone-Befehl in die Zwischenablage kopiert.');
    } catch {
      onNotify('Befehl konnte nicht kopiert werden.');
    }
  };

  const handleSaveJob = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !remoteName.trim() || !localPath.trim()) {
      onNotify('Bitte Auftragsname, rclone-Remote und lokalen NAS-Ordner ausfüllen.');
      return;
    }

    if (!isLive) {
      const job: CloudTwoWaySyncJob = {
        id: `csync-prev-${Date.now()}`,
        name: name.trim(),
        provider,
        remoteName: remoteName.trim(),
        remotePath: remotePath.trim().replace(/^\/+/, ''),
        localPath: localPath.trim(),
        direction,
        schedule,
        bandwidthLimitMbps: Number(bandwidthLimitMbps) || 0,
        enabled: true,
        lastRunAt: null,
        lastStatus: null,
      };
      setStatus((prev) => (prev ? { ...prev, jobs: [...prev.jobs, job] } : prev));
      setName('');
      onNotify(`Vorschau: Cloud-Sync "${job.name}" gespeichert.`);
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const res = await saveLiveCloudTwoWaySyncJob(adminToken, {
        name: name.trim(),
        provider,
        remoteName: remoteName.trim(),
        remotePath: remotePath.trim(),
        localPath: localPath.trim(),
        direction,
        schedule,
        bandwidthLimitMbps: Number(bandwidthLimitMbps) || 0,
        enabled: true,
      });
      setStatus(res.status);
      setName('');
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth?.();
      else {
        const msg = err instanceof Error ? err.message : 'Auftrag konnte nicht gespeichert werden.';
        setError(msg);
        onNotify(msg);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRunJob = async (jobId: string) => {
    if (!isLive) {
      onNotify('Vorschau: Zwei-Wege-Sync simuliert abgeschlossen.');
      return;
    }
    setRunningJobId(jobId);
    setError(null);
    try {
      const res = await runLiveCloudTwoWaySyncJob(adminToken, jobId);
      setStatus(res.status);
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth?.();
      else {
        const msg = err instanceof Error ? err.message : 'Cloud-Sync fehlgeschlagen.';
        setError(msg);
        onNotify(msg);
      }
    } finally {
      setRunningJobId(null);
    }
  };

  const handleDeleteJob = async (job: CloudTwoWaySyncJob) => {
    if (!isLive) {
      setStatus((prev) => (prev ? { ...prev, jobs: prev.jobs.filter((j) => j.id !== job.id) } : prev));
      onNotify(`Vorschau: Auftrag "${job.name}" entfernt.`);
      return;
    }
    setBusy(true);
    try {
      const res = await saveLiveCloudTwoWaySyncJob(adminToken, { deleteId: job.id });
      setStatus(res.status);
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth?.();
      else setError(err instanceof Error ? err.message : 'Löschen fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  };

  const jobs = status?.jobs || [];
  const history = status?.history || [];
  const previewBwMb = Number(bandwidthLimitMbps) > 0 ? ` --bwlimit ${Math.max(1, Math.round(Number(bandwidthLimitMbps) / 8))}M` : '';
  const previewRcloneCmd =
    direction === 'bidirectional'
      ? `rclone bisync "${localPath || '/srv/tank/Dokumente'}" "${remoteName || 'nextcloud-familie'}:${remotePath || 'Dokumente'}"${previewBwMb} --verbose`
      : direction === 'upload-only'
      ? `rclone sync "${localPath || '/srv/tank/WichtigeDaten'}" "${remoteName || 'hetzner-crypt'}:${remotePath || 'backup/nas'}"${previewBwMb} --transfers 4`
      : `rclone sync "${remoteName || 'nextcloud-familie'}:${remotePath || 'Dokumente'}" "${localPath || '/srv/tank/Dokumente'}"${previewBwMb} --transfers 4`;
  const completedChecks = EXPERT_CHECKLIST_ITEMS.filter((i) => checkedItems[i.id]).length;

  return (
    <div className="space-y-6">
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <ArrowLeftRight className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Cloud-2-Wege-Sync &amp; Hetzner / S3 / Nextcloud Backup-Studio
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Synchronisiert NAS-Ordner automatisch per <span className="font-mono">rclone bisync</span> &amp; <span className="font-mono">rclone crypt</span> mit Hetzner Storage Box, Nextcloud, S3/Backblaze B2, OneDrive &amp; Google Drive.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#141414] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setViewMode('guided')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-medium transition-colors ${
                  viewMode === 'guided'
                    ? 'bg-white dark:bg-[#222222] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Wand2 className="w-3.5 h-3.5" />
                Geführter Assistent
              </button>
              <button
                type="button"
                onClick={() => setViewMode('expert')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-medium transition-colors ${
                  viewMode === 'expert'
                    ? 'bg-white dark:bg-[#222222] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <ClipboardCheck className="w-3.5 h-3.5" />
                Experten-Checkliste
              </button>
            </div>
            {isLive && (
              <button
                type="button"
                onClick={() => void loadStatus()}
                disabled={loading || busy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] rounded-lg"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                Aktualisieren
              </button>
            )}
          </div>
        </div>

        {error && (
          <div className="flex items-start gap-2.5 p-3 rounded-lg border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 text-xs text-rose-700 dark:text-rose-300">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02]">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Sync-Aufträge</div>
            <div className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
              {jobs.length}
            </div>
          </div>
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02]">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">rclone Engine</div>
            <div className="text-xs font-semibold mt-1.5 text-slate-800 dark:text-slate-100">
              {status?.rcloneAvailable ? 'Installiert & bereit' : 'rclone fehlt (pacman -S rclone)'}
            </div>
          </div>
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02]">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Erkannte Remotes</div>
            <div className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
              {status?.configuredRemotes.length || 0}
            </div>
          </div>
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02]">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Zeitplan-Dienst</div>
            <div className="text-xs font-semibold mt-1.5 text-slate-800 dark:text-slate-100">
              {status?.timerActive ? 'Aktiv (stündlich)' : 'Manuell / inaktiv'}
            </div>
          </div>
        </div>
      </section>

      {viewMode === 'expert' ? (
        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-white/[0.08]">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white inline-flex items-center gap-2">
                <Terminal className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                Experten-Checkliste: rclone bisync, crypt &amp; Offsite-Verifikation
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Praxis-Checkliste für revisionssichere Cloud-Backups und konfliktfreien Zwei-Wege-Sync auf Arch Linux.
              </p>
            </div>
            <span className="font-mono text-xs tabular-nums text-slate-500">
              {completedChecks}/{EXPERT_CHECKLIST_ITEMS.length} geprüft
            </span>
          </div>

          <div className="space-y-2.5">
            {EXPERT_CHECKLIST_ITEMS.map((item) => {
              const checked = Boolean(checkedItems[item.id]);
              return (
                <label
                  key={item.id}
                  className="flex items-start gap-3 p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/50 dark:bg-[#111111] cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) => setCheckedItems((prev) => ({ ...prev, [item.id]: e.target.checked }))}
                    className="mt-0.5"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 dark:text-white">{item.title}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{item.detail}</div>
                  </div>
                </label>
              );
            })}
          </div>

          <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-white/[0.08]">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Arch / rclone CLI-Kommandos
            </div>
            {EXPERT_CLI_SNIPPETS.map((snippet) => (
              <div
                key={snippet.label}
                className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/60 dark:bg-[#111111] space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-200">{snippet.label}</span>
                  <button
                    type="button"
                    onClick={() => void copyCommand(snippet.cmd)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] border border-slate-200 dark:border-white/[0.12] hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                  >
                    <Copy className="w-3 h-3" />
                    Kopieren
                  </button>
                </div>
                <pre className="text-[11px] font-mono text-slate-800 dark:text-slate-200 overflow-x-auto whitespace-pre-wrap break-all">
                  {snippet.cmd}
                </pre>
              </div>
            ))}
          </div>
        </section>
      ) : (
        <>
          {/* 1-Click Cloud Provider Presets */}
          <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                1-Klick Cloud-Provider-Vorlagen
              </h3>
              <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                Empfehlung: rclone crypt aktivieren
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {PROVIDER_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyPreset(preset)}
                  className="text-left p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.09] bg-slate-50/50 dark:bg-[#111111] hover:border-[#0067C0] dark:hover:border-[#4CC2FF] transition-colors space-y-1"
                >
                  <div className="text-xs font-semibold text-slate-900 dark:text-white">{preset.title}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">{preset.subtitle}</div>
                  <div className="text-[11px] font-mono text-slate-400">
                    {preset.remoteName}:{preset.remotePath} · {DIRECTION_LABEL[preset.direction]}
                  </div>
                </button>
              ))}
            </div>
          </section>

          {/* Active Jobs List */}
          <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Eingerichtete Cloud-Synchronisationen
            </h3>

            {loading && !status ? (
              <div className="py-8 text-center text-xs text-slate-500">Lade Cloud-Sync-Aufträge...</div>
            ) : jobs.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500 border border-dashed border-slate-200 dark:border-white/[0.1] rounded-lg">
                Noch kein Zwei-Wege-Sync eingerichtet. Wählen Sie oben eine Provider-Vorlage oder legen Sie unten einen Auftrag an.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-white/[0.06] border border-slate-200 dark:border-white/[0.08] rounded-lg">
                {jobs.map((job) => (
                  <div key={job.id} className="p-4 flex flex-wrap items-center justify-between gap-4">
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Cloud className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                        <span className="text-sm font-semibold text-slate-900 dark:text-white">{job.name}</span>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                          · {job.provider} · {DIRECTION_LABEL[job.direction]}
                        </span>
                        {job.lastStatus && (
                          <span
                            className={`text-[11px] font-medium ${
                              job.lastStatus === 'OK'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            · {job.lastStatus}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                        {job.localPath} ⇄ {job.remoteName}:{job.remotePath || '/'}
                      </div>
                      <div className="text-[11px] text-slate-400 flex items-center gap-2">
                        <Clock className="w-3 h-3" />
                        <span>
                          Intervall: {job.schedule === 'hourly' ? 'Stündlich' : job.schedule === 'daily' ? 'Täglich' : 'Manuell'}
                          {job.bandwidthLimitMbps > 0 ? ` · Limit: ${job.bandwidthLimitMbps} Mbit/s` : ''}
                          {job.lastRunAt ? ` · Zuletzt: ${new Date(job.lastRunAt).toLocaleString('de-DE')}` : ''}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={runningJobId === job.id || busy}
                        onClick={() => void handleRunJob(job.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg disabled:opacity-50"
                      >
                        <Play className="w-3.5 h-3.5" />
                        {runningJobId === job.id ? 'Synchronisiere...' : 'Jetzt abgleichen'}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleDeleteJob(job)}
                        className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg"
                        title="Auftrag löschen"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* New Job Form + Live rclone Preview */}
          <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Plus className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Neuen Cloud-Sync-Auftrag anlegen</h3>
            </div>

            <form onSubmit={handleSaveJob} className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              <label className="block space-y-1 text-xs">
                <span className="font-medium text-slate-700 dark:text-slate-300">Bezeichnung</span>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="z. B. Hetzner Storage Box"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.14] bg-slate-50 dark:bg-[#141414] text-slate-900 dark:text-white"
                  required
                />
              </label>

              <label className="block space-y-1 text-xs">
                <span className="font-medium text-slate-700 dark:text-slate-300">Cloud-Anbieter</span>
                <select
                  value={provider}
                  onChange={(e) => setProvider(e.target.value as CloudSyncProvider)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.14] bg-slate-50 dark:bg-[#141414] text-slate-900 dark:text-white"
                >
                  <option value="Nextcloud">Nextcloud (WebDAV)</option>
                  <option value="WebDAV">Hetzner Storage Box / WebDAV</option>
                  <option value="S3">S3 / Backblaze B2 Cloud</option>
                  <option value="OneDrive">Microsoft OneDrive</option>
                  <option value="Google Drive">Google Drive</option>
                  <option value="Dropbox">Dropbox</option>
                </select>
              </label>

              <label className="block space-y-1 text-xs">
                <span className="font-medium text-slate-700 dark:text-slate-300">rclone Remote-Name</span>
                <input
                  type="text"
                  list="arctis-rclone-remotes"
                  value={remoteName}
                  onChange={(e) => setRemoteName(e.target.value)}
                  placeholder="z. B. hetzner-crypt"
                  className="w-full px-3 py-2 rounded-lg font-mono border border-slate-200 dark:border-white/[0.14] bg-slate-50 dark:bg-[#141414] text-slate-900 dark:text-white"
                  required
                />
                <datalist id="arctis-rclone-remotes">
                  {(status?.configuredRemotes || []).map((r) => (
                    <option key={r} value={r} />
                  ))}
                </datalist>
              </label>

              <label className="block space-y-1 text-xs">
                <span className="font-medium text-slate-700 dark:text-slate-300">Ordner in der Cloud</span>
                <input
                  type="text"
                  value={remotePath}
                  onChange={(e) => setRemotePath(e.target.value)}
                  placeholder="z. B. backup/nas"
                  className="w-full px-3 py-2 rounded-lg font-mono border border-slate-200 dark:border-white/[0.14] bg-slate-50 dark:bg-[#141414] text-slate-900 dark:text-white"
                />
              </label>

              <label className="block space-y-1 text-xs">
                <span className="font-medium text-slate-700 dark:text-slate-300">Lokaler NAS-Ordner</span>
                <input
                  type="text"
                  value={localPath}
                  onChange={(e) => setLocalPath(e.target.value)}
                  placeholder="/srv/tank/Dokumente"
                  className="w-full px-3 py-2 rounded-lg font-mono border border-slate-200 dark:border-white/[0.14] bg-slate-50 dark:bg-[#141414] text-slate-900 dark:text-white"
                  required
                />
              </label>

              <label className="block space-y-1 text-xs">
                <span className="font-medium text-slate-700 dark:text-slate-300">Sync-Richtung</span>
                <select
                  value={direction}
                  onChange={(e) => setDirection(e.target.value as CloudSyncDirection)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.14] bg-slate-50 dark:bg-[#141414] text-slate-900 dark:text-white"
                >
                  <option value="bidirectional">Zwei-Wege (Beidseitig · rclone bisync)</option>
                  <option value="upload-only">Nur NAS → Cloud sichern</option>
                  <option value="download-only">Nur Cloud → NAS spiegeln</option>
                </select>
              </label>

              <label className="block space-y-1 text-xs">
                <span className="font-medium text-slate-700 dark:text-slate-300">Zeitplan</span>
                <select
                  value={schedule}
                  onChange={(e) => setSchedule(e.target.value as 'hourly' | 'daily' | 'manual')}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.14] bg-slate-50 dark:bg-[#141414] text-slate-900 dark:text-white"
                >
                  <option value="hourly">Stündlich automatisch</option>
                  <option value="daily">Täglich automatisch</option>
                  <option value="manual">Nur manuell</option>
                </select>
              </label>

              <label className="block space-y-1 text-xs">
                <span className="font-medium text-slate-700 dark:text-slate-300">Bandbreiten-Limit (Mbit/s, 0 = unbegrenzt)</span>
                <input
                  type="number"
                  min={0}
                  max={1000}
                  value={bandwidthLimitMbps}
                  onChange={(e) => setBandwidthLimitMbps(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg font-mono border border-slate-200 dark:border-white/[0.14] bg-slate-50 dark:bg-[#141414] text-slate-900 dark:text-white"
                />
              </label>

              <div className="flex items-end justify-end">
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {busy ? 'Speichere...' : 'Auftrag speichern'}
                </button>
              </div>
            </form>

            <div className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/60 dark:bg-[#111111] space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="font-medium text-slate-600 dark:text-slate-300">Vorschau des erzeugten rclone-Befehls</span>
                <button
                  type="button"
                  onClick={() => void copyCommand(previewRcloneCmd)}
                  className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-900 dark:hover:text-white"
                >
                  <Copy className="w-3 h-3" />
                  Kopieren
                </button>
              </div>
              <pre className="text-[11px] font-mono text-slate-800 dark:text-slate-200 overflow-x-auto whitespace-pre-wrap break-all">
                {previewRcloneCmd}
              </pre>
            </div>
          </section>

          {/* Sync History */}
          {history.length > 0 && (
            <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Letzte Synchronisationen
              </h3>
              <div className="divide-y divide-slate-100 dark:divide-white/[0.06] text-xs">
                {history.slice(0, 8).map((h) => (
                  <div key={h.id} className="py-2.5 flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2 min-w-0">
                      {h.status === 'OK' ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                      ) : (
                        <AlertTriangle className="w-3.5 h-3.5 text-rose-500 shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0">
                        <div className="font-medium text-slate-800 dark:text-slate-100">
                          {h.jobName} <span className="text-slate-400">· {h.provider} · {h.durationSec}s</span>
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{h.message}</div>
                      </div>
                    </div>
                    <span className="text-[11px] text-slate-400 font-mono shrink-0">
                      {new Date(h.finishedAt).toLocaleString('de-DE')}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
};
