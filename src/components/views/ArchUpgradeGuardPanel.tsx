import React, { useCallback, useEffect, useState } from 'react';
import { LiveHostPendingCard, useLiveDataState } from '../LiveHostPendingCard';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Cpu,
  HardDrive,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  ArchGuardStatusResponse,
  LiveConnectionMode,
  fetchLiveArchGuardStatus,
  runLiveArchGuardAction,
} from '../../utils/liveHostClient';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface ArchUpgradeGuardPanelProps {
  connectionMode?: LiveConnectionMode;
  adminToken?: string | null;
  onRequireAuth?: () => void;
  onNotify: (msg: string) => void;
  initialViewMode?: DualViewMode;
}

const PREVIEW_ARCH_GUARD: ArchGuardStatusResponse = {
  ok: true,
  checkedAt: new Date().toISOString(),
  pacmanInstalled: true,
  runningKernel: '6.12.4-arch1-1',
  installedKernelPkg: 'linux 6.12.4.arch1-1',
  installedLtsPkg: 'linux-lts 6.6.65-1',
  zfsPkg: 'zfs-dkms 2.2.7-1',
  zfsVersion: 'zfs-2.2.7-1',
  dkmsEntries: [
    'zfs/2.2.7, 6.12.4-arch1-1, x86_64: installed',
    'zfs/2.2.7, 6.6.65-1-lts, x86_64: installed',
  ],
  pendingUpdates: [
    { name: 'linux', current: '6.12.4.arch1-1', next: '6.12.7.arch1-1' },
    { name: 'linux-headers', current: '6.12.4.arch1-1', next: '6.12.7.arch1-1' },
    { name: 'samba', current: '4.21.1-1', next: '4.21.2-1' },
    { name: 'docker', current: '1:27.3.1-1', next: '1:27.4.0-1' },
  ],
  kernelUpdatePending: true,
  zfsUpdatePending: false,
  rebootRequired: false,
  cacheSizeMb: 1840,
  orphanPackages: ['python-legacy-cgi', 'lib32-old-compat'],
  hookInstalled: true,
  rootDataset: 'zroot/ROOT/arch',
  zfsRiskLevel: 'warn',
  zfsRiskReason:
    'Kernel-Update steht an, während zfs-dkms unverändert bleibt — Vorab-Boot-Snapshot aktiv und DKMS-Build im Blick behalten.',
  recentSnapshots: [
    { name: 'zroot/ROOT/arch@pre-upgrade-20261218-221000', creation: '18.12.2026 22:10', used: '48M' },
    { name: 'zroot/ROOT/arch@pre-upgrade-20261211-193000', creation: '11.12.2026 19:30', used: '112M' },
  ],
};

