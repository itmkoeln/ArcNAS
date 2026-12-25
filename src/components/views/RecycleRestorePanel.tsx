import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Clock,
  File,
  History,
  Loader2,
  Lock,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  CentralRecycleItem,
  CentralRecycleOverview,
  deleteRecycleFile,
  emptyRecycleBin,
  fetchCentralRecycleOverview,
  fetchRecoverySnapshotFiles,
  fetchRecoverySnapshots,
  LiveConnectionMode,
  RecoverySnapshotFile,
  RecoverySnapshotInfo,
  restoreRecycleFile,
  restoreSnapshotFile,
  updateRecycleCleanupPolicy,
} from '../../utils/liveHostClient';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface RecycleRestorePanelProps {
  connectionMode: LiveConnectionMode;
  adminToken: string | null;
  onRequireAuth: () => void;
  onNotify: (msg: string) => void;
  initialViewMode?: DualViewMode;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  let v = bytes;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i += 1;
  }
  return `${v >= 100 || i === 0 ? v.toFixed(0) : v.toFixed(1)} ${units[i]}`;
}

function buildPreviewOverview(): CentralRecycleOverview {
  return {
    ok: true,
    scannedAt: new Date().toISOString(),
    policy: {
      autoCleanupEnabled: true,
      retentionDays: 30,
      lastCleanupAt: null,
    },
    totalFiles: 2,
    totalBytes: 18_420_000,
    bins: [
      {
        shareName: 'Dokumente',
        sharePath: '/srv/tank/dokumente',
        recycleDir: '/srv/tank/dokumente/.recycle',
        exists: true,
        fileCount: 2,
        totalBytes: 18_420_000,
      },
    ],
    items: [
      {
        id: 'rec-prev-1',
        shareName: 'Dokumente',
        sharePath: '/srv/tank/dokumente',
        recyclePath: '/srv/tank/dokumente/.recycle/Steuer-2025/Belege_Q4.pdf',
        relativePath: 'Steuer-2025/Belege_Q4.pdf',
        fileName: 'Belege_Q4.pdf',
        originalPath: '/srv/tank/dokumente/Steuer-2025/Belege_Q4.pdf',
        sizeBytes: 4_820_000,
        deletedAtIso: new Date(Date.now() - 86400_000).toISOString(),
      },
      {
        id: 'rec-prev-2',
        shareName: 'Dokumente',
        sharePath: '/srv/tank/dokumente',
        recyclePath: '/srv/tank/dokumente/.recycle/Urlaub/Strand_Panorama.jpg',
        relativePath: 'Urlaub/Strand_Panorama.jpg',
        fileName: 'Strand_Panorama.jpg',
        originalPath: '/srv/tank/dokumente/Urlaub/Strand_Panorama.jpg',
        sizeBytes: 13_600_000,
        deletedAtIso: new Date(Date.now() - 3 * 86400_000).toISOString(),
      },
    ],
  };
}

