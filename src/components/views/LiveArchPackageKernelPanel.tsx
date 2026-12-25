import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpCircle,
  CheckCircle2,
  Cpu,
  HardDrive,
  Package,
  RefreshCw,
  ScrollText,
  ShieldCheck,
  Terminal,
  Trash2,
  Wrench,
} from 'lucide-react';
import {
  fetchLiveArchPackagesStatus,
  runLiveArchPackagesAction,
  type LiveArchPackagesStatusResponse,
  type LiveConnectionMode,
} from '../../utils/liveHostClient';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface LiveArchPackageKernelPanelProps {
  connectionMode?: LiveConnectionMode;
  adminToken?: string | null;
  onRequireAuth?: () => void;
  onNotify?: (msg: string) => void;
  theme?: 'dark' | 'light';
  initialViewMode?: DualViewMode;
}

export const LiveArchPackageKernelPanel: React.FC<LiveArchPackageKernelPanelProps> = ({
  connectionMode = 'preview',
  adminToken = null,
  onRequireAuth,
  onNotify,
  theme,
  initialViewMode = 'guided',
}) => {
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const [domDark, setDomDark] = useState(() =>
    typeof document !== 'undefined' ? document.documentElement.classList.contains('dark') : true
  );
  useEffect(() => {
    if (theme || typeof document === 'undefined') return;
    const obs = new MutationObserver(() =>
      setDomDark(document.documentElement.classList.contains('dark'))
    );
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, [theme]);
  const isDark = theme ? theme === 'dark' : domDark;
  const isLiveMode = connectionMode === 'live-host';

  const [status, setStatus] = useState<LiveArchPackagesStatusResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [cmdOutput, setCmdOutput] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<'updates' | 'kernels' | 'log'>('updates');
  const [withSnapshot, setWithSnapshot] = useState(true);
  const [withHeaders, setWithHeaders] = useState(true);
  const [cacheKeep, setCacheKeep] = useState(2);
  const [search, setSearch] = useState('');
  const [confirmRemoveKernel, setConfirmRemoveKernel] = useState<string | null>(null);

  const loadStatus = useCallback(async () => {
    if (!isLiveMode) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetchLiveArchPackagesStatus(adminToken);
      setStatus(res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Status konnte nicht geladen werden.';
      if (msg === 'AUTH_REQUIRED') onRequireAuth?.();
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [adminToken, isLiveMode, onRequireAuth]);

  useEffect(() => {
    if (isLiveMode) {
      void loadStatus();
    }
  }, [isLiveMode, loadStatus]);

  const runAction = async (busyKey: string, payload: Record<string, unknown>) => {
    if (!isLiveMode) {
      setError('Nur im verbundenen Arch-Host-Live-Modus verfügbar.');
      return;
    }
    setBusyAction(busyKey);
    setError(null);
    setFeedback(null);
    try {
      const res = await runLiveArchPackagesAction(adminToken, payload);
      if (res.status) setStatus(res.status);
      if (res.output) setCmdOutput(res.output);
      setFeedback(res.message);
      onNotify?.(res.message);
      setConfirmRemoveKernel(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Aktion fehlgeschlagen.';
      if (msg === 'AUTH_REQUIRED' || msg === 'ROOT_CONTEXT_REQUIRED') onRequireAuth?.();
      setError(msg);
    } finally {
      setBusyAction(null);
    }
  };

  const surfaceCls = isDark
    ? 'bg-[#0A0A0A] border-white/[0.09] text-slate-100'
    : 'bg-white border-slate-200 text-slate-900';
  const mutedCls = isDark ? 'text-slate-400' : 'text-slate-500';
  const subtleBgCls = isDark ? 'bg-[#050505] border-white/[0.08]' : 'bg-slate-50 border-slate-200';
  const inputCls = isDark
    ? 'bg-black border-white/[0.14] text-slate-100 placeholder:text-slate-600 focus:border-sky-500'
    : 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-400 focus:border-sky-600';

  const filteredUpdates = (status?.pendingUpdates || []).filter((u) =>
    !search.trim()
      ? true
      : u.pkg.toLowerCase().includes(search.trim().toLowerCase()) ||
        u.next.toLowerCase().includes(search.trim().toLowerCase())
  );

  const installedCount = (status?.installedKernels || []).filter((k) => k.installed).length;

  return (
    <div className="space-y-4">
      <DualViewStudioBanner
        title="Arch-Paket-, Kernel- & Initramfs-Studio"
        subtitle="Transaktionale pacman-Upgrades mit automatischem ZFS-/Btrfs-Pre-Snapshot, LTS-Kernel-Wechsel & mkinitcpio -P."
        versionTag="v3.9.0 Glacia Pandiono"
        mode={studioMode}
        onModeChange={setStudioMode}
        kpis={[
          {
            label: 'Aktiver Kernel',
            value: status?.runningKernel || (isLiveMode ? '—' : 'linux-lts'),
            sublabel: `${installedCount} Kernel installiert`,
          },
          {
            label: 'Ausstehende Pakete',
            value: status ? String(status.pendingUpdates.length) : isLiveMode ? '—' : '0',
            sublabel: status?.pacmanAvailable ? 'pacman bereit' : 'checkupdates',
            tone: (status?.pendingUpdates.length ?? 0) > 0 ? 'warn' : 'ok',
          },
          {
            label: 'Pre-Snapshot-Schutz',
            value: withSnapshot ? 'Erzwungen' : 'Manuell',
            sublabel: status?.snapshotBackend && status.snapshotBackend !== 'none' ? status.snapshotBackend : 'ZFS / Btrfs',
            tone: withSnapshot ? 'ok' : 'warn',
          },
          {
            label: 'Pacman-Cache',
            value: status?.cacheSizeText || '—',
            sublabel: `paccache keep=${cacheKeep}`,
          },
        ]}
        templates={[
          {
            id: 'arch-safe-upgrade',
            title: 'Sicherheits-Upgrade (Pre-Snapshot + Header)',
            description: 'Aktiviert Pre-Snapshot-Pflicht und Kernel-Header (DKMS/ZFS) vor dem Upgrade.',
            actionLabel: 'Safe-Upgrade-Profil',
            onApply: () => {
              setWithSnapshot(true);
              setWithHeaders(true);
              setActiveTab('updates');
              setFeedback('Safe-Upgrade-Profil aktiviert: Pre-Snapshot + Kernel-Header erzwungen.');
              onNotify?.('Arch Safe-Upgrade-Profil aktiviert.');
            },
          },
          {
            id: 'arch-kernel-tab',
            title: 'Kernel- & DKMS-Übersicht öffnen',
            description: 'Wechselt zur Kernel-Matrix für linux-lts, linux-hardened und Initramfs-Rebuild.',
            actionLabel: 'Kernel-Matrix',
            onApply: () => {
              setWithHeaders(true);
              setActiveTab('kernels');
            },
          },
          {
            id: 'arch-cache-keep2',
            title: 'Cache-Richtlinie (2 Generationen)',
            description: 'Setzt paccache auf 2 Vorversionen für schnelles Rollback bei minimalem Platzbedarf.',
            actionLabel: 'Keep=2 setzen',
            onApply: () => {
              setCacheKeep(2);
              setActiveTab('updates');
              setFeedback('Pacman-Cache-Aufbewahrung auf 2 Versionen eingestellt.');
            },
          },
        ]}
        expertChecks={[
          {
            id: 'arch-uname-updates',
            title: 'Laufenden Kernel & verfügbare Updates prüfen',
            description: 'Vergleicht gebooteten Kernel gegen installierte Pakete und offene Updates.',
            command: 'uname -r && checkupdates | head -n 30',
          },
          {
            id: 'arch-kernel-pkgs',
            title: 'Installierte Kernel- & Header-Pakete auflisten',
            description: 'Prüft, ob linux-lts und passende DKMS-/ZFS-Header synchron installiert sind.',
            command: 'pacman -Q linux linux-headers linux-lts linux-lts-headers 2>/dev/null',
          },
          {
            id: 'arch-mkinitcpio-cache',
            title: 'Initramfs-Hooks & Pacman-Cache-Dry-Run prüfen',
            description: 'Zeigt verfügbare mkinitcpio-Hooks und einsparbares Cache-Volumen.',
            command: 'mkinitcpio -L && paccache -dk2',
          },
        ]}
        reportFilename="arctis-arch-kernel-audit.txt"
        buildReportText={() =>
          [
            'ArctisOS NAS v3.9.0 (Glacia Pandiono) — Arch-Paket- & Kernel-Audit',
            `Betriebsmodus: ${isLiveMode ? 'Live-Host' : 'Vorschau'}`,
            `Aktiver Kernel: ${status?.runningKernel || '—'} · Installierte Kernel: ${installedCount}`,
            `Ausstehende Pakete: ${status?.pendingUpdates.length ?? 0} · Pre-Snapshot: ${withSnapshot} (${status?.snapshotBackend || 'auto'}) · Cache: ${status?.cacheSizeText || '—'}`,
          ].join('\n')
        }
        onNotify={onNotify}
      />

      <section className={`rounded-xl border overflow-hidden ${surfaceCls}`}>
      <div className="px-6 py-4 border-b border-slate-200/80 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#050505] flex items-center justify-center">
            <Package className="w-4 h-4 text-sky-600 dark:text-sky-400" />
          </div>
          <div>
            <h2 className="text-base font-semibold tracking-tight">
              Live Arch Paket- &amp; Kernel-Manager
            </h2>
            <p className={`text-xs ${mutedCls}`}>
              Echte pacman-Updates mit ZFS/Btrfs Pre-Snapshot, Kernel-Wechsel &amp; Initramfs-Rebuild
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!isLiveMode || busyAction !== null}
            onClick={() => void runAction('pre_snapshot', { action: 'pre_snapshot' })}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] hover:bg-slate-100 dark:hover:bg-white/[0.06] disabled:opacity-45 transition-colors"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
            {busyAction === 'pre_snapshot' ? 'Erstelle Snapshot…' : 'Pre-Snapshot'}
          </button>
          <button
            type="button"
            disabled={!isLiveMode || loading}
            onClick={() => void loadStatus()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] hover:bg-slate-100 dark:hover:bg-white/[0.06] disabled:opacity-45 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Prüfen
          </button>
        </div>
      </div>

      {!isLiveMode ? (
        <div className="p-6 text-sm text-slate-600 dark:text-slate-400 flex items-center gap-3">
          <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
          <span>
            Im Vorschau-Modus inaktiv. Verbinde das WebUI mit deinem Arch-Linux-Host, um echte
            <code className="mx-1 font-mono text-xs">checkupdates</code>-,{' '}
            <code className="mx-1 font-mono text-xs">pacman -Syu</code>- und{' '}
            <code className="mx-1 font-mono text-xs">mkinitcpio -P</code>-Aktionen auszuführen.
          </span>
        </div>
      ) : (
        <div className="p-6 space-y-5">
          {error && (
            <div className="p-3 rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
          {feedback && (
            <div className="p-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{feedback}</span>
            </div>
          )}

          {/* KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className={`p-3.5 rounded-lg border ${subtleBgCls}`}>
              <div className={`text-[11px] uppercase tracking-wider ${mutedCls}`}>Aktiver Kernel</div>
              <div className="mt-1 font-mono text-sm font-semibold tabular-nums truncate">
                {status?.runningKernel || '—'}
              </div>
            </div>
            <div className={`p-3.5 rounded-lg border ${subtleBgCls}`}>
              <div className={`text-[11px] uppercase tracking-wider ${mutedCls}`}>Ausstehende Updates</div>
              <div className="mt-1 font-mono text-sm font-semibold tabular-nums">
                {status ? status.pendingUpdates.length : '—'} Pakete
              </div>
            </div>
            <div className={`p-3.5 rounded-lg border ${subtleBgCls}`}>
              <div className={`text-[11px] uppercase tracking-wider ${mutedCls}`}>Snapshot-Schutz</div>
              <div className="mt-1 font-mono text-sm font-semibold truncate">
                {status?.snapshotBackend === 'none'
                  ? 'Nicht erkannt'
                  : status?.snapshotBackend || '—'}
              </div>
            </div>
            <div className={`p-3.5 rounded-lg border ${subtleBgCls}`}>
              <div className={`text-[11px] uppercase tracking-wider ${mutedCls}`}>Pacman-Cache</div>
              <div className="mt-1 font-mono text-sm font-semibold tabular-nums">
                {status?.cacheSizeText || '—'}
              </div>
            </div>
          </div>

          {/* Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-white/[0.08] pb-3">
            <div className="flex items-center gap-1.5">
              {(
                [
                  { id: 'updates', label: `Pakete (${status?.pendingUpdates.length ?? 0})`, icon: ArrowUpCircle },
                  { id: 'kernels', label: `Kernel (${installedCount})`, icon: Cpu },
                  { id: 'log', label: 'pacman.log', icon: ScrollText },
                ] as const
              ).map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveTab(id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                    activeTab === id
                      ? 'border-sky-500/60 bg-sky-500/10 text-sky-600 dark:text-sky-400'
                      : 'border-transparent hover:bg-slate-100 dark:hover:bg-white/[0.05] text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {label}
                </button>
              ))}
            </div>

            {activeTab === 'updates' && (
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={withSnapshot}
                    onChange={(e) => setWithSnapshot(e.target.checked)}
                    className="rounded border-slate-300 dark:border-white/20 accent-sky-500"
                  />
                  <span>Pre-Snapshot vor Upgrade</span>
                </label>
                <button
                  type="button"
                  disabled={busyAction !== null || !status?.pacmanAvailable}
                  onClick={() =>
                    void runAction('run_upgrade', { action: 'run_upgrade', withSnapshot })
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg bg-sky-600 hover:bg-sky-500 text-white disabled:opacity-45 transition-colors"
                >
                  <ArrowUpCircle className="w-3.5 h-3.5" />
                  {busyAction === 'run_upgrade' ? 'Upgrade läuft…' : 'pacman -Syu starten'}
                </button>
              </div>
            )}
          </div>

          {activeTab === 'updates' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Pakete filtern…"
                  className={`px-3 py-1.5 text-xs rounded-lg border outline-none w-full sm:w-64 ${inputCls}`}
                />
                <div className="flex items-center gap-2">
                  <span className={`text-xs ${mutedCls}`}>Versionen behalten:</span>
                  <select
                    value={cacheKeep}
                    onChange={(e) => setCacheKeep(Number(e.target.value))}
                    className={`px-2 py-1 text-xs rounded-lg border outline-none font-mono ${inputCls}`}
                  >
                    {[1, 2, 3, 4, 5].map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() =>
                      void runAction('clean_cache', { action: 'clean_cache', keep: cacheKeep })
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] hover:bg-slate-100 dark:hover:bg-white/[0.06] disabled:opacity-45"
                  >
                    <Trash2 className="w-3.5 h-3.5 text-amber-500" />
                    {busyAction === 'clean_cache' ? 'Bereinige…' : 'Cache leeren'}
                  </button>
                </div>
              </div>

              {filteredUpdates.length === 0 ? (
                <div className={`p-6 rounded-lg border text-center text-xs ${subtleBgCls} ${mutedCls}`}>
                  {loading
                    ? 'Lade Paketliste vom Arch-Host…'
                    : 'Keine ausstehenden Paket-Updates gefunden — System ist aktuell.'}
                </div>
              ) : (
                <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-white/[0.08]">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 dark:bg-[#050505] text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-white/[0.08]">
                      <tr>
                        <th className="py-2.5 px-4 font-medium">Paket</th>
                        <th className="py-2.5 px-4 font-medium">Installiert</th>
                        <th className="py-2.5 px-4 font-medium">Neue Version</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06] font-mono tabular-nums">
                      {filteredUpdates.map((u) => (
                        <tr key={u.pkg} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.03]">
                          <td className="py-2 px-4 font-medium text-slate-900 dark:text-slate-100">
                            {u.pkg}
                          </td>
                          <td className="py-2 px-4 text-slate-500 dark:text-slate-400">{u.current}</td>
                          <td className="py-2 px-4 text-sky-600 dark:text-sky-400">{u.next}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {activeTab === 'kernels' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 text-xs cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={withHeaders}
                    onChange={(e) => setWithHeaders(e.target.checked)}
                    className="rounded border-slate-300 dark:border-white/20 accent-sky-500"
                  />
                  <span>Kernel-Header (DKMS / ZFS) automatisch mitinstallieren</span>
                </label>
                <button
                  type="button"
                  disabled={busyAction !== null || !status?.mkinitcpioAvailable}
                  onClick={() => void runAction('rebuild_initramfs', { action: 'rebuild_initramfs' })}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] hover:bg-slate-100 dark:hover:bg-white/[0.06] disabled:opacity-45"
                >
                  <Wrench className="w-3.5 h-3.5 text-sky-500" />
                  {busyAction === 'rebuild_initramfs' ? 'Baue Initramfs…' : 'mkinitcpio -P'}
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {(status?.installedKernels || []).map((k) => (
                  <div
                    key={k.name}
                    className={`p-4 rounded-lg border flex flex-col justify-between gap-3 ${subtleBgCls}`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-sm font-semibold">{k.name}</span>
                          {k.active && (
                            <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                              Aktiv gebootet
                            </span>
                          )}
                        </div>
                        <div className={`mt-1 text-xs font-mono tabular-nums ${mutedCls}`}>
                          {k.installed ? `Version ${k.version}` : 'Nicht installiert'}
                          {k.installed && (k.headersInstalled ? ' · Header OK' : ' · Ohne Header')}
                        </div>
                      </div>
                      <HardDrive className={`w-4 h-4 shrink-0 ${k.installed ? 'text-sky-500' : mutedCls}`} />
                    </div>

                    <div className="flex items-center justify-end gap-2">
                      {!k.installed ? (
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() =>
                            void runAction(`install_${k.name}`, {
                              action: 'install_kernel',
                              kernel: k.name,
                              withHeaders,
                            })
                          }
                          className="px-3 py-1.5 text-xs font-medium rounded-lg bg-sky-600 hover:bg-sky-500 text-white disabled:opacity-45"
                        >
                          {busyAction === `install_${k.name}` ? 'Installiere…' : 'Installieren'}
                        </button>
                      ) : confirmRemoveKernel === k.name ? (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={busyAction !== null}
                            onClick={() =>
                              void runAction(`remove_${k.name}`, {
                                action: 'remove_kernel',
                                kernel: k.name,
                                confirmRemove: true,
                              })
                            }
                            className="px-2.5 py-1 text-xs font-medium rounded-lg bg-rose-600 hover:bg-rose-500 text-white"
                          >
                            Endgültig entfernen
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmRemoveKernel(null)}
                            className="px-2.5 py-1 text-xs rounded-lg border border-slate-300 dark:border-white/[0.15]"
                          >
                            Abbrechen
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={busyAction !== null || installedCount <= 1 || k.active}
                          onClick={() => setConfirmRemoveKernel(k.name)}
                          title={
                            k.active
                              ? 'Aktiv laufender Kernel kann nicht entfernt werden'
                              : installedCount <= 1
                                ? 'Letzter verbleibender Kernel ist geschützt'
                                : 'Kernel entfernen'
                          }
                          className="px-3 py-1.5 text-xs font-medium rounded-lg border border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 disabled:opacity-40"
                        >
                          Entfernen
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'log' && (
            <div className="rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-950 text-slate-200 p-4">
              <div className="flex items-center gap-2 text-xs text-slate-400 mb-2">
                <Terminal className="w-3.5 h-3.5" />
                <span>/var/log/pacman.log (letzte 25 Zeilen)</span>
              </div>
              <pre className="text-[11px] font-mono leading-relaxed overflow-x-auto whitespace-pre-wrap max-h-72 overflow-y-auto">
                {status?.pacmanLogTail || 'Keine Log-Einträge vorhanden.'}
              </pre>
            </div>
          )}

          {cmdOutput && (
            <div className="rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-950 text-slate-200 p-4">
              <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
                <span className="inline-flex items-center gap-1.5">
                  <Terminal className="w-3.5 h-3.5" /> Letzte Host-Ausgabe
                </span>
                <button
                  type="button"
                  onClick={() => setCmdOutput(null)}
                  className="text-slate-400 hover:text-white text-[11px]"
                >
                  Schließen
                </button>
              </div>
              <pre className="text-[11px] font-mono leading-relaxed overflow-x-auto whitespace-pre-wrap max-h-56 overflow-y-auto">
                {cmdOutput}
              </pre>
            </div>
          )}
        </div>
      )}
      </section>
    </div>
  );
};
