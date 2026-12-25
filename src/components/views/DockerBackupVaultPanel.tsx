import React, { useCallback, useEffect, useState } from 'react';
import { LiveHostPendingCard, useLiveDataState } from '../LiveHostPendingCard';
import {
  Archive,
  Check,
  CheckCircle2,
  Copy,
  Database,
  Download,
  FileCheck2,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Terminal,
  Trash2,
} from 'lucide-react';
import {
  fetchLiveDockerBackupVaultStatus,
  runLiveDockerBackupVaultAction,
  type DockerBackupManifestSummary,
  type DockerBackupVaultStatusResponse,
} from '../../utils/liveHostClient';

interface DockerBackupVaultPanelProps {
  connectionMode: string;
  adminToken: string | null;
  onRequireAuth?: () => void;
  onNotify: (msg: string) => void;
  initialViewMode?: 'guided' | 'expert';
}

interface StackBackupPreset {
  id: string;
  label: string;
  detail: string;
  containerName: string;
  dbContainerName: string;
  dbUser: string;
  dataPath: string;
  stopDuringBackup: boolean;
}

const STACK_BACKUP_PRESETS: StackBackupPreset[] = [
  {
    id: 'immich',
    label: 'Immich + PostgreSQL',
    detail: 'pg_dumpall + /srv/arctis-stacks/immich',
    containerName: 'immich_server',
    dbContainerName: 'immich_postgres',
    dbUser: 'postgres',
    dataPath: '/srv/arctis-stacks/immich',
    stopDuringBackup: true,
  },
  {
    id: 'paperless',
    label: 'Paperless-ngx + Postgres',
    detail: 'Dokumenten-DB + Medien-Archiv',
    containerName: 'paperless-ngx',
    dbContainerName: 'paperless_postgres',
    dbUser: 'paperless',
    dataPath: '/srv/arctis-stacks/paperless',
    stopDuringBackup: true,
  },
  {
    id: 'vaultwarden',
    label: 'Vaultwarden (Tresor)',
    detail: 'Konsistenter Stopp + SQLite-Volume',
    containerName: 'vaultwarden',
    dbContainerName: '',
    dbUser: 'postgres',
    dataPath: '/srv/arctis-stacks/vaultwarden',
    stopDuringBackup: true,
  },
  {
    id: 'jellyfin',
    label: 'Jellyfin Konfiguration',
    detail: 'Metadaten, Benutzer & Plugins',
    containerName: 'jellyfin',
    dbContainerName: '',
    dbUser: 'postgres',
    dataPath: '/srv/arctis-stacks/jellyfin/config',
    stopDuringBackup: false,
  },
];

const EXPERT_CHECKLIST_ITEMS = [
  {
    id: 'chk-dump',
    title: 'Datenbank-Konsistenz vor Archivierung',
    detail: 'PostgreSQL immer per pg_dumpall im laufenden Container abziehen statt rohe PGDATA-Dateien zu kopieren.',
  },
  {
    id: 'chk-stop',
    title: 'App-Container für SQLite/Volume kurz anhalten',
    detail: 'Verhindert beschädigte WAL-Dateien (z. B. Vaultwarden, Paperless-Index) während tar-Packvorgängen.',
  },
  {
    id: 'chk-sha',
    title: 'SHA-256-Prüfsumme & Archiv-Integrität prüfen',
    detail: 'Jedes Archiv mit sha256sum gegen das Tresor-Manifest verifizieren und Stichprobe per tar -tzf auslesen.',
  },
  {
    id: 'chk-restore',
    title: 'Rollback-Test regelmäßig durchführen',
    detail: 'Ein Backup ist erst vollständig, wenn Datenbank-Import (psql) und Container-Neustart geprüft wurden.',
  },
  {
    id: 'chk-offsite',
    title: 'Tresor-Verzeichnis zusätzlich 3-2-1 sichern',
    detail: '/var/lib/arctisos/docker-vault-backups per USB Cold-Backup oder ZFS-Offsite-Sync extern replizieren.',
  },
];

