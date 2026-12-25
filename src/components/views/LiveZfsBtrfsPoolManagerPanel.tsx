import React, { useCallback, useEffect, useState } from 'react';
import {
  Camera,
  Database,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Square,
  Trash2,
} from 'lucide-react';
import {
  fetchLiveZfsBtrfsStatus,
  runLiveZfsBtrfsAction,
  type LiveZfsBtrfsStatusResponse,
} from '../../utils/liveHostClient';
import { DualViewStudioBanner, type DualViewMode } from '../DualViewStudioKit';

interface LiveZfsBtrfsPoolManagerPanelProps {
  theme?: 'dark' | 'light';
  isLiveMode: boolean;
  liveAuthToken: string | null;
  onLog: (msg: string) => void;
  initialViewMode?: DualViewMode;
}

function fmtBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB'];
  let v = bytes;
  let idx = 0;
  while (v >= 1024 && idx < units.length - 1) {
    v /= 1024;
    idx += 1;
  }
  return `${v.toFixed(v >= 100 ? 0 : 1)} ${units[idx]}`;
}

export const LiveZfsBtrfsPoolManagerPanel: React.FC<LiveZfsBtrfsPoolManagerPanelProps> = ({
  theme,
  isLiveMode,
  liveAuthToken,
  onLog,
  initialViewMode = 'guided',
}) => {
  const [viewMode, setViewMode] = useState<DualViewMode>(initialViewMode);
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
  const [status, setStatus] = useState<LiveZfsBtrfsStatusResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [tab, setTab] = useState<'zfs' | 'snapshots' | 'btrfs'>('zfs');

  // ZFS dataset & snapshot inputs
  const [newDataset, setNewDataset] = useState('');
  const [compression, setCompression] = useState<'lz4' | 'zstd' | 'off'>('lz4');
  const [snapDataset, setSnapDataset] = useState('');
  const [snapLabel, setSnapLabel] = useState('');

  // Btrfs snapshot inputs
  const [btrfsMount, setBtrfsMount] = useState('');
  const [btrfsSnapLabel, setBtrfsSnapLabel] = useState('');

  // Confirmations
  const [confirmRollback, setConfirmRollback] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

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
      const data = await fetchLiveZfsBtrfsStatus(liveAuthToken);
      setStatus(data);
      if (!snapDataset && data.zfsDatasets.length > 0) {
        setSnapDataset(data.zfsDatasets[0].name);
      }
      if (!newDataset && data.zfsPools.length > 0) {
        setNewDataset(`${data.zfsPools[0].name}/daten`);
      }
      if (!btrfsMount && data.btrfsFilesystems.length > 0) {
        setBtrfsMount(data.btrfsFilesystems[0].mountpoint);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ZFS-/Btrfs-Status konnte nicht geladen werden.');
    } finally {
      setLoading(false);
    }
  }, [isLiveMode, liveAuthToken, snapDataset, newDataset, btrfsMount]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const execute = async (key: string, payload: Record<string, unknown>) => {
    setBusyKey(key);
    setError(null);
    setFeedback(null);
    try {
      const res = await runLiveZfsBtrfsAction(liveAuthToken, payload);
      setStatus(res.status);
      setFeedback(res.message);
      onLog(`[ZFS/Btrfs Live] ${res.message}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ZFS-/Btrfs-Aktion fehlgeschlagen.');
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <section className={`rounded-xl p-5 space-y-5 ${surface}`}>
      <DualViewStudioBanner
        title="Live ZFS- & Btrfs-Pool- & Snapshot-Studio"
        subtitle="Echte zpool-, zfs- und btrfs-Hoststeuerung inkl. Kompression, Scrub, Snapshots & Rollback"
        versionTag="v3.10.0 Norda Tetrao"
        mode={viewMode}
        onModeChange={setViewMode}
        kpis={[
          {
            label: 'ZFS-Pools',
            value: String(status?.zfsPools.length ?? 0),
            sublabel: isLiveMode ? 'Live-Host' : 'Vorschau-Modus',
            tone: (status?.zfsPools.length ?? 0) > 0 ? 'ok' : 'default',
          },
          {
            label: 'ZFS-Datasets',
            value: String(status?.zfsDatasets.length ?? 0),
            sublabel: `Kompression: ${compression}`,
          },
          {
            label: 'ZFS-Snapshots',
            value: String(status?.zfsSnapshots.length ?? 0),
            sublabel: 'Rollback-Punkte',
          },
          {
            label: 'Btrfs-Mounts',
            value: String(status?.btrfsFilesystems.length ?? 0),
            sublabel: `Aktiver Tab: ${tab.toUpperCase()}`,
          },
        ]}
        templates={[
          {
            id: 'tpl-zfs-zstd',
            title: 'ZFS Dataset mit ZSTD',
            description: 'Wechselt auf ZFS-Pools und setzt ZSTD-Kompression für neue Datasets.',
            actionLabel: 'ZSTD-Profil laden',
            onApply: () => {
              setTab('zfs');
              setCompression('zstd');
              onLog('[ZFS/Btrfs Studio] ZFS-ZSTD-Kompressionsprofil gewählt.');
            },
          },
          {
            id: 'tpl-snap-guard',
            title: 'Snapshot-Rollback-Check',
            description: 'Öffnet den Snapshot-Tab zur schnellen Sicherung vor Wartungsfenstern.',
            actionLabel: 'Snapshots öffnen',
            onApply: () => {
              setTab('snapshots');
              setSnapLabel('pre-maintenance');
              onLog('[ZFS/Btrfs Studio] Snapshot-Vorlage „pre-maintenance“ vorbereitet.');
            },
          },
          {
            id: 'tpl-btrfs-inspect',
            title: 'Btrfs Subvolume-Audit',
            description: 'Wechselt in die Btrfs-Verwaltung für Subvolume- & Balance-Prüfung.',
            actionLabel: 'Btrfs öffnen',
            onApply: () => {
              setTab('btrfs');
              setBtrfsSnapLabel('audit-snap');
              onLog('[ZFS/Btrfs Studio] Btrfs Subvolume-Audit-Ansicht aktiviert.');
            },
          },
        ]}
        expertChecks={[
          {
            id: 'cli-zpool-status',
            title: 'ZFS-Pool-Integrität & Scrub prüfen',
            description: 'Listet Pool-Zustand, Prüfsummenfehler und laufende Resilvering-/Scrub-Jobs.',
            command: 'zpool status -v && zpool list -o name,size,alloc,free,cap,health',
          },
          {
            id: 'cli-zfs-snaps',
            title: 'Neueste ZFS-Snapshots & Kompression prüfen',
            description: 'Zeigt die letzten Snapshots sowie effektive Kompressionsraten pro Dataset.',
            command: 'zfs list -o name,used,avail,compressratio,compression && zfs list -t snapshot | tail -n 15',
          },
          {
            id: 'cli-btrfs-usage',
            title: 'Btrfs-Dateisystembelegung & Subvolumes',
            description: 'Prüft physische Chunk-Verteilung und Gerätefehler aller Btrfs-Mounts.',
            command: 'btrfs filesystem show && btrfs device stats / 2>/dev/null || true',
          },
        ]}
        reportFilename="arctisos-live-zfs-btrfs-pools.txt"
        buildReportText={() =>
          [
            'ArctisOS v3.10.0 Norda Tetrao — Live ZFS/Btrfs Pool Audit',
            `Verbindung: ${isLiveMode ? 'Live-Host' : 'Vorschau'}`,
            `ZFS-Pools: ${status?.zfsPools.length ?? 0} | Datasets: ${status?.zfsDatasets.length ?? 0} | Snapshots: ${status?.zfsSnapshots.length ?? 0}`,
            `Btrfs-Mounts: ${status?.btrfsFilesystems.length ?? 0}`,
          ].join('\n')
        }
        onNotify={(msg) => onLog(`[ZFS/Btrfs Studio] ${msg}`)}
      />
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-zinc-800/60 pb-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Database className="w-5 h-5 text-sky-400 shrink-0" />
            <h3 className="text-base font-semibold tracking-tight">
              Echter ZFS &amp; Btrfs Live-Pool- &amp; Snapshot-Manager
            </h3>
          </div>
          <p className={`text-xs ${subtle}`}>
            Direkte Host-Abfrage via zpool, zfs &amp; btrfs
            {status && (
              <>
                {' · '}ZFS-Pools: <span className="font-mono tabular-nums">{status.zfsPools.length}</span>
                {' · '}ZFS-Snapshots: <span className="font-mono tabular-nums">{status.zfsSnapshots.length}</span>
                {' · '}Btrfs-Mounts: <span className="font-mono tabular-nums">{status.btrfsFilesystems.length}</span>
              </>
            )}
          </p>
        </div>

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

      {!isLiveMode && (
        <div className={`text-xs rounded-lg p-3 border ${isDark ? 'border-zinc-800 bg-black text-zinc-400' : 'border-slate-200 bg-slate-50 text-slate-600'}`}>
          Live-Host-Modus inaktiv. Auf dem installierten Arch-Linux-Host verwaltet diese Konsole reale ZFS-Pools, Datasets, Scrubs, Snapshots (inkl. Rollback) sowie Btrfs-Dateisysteme und Subvolumes.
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

      <div className={`inline-flex items-center gap-1 p-1 rounded-lg ${isDark ? 'bg-black border border-zinc-800' : 'bg-slate-100'}`}>
        {(
          [
            ['zfs', `ZFS Pools & Datasets (${status?.zfsPools.length ?? 0})`],
            ['snapshots', `ZFS Snapshots (${status?.zfsSnapshots.length ?? 0})`],
            ['btrfs', `Btrfs Mounts & Subvolumes (${status?.btrfsFilesystems.length ?? 0})`],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
              tab === id
                ? 'bg-sky-600 text-white'
                : isDark
                  ? 'text-zinc-400 hover:text-zinc-100'
                  : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* TAB 1: ZFS Pools & Datasets */}
      {tab === 'zfs' && (
        <div className="space-y-4">
          {status && !status.zpoolAvailable ? (
            <div className={`text-xs rounded-lg p-3 border ${isDark ? 'border-amber-500/40 bg-amber-500/10 text-amber-300' : 'border-amber-300 bg-amber-50 text-amber-800'}`}>
              OpenZFS-Werkzeuge (<span className="font-mono">zpool</span> / <span className="font-mono">zfs</span>) sind auf diesem Host nicht installiert.
            </div>
          ) : (status?.zfsPools || []).length === 0 ? (
            <div className={`text-xs py-6 text-center border border-dashed rounded-lg ${isDark ? 'border-zinc-800 text-zinc-500' : 'border-slate-300 text-slate-500'}`}>
              Keine aktiven ZFS-Pools erkannt.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className={`border-b ${isDark ? 'border-zinc-800 text-zinc-400' : 'border-slate-200 text-slate-500'}`}>
                    <th className="py-2 pr-3 font-medium">Pool</th>
                    <th className="py-2 pr-3 font-medium">Zustand</th>
                    <th className="py-2 pr-3 font-medium text-right">Belegt / Gesamt</th>
                    <th className="py-2 pr-3 font-medium text-right">Auslastung</th>
                    <th className="py-2 pr-3 font-medium">Scrub-Status</th>
                    <th className="py-2 font-medium text-right">Scrub</th>
                  </tr>
                </thead>
                <tbody className={`divide-y ${isDark ? 'divide-zinc-900' : 'divide-slate-100'}`}>
                  {(status?.zfsPools || []).map((p) => (
                    <tr key={p.name}>
                      <td className="py-2.5 pr-3 font-mono font-semibold">{p.name}</td>
                      <td className={`py-2.5 pr-3 font-medium ${p.health === 'ONLINE' ? 'text-emerald-400' : 'text-red-400'}`}>
                        {p.health}
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                        {fmtBytes(p.allocBytes)} / {fmtBytes(p.sizeBytes)}
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono tabular-nums">{p.capPercent}%</td>
                      <td className={`py-2.5 pr-3 text-[11px] max-w-[260px] truncate ${subtle}`} title={p.scrubSummary}>
                        {p.scrubSummary}
                      </td>
                      <td className="py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            disabled={busyKey !== null}
                            onClick={() => void execute(`scrub:${p.name}`, { action: 'zfs_scrub_start', pool: p.name })}
                            className={`px-2 py-1 rounded text-[11px] inline-flex items-center gap-1 ${btnSecondary}`}
                          >
                            <Play className="w-3 h-3 text-emerald-400" />
                            Start
                          </button>
                          <button
                            type="button"
                            disabled={busyKey !== null}
                            onClick={() => void execute(`scrubstop:${p.name}`, { action: 'zfs_scrub_stop', pool: p.name })}
                            className={`px-2 py-1 rounded text-[11px] inline-flex items-center gap-1 ${btnSecondary}`}
                          >
                            <Square className="w-3 h-3 text-amber-400" />
                            Stopp
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Create ZFS Dataset */}
          <div className={`rounded-lg border p-3 flex flex-wrap items-end gap-3 ${isDark ? 'border-zinc-800 bg-black' : 'border-slate-200 bg-slate-50'}`}>
            <div className="flex-1 min-w-[200px]">
              <label className={`block text-[11px] mb-1 ${subtle}`}>Neues ZFS-Dataset (pool/name)</label>
              <input
                type="text"
                value={newDataset}
                onChange={(e) => setNewDataset(e.target.value)}
                placeholder="z. B. tank/backups"
                className={`w-full px-3 py-1.5 rounded-lg text-xs font-mono outline-none ${inputCls}`}
              />
            </div>
            <div>
              <label className={`block text-[11px] mb-1 ${subtle}`}>Kompression</label>
              <select
                value={compression}
                onChange={(e) => setCompression(e.target.value as 'lz4' | 'zstd' | 'off')}
                className={`px-3 py-1.5 rounded-lg text-xs outline-none ${inputCls}`}
              >
                <option value="lz4">lz4 (Standard)</option>
                <option value="zstd">zstd (Hoch)</option>
                <option value="off">off</option>
              </select>
            </div>
            <button
              type="button"
              disabled={busyKey !== null || !isLiveMode || !newDataset.trim()}
              onClick={() => void execute('create_ds', { action: 'zfs_create_dataset', dataset: newDataset.trim(), compression })}
              className="px-3.5 py-1.5 rounded-lg text-xs font-medium bg-sky-600 hover:bg-sky-500 text-white inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              Dataset anlegen
            </button>
          </div>
        </div>
      )}

      {/* TAB 2: ZFS Snapshots */}
      {tab === 'snapshots' && (
        <div className="space-y-4">
          <div className={`rounded-lg border p-3 flex flex-wrap items-end gap-3 ${isDark ? 'border-zinc-800 bg-black' : 'border-slate-200 bg-slate-50'}`}>
            <div className="flex-1 min-w-[180px]">
              <label className={`block text-[11px] mb-1 ${subtle}`}>Dataset</label>
              <input
                type="text"
                value={snapDataset}
                onChange={(e) => setSnapDataset(e.target.value)}
                placeholder="tank/daten"
                className={`w-full px-3 py-1.5 rounded-lg text-xs font-mono outline-none ${inputCls}`}
              />
            </div>
            <div className="flex-1 min-w-[160px]">
              <label className={`block text-[11px] mb-1 ${subtle}`}>Snapshot-Bezeichnung</label>
              <input
                type="text"
                value={snapLabel}
                onChange={(e) => setSnapLabel(e.target.value)}
                placeholder="vor-update"
                className={`w-full px-3 py-1.5 rounded-lg text-xs font-mono outline-none ${inputCls}`}
              />
            </div>
            <button
              type="button"
              disabled={busyKey !== null || !isLiveMode || !snapDataset.trim()}
              onClick={() =>
                void execute('create_snap', {
                  action: 'zfs_create_snapshot',
                  dataset: snapDataset.trim(),
                  label: snapLabel.trim() || `manual-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}`,
                })
              }
              className="px-3.5 py-1.5 rounded-lg text-xs font-medium bg-sky-600 hover:bg-sky-500 text-white inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <Camera className="w-3.5 h-3.5" />
              Sofort-Snapshot
            </button>
          </div>

          {(status?.zfsSnapshots || []).length === 0 ? (
            <div className={`text-xs py-6 text-center border border-dashed rounded-lg ${isDark ? 'border-zinc-800 text-zinc-500' : 'border-slate-300 text-slate-500'}`}>
              Keine ZFS-Snapshots vorhanden.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className={`border-b ${isDark ? 'border-zinc-800 text-zinc-400' : 'border-slate-200 text-slate-500'}`}>
                    <th className="py-2 pr-3 font-medium">Snapshot</th>
                    <th className="py-2 pr-3 font-medium">Erstellt</th>
                    <th className="py-2 pr-3 font-medium text-right">Delta</th>
                    <th className="py-2 pr-3 font-medium text-right">Referenz</th>
                    <th className="py-2 font-medium text-right">Aktionen</th>
                  </tr>
                </thead>
                <tbody className={`divide-y ${isDark ? 'divide-zinc-900' : 'divide-slate-100'}`}>
                  {(status?.zfsSnapshots || []).map((s) => (
                    <tr key={s.name}>
                      <td className="py-2 pr-3 font-mono text-[11px]">{s.name}</td>
                      <td className={`py-2 pr-3 font-mono tabular-nums text-[11px] ${subtle}`}>
                        {s.createdAt ? new Date(s.createdAt).toLocaleString('de-DE') : '—'}
                      </td>
                      <td className="py-2 pr-3 text-right font-mono tabular-nums">{fmtBytes(s.usedBytes)}</td>
                      <td className="py-2 pr-3 text-right font-mono tabular-nums">{fmtBytes(s.referBytes)}</td>
                      <td className="py-2 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {confirmRollback === s.name ? (
                            <button
                              type="button"
                              disabled={busyKey !== null}
                              onClick={() => {
                                setConfirmRollback(null);
                                void execute(`rb:${s.name}`, { action: 'zfs_rollback_snapshot', snapshot: s.name, confirmRollback: true });
                              }}
                              className="px-2 py-1 rounded text-[11px] font-medium bg-amber-600 text-white"
                            >
                              Wirklich zurückrollen?
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmRollback(s.name)}
                              className={`px-2 py-1 rounded text-[11px] inline-flex items-center gap-1 ${btnSecondary}`}
                            >
                              <RotateCcw className="w-3 h-3 text-amber-400" />
                              Rollback
                            </button>
                          )}
                          {confirmDelete === s.name ? (
                            <button
                              type="button"
                              disabled={busyKey !== null}
                              onClick={() => {
                                setConfirmDelete(null);
                                void execute(`del:${s.name}`, { action: 'zfs_delete_snapshot', snapshot: s.name, confirmDelete: true });
                              }}
                              className="px-2 py-1 rounded text-[11px] font-medium bg-red-600 text-white"
                            >
                              Löschen?
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDelete(s.name)}
                              className={`p-1.5 rounded ${btnSecondary}`}
                              title="Snapshot löschen"
                            >
                              <Trash2 className="w-3.5 h-3.5 text-red-400" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: Btrfs Mounts & Subvolumes */}
      {tab === 'btrfs' && (
        <div className="space-y-4">
          {(status?.btrfsFilesystems || []).length === 0 ? (
            <div className={`text-xs py-6 text-center border border-dashed rounded-lg ${isDark ? 'border-zinc-800 text-zinc-500' : 'border-slate-300 text-slate-500'}`}>
              Keine gemounteten Btrfs-Dateisysteme erkannt.
            </div>
          ) : (
            <>
              <div className={`divide-y rounded-lg border ${isDark ? 'border-zinc-800 divide-zinc-900' : 'border-slate-200 divide-slate-100'}`}>
                {(status?.btrfsFilesystems || []).map((bf) => (
                  <div key={bf.mountpoint} className="p-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <div className="text-xs font-mono font-semibold">
                        {bf.mountpoint} <span className={`font-normal ${subtle}`}>({bf.device})</span>
                      </div>
                      <div className={`text-[11px] font-mono ${subtle}`}>{bf.dfSummary}</div>
                      <div className={`text-[11px] ${subtle}`}>Scrub: {bf.scrubSummary}</div>
                    </div>
                    <button
                      type="button"
                      disabled={busyKey !== null}
                      onClick={() => void execute(`btrfs-scrub:${bf.mountpoint}`, { action: 'btrfs_scrub_start', mountpoint: bf.mountpoint })}
                      className={`px-3 py-1.5 rounded-lg text-xs inline-flex items-center gap-1.5 ${btnSecondary}`}
                    >
                      <Play className="w-3.5 h-3.5 text-emerald-400" />
                      Btrfs Scrub starten
                    </button>
                  </div>
                ))}
              </div>

              <div className={`rounded-lg border p-3 flex flex-wrap items-end gap-3 ${isDark ? 'border-zinc-800 bg-black' : 'border-slate-200 bg-slate-50'}`}>
                <div className="flex-1 min-w-[160px]">
                  <label className={`block text-[11px] mb-1 ${subtle}`}>Btrfs-Mountpoint</label>
                  <select value={btrfsMount} onChange={(e) => setBtrfsMount(e.target.value)} className={`w-full px-3 py-1.5 rounded-lg text-xs font-mono outline-none ${inputCls}`}>
                    {(status?.btrfsFilesystems || []).map((bf) => (
                      <option key={bf.mountpoint} value={bf.mountpoint}>{bf.mountpoint}</option>
                    ))}
                  </select>
                </div>
                <div className="flex-1 min-w-[160px]">
                  <label className={`block text-[11px] mb-1 ${subtle}`}>Snapshot-Name (.snapshots/)</label>
                  <input
                    type="text"
                    value={btrfsSnapLabel}
                    onChange={(e) => setBtrfsSnapLabel(e.target.value)}
                    placeholder="pre-upgrade"
                    className={`w-full px-3 py-1.5 rounded-lg text-xs font-mono outline-none ${inputCls}`}
                  />
                </div>
                <button
                  type="button"
                  disabled={busyKey !== null || !isLiveMode || !btrfsMount}
                  onClick={() =>
                    void execute('btrfs_snap', {
                      action: 'btrfs_create_snapshot',
                      mountpoint: btrfsMount,
                      label: btrfsSnapLabel.trim() || `snap-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}`,
                      readOnly: true,
                    })
                  }
                  className="px-3.5 py-1.5 rounded-lg text-xs font-medium bg-sky-600 hover:bg-sky-500 text-white inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Camera className="w-3.5 h-3.5" />
                  Read-Only Snapshot
                </button>
              </div>

              {(status?.btrfsSubvolumes || []).length > 0 && (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead>
                      <tr className={`border-b ${isDark ? 'border-zinc-800 text-zinc-400' : 'border-slate-200 text-slate-500'}`}>
                        <th className="py-1.5 pr-3 font-medium">ID</th>
                        <th className="py-1.5 pr-3 font-medium">Subvolume-Pfad</th>
                        <th className="py-1.5 pr-3 font-medium text-right">Gen</th>
                        <th className="py-1.5 text-right font-medium">Aktion</th>
                      </tr>
                    </thead>
                    <tbody className={`divide-y ${isDark ? 'divide-zinc-900' : 'divide-slate-100'}`}>
                      {(status?.btrfsSubvolumes || []).map((sv) => (
                        <tr key={`${sv.mountpoint}-${sv.id}`}>
                          <td className="py-1.5 pr-3 font-mono tabular-nums">{sv.id}</td>
                          <td className="py-1.5 pr-3 font-mono text-[11px]">{sv.fullPath}</td>
                          <td className="py-1.5 pr-3 text-right font-mono tabular-nums">{sv.generation}</td>
                          <td className="py-1.5 text-right">
                            {confirmDelete === sv.fullPath ? (
                              <button
                                type="button"
                                disabled={busyKey !== null}
                                onClick={() => {
                                  setConfirmDelete(null);
                                  void execute(`del-sub:${sv.fullPath}`, { action: 'btrfs_delete_subvolume', fullPath: sv.fullPath, confirmDelete: true });
                                }}
                                className="px-2 py-1 rounded text-[11px] font-medium bg-red-600 text-white"
                              >
                                Löschen?
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDelete(sv.fullPath)}
                                className={`p-1.5 rounded ${btnSecondary}`}
                                title="Subvolume löschen"
                              >
                                <Trash2 className="w-3.5 h-3.5 text-red-400" />
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
};
