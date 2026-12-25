import React, { useEffect, useState } from 'react';
import {
  HardDrive,
  Search,
  RefreshCw,
  Copy,
  FolderOpen,
  Clock,
  Sliders,
  CheckCircle2,
  Sparkles,
} from 'lucide-react';
import {
  NasState,
  StorageQuotaEntry,
  StorageScanResult,
} from '../../types/nas';
import { executeLiveAction, LiveConnectionMode } from '../../utils/liveHostClient';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface StorageQuotaAnalyzerPanelProps {
  state: NasState;
  onNotify: (msg: string) => void;
  connectionMode?: LiveConnectionMode;
  adminToken?: string | null;
  onRequireAuth?: () => void;
  initialViewMode?: DualViewMode;
}

function fmtBytes(bytes: number | null): string {
  if (bytes === null || !Number.isFinite(bytes)) return 'Unbegrenzt';
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const exp = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / Math.pow(1024, exp)).toFixed(exp >= 3 ? 2 : 1)} ${units[exp]}`;
}

const QUOTA_PRESETS = [
  { label: 'Unbegrenzt', value: 'none' },
  { label: '100 GB', value: '100G' },
  { label: '500 GB', value: '500G' },
  { label: '1 TB', value: '1T' },
  { label: '2 TB', value: '2T' },
  { label: '4 TB', value: '4T' },
];

export const StorageQuotaAnalyzerPanel: React.FC<StorageQuotaAnalyzerPanelProps> = ({
  state,
  onNotify,
  connectionMode = 'preview',
  adminToken = null,
  onRequireAuth,
  initialViewMode = 'guided',
}) => {
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const [quotas, setQuotas] = useState<StorageQuotaEntry[]>([]);
  const [loadingQuotas, setLoadingQuotas] = useState(false);
  const [editingTarget, setEditingTarget] = useState<string | null>(null);
  const [quotaInput, setQuotaInput] = useState('');
  const [savingQuota, setSavingQuota] = useState(false);

  const defaultPath = state.pools[0]?.mountpoint || state.smbShares[0]?.path || '/srv';
  const [scanRoot, setScanRoot] = useState(defaultPath);
  const [detectDups, setDetectDups] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [scanResult, setScanResult] = useState<StorageScanResult | null>(null);
  const [analysisTab, setAnalysisTab] = useState<'dirs' | 'largest' | 'oldest' | 'duplicates'>('dirs');

  const fetchQuotas = async () => {
    if (connectionMode !== 'live-host') {
      setQuotas(
        state.pools.map((p) => ({
          datasetOrPath: p.fsType === 'ZFS' ? p.name : p.mountpoint,
          fsType: p.fsType === 'Btrfs' ? 'Btrfs' : 'ZFS',
          usedBytes: Math.round(p.usedGb * 1024 ** 3),
          quotaBytes: Math.round(p.totalGb * 1024 ** 3),
          refQuotaBytes: null,
          availableBytes: Math.max(0, Math.round((p.totalGb - p.usedGb) * 1024 ** 3)),
          usedPct: p.totalGb > 0 ? Math.round((p.usedGb / p.totalGb) * 100) : 0,
        }))
      );
      return;
    }
    setLoadingQuotas(true);
    try {
      const res = await executeLiveAction(adminToken, 'storage_quota_action', { subAction: 'list_quotas' });
      if (res.output) {
        const parsed = JSON.parse(res.output);
        setQuotas(Array.isArray(parsed.quotas) ? parsed.quotas : []);
      }
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
      } else {
        onNotify(err instanceof Error ? err.message : 'Speicher-Limits konnten nicht geladen werden.');
      }
    } finally {
      setLoadingQuotas(false);
    }
  };

  useEffect(() => {
    void fetchQuotas();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connectionMode]);

  const handleSaveQuota = async (entry: StorageQuotaEntry, overrideVal?: string) => {
    const cleanQuota = (overrideVal ?? quotaInput).trim() || 'none';
    if (connectionMode !== 'live-host') {
      onNotify(`Speicher-Limit für ${entry.datasetOrPath} (${cleanQuota === 'none' ? 'Unbegrenzt' : cleanQuota}) im Vorschau-Modus übernommen.`);
      setEditingTarget(null);
      return;
    }
    setSavingQuota(true);
    try {
      const res = await executeLiveAction(adminToken, 'storage_quota_action', {
        subAction: 'set_quota',
        fsType: entry.fsType,
        datasetOrPath: entry.datasetOrPath,
        quota: cleanQuota,
      });
      onNotify(res.message || 'Speicher-Limit gespeichert.');
      setEditingTarget(null);
      await fetchQuotas();
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
      } else {
        onNotify(err instanceof Error ? err.message : 'Speicher-Limit konnte nicht geändert werden.');
      }
    } finally {
      setSavingQuota(false);
    }
  };

  const handleRunScan = async (e?: React.FormEvent, overridePath?: string) => {
    e?.preventDefault();
    const targetPath = (overridePath || scanRoot).trim();
    if (!targetPath) return;
    setScanRoot(targetPath);

    if (connectionMode !== 'live-host') {
      setScanResult({
        rootPath: targetPath,
        scannedAt: new Date().toISOString(),
        durationMs: 312,
        totalFilesScanned: 4820,
        totalBytesScanned: 184 * 1024 ** 3,
        truncated: false,
        topDirectories: [
          { path: `${targetPath}/media`, sizeBytes: 112 * 1024 ** 3, fileCount: 1420 },
          { path: `${targetPath}/backups`, sizeBytes: 51 * 1024 ** 3, fileCount: 840 },
          { path: `${targetPath}/projekte`, sizeBytes: 21 * 1024 ** 3, fileCount: 2560 },
        ],
        largestFiles: [
          { path: `${targetPath}/backups/archive-2026-11.tar.zst`, sizeBytes: 18.4 * 1024 ** 3, mtimeIso: '2026-11-15T04:00:00Z', ageDays: 30 },
          { path: `${targetPath}/media/master-render.mov`, sizeBytes: 12.2 * 1024 ** 3, mtimeIso: '2026-09-02T14:22:00Z', ageDays: 104 },
        ],
        oldestFiles: [
          { path: `${targetPath}/projekte/2022/legacy-spec.zip`, sizeBytes: 420 * 1024 ** 2, mtimeIso: '2022-04-11T10:15:00Z', ageDays: 1709 },
        ],
        duplicateGroups: [
          {
            sha256: 'a94a8fe5ccb19ba61c4c0873d391e987982fbbd3',
            sizeBytes: 2.4 * 1024 ** 3,
            reclaimableBytes: 2.4 * 1024 ** 3,
            files: [`${targetPath}/backups/iso-kopie-1.iso`, `${targetPath}/projekte/iso-kopie-2.iso`],
          },
        ],
        totalDuplicateBytes: 2.4 * 1024 ** 3,
      });
      onNotify('Vorschau-Analyse erstellt — auf dem echten NAS werden reale Dateien und Duplikate geprüft.');
      return;
    }

    setScanning(true);
    try {
      const res = await executeLiveAction(adminToken, 'storage_quota_action', {
        subAction: 'scan_usage',
        rootPath: targetPath,
        detectDuplicates: detectDups,
      });
      if (res.output) {
        setScanResult(JSON.parse(res.output));
      }
      onNotify(res.message || 'Speicher-Analyse abgeschlossen.');
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
      } else {
        onNotify(err instanceof Error ? err.message : 'Speicher-Analyse fehlgeschlagen.');
      }
    } finally {
      setScanning(false);
    }
  };

  const quickLocations = [
    ...state.pools
      .filter((p) => p.mountpoint && p.mountpoint !== '/')
      .map((p) => ({ label: `Speicherpool: ${p.name}`, path: p.mountpoint })),
    ...state.smbShares
      .filter((s) => s.path && s.path !== '/')
      .map((s) => ({ label: `Freigabe: ${s.name}`, path: s.path })),
  ].filter((v, idx, arr) => arr.findIndex((x) => x.path === v.path) === idx);

  const avgQuotaPct =
    quotas.length > 0
      ? Math.round(quotas.reduce((acc, q) => acc + q.usedPct, 0) / quotas.length)
      : 0;

  return (
    <div className="space-y-6">
      <DualViewStudioBanner
        title="Speicher-Quotas & Platzfresser-Analyse Studio"
        subtitle="ZFS/Btrfs Kontingente, interaktive Verzeichnis-Analyse, Altlasten-Filter & Duplikat-Suche."
        versionTag="v3.8.0 Arktika Lanio"
        mode={studioMode}
        onModeChange={setStudioMode}
        onNotify={onNotify}
        reportFilename="arctisos-storage-quotas-report.txt"
        buildReportText={() =>
          [
            `ArctisOS Speicher-Quotas & Analysebericht`,
            `Überwachte Datasets: ${quotas.length} · Ø Auslastung: ${avgQuotaPct} % · Scan-Wurzel: ${scanRoot}`,
            ...quotas.map(
              (q) => `  ${q.datasetOrPath} [${q.fsType}]: ${fmtBytes(q.usedBytes)} / ${fmtBytes(q.quotaBytes)} (${q.usedPct} %)`
            ),
          ].join('\n')
        }
        kpis={[
          { label: 'Überwachte Datasets', value: `${quotas.length}`, sublabel: 'ZFS & Btrfs' },
          { label: 'Ø Belegung', value: `${avgQuotaPct} %`, sublabel: `${state.pools.length} Pools aktiv`, tone: avgQuotaPct >= 85 ? 'warn' : 'ok' },
          { label: 'Scan-Ziel', value: scanRoot, sublabel: detectDups ? 'Inkl. Duplikate' : 'Nur Größen' },
          { label: 'Analyse-Ansicht', value: analysisTab.toUpperCase(), sublabel: scanResult ? fmtBytes(scanResult.totalBytesScanned) : 'Bereit' },
        ]}
        templates={[
          {
            id: 'quota-tab-largest',
            title: 'Größte Einzeldateien finden',
            description: 'Wechselt direkt auf die Top-Dateien-Ansicht zum schnellen Freiräumen großer ISOs/Backups.',
            actionLabel: 'Top-Dateien öffnen',
            onApply: () => {
              setAnalysisTab('largest');
              onNotify('Analyse-Ansicht auf größte Einzeldateien umgestellt.');
            },
          },
          {
            id: 'quota-tab-dups',
            title: 'Duplikate & Altlasten prüfen',
            description: 'Aktiviert die Hash-Duplikatserkennung und öffnet die Duplikat-Auswertung.',
            actionLabel: 'Duplikat-Modus wählen',
            onApply: () => {
              setDetectDups(true);
              setAnalysisTab('duplicates');
              onNotify('Duplikat-Erkennung aktiviert.');
            },
          },
          {
            id: 'quota-refresh',
            title: 'Dataset-Kontingente aktualisieren',
            description: 'Liest aktuelle ZFS-refquota- und Btrfs-qgroup-Werte direkt neu ein.',
            actionLabel: 'Quotas aktualisieren',
            onApply: () => {
              void fetchQuotas();
              onNotify('Speicher-Quotas aktualisiert.');
            },
          },
        ]}
        expertChecks={[
          {
            id: 'quota-zfs',
            title: 'ZFS Quotas & RefQuotas auslesen',
            description: 'Zeigt gesetzte Kontingente und realen Verbrauch aller Datasets.',
            command: 'zfs get quota,refquota,used,available',
          },
          {
            id: 'quota-btrfs',
            title: 'Btrfs Subvolume-Qgroups inspizieren',
            description: 'Listet referenzierte und exklusive Größen je Btrfs-Subvolume.',
            command: 'btrfs qgroup show -re /',
          },
          {
            id: 'quota-du',
            title: 'Top-Verzeichnisse nach Speicherbedarf sortieren',
            description: 'Ermittelt sofort die größten Freigabe-Ordner unter /srv.',
            command: 'du -sh /srv/* | sort -hr',
          },
        ]}
      />

      {/* Guided Storage Analyzer Assistant (Synology Storage Analyzer Style) */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              Speicher-Aufräumhilfe — Was verbraucht Ihren Speicherplatz?
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Wählen Sie einfach einen Speicherpool oder freigegebenen Ordner. Der Assistent findet automatisch die größten Ordner, riesige Einzeldateien, lange ungenutzte Altlasten und echte Datei-Duplikate.
            </p>
          </div>
        </div>

        {/* Visual Quick-Select Cards for Non-Technical Users */}
        {quickLocations.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {quickLocations.slice(0, 6).map((loc) => {
              const selected = scanRoot === loc.path;
              return (
                <button
                  key={loc.path}
                  type="button"
                  onClick={() => setScanRoot(loc.path)}
                  className={`text-left p-3 rounded-lg border transition-colors ${
                    selected
                      ? 'border-[#0067C0] bg-blue-50/70 dark:bg-blue-950/30 dark:border-[#4CC2FF]'
                      : 'border-slate-200 dark:border-white/[0.09] hover:bg-slate-50 dark:hover:bg-white/[0.03]'
                  }`}
                >
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
                    <FolderOpen className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />
                    <span className="truncate">{loc.label}</span>
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 truncate mt-0.5">{loc.path}</div>
                </button>
              );
            })}
          </div>
        )}

        <form onSubmit={(e) => void handleRunScan(e)} className="flex flex-wrap items-center gap-3 pt-1">
          <input
            type="text"
            value={scanRoot}
            onChange={(e) => setScanRoot(e.target.value)}
            placeholder="Ordnerpfad auswählen..."
            className="flex-1 min-w-[220px] px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-black text-slate-900 dark:text-white"
          />
          <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={detectDups}
              onChange={(e) => setDetectDups(e.target.checked)}
              className="rounded border-slate-300"
            />
            Auch doppelte Dateien erkennen (Inhaltsvergleich)
          </label>
          <button
            type="submit"
            disabled={scanning}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] rounded-lg disabled:opacity-50"
          >
            <Search className={`w-3.5 h-3.5 ${scanning ? 'animate-spin' : ''}`} />
            {scanning ? 'Suche Speicherfresser...' : 'Speicher jetzt untersuchen'}
          </button>
        </form>

        {scanResult && (
          <div className="space-y-4 pt-4 border-t border-slate-100 dark:border-white/[0.08]">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/[0.07]">
                <div className="text-slate-500">Geprüfte Dateien</div>
                <div className="text-base font-semibold text-slate-900 dark:text-white mt-0.5">
                  {scanResult.totalFilesScanned.toLocaleString('de-DE')}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/[0.07]">
                <div className="text-slate-500">Belegter Platz</div>
                <div className="text-base font-semibold text-slate-900 dark:text-white mt-0.5">
                  {fmtBytes(scanResult.totalBytesScanned)}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/50">
                <div className="text-amber-700 dark:text-amber-300">Sparpotenzial (Doppelte)</div>
                <div className="text-base font-semibold text-amber-700 dark:text-amber-300 mt-0.5">
                  {fmtBytes(scanResult.totalDuplicateBytes)}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/[0.07]">
                <div className="text-slate-500">Prüfdauer</div>
                <div className="text-base font-semibold text-slate-900 dark:text-white mt-0.5">
                  {scanResult.durationMs < 1000 ? `${scanResult.durationMs} ms` : `${(scanResult.durationMs / 1000).toFixed(1)} Sek.`}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {([
                { id: 'dirs', label: `Größte Ordner (${scanResult.topDirectories.length})`, icon: FolderOpen },
                { id: 'largest', label: `Riesige Dateien (${scanResult.largestFiles.length})`, icon: HardDrive },
                { id: 'oldest', label: `Lange ungenutzt (${scanResult.oldestFiles.length})`, icon: Clock },
                { id: 'duplicates', label: `Doppelte Dateien (${scanResult.duplicateGroups.length})`, icon: Copy },
              ] as const).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setAnalysisTab(t.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border ${
                    analysisTab === t.id
                      ? 'bg-[#0067C0] text-white border-[#0067C0]'
                      : 'border-slate-200 dark:border-white/[0.12] text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <t.icon className="w-3.5 h-3.5" />
                  {t.label}
                </button>
              ))}
            </div>

            {analysisTab === 'dirs' && (
              <div className="space-y-2.5">
                {scanResult.topDirectories.map((d) => {
                  const pct = scanResult.totalBytesScanned > 0 ? Math.max(2, Math.round((d.sizeBytes / scanResult.totalBytesScanned) * 100)) : 0;
                  return (
                    <div key={d.path} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-800 dark:text-slate-200 truncate">{d.path}</span>
                        <span className="text-slate-500 whitespace-nowrap ml-3">
                          <strong className="text-slate-900 dark:text-white">{fmtBytes(d.sizeBytes)}</strong> · {d.fileCount.toLocaleString('de-DE')} Dateien ({pct}%)
                        </span>
                      </div>
                      <div className="h-2.5 bg-slate-100 dark:bg-white/[0.06] rounded-full overflow-hidden">
                        <div className="h-full bg-[#0067C0] dark:bg-[#4CC2FF] rounded-full" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {(analysisTab === 'largest' || analysisTab === 'oldest') && (
              <div className="overflow-x-auto border border-slate-200 dark:border-white/[0.08] rounded-lg">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-white/[0.03] text-slate-500">
                    <tr>
                      <th className="py-2 px-3">Datei</th>
                      <th className="py-2 px-3">Größe</th>
                      <th className="py-2 px-3">Zuletzt geändert</th>
                      <th className="py-2 px-3 text-right">Ungenutzt seit</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                    {(analysisTab === 'largest' ? scanResult.largestFiles : scanResult.oldestFiles).map((f) => (
                      <tr key={f.path}>
                        <td className="py-2 px-3 font-mono text-[11px] text-slate-800 dark:text-slate-200 break-all">{f.path}</td>
                        <td className="py-2 px-3 font-semibold whitespace-nowrap">{fmtBytes(f.sizeBytes)}</td>
                        <td className="py-2 px-3 text-slate-500 whitespace-nowrap">{f.mtimeIso.slice(0, 10)}</td>
                        <td className="py-2 px-3 text-right whitespace-nowrap">{f.ageDays} Tage</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {analysisTab === 'duplicates' && (
              <div className="space-y-3">
                {scanResult.duplicateGroups.length === 0 ? (
                  <div className="flex items-center gap-2 text-xs text-emerald-600 dark:text-emerald-400 py-4">
                    <CheckCircle2 className="w-4 h-4" />
                    Perfekt! Es wurden keine identischen doppelten Dateien gefunden.
                  </div>
                ) : (
                  scanResult.duplicateGroups.map((grp) => (
                    <div key={grp.sha256} className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.09] space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {grp.files.length} identische Kopien ({fmtBytes(grp.sizeBytes)} pro Datei)
                        </span>
                        <span className="font-semibold text-amber-600 dark:text-amber-400">
                          Freigebbar: {fmtBytes(grp.reclaimableBytes)}
                        </span>
                      </div>
                      <ul className="space-y-0.5 text-[11px] font-mono text-slate-600 dark:text-slate-300">
                        {grp.files.map((fp) => (
                          <li key={fp} className="break-all">• {fp}</li>
                        ))}
                      </ul>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Simple Folder / Pool Quota Limits (With 1-Click Size Buttons) */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Sliders className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              Speicher-Limits pro Ordner &amp; Pool (Quotas)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Verhindert, dass ein einzelner Backup- oder Medienordner versehentlich die gesamte Festplatte füllt.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void fetchQuotas()}
            disabled={loadingQuotas}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.05]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingQuotas ? 'animate-spin' : ''}`} />
            Aktualisieren
          </button>
        </div>

        <div className="space-y-3">
          {quotas.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-400 border border-dashed border-slate-200 dark:border-white/[0.1] rounded-lg">
              Keine Speicher-Datasets mit Limit-Unterstützung gefunden.
            </div>
          ) : (
            quotas.map((q) => (
              <div
                key={q.datasetOrPath}
                className="p-4 rounded-lg border border-slate-200 dark:border-white/[0.09] space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-slate-900 dark:text-white">{q.datasetOrPath}</div>
                    <div className="text-[11px] text-slate-500">
                      Belegt: <strong className="text-slate-800 dark:text-slate-200">{fmtBytes(q.usedBytes)}</strong> · Limit:{' '}
                      <strong className="text-slate-800 dark:text-slate-200">{fmtBytes(q.quotaBytes)}</strong> ({q.usedPct}%)
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingTarget(editingTarget === q.datasetOrPath ? null : q.datasetOrPath);
                      setQuotaInput(q.quotaBytes ? `${Math.max(1, Math.round(q.quotaBytes / 1024 ** 3))}G` : 'none');
                    }}
                    className="px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-white/[0.14] rounded-lg hover:bg-slate-50 dark:hover:bg-white/[0.06] text-slate-700 dark:text-slate-200"
                  >
                    {editingTarget === q.datasetOrPath ? 'Schließen' : 'Limit anpassen'}
                  </button>
                </div>

                <div className="h-2 bg-slate-100 dark:bg-white/[0.07] rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full ${q.usedPct >= 90 ? 'bg-red-500' : q.usedPct >= 75 ? 'bg-amber-500' : 'bg-[#0067C0]'}`}
                    style={{ width: `${Math.min(100, q.usedPct)}%` }}
                  />
                </div>

                {editingTarget === q.datasetOrPath && (
                  <div className="pt-2 border-t border-slate-100 dark:border-white/[0.07] space-y-2.5">
                    <div className="text-[11px] text-slate-500">Schnellauswahl mit 1 Klick:</div>
                    <div className="flex flex-wrap gap-1.5">
                      {QUOTA_PRESETS.map((pr) => (
                        <button
                          key={pr.value}
                          type="button"
                          disabled={savingQuota}
                          onClick={() => void handleSaveQuota(q, pr.value)}
                          className="px-2.5 py-1 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.14] hover:border-[#0067C0] hover:text-[#0067C0] dark:hover:text-[#4CC2FF]"
                        >
                          {pr.label}
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={quotaInput}
                        onChange={(e) => setQuotaInput(e.target.value)}
                        placeholder="Eigener Wert (z.B. 750G oder 3T)"
                        className="w-56 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-white/[0.14] bg-slate-50 dark:bg-black text-slate-900 dark:text-white"
                      />
                      <button
                        type="button"
                        disabled={savingQuota}
                        onClick={() => void handleSaveQuota(q)}
                        className="px-3 py-1.5 text-xs font-semibold text-white bg-[#0067C0] rounded-lg disabled:opacity-50"
                      >
                        {savingQuota ? 'Speichere...' : 'Eigenes Limit setzen'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
};
