import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { LiveHostPendingCard, useLiveDataState } from '../LiveHostPendingCard';
import {
  Archive,
  CheckCircle2,
  ChevronRight,
  Copy,
  File,
  Folder,
  HardDrive,
  RefreshCw,
  Search,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import {
  cleanLiveStorageDuplicates,
  fetchLiveStorageTreemap,
  scanLiveStorageDuplicates,
  StorageDuplicatesResponse,
  StorageTreemapResponse,
} from '../../utils/liveHostClient';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface StorageTreemapDuplicatesPanelProps {
  liveConnected?: boolean;
  liveAuthToken?: string | null;
  onAddLog?: (type: 'info' | 'warn' | 'error' | 'success', source: string, msg: string) => void;
  initialViewMode?: DualViewMode;
}

const PREVIEW_TREEMAP: StorageTreemapResponse = {
  ok: true,
  checkedAt: new Date().toISOString(),
  path: '/tank',
  availableRoots: ['/tank', '/srv', '/mnt/backup'],
  totalBytes: 3_840_000_000_000,
  fileCount: 14,
  dirCount: 6,
  truncated: false,
  items: [
    { name: 'media', path: '/tank/media', type: 'dir', sizeBytes: 1_920_000_000_000, sharePct: 50.0, modifiedAt: new Date().toISOString() },
    { name: 'backups', path: '/tank/backups', type: 'dir', sizeBytes: 960_000_000_000, sharePct: 25.0, modifiedAt: new Date().toISOString() },
    { name: 'vms', path: '/tank/vms', type: 'dir', sizeBytes: 512_000_000_000, sharePct: 13.33, modifiedAt: new Date().toISOString() },
    { name: 'photos-immich', path: '/tank/photos-immich', type: 'dir', sizeBytes: 288_000_000_000, sharePct: 7.5, modifiedAt: new Date().toISOString() },
    { name: 'docker-volumes', path: '/tank/docker-volumes', type: 'dir', sizeBytes: 112_000_000_000, sharePct: 2.92, modifiedAt: new Date().toISOString() },
    { name: 'archiso-v2.80.0.iso', path: '/tank/archiso-v2.80.0.iso', type: 'file', sizeBytes: 48_000_000_000, sharePct: 1.25, modifiedAt: new Date().toISOString() },
  ],
};

const PREVIEW_DUPLICATES: StorageDuplicatesResponse = {
  ok: true,
  checkedAt: new Date().toISOString(),
  basePath: '/tank',
  scannedFiles: 3428,
  duplicateGroupsCount: 2,
  totalReclaimableBytes: 4_870_000_000,
  groups: [
    {
      sha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
      sizeBytes: 3_420_000_000,
      reclaimableBytes: 3_420_000_000,
      files: [
        { path: '/tank/media/Archiv/2026-Urlaub-4K.mkv', modifiedAt: new Date(Date.now() - 86400000 * 8).toISOString() },
        { path: '/tank/backups/unsortiert/2026-Urlaub-4K-Kopie.mkv', modifiedAt: new Date(Date.now() - 86400000 * 2).toISOString() },
      ],
    },
    {
      sha256: '9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08',
      sizeBytes: 725_000_000,
      reclaimableBytes: 1_450_000_000,
      files: [
        { path: '/tank/photos-immich/RAW-2025/Export-Paket.tar', modifiedAt: new Date(Date.now() - 86400000 * 20).toISOString() },
        { path: '/tank/backups/temp/Export-Paket.tar', modifiedAt: new Date(Date.now() - 86400000 * 12).toISOString() },
        { path: '/tank/media/Temp/Export-Paket-old.tar', modifiedAt: new Date(Date.now() - 86400000 * 5).toISOString() },
      ],
    },
  ],
};

function fmtBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes >= 1024 ** 4) return `${(bytes / 1024 ** 4).toFixed(2)} TiB`;
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(2)} GiB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MiB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${Math.round(bytes)} B`;
}

const TREEMAP_TONES = [
  'bg-sky-600/15 border-sky-500/40 text-sky-900 dark:text-sky-200',
  'bg-indigo-600/15 border-indigo-500/40 text-indigo-900 dark:text-indigo-200',
  'bg-emerald-600/15 border-emerald-500/40 text-emerald-900 dark:text-emerald-200',
  'bg-amber-600/15 border-amber-500/40 text-amber-900 dark:text-amber-200',
  'bg-teal-600/15 border-teal-500/40 text-teal-900 dark:text-teal-200',
  'bg-slate-600/15 border-slate-500/40 text-slate-900 dark:text-zinc-200',
];

export const StorageTreemapDuplicatesPanel: React.FC<StorageTreemapDuplicatesPanelProps> = ({
  liveConnected = false,
  liveAuthToken = null,
  onAddLog,
  initialViewMode = 'guided',
}) => {
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const [subTab, setSubTab] = useState<'treemap' | 'duplicates'>('treemap');
  const [treemap, setTreemap] = useLiveDataState<StorageTreemapResponse>(liveConnected, PREVIEW_TREEMAP);
  const [currentPath, setCurrentPath] = useState<string>('/tank');
  const [loadingTree, setLoadingTree] = useState(false);

  const [duplicates, setDuplicates] = useLiveDataState<StorageDuplicatesResponse>(liveConnected, PREVIEW_DUPLICATES);
  const [minSizeMb, setMinSizeMb] = useState<number>(10);
  const [scanningDups, setScanningDups] = useState(false);
  const [selectedDupFiles, setSelectedDupFiles] = useState<string[]>([]);
  const [confirmMode, setConfirmMode] = useState<'quarantine' | 'delete' | null>(null);
  const [cleaning, setCleaning] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  const loadTreemap = useCallback(
    async (targetPath?: string) => {
      if (!liveConnected) {
        if (targetPath) setCurrentPath(targetPath);
        return;
      }
      setLoadingTree(true);
      setFeedback(null);
      try {
        const resp = await fetchLiveStorageTreemap(liveAuthToken, targetPath);
        setTreemap(resp);
        setCurrentPath(resp.path);
      } catch (err) {
        setFeedback({
          tone: 'err',
          text: err instanceof Error ? err.message : 'Treemap-Scan fehlgeschlagen.',
        });
      } finally {
        setLoadingTree(false);
      }
    },
    [liveConnected, liveAuthToken]
  );

  useEffect(() => {
    void loadTreemap();
  }, [loadTreemap]);

  const breadcrumbs = useMemo(() => {
    const parts = currentPath.split('/').filter(Boolean);
    return parts.map((label, idx) => ({
      label,
      path: '/' + parts.slice(0, idx + 1).join('/'),
    }));
  }, [currentPath]);

  const handleScanDuplicates = async () => {
    setScanningDups(true);
    setFeedback(null);
    setSelectedDupFiles([]);
    setConfirmMode(null);
    try {
      if (!liveConnected) {
        setDuplicates({ ...PREVIEW_DUPLICATES, basePath: currentPath, checkedAt: new Date().toISOString() });
        setFeedback({ tone: 'ok', text: `Vorschau: SHA-256 Duplikat-Scan in ${currentPath} abgeschlossen.` });
        return;
      }
      const resp = await scanLiveStorageDuplicates(liveAuthToken, {
        path: currentPath,
        minSizeBytes: minSizeMb * 1024 * 1024,
      });
      setDuplicates(resp);
      setFeedback({
        tone: 'ok',
        text: `${resp.scannedFiles} Dateien geprüft · ${resp.duplicateGroupsCount} Duplikat-Gruppen (${fmtBytes(resp.totalReclaimableBytes)} einsparbar).`,
      });
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Duplikat-Scan fehlgeschlagen.',
      });
    } finally {
      setScanningDups(false);
    }
  };

  const selectAllSafeCopies = () => {
    const copies: string[] = [];
    for (const g of duplicates?.groups || []) {
      // Keep index 0 (original), select indices 1..N
      g.files.slice(1).forEach((f) => copies.push(f.path));
    }
    setSelectedDupFiles(copies);
  };

  const toggleFileSelect = (filePath: string, groupFiles: Array<{ path: string }>) => {
    setSelectedDupFiles((prev) => {
      if (prev.includes(filePath)) return prev.filter((p) => p !== filePath);
      // Ensure at least one file in the group remains unselected
      const otherSelected = groupFiles.filter((f) => f.path !== filePath && prev.includes(f.path)).length;
      if (otherSelected >= groupFiles.length - 1) {
        setFeedback({
          tone: 'err',
          text: 'Mindestens eine Original-Datei je Duplikat-Gruppe bleibt automatisch geschützt.',
        });
        return prev;
      }
      return [...prev, filePath];
    });
  };

  const handleCleanDuplicates = async (mode: 'quarantine' | 'delete') => {
    if (selectedDupFiles.length === 0) return;
    setCleaning(true);
    setFeedback(null);
    try {
      if (!liveConnected) {
        setDuplicates((prev) => ({
          ...prev,
          groups: prev.groups
            .map((g) => ({
              ...g,
              files: g.files.filter((f) => !selectedDupFiles.includes(f.path)),
            }))
            .filter((g) => g.files.length >= 2),
        }));
        const msg =
          mode === 'quarantine'
            ? `Vorschau: ${selectedDupFiles.length} Duplikat(e) sicher in die Quarantäne verschoben.`
            : `Vorschau: ${selectedDupFiles.length} Duplikat(e) dauerhaft entfernt.`;
        setSelectedDupFiles([]);
        setConfirmMode(null);
        setFeedback({ tone: 'ok', text: msg });
        onAddLog?.('success', 'Speicher-Analyse', msg);
        return;
      }
      const resp = await cleanLiveStorageDuplicates(liveAuthToken, {
        files: selectedDupFiles,
        mode,
      });
      setSelectedDupFiles([]);
      setConfirmMode(null);
      setFeedback({ tone: 'ok', text: `${resp.message} (${fmtBytes(resp.freedBytes)} freigegeben)` });
      onAddLog?.('success', 'Speicher-Analyse', resp.message);
      await handleScanDuplicates();
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Bereinigung fehlgeschlagen.',
      });
    } finally {
      setCleaning(false);
    }
  };

  if (!treemap || !duplicates) {
    return (
      <LiveHostPendingCard
        loading={loadingTree || scanningDups}
        onRetry={() => void loadTreemap(currentPath)}
      />
    );
  }

  return (
    <div className="space-y-4">
      <DualViewStudioBanner
        title="Speicher-Treemap & SHA-256 Duplikat-Studio"
        subtitle="Visueller Speicherfresser-Drilldown kombiniert mit bitgenauer SHA-256-Duplikaterkennung und Quarantäne-Schutz."
        versionTag="v3.7.0 Polusa Alaudo"
        mode={studioMode}
        onModeChange={setStudioMode}
        onNotify={(msg) => {
          setFeedback({ tone: 'ok', text: msg });
          onAddLog?.('info', 'Speicher-Analyse', msg);
        }}
        reportFilename="arctis-treemap-duplicates-report.txt"
        buildReportText={() =>
          [
            'ArctisOS NAS — Speicher-Treemap & Duplikat-Prüfbericht',
            `Analysierter Pfad: ${currentPath} · Gesamtgröße: ${fmtBytes(treemap.totalBytes)}`,
            `Ordner: ${treemap.dirCount} · Dateien: ${treemap.fileCount}`,
            `Duplikat-Gruppen: ${duplicates.duplicateGroupsCount} · Einsparpotenzial: ${fmtBytes(duplicates.totalReclaimableBytes)}`,
            ...treemap.items.slice(0, 10).map((it) => `- ${it.path}: ${fmtBytes(it.sizeBytes)} (${it.sharePct.toFixed(1)}%)`),
          ].join('\n')
        }
        kpis={[
          {
            label: 'Analysierter Speicher',
            value: fmtBytes(treemap.totalBytes),
            sublabel: currentPath,
          },
          {
            label: 'Duplikat-Gruppen',
            value: String(duplicates.duplicateGroupsCount),
            sublabel: `${duplicates.scannedFiles} geprüft`,
            tone: duplicates.duplicateGroupsCount > 0 ? 'warn' : 'ok',
          },
          {
            label: 'Einsparpotenzial',
            value: fmtBytes(duplicates.totalReclaimableBytes),
            sublabel: 'SHA-256 verifiziert',
            tone: duplicates.totalReclaimableBytes > 0 ? 'warn' : 'ok',
          },
          {
            label: 'Ausgewählte Kopien',
            value: String(selectedDupFiles.length),
            sublabel: 'Originale geschützt',
          },
        ]}
        templates={[
          {
            id: 'tpl-tree-scan',
            title: 'Speicherfresser-Treemap laden',
            description: 'Wechselt zur proportionalen Treemap und scannt den aktuellen Wurzelpfad neu.',
            actionLabel: 'Treemap öffnen',
            onApply: () => {
              setSubTab('treemap');
              void loadTreemap(currentPath);
            },
          },
          {
            id: 'tpl-tree-dups-50',
            title: 'Große Duplikate scannen (≥ 50 MiB)',
            description: 'Sucht gezielt nach großen doppelten Videos, Archiven und ISOs ab 50 MiB.',
            actionLabel: '50-MiB-Scan starten',
            onApply: () => {
              setSubTab('duplicates');
              setMinSizeMb(50);
              void handleScanDuplicates();
            },
          },
          {
            id: 'tpl-tree-quarantine',
            title: 'Alle Kopien sicher vormarkieren',
            description: 'Markiert ausschließlich Duplikat-Kopien für Quarantäne — pro Gruppe bleibt ein Original geschützt.',
            actionLabel: 'Kopien markieren',
            onApply: () => {
              setSubTab('duplicates');
              selectAllSafeCopies();
            },
          },
        ]}
        expertChecks={[
          {
            id: 'chk-tree-du',
            title: 'Top-Verzeichnisse nach Größe sortieren',
            description: 'Zeigt die größten Unterordner im Hauptpool absteigend nach Speicherverbrauch.',
            command: 'du -h --max-depth=1 /tank | sort -hr',
          },
          {
            id: 'chk-tree-rdfind',
            title: 'Duplikat-Trockenlauf auf CLI (rdfind)',
            description: 'Prüft identische Dateien im Dry-Run ohne Änderungen am Dateisystem.',
            command: 'rdfind -dryrun true /tank',
          },
          {
            id: 'chk-tree-zfs',
            title: 'Dataset-Belegung & Kompressionsrate',
            description: 'Vergleicht belegten Speicher, freien Platz und ZFS-Kompressionsfaktor je Dataset.',
            command: 'zfs list -o name,used,avail,refer,compressratio',
          },
        ]}
      />
      {/* Header & Mode Switch */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-zinc-800 pb-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-100 flex items-center gap-2">
            <HardDrive className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            Speicherplatz-Treemap &amp; SHA-256 Duplikat-Finder
          </h3>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
            Proportionale Speicher-Analyse mit Ordner-Drilldown · Exakter Hash-Abgleich mit Quarantäne-Schutz
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <div className="inline-flex p-0.5 rounded-lg bg-slate-100 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800">
            <button
              type="button"
              onClick={() => setSubTab('treemap')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                subTab === 'treemap'
                  ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-zinc-100 shadow-xs'
                  : 'text-slate-600 dark:text-zinc-400'
              }`}
            >
              Speicher-Treemap
            </button>
            <button
              type="button"
              onClick={() => setSubTab('duplicates')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                subTab === 'duplicates'
                  ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-zinc-100 shadow-xs'
                  : 'text-slate-600 dark:text-zinc-400'
              }`}
            >
              Duplikat-Finder ({duplicates.duplicateGroupsCount})
            </button>
          </div>
        </div>
      </div>

      {feedback && (
        <div
          className={`px-3 py-2 rounded-lg border text-xs flex items-center gap-2 ${
            feedback.tone === 'ok'
              ? 'border-emerald-500/30 bg-emerald-500/5 text-emerald-700 dark:text-emerald-300'
              : 'border-rose-500/30 bg-rose-500/5 text-rose-700 dark:text-rose-300'
          }`}
        >
          {feedback.tone === 'ok' ? (
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Root Selector + Breadcrumbs */}
      <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-zinc-800 rounded-lg p-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-slate-500 dark:text-zinc-500 mr-1">Wurzel:</span>
          {treemap.availableRoots.map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => void loadTreemap(r)}
              className={`px-2 py-1 font-mono rounded border transition-colors ${
                currentPath.startsWith(r)
                  ? 'border-sky-500 bg-sky-500/10 text-sky-700 dark:text-sky-300 font-semibold'
                  : 'border-slate-200 dark:border-zinc-800 text-slate-600 dark:text-zinc-400 hover:bg-slate-50 dark:hover:bg-zinc-900'
              }`}
            >
              {r}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1 font-mono text-xs text-slate-600 dark:text-zinc-300 overflow-x-auto">
          {breadcrumbs.map((bc, idx) => (
            <React.Fragment key={bc.path}>
              {idx > 0 && <ChevronRight className="w-3 h-3 text-slate-400 shrink-0" />}
              <button
                type="button"
                onClick={() => void loadTreemap(bc.path)}
                className="hover:text-sky-600 dark:hover:text-sky-400 whitespace-nowrap"
              >
                {bc.label}
              </button>
            </React.Fragment>
          ))}
        </div>
      </div>

      {subTab === 'treemap' ? (
        <div className="space-y-4">
          {/* KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 dark:border-zinc-800 rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-zinc-800 bg-white dark:bg-[#0A0A0A]">
            <div className="p-3">
              <div className="text-[11px] text-slate-500 dark:text-zinc-500">Gesamtgröße</div>
              <div className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-zinc-100 mt-0.5">
                {fmtBytes(treemap.totalBytes)}
              </div>
            </div>
            <div className="p-3">
              <div className="text-[11px] text-slate-500 dark:text-zinc-500">Unterordner</div>
              <div className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-zinc-100 mt-0.5">
                {treemap.dirCount}
              </div>
            </div>
            <div className="p-3">
              <div className="text-[11px] text-slate-500 dark:text-zinc-500">Dateien (Ebene)</div>
              <div className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-zinc-100 mt-0.5">
                {treemap.fileCount}
              </div>
            </div>
            <div className="p-3 flex items-center justify-between">
              <div>
                <div className="text-[11px] text-slate-500 dark:text-zinc-500">Aktualisierung</div>
                <div className="text-xs font-mono text-slate-700 dark:text-zinc-300 mt-1">
                  {new Date(treemap.checkedAt).toLocaleTimeString('de-DE')}
                </div>
              </div>
              <button
                type="button"
                disabled={loadingTree}
                onClick={() => void loadTreemap(currentPath)}
                className="p-2 rounded-lg border border-slate-200 dark:border-zinc-800 hover:bg-slate-50 dark:hover:bg-zinc-900 text-slate-600 dark:text-zinc-300"
                title="Neu scannen"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingTree ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {/* Interactive Proportional Treemap Grid */}
          <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-zinc-800 rounded-lg p-3">
            <div className="flex flex-wrap gap-2 min-h-[220px]">
              {treemap.items.slice(0, 14).map((item, idx) => {
                const basis = Math.max(14, Math.min(100, Math.round(item.sharePct * 1.45)));
                const tone = TREEMAP_TONES[idx % TREEMAP_TONES.length];
                return (
                  <button
                    key={item.path}
                    type="button"
                    disabled={item.type !== 'dir'}
                    onClick={() => item.type === 'dir' && void loadTreemap(item.path)}
                    style={{ flexGrow: Math.max(1, Math.round(item.sharePct)), flexBasis: `${basis}%` }}
                    className={`min-h-[86px] p-3 rounded-lg border text-left transition-transform active:scale-[0.99] flex flex-col justify-between ${tone} ${
                      item.type === 'dir' ? 'cursor-pointer hover:brightness-110' : 'cursor-default opacity-90'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold truncate inline-flex items-center gap-1.5">
                        {item.type === 'dir' ? <Folder className="w-3.5 h-3.5 shrink-0" /> : <File className="w-3.5 h-3.5 shrink-0" />}
                        {item.name}
                      </span>
                      <span className="text-[11px] font-mono tabular-nums shrink-0">
                        {item.sharePct.toFixed(1)}%
                      </span>
                    </div>
                    <div className="text-sm font-bold font-mono tabular-nums mt-2">
                      {fmtBytes(item.sizeBytes)}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Detailed Ranked Table */}
          <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-zinc-800 rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950 text-[11px] text-slate-500 dark:text-zinc-500">
                    <th className="py-2 px-3 font-medium">Eintrag</th>
                    <th className="py-2 px-3 font-medium">Anteil</th>
                    <th className="py-2 px-3 font-medium text-right">Größe</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-zinc-900">
                  {treemap.items.map((item) => (
                    <tr key={item.path} className="hover:bg-slate-50/70 dark:hover:bg-zinc-900/40">
                      <td className="py-2 px-3">
                        {item.type === 'dir' ? (
                          <button
                            type="button"
                            onClick={() => void loadTreemap(item.path)}
                            className="font-mono font-medium text-sky-700 dark:text-sky-400 hover:underline inline-flex items-center gap-1.5"
                          >
                            <Folder className="w-3.5 h-3.5" />
                            {item.name}/
                          </button>
                        ) : (
                          <span className="font-mono text-slate-800 dark:text-zinc-200 inline-flex items-center gap-1.5">
                            <File className="w-3.5 h-3.5 text-slate-400" />
                            {item.name}
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-3 w-48">
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-1.5 rounded-full bg-slate-100 dark:bg-zinc-900 overflow-hidden">
                            <div className="h-full bg-sky-500" style={{ width: `${Math.max(2, item.sharePct)}%` }} />
                          </div>
                          <span className="font-mono tabular-nums text-[11px] text-slate-500 w-11 text-right">
                            {item.sharePct.toFixed(1)}%
                          </span>
                        </div>
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums font-medium text-slate-900 dark:text-zinc-100">
                        {fmtBytes(item.sizeBytes)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Duplicate Controls Bar */}
          <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-zinc-800 rounded-lg p-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 text-xs">
              <label className="text-slate-600 dark:text-zinc-400">Mindestgröße:</label>
              <select
                value={minSizeMb}
                onChange={(e) => setMinSizeMb(Number(e.target.value) || 1)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-black font-mono text-slate-900 dark:text-zinc-100"
              >
                <option value={1}>1 MiB</option>
                <option value={10}>10 MiB</option>
                <option value={50}>50 MiB</option>
                <option value={100}>100 MiB</option>
              </select>
              <button
                type="button"
                disabled={scanningDups}
                onClick={() => void handleScanDuplicates()}
                className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <Search className="w-3.5 h-3.5" />
                {scanningDups ? 'Scanne SHA-256...' : 'Duplikate scannen'}
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-mono text-slate-500 dark:text-zinc-400">
                Einsparpotenzial: <strong className="text-slate-900 dark:text-zinc-100">{fmtBytes(duplicates.totalReclaimableBytes)}</strong>
              </span>
              {duplicates.groups.length > 0 && (
                <button
                  type="button"
                  onClick={selectAllSafeCopies}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-zinc-700 text-slate-700 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-900"
                >
                  Alle Kopien markieren
                </button>
              )}
            </div>
          </div>

          {/* Selection Action Bar */}
          {selectedDupFiles.length > 0 && (
            <div className="bg-amber-500/10 border border-amber-500/30 rounded-lg p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
              <span className="font-medium text-amber-900 dark:text-amber-200">
                {selectedDupFiles.length} Duplikat-Kopie(n) ausgewählt (Originale bleiben geschützt)
              </span>
              {confirmMode ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={cleaning}
                    onClick={() => void handleCleanDuplicates(confirmMode)}
                    className={`px-3 py-1.5 rounded-lg text-white font-semibold ${
                      confirmMode === 'delete' ? 'bg-rose-600 hover:bg-rose-700' : 'bg-amber-600 hover:bg-amber-700'
                    }`}
                  >
                    {cleaning
                      ? 'Bereinige...'
                      : confirmMode === 'delete'
                      ? 'Endgültig löschen bestätigen'
                      : 'In Quarantäne verschieben bestätigen'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmMode(null)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-zinc-700 text-slate-700 dark:text-zinc-300"
                  >
                    Abbruch
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmMode('quarantine')}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-zinc-100 text-white dark:text-black font-semibold inline-flex items-center gap-1.5"
                  >
                    <Archive className="w-3.5 h-3.5" />
                    In Quarantäne verschieben
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmMode('delete')}
                    className="px-3 py-1.5 rounded-lg border border-rose-500/40 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 font-medium inline-flex items-center gap-1.5"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Direkt löschen
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Duplicate Groups */}
          <div className="space-y-3">
            {duplicates.groups.length === 0 ? (
              <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-zinc-800 rounded-lg p-8 text-center text-xs text-slate-500 dark:text-zinc-500">
                Keine identischen Duplikate über {minSizeMb} MiB gefunden.
              </div>
            ) : (
              duplicates.groups.map((grp) => (
                <div
                  key={grp.sha256}
                  className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-zinc-800 rounded-lg overflow-hidden"
                >
                  <div className="px-3 py-2 bg-slate-50 dark:bg-zinc-950 border-b border-slate-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                    <span className="text-slate-700 dark:text-zinc-300 inline-flex items-center gap-1.5">
                      <Copy className="w-3.5 h-3.5 text-slate-400" />
                      SHA-256: {grp.sha256.slice(0, 16)}… · {grp.files.length} Dateien à {fmtBytes(grp.sizeBytes)}
                    </span>
                    <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                      Einsparbar: {fmtBytes(grp.reclaimableBytes)}
                    </span>
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-zinc-900">
                    {grp.files.map((f, idx) => {
                      const checked = selectedDupFiles.includes(f.path);
                      return (
                        <label
                          key={f.path}
                          className="px-3 py-2 flex items-center justify-between gap-3 text-xs hover:bg-slate-50/70 dark:hover:bg-zinc-900/40 cursor-pointer"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleFileSelect(f.path, grp.files)}
                            />
                            <span className="font-mono text-slate-800 dark:text-zinc-200 truncate">
                              {f.path}
                            </span>
                          </div>
                          <span className="text-[11px] font-mono text-slate-500 shrink-0">
                            {idx === 0 ? 'Original-Vorschlag' : 'Kopie'} ·{' '}
                            {new Date(f.modifiedAt).toLocaleDateString('de-DE')}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
