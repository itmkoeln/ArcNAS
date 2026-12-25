import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArchiveRestore,
  ChevronRight,
  Clock,
  FileText,
  Folder,
  FolderOpen,
  HardDrive,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import {
  SnapshotBrowseEntry,
  SnapshotBrowseResponse,
  SnapshotBrowseRootItem,
  fetchLiveSnapshotBrowse,
  restoreLiveSnapshotFile,
} from '../../utils/liveHostClient';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface SnapshotFileBrowserPanelProps {
  liveConnected?: boolean;
  liveAuthToken?: string | null;
  onAddLog?: (type: 'info' | 'warn' | 'error' | 'success', source: string, msg: string) => void;
  initialViewMode?: DualViewMode;
}

const PREVIEW_SNAPSHOTS: SnapshotBrowseRootItem[] = [
  {
    id: 'zfs-tank-daily',
    label: 'tank/daten @ auto-2026-12-21_0300',
    fsType: 'zfs',
    path: '/mnt/tank/daten/.zfs/snapshot/auto-2026-12-21_0300',
    snapshotName: 'auto-2026-12-21_0300',
    createdAt: '2026-12-21T03:00:00.000Z',
  },
  {
    id: 'zfs-tank-weekly',
    label: 'tank/daten @ weekly-2026-12-14',
    fsType: 'zfs',
    path: '/mnt/tank/daten/.zfs/snapshot/weekly-2026-12-14',
    snapshotName: 'weekly-2026-12-14',
    createdAt: '2026-12-14T02:00:00.000Z',
  },
  {
    id: 'btrfs-srv-photos',
    label: 'btrfs /srv/fotos @ snap-2026-12-20',
    fsType: 'btrfs',
    path: '/srv/fotos/.snapshots/snap-2026-12-20',
    snapshotName: 'snap-2026-12-20',
    createdAt: '2026-12-20T22:15:00.000Z',
  },
];

const PREVIEW_TREE: Record<string, SnapshotBrowseEntry[]> = {
  '/mnt/tank/daten/.zfs/snapshot/auto-2026-12-21_0300': [
    {
      name: 'Buchhaltung',
      path: '/mnt/tank/daten/.zfs/snapshot/auto-2026-12-21_0300/Buchhaltung',
      isDir: true,
      sizeBytes: 0,
      mtime: '2026-12-20T18:12:00.000Z',
    },
    {
      name: 'Docker-Configs',
      path: '/mnt/tank/daten/.zfs/snapshot/auto-2026-12-21_0300/Docker-Configs',
      isDir: true,
      sizeBytes: 0,
      mtime: '2026-12-21T01:40:00.000Z',
    },
    {
      name: 'jahresabschluss-2026.xlsx',
      path: '/mnt/tank/daten/.zfs/snapshot/auto-2026-12-21_0300/jahresabschluss-2026.xlsx',
      isDir: false,
      sizeBytes: 482304,
      mtime: '2026-12-20T17:55:00.000Z',
    },
    {
      name: 'smb-freigaben-backup.conf',
      path: '/mnt/tank/daten/.zfs/snapshot/auto-2026-12-21_0300/smb-freigaben-backup.conf',
      isDir: false,
      sizeBytes: 14820,
      mtime: '2026-12-19T14:22:00.000Z',
    },
  ],
  '/mnt/tank/daten/.zfs/snapshot/auto-2026-12-21_0300/Buchhaltung': [
    {
      name: 'Rechnung-2026-1204.pdf',
      path: '/mnt/tank/daten/.zfs/snapshot/auto-2026-12-21_0300/Buchhaltung/Rechnung-2026-1204.pdf',
      isDir: false,
      sizeBytes: 215400,
      mtime: '2026-12-18T09:11:00.000Z',
    },
    {
      name: 'ELSTER-Export-Q4.xml',
      path: '/mnt/tank/daten/.zfs/snapshot/auto-2026-12-21_0300/Buchhaltung/ELSTER-Export-Q4.xml',
      isDir: false,
      sizeBytes: 64910,
      mtime: '2026-12-20T16:40:00.000Z',
    },
  ],
  '/mnt/tank/daten/.zfs/snapshot/auto-2026-12-21_0300/Docker-Configs': [
    {
      name: 'immich-compose.yml',
      path: '/mnt/tank/daten/.zfs/snapshot/auto-2026-12-21_0300/Docker-Configs/immich-compose.yml',
      isDir: false,
      sizeBytes: 6240,
      mtime: '2026-12-20T21:10:00.000Z',
    },
    {
      name: 'paperless.env',
      path: '/mnt/tank/daten/.zfs/snapshot/auto-2026-12-21_0300/Docker-Configs/paperless.env',
      isDir: false,
      sizeBytes: 1280,
      mtime: '2026-12-21T01:35:00.000Z',
    },
  ],
  '/mnt/tank/daten/.zfs/snapshot/weekly-2026-12-14': [
    {
      name: 'jahresabschluss-2026-entwurf.xlsx',
      path: '/mnt/tank/daten/.zfs/snapshot/weekly-2026-12-14/jahresabschluss-2026-entwurf.xlsx',
      isDir: false,
      sizeBytes: 421120,
      mtime: '2026-12-13T15:20:00.000Z',
    },
    {
      name: 'nginx-vhost-archive.tar.gz',
      path: '/mnt/tank/daten/.zfs/snapshot/weekly-2026-12-14/nginx-vhost-archive.tar.gz',
      isDir: false,
      sizeBytes: 1842300,
      mtime: '2026-12-14T01:58:00.000Z',
    },
  ],
  '/srv/fotos/.snapshots/snap-2026-12-20': [
    {
      name: 'Arktis-Expedition-RAW-001.dng',
      path: '/srv/fotos/.snapshots/snap-2026-12-20/Arktis-Expedition-RAW-001.dng',
      isDir: false,
      sizeBytes: 42810200,
      mtime: '2026-12-20T19:05:00.000Z',
    },
    {
      name: 'Familienalbum-2026.zip',
      path: '/srv/fotos/.snapshots/snap-2026-12-20/Familienalbum-2026.zip',
      isDir: false,
      sizeBytes: 168400120,
      mtime: '2026-12-19T20:15:00.000Z',
    },
  ],
};

