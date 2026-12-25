import React, { useCallback, useEffect, useState } from 'react';
import { LiveHostPendingCard, useLiveDataState } from '../LiveHostPendingCard';
import {
  Archive,
  Box,
  Cpu,
  Download,
  RefreshCw,
  RotateCcw,
  Save,
  Trash2,
} from 'lucide-react';
import {
  CuratedStackTemplate,
  deployLiveDockerStack,
  fetchLiveDockerBackupsStatus,
  fetchLiveDockerStacksCatalog,
  LiveConnectionMode,
  LiveContainerBackupsStatusResponse,
  LiveDockerStacksCatalogResponse,
  runLiveDockerBackupAction,
} from '../../utils/liveHostClient';
import { DualViewStudioBanner, type DualViewMode } from '../DualViewStudioKit';

interface AppStoreStacksBackupPanelProps {
  connectionMode: LiveConnectionMode;
  adminToken: string | null;
  availablePools: string[];
  onRequireAuth?: () => void;
  onNotify?: (msg: string) => void;
  initialViewMode?: DualViewMode;
}

const PREVIEW_CATALOG: LiveDockerStacksCatalogResponse = {
  ok: true,
  dockerAvailable: true,
  templates: [
    { id: 'jellyfin', name: 'Jellyfin Media Server', category: 'Medien', description: 'Freier Medienserver mit optionaler Intel/AMD VAAPI Hardware-Transkodierung.', defaultPort: 8096, supportsHwAccel: true, image: 'jellyfin/jellyfin:latest', needsDbSecret: false, portInUse: false },
    { id: 'immich', name: 'Immich Foto-Cloud', category: 'Fotos & KI', description: 'Selbstgehostete Google-Photos-Alternative mit mobiler Synchronisation.', defaultPort: 2283, supportsHwAccel: true, image: 'ghcr.io/immich-app/immich-server:release', needsDbSecret: true, portInUse: false },
    { id: 'nextcloud', name: 'Nextcloud Hub', category: 'Produktivität', description: 'Dateien, Kalender, Kontakte & Kollaboration mit Redis & PostgreSQL.', defaultPort: 8088, supportsHwAccel: false, image: 'nextcloud:stable', needsDbSecret: true, portInUse: false },
    { id: 'paperless-ngx', name: 'Paperless-ngx DMS', category: 'Dokumente', description: 'Volltext-Dokumentenarchiv mit automatischer OCR-Erkennung & Posteingang.', defaultPort: 8010, supportsHwAccel: false, image: 'ghcr.io/paperless-ngx/paperless-ngx:latest', needsDbSecret: true, portInUse: true },
    { id: 'vaultwarden', name: 'Vaultwarden Tresor', category: 'Sicherheit', description: 'Ressourcensparsamer Bitwarden-kompatibler Passwort-Server in Rust.', defaultPort: 8222, supportsHwAccel: false, image: 'vaultwarden/server:latest', needsDbSecret: true, portInUse: false },
    { id: 'uptime-kuma', name: 'Uptime Kuma Monitor', category: 'Monitoring', description: 'Übersichtlicher Verfügbarkeits-Monitor für Dienste, Ports und Zertifikate.', defaultPort: 3001, supportsHwAccel: false, image: 'louislam/uptime-kuma:1', needsDbSecret: false, portInUse: false },
  ],
  deployedStacks: [
    { name: 'paperless-ngx', path: '/srv/docker-stacks/paperless-ngx', updatedAt: new Date(Date.now() - 86400 * 1000).toISOString() },
    { name: 'vaultwarden', path: '/srv/docker-stacks/vaultwarden', updatedAt: new Date(Date.now() - 3 * 86400 * 1000).toISOString() },
  ],
};

