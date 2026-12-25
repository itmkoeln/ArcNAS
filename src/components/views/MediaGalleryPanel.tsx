import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Camera,
  ChevronLeft,
  ChevronRight,
  Download,
  Film,
  Folder,
  FolderOpen,
  Image as ImageIcon,
  Info,
  LayoutGrid,
  Loader2,
  Lock,
  Music,
  Play,
  RefreshCw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import {
  fetchLiveFileBlob,
  fetchMediaScan,
  LiveConnectionMode,
  LiveFileRoot,
  MediaGalleryItem,
  MediaScanResponse,
} from '../../utils/liveHostClient';
import sampleBlankaLagopo from '../../assets/images/blanka_lagopo_v258_1797332877390.jpg';
import samplePolusaAlcedo from '../../assets/images/polusa_alcedo_v257_1797332513894.jpg';
import sampleFrostaErmeno from '../../assets/images/frosta_ermeno_v256_1797327063341.jpg';
import sampleKlaraBelugo from '../../assets/images/klara_belugo_v255_1797325545613.jpg';
import sampleNordaPufino from '../../assets/images/norda_pufino_v254_1797323859170.jpg';
import sampleArktikaLeporo from '../../assets/images/arktika_leporo_v253_1797244166338.jpg';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface MediaGalleryPanelProps {
  roots: LiveFileRoot[];
  initialPath: string;
  connectionMode: LiveConnectionMode;
  adminToken: string | null;
  onRequireAuth: () => void;
  onNotify: (msg: string) => void;
  initialViewMode?: DualViewMode;
}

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

function formatDateTimeDe(iso: string): string {
  try {
    const d = new Date(iso);
    return `${d.toLocaleDateString('de-DE', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    })} · ${d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}`;
  } catch {
    return iso;
  }
}

function monthGroupLabel(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleDateString('de-DE', { month: 'long', year: 'numeric' });
  } catch {
    return 'Ohne Datum';
  }
}

