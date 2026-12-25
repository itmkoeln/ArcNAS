import React, { useCallback, useEffect, useState } from 'react';
import { LiveHostPendingCard, useLiveArrayState, useLiveDataState } from '../LiveHostPendingCard';
import {
  Clock,
  Eye,
  FileText,
  Folder,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  FileHubSearchHit,
  FileHubSnapshotEntry,
  FileHubStatusResponse,
  fetchLiveFileHubStatus,
  runLiveFileHubAction,
} from '../../utils/liveHostClient';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface FileTimeMachineHubPanelProps {
  liveConnected?: boolean;
  liveAuthToken?: string | null;
  initialMode?: 'timemachine' | 'search' | 'recycle';
  onAddLog?: (type: 'info' | 'warn' | 'error' | 'success', source: string, msg: string) => void;
  initialViewMode?: DualViewMode;
}

const PREVIEW_HUB: FileHubStatusResponse = {
  ok: true,
  checkedAt: new Date().toISOString(),
  roots: [
    { dataset: 'tank/daten', mountpoint: '/tank/daten', kind: 'zfs' },
    { dataset: 'tank/fotos', mountpoint: '/tank/fotos', kind: 'zfs' },
    { dataset: 'tank/dokumente', mountpoint: '/tank/dokumente', kind: 'zfs' },
  ],
  snapshots: [
    { fullName: 'tank/daten@autosnap_2026-12-19_04:00:00_hourly', dataset: 'tank/daten', snapName: 'autosnap_2026-12-19_04:00:00_hourly', mountpoint: '/tank/daten', createdAt: '2026-12-19T04:00:00Z', usedBytes: 18_400_000 },
    { fullName: 'tank/daten@autosnap_2026-12-18_00:00:00_daily', dataset: 'tank/daten', snapName: 'autosnap_2026-12-18_00:00:00_daily', mountpoint: '/tank/daten', createdAt: '2026-12-18T00:00:00Z', usedBytes: 142_000_000 },
    { fullName: 'tank/dokumente@autosnap_2026-12-19_04:00:00_hourly', dataset: 'tank/dokumente', snapName: 'autosnap_2026-12-19_04:00:00_hourly', mountpoint: '/tank/dokumente', createdAt: '2026-12-19T04:00:00Z', usedBytes: 4_200_000 },
  ],
  recycleItems: [
    { id: 'prev-1', rootMount: '/tank/daten', recycleDirName: '#recycle', name: 'Steuererklaerung_2025_Entwurf.pdf', isDir: false, sizeBytes: 2_840_120, deletedAt: '2026-12-18T19:22:00Z' },
    { id: 'prev-2', rootMount: '/tank/dokumente', recycleDirName: '#recycle', name: 'Hausnetz_VLAN_Plan.md', isDir: false, sizeBytes: 14_920, deletedAt: '2026-12-17T11:05:00Z' },
  ],
  tools: { zfs: true, rg: true, fd: true },
};

const PREVIEW_SNAP_ENTRIES: FileHubSnapshotEntry[] = [
  { name: 'Buchhaltung', relPath: 'Buchhaltung', isDir: true, sizeBytes: 0, mtime: '2026-12-18T14:20:00Z' },
  { name: 'Projekt_Arctis_Notizen.md', relPath: 'Projekt_Arctis_Notizen.md', isDir: false, sizeBytes: 8420, mtime: '2026-12-18T21:10:00Z' },
  { name: 'docker-compose.backup.yaml', relPath: 'docker-compose.backup.yaml', isDir: false, sizeBytes: 3120, mtime: '2026-12-17T08:15:00Z' },
];

function fmtSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export const FileTimeMachineHubPanel: React.FC<FileTimeMachineHubPanelProps> = ({
  liveConnected = false,
  liveAuthToken = null,
  initialMode = 'timemachine',
  onAddLog,
  initialViewMode = 'guided',
}) => {
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const [mode, setMode] = useState<'timemachine' | 'search' | 'recycle'>(initialMode);
  const [hub, setHub] = useLiveDataState<FileHubStatusResponse>(liveConnected, PREVIEW_HUB);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  // Time Machine state
  const [selectedSnap, setSelectedSnap] = useState<string>(liveConnected ? '' : PREVIEW_HUB.snapshots[0]?.fullName || '');
  const [snapPath, setSnapPath] = useState('');
  const [snapEntries, setSnapEntries] = useLiveArrayState<FileHubSnapshotEntry>(liveConnected, PREVIEW_SNAP_ENTRIES);

  // Preview drawer
  const [previewModal, setPreviewModal] = useState<{
    name: string;
    kind: 'text' | 'binary';
    sizeBytes: number;
    content: string;
    truncated?: boolean;
  } | null>(null);

  // Full-text search
  const [searchMount, setSearchMount] = useState(liveConnected ? '' : PREVIEW_HUB.roots[0]?.mountpoint || '/tank/daten');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchContent, setSearchContent] = useState(true);
  const [searchHits, setSearchHits] = useState<FileHubSearchHit[]>([]);

  // Recycle purge
  const [purgeDays, setPurgeDays] = useState('30');
  const [purgeConfirm, setPurgeConfirm] = useState('');

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  const refresh = useCallback(async () => {
    if (!liveConnected) {
      setHub(PREVIEW_HUB);
      return;
    }
    setLoading(true);
    try {
      const res = await fetchLiveFileHubStatus(liveAuthToken);
      setHub(res);
      if (res.roots[0] && !res.roots.some((r) => r.mountpoint === searchMount)) {
        setSearchMount(res.roots[0].mountpoint);
      }
      if (res.snapshots[0] && !res.snapshots.some((s) => s.fullName === selectedSnap)) {
        setSelectedSnap(res.snapshots[0].fullName);
      }
    } catch (err) {
      setFeedback({ tone: 'err', text: err instanceof Error ? err.message : 'Datei-Hub konnte nicht geladen werden.' });
    } finally {
      setLoading(false);
    }
  }, [liveConnected, liveAuthToken, searchMount, selectedSnap]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const activeSnapObj = hub?.snapshots.find((s) => s.fullName === selectedSnap) || hub?.snapshots[0] || null;

  const browseSnapshot = useCallback(
    async (snapFullName: string, subPath: string) => {
      const snap = hub?.snapshots.find((s) => s.fullName === snapFullName);
      if (!snap) return;
      setSelectedSnap(snapFullName);
      setSnapPath(subPath);
      if (!liveConnected) {
        setSnapEntries(PREVIEW_SNAP_ENTRIES);
        return;
      }
      setBusy(true);
      setFeedback(null);
      try {
        const res = await runLiveFileHubAction(liveAuthToken, {
          action: 'list_snapshot_files',
          mountpoint: snap.mountpoint,
          snapName: snap.snapName,
          subPath,
        });
        setSnapEntries(res.entries || []);
      } catch (err) {
        setFeedback({ tone: 'err', text: err instanceof Error ? err.message : 'Snapshot konnte nicht gelesen werden.' });
      } finally {
        setBusy(false);
      }
    },
    [hub, liveConnected, liveAuthToken]
  );

  const handlePreview = async (mountpoint: string, relPath: string, snapName?: string) => {
    if (!liveConnected) {
      setPreviewModal({
        name: relPath.split('/').pop() || relPath,
        kind: 'text',
        sizeBytes: 3120,
        content: `# Vorschau (Demo-Modus)\nPfad: ${mountpoint}/${relPath}\n${snapName ? `Snapshot: ${snapName}\n` : ''}\nIm Live-Host-Betrieb zeigt diese Vorschau Text-, Markdown-, Konfigurations- und Logdateien direkt aus dem ZFS-Dataset oder .zfs/snapshot ohne Download an.`,
      });
      return;
    }
    setBusy(true);
    try {
      const res = await runLiveFileHubAction(liveAuthToken, {
        action: 'preview_file',
        mountpoint,
        relPath,
        snapName: snapName || '',
      });
      setPreviewModal({
        name: res.name || relPath,
        kind: res.kind || 'text',
        sizeBytes: res.sizeBytes || 0,
        content: res.preview || res.message,
        truncated: res.truncated,
      });
    } catch (err) {
      setFeedback({ tone: 'err', text: err instanceof Error ? err.message : 'Vorschau fehlgeschlagen.' });
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreSnapFile = async (relPath: string, restoreMode: 'copy' | 'inplace') => {
    if (!activeSnapObj) return;
    setBusy(true);
    setFeedback(null);
    try {
      if (!liveConnected) {
        const msg = `Datei „${relPath}“ aus ${activeSnapObj.snapName} (${restoreMode === 'copy' ? 'als Kopie' : 'an Originalort mit Vorab-Sicherung'}) wiederhergestellt (Vorschau).`;
        setFeedback({ tone: 'ok', text: msg });
        onAddLog?.('success', 'ZFS-Zeitmaschine', msg);
        return;
      }
      const res = await runLiveFileHubAction(liveAuthToken, {
        action: 'restore_snapshot_file',
        mountpoint: activeSnapObj.mountpoint,
        snapName: activeSnapObj.snapName,
        relPath,
        mode: restoreMode,
      });
      setFeedback({ tone: 'ok', text: res.message });
      onAddLog?.('success', 'ZFS-Zeitmaschine', res.message);
    } catch (err) {
      setFeedback({ tone: 'err', text: err instanceof Error ? err.message : 'Wiederherstellung fehlgeschlagen.' });
    } finally {
      setBusy(false);
    }
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim().length < 2) return;
    setBusy(true);
    setFeedback(null);
    try {
      if (!liveConnected) {
        const q = searchQuery.trim();
        setSearchHits([
          { relPath: 'Projekt_Arctis_Notizen.md', name: 'Projekt_Arctis_Notizen.md', matchType: searchContent ? 'content' : 'filename', lineNo: 14, snippet: `… Treffer für „${q}“ im Dokument (Demo-Vorschau) …`, sizeBytes: 8420 },
          { relPath: 'docker-compose.backup.yaml', name: 'docker-compose.backup.yaml', matchType: 'filename', lineNo: 0, snippet: '', sizeBytes: 3120 },
        ]);
        setFeedback({ tone: 'ok', text: `2 Demo-Treffer für „${q}“ gefunden.` });
        return;
      }
      const res = await runLiveFileHubAction(liveAuthToken, {
        action: 'search_files',
        mountpoint: searchMount,
        query: searchQuery.trim(),
        searchContent,
      });
      setSearchHits(res.hits || []);
      setFeedback({ tone: 'ok', text: res.message });
    } catch (err) {
      setFeedback({ tone: 'err', text: err instanceof Error ? err.message : 'Suche fehlgeschlagen.' });
    } finally {
      setBusy(false);
    }
  };

  const handleRecycleAction = async (
    action: 'recycle_restore' | 'recycle_delete' | 'recycle_purge_old',
    item?: { rootMount: string; recycleDirName: string; name: string }
  ) => {
    setBusy(true);
    setFeedback(null);
    try {
      if (!liveConnected) {
        if (action === 'recycle_purge_old') {
          if (purgeConfirm.trim() !== 'PURGE') {
            setFeedback({ tone: 'err', text: 'Bitte „PURGE“ zur Bestätigung eingeben.' });
            return;
          }
          setHub((prev) => ({ ...prev, recycleItems: [] }));
          setPurgeConfirm('');
          setFeedback({ tone: 'ok', text: 'Papierkorb-Einträge bereinigt (Vorschau).' });
        } else if (item) {
          setHub((prev) => ({ ...prev, recycleItems: prev.recycleItems.filter((r) => r.name !== item.name) }));
          setFeedback({
            tone: 'ok',
            text: action === 'recycle_restore' ? `„${item.name}“ wiederhergestellt (Vorschau).` : `„${item.name}“ endgültig gelöscht (Vorschau).`,
          });
        }
        return;
      }
      const res = await runLiveFileHubAction(
        liveAuthToken,
        action === 'recycle_purge_old'
          ? { action, olderThanDays: Number(purgeDays) || 30, confirm: purgeConfirm.trim() }
          : { action, mountpoint: item?.rootMount, recycleDirName: item?.recycleDirName, name: item?.name }
      );
      if (res.status) setHub(res.status);
      setPurgeConfirm('');
      setFeedback({ tone: 'ok', text: res.message });
      onAddLog?.('success', 'SMB-Papierkorb', res.message);
    } catch (err) {
      setFeedback({ tone: 'err', text: err instanceof Error ? err.message : 'Papierkorb-Aktion fehlgeschlagen.' });
    } finally {
      setBusy(false);
    }
  };

  if (!hub) {
    return (
      <LiveHostPendingCard
        loading={loading}
        onRetry={() => void refresh()}
      />
    );
  }

  return (
    <div className="space-y-5">
      <DualViewStudioBanner
        title="Zeitreise-Hub: ZFS-Snapshots, Volltext & Papierkorb"
        subtitle="Einzeldatei-Rettung aus .zfs/snapshot, rasend schnelle ripgrep-Volltextsuche und zentraler SMB-#recycle-Manager."
        versionTag="v3.7.0 Polusa Alaudo"
        mode={studioMode}
        onModeChange={setStudioMode}
        onNotify={(msg) => {
          setFeedback({ tone: 'ok', text: msg });
          onAddLog?.('info', 'Zeitreise-Hub', msg);
        }}
        reportFilename="arctis-file-timemachine-report.txt"
        buildReportText={() =>
          [
            'ArctisOS NAS — Datei-Zeitreise-Hub Prüfbericht',
            `Datasets: ${hub.roots.length} · ZFS-Snapshots: ${hub.snapshots.length} · Papierkorb-Objekte: ${hub.recycleItems.length}`,
            `Suchwerkzeuge: zfs=${hub.tools.zfs}, ripgrep=${hub.tools.rg}, fd=${hub.tools.fd}`,
            ...hub.snapshots.slice(0, 10).map((s) => `- Snapshot ${s.fullName} (${fmtSize(s.usedBytes)})`),
          ].join('\n')
        }
        kpis={[
          {
            label: 'ZFS-Snapshots',
            value: String(hub.snapshots.length),
            sublabel: `${hub.roots.length} Datasets`,
            tone: hub.snapshots.length > 0 ? 'ok' : 'warn',
          },
          {
            label: 'Papierkorb-Objekte',
            value: String(hub.recycleItems.length),
            sublabel: 'SMB #recycle',
          },
          {
            label: 'Volltext-Engine',
            value: hub.tools.rg ? 'ripgrep aktiv' : 'Dateisuche',
            sublabel: hub.tools.fd ? 'fd-Index bereit' : 'Standard-Walk',
            tone: 'ok',
          },
          {
            label: 'Aktiver Bereich',
            value: mode === 'timemachine' ? 'Zeitmaschine' : mode === 'search' ? 'Volltext' : 'Papierkorb',
            sublabel: activeSnapObj ? activeSnapObj.dataset : 'Bereit',
          },
        ]}
        templates={[
          {
            id: 'tpl-fh-timemachine',
            title: 'Neuesten ZFS-Snapshot durchsuchen',
            description: 'Wechselt in die ZFS-Zeitmaschine und öffnet sofort den aktuellsten Sicherungspunkt.',
            actionLabel: 'Zeitmaschine öffnen',
            onApply: () => {
              setMode('timemachine');
              if (hub.snapshots[0]) void browseSnapshot(hub.snapshots[0].fullName, '');
            },
          },
          {
            id: 'tpl-fh-search',
            title: 'Volltext-Dokumentensuche (ripgrep)',
            description: 'Aktiviert die inhaltsbasierte Suche über alle gemounteten NAS-Datasets.',
            actionLabel: 'Suche öffnen',
            onApply: () => {
              setMode('search');
              setSearchContent(true);
            },
          },
          {
            id: 'tpl-fh-recycle',
            title: 'Gelöschte SMB-Dateien prüfen',
            description: 'Öffnet den #recycle-Papierkorb zur 1-Klick-Wiederherstellung oder Bereinigung.',
            actionLabel: 'Papierkorb öffnen',
            onApply: () => setMode('recycle'),
          },
        ]}
        expertChecks={[
          {
            id: 'chk-fh-zfs',
            title: 'ZFS-Snapshot-Zeitleiste abrufen',
            description: 'Zeigt alle verfügbaren Snapshots inklusive belegtem Delta-Speicher und Erstellungszeit.',
            command: 'zfs list -t snapshot -o name,used,creation',
          },
          {
            id: 'chk-fh-rg',
            title: 'ripgrep Volltextsuche direkt im Dataset',
            description: 'Durchsucht Dokumente blitzschnell nach Stichwörtern inklusive Zeilennummern.',
            command: 'rg --line-number --max-count 50 "Rechnung" /tank/daten',
          },
          {
            id: 'chk-fh-recycle',
            title: 'SMB-Papierkörbe im Speicher finden',
            description: 'Prüft existierende #recycle-Ordner und deren Zugriffsrechte auf den Freigaben.',
            command: 'find /tank -maxdepth 3 -name "#recycle" -ls',
          },
        ]}
      />
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            ZFS-Snapshot-Zeitmaschine, Volltext-Suche &amp; SMB-Papierkorb
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {hub.roots.length} Datasets · {hub.snapshots.length} ZFS-Snapshots · {hub.recycleItems.length} Papierkorb-Objekte ·{' '}
            {hub.tools.rg ? 'ripgrep aktiv' : 'Dateinamensuche aktiv'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#111111] rounded-lg">
            {(
              [
                { id: 'timemachine', label: 'ZFS-Zeitmaschine' },
                { id: 'search', label: 'Volltext-Suche & Vorschau' },
                { id: 'recycle', label: `SMB-Papierkorb (${hub.recycleItems.length})` },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setMode(t.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  mode === t.id
                    ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-white shadow-xs font-semibold'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => void refresh()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0A0A0A] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Aktualisieren
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`px-4 py-2.5 rounded-lg border text-xs ${
            feedback.tone === 'ok'
              ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
              : 'border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 text-rose-800 dark:text-rose-300'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* MODE 1: ZFS SNAPSHOT TIME MACHINE */}
      {mode === 'timemachine' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-white/[0.08] pb-2">
              <span className="text-xs font-semibold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                Zeitpunkte (.zfs/snapshot)
              </span>
              <span className="text-[11px] font-mono tabular-nums text-slate-500">{hub.snapshots.length}</span>
            </div>
            {hub.snapshots.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">Keine ZFS-Snapshots auf gemounteten Datasets gefunden.</p>
            ) : (
              <div className="space-y-1 max-h-96 overflow-y-auto">
                {hub.snapshots.map((s) => (
                  <button
                    key={s.fullName}
                    type="button"
                    onClick={() => void browseSnapshot(s.fullName, '')}
                    className={`w-full text-left px-3 py-2 rounded-lg border transition-colors ${
                      activeSnapObj?.fullName === s.fullName
                        ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/8 dark:bg-[#4CC2FF]/10'
                        : 'border-transparent hover:bg-slate-50 dark:hover:bg-white/[0.04]'
                    }`}
                  >
                    <div className="text-xs font-mono font-medium text-slate-900 dark:text-slate-100 truncate">
                      {s.snapName}
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                      {s.dataset} · {fmtSize(s.usedBytes)}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-2 bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-white/[0.08] pb-2">
              <div className="text-xs font-mono text-slate-700 dark:text-slate-300 truncate">
                {activeSnapObj ? `${activeSnapObj.mountpoint}/.zfs/snapshot/${activeSnapObj.snapName}/${snapPath}` : 'Kein Snapshot gewählt'}
              </div>
              {snapPath && activeSnapObj && (
                <button
                  type="button"
                  onClick={() => {
                    const parent = snapPath.split('/').slice(0, -1).join('/');
                    void browseSnapshot(activeSnapObj.fullName, parent);
                  }}
                  className="text-xs text-[#0067C0] dark:text-[#4CC2FF] hover:underline"
                >
                  Ebene höher
                </button>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left text-slate-500 border-b border-slate-100 dark:border-white/[0.08]">
                    <th className="py-2 pr-3 font-medium">Datei / Ordner</th>
                    <th className="py-2 pr-3 font-medium text-right">Größe</th>
                    <th className="py-2 font-medium text-right">Aktionen</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                  {snapEntries.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="py-6 text-center text-slate-500">
                        Keine Dateien in diesem Snapshot-Verzeichnis.
                      </td>
                    </tr>
                  ) : (
                    snapEntries.map((ent) => (
                      <tr key={ent.relPath} className="hover:bg-slate-50 dark:hover:bg-white/[0.03]">
                        <td className="py-2.5 pr-3">
                          {ent.isDir ? (
                            <button
                              type="button"
                              onClick={() => activeSnapObj && void browseSnapshot(activeSnapObj.fullName, ent.relPath)}
                              className="inline-flex items-center gap-2 font-medium text-slate-900 dark:text-slate-100 hover:text-[#0067C0] dark:hover:text-[#4CC2FF]"
                            >
                              <Folder className="w-3.5 h-3.5 text-amber-500" />
                              {ent.name}
                            </button>
                          ) : (
                            <span className="inline-flex items-center gap-2 text-slate-800 dark:text-slate-200 font-mono">
                              <FileText className="w-3.5 h-3.5 text-slate-400" />
                              {ent.name}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-slate-500">
                          {ent.isDir ? 'Ordner' : fmtSize(ent.sizeBytes)}
                        </td>
                        <td className="py-2.5 text-right whitespace-nowrap space-x-2">
                          {!ent.isDir && activeSnapObj && (
                            <>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handlePreview(activeSnapObj.mountpoint, ent.relPath, activeSnapObj.snapName)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-white/[0.1] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                              >
                                <Eye className="w-3 h-3" />
                                Vorschau
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleRestoreSnapFile(ent.relPath, 'copy')}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#0067C0] dark:bg-[#0078D4] text-white font-medium hover:opacity-90"
                              >
                                <RotateCcw className="w-3 h-3" />
                                Als Kopie
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleRestoreSnapFile(ent.relPath, 'inplace')}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-amber-300 dark:border-amber-800 text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/30"
                              >
                                Originalort
                              </button>
                            </>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* MODE 2: FULL-TEXT SEARCH & PREVIEW */}
      {mode === 'search' && (
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-4">
          <form onSubmit={handleSearch} className="flex flex-wrap items-center gap-3 text-xs">
            <select
              value={searchMount}
              onChange={(e) => setSearchMount(e.target.value)}
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#121212] font-mono text-slate-800 dark:text-slate-200"
            >
              {hub.roots.map((r) => (
                <option key={r.mountpoint} value={r.mountpoint}>
                  {r.mountpoint} ({r.dataset})
                </option>
              ))}
            </select>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Dateiname oder Volltext suchen (z. B. Rechnung, compose, VLAN)…"
              className="flex-1 min-w-[240px] px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#121212] text-slate-900 dark:text-white"
            />
            <label className="inline-flex items-center gap-2 text-slate-600 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={searchContent}
                onChange={(e) => setSearchContent(e.target.checked)}
                className="accent-[#0067C0] dark:accent-[#4CC2FF]"
              />
              <span>Inhalt durchsuchen (ripgrep)</span>
            </label>
            <button
              type="submit"
              disabled={busy || searchQuery.trim().length < 2}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0067C0] dark:bg-[#0078D4] text-white font-semibold disabled:opacity-50"
            >
              <Search className="w-3.5 h-3.5" />
              Suchen
            </button>
          </form>

          <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
            {searchHits.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">
                Suchbegriff eingeben, um Dateinamen und Dokumenteninhalte im gewählten Dataset zu durchsuchen.
              </p>
            ) : (
              searchHits.map((hit, idx) => (
                <div key={`${hit.relPath}-${hit.lineNo}-${idx}`} className="py-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-mono font-medium text-slate-900 dark:text-slate-100 truncate">
                      {hit.relPath}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {hit.matchType === 'content' ? `Zeile ${hit.lineNo} · ${hit.snippet}` : `Dateiname · ${fmtSize(hit.sizeBytes)}`}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handlePreview(searchMount, hit.relPath)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-white/[0.1] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Vorschau
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* MODE 3: SMB RECYCLE BIN MANAGER */}
      {mode === 'recycle' && (
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-white/[0.08]">
            <div className="text-xs text-slate-600 dark:text-slate-400">
              Gelöschte SMB-Dateien aus <span className="font-mono">#recycle</span> direkt wiederherstellen oder ältere Einträge gezielt bereinigen.
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-slate-500">Älter als</span>
              <input
                type="number"
                min={1}
                max={365}
                value={purgeDays}
                onChange={(e) => setPurgeDays(e.target.value)}
                className="w-16 px-2 py-1 font-mono text-right rounded border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#121212]"
              />
              <span className="text-slate-500">Tage</span>
              <input
                type="text"
                value={purgeConfirm}
                onChange={(e) => setPurgeConfirm(e.target.value)}
                placeholder="PURGE"
                className="w-20 px-2 py-1 font-mono rounded border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#121212]"
              />
              <button
                type="button"
                disabled={busy || purgeConfirm.trim() !== 'PURGE'}
                onClick={() => void handleRecycleAction('recycle_purge_old')}
                className="px-3 py-1.5 rounded-lg bg-rose-600 text-white font-semibold disabled:opacity-40"
              >
                Bereinigen
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-slate-500 border-b border-slate-100 dark:border-white/[0.08]">
                  <th className="py-2 pr-3 font-medium">Objekt</th>
                  <th className="py-2 pr-3 font-medium">Freigabe</th>
                  <th className="py-2 pr-3 font-medium text-right">Größe</th>
                  <th className="py-2 font-medium text-right">Aktionen</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                {hub.recycleItems.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-slate-500">
                      Alle SMB-Papierkörbe sind derzeit leer.
                    </td>
                  </tr>
                ) : (
                  hub.recycleItems.map((item) => (
                    <tr key={item.id}>
                      <td className="py-2.5 pr-3 font-mono text-slate-900 dark:text-slate-100">{item.name}</td>
                      <td className="py-2.5 pr-3 font-mono text-slate-500">{item.rootMount}</td>
                      <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-slate-500">
                        {item.isDir ? 'Ordner' : fmtSize(item.sizeBytes)}
                      </td>
                      <td className="py-2.5 text-right whitespace-nowrap space-x-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleRecycleAction('recycle_restore', item)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#0067C0] dark:bg-[#0078D4] text-white font-medium"
                        >
                          <RotateCcw className="w-3 h-3" />
                          Wiederherstellen
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleRecycleAction('recycle_delete', item)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-rose-200 dark:border-rose-900 text-rose-600 dark:text-rose-400"
                        >
                          <Trash2 className="w-3 h-3" />
                          Löschen
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* File Preview Modal */}
      {previewModal && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.12] rounded-xl max-w-3xl w-full p-5 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-white/[0.08] pb-3">
              <div>
                <h4 className="text-sm font-mono font-semibold text-slate-900 dark:text-white">{previewModal.name}</h4>
                <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                  {fmtSize(previewModal.sizeBytes)} · {previewModal.kind === 'text' ? 'Textvorschau' : 'Binärdatei'}
                  {previewModal.truncated ? ' · gekürzt auf 64 KB' : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewModal(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <pre className="p-4 bg-slate-950 text-slate-200 font-mono text-[11px] rounded-lg overflow-auto max-h-[60vh] border border-white/[0.08] whitespace-pre-wrap">
              {previewModal.content}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
};
