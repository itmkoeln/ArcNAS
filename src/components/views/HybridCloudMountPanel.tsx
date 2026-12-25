import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Cloud,
  FolderSymlink,
  HardDrive,
  Play,
  Plus,
  RefreshCw,
  Square,
  Trash2,
  CheckCircle2,
} from 'lucide-react';
import {
  HybridCloudMountStatus,
  HybridCloudProvider,
} from '../../types/nas';
import {
  fetchLiveHybridMountStatus,
  LiveConnectionMode,
  runLiveHybridMountAction,
} from '../../utils/liveHostClient';
import { DsmQnapWizard, WizardSummaryGrid } from '../DsmQnapWizard';
import { DualViewMode, DualViewStudioBanner } from '../DualViewStudioKit';

interface HybridCloudMountPanelProps {
  token: string | null;
  connectionMode?: LiveConnectionMode;
  onNotify: (msg: string) => void;
  onRequireAuth?: () => void;
  initialViewMode?: DualViewMode;
}

const PROVIDERS: Array<{ id: HybridCloudProvider; label: string; example: string; desc: string }> = [
  { id: 'hetzner-storagebox', label: 'Hetzner Storage Box', example: 'hetzner-sb:/backup', desc: 'SFTP / WebDAV / SMB direkt aus dem Rechenzentrum' },
  { id: 's3', label: 'S3 Object Storage (AWS / Wasabi / RustFS)', example: 's3-prod:firmendaten', desc: 'Hochskalierbarer Bucket als lokaler Ordner' },
  { id: 'backblaze-b2', label: 'Backblaze B2 Cloud', example: 'b2-archiv:media-cold', desc: 'Günstiger Langzeitspeicher mit lokalem SSD-Lesecache' },
  { id: 'sftp', label: 'SFTP / SSH-Server', example: 'remote-sftp:/srv/share', desc: 'Verschlüsselte Verbindung zu entfernten Linux-Servern' },
  { id: 'webdav', label: 'WebDAV / Nextcloud / OwnCloud', example: 'nextcloud:/Projekte', desc: 'Team-Ordner direkt als SMB-Freigabe im LAN' },
  { id: 'smb', label: 'Entferntes NAS (SMB)', example: 'branch-nas:Austausch', desc: 'Außenstellen-Freigabe über VPN/ZeroTier einbinden' },
];