function buildPreviewScan(rootPath: string): MediaScanResponse {
  const base = rootPath || '/srv/medien';
  const items: MediaGalleryItem[] = [
    {
      id: 'prev-1',
      name: 'Schneehuhn_Arktis_RAW.jpg',
      path: `${base}/Natur/Schneehuhn_Arktis_RAW.jpg`,
      relativePath: 'Natur/Schneehuhn_Arktis_RAW.jpg',
      folder: 'Natur',
      kind: 'photo',
      ext: '.jpg',
      mime: 'image/jpeg',
      sizeBytes: 4_820_410,
      mtimeIso: '2026-12-15T14:22:00.000Z',
      takenAtIso: '2026-12-15T14:22:00.000Z',
      width: 3840,
      height: 2160,
      camera: 'Sony ILCE-7RM5',
      exposure: '1/1600 s',
      aperture: 'f/2.8',
      iso: 200,
      focalLength: '200 mm',
      streamUrl: sampleBlankaLagopo,
    },
    {
      id: 'prev-2',
      name: 'Eisvogel_Winterbach.jpg',
      path: `${base}/Natur/Eisvogel_Winterbach.jpg`,
      relativePath: 'Natur/Eisvogel_Winterbach.jpg',
      folder: 'Natur',
      kind: 'photo',
      ext: '.jpg',
      mime: 'image/jpeg',
      sizeBytes: 3_910_200,
      mtimeIso: '2026-12-10T09:15:00.000Z',
      takenAtIso: '2026-12-10T09:15:00.000Z',
      width: 3840,
      height: 2160,
      camera: 'Nikon Z8',
      exposure: '1/2000 s',
      aperture: 'f/4',
      iso: 400,
      focalLength: '400 mm',
      streamUrl: samplePolusaAlcedo,
    },
    {
      id: 'prev-3',
      name: 'Hermelin_Schneefeld.jpg',
      path: `${base}/Natur/Hermelin_Schneefeld.jpg`,
      relativePath: 'Natur/Hermelin_Schneefeld.jpg',
      folder: 'Natur',
      kind: 'photo',
      ext: '.jpg',
      mime: 'image/jpeg',
      sizeBytes: 3_420_000,
      mtimeIso: '2026-11-28T16:40:00.000Z',
      takenAtIso: '2026-11-28T16:40:00.000Z',
      width: 3840,
      height: 2160,
      camera: 'Canon EOS R5',
      exposure: '1/1000 s',
      aperture: 'f/2.8',
      iso: 320,
      focalLength: '135 mm',
      streamUrl: sampleFrostaErmeno,
    },
    {
      id: 'prev-4',
      name: 'Weisswal_Nordmeer.jpg',
      path: `${base}/Reisen/Weisswal_Nordmeer.jpg`,
      relativePath: 'Reisen/Weisswal_Nordmeer.jpg',
      folder: 'Reisen',
      kind: 'photo',
      ext: '.jpg',
      mime: 'image/jpeg',
      sizeBytes: 5_110_880,
      mtimeIso: '2026-11-12T11:05:00.000Z',
      takenAtIso: '2026-11-12T11:05:00.000Z',
      width: 3840,
      height: 2160,
      camera: 'Leica SL3',
      exposure: '1/800 s',
      aperture: 'f/4',
      iso: 100,
      focalLength: '90 mm',
      streamUrl: sampleKlaraBelugo,
    },
    {
      id: 'prev-5',
      name: 'Papageitaucher_Klippen.jpg',
      path: `${base}/Reisen/Papageitaucher_Klippen.jpg`,
      relativePath: 'Reisen/Papageitaucher_Klippen.jpg',
      folder: 'Reisen',
      kind: 'photo',
      ext: '.jpg',
      mime: 'image/jpeg',
      sizeBytes: 4_250_000,
      mtimeIso: '2026-10-19T18:30:00.000Z',
      takenAtIso: '2026-10-19T18:30:00.000Z',
      width: 3840,
      height: 2160,
      camera: 'Fujifilm GFX100 II',
      exposure: '1/500 s',
      aperture: 'f/2.8',
      iso: 160,
      focalLength: '110 mm',
      streamUrl: sampleNordaPufino,
    },
    {
      id: 'prev-6',
      name: 'Schneehase_Morgenlicht.jpg',
      path: `${base}/Natur/Schneehase_Morgenlicht.jpg`,
      relativePath: 'Natur/Schneehase_Morgenlicht.jpg',
      folder: 'Natur',
      kind: 'photo',
      ext: '.jpg',
      mime: 'image/jpeg',
      sizeBytes: 3_670_400,
      mtimeIso: '2026-10-04T07:12:00.000Z',
      takenAtIso: '2026-10-04T07:12:00.000Z',
      width: 3840,
      height: 2160,
      camera: 'Sony ILCE-7RM5',
      exposure: '1/1250 s',
      aperture: 'f/2',
      iso: 250,
      focalLength: '85 mm',
      streamUrl: sampleArktikaLeporo,
    },
  ];
  return {
    ok: true,
    rootPath: base,
    scannedAt: new Date().toISOString(),
    truncated: false,
    counts: { total: items.length, photo: items.length, video: 0, audio: 0 },
    totalBytes: items.reduce((s, i) => s + i.sizeBytes, 0),
    items,
  };
}

