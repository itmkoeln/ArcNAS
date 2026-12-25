import React, { useEffect, useState } from 'react';
import { CopyCheck, FolderSearch, HardDrive, Link2, RefreshCw, Trash2 } from 'lucide-react';
import {
  fetchLiveSpaceDedupeStatus,
  runLiveSpaceDedupeAction,
  SpaceDedupeStatusResponse,
} from '../../utils/liveHostClient';
import { DualViewStudioBanner, type DualViewMode } from '../DualViewStudioKit';

interface LiveSpaceDedupePanelProps {
  connectionMode: 'live-host' | 'offline-preview' | string;
  adminToken: string | null;
  availableRoots?: string[];
  onRequireAuth?: () => void;
  onNotify: (msg: string) => void;
  initialViewMode?: DualViewMode;
}

function fmtBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB'];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val.toFixed(val >= 100 || idx === 0 ? 0 : 1)} ${units[idx]}`;
}

export const LiveSpaceDedupePanel: React.FC<LiveSpaceDedupePanelProps> = ({
  connectionMode,
  adminToken,
  availableRoots = ['/srv', '/mnt', '/data'],
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const [viewMode, setViewMode] = useState<DualViewMode>(initialViewMode);
  const isLive = connectionMode === 'live-host';
  const [status, setStatus] = useState<SpaceDedupeStatusResponse | null>(null);
  const [scanRoot, setScanRoot] = useState(availableRoots[0] || '/srv');
  const [busy, setBusy] = useState(false);

  const load = async () => {
    if (!isLive || !adminToken) return;
    try {
      const res = await fetchLiveSpaceDedupeStatus(adminToken);
      setStatus(res);
    } catch (err) {
      if ((err as Error).message === 'AUTH_REQUIRED') onRequireAuth?.();
    }
  };

  useEffect(() => {
    void load();
  }, [isLive, adminToken]);

  const runAction = async (payload: Record<string, unknown>) => {
    if (!isLive) {
      onNotify('Live-Ordneranalyse & SHA-256-Duplikate erfordern eine aktive Host-Verbindung.');
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusy(true);
    try {
      const res = await runLiveSpaceDedupeAction(adminToken, payload);
      setStatus(res.status);
      onNotify(res.message);
    } catch (err) {
      const msg = (err as Error).message;
      if (msg === 'AUTH_REQUIRED') onRequireAuth?.();
      else onNotify(msg);
    } finally {
      setBusy(false);
    }
  };

  const scan = status?.lastScan || null;

  return (
    <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-5">
      <DualViewStudioBanner
        title="Live-Ordneranalyse & SHA-256 Dedupe-Studio"
        subtitle="Allowlist-gesicherte Speicherplatz-Forensik, Hardlink-Deduplizierung & Duplikate-Bereinigung"
        versionTag="v3.10.0 Norda Tetrao"
        mode={viewMode}
        onModeChange={setViewMode}
        kpis={[
          {
            label: 'Zielpfad',
            value: scanRoot,
            sublabel: isLive ? 'Live-Host' : 'Vorschau',
          },
          {
            label: 'Geprüfte Dateien',
            value: String(scan?.scannedFiles ?? 0),
            sublabel: scan ? fmtBytes(scan.totalBytes) : 'Kein Scan',
          },
          {
            label: 'Duplikat-Gruppen',
            value: String(scan?.duplicateGroups?.length ?? 0),
            sublabel: 'Exakter SHA-256',
          },
          {
            label: 'Einsparpotenzial',
            value: scan ? fmtBytes(scan.reclaimableBytes) : '0 B',
            sublabel: '1 Original geschützt',
            tone: (scan?.reclaimableBytes ?? 0) > 0 ? 'ok' : 'default',
          },
        ]}
        templates={[
          {
            id: 'tpl-dedupe-srv',
            title: 'Freigaben unter /srv prüfen',
            description: 'Setzt /srv als Scan-Wurzel für SMB-/NFS-Freigaben und Mediatheken.',
            actionLabel: '/srv wählen',
            onApply: () => {
              setScanRoot('/srv');
              onNotify('Scan-Wurzel auf /srv gesetzt.');
            },
          },
          {
            id: 'tpl-dedupe-mnt',
            title: 'Mount-Pools unter /mnt prüfen',
            description: 'Prüft eingebundene ZFS-/Btrfs-Datenpools unter /mnt auf Dubletten.',
            actionLabel: '/mnt wählen',
            onApply: () => {
              setScanRoot('/mnt');
              onNotify('Scan-Wurzel auf /mnt gesetzt.');
            },
          },
          {
            id: 'tpl-dedupe-data',
            title: 'Datenarchiv unter /data prüfen',
            description: 'Wählt /data für Foto-, Projekt- und Backup-Duplikat-Audits.',
            actionLabel: '/data wählen',
            onApply: () => {
              setScanRoot('/data');
              onNotify('Scan-Wurzel auf /data gesetzt.');
            },
          },
        ]}
        expertChecks={[
          {
            id: 'cli-du-top',
            title: 'Größte Verzeichnisse sofort ermitteln',
            description: 'Sortiert die 20 größten Unterordner im gewählten Speicherpfad.',
            command: `du -xh --max-depth=2 ${scanRoot} 2>/dev/null | sort -hr | head -n 20`,
          },
          {
            id: 'cli-rdfind-dry',
            title: 'Duplikat-Dry-Run via fdupes / jdupes',
            description: 'Listet byte-identische Dateien ohne Schreibänderung (nur Analyse).',
            command: `jdupes -rS ${scanRoot} 2>/dev/null | head -n 40 || find ${scanRoot} -type f -size +50M -exec sha256sum {} + | sort`,
          },
          {
            id: 'cli-reflink-check',
            title: 'Btrfs/ZFS-Reflink & Hardlink-Prüfung',
            description: 'Zeigt Dateisystemtyp und Inode-Nutzung der Ziel-Partition.',
            command: `df -Th ${scanRoot} && df -i ${scanRoot}`,
          },
        ]}
        reportFilename="arctisos-live-space-dedupe.txt"
        buildReportText={() =>
          [
            'ArctisOS v3.10.0 Norda Tetrao — Live Space & SHA-256 Dedupe Audit',
            `Zielpfad: ${scanRoot} | Modus: ${isLive ? 'Live-Host' : 'Vorschau'}`,
            `Dateien: ${scan?.scannedFiles ?? 0} | Gesamt: ${scan ? fmtBytes(scan.totalBytes) : '0 B'} | Einsparpotenzial: ${scan ? fmtBytes(scan.reclaimableBytes) : '0 B'}`,
          ].join('\n')
        }
        onNotify={onNotify}
      />
      <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-100 dark:border-white/[0.08]">
        <div>
          <div className="flex items-center gap-2">
            <FolderSearch className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Live-Ordneranalyse &amp; SHA-256 Duplikate-Bereinigung
            </h2>
          </div>
          <p className="text-xs font-mono text-slate-500 mt-1">
            Allowlist-geschützter NAS-Scan · Exakter SHA-256-Abgleich · Mindestens 1 Original bleibt immer erhalten
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={scanRoot}
            onChange={(e) => setScanRoot(e.target.value)}
            placeholder="/srv"
            className="w-48 px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-white/[0.14] bg-white dark:bg-black"
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => runAction({ action: 'scan', rootPath: scanRoot })}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#0067C0] dark:bg-[#0078D4] text-white hover:opacity-95 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
            Live-Scan starten
          </button>
        </div>
      </div>

      {/* Quick Root Selector */}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="text-slate-500">Schnellwahl:</span>
        {Array.from(new Set([...availableRoots, '/srv', '/mnt', '/data'])).slice(0, 6).map((r) => (
          <button
            key={r}
            type="button"
            onClick={() => setScanRoot(r)}
            className={`px-2.5 py-1 rounded-md font-mono text-[11px] border ${
              scanRoot === r
                ? 'border-[#0067C0] dark:border-[#4CC2FF] text-[#0067C0] dark:text-[#4CC2FF]'
                : 'border-slate-200 dark:border-white/[0.1] text-slate-600 dark:text-slate-300'
            }`}
          >
            {r}
          </button>
        ))}
      </div>

      {scan ? (
        <div className="space-y-5">
          {/* KPIs */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-black">
              <div className="text-[11px] uppercase tracking-wider text-slate-500">Pfad</div>
              <div className="mt-1 text-sm font-mono font-semibold truncate">{scan.rootPath}</div>
            </div>
            <div className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-black">
              <div className="text-[11px] uppercase tracking-wider text-slate-500">Gesamtgröße</div>
              <div className="mt-1 text-base font-mono tabular-nums font-semibold">{fmtBytes(scan.totalBytes)}</div>
            </div>
            <div className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-black">
              <div className="text-[11px] uppercase tracking-wider text-slate-500">Dateien geprüft</div>
              <div className="mt-1 text-base font-mono tabular-nums font-semibold">{scan.scannedFiles}</div>
            </div>
            <div className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-black">
              <div className="text-[11px] uppercase tracking-wider text-slate-500">Einsparpotenzial</div>
              <div className="mt-1 text-base font-mono tabular-nums font-semibold text-emerald-600 dark:text-emerald-400">
                {fmtBytes(scan.reclaimableBytes)}
              </div>
            </div>
          </div>

          {/* Top Folders Treemap Bars */}
          {scan.topFolders.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-semibold flex items-center gap-1.5">
                <HardDrive className="w-3.5 h-3.5 text-slate-500" />
                Speicherfresser nach Unterordner
              </div>
              <div className="space-y-2">
                {scan.topFolders.slice(0, 8).map((folder) => (
                  <div key={folder.path} className="space-y-1 text-xs">
                    <div className="flex justify-between font-mono">
                      <span className="truncate">{folder.path}</span>
                      <span className="tabular-nums text-slate-500">
                        {fmtBytes(folder.sizeBytes)} · {folder.sharePct}%
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-100 dark:bg-white/[0.08] overflow-hidden">
                      <div
                        className="h-full bg-[#0067C0] dark:bg-[#4CC2FF]"
                        style={{ width: `${Math.max(2, Math.min(100, folder.sharePct))}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Exact SHA-256 Duplicate Groups */}
          <div className="space-y-2">
            <div className="text-xs font-semibold flex items-center gap-1.5">
              <CopyCheck className="w-3.5 h-3.5 text-slate-500" />
              Exakte SHA-256 Duplikat-Gruppen ({scan.duplicateGroups.length})
            </div>
            {scan.duplicateGroups.length === 0 ? (
              <div className="p-3 rounded-lg border border-dashed border-slate-200 dark:border-white/[0.1] text-xs text-slate-500">
                Keine identischen Duplikate in {scan.rootPath} gefunden.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-white/[0.07] border border-slate-200 dark:border-white/[0.08] rounded-lg">
                {scan.duplicateGroups.map((g) => {
                  const keepPath = g.files[0]?.path;
                  const removePaths = g.files.slice(1).map((f) => f.path);
                  return (
                    <div key={g.sha256} className="p-3 space-y-2 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="font-mono text-[11px] text-slate-500">
                          SHA-256 {g.sha256.slice(0, 16)}… · {g.files.length} Kopien · Einsparung{' '}
                          <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                            {fmtBytes(g.reclaimableBytes)}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={busy || !keepPath || removePaths.length === 0}
                            onClick={() =>
                              runAction({
                                action: 'dedupe_group',
                                mode: 'hardlink',
                                keepPath,
                                removePaths,
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-white/[0.14] hover:bg-slate-50 dark:hover:bg-white/[0.06] font-medium"
                          >
                            <Link2 className="w-3 h-3" />
                            Hardlinken
                          </button>
                          <button
                            type="button"
                            disabled={busy || !keepPath || removePaths.length === 0}
                            onClick={() =>
                              runAction({
                                action: 'dedupe_group',
                                mode: 'delete',
                                keepPath,
                                removePaths,
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-red-200 dark:border-red-900/60 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 font-medium"
                          >
                            <Trash2 className="w-3 h-3" />
                            Duplikate löschen
                          </button>
                        </div>
                      </div>
                      <ul className="space-y-0.5 font-mono text-[11px]">
                        {g.files.map((f, idx) => (
                          <li key={f.path} className="flex items-center justify-between gap-2">
                            <span className={idx === 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500'}>
                              {idx === 0 ? '[Original] ' : '[Kopie]    '}
                              {f.path}
                            </span>
                            <span className="text-slate-400 shrink-0">{fmtBytes(g.sizeBytes)}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="p-4 rounded-lg border border-dashed border-slate-200 dark:border-white/[0.1] text-xs text-slate-500">
          Noch kein Live-Scan ausgeführt. Wähle ein NAS-Wurzelverzeichnis (z. B. <code className="font-mono">/srv</code>) und starte die Analyse.
        </div>
      )}
    </section>
  );
};