export const RecycleRestorePanel: React.FC<RecycleRestorePanelProps> = ({
  connectionMode,
  adminToken,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const isLive = connectionMode === 'live-host';
  const [subMode, setSubMode] = useState<'recycle' | 'snapshots'>('recycle');

  const [overview, setOverview] = useState<CentralRecycleOverview | null>(() =>
    isLive ? null : buildPreviewOverview()
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [shareFilter, setShareFilter] = useState('ALLE');
  const [confirmEmptyShare, setConfirmEmptyShare] = useState<string | null>(null);

  const [snapshots, setSnapshots] = useState<RecoverySnapshotInfo[]>(() =>
    isLive
      ? []
      : [
          {
            id: 'snap-prev-1',
            fsType: 'ZFS',
            rootLabel: 'tank',
            liveRootPath: '/srv/tank',
            snapshotName: 'autosnap_2026-12-15_03:00:00_daily',
            snapshotPath: '/srv/tank/.zfs/snapshot/autosnap_2026-12-15_03:00:00_daily',
            createdAtIso: new Date(Date.now() - 18 * 3600_000).toISOString(),
          },
        ]
  );
  const [selectedSnapId, setSelectedSnapId] = useState<string>('');
  const [snapQuery, setSnapQuery] = useState('');
  const [snapFiles, setSnapFiles] = useState<RecoverySnapshotFile[]>(() =>
    isLive
      ? []
      : [
          {
            name: 'Haushaltsbuch_2026.xlsx',
            relativePath: 'Finanzen/Haushaltsbuch_2026.xlsx',
            snapshotFilePath:
              '/srv/tank/.zfs/snapshot/autosnap_2026-12-15_03:00:00_daily/Finanzen/Haushaltsbuch_2026.xlsx',
            sizeBytes: 182_400,
            mtimeIso: new Date(Date.now() - 24 * 3600_000).toISOString(),
          },
        ]
  );

  const [loading, setLoading] = useState(false);
  const [snapLoading, setSnapLoading] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [authNeeded, setAuthNeeded] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    if (!isLive) return;
    if (!adminToken) {
      setAuthNeeded(true);
      return;
    }
    setLoading(true);
    setAuthNeeded(false);
    setErrorMsg(null);
    try {
      const [ov, snapList] = await Promise.all([
        fetchCentralRecycleOverview(adminToken),
        fetchRecoverySnapshots(adminToken),
      ]);
      setOverview(ov);
      setSnapshots(snapList);
      if (snapList[0] && !selectedSnapId) {
        setSelectedSnapId(snapList[0].id);
      }
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        setAuthNeeded(true);
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Papierkorb konnte nicht geladen werden.');
      }
    } finally {
      setLoading(false);
    }
  }, [isLive, adminToken, selectedSnapId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!selectedSnapId && snapshots[0]) {
      setSelectedSnapId(snapshots[0].id);
    }
  }, [snapshots, selectedSnapId]);

  const activeSnap = useMemo(
    () => snapshots.find((s) => s.id === selectedSnapId) || null,
    [snapshots, selectedSnapId]
  );

  const loadSnapshotFiles = useCallback(async () => {
    if (!activeSnap) {
      setSnapFiles([]);
      return;
    }
    if (!isLive) return;
    if (!adminToken) return;
    setSnapLoading(true);
    try {
      const files = await fetchRecoverySnapshotFiles(adminToken, activeSnap.snapshotPath, snapQuery);
      setSnapFiles(files);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Snapshot-Inhalt konnte nicht gelesen werden.');
    } finally {
      setSnapLoading(false);
    }
  }, [activeSnap, isLive, adminToken, snapQuery]);

  useEffect(() => {
    if (subMode === 'snapshots' && isLive && activeSnap) {
      void loadSnapshotFiles();
    }
  }, [subMode, isLive, activeSnap, loadSnapshotFiles]);

  const filteredItems = useMemo(() => {
    const list = overview?.items || [];
    const q = searchQuery.trim().toLowerCase();
    return list.filter((it) => {
      if (shareFilter !== 'ALLE' && it.sharePath !== shareFilter) return false;
      if (!q) return true;
      return (
        it.fileName.toLowerCase().includes(q) ||
        it.relativePath.toLowerCase().includes(q) ||
        it.shareName.toLowerCase().includes(q)
      );
    });
  }, [overview, searchQuery, shareFilter]);

  const handleRestoreRecycle = async (item: CentralRecycleItem) => {
    setBusyKey(item.id);
    setErrorMsg(null);
    try {
      if (!isLive) {
        setOverview((prev) =>
          prev
            ? {
                ...prev,
                totalFiles: Math.max(0, prev.totalFiles - 1),
                totalBytes: Math.max(0, prev.totalBytes - item.sizeBytes),
                items: prev.items.filter((x) => x.id !== item.id),
              }
            : prev
        );
        onNotify(`„${item.fileName}“ nach ${item.originalPath} wiederhergestellt (Vorschau).`);
        return;
      }
      const res = await restoreRecycleFile(adminToken, item.recyclePath);
      onNotify(res.message);
      await loadAll();
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth();
      else setErrorMsg(err instanceof Error ? err.message : 'Wiederherstellung fehlgeschlagen.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteRecycle = async (item: CentralRecycleItem) => {
    setBusyKey(`del-${item.id}`);
    setErrorMsg(null);
    try {
      if (!isLive) {
        setOverview((prev) =>
          prev
            ? {
                ...prev,
                totalFiles: Math.max(0, prev.totalFiles - 1),
                totalBytes: Math.max(0, prev.totalBytes - item.sizeBytes),
                items: prev.items.filter((x) => x.id !== item.id),
              }
            : prev
        );
        onNotify(`„${item.fileName}“ endgültig gelöscht (Vorschau).`);
        return;
      }
      const res = await deleteRecycleFile(adminToken, item.recyclePath);
      onNotify(res.message);
      await loadAll();
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth();
      else setErrorMsg(err instanceof Error ? err.message : 'Löschen fehlgeschlagen.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleEmptyBin = async (sharePath: string) => {
    setBusyKey(`empty-${sharePath}`);
    setErrorMsg(null);
    try {
      if (!isLive) {
        setOverview((prev) =>
          prev
            ? {
                ...prev,
                totalFiles: 0,
                totalBytes: 0,
                items: prev.items.filter((i) => i.sharePath !== sharePath),
                bins: prev.bins.map((b) =>
                  b.sharePath === sharePath ? { ...b, fileCount: 0, totalBytes: 0 } : b
                ),
              }
            : prev
        );
        setConfirmEmptyShare(null);
        onNotify('Papierkorb geleert (Vorschau).');
        return;
      }
      const res = await emptyRecycleBin(adminToken, sharePath);
      setConfirmEmptyShare(null);
      onNotify(res.message);
      await loadAll();
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth();
      else setErrorMsg(err instanceof Error ? err.message : 'Papierkorb konnte nicht geleert werden.');
    } finally {
      setBusyKey(null);
    }
  };

  const handlePolicyChange = async (enabled: boolean, days: number) => {
    setBusyKey('policy');
    setErrorMsg(null);
    try {
      if (!isLive) {
        setOverview((prev) =>
          prev ? { ...prev, policy: { ...prev.policy, autoCleanupEnabled: enabled, retentionDays: days } } : prev
        );
        onNotify(
          enabled
            ? `Auto-Bereinigung nach ${days} Tagen aktiviert (Vorschau).`
            : 'Auto-Bereinigung deaktiviert (Vorschau).'
        );
        return;
      }
      const res = await updateRecycleCleanupPolicy(adminToken, enabled, days);
      onNotify(res.message);
      await loadAll();
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth();
      else setErrorMsg(err instanceof Error ? err.message : 'Richtlinie konnte nicht gespeichert werden.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleRestoreFromSnapshot = async (file: RecoverySnapshotFile) => {
    if (!activeSnap) return;
    setBusyKey(file.snapshotFilePath);
    setErrorMsg(null);
    try {
      if (!isLive) {
        onNotify(`„${file.name}“ aus Snapshot „${activeSnap.snapshotName}“ gerettet (Vorschau).`);
        return;
      }
      const res = await restoreSnapshotFile(adminToken, file.snapshotFilePath, activeSnap.liveRootPath);
      onNotify(res.message);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') onRequireAuth();
      else setErrorMsg(err instanceof Error ? err.message : 'Snapshot-Wiederherstellung fehlgeschlagen.');
    } finally {
      setBusyKey(null);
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
            Admin-Anmeldung für Papierkorb &amp; Snapshot-Zeitreise erforderlich
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Durchsuche gelöschte Dateien über alle Freigaben hinweg oder hole ältere Versionen direkt aus
            ZFS-/Btrfs-Snapshots zurück.
          </p>
        </div>
        <button
          type="button"
          onClick={onRequireAuth}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4]"
        >
          <Lock className="w-3.5 h-3.5" />
          Als Administrator anmelden
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <DualViewStudioBanner
        title="Papierkorb & Snapshot-Rettungs-Studio"
        subtitle="Freigabeübergreifender SMB-Papierkorb (.recycle), automatische Aufbewahrungsfristen und zerstörungsfreie Snapshot-Rettung."
        versionTag="v3.7.0 Polusa Alaudo"
        mode={studioMode}
        onModeChange={setStudioMode}
        onNotify={onNotify}
        reportFilename="arctis-recycle-recovery-report.txt"
        buildReportText={() =>
          [
            'ArctisOS NAS — Papierkorb & Snapshot-Rettung Prüfbericht',
            `Gelöschte Dateien im Papierkorb: ${overview?.totalFiles ?? 0} (${formatBytes(overview?.totalBytes ?? 0)})`,
            `Auto-Bereinigung: ${overview?.policy.autoCleanupEnabled ? `Aktiv nach ${overview.policy.retentionDays} Tagen` : 'Aus'}`,
            `Verfügbare Recovery-Snapshots: ${snapshots.length}`,
            ...(overview?.bins || []).map((b) => `- Freigabe ${b.shareName}: ${b.fileCount} Dateien (${formatBytes(b.totalBytes)})`),
          ].join('\n')
        }
        kpis={[
          {
            label: 'Papierkorb-Dateien',
            value: String(overview?.totalFiles ?? 0),
            sublabel: formatBytes(overview?.totalBytes ?? 0),
            tone: (overview?.totalFiles ?? 0) > 0 ? 'warn' : 'ok',
          },
          {
            label: 'Auto-Bereinigung',
            value: overview?.policy.autoCleanupEnabled ? `${overview.policy.retentionDays} Tage` : 'Aus',
            sublabel: 'Retention-Richtlinie',
            tone: overview?.policy.autoCleanupEnabled ? 'ok' : 'default',
          },
          {
            label: 'Recovery-Snapshots',
            value: String(snapshots.length),
            sublabel: 'ZFS / Btrfs',
            tone: snapshots.length > 0 ? 'ok' : 'default',
          },
          {
            label: 'Überwachte Freigaben',
            value: String(overview?.bins.length ?? 0),
            sublabel: '.recycle aktiv',
          },
        ]}
        templates={[
          {
            id: 'tpl-rec-30d',
            title: '30-Tage Auto-Bereinigung aktivieren',
            description: 'Hält den Papierkorb sauber und löscht ältere Dateien automatisch nach 30 Tagen.',
            actionLabel: '30 Tage setzen',
            onApply: () => void handlePolicyChange(true, 30),
          },
          {
            id: 'tpl-rec-90d',
            title: '90-Tage Sicherheits-Puffer (Büro)',
            description: 'Erweiterte Aufbewahrungsfrist für versehentlich gelöschte Geschäfts- oder Steuerdokumente.',
            actionLabel: '90 Tage setzen',
            onApply: () => void handlePolicyChange(true, 90),
          },
          {
            id: 'tpl-rec-snapshots',
            title: 'Zur Snapshot-Zeitreise wechseln',
            description: 'Durchsucht schreibgeschützte ZFS-/Btrfs-Snapshots für frühere Dateiversionen.',
            actionLabel: 'Snapshots öffnen',
            onApply: () => setSubMode('snapshots'),
          },
        ]}
        expertChecks={[
          {
            id: 'chk-rec-du',
            title: 'Speicherbedarf aller .recycle-Ordner messen',
            description: 'Ermittelt den exakten Plattenverbrauch der Samba-Papierkörbe unter /srv.',
            command: 'find /srv -name ".recycle" -exec du -sh {} +',
          },
          {
            id: 'chk-rec-zfs',
            title: 'Verfügbare Recovery-Snapshots auflisten',
            description: 'Zeigt alle ZFS-Snapshots chronologisch für punktgenaue Wiederherstellungen.',
            command: 'zfs list -t snapshot -o name,creation',
          },
          {
            id: 'chk-rec-vfs',
            title: 'Samba VFS-Recycle-Modul prüfen',
            description: 'Kontrolliert, ob vfs objects = recycle in der aktiven Samba-Konfiguration geladen ist.',
            command: 'testparm -s --parameter-name="vfs objects" 2>/dev/null',
          },
        ]}
      />
      {/* Header & Mode Switch */}
      <section className="rounded-xl bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <History className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              Zentraler Papierkorb &amp; „Dateien aus der Vergangenheit retten“
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Stellt versehentlich gelöschte Dateien sicher wieder her — bestehende Dateien werden dabei nie
              stillschweigend überschrieben.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex p-1 rounded-lg bg-slate-100 dark:bg-[#111111]">
              <button
                type="button"
                onClick={() => setSubMode('recycle')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md inline-flex items-center gap-1.5 ${
                  subMode === 'recycle'
                    ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Trash2 className="w-3.5 h-3.5" />
                Papierkorb ({overview?.totalFiles ?? 0})
              </button>
              <button
                type="button"
                onClick={() => setSubMode('snapshots')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md inline-flex items-center gap-1.5 ${
                  subMode === 'snapshots'
                    ? 'bg-white dark:bg-[#0A0A0A] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                Snapshot-Zeitreise ({snapshots.length})
              </button>
            </div>

            <button
              type="button"
              disabled={loading}
              onClick={() => void loadAll()}
              className="p-2 rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
              title="Neu scannen"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Auto-Cleanup Policy Bar */}
        {overview && subMode === 'recycle' && (
          <div className="pt-3 border-t border-slate-100 dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={busyKey === 'policy'}
                  checked={overview.policy.autoCleanupEnabled}
                  onChange={(e) =>
                    void handlePolicyChange(e.target.checked, overview.policy.retentionDays)
                  }
                  className="rounded accent-[#0067C0]"
                />
                Papierkörbe automatisch leeren nach:
              </label>
              {[7, 14, 30, 90].map((d) => (
                <button
                  key={d}
                  type="button"
                  disabled={busyKey === 'policy'}
                  onClick={() => void handlePolicyChange(true, d)}
                  className={`px-2.5 py-1 rounded-md border ${
                    overview.policy.autoCleanupEnabled && overview.policy.retentionDays === d
                      ? 'bg-[#0067C0] dark:bg-[#0078D4] text-white border-transparent font-semibold'
                      : 'bg-slate-50 dark:bg-[#111111] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-white/[0.08]'
                  }`}
                >
                  {d} Tagen
                </button>
              ))}
            </div>
            <span className="text-slate-500">
              Belegt im Papierkorb: <strong className="text-slate-800 dark:text-slate-200">{formatBytes(overview.totalBytes)}</strong>
            </span>
          </div>
        )}

        {errorMsg && (
          <div className="px-3.5 py-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}
      </section>

      {/* SUBMODE 1: CENTRAL RECYCLE BIN */}
      {subMode === 'recycle' && (
        <section className="rounded-xl bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Gelöschte Datei suchen…"
                  className="pl-8 pr-3 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.12] w-60"
                />
              </div>

              <select
                value={shareFilter}
                onChange={(e) => setShareFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.12]"
              >
                <option value="ALLE">Alle Freigaben ({overview?.totalFiles ?? 0})</option>
                {(overview?.bins || []).map((b) => (
                  <option key={b.sharePath} value={b.sharePath}>
                    {b.shareName} ({b.fileCount} Dateien · {formatBytes(b.totalBytes)})
                  </option>
                ))}
              </select>
            </div>

            {shareFilter !== 'ALLE' && (
              confirmEmptyShare === shareFilter ? (
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-rose-600 dark:text-rose-400 font-medium">Wirklich komplett leeren?</span>
                  <button
                    type="button"
                    onClick={() => void handleEmptyBin(shareFilter)}
                    className="px-2.5 py-1 rounded-md bg-rose-600 text-white font-semibold"
                  >
                    Ja, endgültig leeren
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmEmptyShare(null)}
                    className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-white/[0.12]"
                  >
                    Abbrechen
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmEmptyShare(shareFilter)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg text-rose-600 dark:text-rose-400 bg-rose-500/10 hover:bg-rose-500/15"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Diesen Papierkorb leeren
                </button>
              )
            )}
          </div>

          {loading ? (
            <div className="py-10 flex items-center justify-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin text-[#0067C0] dark:text-[#4CC2FF]" />
              Durchsuche alle Freigabe-Papierkörbe…
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="py-10 text-center space-y-1">
              <ShieldCheck className="w-8 h-8 text-emerald-500 mx-auto" />
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Alle Papierkörbe sind sauber
              </div>
              <p className="text-xs text-slate-500">
                Aktuell befinden sich keine gelöschten Dateien in den SMB-Papierkörben (.recycle).
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
              {filteredItems.map((item) => (
                <div
                  key={item.id}
                  className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-2">
                      <File className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="font-semibold text-slate-900 dark:text-white truncate">
                        {item.fileName}
                      </span>
                      <span className="px-1.5 py-0.5 text-[10px] font-medium rounded bg-slate-100 dark:bg-white/[0.07] text-slate-600 dark:text-slate-300">
                        {item.shareName}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono truncate">
                      Ursprung: {item.originalPath} · {formatBytes(item.sizeBytes)} · Gelöscht am{' '}
                      {new Date(item.deletedAtIso).toLocaleString('de-DE')}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={busyKey !== null}
                      onClick={() => void handleRestoreRecycle(item)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] disabled:opacity-50"
                    >
                      {busyKey === item.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <RotateCcw className="w-3.5 h-3.5" />
                      )}
                      Wiederherstellen
                    </button>
                    <button
                      type="button"
                      disabled={busyKey !== null}
                      onClick={() => void handleDeleteRecycle(item)}
                      title="Endgültig löschen"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-500/10"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* SUBMODE 2: SNAPSHOT TIME-TRAVEL */}
      {subMode === 'snapshots' && (
        <section className="rounded-xl bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] p-5 space-y-4">
          {snapshots.length === 0 ? (
            <div className="py-10 text-center space-y-1 text-xs text-slate-500">
              <Clock className="w-8 h-8 text-slate-400 mx-auto mb-2" />
              <div className="font-semibold text-slate-800 dark:text-slate-200">
                Noch keine ZFS- oder Btrfs-Snapshots gefunden
              </div>
              <p>
                Sobald unter „Snapshots &amp; Boot“ automatische oder manuelle Snapshots erstellt wurden,
                kannst du hier einzelne Dateien aus der Vergangenheit mit 1 Klick retten.
              </p>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <select
                  value={selectedSnapId}
                  onChange={(e) => setSelectedSnapId(e.target.value)}
                  className="flex-1 min-w-[240px] px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.12]"
                >
                  {snapshots.map((s) => (
                    <option key={s.id} value={s.id}>
                      [{s.fsType}] {s.rootLabel} · {s.snapshotName} (
                      {new Date(s.createdAtIso).toLocaleString('de-DE')})
                    </option>
                  ))}
                </select>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={snapQuery}
                    onChange={(e) => setSnapQuery(e.target.value)}
                    placeholder="Datei im Snapshot suchen…"
                    className="pl-8 pr-3 py-1.5 rounded-lg bg-slate-50 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.12] w-60"
                  />
                </div>
              </div>

              {snapLoading ? (
                <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-500">
                  <Loader2 className="w-4 h-4 animate-spin text-[#0067C0]" />
                  Lese Dateien aus schreibgeschütztem Snapshot…
                </div>
              ) : snapFiles.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-500">
                  Keine passenden Dateien in diesem Snapshot gefunden.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                  {snapFiles.map((f) => (
                    <div
                      key={f.snapshotFilePath}
                      className="py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold text-slate-900 dark:text-white truncate">
                          {f.name}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono truncate">
                          {f.relativePath} · {formatBytes(f.sizeBytes)} · Stand{' '}
                          {new Date(f.mtimeIso).toLocaleString('de-DE')}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={busyKey !== null}
                        onClick={() => void handleRestoreFromSnapshot(f)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] disabled:opacity-50 shrink-0"
                      >
                        {busyKey === f.snapshotFilePath ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <RotateCcw className="w-3.5 h-3.5" />
                        )}
                        Version retten
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </section>
      )}
    </div>
  );
};