export const MediaGalleryPanel: React.FC<MediaGalleryPanelProps> = ({
  roots,
  initialPath,
  connectionMode,
  adminToken,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const isLive = connectionMode === 'live-host';
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const [selectedFolder, setSelectedFolder] = useState<string>(
    initialPath || roots[0]?.path || ''
  );
  const [recursive, setRecursive] = useState(true);
  const [mediaFilter, setMediaFilter] = useState<'all' | 'photo' | 'video' | 'audio'>('all');
  const [layoutMode, setLayoutMode] = useState<'timeline' | 'grid'>('timeline');
  const [searchQuery, setSearchQuery] = useState('');

  const [scanData, setScanData] = useState<MediaScanResponse | null>(() =>
    isLive ? null : buildPreviewScan(initialPath || roots[0]?.path || '/srv/medien')
  );
  const [loading, setLoading] = useState(false);
  const [authNeeded, setAuthNeeded] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [activeItemId, setActiveItemId] = useState<string | null>(null);
  const [showExifPanel, setShowExifPanel] = useState(true);
  const [downloading, setDownloading] = useState(false);

  // Sync default folder when roots arrive
  useEffect(() => {
    if (!selectedFolder && (initialPath || roots[0]?.path)) {
      setSelectedFolder(initialPath || roots[0]?.path || '');
    }
  }, [initialPath, roots, selectedFolder]);

  const loadMedia = useCallback(
    async (targetPath: string, includeSubfolders: boolean) => {
      if (!targetPath) return;
      setErrorMsg(null);
      if (!isLive) {
        setScanData(buildPreviewScan(targetPath));
        setAuthNeeded(false);
        return;
      }
      if (!adminToken) {
        setAuthNeeded(true);
        return;
      }
      setLoading(true);
      setAuthNeeded(false);
      try {
        const res = await fetchMediaScan(adminToken, targetPath, includeSubfolders, 400);
        setScanData(res);
      } catch (err) {
        if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
          setAuthNeeded(true);
        } else {
          setErrorMsg(err instanceof Error ? err.message : 'Medienordner konnte nicht geladen werden.');
          setScanData(null);
        }
      } finally {
        setLoading(false);
      }
    },
    [isLive, adminToken]
  );

  useEffect(() => {
    if (selectedFolder) {
      void loadMedia(selectedFolder, recursive);
    }
  }, [selectedFolder, recursive, loadMedia]);

  const filteredItems = useMemo(() => {
    const list = scanData?.items || [];
    const q = searchQuery.trim().toLowerCase();
    return list.filter((item) => {
      if (mediaFilter !== 'all' && item.kind !== mediaFilter) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.folder.toLowerCase().includes(q) ||
        (item.camera || '').toLowerCase().includes(q)
      );
    });
  }, [scanData, mediaFilter, searchQuery]);

  const timelineGroups = useMemo(() => {
    const groups: Array<{ label: string; items: MediaGalleryItem[] }> = [];
    const byLabel = new Map<string, MediaGalleryItem[]>();
    for (const item of filteredItems) {
      const label = monthGroupLabel(item.takenAtIso);
      const bucket = byLabel.get(label);
      if (bucket) {
        bucket.push(item);
      } else {
        const arr = [item];
        byLabel.set(label, arr);
        groups.push({ label, items: arr });
      }
    }
    return groups;
  }, [filteredItems]);

  const activeIndex = useMemo(
    () => (activeItemId ? filteredItems.findIndex((i) => i.id === activeItemId) : -1),
    [activeItemId, filteredItems]
  );
  const activeItem = activeIndex >= 0 ? filteredItems[activeIndex] : null;

  // Keyboard navigation in Lightbox
  useEffect(() => {
    if (!activeItem) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveItemId(null);
      } else if (e.key === 'ArrowRight' && activeIndex < filteredItems.length - 1) {
        setActiveItemId(filteredItems[activeIndex + 1].id);
      } else if (e.key === 'ArrowLeft' && activeIndex > 0) {
        setActiveItemId(filteredItems[activeIndex - 1].id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeItem, activeIndex, filteredItems]);

  const handleDownloadOriginal = async (item: MediaGalleryItem) => {
    setDownloading(true);
    try {
      if (!isLive) {
        const a = document.createElement('a');
        a.href = item.streamUrl;
        a.download = item.name;
        document.body.appendChild(a);
        a.click();
        a.remove();
        onNotify(`Original „${item.name}“ heruntergeladen (Vorschau).`);
        return;
      }
      const blob = await fetchLiveFileBlob(adminToken, item.path);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = item.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      onNotify(`Original „${item.name}“ heruntergeladen.`);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth();
      } else {
        onNotify(err instanceof Error ? err.message : 'Download fehlgeschlagen.');
      }
    } finally {
      setDownloading(false);
    }
  };

  if (isLive && authNeeded) {
    return (
      <div className="rounded-xl bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.1] p-8 flex flex-col items-center text-center gap-4">
        <div className="w-12 h-12 rounded-xl bg-[#0067C0]/10 dark:bg-[#4CC2FF]/10 text-[#0067C0] dark:text-[#4CC2FF] flex items-center justify-center">
          <Lock className="w-6 h-6" />
        </div>
        <div className="max-w-md space-y-1">
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            Admin-Anmeldung für die Foto- &amp; Medien-Galerie erforderlich
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Deine Fotos, Videos und Musikdateien werden geschützt direkt aus deinen NAS-Freigaben gestreamt.
            Nach der Anmeldung stehen Vorschau, EXIF-Daten und Video-Player sofort bereit.
          </p>
        </div>
        <button
          type="button"
          onClick={onRequireAuth}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB]"
        >
          <Lock className="w-3.5 h-3.5" />
          Als Administrator anmelden
        </button>
      </div>
    );
  }

  const renderCard = (item: MediaGalleryItem) => (
    <button
      key={item.id}
      type="button"
      onClick={() => setActiveItemId(item.id)}
      className="group relative rounded-xl overflow-hidden bg-slate-100 dark:bg-[#111111] border border-slate-200 dark:border-white/[0.08] hover:border-[#0067C0] dark:hover:border-[#4CC2FF] transition-all text-left flex flex-col"
    >
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-900/90 flex items-center justify-center">
        {item.kind === 'photo' ? (
          <img
            src={item.streamUrl}
            alt={item.name}
            loading="lazy"
            className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
          />
        ) : item.kind === 'video' ? (
          <div className="w-full h-full flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-slate-900 via-slate-800 to-slate-950 text-slate-200">
            <div className="w-11 h-11 rounded-full bg-white/15 group-hover:bg-[#0078D4] transition-colors flex items-center justify-center">
              <Play className="w-5 h-5 text-white ml-0.5" />
            </div>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
              Video · {item.ext.replace('.', '').toUpperCase()}
            </span>
          </div>
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-slate-900 via-[#0a1d2e] to-slate-950 text-slate-200">
            <div className="w-11 h-11 rounded-full bg-[#4CC2FF]/20 group-hover:bg-[#0078D4] transition-colors flex items-center justify-center">
              <Music className="w-5 h-5 text-[#4CC2FF] group-hover:text-white" />
            </div>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
              Audio · {item.ext.replace('.', '').toUpperCase()}
            </span>
          </div>
        )}

        {/* Format / Kind Corner Badge */}
        <span className="absolute top-2 left-2 px-2 py-0.5 rounded text-[10px] font-semibold uppercase bg-black/65 text-white backdrop-blur-xs">
          {item.ext.replace('.', '')}
        </span>

        {item.width && item.height && (
          <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded text-[10px] font-mono bg-black/65 text-slate-200">
            {item.width}×{item.height}
          </span>
        )}
      </div>

      <div className="p-2.5 space-y-0.5">
        <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
          {item.name}
        </div>
        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
          <span className="truncate">{item.camera || item.folder || formatBytes(item.sizeBytes)}</span>
          <span className="shrink-0 tabular-nums">{formatBytes(item.sizeBytes)}</span>
        </div>
      </div>
    </button>
  );

  return (
    <div className="space-y-4">
      <DualViewStudioBanner
        title="Foto- & Medien-Galerie Studio"
        subtitle="Zeitachsen- und Raster-Galerie mit direktem NAS-Streaming, EXIF-Inspektor und integriertem Video-/Audio-Player."
        versionTag="v3.5.0 Arktika Paruo"
        mode={studioMode}
        onModeChange={setStudioMode}
        onNotify={onNotify}
        reportFilename="arctis-medien-galerie-pruefbericht.txt"
        buildReportText={() =>
          [
            'ArctisOS NAS — Medien-Galerie Prüfbericht',
            `Medienordner: ${selectedFolder || '/srv/medien'} (Rekursiv: ${recursive ? 'Ja' : 'Nein'})`,
            `Medien gesamt: ${scanData?.counts.total ?? 0} (Fotos: ${scanData?.counts.photo ?? 0}, Videos: ${scanData?.counts.video ?? 0}, Audio: ${scanData?.counts.audio ?? 0})`,
            `Gesamtgröße: ${formatBytes(scanData?.totalBytes ?? 0)} · Ansicht: ${layoutMode}`,
          ].join('\n')
        }
        kpis={[
          {
            label: 'Medien gesamt',
            value: `${scanData?.counts.total ?? 0}`,
            sublabel: `${filteredItems.length} im aktuellen Filter`,
            tone: (scanData?.counts.total ?? 0) > 0 ? 'ok' : 'default',
          },
          {
            label: 'Fotos (EXIF)',
            value: `${scanData?.counts.photo ?? 0}`,
            sublabel: 'JPG / PNG / WebP / AVIF',
          },
          {
            label: 'Videos & Audio',
            value: `${(scanData?.counts.video ?? 0) + (scanData?.counts.audio ?? 0)}`,
            sublabel: `${scanData?.counts.video ?? 0} Video · ${scanData?.counts.audio ?? 0} Audio`,
          },
          {
            label: 'Bibliotheksgröße',
            value: formatBytes(scanData?.totalBytes ?? 0),
            sublabel: selectedFolder || '/srv/medien',
          },
        ]}
        templates={[
          {
            id: 'media-timeline',
            title: 'Chronologische Zeitachse',
            description: 'Gruppiert alle Fotos und Videos nach Aufnahmemonat inklusive EXIF-Kameradaten.',
            actionLabel: 'Zeitachse aktivieren',
            onApply: () => {
              setLayoutMode('timeline');
              setMediaFilter('all');
              setRecursive(true);
              onNotify('Medien-Galerie auf chronologische Zeitachse gestellt.');
            },
          },
          {
            id: 'media-photos',
            title: 'Nur Fotos im Raster',
            description: 'Filtert gezielt auf Fotodateien im kompakten 5-Spalten-Raster ohne Videos/Audio.',
            actionLabel: 'Foto-Raster anzeigen',
            onApply: () => {
              setLayoutMode('grid');
              setMediaFilter('photo');
              onNotify('Foto-Rasteransicht aktiviert.');
            },
          },
          {
            id: 'media-rescan',
            title: 'Medienordner neu einlesen',
            description: 'Durchsucht den gewählten NAS-Freigabeordner rekursiv nach neuen Fotos, Videos und Musik.',
            actionLabel: 'Jetzt neu scannen',
            onApply: () => {
              if (selectedFolder) void loadMedia(selectedFolder, recursive);
              onNotify(`Medien-Scan für ${selectedFolder || '/srv/medien'} angestoßen.`);
            },
          },
        ]}
        expertChecks={[
          {
            id: 'media-exif',
            title: 'EXIF-Metadaten auf Dateiebene prüfen',
            description: 'Liest Kamera, Aufnahmedatum und Auflösung direkt aus Originalfotos aus.',
            command: `exiftool -DateTimeOriginal -Model -ImageSize "${selectedFolder || '/srv/medien'}" | head -n 40`,
          },
          {
            id: 'media-ffmpeg',
            title: 'Hardware-Transcoding (VAAPI/QSV) prüfen',
            description: 'Verifiziert verfügbare FFmpeg Hardware-Beschleuniger für Video-Streams.',
            command: 'ffmpeg -hide_banner -hwaccels',
          },
          {
            id: 'media-count',
            title: 'Mediendateien im Zielordner zählen',
            description: 'Ermittelt Dateianzahl und Dateityp-Verteilung im ausgewählten Medienpfad.',
            command: `find "${selectedFolder || '/srv/medien'}" -type f | wc -l`,
          },
          {
            id: 'media-du',
            title: 'Speicherverbrauch pro Unterordner analysieren',
            description: 'Zeigt die größten Foto- und Video-Alben auf der Festplatte an.',
            command: `du -sh "${selectedFolder || '/srv/medien'}"/* 2>/dev/null | sort -hr | head -n 15`,
          },
        ]}
      />
      {/* Top Toolbar */}
      <div className="rounded-xl bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Folder selector */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
              <FolderOpen className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              <span className="font-semibold">Medienordner:</span>
            </div>
            <select
              value={selectedFolder}
              onChange={(e) => setSelectedFolder(e.target.value)}
              className="px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-slate-100"
            >
              {roots.map((r) => (
                <option key={r.id} value={r.path}>
                  {r.label} ({r.path})
                </option>
              ))}
              {initialPath && !roots.some((r) => r.path === initialPath) && (
                <option value={initialPath}>Aktueller Ordner ({initialPath})</option>
              )}
            </select>

            <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer pl-1">
              <input
                type="checkbox"
                checked={recursive}
                onChange={(e) => setRecursive(e.target.checked)}
                className="rounded border-slate-300 dark:border-white/20 accent-[#0067C0]"
              />
              Unterordner einschließen
            </label>
          </div>

          {/* Search & Refresh */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Foto, Ordner oder Kamera suchen…"
                className="pl-8 pr-3 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-slate-100 w-56"
              />
            </div>

            <div className="inline-flex rounded-lg border border-slate-200 dark:border-white/[0.12] overflow-hidden">
              <button
                type="button"
                onClick={() => setLayoutMode('timeline')}
                className={`px-2.5 py-1.5 text-xs font-medium inline-flex items-center gap-1 ${
                  layoutMode === 'timeline'
                    ? 'bg-[#0067C0] dark:bg-[#0078D4] text-white'
                    : 'bg-white dark:bg-[#111111] text-slate-600 dark:text-slate-300'
                }`}
              >
                <Calendar className="w-3.5 h-3.5" />
                Zeitachse
              </button>
              <button
                type="button"
                onClick={() => setLayoutMode('grid')}
                className={`px-2.5 py-1.5 text-xs font-medium inline-flex items-center gap-1 ${
                  layoutMode === 'grid'
                    ? 'bg-[#0067C0] dark:bg-[#0078D4] text-white'
                    : 'bg-white dark:bg-[#111111] text-slate-600 dark:text-slate-300'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                Raster
              </button>
            </div>

            <button
              type="button"
              disabled={loading || !selectedFolder}
              onClick={() => void loadMedia(selectedFolder, recursive)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Aktualisieren
            </button>
          </div>
        </div>

        {/* Filter Chips & Stats */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-white/[0.06]">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: 'Alle Medien', count: scanData?.counts.total ?? 0, icon: Sparkles },
                { id: 'photo', label: 'Fotos', count: scanData?.counts.photo ?? 0, icon: ImageIcon },
                { id: 'video', label: 'Videos', count: scanData?.counts.video ?? 0, icon: Film },
                { id: 'audio', label: 'Audio', count: scanData?.counts.audio ?? 0, icon: Music },
              ] as const
            ).map((f) => {
              const Icon = f.icon;
              const active = mediaFilter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setMediaFilter(f.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                    active
                      ? 'bg-[#0067C0] dark:bg-[#0078D4] text-white border-transparent'
                      : 'bg-slate-50 dark:bg-[#111111] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-white/[0.08] hover:border-slate-300 dark:hover:border-white/20'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {f.label} ({f.count})
                </button>
              );
            })}
          </div>

          <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-3">
            {!isLive && (
              <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-white/[0.07] text-slate-600 dark:text-slate-300">
                Vorschau-Galerie
              </span>
            )}
            {scanData && (
              <span>
                {filteredItems.length} angezeigt · Gesamt {formatBytes(scanData.totalBytes)}
                {scanData.truncated ? ' (erste 400 Dateien)' : ''}
              </span>
            )}
          </div>
        </div>
      </div>

      {errorMsg && (
        <div className="px-4 py-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-700 dark:text-rose-300">
          {errorMsg}
        </div>
      )}

      {/* Gallery Content */}
      {loading ? (
        <div className="rounded-xl bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] p-12 flex items-center justify-center gap-3 text-xs text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin text-[#0067C0] dark:text-[#4CC2FF]" />
          Durchsuche {selectedFolder} nach Fotos, Videos &amp; Audiodateien…
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="rounded-xl bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] p-12 flex flex-col items-center text-center gap-3">
          <div className="w-12 h-12 rounded-xl bg-slate-100 dark:bg-white/[0.06] text-slate-400 flex items-center justify-center">
            <ImageIcon className="w-6 h-6" />
          </div>
          <div className="space-y-1 max-w-md">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Keine passenden Mediendateien gefunden
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              In <span className="font-mono">{selectedFolder || 'diesem Ordner'}</span> wurden keine
              Fotos (JPG, PNG, WebP, GIF, AVIF), Videos (MP4, WebM, MOV, MKV) oder Audiodateien (MP3, FLAC,
              OGG, WAV) gefunden. Wähle oben eine andere Freigabe oder lade Dateien im Tab „Dateien &amp; Ordner“
              hoch.
            </p>
          </div>
        </div>
      ) : layoutMode === 'timeline' ? (
        <div className="space-y-6">
          {timelineGroups.map((group) => (
            <section key={group.label} className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                  {group.label}
                </h3>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {group.items.length} Datei(en)
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-3.5">
                {group.items.map(renderCard)}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-3.5">
          {filteredItems.map(renderCard)}
        </div>
      )}

      {/* Fullscreen Lightbox & Built-in Video/Audio Player Modal */}
      {activeItem && (
        <div className="fixed inset-0 z-50 bg-black/90 backdrop-blur-sm flex flex-col">
          {/* Lightbox Top Bar */}
          <div className="flex items-center justify-between gap-4 px-5 py-3 border-b border-white/10 text-white shrink-0">
            <div className="min-w-0">
              <div className="text-sm font-semibold truncate">{activeItem.name}</div>
              <div className="text-[11px] text-slate-400 truncate">
                {activeIndex + 1} / {filteredItems.length} · {activeItem.relativePath}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowExifPanel((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                  showExifPanel
                    ? 'bg-white/15 border-white/25 text-white'
                    : 'bg-transparent border-white/15 text-slate-300 hover:bg-white/10'
                }`}
              >
                <Info className="w-3.5 h-3.5" />
                EXIF &amp; Infos
              </button>
              <button
                type="button"
                disabled={downloading}
                onClick={() => void handleDownloadOriginal(activeItem)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#0078D4] hover:bg-[#1890EB] text-white disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                {downloading ? 'Lädt…' : 'Original herunterladen'}
              </button>
              <button
                type="button"
                onClick={() => setActiveItemId(null)}
                aria-label="Schließen"
                className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-white/10"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Main Stage + Optional EXIF Side Panel */}
          <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
            <div className="relative flex-1 min-h-0 flex items-center justify-center p-4 sm:p-8 select-none">
              {activeIndex > 0 && (
                <button
                  type="button"
                  onClick={() => setActiveItemId(filteredItems[activeIndex - 1].id)}
                  aria-label="Vorherige Datei"
                  className="absolute left-3 sm:left-5 top-1/2 -translate-y-1/2 z-10 w-10 h-10 rounded-full bg-black/60 hover:bg-black/85 border border-white/15 text-white flex items-center justify-center"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
              )}

              {activeItem.kind === 'photo' ? (
                <img
                  key={activeItem.id}
                  src={activeItem.streamUrl}
                  alt={activeItem.name}
                  className="max-w-full max-h-full object-contain rounded-lg shadow-2xl"
                />
              ) : activeItem.kind === 'video' ? (
                <video
                  key={activeItem.id}
                  src={activeItem.streamUrl}
                  controls
                  autoPlay
                  playsInline
                  className="max-w-full max-h-full rounded-lg bg-black shadow-2xl"
                />
              ) : (
                <div className="w-full max-w-md rounded-2xl bg-slate-900/90 border border-white/15 p-8 flex flex-col items-center gap-5 text-white">
                  <div className="w-16 h-16 rounded-2xl bg-[#4CC2FF]/15 text-[#4CC2FF] flex items-center justify-center">
                    <Music className="w-8 h-8" />
                  </div>
                  <div className="text-center space-y-1">
                    <div className="text-sm font-semibold break-all">{activeItem.name}</div>
                    <div className="text-xs text-slate-400">{formatBytes(activeItem.sizeBytes)}</div>
                  </div>
                  <audio key={activeItem.id} src={activeItem.streamUrl} controls autoPlay className="w-full" />
                </div>
              )}

              {activeIndex < filteredItems.length - 1 && (
                <button
                  type="button"
                  onClick={() => setActiveItemId(filteredItems[activeIndex + 1].id)}
                  aria-label="Nächste Datei"
                  className="absolute right-3 sm:right-5 top-1/2 -translate-y-1/2 z-10 w-10 h-10 rounded-full bg-black/60 hover:bg-black/85 border border-white/15 text-white flex items-center justify-center"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              )}
            </div>

            {showExifPanel && (
              <aside className="w-full lg:w-80 shrink-0 bg-[#0B0B0B] border-t lg:border-t-0 lg:border-l border-white/10 p-5 overflow-y-auto text-xs text-slate-300 space-y-5">
                <div className="space-y-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                    <Info className="w-3.5 h-3.5 text-[#4CC2FF]" />
                    Datei-Informationen
                  </div>
                  <dl className="space-y-2">
                    <div className="flex justify-between gap-3">
                      <dt className="text-slate-500">Aufgenommen / Geändert</dt>
                      <dd className="text-right text-slate-100 font-medium">
                        {formatDateTimeDe(activeItem.takenAtIso)}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-slate-500">Dateigröße</dt>
                      <dd className="text-right text-slate-100 font-medium">
                        {formatBytes(activeItem.sizeBytes)}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-slate-500">Format</dt>
                      <dd className="text-right text-slate-100 font-mono">
                        {activeItem.ext.replace('.', '').toUpperCase()} ({activeItem.mime})
                      </dd>
                    </div>
                    {activeItem.width && activeItem.height && (
                      <div className="flex justify-between gap-3">
                        <dt className="text-slate-500">Auflösung</dt>
                        <dd className="text-right text-slate-100 font-mono">
                          {activeItem.width} × {activeItem.height} px
                        </dd>
                      </div>
                    )}
                    <div className="flex items-start justify-between gap-3">
                      <dt className="text-slate-500 shrink-0 flex items-center gap-1">
                        <Folder className="w-3 h-3" />
                        Ordner
                      </dt>
                      <dd className="text-right text-slate-200 font-mono break-all">
                        {activeItem.folder || '/'}
                      </dd>
                    </div>
                  </dl>
                </div>

                {activeItem.kind === 'photo' && (
                  <div className="space-y-2 pt-4 border-t border-white/10">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                      <Camera className="w-3.5 h-3.5 text-[#4CC2FF]" />
                      Kamera &amp; EXIF-Daten
                    </div>
                    {activeItem.camera ||
                    activeItem.aperture ||
                    activeItem.exposure ||
                    activeItem.iso ||
                    activeItem.focalLength ? (
                      <dl className="space-y-2">
                        {activeItem.camera && (
                          <div className="flex justify-between gap-3">
                            <dt className="text-slate-500">Kamera</dt>
                            <dd className="text-right text-slate-100 font-medium">
                              {activeItem.camera}
                            </dd>
                          </div>
                        )}
                        {activeItem.focalLength && (
                          <div className="flex justify-between gap-3">
                            <dt className="text-slate-500">Brennweite</dt>
                            <dd className="text-right text-slate-100 font-mono">
                              {activeItem.focalLength}
                            </dd>
                          </div>
                        )}
                        {activeItem.aperture && (
                          <div className="flex justify-between gap-3">
                            <dt className="text-slate-500">Blende</dt>
                            <dd className="text-right text-slate-100 font-mono">
                              {activeItem.aperture}
                            </dd>
                          </div>
                        )}
                        {activeItem.exposure && (
                          <div className="flex justify-between gap-3">
                            <dt className="text-slate-500">Belichtungszeit</dt>
                            <dd className="text-right text-slate-100 font-mono">
                              {activeItem.exposure}
                            </dd>
                          </div>
                        )}
                        {activeItem.iso && (
                          <div className="flex justify-between gap-3">
                            <dt className="text-slate-500">ISO</dt>
                            <dd className="text-right text-slate-100 font-mono">
                              ISO {activeItem.iso}
                            </dd>
                          </div>
                        )}
                      </dl>
                    ) : (
                      <p className="text-slate-500">
                        Für dieses Bild sind keine EXIF-Kameradaten hinterlegt.
                      </p>
                    )}
                  </div>
                )}
              </aside>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
