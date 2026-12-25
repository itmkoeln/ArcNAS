import React, { useEffect, useRef, useState } from 'react';
import {
  Archive,
  ArrowUp,
  Eye,
  FileText,
  Folder,
  FolderPlus,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  fetchLiveWebFileManagerStatus,
  runLiveWebFileManagerAction,
  WebFmPreviewPayload,
  WebFmStatusResponse,
} from '../../utils/liveHostClient';
import { DualViewStudioBanner, type DualViewMode } from '../DualViewStudioKit';

interface LiveWebFileManagerPanelProps {
  connectionMode: 'live-host' | 'offline-preview' | string;
  adminToken: string | null;
  onRequireAuth?: () => void;
  onNotify: (msg: string) => void;
  initialViewMode?: DualViewMode;
}

function fmtSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '—';
  const units = ['B', 'KiB', 'MiB', 'GiB'];
  let i = 0;
  let v = bytes;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i += 1;
  }
  return `${v.toFixed(v >= 100 || i === 0 ? 0 : 1)} ${units[i]}`;
}

export const LiveWebFileManagerPanel: React.FC<LiveWebFileManagerPanelProps> = ({
  connectionMode,
  adminToken,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const [viewMode, setViewMode] = useState<DualViewMode>(initialViewMode);
  const isLive = connectionMode === 'live-host';
  const [status, setStatus] = useState<WebFmStatusResponse | null>(null);
  const [currentPath, setCurrentPath] = useState('/srv');
  const [newFolderName, setNewFolderName] = useState('');
  const [preview, setPreview] = useState<WebFmPreviewPayload | null>(null);
  const [busy, setBusy] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const load = async (targetPath?: string) => {
    if (!isLive || !adminToken) return;
    setBusy(true);
    try {
      const res = await fetchLiveWebFileManagerStatus(adminToken, targetPath ?? currentPath);
      setStatus(res);
      setCurrentPath(res.currentPath);
    } catch (err) {
      if ((err as Error).message === 'AUTH_REQUIRED') onRequireAuth?.();
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    void load('/srv');
  }, [isLive, adminToken]);

  const runAction = async (payload: Record<string, unknown>) => {
    if (!isLive) {
      onNotify('Live Web-Dateimanager auf /srv & /mnt erfordert eine aktive Arch-Host-Verbindung.');
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusy(true);
    try {
      const res = await runLiveWebFileManagerAction(adminToken, payload);
      setStatus(res.status);
      setCurrentPath(res.status.currentPath);
      if (res.preview) setPreview(res.preview);
      onNotify(res.message);
    } catch (err) {
      const msg = (err as Error).message;
      if (msg === 'AUTH_REQUIRED') onRequireAuth?.();
      else onNotify(msg);
    } finally {
      setBusy(false);
    }
  };

  const handleFileUpload = (file: File | null) => {
    if (!file) return;
    if (file.size > 12 * 1024 * 1024) {
      onNotify('Datei überschreitet das Web-Upload-Limit von 12 MiB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
      void runAction({
        action: 'upload',
        dirPath: currentPath,
        fileName: file.name,
        contentBase64: base64,
      });
    };
    reader.readAsDataURL(file);
  };

  return (
    <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-4">
      <DualViewStudioBanner
        title="Live Web-Dateimanager & Archiv-Studio"
        subtitle="Browser-Direktzugriff auf /srv, /mnt & /data mit Pfad-Allowlist, ZipSlip-Schutz, Vorschau & Archiv-Extraktion"
        versionTag="v3.11.0 Arktika Somaterio"
        mode={viewMode}
        onModeChange={setViewMode}
        kpis={[
          {
            label: 'Aktiver Pfad',
            value: currentPath,
            sublabel: isLive ? 'Live-Host' : 'Vorschau-Modus',
            tone: isLive ? 'ok' : 'default',
          },
          {
            label: 'Einträge',
            value: String(status?.entries.length ?? 0),
            sublabel: 'Dateien & Ordner',
          },
          {
            label: 'Upload-Limit',
            value: '12 MiB',
            sublabel: 'ZipSlip-Schutz aktiv',
            tone: 'ok',
          },
          {
            label: 'Vorschau-Puffer',
            value: '64 KiB',
            sublabel: preview ? preview.name : 'Bereit',
          },
        ]}
        templates={[
          {
            id: 'tpl-webfm-srv',
            title: 'Freigaben-Wurzel /srv öffnen',
            actionLabel: '/srv öffnen',
            description: 'Wechselt direkt in das Hauptverzeichnis /srv für Pools und Freigaben.',
            onApply: () => {
              setCurrentPath('/srv');
              if (isLive) void load('/srv');
              else onNotify('Pfad /srv ausgewählt.');
            },
          },
          {
            id: 'tpl-webfm-mnt',
            title: 'Mount-Ziele /mnt inspizieren',
            actionLabel: '/mnt öffnen',
            description: 'Springt in das Mount-Verzeichnis /mnt für USB-Laufwerke und ISO-Mounts.',
            onApply: () => {
              setCurrentPath('/mnt');
              if (isLive) void load('/mnt');
              else onNotify('Pfad /mnt ausgewählt.');
            },
          },
          {
            id: 'tpl-webfm-upload',
            title: 'Schnell-Upload öffnen',
            actionLabel: 'Datei wählen',
            description: 'Öffnet den sicheren Datei-Upload-Dialog für das aktuelle Zielverzeichnis.',
            onApply: () => {
              fileInputRef.current?.click();
            },
          },
        ]}
        expertChecks={[
          {
            id: 'chk-webfm-ls',
            title: 'Verzeichnisrechte & Eigentümer prüfen',
            command: `ls -la ${currentPath} && getfacl -p ${currentPath} 2>/dev/null | head -n 20 || true`,
            description: 'Zeigt POSIX-Rechte und ACLs des aktiven Pfads.',
          },
          {
            id: 'chk-webfm-df',
            title: 'Freien Speicher & Inodes unter /srv prüfen',
            command: 'df -Th /srv /mnt 2>/dev/null || df -Th /',
            description: 'Ausreichend freier Platz für Uploads und Archiv-Entpackung.',
          },
          {
            id: 'chk-webfm-lsof',
            title: 'Offene Dateisperren im Zielpfad anzeigen',
            command: `fuser -vm ${currentPath} 2>/dev/null || echo "Keine aktiven Dateisperren"`,
            description: 'Keine unerwarteten Schreib-Sperren vor Umbau oder Löschung.',
          },
        ]}
        reportFilename="arctisos-live-web-filemanager.txt"
        buildReportText={() =>
          [
            'ArctisOS v3.11.0 (Arktika Somaterio) — Live Web-Dateimanager Audit',
            `Aktiver Pfad: ${currentPath}`,
            `Einträge geladen: ${status?.entries.length ?? 0}`,
            `Modus: ${isLive ? 'Live-Host' : 'Vorschau'}`,
          ].join('\n')
        }
        onNotify={onNotify}
      />
      <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-100 dark:border-white/[0.08]">
        <div>
          <div className="flex items-center gap-2">
            <Folder className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Live Web-Dateimanager (/srv, /mnt, /data) inkl. Upload &amp; ZIP/TAR-Entpacken
            </h2>
          </div>
          <p className="text-xs font-mono text-slate-500 mt-1">
            Pfad-Allowlist &amp; ZipSlip-Schutz aktiv · Vorschau bis 64 KiB · Direkt-Upload bis 12 MiB
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            className="hidden"
            onChange={(e) => {
              handleFileUpload(e.target.files?.[0] || null);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#0067C0] dark:bg-[#0078D4] text-white"
          >
            <Upload className="w-3.5 h-3.5" />
            Hochladen
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void load(currentPath)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.14]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
            Aktualisieren
          </button>
        </div>
      </div>

      {/* Roots + Breadcrumb + New Folder */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-1.5 font-mono">
          {(status?.roots || ['/srv', '/mnt', '/data']).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => void load(r)}
              className={`px-2 py-1 rounded-md border ${
                currentPath === r || currentPath.startsWith(r + '/')
                  ? 'border-[#0067C0] dark:border-[#4CC2FF] text-[#0067C0] dark:text-[#4CC2FF]'
                  : 'border-slate-200 dark:border-white/[0.12] text-slate-500'
              }`}
            >
              {r}
            </button>
          ))}
          {status?.parentPath && (
            <button
              type="button"
              onClick={() => void load(status.parentPath!)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-white/[0.12]"
            >
              <ArrowUp className="w-3 h-3" /> Hoch
            </button>
          )}
          <span className="px-2 py-1 text-slate-700 dark:text-slate-200">{currentPath}</span>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!newFolderName.trim()) return;
            void runAction({ action: 'mkdir', dirPath: currentPath, name: newFolderName.trim() });
            setNewFolderName('');
          }}
          className="flex items-center gap-1.5"
        >
          <input
            type="text"
            value={newFolderName}
            onChange={(e) => setNewFolderName(e.target.value)}
            placeholder="Neuer Ordner…"
            className="w-40 px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-white/[0.14] bg-white dark:bg-black"
          />
          <button
            type="submit"
            disabled={busy || !newFolderName.trim()}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.14] font-medium disabled:opacity-40"
          >
            <FolderPlus className="w-3.5 h-3.5" />
            Anlegen
          </button>
        </form>
      </div>

      {/* Directory Listing */}
      <div className="max-h-80 overflow-y-auto border border-slate-200 dark:border-white/[0.08] rounded-lg divide-y divide-slate-100 dark:divide-white/[0.06]">
        {!status?.entries.length ? (
          <div className="p-4 text-xs text-slate-500">
            {isLive
              ? `Keine Einträge in ${currentPath}.`
              : 'Live-Dateiliste für /srv & /mnt erscheint bei Verbindung mit dem Arch-Host.'}
          </div>
        ) : (
          status.entries.map((item) => (
            <div
              key={item.path}
              className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs hover:bg-slate-50/70 dark:hover:bg-white/[0.03]"
            >
              <button
                type="button"
                onClick={() =>
                  item.isDir
                    ? void load(item.path)
                    : void runAction({ action: 'preview', filePath: item.path })
                }
                className="flex items-center gap-2 min-w-0 flex-1 text-left"
              >
                {item.isDir ? (
                  <Folder className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />
                ) : item.isArchive ? (
                  <Archive className="w-4 h-4 text-amber-500 shrink-0" />
                ) : (
                  <FileText className="w-4 h-4 text-slate-400 shrink-0" />
                )}
                <span className="font-mono truncate text-slate-900 dark:text-white">{item.name}</span>
              </button>
              <div className="flex items-center gap-2 font-mono text-[11px] text-slate-500">
                <span className="tabular-nums">{fmtSize(item.sizeBytes)}</span>
                <span>{item.mtime.slice(0, 16).replace('T', ' ')}</span>
                {!item.isDir && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void runAction({ action: 'preview', filePath: item.path })}
                    title="Vorschau"
                    className="p-1 rounded border border-slate-200 dark:border-white/[0.12] hover:text-slate-900 dark:hover:text-white"
                  >
                    <Eye className="w-3.5 h-3.5" />
                  </button>
                )}
                {item.isArchive && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void runAction({ action: 'extract', filePath: item.path })}
                    className="px-2 py-0.5 rounded border border-amber-300 dark:border-amber-700/60 text-amber-700 dark:text-amber-300 font-sans font-semibold"
                  >
                    Entpacken
                  </button>
                )}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void runAction({ action: 'delete', filePath: item.path })}
                  title="Löschen"
                  className="p-1 rounded border border-red-200 dark:border-red-900/50 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Inline File Preview */}
      {preview && (
        <div className="rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-950 text-slate-100 overflow-hidden">
          <div className="px-3 py-2 border-b border-white/[0.08] flex items-center justify-between text-xs font-mono">
            <span>
              Vorschau: {preview.path} ({fmtSize(preview.sizeBytes)}
              {preview.truncated ? ' · gekürzt auf 64 KiB' : ''})
            </span>
            <button
              type="button"
              onClick={() => setPreview(null)}
              className="p-1 text-slate-400 hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <pre className="p-3 text-[11px] font-mono max-h-64 overflow-auto whitespace-pre-wrap break-all">
            {preview.text}
          </pre>
        </div>
      )}
    </section>
  );
};
