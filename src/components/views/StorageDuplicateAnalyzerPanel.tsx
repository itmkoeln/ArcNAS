import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCopy,
  Copy,
  FileArchive,
  Folder,
  HardDrive,
  Lock,
  PieChart,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Terminal,
  Trash2,
  Wand2,
} from 'lucide-react';
import {
  LiveConnectionMode,
  runLiveStorageAnalyzerScan,
  StorageAnalyzerScanResult,
  trashLiveAnalyzerDuplicates,
} from '../../utils/liveHostClient';

interface StorageDuplicateAnalyzerPanelProps {
  availableRoots: Array<{ path: string; label: string }>;
  connectionMode: LiveConnectionMode;
  adminToken: string | null;
  onRequireAuth: () => void;
  onNotify: (msg: string) => void;
  initialViewMode?: 'guided' | 'expert';
}

type MediaFilterId = 'all' | 'photos' | 'videos' | 'isos' | 'documents';

const PREVIEW_ANALYZER_RESULT: StorageAnalyzerScanResult = {
  ok: true,
  scannedAt: new Date().toISOString(),
  durationMs: 240,
  searchedRoots: ['/srv/fotos', '/srv/dokumente', '/srv/medien'],
  scannedFiles: 3412,
  hashedFiles: 46,
  totalBytes: 428_500_000_000,
  totalReclaimableBytes: 7_420_000_000,
  truncated: false,
  categories: [
    { id: 'videos', label: 'Videos', bytes: 245_000_000_000, count: 148, percent: 57.2 },
    { id: 'photos', label: 'Fotos', bytes: 98_400_000_000, count: 2410, percent: 23.0 },
    { id: 'archives', label: 'Archive & Images', bytes: 54_100_000_000, count: 42, percent: 12.6 },
    { id: 'documents', label: 'Dokumente & Code', bytes: 21_200_000_000, count: 690, percent: 4.9 },
    { id: 'other', label: 'Sonstiges', bytes: 9_800_000_000, count: 122, percent: 2.3 },
  ],
  topFolders: [
    { path: '/srv/medien/4K-Aufnahmen', bytes: 194_000_000_000, fileCount: 64, percent: 45.3 },
    { path: '/srv/fotos/2025-Urlaub', bytes: 68_200_000_000, fileCount: 1520, percent: 15.9 },
    { path: '/srv/medien/ISO-Archiv', bytes: 49_500_000_000, fileCount: 14, percent: 11.6 },
    { path: '/srv/dokumente/Buchhaltung', bytes: 18_400_000_000, fileCount: 412, percent: 4.3 },
  ],
  largestFiles: [
    {
      path: '/srv/medien/4K-Aufnahmen/Alpen-Drohne-Master.mkv',
      dir: '/srv/medien/4K-Aufnahmen',
      name: 'Alpen-Drohne-Master.mkv',
      ext: '.mkv',
      category: 'videos',
      sizeBytes: 14_820_000_000,
      mtimeIso: new Date(Date.now() - 4 * 86400 * 1000).toISOString(),
    },
    {
      path: '/srv/medien/ISO-Archiv/workstation-backup-2026.img',
      dir: '/srv/medien/ISO-Archiv',
      name: 'workstation-backup-2026.img',
      ext: '.img',
      category: 'archives',
      sizeBytes: 11_400_000_000,
      mtimeIso: new Date(Date.now() - 12 * 86400 * 1000).toISOString(),
    },
  ],
  duplicateGroups: [
    {
      sha256: 'dup-prev-1-a8f4c12e901234567890abcdef',
      shortHash: 'a8f4c12e9012',
      sizeBytes: 4_820_000_000,
      reclaimableBytes: 4_820_000_000,
      files: [
        {
          path: '/srv/medien/4K-Aufnahmen/Familienfeier-2025.mp4',
          dir: '/srv/medien/4K-Aufnahmen',
          name: 'Familienfeier-2025.mp4',
          sizeBytes: 4_820_000_000,
          mtimeIso: new Date(Date.now() - 45 * 86400 * 1000).toISOString(),
          keepRecommended: true,
        },
        {
          path: '/srv/fotos/Import-Handy/Familienfeier-2025 (Kopie).mp4',
          dir: '/srv/fotos/Import-Handy',
          name: 'Familienfeier-2025 (Kopie).mp4',
          sizeBytes: 4_820_000_000,
          mtimeIso: new Date(Date.now() - 10 * 86400 * 1000).toISOString(),
          keepRecommended: false,
        },
      ],
    },
    {
      sha256: 'dup-prev-2-91bc73a0543210987654fedcba',
      shortHash: '91bc73a05432',
      sizeBytes: 2_600_000_000,
      reclaimableBytes: 2_600_000_000,
      files: [
        {
          path: '/srv/medien/ISO-Archiv/archlinux-2026.12.iso',
          dir: '/srv/medien/ISO-Archiv',
          name: 'archlinux-2026.12.iso',
          sizeBytes: 2_600_000_000,
          mtimeIso: new Date(Date.now() - 20 * 86400 * 1000).toISOString(),
          keepRecommended: true,
        },
        {
          path: '/srv/dokumente/Downloads/archlinux-2026.12.iso',
          dir: '/srv/dokumente/Downloads',
          name: 'archlinux-2026.12.iso',
          sizeBytes: 2_600_000_000,
          mtimeIso: new Date(Date.now() - 5 * 86400 * 1000).toISOString(),
          keepRecommended: false,
        },
      ],
    },
  ],
};

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val >= 100 || idx === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[idx]}`;
}

function matchesMediaFilter(filename: string, filter: MediaFilterId): boolean {
  if (filter === 'all') return true;
  const lower = filename.toLowerCase();
  if (filter === 'photos') return /\.(jpe?g|png|heic|heif|webp|dng|raw|cr2|nef|arw)$/.test(lower);
  if (filter === 'videos') return /\.(mp4|mkv|mov|avi|webm|m4v|ts)$/.test(lower);
  if (filter === 'isos') return /\.(iso|img|qcow2|vmdk|ova|tar|zst|gz|zip|7z|rar)$/.test(lower);
  if (filter === 'documents') return /\.(pdf|docx?|xlsx?|pptx?|txt|md|csv|odt)$/.test(lower);
  return true;
}

export const StorageDuplicateAnalyzerPanel: React.FC<StorageDuplicateAnalyzerPanelProps> = ({
  availableRoots,
  connectionMode,
  adminToken,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const isLive = connectionMode === 'live-host';
  const [viewMode, setViewMode] = useState<'guided' | 'expert'>(initialViewMode);
  const [selectedRoot, setSelectedRoot] = useState('');
  const [minDuplicateKb, setMinDuplicateKb] = useState(64);
  const [mediaFilter, setMediaFilter] = useState<MediaFilterId>('all');
  const [activeSubTab, setActiveSubTab] = useState<'duplicates' | 'folders' | 'largest'>('duplicates');

  const [scanning, setScanning] = useState(false);
  const [trashing, setTrashing] = useState(false);
  const [authNeeded, setAuthNeeded] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<StorageAnalyzerScanResult | null>(isLive ? null : PREVIEW_ANALYZER_RESULT);
  const [selectedPaths, setSelectedPaths] = useState<Record<string, boolean>>(() => {
    if (isLive) return {};
    const init: Record<string, boolean> = {};
    for (const g of PREVIEW_ANALYZER_RESULT.duplicateGroups) {
      for (const f of g.files) {
        if (!f.keepRecommended) init[f.path] = true;
      }
    }
    return init;
  });

  const [expertChecks, setExpertChecks] = useState<Record<string, boolean>>({
    snapshotFirst: true,
    recycleCheck: true,
    hardlinkCheck: false,
    isoRetention: true,
  });

  const filteredDuplicateGroups = useMemo(() => {
    if (!result) return [];
    return result.duplicateGroups.filter((g) =>
      g.files.some((f) => matchesMediaFilter(f.name, mediaFilter))
    );
  }, [result, mediaFilter]);

  const filteredLargestFiles = useMemo(() => {
    if (!result) return [];
    return result.largestFiles.filter((f) => matchesMediaFilter(f.name, mediaFilter));
  }, [result, mediaFilter]);

  const selectedPathList = useMemo(
    () => Object.entries(selectedPaths).filter(([, checked]) => checked).map(([p]) => p),
    [selectedPaths]
  );

  const selectSafeCopiesOnly = () => {
    if (!result) return;
    const next: Record<string, boolean> = {};
    for (const g of filteredDuplicateGroups) {
      for (const f of g.files) {
        if (!f.keepRecommended) next[f.path] = true;
      }
    }
    setSelectedPaths(next);
    onNotify(`${Object.keys(next).length} sichere Kopie(n) markiert — Originale bleiben geschützt.`);
  };

  const runScan = async () => {
    if (!isLive) {
      setResult(PREVIEW_ANALYZER_RESULT);
      const init: Record<string, boolean> = {};
      for (const g of PREVIEW_ANALYZER_RESULT.duplicateGroups) {
        for (const f of g.files) {
          if (!f.keepRecommended) init[f.path] = true;
        }
      }
      setSelectedPaths(init);
      onNotify('Speicher-Analyse aktualisiert (Vorschau).');
      return;
    }

    setScanning(true);
    setErrorMsg(null);
    setAuthNeeded(false);
    try {
      const data = await runLiveStorageAnalyzerScan(adminToken, {
        rootPath: selectedRoot || undefined,
        minDuplicateKb,
        minLargeFileMb: 10,
      });
      setResult(data);
      const preselect: Record<string, boolean> = {};
      for (const g of data.duplicateGroups) {
        for (const f of g.files) {
          if (!f.keepRecommended) preselect[f.path] = true;
        }
      }
      setSelectedPaths(preselect);
      onNotify(
        `Analyse fertig: ${data.scannedFiles.toLocaleString('de-DE')} Dateien geprüft, ${data.duplicateGroups.length} Duplikat-Gruppe(n) erkannt.`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Speicher-Analyse fehlgeschlagen.';
      if (msg === 'AUTH_REQUIRED') setAuthNeeded(true);
      else setErrorMsg(msg);
    } finally {
      setScanning(false);
    }
  };

  const handleTrashPaths = async (pathsToTrash: string[]) => {
    if (pathsToTrash.length === 0) {
      onNotify('Bitte wähle mindestens eine doppelte Datei zum Bereinigen aus.');
      return;
    }

    if (!isLive) {
      const removeSet = new Set(pathsToTrash);
      setResult((prev) => {
        if (!prev) return prev;
        const nextGroups = prev.duplicateGroups
          .map((g) => {
            const files = g.files.filter((f) => !removeSet.has(f.path));
            return { ...g, files, reclaimableBytes: Math.max(0, g.sizeBytes * (files.length - 1)) };
          })
          .filter((g) => g.files.length >= 2);
        return {
          ...prev,
          duplicateGroups: nextGroups,
          largestFiles: prev.largestFiles.filter((f) => !removeSet.has(f.path)),
          totalReclaimableBytes: nextGroups.reduce((acc, g) => acc + g.reclaimableBytes, 0),
        };
      });
      setSelectedPaths((prev) => {
        const next = { ...prev };
        for (const p of pathsToTrash) delete next[p];
        return next;
      });
      onNotify(`${pathsToTrash.length} Datei(en) sicher in den zentralen .recycle-Papierkorb verschoben.`);
      return;
    }

    setTrashing(true);
    setErrorMsg(null);
    try {
      const res = await trashLiveAnalyzerDuplicates(adminToken, pathsToTrash);
      onNotify(res.message);
      await runScan();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Bereinigung fehlgeschlagen.';
      if (msg === 'AUTH_REQUIRED') setAuthNeeded(true);
      else setErrorMsg(msg);
    } finally {
      setTrashing(false);
    }
  };

  const catColors: Record<string, string> = {
    videos: 'bg-violet-500',
    photos: 'bg-emerald-500',
    archives: 'bg-amber-500',
    documents: 'bg-[#0067C0] dark:bg-[#4CC2FF]',
    other: 'bg-slate-400',
  };

  const targetDir = selectedRoot || '/srv';
  const expertCommands = [
    {
      title: '1. Byte-identische Duplikate im Verzeichnisbaum finden (fdupes)',
      cmd: `fdupes -r -S ${targetDir} | head -n 60`,
    },
    {
      title: '2. Duplikate verlustfrei per Hardlinks deduplizieren (rdfind)',
      cmd: `rdfind -makehardlinks true -dryrun true ${targetDir}`,
    },
    {
      title: '3. Größte Ordner nach Speicherbedarf sortieren (du)',
      cmd: `du -xh --max-depth=2 ${targetDir} | sort -hr | head -n 20`,
    },
    {
      title: '4. Interaktiver Speicher-Explorer in der Konsole (ncdu)',
      cmd: `ncdu -x ${targetDir}`,
    },
  ];

  return (
    <div className="space-y-5">
      {/* Header & Dual-View Switch */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-3 border-b border-slate-100 dark:border-white/[0.08]">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50 flex items-center gap-2">
              <PieChart className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              Duplikat- &amp; Speicher-Hygiene-Scanner (Fotos, ISOs &amp; Videos)
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Erkennt byte-identische Duplikate per SHA-256-Prüfsumme sowie die größten Ordner und Mediendateien. Bereinigte Kopien landen sicher im zentralen Papierkorb (<span className="font-mono">.recycle</span>).
            </p>
          </div>
          <div className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.08] text-xs">
            <button
              type="button"
              onClick={() => setViewMode('guided')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium transition-colors ${
                viewMode === 'guided'
                  ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Wand2 className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
              Ansicht 1: Geführter Assistent
            </button>
            <button
              type="button"
              onClick={() => setViewMode('expert')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium transition-colors ${
                viewMode === 'expert'
                  ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Terminal className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              Ansicht 2: Experten-Checkliste
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {(
              [
                { id: 'all', label: 'Alle Typen' },
                { id: 'photos', label: 'Fotos' },
                { id: 'videos', label: 'Videos' },
                { id: 'isos', label: 'ISOs & Images' },
                { id: 'documents', label: 'Dokumente' },
              ] as Array<{ id: MediaFilterId; label: string }>
            ).map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => setMediaFilter(preset.id)}
                className={`px-2.5 py-1 rounded-md border font-medium transition-colors ${
                  mediaFilter === preset.id
                    ? 'border-[#0067C0] bg-[#0067C0]/10 text-[#0067C0] dark:text-[#4CC2FF]'
                    : 'border-slate-200 dark:border-white/[0.12] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedRoot}
              onChange={(e) => setSelectedRoot(e.target.value)}
              className="px-3 py-1.5 text-xs bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.12] rounded-lg text-slate-800 dark:text-slate-200"
            >
              <option value="">Alle NAS-Freigaben</option>
              {availableRoots.map((r) => (
                <option key={r.path} value={r.path}>
                  {r.label} ({r.path})
                </option>
              ))}
            </select>
            <select
              value={minDuplicateKb}
              onChange={(e) => setMinDuplicateKb(Number(e.target.value))}
              className="px-3 py-1.5 text-xs bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.12] rounded-lg text-slate-800 dark:text-slate-200"
            >
              <option value={64}>Duplikate ab 64 KB</option>
              <option value={1024}>Duplikate ab 1 MB</option>
              <option value={10240}>Duplikate ab 10 MB</option>
            </select>
            <button
              type="button"
              onClick={() => void runScan()}
              disabled={scanning}
              className="inline-flex items-center gap-2 px-4 py-1.5 text-xs font-semibold bg-[#0067C0] hover:bg-[#005A9E] text-white rounded-lg transition-colors disabled:opacity-60 whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${scanning ? 'animate-spin' : ''}`} />
              {scanning ? 'Analysiere (SHA-256)…' : 'Speicher jetzt analysieren'}
            </button>
          </div>
        </div>

        {authNeeded && (
          <div className="flex items-center justify-between gap-3 p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-800 dark:text-amber-300">
            <span className="flex items-center gap-2">
              <Lock className="w-4 h-4 shrink-0" />
              Für die Live-Speicheranalyse auf dem NAS ist die Admin-Anmeldung erforderlich.
            </span>
            <button
              type="button"
              onClick={onRequireAuth}
              className="px-3 py-1.5 bg-[#0067C0] text-white rounded-md font-medium whitespace-nowrap"
            >
              Jetzt anmelden
            </button>
          </div>
        )}

        {errorMsg && (
          <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-700 dark:text-rose-300">
            {errorMsg}
          </div>
        )}
      </section>

      {viewMode === 'expert' ? (
        /* ANSICHT 2: EXPERTEN-CHECKLISTE & CLI-BEFEHLE */
        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-4 text-xs">
          <div className="border border-slate-200 dark:border-white/[0.08] rounded-lg p-4 space-y-2.5">
            <div className="font-semibold text-slate-900 dark:text-slate-100">
              Speicher-Hygiene Experten-Checkliste vor der Bereinigung
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-slate-700 dark:text-slate-300">
              {[
                { key: 'snapshotFirst', text: 'Vor größeren Bereinigungen ZFS/Btrfs-Snapshot erstellen' },
                { key: 'recycleCheck', text: 'Zentralen .recycle-Papierkorb nach 30 Tagen automatisch leeren' },
                { key: 'hardlinkCheck', text: 'Für unveränderliche ISO-/Medien-Archive ggf. Hardlinks (rdfind) nutzen' },
                { key: 'isoRetention', text: 'Veraltete Installer-ISOs und doppelte Handy-Imports quartalsweise prüfen' },
              ].map((item) => (
                <label key={item.key} className="flex items-start gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(expertChecks[item.key])}
                    onChange={(e) =>
                      setExpertChecks((prev) => ({ ...prev, [item.key]: e.target.checked }))
                    }
                    className="mt-0.5"
                  />
                  <span>{item.text}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="font-semibold text-slate-800 dark:text-slate-200">
              Direkte Arch Linux CLI-Werkzeuge (fdupes, rdfind, du, ncdu)
            </div>
            {expertCommands.map((c) => (
              <div
                key={c.title}
                className="border border-slate-200 dark:border-white/[0.08] rounded-lg p-3 bg-slate-50/50 dark:bg-[#0D0D0D] space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-slate-800 dark:text-slate-200">{c.title}</span>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(c.cmd);
                      onNotify(`Befehl kopiert: ${c.title}`);
                    }}
                    className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] rounded border border-slate-200 dark:border-white/[0.14] text-slate-600 dark:text-slate-300 hover:border-[#0067C0]"
                  >
                    <ClipboardCopy className="w-3 h-3" />
                    Kopieren
                  </button>
                </div>
                <pre className="text-[11px] font-mono text-slate-700 dark:text-emerald-300 overflow-x-auto whitespace-pre-wrap break-all">
                  {c.cmd}
                </pre>
              </div>
            ))}
          </div>
        </section>
      ) : !result ? (
        <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-10 text-center space-y-3">
          <Sparkles className="w-7 h-7 text-[#0067C0] dark:text-[#4CC2FF] mx-auto" />
          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Bereit zur Speicher- &amp; Duplikat-Analyse
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-lg mx-auto">
            Klicke oben auf „Speicher jetzt analysieren“, um deine NAS-Freigaben nach echten doppelten Dateien (SHA-256) und den größten Speicherfressern zu durchsuchen.
          </p>
        </section>
      ) : (
        <>
          {/* Summary KPI Row */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-4">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Analysiertes Volumen</div>
              <div className="mt-1 text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-slate-50">
                {formatBytes(result.totalBytes)}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                {result.scannedFiles.toLocaleString('de-DE')} Dateien ({result.durationMs} ms)
              </div>
            </div>

            <div className="bg-white dark:bg-[#0A0A0A] border border-emerald-500/30 rounded-xl p-4">
              <div className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium">
                Sofort einsparbar (Duplikate)
              </div>
              <div className="mt-1 text-lg font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                {formatBytes(result.totalReclaimableBytes)}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                {filteredDuplicateGroups.length} gefilterte SHA-256-Gruppe(n)
              </div>
            </div>

            <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-4">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Größter Speicherfresser</div>
              <div className="mt-1 text-sm font-bold font-mono text-slate-900 dark:text-slate-50 truncate">
                {result.topFolders[0]?.path || '—'}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                {result.topFolders[0]
                  ? `${formatBytes(result.topFolders[0].bytes)} (${result.topFolders[0].percent} %)`
                  : 'Keine Ordner'}
              </div>
            </div>

            <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-4">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Sicheres Aufräumen</div>
              <div className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-50 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-500" />
                Papierkorb-Schutz
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">
                Verschiebt nach <span className="font-mono">.recycle</span> statt endgültig zu löschen
              </div>
            </div>
          </div>

          {/* Category Stacked Distribution Bar */}
          <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                Verteilung nach Dateityp
              </span>
              {result.truncated && (
                <span className="text-amber-600 dark:text-amber-400">
                  Hinweis: Zeit-/Dateilimit erreicht — wähle für tiefe Prüfung eine einzelne Freigabe
                </span>
              )}
            </div>
            <div className="h-3 w-full rounded-full bg-slate-100 dark:bg-[#161616] overflow-hidden flex">
              {result.categories
                .filter((c) => c.percent > 0)
                .map((c) => (
                  <div
                    key={c.id}
                    className={`${catColors[c.id] || 'bg-slate-400'} h-full`}
                    style={{ width: `${Math.max(1, c.percent)}%` }}
                    title={`${c.label}: ${formatBytes(c.bytes)} (${c.percent} %)`}
                  />
                ))}
            </div>
            <div className="flex flex-wrap gap-4 text-xs">
              {result.categories.map((c) => (
                <div key={c.id} className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                  <span className={`w-2.5 h-2.5 rounded-full ${catColors[c.id] || 'bg-slate-400'}`} />
                  <span className="font-medium">{c.label}:</span>
                  <span className="font-mono tabular-nums">{formatBytes(c.bytes)}</span>
                  <span className="text-slate-400 tabular-nums">({c.percent} %)</span>
                </div>
              ))}
            </div>
          </section>

          {/* Sub-Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#111111]">
              <button
                type="button"
                onClick={() => setActiveSubTab('duplicates')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  activeSubTab === 'duplicates'
                    ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Copy className="w-3.5 h-3.5 text-emerald-500" />
                Echte Duplikate ({filteredDuplicateGroups.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveSubTab('folders')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  activeSubTab === 'folders'
                    ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Folder className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                Größte Ordner ({result.topFolders.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveSubTab('largest')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  activeSubTab === 'largest'
                    ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <FileArchive className="w-3.5 h-3.5 text-amber-500" />
                Größte Einzeldateien ({filteredLargestFiles.length})
              </button>
            </div>

            {activeSubTab === 'duplicates' && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={selectSafeCopiesOnly}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.05]"
                >
                  Nur sichere Kopien markieren
                </button>
                {selectedPathList.length > 0 && (
                  <button
                    type="button"
                    disabled={trashing}
                    onClick={() => void handleTrashPaths(selectedPathList)}
                    className="inline-flex items-center gap-2 px-4 py-1.5 text-xs font-semibold bg-amber-600 hover:bg-amber-700 text-white rounded-lg transition-colors disabled:opacity-60"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {trashing
                      ? 'Verschiebe in Papierkorb…'
                      : `${selectedPathList.length} Kopie(n) in .recycle verschieben`}
                  </button>
                )}
              </div>
            )}
          </div>

          {/* SUBTAB 1: DUPLICATES */}
          {activeSubTab === 'duplicates' && (
            <div className="space-y-4">
              {filteredDuplicateGroups.length === 0 ? (
                <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-8 text-center space-y-2">
                  <CheckCircle2 className="w-7 h-7 text-emerald-500 mx-auto" />
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Alles sauber — keine passenden Duplikate gefunden!
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Im gewählten Dateityp-Filter wurden keine byte-identischen Duplikate oberhalb von {minDuplicateKb} KB erkannt.
                  </p>
                </div>
              ) : (
                filteredDuplicateGroups.map((group) => (
                  <section
                    key={group.sha256}
                    className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden"
                  >
                    <div className="px-5 py-3.5 bg-slate-50 dark:bg-[#0F0F0F] border-b border-slate-100 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2.5">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {group.files.length}× identische Datei ({formatBytes(group.sizeBytes)} pro Stück)
                        </span>
                        <span className="font-mono text-[11px] text-slate-500">
                          SHA-256: {group.shortHash}…
                        </span>
                      </div>
                      <span className="font-mono font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                        Einsparbar: {formatBytes(group.reclaimableBytes)}
                      </span>
                    </div>
                    <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                      {group.files.map((file) => {
                        const checked = Boolean(selectedPaths[file.path]);
                        return (
                          <label
                            key={file.path}
                            className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-slate-50/70 dark:hover:bg-white/[0.03] cursor-pointer text-xs"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) =>
                                  setSelectedPaths((prev) => ({
                                    ...prev,
                                    [file.path]: e.target.checked,
                                  }))
                                }
                                className="rounded border-slate-300 text-amber-600"
                              />
                              <div className="min-w-0">
                                <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                                  {file.name}
                                </div>
                                <div className="font-mono text-[11px] text-slate-500 truncate">
                                  {file.dir} · {new Date(file.mtimeIso).toLocaleDateString('de-DE')}
                                </div>
                              </div>
                            </div>
                            {file.keepRecommended ? (
                              <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap shrink-0">
                                Original behalten
                              </span>
                            ) : (
                              <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-400 whitespace-nowrap shrink-0">
                                Kopie bereinigbar
                              </span>
                            )}
                          </label>
                        );
                      })}
                    </div>
                  </section>
                ))
              )}
            </div>
          )}

          {/* SUBTAB 2: TOP FOLDERS */}
          {activeSubTab === 'folders' && (
            <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-6 space-y-4">
              {result.topFolders.map((folder) => (
                <div key={folder.path} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-3 text-xs">
                    <span className="font-mono font-medium text-slate-900 dark:text-slate-100 truncate">
                      {folder.path}
                    </span>
                    <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {formatBytes(folder.bytes)} · {folder.fileCount.toLocaleString('de-DE')} Dateien ({folder.percent} %)
                    </span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-[#151515] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#0067C0] via-[#4CC2FF] to-cyan-400"
                      style={{ width: `${Math.max(2, Math.min(100, folder.percent))}%` }}
                    />
                  </div>
                </div>
              ))}
            </section>
          )}

          {/* SUBTAB 3: LARGEST SINGLE FILES */}
          {activeSubTab === 'largest' && (
            <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl overflow-hidden">
              {filteredLargestFiles.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  Keine Einzeldateien größer als 10 MB im gewählten Filter gefunden.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-white/[0.07]">
                  {filteredLargestFiles.map((file) => (
                    <div
                      key={file.path}
                      className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs hover:bg-slate-50/70 dark:hover:bg-white/[0.03]"
                    >
                      <div className="min-w-0 flex items-center gap-3">
                        <HardDrive className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {file.name}
                          </div>
                          <div className="font-mono text-[11px] text-slate-500 truncate">
                            {file.dir} · {new Date(file.mtimeIso).toLocaleDateString('de-DE')}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                          {formatBytes(file.sizeBytes)}
                        </span>
                        <button
                          type="button"
                          disabled={trashing}
                          onClick={() => void handleTrashPaths([file.path])}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium border border-amber-500/35 text-amber-700 dark:text-amber-400 hover:bg-amber-500/10 rounded-lg"
                        >
                          <Trash2 className="w-3 h-3" />
                          In Papierkorb
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
};