const PREVIEW_BACKUPS: LiveContainerBackupsStatusResponse = {
  ok: true,
  checkedAt: new Date().toISOString(),
  dockerAvailable: true,
  tarAvailable: true,
  stacks: PREVIEW_CATALOG.deployedStacks,
  schedule: 'daily',
  retentionCount: 7,
  pauseContainers: true,
  archives: [
    { id: 'cbk-1', stackName: 'paperless-ngx', archiveName: 'paperless-ngx-2026-12-19T03-30.tar.zst', sizeBytes: 1.42 * 1024 ** 3, createdAt: new Date(Date.now() - 2 * 3600 * 1000).toISOString(), paused: true },
    { id: 'cbk-2', stackName: 'vaultwarden', archiveName: 'vaultwarden-2026-12-19T03-32.tar.zst', sizeBytes: 64 * 1024 ** 2, createdAt: new Date(Date.now() - 2 * 3600 * 1000).toISOString(), paused: true },
  ],
};

function fmtSize(bytes: number): string {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(2)} GiB`;
  return `${(bytes / 1024 ** 2).toFixed(1)} MiB`;
}

export const AppStoreStacksBackupPanel: React.FC<AppStoreStacksBackupPanelProps> = ({
  connectionMode,
  adminToken,
  availablePools,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const [viewMode, setViewMode] = useState<DualViewMode>(initialViewMode);
  const isLive = connectionMode === 'live-host';
  const [subMode, setSubMode] = useState<'stacks' | 'backups'>('stacks');
  const [catalog, setCatalog] = useLiveDataState<LiveDockerStacksCatalogResponse>(isLive, PREVIEW_CATALOG);
  const [backups, setBackups] = useLiveDataState<LiveContainerBackupsStatusResponse>(isLive, PREVIEW_BACKUPS);
  const [selectedTpl, setSelectedTpl] = useState<CuratedStackTemplate | null>(null);
  const [stackName, setStackName] = useState('');
  const [port, setPort] = useState(8096);
  const [zfsPool, setZfsPool] = useState(availablePools[0] || '');
  const [hwAccel, setHwAccel] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    if (!isLive || !adminToken) return;
    try {
      const [cRes, bRes] = await Promise.all([
        fetchLiveDockerStacksCatalog(adminToken),
        fetchLiveDockerBackupsStatus(adminToken),
      ]);
      setCatalog(cRes);
      setBackups(bRes);
    } catch {
      // ignore until auth
    }
  }, [adminToken, isLive]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const openDeployForm = (tpl: CuratedStackTemplate) => {
    setSelectedTpl(tpl);
    setStackName(tpl.id);
    setPort(tpl.portInUse ? tpl.defaultPort + 1 : tpl.defaultPort);
    setHwAccel(tpl.supportsHwAccel);
  };

  const handleDeploy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTpl) return;
    setBusyKey('deploy');
    try {
      if (!isLive) {
        const deployedItem = {
          name: stackName,
          path: `/srv/docker-stacks/${stackName}`,
          updatedAt: new Date().toISOString(),
        };
        setCatalog((prev) => ({
          ...prev,
          deployedStacks: [deployedItem, ...prev.deployedStacks.filter((s) => s.name !== stackName)],
        }));
        setBackups((prev) => ({
          ...prev,
          stacks: [deployedItem, ...prev.stacks.filter((s) => s.name !== stackName)],
        }));
        setSelectedTpl(null);
        onNotify?.(`1-Klick-Stack „${stackName}“ auf Port ${port} mit sicherer .env deployed (Vorschau).`);
        return;
      }
      if (!adminToken) {
        onRequireAuth?.();
        return;
      }
      const res = await deployLiveDockerStack(adminToken, {
        templateId: selectedTpl.id,
        stackName,
        port,
        zfsPool: zfsPool || undefined,
        hwAccel,
      });
      setSelectedTpl(null);
      onNotify?.(res.message);
      await loadAll();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Stack-Deployment fehlgeschlagen.';
      if (msg === 'AUTH_REQUIRED' || msg === 'ROOT_CONTEXT_REQUIRED') onRequireAuth?.();
      onNotify?.(msg);
    } finally {
      setBusyKey(null);
    }
  };

  const handleBackupAction = async (payload: Record<string, unknown>, key: string) => {
    setBusyKey(key);
    try {
      if (!isLive) {
        if (payload.action === 'run_backup') {
          const sn = String(payload.stackName || 'stack');
          const nextArch = {
            id: `cbk-${Date.now()}`,
            stackName: sn,
            archiveName: `${sn}-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.tar.zst`,
            sizeBytes: 380 * 1024 ** 2,
            createdAt: new Date().toISOString(),
            paused: Boolean(backups?.pauseContainers),
          };
          setBackups((prev) => ({ ...prev, archives: [nextArch, ...prev.archives] }));
          onNotify?.(`Container-Backup für „${sn}“ erstellt (Vorschau).`);
        } else if (payload.action === 'delete_archive') {
          setBackups((prev) => ({
            ...prev,
            archives: prev.archives.filter((a) => a.id !== payload.archiveId),
          }));
          onNotify?.('Backup-Archiv gelöscht.');
        } else if (payload.action === 'restore_backup') {
          onNotify?.('Container-Wiederherstellung & Stack-Neustart abgeschlossen (Vorschau).');
        } else if (payload.action === 'configure_schedule') {
          onNotify?.('Container-Backup-Zeitplan (systemd Timer) gespeichert (Vorschau).');
        }
        return;
      }
      if (!adminToken) {
        onRequireAuth?.();
        return;
      }
      const res = await runLiveDockerBackupAction(adminToken, payload);
      if (res.status) setBackups(res.status);
      onNotify?.(res.message);
      await loadAll();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Backup-Aktion fehlgeschlagen.';
      if (msg === 'AUTH_REQUIRED' || msg === 'ROOT_CONTEXT_REQUIRED') onRequireAuth?.();
      onNotify?.(msg);
    } finally {
      setBusyKey(null);
    }
  };

  if (!catalog || !backups) {
    return (
      <LiveHostPendingCard
        needsAuth={isLive && !adminToken}
        onRequireAuth={onRequireAuth}
        onRetry={() => void loadAll()}
      />
    );
  }

  return (
    <section className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0A0A0A] p-5 space-y-5">
      <DualViewStudioBanner
        title="App-Store 1-Klick-Stacks & Container-Backup Studio"
        subtitle="Kuratierte Compose-Templates mit ZFS-Provisionierung, .env-Secrets & konsistenten tar.zst-Sicherungen"
        versionTag="v3.10.0 Norda Tetrao"
        mode={viewMode}
        onModeChange={setViewMode}
        kpis={[
          {
            label: 'App-Vorlagen',
            value: String(catalog.templates.length),
            sublabel: `${catalog.deployedStacks.length} aktiv deployed`,
          },
          {
            label: 'Backup-Archive',
            value: String(backups.archives.length),
            sublabel: `Retention: ${backups.retentionCount} Stände`,
            tone: backups.archives.length > 0 ? 'ok' : 'warn',
          },
          {
            label: 'Backup-Zeitplan',
            value: backups.schedule,
            sublabel: backups.pauseContainers ? 'Konsistenter Pause-Modus' : 'Live-Modus',
          },
          {
            label: 'ZFS-Zielpool',
            value: zfsPool || availablePools[0] || 'Standard',
            sublabel: hwAccel ? 'GPU/VAAPI an' : 'CPU-Standard',
          },
        ]}
        templates={[
          {
            id: 'tpl-stack-catalog',
            title: 'App-Katalog & Deployment',
            description: 'Öffnet kuratierte Stacks wie Jellyfin, Immich, Nextcloud & Paperless-ngx.',
            actionLabel: 'Katalog öffnen',
            onApply: () => {
              setSubMode('stacks');
              onNotify?.('1-Klick App-Store Katalog geöffnet.');
            },
          },
          {
            id: 'tpl-stack-backups',
            title: 'Container-Backup-Tresor',
            description: 'Zeigt alle gesicherten tar.zst-Stack-Archive inkl. 1-Klick-Restore.',
            actionLabel: 'Backups öffnen',
            onApply: () => {
              setSubMode('backups');
              onNotify?.('Container-Backup-Übersicht geöffnet.');
            },
          },
          {
            id: 'tpl-stack-vaultwarden',
            title: 'Vaultwarden Passwort-Tresor starten',
            description: 'Bereitet das Deployment für den ressourcensparsamen Rust-Tresor vor.',
            actionLabel: 'Vaultwarden wählen',
            onApply: () => {
              setSubMode('stacks');
              const vw = catalog.templates.find((t) => t.id === 'vaultwarden');
              if (vw) openDeployForm(vw);
            },
          },
        ]}
        expertChecks={[
          {
            id: 'cli-stacks-ls',
            title: 'Installierte Stack-Verzeichnisse & .env-Rechte',
            description: 'Prüft, dass alle .env-Dateien nur für root (chmod 600) lesbar sind.',
            command: 'ls -la /srv/docker-stacks/*/.env 2>/dev/null || ls -la /srv/docker-stacks',
          },
          {
            id: 'cli-stack-archives',
            title: 'Container-Backup-Archive (tar.zst) prüfen',
            description: 'Listet vorhandene Stack-Archive mit Größe und Erstellungsdatum.',
            command: 'ls -lh /var/backups/arctisos/docker-stacks 2>/dev/null || true',
          },
          {
            id: 'cli-ports-check',
            title: 'Belegte TCP-Ports vor Deployment prüfen',
            description: 'Verhindert Port-Kollisionen beim Ausrollen neuer Compose-Stacks.',
            command: 'ss -tlnp | awk \'NR==1 || /8096|2283|8088|8010|8222|3001/\'',
          },
        ]}
        reportFilename="arctisos-appstore-stacks-backup.txt"
        buildReportText={() =>
          [
            'ArctisOS v3.10.0 Norda Tetrao — App-Store Stacks & Container-Backups',
            `Vorlagen: ${catalog.templates.length} | Deployed: ${catalog.deployedStacks.length} | Archive: ${backups.archives.length}`,
            `Zeitplan: ${backups.schedule} | Retention: ${backups.retentionCount} | Pause-Modus: ${backups.pauseContainers}`,
          ].join('\n')
        }
        onNotify={onNotify}
      />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <Box className="w-4 h-4 text-[#0077e6] dark:text-[#4CC2FF]" />
            1-Klick App-Store Stacks & Automatisiertes Container-Backup
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Kuratierte Compose-Stacks mit Port-Prüfung, ZFS-Dataset-Provisionierung & automatischen Geheimnissen sowie zeitgesteuerten Stack-Backups.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-white/[0.06]">
            <button
              type="button"
              onClick={() => setSubMode('stacks')}
              className={`px-3 py-1 rounded-md text-xs font-medium ${
                subMode === 'stacks'
                  ? 'bg-white dark:bg-[#171717] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              1-Klick-Stacks ({catalog.templates.length})
            </button>
            <button
              type="button"
              onClick={() => setSubMode('backups')}
              className={`px-3 py-1 rounded-md text-xs font-medium ${
                subMode === 'backups'
                  ? 'bg-white dark:bg-[#171717] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Container-Backup ({backups.archives.length})
            </button>
          </div>
          <button
            type="button"
            onClick={() => void loadAll()}
            className="p-1.5 rounded-lg border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/10"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {subMode === 'stacks' ? (
        <div className="space-y-4">
          {selectedTpl && (
            <form
              onSubmit={handleDeploy}
              className="p-4 rounded-lg border border-[#0077e6]/40 bg-[#0077e6]/[0.04] grid grid-cols-1 md:grid-cols-4 gap-3"
            >
              <div className="md:col-span-4 text-xs font-semibold text-slate-900 dark:text-white">
                Deploy konfigurieren: {selectedTpl.name} ({selectedTpl.image})
              </div>
              <label className="text-xs space-y-1">
                <span className="text-slate-500 dark:text-slate-400">Stack-Name</span>
                <input
                  type="text"
                  required
                  value={stackName}
                  onChange={(e) => setStackName(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-white/10 bg-white dark:bg-black text-xs font-mono"
                />
              </label>
              <label className="text-xs space-y-1">
                <span className="text-slate-500 dark:text-slate-400">Host-Port</span>
                <input
                  type="number"
                  min={1024}
                  max={65535}
                  required
                  value={port}
                  onChange={(e) => setPort(Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-white/10 bg-white dark:bg-black text-xs font-mono tabular-nums"
                />
              </label>
              <label className="text-xs space-y-1">
                <span className="text-slate-500 dark:text-slate-400">ZFS-Pool (auto Dataset)</span>
                <select
                  value={zfsPool}
                  onChange={(e) => setZfsPool(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-white/10 bg-white dark:bg-black text-xs font-mono"
                >
                  <option value="">Lokal (/srv/docker-stacks)</option>
                  {availablePools.map((p) => (
                    <option key={p} value={p}>{p}/docker/{stackName}</option>
                  ))}
                </select>
              </label>
              <div className="flex items-end gap-2">
                {selectedTpl.supportsHwAccel && (
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-200 mr-auto">
                    <input type="checkbox" checked={hwAccel} onChange={(e) => setHwAccel(e.target.checked)} />
                    <Cpu className="w-3.5 h-3.5" />
                    VAAPI
                  </label>
                )}
                <button
                  type="submit"
                  disabled={busyKey === 'deploy'}
                  className="px-3.5 py-1.5 rounded-md bg-[#0077e6] hover:bg-[#0064c4] text-white text-xs font-medium whitespace-nowrap"
                >
                  {busyKey === 'deploy' ? 'Startet…' : 'Jetzt deployen'}
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedTpl(null)}
                  className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-white/10 text-xs"
                >
                  Abbrechen
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {catalog.templates.map((tpl) => (
              <div
                key={tpl.id}
                className="rounded-lg border border-slate-200 dark:border-white/10 p-4 flex flex-col justify-between gap-3"
              >
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                    {tpl.category} · Port {tpl.defaultPort}
                    {tpl.portInUse ? ' · belegt' : ' · frei'}
                  </div>
                  <div className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
                    {tpl.name}
                  </div>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    {tpl.description}
                  </p>
                </div>
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-white/10">
                  <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    {tpl.needsDbSecret ? 'Auto-Secrets (.env)' : 'Kein DB-Secret'}
                  </span>
                  <button
                    type="button"
                    onClick={() => openDeployForm(tpl)}
                    className="px-3 py-1.5 rounded-md bg-slate-900 dark:bg-white text-white dark:text-black text-xs font-medium inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3 h-3" />
                    Installieren
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="p-4 rounded-lg border border-slate-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <label className="inline-flex items-center gap-2">
                <span className="text-slate-500 dark:text-slate-400">Timer:</span>
                <select
                  value={backups.schedule}
                  onChange={(e) =>
                    setBackups((prev) => ({
                      ...prev,
                      schedule: e.target.value as LiveContainerBackupsStatusResponse['schedule'],
                    }))
                  }
                  className="px-2 py-1 rounded-md border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black text-xs"
                >
                  <option value="daily">Täglich (03:30)</option>
                  <option value="weekly">Wöchentlich (So 03:30)</option>
                  <option value="disabled">Deaktiviert</option>
                </select>
              </label>
              <label className="inline-flex items-center gap-2">
                <span className="text-slate-500 dark:text-slate-400">Aufbewahrung:</span>
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={backups.retentionCount}
                  onChange={(e) =>
                    setBackups((prev) => ({ ...prev, retentionCount: Number(e.target.value) || 7 }))
                  }
                  className="w-16 px-2 py-1 rounded-md border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black text-xs font-mono tabular-nums"
                />
              </label>
              <label className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={backups.pauseContainers}
                  onChange={(e) =>
                    setBackups((prev) => ({ ...prev, pauseContainers: e.target.checked }))
                  }
                />
                Konsistent pausieren
              </label>
            </div>
            <button
              type="button"
              disabled={busyKey !== null}
              onClick={() =>
                void handleBackupAction(
                  {
                    action: 'configure_schedule',
                    schedule: backups.schedule,
                    retentionCount: backups.retentionCount,
                    pauseContainers: backups.pauseContainers,
                  },
                  'sched'
                )
              }
              className="px-3 py-1.5 rounded-lg bg-[#0077e6] hover:bg-[#0064c4] text-white text-xs font-medium inline-flex items-center gap-1.5"
            >
              <Save className="w-3.5 h-3.5" />
              Zeitplan speichern
            </button>
          </div>

          {/* Quick Backup per deployed stack */}
          <div className="flex flex-wrap items-center gap-2">
            {backups.stacks.map((s) => (
              <button
                key={s.name}
                type="button"
                disabled={busyKey !== null}
                onClick={() =>
                  void handleBackupAction({ action: 'run_backup', stackName: s.name }, `bk:${s.name}`)
                }
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/10 inline-flex items-center gap-1.5"
              >
                <Archive className="w-3.5 h-3.5 text-[#0077e6] dark:text-[#4CC2FF]" />
                Jetzt sichern: {s.name}
              </button>
            ))}
          </div>

          <div className="overflow-x-auto border border-slate-200 dark:border-white/10 rounded-lg">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 dark:border-white/10 text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-3 py-2.5 font-medium">Stack / Archiv</th>
                  <th className="px-3 py-2.5 font-medium">Größe</th>
                  <th className="px-3 py-2.5 font-medium">Erstellt</th>
                  <th className="px-3 py-2.5 font-medium text-right">Wiederherstellung</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-white/10 font-mono tabular-nums">
                {backups.archives.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-3 py-6 text-center font-sans text-slate-500 dark:text-slate-400">
                      Noch keine Container-Backup-Archive vorhanden.
                    </td>
                  </tr>
                ) : (
                  backups.archives.map((a) => (
                    <tr key={a.id} className="hover:bg-slate-50 dark:hover:bg-white/[0.03]">
                      <td className="px-3 py-2.5">
                        <div className="font-sans font-medium text-slate-900 dark:text-white">{a.stackName}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">{a.archiveName}</div>
                      </td>
                      <td className="px-3 py-2.5 text-slate-700 dark:text-slate-300">{fmtSize(a.sizeBytes)}</td>
                      <td className="px-3 py-2.5 text-slate-500 dark:text-slate-400">
                        {new Date(a.createdAt).toLocaleString('de-DE')}
                      </td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap space-x-1.5">
                        <button
                          type="button"
                          disabled={busyKey !== null}
                          onClick={() =>
                            void handleBackupAction({ action: 'restore_backup', archiveId: a.id }, `rs:${a.id}`)
                          }
                          className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-white/10 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 font-sans text-xs font-medium inline-flex items-center gap-1"
                        >
                          <RotateCcw className="w-3 h-3" />
                          Restore
                        </button>
                        <button
                          type="button"
                          disabled={busyKey !== null}
                          onClick={() =>
                            void handleBackupAction({ action: 'delete_archive', archiveId: a.id }, `dl:${a.id}`)
                          }
                          className="p-1.5 rounded-md text-slate-400 hover:text-red-600 dark:hover:text-red-400 align-middle"
                          title="Archiv löschen"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
};