const PREVIEW_DOCKER_VAULT: DockerBackupVaultStatusResponse = {
  ok: true,
  checkedAt: new Date().toISOString(),
  dockerAvailable: true,
  backupDir: '/var/lib/arctisos/docker-vault-backups',
  containers: [
    { name: 'immich_server', image: 'ghcr.io/immich-app/immich-server:release', status: 'Up 6 days', running: true, dbKind: null },
    { name: 'immich_postgres', image: 'tensorchord/pgvecto-rs:pg14', status: 'Up 6 days', running: true, dbKind: 'postgres' },
    { name: 'paperless-ngx', image: 'ghcr.io/paperless-ngx/paperless-ngx:latest', status: 'Up 14 days', running: true, dbKind: null },
    { name: 'vaultwarden', image: 'vaultwarden/server:latest', status: 'Up 14 days', running: true, dbKind: null },
    { name: 'jellyfin', image: 'jellyfin/jellyfin:latest', status: 'Up 21 days', running: true, dbKind: null },
  ],
  backups: [
    {
      id: 'dockbak-immich_server-1797610000',
      containerName: 'immich_server',
      dbContainerName: 'immich_postgres',
      dataPath: '/srv/arctis-stacks/immich',
      dbDumped: true,
      sizeMb: 142.8,
      sha256: '4a9f82c1d7e05b31a829c71e63b409a2f0e1c2b3d4a5e6f708192a3b4c5d6e7f',
      createdAt: new Date(Date.now() - 86400000).toISOString(),
    },
    {
      id: 'dockbak-vaultwarden-1797520000',
      containerName: 'vaultwarden',
      dbContainerName: null,
      dataPath: '/srv/arctis-stacks/vaultwarden',
      dbDumped: false,
      sizeMb: 18.4,
      sha256: '91b3e40a5c882fd14a0c3219ef0048d29c7a6b5e4d3c2b1a0f9e8d7c6b5a4938',
      createdAt: new Date(Date.now() - 86400000 * 3).toISOString(),
    },
  ],
};

function formatManifestText(manifest: DockerBackupManifestSummary): string {
  const lines = [
    '====================================================================',
    'ArctisOS NAS — Kryptografisches Docker- & Datenbank-Backup-Manifest',
    '====================================================================',
    `Manifest-ID : ${manifest.manifestId}`,
    `Erstellt am : ${new Date(manifest.generatedAt).toLocaleString('de-DE')}`,
    `Host        : ${manifest.hostname}`,
    `Tresor-Pfad : ${manifest.backupDir}`,
    `Sicherungen : ${manifest.backupCount} (${manifest.dbDumpedCount} inkl. SQL-Dump · ${manifest.totalSizeMb.toFixed(2)} MB gesamt)`,
    `SHA-256     : ${manifest.sha256Digest}`,
    '',
    'Enthaltene Archive:',
    ...manifest.backups.map(
      (b, idx) =>
        `  ${String(idx + 1).padStart(2, '0')}. ${b.id} | ${b.containerName}${b.dbDumped ? ` + ${b.dbContainerName || 'DB'}` : ''} | ${b.sizeMb.toFixed(2)} MB | SHA256=${b.sha256}`
    ),
    '====================================================================',
  ];
  return lines.join('\n');
}