export const ArchUpgradeGuardPanel: React.FC<ArchUpgradeGuardPanelProps> = ({
  connectionMode = 'preview',
  adminToken = null,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const isLive = connectionMode === 'live-host';
  const [dualViewMode, setDualViewMode] = useState<DualViewMode>(initialViewMode);
  const [data, setData] = useLiveDataState<ArchGuardStatusResponse>(isLive, PREVIEW_ARCH_GUARD);
  const [loading, setLoading] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [keepVersions, setKeepVersions] = useState<number>(2);

  const refresh = useCallback(async () => {
    if (!isLive || !adminToken) return;
    setLoading(true);
    try {
      const res = await fetchLiveArchGuardStatus(adminToken);
      setData(res);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Arch-Upgrade-Wächter konnte nicht geladen werden.');
    } finally {
      setLoading(false);
    }
  }, [adminToken, isLive, onNotify]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const execAction = async (
    action: string,
    payload: Record<string, unknown>,
    previewPatch: (prev: ArchGuardStatusResponse) => ArchGuardStatusResponse,
    previewMsg: string
  ) => {
    if (isLive && !adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusyAction(action);
    try {
      if (isLive && adminToken) {
        const res = await runLiveArchGuardAction(adminToken, { action, ...payload });
        setData(res.status);
        onNotify(res.message);
      } else {
        setData((prev) => previewPatch(prev));
        onNotify(previewMsg);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Aktion fehlgeschlagen.');
    } finally {
      setBusyAction(null);
    }
  };

  if (!data) {
    return (
      <LiveHostPendingCard
        loading={loading}
        needsAuth={isLive && !adminToken}
        onRequireAuth={onRequireAuth}
        onRetry={() => void refresh()}
      />
    );
  }

  return (
    <div className="space-y-4">
      <DualViewStudioBanner
        title="Arch-Update-Schutzschild & Initramfs-Autofix"
        subtitle="Vorab-ZFS-Boot-Snapshots, DKMS-Kompatibilitätsprüfung und Pacman-Cache-Hygiene im Dual-View-Studio."
        mode={dualViewMode}
        onModeChange={setDualViewMode}
        onNotify={onNotify}
        reportFilename="arctisos-arch-upgrade-guard-v3.4.0.txt"
        buildReportText={() =>
          [
            'ArctisOS NAS v3.4.0 (Frosta Cinklo) — Arch-Update-Schutzschild Audit',
            `Aktiver Kernel: ${data.runningKernel}`,
            `Installiertes Kernel-Paket: ${data.installedKernelPkg}`,
            `ZFS-DKMS: ${data.zfsPkg || 'nicht installiert'} · Risiko: ${data.zfsRiskLevel}`,
            `Ausstehende Pakete: ${data.pendingUpdates.length} · Verwaiste Pakete: ${data.orphanPackages.length}`,
            `Pacman-Cache: ${data.cacheSizeMb} MB · Pre-Upgrade Hook: ${data.hookInstalled ? 'aktiv' : 'inaktiv'}`,
            `Letzte Boot-Snapshots: ${data.recentSnapshots.map((s) => s.name).join(', ') || 'keine'}`,
          ].join('\n')
        }
        kpis={[
          {
            label: 'Laufender Kernel',
            value: data.runningKernel,
            sublabel: data.rebootRequired ? 'Neustart vorgemerkt' : 'Synchron',
            tone: data.rebootRequired ? 'warn' : 'ok',
          },
          {
            label: 'Ausstehende Updates',
            value: `${data.pendingUpdates.length}`,
            sublabel: data.kernelUpdatePending ? 'Inkl. Kernel-Update' : 'Nur Userland',
            tone: data.kernelUpdatePending ? 'warn' : 'default',
          },
          {
            label: 'ZFS-DKMS Risiko',
            value: data.zfsRiskLevel.toUpperCase(),
            sublabel: data.hookInstalled ? 'Pre-Hook aktiv' : 'Pre-Hook inaktiv',
            tone: data.zfsRiskLevel === 'safe' ? 'ok' : data.zfsRiskLevel === 'warn' ? 'warn' : 'crit',
          },
          {
            label: 'Pacman-Cache',
            value: `${data.cacheSizeMb} MB`,
            sublabel: `${data.orphanPackages.length} verwaiste Pakete`,
          },
        ]}
        templates={[
          {
            id: 'shield-dkms-check',
            title: 'DKMS- & Kernel-Vorprüfung',
            description: 'Prüft laufenden Kernel gegen zfs-dkms und ausstehende Kernel-Pakete vor pacman -Syu.',
            actionLabel: 'Vorprüfung starten',
            onApply: () =>
              void execAction(
                'check_dkms',
                {},
                (prev) => ({ ...prev, checkedAt: new Date().toISOString() }),
                'DKMS- & ZFS-Kompatibilitätsprüfung abgeschlossen.'
              ),
          },
          {
            id: 'shield-pre-snap',
            title: 'Pre-Update Boot-Snapshot',
            description: 'Legt sofort einen benannten Root-Snapshot an, um bei Update-Problemen zurückzurollen.',
            actionLabel: 'Snapshot sichern',
            onApply: () =>
              void execAction(
                'create_snapshot',
                {},
                (prev) => ({
                  ...prev,
                  recentSnapshots: [
                    {
                      name: `${prev.rootDataset || 'zroot/ROOT/arch'}@pre-upgrade-${new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)}`,
                      creation: new Date().toLocaleString('de-DE'),
                      used: '0B',
                    },
                    ...prev.recentSnapshots,
                  ],
                }),
                'Pre-Update Boot-Snapshot angelegt.'
              ),
          },
          {
            id: 'shield-paccache',
            title: 'Pacman-Cache schlank halten',
            description: `Behält die letzten ${keepVersions} Paketversionen im Cache und gibt /var/cache/pacman frei.`,
            actionLabel: `Cache kürzen (-rk${keepVersions})`,
            onApply: () =>
              void execAction(
                'prune_cache',
                { keepVersions },
                (prev) => ({ ...prev, cacheSizeMb: Math.max(240, Math.round(prev.cacheSizeMb * 0.45)) }),
                `Pacman-Cache auf ${keepVersions} Generationen reduziert.`
              ),
          },
        ]}
        expertChecks={[
          {
            id: 'arch-checkupdates',
            title: 'Ausstehende Arch-Pakete sicher auflisten',
            description: 'Prüft verfügbare Updates ohne die lokale Sync-DB vorzeitig zu verändern.',
            command: 'checkupdates || pacman -Qu',
          },
          {
            id: 'arch-dkms-status',
            title: 'ZFS- & Treiber-DKMS-Status prüfen',
            description: 'Stellt sicher, dass für jeden installierten Kernel gültige DKMS-Module vorliegen.',
            command: 'dkms status && uname -r',
          },
          {
            id: 'arch-grub-slot42',
            title: 'Boot-Slot-42 & Initramfs-Bestand prüfen',
            description: 'Kontrolliert /boot-Kapazität und gespeicherte Failback-Kernel-Images.',
            command: 'df -h /boot && ls -lh /boot/initramfs-*.img',
          },
          {
            id: 'arch-paccache',
            title: 'Pacman-Cache bereinigen (Dry-Run)',
            description: 'Zeigt freigebbaren Speicherplatz durch alte Paketarchive an.',
            command: `paccache -dk${keepVersions}`,
          },
        ]}
      />

      <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.1] rounded-xl p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white inline-flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              Arch-Upgrade-Wächter &amp; ZFS-DKMS-Vorprüfung
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Prüft Kernel- &amp; ZFS-DKMS-Kompatibilität vor Pacman-Upgrades, sichert automatische ZFS-Boot-Snapshots per Hook und hält den Paketcache schlank.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                void execAction(
                  'check_dkms',
                  {},
                  (prev) => ({ ...prev, checkedAt: new Date().toISOString() }),
                  'DKMS- & ZFS-Kompatibilitätsprüfung abgeschlossen.'
                )
              }
              disabled={busyAction === 'check_dkms' || loading}
              className="px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.05] inline-flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading || busyAction === 'check_dkms' ? 'animate-spin' : ''}`} />
              Vorprüfung aktualisieren
            </button>
          </div>
        </div>

        <div
          className={`mt-4 p-3.5 rounded-lg border flex items-start gap-3 text-xs ${
            data.zfsRiskLevel === 'critical'
              ? 'border-rose-300 dark:border-rose-500/40 bg-rose-50/70 dark:bg-rose-500/10 text-rose-800 dark:text-rose-200'
              : data.zfsRiskLevel === 'warn'
              ? 'border-amber-300 dark:border-amber-500/40 bg-amber-50/70 dark:bg-amber-500/10 text-amber-800 dark:text-amber-200'
              : 'border-emerald-300 dark:border-emerald-500/40 bg-emerald-50/70 dark:bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
          }`}
        >
          {data.zfsRiskLevel === 'safe' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          ) : data.zfsRiskLevel === 'critical' ? (
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <div>
            <div className="font-semibold">
              {data.zfsRiskLevel === 'safe'
                ? 'Upgrade-Pfad unbedenklich'
                : data.zfsRiskLevel === 'critical'
                ? 'Kritischer DKMS-Zustand erkannt'
                : 'Hinweis vor dem nächsten Kernel-Upgrade'}
            </div>
            <p className="mt-0.5 opacity-90">{data.zfsRiskReason}</p>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/60 dark:bg-[#111111]">
            <div className="text-[11px] text-slate-500">Laufender Kernel</div>
            <div className="mt-1 font-mono font-semibold text-slate-900 dark:text-white truncate">
              {data.runningKernel}
            </div>
            <div className="mt-0.5 text-[11px] font-mono text-slate-500 truncate">
              Paket: {data.installedKernelPkg}
            </div>
          </div>
          <div className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/60 dark:bg-[#111111]">
            <div className="text-[11px] text-slate-500">OpenZFS / DKMS</div>
            <div className="mt-1 font-mono font-semibold text-slate-900 dark:text-white truncate">
              {data.zfsPkg}
            </div>
            <div className="mt-0.5 text-[11px] font-mono text-slate-500">
              {data.dkmsEntries.length} DKMS-Einträge · {data.zfsVersion}
            </div>
          </div>
          <div className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/60 dark:bg-[#111111]">
            <div className="text-[11px] text-slate-500">Pre-Snapshot Pacman-Hook</div>
            <div
              className={`mt-1 font-mono font-semibold ${
                data.hookInstalled
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-amber-600 dark:text-amber-400'
              }`}
            >
              {data.hookInstalled ? 'Aktiviert' : 'Nicht installiert'}
            </div>
            <div className="mt-0.5 text-[11px] font-mono text-slate-500 truncate">
              Ziel: {data.rootDataset || 'Kein ZFS-Root'}
            </div>
          </div>
          <div className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/60 dark:bg-[#111111]">
            <div className="text-[11px] text-slate-500">Pacman-Cache &amp; Waisen</div>
            <div className="mt-1 font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
              {data.cacheSizeMb} MB
            </div>
            <div className="mt-0.5 text-[11px] font-mono text-slate-500 tabular-nums">
              {data.orphanPackages.length} verwaiste Pakete · {data.pendingUpdates.length} Updates
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.1] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white inline-flex items-center gap-2">
              <Camera className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              Automatischer Boot-Snapshot &amp; Cache-Pflege
            </h3>
            <span className="text-[11px] font-mono text-slate-500">
              {data.rootDataset || 'zroot'}
            </span>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() =>
                void execAction(
                  data.hookInstalled ? 'remove_hook' : 'install_hook',
                  { rootDataset: data.rootDataset || 'zroot/ROOT/arch' },
                  (prev) => ({ ...prev, hookInstalled: !prev.hookInstalled }),
                  data.hookInstalled
                    ? 'Pacman Pre-Upgrade-Hook entfernt.'
                    : 'Pacman Pre-Upgrade-Hook installiert.'
                )
              }
              disabled={busyAction === 'install_hook' || busyAction === 'remove_hook'}
              className={`px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                data.hookInstalled
                  ? 'border border-slate-300 dark:border-white/[0.15] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]'
                  : 'bg-[#0067C0] hover:bg-[#0057a3] text-white'
              }`}
            >
              {data.hookInstalled ? 'Pre-Upgrade-Hook deaktivieren' : 'Pacman Pre-Upgrade-Hook aktivieren'}
            </button>

            <button
              type="button"
              onClick={() =>
                void execAction(
                  'create_pre_snapshot',
                  { rootDataset: data.rootDataset || 'zroot/ROOT/arch' },
                  (prev) => ({
                    ...prev,
                    recentSnapshots: [
                      {
                        name: `${prev.rootDataset || 'zroot/ROOT/arch'}@pre-upgrade-${new Date()
                          .toISOString()
                          .replace(/[-:T]/g, '')
                          .slice(0, 14)}`,
                        creation: 'Gerade eben',
                        used: '0B',
                      },
                      ...prev.recentSnapshots,
                    ],
                  }),
                  'ZFS Vorab-Snapshot jetzt erstellt.'
                )
              }
              disabled={busyAction === 'create_pre_snapshot'}
              className="px-3 py-2 rounded-lg text-xs font-medium border border-emerald-300 dark:border-emerald-500/35 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-500/10"
            >
              Vorab-Snapshot jetzt erstellen
            </button>
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
              <HardDrive className="w-3.5 h-3.5 text-slate-400" />
              <span>Pacman-Cache bereinigen (Versionen behalten):</span>
              <select
                value={keepVersions}
                onChange={(e) => setKeepVersions(Number(e.target.value))}
                className="px-2 py-1 rounded-md border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#141414] font-mono text-xs"
              >
                <option value={1}>1</option>
                <option value={2}>2 (Empfohlen)</option>
                <option value={3}>3</option>
              </select>
            </div>
            <button
              type="button"
              onClick={() =>
                void execAction(
                  'clean_cache',
                  { keepVersions },
                  (prev) => ({ ...prev, cacheSizeMb: Math.max(180, Math.round(prev.cacheSizeMb * 0.35)) }),
                  `Pacman-Cache mit paccache -rk${keepVersions} bereinigt.`
                )
              }
              disabled={busyAction === 'clean_cache'}
              className="px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/[0.12] hover:bg-slate-50 dark:hover:bg-white/[0.06] inline-flex items-center gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" />
              paccache ausführen
            </button>
          </div>

          <div className="pt-2">
            <div className="text-[11px] font-mono uppercase tracking-wider text-slate-500 mb-2">
              Letzte Pre-Upgrade-Snapshots
            </div>
            {data.recentSnapshots.length === 0 ? (
              <p className="text-xs text-slate-500">Noch keine @pre-upgrade-Snapshots vorhanden.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-white/[0.06] text-xs font-mono">
                {data.recentSnapshots.map((s) => (
                  <div key={s.name} className="py-1.5 flex items-center justify-between gap-2">
                    <span className="text-slate-800 dark:text-slate-200 truncate">{s.name}</span>
                    <span className="text-slate-500 shrink-0 tabular-nums">
                      {s.creation} · {s.used}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.1] rounded-xl p-5 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white inline-flex items-center gap-2">
            <Cpu className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
            DKMS-Modulstatus &amp; ausstehende Kernel-/System-Updates
          </h3>

          <div>
            <div className="text-[11px] font-mono uppercase tracking-wider text-slate-500 mb-1.5">
              Installierte DKMS-Module
            </div>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#111111] border border-slate-200 dark:border-white/[0.08] font-mono text-[11px] text-slate-700 dark:text-slate-300 space-y-1">
              {data.dkmsEntries.length === 0 ? (
                <div className="text-slate-500">Keine DKMS-Einträge gefunden.</div>
              ) : (
                data.dkmsEntries.map((line, i) => <div key={i}>{line}</div>)
              )}
            </div>
          </div>

          <div>
            <div className="text-[11px] font-mono uppercase tracking-wider text-slate-500 mb-1.5">
              Ausstehende Pakete ({data.pendingUpdates.length})
            </div>
            {data.pendingUpdates.length === 0 ? (
              <p className="text-xs text-emerald-600 dark:text-emerald-400">
                System ist auf dem neuesten Arch-Linux-Stand.
              </p>
            ) : (
              <div className="max-h-44 overflow-y-auto divide-y divide-slate-100 dark:divide-white/[0.06] text-xs font-mono">
                {data.pendingUpdates.slice(0, 15).map((u) => (
                  <div key={u.name} className="py-1.5 flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">{u.name}</span>
                    <span className="text-slate-500 tabular-nums">
                      {u.current} → <span className="text-[#0067C0] dark:text-[#4CC2FF]">{u.next}</span>
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