function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '-';
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${bytes} B`;
}

export const SnapshotFileBrowserPanel: React.FC<SnapshotFileBrowserPanelProps> = ({
  liveConnected = false,
  liveAuthToken = null,
  onAddLog,
  initialViewMode = 'guided',
}) => {
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const [snapshots, setSnapshots] = useState<SnapshotBrowseRootItem[]>(PREVIEW_SNAPSHOTS);
  const [currentPath, setCurrentPath] = useState<string>(PREVIEW_SNAPSHOTS[0].path);
  const [parentPath, setParentPath] = useState<string | null>(null);
  const [entries, setEntries] = useState<SnapshotBrowseEntry[]>(PREVIEW_TREE[PREVIEW_SNAPSHOTS[0].path] || []);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [restoreMode, setRestoreMode] = useState<'safe_folder' | 'original'>('safe_folder');
  const [confirmOverwrite, setConfirmOverwrite] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);
  const [restoringPath, setRestoringPath] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  const [restoreHistory, setRestoreHistory] = useState<
    Array<{ id: string; sourcePath: string; restoredPath: string; mode: string; at: string }>
  >([]);

  const loadDirectory = useCallback(
    async (targetPath = '') => {
      setFeedback(null);
      if (!liveConnected) {
        const effectivePath = targetPath || PREVIEW_SNAPSHOTS[0].path;
        setSnapshots(PREVIEW_SNAPSHOTS);
        setCurrentPath(effectivePath);
        const matchingRoot = PREVIEW_SNAPSHOTS.find((s) => effectivePath.startsWith(s.path));
        if (matchingRoot && effectivePath !== matchingRoot.path) {
          const parts = effectivePath.split('/');
          parts.pop();
          setParentPath(parts.join('/'));
        } else {
          setParentPath(null);
        }
        setEntries(PREVIEW_TREE[effectivePath] || []);
        return;
      }

      setLoading(true);
      try {
        const res: SnapshotBrowseResponse = await fetchLiveSnapshotBrowse(liveAuthToken, targetPath);
        setSnapshots(res.snapshots);
        setCurrentPath(res.currentPath);
        setParentPath(res.parentPath);
        setEntries(res.entries);
      } catch (err) {
        setFeedback({
          tone: 'err',
          text: err instanceof Error ? err.message : 'Snapshot-Verzeichnis konnte nicht geladen werden.',
        });
      } finally {
        setLoading(false);
      }
    },
    [liveConnected, liveAuthToken]
  );

  useEffect(() => {
    void loadDirectory('');
  }, [loadDirectory]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter((item) => item.name.toLowerCase().includes(q));
  }, [entries, searchQuery]);

  const handleRestoreEntry = async (entry: SnapshotBrowseEntry) => {
    if (restoreMode === 'original' && !confirmOverwrite) {
      setFeedback({
        tone: 'err',
        text: 'Bitte vor dem Überschreiben am Originalpfad die Sicherheits-Checkbox aktivieren.',
      });
      return;
    }

    setRestoringPath(entry.path);
    setFeedback(null);
    try {
      if (!liveConnected) {
        const restoredPath =
          restoreMode === 'safe_folder'
            ? `/mnt/tank/_restored/${new Date().toISOString().slice(0, 10)}_${entry.name}`
            : entry.path.replace(/\/(\.zfs\/snapshot|\.snapshots)\/[^/]+/, '');
        const msg = `„${entry.name}“ wiederhergestellt nach ${restoredPath} (Vorschau).`;
        setFeedback({ tone: 'ok', text: msg });
        setRestoreHistory((prev) => [
          {
            id: `${Date.now()}-${entry.name}`,
            sourcePath: entry.path,
            restoredPath,
            mode: restoreMode,
            at: new Date().toLocaleTimeString('de-DE'),
          },
          ...prev.slice(0, 7),
        ]);
        onAddLog?.('success', 'Snapshot-Browser', msg);
        return;
      }

      const res = await restoreLiveSnapshotFile(liveAuthToken, {
        sourcePath: entry.path,
        mode: restoreMode,
        confirmOverwrite: restoreMode === 'original' ? confirmOverwrite : undefined,
      });
      setFeedback({ tone: 'ok', text: res.message });
      setRestoreHistory((prev) => [
        {
          id: `${Date.now()}-${entry.name}`,
          sourcePath: res.sourcePath,
          restoredPath: res.restoredPath,
          mode: res.mode,
          at: new Date().toLocaleTimeString('de-DE'),
        },
        ...prev.slice(0, 7),
      ]);
      onAddLog?.('success', 'Snapshot-Browser', res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Einzeldatei-Restore fehlgeschlagen.';
      setFeedback({ tone: 'err', text: msg });
      onAddLog?.('error', 'Snapshot-Browser', msg);
    } finally {
      setRestoringPath(null);
    }
  };

  const zfsSnapCount = snapshots.filter((s) => s.fsType === 'zfs').length;
  const btrfsSnapCount = snapshots.filter((s) => s.fsType === 'btrfs').length;

  return (
    <div className="space-y-5">
      <DualViewStudioBanner
        title="Snapshot-Dateibrowser & Einzel-Restore Studio"
        subtitle="Granulare Einzeldatei-Wiederherstellung aus OpenZFS (.zfs/snapshot) & Btrfs-Snapshots ohne Voll-Rollback."
        versionTag="v3.8.0 Arktika Lanio"
        mode={studioMode}
        onModeChange={setStudioMode}
        onNotify={(msg: string) => onAddLog?.('info', 'Snapshot-Browser', msg)}
        reportFilename="arctisos-snapshot-file-browser.txt"
        buildReportText={() =>
          [
            `ArctisOS Snapshot-Dateibrowser & Restore-Protokoll`,
            `Aktiver Pfad: ${currentPath} · Restore-Modus: ${restoreMode}`,
            `Snapshots: ${snapshots.length} (ZFS=${zfsSnapCount}, Btrfs=${btrfsSnapCount}) · Sitzungs-Restores: ${restoreHistory.length}`,
            ...restoreHistory.map((r) => `  [${r.at}] ${r.sourcePath} -> ${r.restoredPath} (${r.mode})`),
          ].join('\n')
        }
        kpis={[
          { label: 'Snapshots erkannt', value: `${snapshots.length}`, sublabel: `${zfsSnapCount} ZFS · ${btrfsSnapCount} Btrfs`, tone: snapshots.length > 0 ? 'ok' : 'warn' },
          { label: 'Aktuelle Einträge', value: `${filteredEntries.length}`, sublabel: 'Im gewählten Pfad' },
          { label: 'Restore-Ziel', value: restoreMode === 'safe_folder' ? '_restored/' : 'Originalpfad', sublabel: restoreMode === 'safe_folder' ? 'Kein Überschreiben' : 'Mit Freigabe', tone: restoreMode === 'safe_folder' ? 'ok' : 'warn' },
          { label: 'Restores (Sitzung)', value: `${restoreHistory.length}`, sublabel: liveConnected ? 'Live-Host' : 'Vorschau' },
        ]}
        templates={[
          {
            id: 'snap-safe-mode',
            title: 'Sicherer Restore-Ordner (_restored/)',
            description: 'Aktiviert den zerstörungsfreien Wiederherstellungsmodus ohne Überschreiben produktiver Dateien.',
            actionLabel: 'Sicher-Modus aktivieren',
            onApply: () => {
              setRestoreMode('safe_folder');
              setConfirmOverwrite(false);
              setFeedback({ tone: 'ok', text: 'Sicherer Restore-Modus (_restored/) aktiviert.' });
            },
          },
          {
            id: 'snap-filter-docs',
            title: 'Buchhaltungs- & Konfigurationsdateien filtern',
            description: 'Filtert die aktuelle Snapshot-Ansicht gezielt nach .xlsx, .pdf oder .conf Sicherungen.',
            actionLabel: 'Filter setzen',
            onApply: () => {
              setSearchQuery('.conf');
              setFeedback({ tone: 'ok', text: 'Dateifilter auf „.conf“ gesetzt.' });
            },
          },
          {
            id: 'snap-reload-all',
            title: 'Alle ZFS- & Btrfs-Snapshots neu einlesen',
            description: 'Liest aktuelle Snapshot-Mountpunkte unter /mnt und /srv frisch vom Dateisystem ein.',
            actionLabel: 'Neu einlesen',
            onApply: () => {
              void loadDirectory('');
            },
          },
        ]}
        expertChecks={[
          {
            id: 'snap-zfs-dir',
            title: 'Versteckten ZFS-Snapshot-Ordner auflisten',
            command: 'ls -la /mnt/tank/daten/.zfs/snapshot/',
            description: 'Zeigt alle schreibgeschützten ZFS-Zeitpunkte direkt im Dateisystem für cp/rsync-Restores.',
          },
          {
            id: 'snap-zfs-list',
            title: 'Rekursive ZFS-Snapshot-Übersicht',
            command: 'zfs list -t snapshot -r',
            description: 'Listet Erstellungszeitpunkte, referenzierte Größe und benutzten Delta-Speicher je Snapshot.',
          },
          {
            id: 'snap-btrfs-list',
            title: 'Btrfs-Snapshots je Subvolume prüfen',
            command: 'btrfs subvolume list -s /srv/fotos',
            description: 'Zeigt alle Read-Only-Snapshots inklusive Generation-ID und UUID auf Btrfs-Volumes.',
          },
        ]}
      />

      {/* Header */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <ArchiveRestore className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Interaktiver Snapshot- &amp; Backup-Dateibrowser mit Einzel-Restore
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Durchsuche OpenZFS- (<code>.zfs/snapshot</code>) &amp; Btrfs-Snapshots dateigenau und stelle einzelne Dateien sicher ohne Voll-Rollback wieder her.
          </p>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={() => void loadDirectory(currentPath)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.14] text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Snapshots neu einlesen
        </button>
      </section>

      {feedback && (
        <div
          className={`px-4 py-2.5 rounded-lg border text-xs ${
            feedback.tone === 'ok'
              ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
              : 'border-rose-500/35 bg-rose-500/10 text-rose-800 dark:text-rose-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Restore Mode & Safety Options */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-slate-700 dark:text-slate-200">Restore-Zielmodus:</span>
          <button
            type="button"
            onClick={() => setRestoreMode('safe_folder')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border font-medium transition-colors ${
              restoreMode === 'safe_folder'
                ? 'border-emerald-500/45 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                : 'border-slate-200 dark:border-white/[0.12] text-slate-600 dark:text-slate-300'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            Sicher in _restored/ Ordner (Empfohlen)
          </button>
          <button
            type="button"
            onClick={() => setRestoreMode('original')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border font-medium transition-colors ${
              restoreMode === 'original'
                ? 'border-amber-500/45 bg-amber-500/12 text-amber-800 dark:text-amber-300'
                : 'border-slate-200 dark:border-white/[0.12] text-slate-600 dark:text-slate-300'
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            Originalpfad überschreiben
          </button>
        </div>

        {restoreMode === 'original' && (
          <label className="inline-flex items-center gap-2 text-amber-700 dark:text-amber-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={confirmOverwrite}
              onChange={(e) => setConfirmOverwrite(e.target.checked)}
              className="rounded accent-amber-500"
            />
            <span>Bestehende Datei am Originalpfad ausdrücklich überschreiben</span>
          </label>
        )}
      </section>

      {/* Main Split: Snapshot Sources + File Explorer */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Available Snapshots */}
        <aside className="lg:col-span-4 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-white/[0.08]">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Erkannte Snapshots ({snapshots.length})
            </h3>
            <HardDrive className="w-3.5 h-3.5 text-slate-400" />
          </div>

          {snapshots.length === 0 ? (
            <p className="text-xs text-slate-500 py-4 text-center">
              Keine ZFS- oder Btrfs-Snapshots unter /mnt oder /srv gefunden.
            </p>
          ) : (
            <div className="space-y-1.5">
              {snapshots.map((snap) => {
                const active = currentPath.startsWith(snap.path);
                return (
                  <button
                    key={snap.id}
                    type="button"
                    onClick={() => void loadDirectory(snap.path)}
                    className={`w-full text-left p-2.5 rounded-lg border text-xs transition-colors ${
                      active
                        ? 'border-[#0067C0]/50 dark:border-[#4CC2FF]/45 bg-[#0067C0]/10 dark:bg-[#4CC2FF]/10 text-slate-900 dark:text-white'
                        : 'border-slate-200 dark:border-white/[0.08] hover:bg-slate-50 dark:hover:bg-white/[0.04] text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold truncate">{snap.snapshotName}</span>
                      <span className="text-[10px] font-mono uppercase text-slate-500 dark:text-slate-400">
                        {snap.fsType}
                      </span>
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {snap.label}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </aside>

        {/* Right: Directory Contents & 1-Click Restore */}
        <section className="lg:col-span-8 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-white/[0.08]">
            <div className="flex items-center gap-1.5 min-w-0 font-mono text-xs text-slate-700 dark:text-slate-200">
              <FolderOpen className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />
              <span className="truncate">{currentPath || '/'}</span>
            </div>

            <div className="flex items-center gap-2">
              {parentPath && (
                <button
                  type="button"
                  onClick={() => void loadDirectory(parentPath)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-white/[0.12] text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.05]"
                >
                  <RotateCcw className="w-3 h-3" />
                  Ebene hoch
                </button>
              )}
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Dateiname filtern…"
                  className="pl-8 pr-3 py-1 text-xs rounded-lg bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white w-44"
                />
              </div>
            </div>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-white/[0.07] border border-slate-200 dark:border-white/[0.08] rounded-lg overflow-hidden">
            {filteredEntries.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                Keine Dateien oder Ordner im gewählten Snapshot-Pfad gefunden.
              </div>
            ) : (
              filteredEntries.map((entry) => {
                const busy = restoringPath === entry.path;
                return (
                  <div
                    key={entry.path}
                    className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs hover:bg-slate-50/70 dark:hover:bg-white/[0.03]"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {entry.isDir ? (
                        <Folder className="w-4 h-4 text-amber-500 shrink-0" />
                      ) : (
                        <FileText className="w-4 h-4 text-slate-400 shrink-0" />
                      )}
                      {entry.isDir ? (
                        <button
                          type="button"
                          onClick={() => void loadDirectory(entry.path)}
                          className="font-mono font-semibold text-slate-900 dark:text-white hover:text-[#0067C0] dark:hover:text-[#4CC2FF] inline-flex items-center gap-1 truncate"
                        >
                          <span>{entry.name}</span>
                          <ChevronRight className="w-3.5 h-3.5 opacity-60" />
                        </button>
                      ) : (
                        <span className="font-mono text-slate-800 dark:text-slate-100 truncate">
                          {entry.name}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                        {entry.isDir ? 'Ordner' : formatFileSize(entry.sizeBytes)}
                      </span>
                      <span className="hidden sm:inline-flex items-center gap-1 font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                        <Clock className="w-3 h-3" />
                        {entry.mtime.slice(0, 16).replace('T', ' ')}
                      </span>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleRestoreEntry(entry)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#0067C0] dark:bg-[#0078D4] text-white font-medium text-[11px] hover:opacity-90 disabled:opacity-40"
                      >
                        <ArchiveRestore className="w-3 h-3" />
                        {busy ? 'Stelle her…' : 'Einzel-Restore'}
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {restoreHistory.length > 0 && (
            <div className="pt-2 space-y-1.5">
              <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Letzte Wiederherstellungen dieser Sitzung
              </h4>
              <div className="space-y-1">
                {restoreHistory.map((item) => (
                  <div
                    key={item.id}
                    className="px-3 py-1.5 rounded-lg bg-emerald-500/[0.06] border border-emerald-500/20 text-[11px] font-mono flex flex-wrap items-center justify-between gap-2 text-emerald-800 dark:text-emerald-200"
                  >
                    <span className="truncate">{item.restoredPath}</span>
                    <span className="text-[10px] opacity-80">{item.at} · {item.mode}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