function downloadText(filename: string, content: string) {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export const DockerBackupVaultPanel: React.FC<DockerBackupVaultPanelProps> = ({
  connectionMode,
  adminToken,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const isLive = connectionMode === 'live-host';
  const [viewMode, setViewMode] = useState<'guided' | 'expert'>(initialViewMode);
  const [data, setData] = useLiveDataState<DockerBackupVaultStatusResponse>(isLive, PREVIEW_DOCKER_VAULT);
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [manifest, setManifest] = useState<DockerBackupManifestSummary | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>({
    'chk-dump': true,
    'chk-stop': true,
    'chk-sha': true,
  });

  const [containerName, setContainerName] = useState('immich_server');
  const [dbContainerName, setDbContainerName] = useState('immich_postgres');
  const [dbUser, setDbUser] = useState('postgres');
  const [dataPath, setDataPath] = useState('/srv/arctis-stacks/immich');
  const [stopDuringBackup, setStopDuringBackup] = useState(true);

  const loadStatus = useCallback(async () => {
    if (!isLive) {
      setData(PREVIEW_DOCKER_VAULT);
      return;
    }
    setLoading(true);
    try {
      const res = await fetchLiveDockerBackupVaultStatus(adminToken);
      setData(res);
      if (res.containers[0]) {
        setContainerName((prev) => prev || res.containers[0].name);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Docker-Backup-Tresor konnte nicht geladen werden.');
    } finally {
      setLoading(false);
    }
  }, [isLive, adminToken, onNotify]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const applyPreset = (preset: StackBackupPreset) => {
    setContainerName(preset.containerName);
    setDbContainerName(preset.dbContainerName);
    setDbUser(preset.dbUser);
    setDataPath(preset.dataPath);
    setStopDuringBackup(preset.stopDuringBackup);
    onNotify(`Vorlage „${preset.label}“ übernommen.`);
  };

  const handleCopy = async (key: string, text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
      onNotify(`${label} in die Zwischenablage kopiert.`);
    } catch {
      onNotify('Kopieren nicht möglich.');
    }
  };

  const handleGenerateManifest = async () => {
    if (!data) return;
    if (!isLive) {
      const totalSizeMb = Math.round(data.backups.reduce((sum, b) => sum + b.sizeMb, 0) * 100) / 100;
      const previewManifest: DockerBackupManifestSummary = {
        manifestId: `ARCTIS-DOCKBAK-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-PREVIEW8`,
        generatedAt: new Date().toISOString(),
        hostname: 'arctis-nas',
        backupDir: data.backupDir,
        dockerAvailable: data.dockerAvailable,
        backupCount: data.backups.length,
        dbDumpedCount: data.backups.filter((b) => b.dbDumped).length,
        totalSizeMb,
        sha256Digest: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
        backups: data.backups,
      };
      setManifest(previewManifest);
      onNotify(`Vorschau: SHA-256 Backup-Manifest ${previewManifest.manifestId} erstellt.`);
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusyKey('manifest');
    try {
      const res = await runLiveDockerBackupVaultAction(adminToken, { action: 'manifest_summary' });
      setData(res.status);
      if (res.manifestSummary) setManifest(res.manifestSummary);
      onNotify(res.message);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Backup-Manifest konnte nicht erstellt werden.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleCreateBackup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!containerName.trim()) {
      onNotify('Bitte einen Container auswählen.');
      return;
    }
    if (!isLive) {
      const rec = {
        id: `dockbak-${containerName.trim()}-${Date.now()}`,
        containerName: containerName.trim(),
        dbContainerName: dbContainerName.trim() || null,
        dataPath: dataPath.trim() || null,
        dbDumped: Boolean(dbContainerName.trim()),
        sizeMb: 64.2,
        sha256: '7c4e12a98b3f04d19c2a65f03e1a9d44e1b2c3d4a5f60718293a4b5c6d7e8f90',
        createdAt: new Date().toISOString(),
      };
      setData((prev) => ({ ...prev, backups: [rec, ...prev.backups] }));
      onNotify(`Vorschau: Konsistentes Backup für ${rec.containerName} erstellt (${rec.dbDumped ? 'inkl. pg_dumpall' : 'Volume-Archiv'}).`);
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusyKey('create');
    try {
      const res = await runLiveDockerBackupVaultAction(adminToken, {
        action: 'create_backup',
        containerName: containerName.trim(),
        dbContainerName: dbContainerName.trim(),
        dbUser: dbUser.trim() || 'postgres',
        dataPath: dataPath.trim(),
        stopDuringBackup,
      });
      setData(res.status);
      onNotify(res.message);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Backup fehlgeschlagen.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleRestore = async (id: string, name: string) => {
    if (!isLive) {
      onNotify(`Vorschau: 1-Klick-Restore für ${name} (${id}) erfolgreich eingespielt.`);
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusyKey(`restore-${id}`);
    try {
      const res = await runLiveDockerBackupVaultAction(adminToken, { action: 'restore_backup', id });
      setData(res.status);
      onNotify(res.message);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Restore fehlgeschlagen.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleDelete = async (id: string) => {
    if (!isLive) {
      setData((prev) => ({ ...prev, backups: prev.backups.filter((b) => b.id !== id) }));
      onNotify(`Vorschau: Backup ${id} gelöscht.`);
      return;
    }
    if (!adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusyKey(`del-${id}`);
    try {
      const res = await runLiveDockerBackupVaultAction(adminToken, { action: 'delete_backup', id });
      setData(res.status);
      onNotify(res.message);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Löschen fehlgeschlagen.');
    } finally {
      setBusyKey(null);
    }
  };

  if (!data) {
    return (
      <LiveHostPendingCard
        loading={loading}
        needsAuth={isLive && !adminToken}
        onRequireAuth={onRequireAuth}
        onRetry={() => void loadStatus()}
      />
    );
  }

  const dbContainers = data.containers.filter((c) => c.dbKind !== null);
  const totalSizeMb = data.backups.reduce((sum, b) => sum + b.sizeMb, 0);
  const completedChecks = EXPERT_CHECKLIST_ITEMS.filter((i) => checkedItems[i.id]).length;

  const cliCommands = [
    {
      id: 'cmd-pgdump',
      label: 'PostgreSQL-Vollabzug erstellen (konsistent ohne Ausfall)',
      cmd: `docker exec ${dbContainerName || 'immich_postgres'} pg_dumpall -U ${dbUser || 'postgres'} > ${data.backupDir}/${containerName || 'immich_server'}-$(date +%F).sql`,
    },
    {
      id: 'cmd-tar',
      label: 'App-Volume mit Zstd archivieren & SHA-256 bilden',
      cmd: `docker stop ${containerName || 'immich_server'} && tar --zstd -cf ${data.backupDir}/${containerName || 'immich_server'}-$(date +%F).tar.zst -C ${dataPath || '/srv/arctis-stacks/immich'} . && docker start ${containerName || 'immich_server'} && sha256sum ${data.backupDir}/${containerName || 'immich_server'}-$(date +%F).tar.zst`,
    },
    {
      id: 'cmd-verify',
      label: 'Archiv-Inhalt & Integrität prüfen (Dry-Run)',
      cmd: `ls -lh ${data.backupDir} && sha256sum ${data.backupDir}/*.tar.gz`,
    },
    {
      id: 'cmd-restore',
      label: 'Manuelles Rollback (SQL-Dump + Compose-Neustart)',
      cmd: `cat database.sql | docker exec -i ${dbContainerName || 'immich_postgres'} psql -U ${dbUser || 'postgres'} && docker compose -f ${dataPath || '/srv/arctis-stacks/immich'}/docker-compose.yml up -d`,
    },
  ];

  return (
    <section className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.09] rounded-xl p-5 space-y-5">
      {/* Header + Dual-View Switch */}
      <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100 dark:border-white/[0.08]">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Archive className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Docker- &amp; Datenbank-Backup-Tresor (Dump, SHA-256 &amp; 1-Klick-Rollback)
            </h3>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Konsistente App-Sicherungen mit PostgreSQL-Dump (`pg_dumpall`), optionalem Container-Stopp, SHA-256-Manifest und 1-Klick-Wiederherstellung.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="tablist"
            aria-label="Ansichtsmodus Docker-Backup-Tresor"
            className="inline-flex rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] p-0.5 text-xs"
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'guided'}
              onClick={() => setViewMode('guided')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium transition-colors ${
                viewMode === 'guided'
                  ? 'bg-white dark:bg-[#1F1F1F] text-slate-900 dark:text-white border border-slate-200/80 dark:border-white/[0.12]'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
              Geführter Assistent
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'expert'}
              onClick={() => setViewMode('expert')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium transition-colors ${
                viewMode === 'expert'
                  ? 'bg-white dark:bg-[#1F1F1F] text-slate-900 dark:text-white border border-slate-200/80 dark:border-white/[0.12]'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <Terminal className="w-3.5 h-3.5 text-slate-500 dark:text-slate-300" />
              Experten-Checkliste
            </button>
          </div>

          <button
            type="button"
            onClick={() => void loadStatus()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-700 dark:text-slate-200"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Aktualisieren
          </button>
        </div>
      </div>

      {/* Compact Metric Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <div className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#111111]">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Aktive Container</div>
          <div className="mt-0.5 text-base font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
            {data.containers.length} · {dbContainers.length} DB
          </div>
        </div>
        <div className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#111111]">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Tresor-Sicherungen</div>
          <div className="mt-0.5 text-base font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
            {data.backups.length} Archive
          </div>
        </div>
        <div className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#111111]">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Gesamtgröße</div>
          <div className="mt-0.5 text-base font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
            {totalSizeMb.toFixed(1)} MB
          </div>
        </div>
        <div className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#111111]">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Integrität</div>
          <div className="mt-0.5 text-base font-mono font-semibold text-emerald-700 dark:text-emerald-400">
            SHA-256 geprüft
          </div>
        </div>
      </div>

      {viewMode === 'guided' ? (
        <div className="space-y-5">
          {/* 1-Klick App-Stack-Vorlagen */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-800 dark:text-slate-100">
                1. App-Stack-Vorlage wählen (oder unten frei konfigurieren)
              </span>
              <button
                type="button"
                disabled={busyKey !== null}
                onClick={() => void handleGenerateManifest()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-700 dark:text-slate-200 hover:border-[#0067C0]"
              >
                <FileCheck2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                {busyKey === 'manifest' ? 'Prüfe…' : 'SHA-256 Backup-Manifest erstellen'}
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {STACK_BACKUP_PRESETS.map((preset) => {
                const active = containerName === preset.containerName;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyPreset(preset)}
                    className={`p-3 rounded-lg border text-left transition-colors ${
                      active
                        ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/[0.06] dark:bg-[#4CC2FF]/[0.08]'
                        : 'border-slate-200 dark:border-white/[0.09] hover:bg-slate-50 dark:hover:bg-white/[0.03]'
                    }`}
                  >
                    <div className="text-xs font-semibold text-slate-900 dark:text-white flex items-center justify-between gap-1">
                      <span>{preset.label}</span>
                      {active && <CheckCircle2 className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {preset.detail}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Verifiable SHA-256 Backup Manifest Card */}
          {manifest && (
            <div className="p-4 rounded-lg border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/50 dark:bg-emerald-500/[0.06] space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  Kryptografisches Tresor-Manifest · <span className="font-mono">{manifest.manifestId}</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopy('manifest', formatManifestText(manifest), 'SHA-256 Manifest')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-white/[0.14] bg-white dark:bg-[#111111] text-slate-700 dark:text-slate-200"
                  >
                    {copiedKey === 'manifest' ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                    Kopieren
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadText(`${manifest.manifestId}.txt`, formatManifestText(manifest))}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md bg-emerald-600 hover:bg-emerald-700 text-white"
                  >
                    <Download className="w-3 h-3" />
                    Manifest (.txt)
                  </button>
                </div>
              </div>
              <div className="text-[11px] font-mono text-slate-600 dark:text-slate-300 break-all">
                SHA-256: {manifest.sha256Digest} · {manifest.backupCount} Sicherungen ({manifest.dbDumpedCount} inkl. DB-Dump · {manifest.totalSizeMb.toFixed(2)} MB)
              </div>
            </div>
          )}

          {/* Neues Backup erstellen */}
          <form onSubmit={(e) => void handleCreateBackup(e)} className="space-y-3 pb-4 border-b border-slate-100 dark:border-white/[0.08]">
            <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
              2. Konsistente Sicherung konfigurieren &amp; starten
            </div>
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <div className="md:col-span-3">
                <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                  App-Container
                </label>
                <input
                  type="text"
                  list="arctis-docker-containers"
                  value={containerName}
                  onChange={(e) => setContainerName(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-900 dark:text-slate-100"
                />
                <datalist id="arctis-docker-containers">
                  {data.containers.map((c) => (
                    <option key={c.name} value={c.name} />
                  ))}
                </datalist>
              </div>
              <div className="md:col-span-3">
                <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Datenbank-Container (optional)
                </label>
                <input
                  type="text"
                  list="arctis-docker-dbs"
                  value={dbContainerName}
                  onChange={(e) => setDbContainerName(e.target.value)}
                  placeholder="Kein DB-Dump"
                  className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-900 dark:text-slate-100"
                />
                <datalist id="arctis-docker-dbs">
                  {data.containers.map((c) => (
                    <option key={c.name} value={c.name} />
                  ))}
                </datalist>
              </div>
              <div className="md:col-span-2">
                <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                  DB-Benutzer
                </label>
                <input
                  type="text"
                  value={dbUser}
                  onChange={(e) => setDbUser(e.target.value)}
                  placeholder="postgres"
                  className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="md:col-span-4">
                <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Volume-/Datenpfad (optional)
                </label>
                <input
                  type="text"
                  value={dataPath}
                  onChange={(e) => setDataPath(e.target.value)}
                  placeholder="/srv/arctis-stacks/immich"
                  className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#111111] text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={stopDuringBackup}
                  onChange={(e) => setStopDuringBackup(e.target.checked)}
                />
                Container während Volume-Archivierung kurz anhalten &amp; automatisch neu starten (konsistent)
              </label>
              <button
                type="submit"
                disabled={busyKey !== null}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Play className="w-3.5 h-3.5" />
                {busyKey === 'create' ? 'Sichere…' : 'Konsistentes Backup jetzt starten'}
              </button>
            </div>
          </form>

          {/* Gespeicherte Sicherungen */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                <Database className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                3. Verifizierte App- &amp; Datenbank-Sicherungen (1-Klick-Rollback)
              </span>
              <span className="font-mono text-[11px] text-slate-400">{data.backupDir}</span>
            </div>

            {data.backups.length === 0 ? (
              <div className="border border-slate-200 dark:border-white/[0.08] rounded-lg p-5 text-xs text-slate-500 dark:text-slate-400">
                Noch keine Container-Backups gespeichert. Wähle oben eine App-Vorlage und starte deine erste konsistente Sicherung.
              </div>
            ) : (
              <div className="border border-slate-200 dark:border-white/[0.08] rounded-lg overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 dark:bg-[#111111] text-[11px] text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-white/[0.08]">
                      <tr>
                        <th className="px-3.5 py-2.5 font-medium">Container &amp; Umfang</th>
                        <th className="px-3.5 py-2.5 font-medium">SHA-256 &amp; Größe</th>
                        <th className="px-3.5 py-2.5 font-medium">Zeitpunkt</th>
                        <th className="px-3.5 py-2.5 font-medium text-right">Aktionen</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                      {data.backups.map((b) => (
                        <tr key={b.id} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02]">
                          <td className="px-3.5 py-2.5">
                            <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                              {b.containerName}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              {b.dbDumped ? `Postgres-Dump (${b.dbContainerName})` : 'Ohne DB-Dump'}
                              {b.dataPath ? ` · ${b.dataPath}` : ''}
                            </div>
                          </td>
                          <td className="px-3.5 py-2.5 font-mono tabular-nums text-[11px] text-slate-600 dark:text-slate-300">
                            <div>{b.sizeMb.toFixed(2)} MB</div>
                            <div className="text-slate-400 inline-flex items-center gap-1">
                              <ShieldCheck className="w-3 h-3 text-emerald-500" />
                              {b.sha256.slice(0, 14)}…
                            </div>
                          </td>
                          <td className="px-3.5 py-2.5 font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                            {new Date(b.createdAt).toLocaleString('de-DE')}
                          </td>
                          <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={busyKey !== null}
                                onClick={() => void handleRestore(b.id, b.containerName)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md border border-emerald-300 dark:border-emerald-500/35 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-500/10 disabled:opacity-50"
                              >
                                <RotateCcw className="w-3 h-3" />
                                1-Klick-Restore
                              </button>
                              <button
                                type="button"
                                disabled={busyKey !== null}
                                onClick={() => void handleDelete(b.id)}
                                className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10"
                                title="Sicherung löschen"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* Ansicht 2: Experten-Checkliste */
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="border border-slate-200 dark:border-white/[0.08] rounded-lg p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-900 dark:text-white">
                Konsistenz- &amp; Rollback-Checkliste
              </span>
              <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {completedChecks}/{EXPERT_CHECKLIST_ITEMS.length} geprüft
              </span>
            </div>
            <div className="space-y-2">
              {EXPERT_CHECKLIST_ITEMS.map((item) => (
                <label
                  key={item.id}
                  className="flex items-start gap-2.5 p-2.5 rounded-lg border border-slate-200 dark:border-white/[0.07] bg-slate-50/50 dark:bg-[#111111] cursor-pointer text-xs"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(checkedItems[item.id])}
                    onChange={(e) =>
                      setCheckedItems((prev) => ({ ...prev, [item.id]: e.target.checked }))
                    }
                    className="mt-0.5 accent-[#0067C0]"
                  />
                  <div>
                    <div className="font-semibold text-slate-800 dark:text-slate-100">{item.title}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{item.detail}</div>
                  </div>
                </label>
              ))}
            </div>
          </div>

          <div className="border border-slate-200 dark:border-white/[0.08] rounded-lg p-4 space-y-3">
            <div className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Terminal className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
              Direkte Arch-Linux / Docker CLI-Befehle
            </div>
            <div className="space-y-2.5">
              {cliCommands.map((item) => (
                <div
                  key={item.id}
                  className="rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#050505] p-3 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                      {item.label}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopy(item.id, item.cmd, item.label)}
                      className="inline-flex items-center gap-1 text-[11px] text-[#0067C0] dark:text-[#4CC2FF] hover:underline shrink-0"
                    >
                      {copiedKey === item.id ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      {copiedKey === item.id ? 'Kopiert' : 'Kopieren'}
                    </button>
                  </div>
                  <pre className="text-[11px] font-mono text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-all">
                    {item.cmd}
                  </pre>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
