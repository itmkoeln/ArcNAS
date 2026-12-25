import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  FolderSync,
  HardDrive,
  KeyRound,
  Layers,
  Lock,
  RefreshCw,
} from 'lucide-react';
import {
  fetchLiveStorageSpecialStatus,
  runLiveStorageSpecialAction,
  type LiveConnectionMode,
  type LiveStorageSpecialStatusResponse,
} from '../../utils/liveHostClient';
import { DualViewStudioBanner, type DualViewMode } from '../DualViewStudioKit';

interface LiveStorageSpecialtiesPanelProps {
  connectionMode?: LiveConnectionMode;
  authToken?: string | null;
  theme?: 'dark' | 'light';
  initialSection?: 'mdadm' | 'mergerfs' | 'snapraid' | 'zfs-vdevs' | 'bitwarden';
  onRequireAuth?: () => void;
  initialViewMode?: DualViewMode;
}

function useResolvedDark(theme?: 'dark' | 'light'): boolean {
  const [domDark, setDomDark] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.documentElement.classList.contains('dark') : true
  );
  useEffect(() => {
    if (theme || typeof document === 'undefined') return;
    const sync = () => setDomDark(document.documentElement.classList.contains('dark'));
    sync();
    const obs = new MutationObserver(sync);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, [theme]);
  return theme ? theme === 'dark' : domDark;
}