export const HybridCloudMountPanel: React.FC<HybridCloudMountPanelProps> = ({
  token,
  connectionMode = 'preview',
  onNotify,
  onRequireAuth,
  initialViewMode = 'guided',
}) => {
  const [studioMode, setStudioMode] = useState<DualViewMode>(initialViewMode);
  const [status, setStatus] = useState<HybridCloudMountStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 4-Step HybridMount Wizard
  const [showWizard, setShowWizard] = useState(false);
  const [wizStep, setWizStep] = useState(0);
  const [wProvider, setWProvider] = useState<HybridCloudProvider>('hetzner-storagebox');
  const [wName, setWName] = useState('Hetzner Archiv-Gateway');
  const [wSlug, setWSlug] = useState('hetzner-archiv');
  const [wRemoteSpec, setWRemoteSpec] = useState('hetzner-sb:/archiv');
  const [wCacheMode, setWCacheMode] = useState<'writes' | 'full' | 'minimal'>('full');
  const [wCacheSizeGb, setWCacheSizeGb] = useState(50);
  const [wCacheAgeHours, setWCacheAgeHours] = useState(24);
  const [wExportSmb, setWExportSmb] = useState(true);
  const [wExportNfs, setWExportNfs] = useState(false);
  const [wReadOnly, setWReadOnly] = useState(false);

  const loadStatus = useCallback(async () => {
    if (connectionMode !== 'live-host') return;
    setLoading(true);
    setError(null);
    try {
      const data = await fetchLiveHybridMountStatus(token);
      setStatus(data);
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
      } else {
        setError(err instanceof Error ? err.message : 'Hybrid-Cloud-Mount-Status konnte nicht geladen werden.');
      }
    } finally {
      setLoading(false);
    }
  }, [connectionMode, token, onRequireAuth]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const runAction = async (payload: Record<string, unknown>, fallbackMsg: string) => {
    if (connectionMode !== 'live-host') {
      onNotify(`${fallbackMsg} (Vorschau-Modus)`);
      return true;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await runLiveHybridMountAction(token, payload);
      await loadStatus();
      onNotify(res.message || fallbackMsg);
      return true;
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        onRequireAuth?.();
      } else {
        setError(err instanceof Error ? err.message : 'Hybrid-Mount-Aktion fehlgeschlagen.');
      }
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleCreate = async () => {
    const ok = await runAction(
      {
        action: 'create-mount',
        name: wName,
        slug: wSlug,
        provider: wProvider,
        remoteSpec: wRemoteSpec,
        cacheMode: wCacheMode,
        cacheMaxSizeGb: wCacheSizeGb,
        cacheMaxAgeHours: wCacheAgeHours,
        exportSmb: wExportSmb,
        exportNfs: wExportNfs,
        readOnly: wReadOnly,
      },
      `Hybrid-Cloud-Mount „${wName}“ erstellt.`
    );
    if (ok) {
      setShowWizard(false);
      setWizStep(0);
    }
  };

  const mounts = status?.mounts || [];
  const activeCount = mounts.filter((m) => m.mounted).length;

  return (
    <div className="space-y-5">
      <DualViewStudioBanner
        title="Hybrid-Cloud-Mount & SSD-Cache-Studio"
        subtitle="Bindet Hetzner Storage Box, S3, Backblaze B2 & WebDAV mit lokalem VFS-SSD-Cache als SMB3-/NFSv4-Freigabe ein."
        versionTag="v3.9.0 Glacia Pandiono"
        mode={studioMode}
        onModeChange={setStudioMode}
        kpis={[
          {
            label: 'Cloud-Gateways',
            value: `${activeCount}/${mounts.length}`,
            sublabel: status?.mountBaseDir || '/mnt/cloud-mounts',
            tone: activeCount > 0 ? 'ok' : 'default',
          },
          {
            label: 'rclone-Remotes',
            value: String((status?.rcloneRemotes || []).length),
            sublabel: status?.tools.rclone ? 'rclone bereit' : 'VFS-Stack',
          },
          {
            label: 'VFS-Cache-Profil',
            value: `${wCacheMode.toUpperCase()} · ${wCacheSizeGb} GB`,
            sublabel: `Haltedauer ${wCacheAgeHours} Std.`,
          },
          {
            label: 'LAN-Protokolle',
            value: `${wExportSmb ? 'SMB3' : '—'} / ${wExportNfs ? 'NFSv4' : '—'}`,
            sublabel: wReadOnly ? 'Read-Only Schutz' : 'Lesen & Schreiben',
            tone: wReadOnly ? 'ok' : 'default',
          },
        ]}
        templates={[
          {
            id: 'hcm-hetzner-smb',
            title: 'Hetzner Storage Box (Full SSD-Cache)',
            description: 'Öffnet den Assistenten mit 50 GB VFS-Full-Cache und SMB3-Export für LAN-Clients.',
            actionLabel: 'Hetzner-Profil',
            onApply: () => {
              setWProvider('hetzner-storagebox');
              setWName('Hetzner Archiv-Gateway');
              setWSlug('hetzner-archiv');
              setWRemoteSpec('hetzner-sb:/archiv');
              setWCacheMode('full');
              setWCacheSizeGb(50);
              setWExportSmb(true);
              setWReadOnly(false);
              setWizStep(0);
              setShowWizard(true);
            },
          },
          {
            id: 'hcm-s3-ro',
            title: 'S3 Compliance-Archiv (Read-Only)',
            description: 'Bindet einen S3-/Backblaze-Bucket schreibgeschützt mit 20 GB Lesecache ein.',
            actionLabel: 'S3 Read-Only',
            onApply: () => {
              setWProvider('s3');
              setWName('S3 Compliance-Archiv');
              setWSlug('s3-compliance');
              setWRemoteSpec('s3-prod:firmendaten');
              setWCacheMode('minimal');
              setWCacheSizeGb(20);
              setWExportSmb(true);
              setWReadOnly(true);
              setWizStep(0);
              setShowWizard(true);
            },
          },
          {
            id: 'hcm-webdav-team',
            title: 'WebDAV / Nextcloud Team-Gateway',
            description: 'Stellt einen Nextcloud-Ordner als schnellen SMB3-Ordner im lokalen Netzwerk bereit.',
            actionLabel: 'WebDAV-Profil',
            onApply: () => {
              setWProvider('webdav');
              setWName('Nextcloud Team-Drive');
              setWSlug('nextcloud-team');
              setWRemoteSpec('nextcloud:/Projekte');
              setWCacheMode('writes');
              setWCacheSizeGb(30);
              setWExportSmb(true);
              setWReadOnly(false);
              setWizStep(0);
              setShowWizard(true);
            },
          },
        ]}
        expertChecks={[
          {
            id: 'hcm-rclone-fuse',
            title: 'rclone-Remotes & FUSE3-Verfügbarkeit prüfen',
            description: 'Listet konfigurierte rclone-Profile und prüft die FUSE3-Kernel-Unterstützung.',
            command: 'rclone listremotes && fusermount3 --version',
          },
          {
            id: 'hcm-active-mounts',
            title: 'Aktive FUSE-Cloud-Mounts im System anzeigen',
            description: 'Verifiziert eingehängte Cloud-Gateways unter /mnt/cloud-mounts.',
            command: "mount | grep -E 'fuse\\.rclone|/mnt/cloud-mounts'",
          },
          {
            id: 'hcm-systemd-units',
            title: 'Hybrid-Cloud systemd-Units überwachen',
            description: 'Prüft Laufzeit- und Restart-Status aller arctis-cloud-mount@ Services.',
            command: "systemctl list-units 'arctis-cloud-mount@*' --no-pager",
          },
        ]}
        reportFilename="arctis-hybrid-cloud-mount-audit.txt"
        buildReportText={() =>
          [
            'ArctisOS NAS v3.9.0 (Glacia Pandiono) — Hybrid-Cloud-Mount-Gateway Prüfbericht',
            `Aktive Gateways: ${activeCount}/${mounts.length} · Erkannte rclone-Remotes: ${(status?.rcloneRemotes || []).length}`,
            `Basisverzeichnis: ${status?.mountBaseDir || '/mnt/cloud-mounts'}`,
            ...mounts.map(
              (m) =>
                `- ${m.name} (${m.provider}) | ${m.remoteSpec} -> ${m.mountPoint} | Mounted=${m.mounted} | Cache=${m.cacheMode} (${m.cacheMaxSizeGb} GB)`
            ),
          ].join('\n')
        }
        onNotify={onNotify}
      />

      {/* Header */}
      <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-sky-500/10 border border-sky-500/20 flex items-center justify-center text-sky-600 dark:text-sky-400 shrink-0">
            <Cloud className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Hybrid-Cloud-Mount-Gateway (QNAP HybridMount-Stil)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Bindet externe S3-, Hetzner-Storage-Box-, SFTP- &amp; WebDAV-Speicher mit lokalem SSD-VFS-Cache direkt als reguläre SMB-/NFS-Freigabe ein.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadStatus()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.05]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Aktualisieren
          </button>
          <button
            type="button"
            onClick={() => {
              setWizStep(0);
              setShowWizard(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg bg-[#0067C0] hover:bg-[#0057a3] text-white"
          >
            <Plus className="w-3.5 h-3.5" />
            Cloud-Gateway anlegen
          </button>
        </div>
      </div>

      {error && (
        <div className="px-4 py-3 rounded-lg bg-red-500/10 border border-red-500/25 text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Cloud-Gateways</div>
          <div className="text-lg font-semibold text-slate-900 dark:text-white mt-1 tabular-nums">
            {activeCount} / {mounts.length} aktiv
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            Basis: {status?.mountBaseDir || '/mnt/cloud-mounts'}
          </div>
        </div>
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Erkannte rclone-Remotes</div>
          <div className="text-lg font-semibold text-slate-900 dark:text-white mt-1 tabular-nums">
            {(status?.rcloneRemotes || []).length}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 truncate">
            {(status?.rcloneRemotes || []).slice(0, 3).join(', ') || 'Noch keine Remotes'}
          </div>
        </div>
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Mount-Stack</div>
          <div className="text-xs font-mono text-slate-800 dark:text-slate-200 mt-2 space-y-0.5">
            <div>rclone: {status?.tools.rclone ? 'Bereit' : 'Optional'}</div>
            <div>FUSE3: {status?.tools.fusermount3 ? 'Bereit' : 'Optional'}</div>
          </div>
        </div>
        <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">LAN-Weitergabe</div>
          <div className="text-xs font-mono text-slate-800 dark:text-slate-200 mt-2 space-y-0.5">
            <div>SMB3-Export: {status?.tools.smbd ? 'Samba bereit' : 'Standby'}</div>
            <div>NFSv4-Export: {status?.tools.exportfs ? 'NFS bereit' : 'Standby'}</div>
          </div>
        </div>
      </div>

      {/* Mounts List */}
      <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-4">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
          <FolderSymlink className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
          Eingebundene Cloud- &amp; Remote-Speicher
        </h3>

        {mounts.length === 0 ? (
          <div className="p-8 text-center rounded-xl border border-dashed border-slate-200 dark:border-white/[0.1]">
            <Cloud className="w-7 h-7 mx-auto text-slate-400 mb-2" />
            <div className="text-sm font-medium text-slate-800 dark:text-slate-200">
              Noch kein Hybrid-Cloud-Mount konfiguriert
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-lg mx-auto">
              Verbinde z. B. eine Hetzner Storage Box, S3 oder WebDAV mit lokalem SSD-Cache — Clients im Netzwerk greifen wie auf ein lokales NAS-Laufwerk zu.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {mounts.map((m) => (
              <div
                key={m.id}
                className="p-4 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200/80 dark:border-white/[0.08] flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-slate-900 dark:text-white">{m.name}</span>
                    <span
                      className={`inline-flex items-center gap-1 text-[10px] font-semibold uppercase px-2 py-0.5 rounded ${
                        m.mounted
                          ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                          : 'bg-slate-200 dark:bg-white/[0.08] text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {m.mounted && <CheckCircle2 className="w-3 h-3" />}
                      {m.mounted ? 'Eingehängt' : 'Getrennt'}
                    </span>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-sky-500/10 text-sky-700 dark:text-sky-300">
                      {m.provider}
                    </span>
                    {m.exportSmb && (
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-white/[0.07] text-slate-700 dark:text-slate-300">
                        SMB
                      </span>
                    )}
                    {m.exportNfs && (
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-white/[0.07] text-slate-700 dark:text-slate-300">
                        NFS
                      </span>
                    )}
                    {m.readOnly && (
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-700 dark:text-amber-300">
                        Read-Only
                      </span>
                    )}
                  </div>
                  <div className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate">
                    {m.remoteSpec} → {m.mountPoint}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-3">
                    <span className="inline-flex items-center gap-1">
                      <HardDrive className="w-3 h-3" />
                      SSD-Cache: {m.cacheMode} (max. {m.cacheMaxSizeGb} GB · {m.cacheMaxAgeHours} Std.)
                    </span>
                    <span className="font-mono">{m.unitName}</span>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {m.mounted ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void runAction({ action: 'unmount', id: m.id }, 'Cloud-Mount ausgehängt.')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-amber-500/30 text-amber-700 dark:text-amber-300 hover:bg-amber-500/10"
                    >
                      <Square className="w-3.5 h-3.5" />
                      Aushängen
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void runAction({ action: 'mount', id: m.id }, 'Cloud-Mount gestartet.')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#0067C0] hover:bg-[#0057a3] text-white"
                    >
                      <Play className="w-3.5 h-3.5" />
                      Einhängen
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void runAction({ action: 'delete-mount', id: m.id }, 'Cloud-Mount entfernt.')}
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-400 hover:text-red-500"
                    title="Mount entfernen"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 4-Step Hybrid Cloud Mount Wizard */}
      {showWizard && (
        <DsmQnapWizard
          variant="modal"
          title="Hybrid-Cloud-Mount-Assistent"
          subtitle="Externen Cloud-Speicher mit lokalem SSD-Cache als NAS-Ordner bereitstellen"
          icon={<Cloud className="w-5 h-5" />}
          currentStep={wizStep}
          onStepChange={setWizStep}
          onClose={() => setShowWizard(false)}
          onSubmit={() => void handleCreate()}
          submitLabel="Cloud-Gateway anlegen"
          busy={busy}
          steps={[
            {
              id: 'provider',
              title: 'Cloud-Anbieter',
              subtitle: 'Protokoll oder Zielplattform wählen',
              content: (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {PROVIDERS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setWProvider(p.id);
                        setWRemoteSpec(p.example);
                      }}
                      className={`p-3 rounded-lg border text-left ${
                        wProvider === p.id
                          ? 'border-[#0067C0] bg-[#0067C0]/8 dark:border-[#4CC2FF] dark:bg-[#4CC2FF]/10'
                          : 'border-slate-200 dark:border-white/[0.08]'
                      }`}
                    >
                      <div className="text-xs font-semibold text-slate-900 dark:text-white">{p.label}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{p.desc}</div>
                    </button>
                  ))}
                </div>
              ),
            },
            {
              id: 'remote',
              title: 'Remote & Mountpoint',
              subtitle: 'rclone-Remote und lokalen Ziel-Slug definieren',
              canProceed: wName.trim().length >= 2 && /^[a-z0-9][a-z0-9-]{1,31}$/.test(wSlug) && wRemoteSpec.trim().length >= 3,
              content: (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Anzeigename
                      </label>
                      <input
                        type="text"
                        value={wName}
                        onChange={(e) => setWName(e.target.value)}
                        className="w-full px-3 py-2 text-xs rounded-lg bg-white dark:bg-[#0E1117] border border-slate-300 dark:border-white/[0.12] text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Mount-Slug (unter /mnt/cloud-mounts/)
                      </label>
                      <input
                        type="text"
                        value={wSlug}
                        onChange={(e) => setWSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
                        className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-white dark:bg-[#0E1117] border border-slate-300 dark:border-white/[0.12] text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      rclone Remote-Spezifikation (z. B. remote:bucket/pfad)
                    </label>
                    <input
                      type="text"
                      value={wRemoteSpec}
                      onChange={(e) => setWRemoteSpec(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-white dark:bg-[#0E1117] border border-slate-300 dark:border-white/[0.12] text-slate-900 dark:text-white"
                    />
                    {(status?.rcloneRemotes || []).length > 0 && (
                      <div className="flex flex-wrap gap-1.5 mt-2">
                        {(status?.rcloneRemotes || []).map((r) => (
                          <button
                            key={r}
                            type="button"
                            onClick={() => setWRemoteSpec(r)}
                            className="px-2 py-0.5 text-[11px] font-mono rounded bg-slate-100 dark:bg-white/[0.06] text-slate-700 dark:text-slate-300 hover:bg-[#0067C0]/15"
                          >
                            {r}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ),
            },
            {
              id: 'cache',
              title: 'SSD-Cache & Freigabe',
              subtitle: 'Lokalen VFS-Cache und LAN-Protokolle festlegen',
              content: (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {(
                      [
                        ['full', 'Full VFS-Cache', 'Schnellster Lese-/Schreibzugriff auf lokaler SSD.'],
                        ['writes', 'Write-Cache', 'Puffert Schreibvorgänge asynchron, liest direkt.'],
                        ['minimal', 'Minimal', 'Geringer SSD-Platzbedarf für reine Streams.'],
                      ] as const
                    ).map(([m, lbl, sub]) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setWCacheMode(m)}
                        className={`p-3 rounded-lg border text-left ${
                          wCacheMode === m
                            ? 'border-[#0067C0] bg-[#0067C0]/8 dark:border-[#4CC2FF] dark:bg-[#4CC2FF]/10'
                            : 'border-slate-200 dark:border-white/[0.08]'
                        }`}
                      >
                        <div className="text-xs font-semibold text-slate-900 dark:text-white">{lbl}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{sub}</div>
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Maximale SSD-Cache-Größe (GB)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={4096}
                        value={wCacheSizeGb}
                        onChange={(e) => setWCacheSizeGb(Number(e.target.value))}
                        className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-white dark:bg-[#0E1117] border border-slate-300 dark:border-white/[0.12] text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Cache-Haltedauer (Stunden)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={720}
                        value={wCacheAgeHours}
                        onChange={(e) => setWCacheAgeHours(Number(e.target.value))}
                        className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-white dark:bg-[#0E1117] border border-slate-300 dark:border-white/[0.12] text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    {[
                      [wExportSmb, setWExportSmb, 'Im LAN als Samba-Freigabe (SMB3) bereitstellen'],
                      [wExportNfs, setWExportNfs, 'Zusätzlich per NFSv4 für Linux-/Proxmox-Hosts freigeben'],
                      [wReadOnly, setWReadOnly, 'Schreibgeschützt einhängen (Read-Only Schutz)'],
                    ].map(([val, setter, lbl], i) => (
                      <label
                        key={i}
                        className="flex items-center gap-2.5 p-2.5 rounded-lg border border-slate-200 dark:border-white/[0.08] cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={val as boolean}
                          onChange={(e) => (setter as (b: boolean) => void)(e.target.checked)}
                          className="rounded"
                        />
                        <span className="text-xs text-slate-800 dark:text-slate-200">{lbl as string}</span>
                      </label>
                    ))}
                  </div>
                </div>
              ),
            },
            {
              id: 'summary',
              title: 'Zusammenfassung',
              subtitle: 'Gateway-Konfiguration prüfen',
              content: (
                <WizardSummaryGrid
                  items={[
                    { label: 'Name & Anbieter', value: `${wName} (${wProvider})` },
                    { label: 'Remote-Quelle', value: wRemoteSpec },
                    { label: 'Lokaler Einhängepunkt', value: `/mnt/cloud-mounts/${wSlug}` },
                    { label: 'SSD-VFS-Cache', value: `${wCacheMode} · max. ${wCacheSizeGb} GB · ${wCacheAgeHours} Std.` },
                    { label: 'LAN-Freigaben', value: `${wExportSmb ? 'SMB3' : '—'} / ${wExportNfs ? 'NFSv4' : '—'}` },
                    { label: 'Zugriffsmodus', value: wReadOnly ? 'Read-Only' : 'Lesen & Schreiben' },
                  ]}
                />
              ),
            },
          ]}
        />
      )}
    </div>
  );
};