export const LiveStorageSpecialtiesPanel: React.FC<LiveStorageSpecialtiesPanelProps> = ({
  connectionMode = 'preview',
  authToken = null,
  theme,
  initialSection = 'mdadm',
  onRequireAuth,
  initialViewMode = 'guided',
}) => {
  const [viewMode, setViewMode] = useState<DualViewMode>(initialViewMode);
  const isDark = useResolvedDark(theme);
  const isLive = connectionMode === 'live-host';
  const [section, setSection] = useState<'mdadm' | 'mergerfs' | 'snapraid' | 'zfs-vdevs' | 'bitwarden'>(initialSection);
  const [data, setData] = useState<LiveStorageSpecialStatusResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [commandOutput, setCommandOutput] = useState<string>('');

  // MergerFS form
  const [branches, setBranches] = useState('/mnt/disk1:/mnt/disk2');
  const [mountpoint, setMountpoint] = useState('/srv/mergerfs-pool');

  // ZFS Special VDEV form
  const [zfsPool, setZfsPool] = useState('');
  const [vdevRole, setVdevRole] = useState<'cache' | 'log' | 'spare'>('cache');
  const [vdevDevice, setVdevDevice] = useState('');

  const loadStatus = useCallback(async () => {
    if (!isLive) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetchLiveStorageSpecialStatus(authToken);
      setData(res);
      if (res.zfsPools.length > 0 && !zfsPool) setZfsPool(res.zfsPools[0].name);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg === 'AUTH_REQUIRED' && onRequireAuth) onRequireAuth();
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [isLive, authToken, zfsPool, onRequireAuth]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const runAction = async (payload: Record<string, unknown>) => {
    if (!isLive) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await runLiveStorageSpecialAction(authToken, payload);
      setData(res.status);
      setNotice(res.message);
      if (res.output) setCommandOutput(res.output);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg === 'AUTH_REQUIRED' && onRequireAuth) onRequireAuth();
      setError(msg);
    } finally {
      setBusy(false);
    }
  };

  const cardCls = isDark
    ? 'bg-[#0A0A0A] border border-white/[0.08] text-zinc-100'
    : 'bg-white border border-slate-200 text-slate-900 shadow-xs';
  const subCardCls = isDark
    ? 'bg-[#050505] border border-white/[0.07]'
    : 'bg-slate-50 border border-slate-200';
  const inputCls = isDark
    ? 'bg-black border border-white/[0.12] text-zinc-100 rounded px-2.5 py-1.5 text-xs font-mono focus:outline-none focus:border-sky-400'
    : 'bg-white border border-slate-300 text-slate-900 rounded px-2.5 py-1.5 text-xs font-mono focus:outline-none focus:border-sky-500';
  const mutedCls = isDark ? 'text-zinc-400' : 'text-slate-500';

  const studioBanner = (
    <DualViewStudioBanner
      title="Spezial-Storage Studio (mdadm · MergerFS · SnapRAID · ZFS VDEVs)"
      subtitle="Linux-Software-RAID, MergerFS-Branch-Pooling, SnapRAID-Parität, ZFS SLOG/L2ARC/Spare & Bitwarden CLI"
      versionTag="v3.11.0 Arktika Somaterio"
      mode={viewMode}
      onModeChange={setViewMode}
      kpis={[
        {
          label: 'Aktive Sektion',
          value: section.toUpperCase(),
          sublabel: isLive ? 'Live-Host' : 'Vorschau-Modus',
          tone: isLive ? 'ok' : 'default',
        },
        {
          label: 'ZFS-Pools',
          value: String(data?.zfsPools.length ?? 0),
          sublabel: zfsPool || 'VDEV-Ziel',
        },
        {
          label: 'MergerFS-Pfad',
          value: mountpoint,
          sublabel: 'Pfad-Allowlist aktiv',
        },
        {
          label: 'Root-Disk-Schutz',
          value: 'Aktiv',
          sublabel: 'Nur /srv & /mnt',
          tone: 'ok',
        },
      ]}
      templates={[
        {
          id: 'tpl-spec-mdadm',
          title: 'mdadm RAID-Status prüfen',
          actionLabel: 'RAID öffnen',
          description: 'Wechselt zum mdadm-Bereich für Array-Zustand und Resync-Überwachung.',
          onApply: () => {
            setSection('mdadm');
            setNotice('mdadm RAID-Ansicht aktiviert.');
          },
        },
        {
          id: 'tpl-spec-mergerfs',
          title: 'MergerFS + SnapRAID Medienpool',
          actionLabel: 'Flex-Pool laden',
          description: 'Konfiguriert Standard-Zweige /mnt/disk1:/mnt/disk2 auf /srv/mergerfs-pool.',
          onApply: () => {
            setSection('mergerfs');
            setBranches('/mnt/disk1:/mnt/disk2');
            setMountpoint('/srv/mergerfs-pool');
            setNotice('MergerFS-Standardvorlage übernommen.');
          },
        },
        {
          id: 'tpl-spec-vdev',
          title: 'ZFS L2ARC / SLOG VDEV-Plan',
          actionLabel: 'ZFS VDEVs öffnen',
          description: 'Wechselt in die ZFS Special VDEV Steuerung (Cache/Log/Spare).',
          onApply: () => {
            setSection('zfs-vdevs');
            setVdevRole('cache');
            setNotice('ZFS Special VDEV Ansicht (L2ARC Cache) gewählt.');
          },
        },
      ]}
      expertChecks={[
        {
          id: 'chk-spec-mdadm',
          title: 'Linux mdadm-Arrays & Sync-Status',
          command: 'cat /proc/mdstat && mdadm --detail --scan 2>/dev/null || true',
          description: 'Zeigt alle aktiven md-Arrays ohne degradierte Laufwerke.',
        },
        {
          id: 'chk-spec-snapraid',
          title: 'SnapRAID Parität & MergerFS Mounts prüfen',
          command: 'findmnt -t fuse.mergerfs 2>/dev/null || true && snapraid status 2>/dev/null | head -n 25 || true',
          description: 'Listet aktive MergerFS-Mounts und SnapRAID-Paritätsstatus.',
        },
        {
          id: 'chk-spec-vdevs',
          title: 'ZFS SLOG, L2ARC & Hot-Spares inspizieren',
          command: 'zpool status -P 2>/dev/null || echo "Kein ZFS-Pool aktiv"',
          description: 'Zeigt vollständige VDEV-Topologie inkl. Cache/Log/Spare-Geräten.',
        },
      ]}
      reportFilename={`arctisos-storage-specialties-${section}.txt`}
      buildReportText={() =>
        [
          `ArctisOS v3.11.0 (Arktika Somaterio) — Spezial-Storage Audit (${section})`,
          `Modus: ${isLive ? 'Live-Host' : 'Vorschau'}`,
          `MergerFS-Ziel: ${mountpoint} (${branches})`,
          `ZFS-VDEV-Rolle: ${vdevRole} (Pool: ${zfsPool || '—'})`,
        ].join('\n')
      }
      onNotify={(msg) => setNotice(msg)}
    />
  );

  if (!isLive) {
    return <section className={`${cardCls} rounded-lg p-5 space-y-4`}>{studioBanner}</section>;
  }

  const tabs: Array<{ id: typeof section; label: string; icon: React.ReactNode }> = [
    { id: 'mdadm', label: 'mdadm RAID', icon: <HardDrive className="w-3.5 h-3.5" /> },
    { id: 'mergerfs', label: 'MergerFS', icon: <Layers className="w-3.5 h-3.5" /> },
    { id: 'snapraid', label: 'SnapRAID', icon: <FolderSync className="w-3.5 h-3.5" /> },
    { id: 'zfs-vdevs', label: 'ZFS Special VDEVs', icon: <Database className="w-3.5 h-3.5" /> },
    { id: 'bitwarden', label: 'Bitwarden CLI', icon: <KeyRound className="w-3.5 h-3.5" /> },
  ];

  return (
    <section className={`${cardCls} rounded-lg p-5 space-y-5`}>
      {studioBanner}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] pb-3.5">
        <div>
          <h3 className="text-sm font-semibold tracking-tight">
            Live Storage-Spezialitäten (mdadm · MergerFS · SnapRAID · ZFS VDEVs · Bitwarden CLI)
          </h3>
          <p className={`text-xs mt-1 ${mutedCls}`}>
            Direkte Host-Steuerung mit Root-Disk-Schutz und Pfad-Einschränkung auf <span className="font-mono">/srv</span> & <span className="font-mono">/mnt</span>.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadStatus()}
          disabled={loading}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium ${
            isDark
              ? 'bg-white/[0.06] hover:bg-white/[0.12] text-zinc-100 border border-white/[0.1]'
              : 'bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300'
          }`}
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Neu einlesen
        </button>
      </header>

      <div className="flex flex-wrap gap-1.5">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSection(t.id)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium border transition-colors ${
              section === t.id
                ? 'bg-sky-500/15 text-sky-300 border-sky-500/40'
                : isDark
                ? 'bg-white/[0.03] text-zinc-300 border-white/[0.08] hover:bg-white/[0.07]'
                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="flex items-center gap-2 px-3 py-2 rounded border border-red-500/30 bg-red-500/10 text-xs text-red-400">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="flex items-center gap-2 px-3 py-2 rounded border border-emerald-500/30 bg-emerald-500/10 text-xs text-emerald-400">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* mdadm */}
      {section === 'mdadm' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className={`text-xs font-mono ${mutedCls}`}>
              mdadm: {data?.mdadmAvailable ? 'verfügbar' : 'nicht installiert'} · Arrays: {data?.mdArrays.length ?? 0}
            </span>
            <button
              type="button"
              disabled={busy || !data?.mdadmAvailable}
              onClick={() => void runAction({ action: 'mdadm_assemble' })}
              className="px-3 py-1.5 rounded text-xs font-medium bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/30 disabled:opacity-40"
            >
              mdadm --assemble --scan
            </button>
          </div>
          {!data || data.mdArrays.length === 0 ? (
            <div className={`${subCardCls} rounded p-4 text-xs ${mutedCls}`}>
              Keine aktiven Software-RAID-Arrays in <span className="font-mono">/proc/mdstat</span>.
            </div>
          ) : (
            <div className="space-y-2">
              {data.mdArrays.map((arr) => (
                <div key={arr.device} className={`${subCardCls} rounded p-3.5 flex flex-wrap items-center justify-between gap-3`}>
                  <div className="font-mono text-xs">
                    <span className="font-semibold">{arr.device}</span> · {arr.level} · Status: <span className="text-emerald-400">{arr.state}</span>
                    <div className={`text-[11px] mt-0.5 ${mutedCls}`}>{arr.members}</div>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void runAction({ action: 'mdadm_check', arrayName: arr.name })}
                    className="px-3 py-1 rounded text-xs font-medium bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/30"
                  >
                    Scrub / Check auslösen
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* MergerFS */}
      {section === 'mergerfs' && (
        <div className="space-y-4">
          <div className={`${subCardCls} rounded p-4 space-y-3`}>
            <div className="text-xs font-semibold">Neues MergerFS-Union-Mount einhängen</div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <label className="space-y-1 text-xs">
                <span className={mutedCls}>Quell-Pfade (Doppelpunkt-getrennt, /srv|/mnt)</span>
                <input value={branches} onChange={(e) => setBranches(e.target.value)} className={`w-full ${inputCls}`} />
              </label>
              <label className="space-y-1 text-xs">
                <span className={mutedCls}>Ziel-Mountpoint (/srv|/mnt)</span>
                <input value={mountpoint} onChange={(e) => setMountpoint(e.target.value)} className={`w-full ${inputCls}`} />
              </label>
            </div>
            <button
              type="button"
              disabled={busy || !data?.mergerfsAvailable}
              onClick={() => void runAction({ action: 'mount_mergerfs', branches, mountpoint })}
              className="px-3.5 py-1.5 rounded text-xs font-medium bg-sky-500 hover:bg-sky-400 text-black disabled:opacity-40"
            >
              MergerFS live mounten
            </button>
          </div>
          {!data || data.mergerfsMounts.length === 0 ? (
            <div className={`${subCardCls} rounded p-4 text-xs ${mutedCls}`}>
              Aktuell keine MergerFS-Mounts in <span className="font-mono">/proc/mounts</span> aktiv.
            </div>
          ) : (
            <div className="space-y-2">
              {data.mergerfsMounts.map((m) => (
                <div key={m.mountpoint} className={`${subCardCls} rounded p-3 flex flex-wrap items-center justify-between gap-2`}>
                  <div className="font-mono text-xs">
                    <div className="font-semibold">{m.mountpoint}</div>
                    <div className={`text-[11px] ${mutedCls}`}>{m.branches}</div>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void runAction({ action: 'umount_mergerfs', mountpoint: m.mountpoint })}
                    className="px-2.5 py-1 rounded text-xs bg-red-500/15 hover:bg-red-500/25 text-red-300 border border-red-500/30"
                  >
                    Aushängen
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SnapRAID */}
      {section === 'snapraid' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className={`text-xs font-mono ${mutedCls}`}>
              snapraid: {data?.snapraidAvailable ? 'installiert' : 'fehlt'} · /etc/snapraid.conf: {data?.snapraidConfExists ? 'vorhanden' : 'fehlt'}
            </span>
            <div className="flex flex-wrap gap-1.5">
              {(['status', 'diff', 'sync', 'scrub'] as const).map((sub) => (
                <button
                  key={sub}
                  type="button"
                  disabled={busy || !data?.snapraidAvailable || !data?.snapraidConfExists}
                  onClick={() => void runAction({ action: 'snapraid_run', subcommand: sub })}
                  className="px-3 py-1 rounded text-xs font-mono bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/30 disabled:opacity-40"
                >
                  snapraid {sub}
                </button>
              ))}
            </div>
          </div>
          <pre className={`rounded p-3 text-[11px] font-mono overflow-x-auto max-h-60 whitespace-pre-wrap ${isDark ? 'bg-black border border-white/[0.08]' : 'bg-slate-950 text-slate-100'}`}>
            {data?.snapraidSummary || 'Keine /etc/snapraid.conf auf dem Host konfiguriert.'}
          </pre>
        </div>
      )}

      {/* ZFS Special VDEVs */}
      {section === 'zfs-vdevs' && (
        <div className={`${subCardCls} rounded p-4 space-y-3`}>
          <div className="text-xs font-semibold">
            ZFS L2ARC (cache), SLOG (log) oder Hot-Spare (spare) live hinzufügen
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <label className="space-y-1 text-xs">
              <span className={mutedCls}>ZFS Pool</span>
              <select value={zfsPool} onChange={(e) => setZfsPool(e.target.value)} className={`w-full ${inputCls}`}>
                <option value="">Pool wählen…</option>
                {(data?.zfsPools || []).map((p) => (
                  <option key={p.name} value={p.name}>
                    {p.name} ({p.health} · {p.size})
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1 text-xs">
              <span className={mutedCls}>VDEV-Rolle</span>
              <select
                value={vdevRole}
                onChange={(e) => setVdevRole(e.target.value as 'cache' | 'log' | 'spare')}
                className={`w-full ${inputCls}`}
              >
                <option value="cache">cache (L2ARC)</option>
                <option value="log">log (SLOG)</option>
                <option value="spare">spare (Hot-Spare)</option>
              </select>
            </label>
            <label className="space-y-1 text-xs">
              <span className={mutedCls}>Ziel-Device (/dev/nvme… oder /dev/sd…)</span>
              <input
                value={vdevDevice}
                onChange={(e) => setVdevDevice(e.target.value)}
                placeholder="/dev/nvme1n1"
                className={`w-full ${inputCls}`}
              />
            </label>
          </div>
          <p className={`text-[11px] ${mutedCls}`}>
            Root- und OS-Disks werden serverseitig automatisch blockiert.
          </p>
          <button
            type="button"
            disabled={busy || !data?.zpoolAvailable || !zfsPool || !vdevDevice}
            onClick={() => void runAction({ action: 'zfs_add_special_vdev', pool: zfsPool, role: vdevRole, device: vdevDevice })}
            className="px-3.5 py-1.5 rounded text-xs font-medium bg-sky-500 hover:bg-sky-400 text-black disabled:opacity-40"
          >
            VDEV per zpool add hinzufügen
          </button>
        </div>
      )}

      {/* Bitwarden CLI */}
      {section === 'bitwarden' && (
        <div className={`${subCardCls} rounded p-4 space-y-3`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-semibold">Bitwarden CLI Vault-Status (bw)</div>
              <div className={`text-[11px] font-mono ${mutedCls}`}>
                CLI: {data?.bwAvailable ? 'installiert' : 'nicht installiert (pacman -S bitwarden-cli)'}
              </div>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={busy || !data?.bwAvailable}
                onClick={() => void runAction({ action: 'bw_sync' })}
                className="px-3 py-1.5 rounded text-xs font-medium bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/30 disabled:opacity-40"
              >
                bw sync
              </button>
              <button
                type="button"
                disabled={busy || !data?.bwAvailable}
                onClick={() => void runAction({ action: 'bw_lock' })}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded text-xs font-medium bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 disabled:opacity-40"
              >
                <Lock className="w-3 h-3" />
                bw lock
              </button>
            </div>
          </div>
          <pre className={`rounded p-3 text-[11px] font-mono overflow-x-auto ${isDark ? 'bg-black border border-white/[0.08]' : 'bg-slate-950 text-slate-100'}`}>
            {data?.bwStatus || 'Kein Bitwarden-CLI-Status verfügbar.'}
          </pre>
        </div>
      )}

      {commandOutput && (
        <pre className={`rounded p-3 text-[11px] font-mono overflow-x-auto max-h-56 whitespace-pre-wrap ${isDark ? 'bg-black border border-white/[0.08] text-zinc-200' : 'bg-slate-950 text-slate-100'}`}>
          {commandOutput}
        </pre>
      )}
    </section>
  );
};
