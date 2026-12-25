import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { LiveHostPendingCard, useLiveDataState } from '../LiveHostPendingCard';
import {
  Boxes,
  Check,
  Compass,
  Copy,
  Cpu,
  Eye,
  Globe,
  HardDrive,
  Play,
  RefreshCw,
  Rocket,
  ShieldCheck,
  Square,
  Terminal,
  Trash2,
} from 'lucide-react';
import {
  AppStacksStatusResponse,
  LiveConnectionMode,
  fetchLiveAppStacksStatus,
  runLiveAppStacksAction,
} from '../../utils/liveHostClient';

interface AppStackDeployerPanelProps {
  connectionMode?: LiveConnectionMode;
  adminToken?: string | null;
  onRequireAuth?: () => void;
  onNotify: (msg: string) => void;
  initialViewMode?: 'guided' | 'expert';
}

const PREVIEW_STACKS: AppStacksStatusResponse = {
  ok: true,
  checkedAt: new Date().toISOString(),
  dockerAvailable: true,
  gpuDevices: ['/dev/dri/renderD128'],
  zfsPools: ['tank', 'nvme-fast'],
  catalog: [
    {
      id: 'immich',
      name: 'Immich Foto-Cloud',
      category: 'Fotos & KI',
      description: 'Selbstgehostete Google-Photos-Alternative mit Mobile-Backup, Gesichtserkennung & VAAPI/QuickSync-Transcoding.',
      defaultPort: 2283,
      zfsRecordsize: '1M',
      supportsGpu: true,
      defaultSubdomain: 'fotos.nas.local',
      images: ['ghcr.io/immich-app/immich-server:release', 'docker.io/tensorchord/pgvecto-rs:pg14-v0.2.0'],
    },
    {
      id: 'jellyfin',
      name: 'Jellyfin Medienserver',
      category: '4K Medien',
      description: 'Freier 4K-Medienserver für Filme, Serien & Musik mit Intel QuickSync / NVENC / VAAPI Hardware-Transcoding.',
      defaultPort: 8096,
      zfsRecordsize: '1M',
      supportsGpu: true,
      defaultSubdomain: 'media.nas.local',
      images: ['jellyfin/jellyfin:latest'],
    },
    {
      id: 'paperless-ngx',
      name: 'Paperless-ngx Dokumentenarchiv',
      category: 'Dokumente & OCR',
      description: 'Automatisches PDF-Archiv mit deutscher Volltext-OCR (Tesseract deu+eng), Posteingangs-Ordner & Tag-Regeln.',
      defaultPort: 8000,
      zfsRecordsize: '128K',
      supportsGpu: false,
      defaultSubdomain: 'docs.nas.local',
      images: ['ghcr.io/paperless-ngx/paperless-ngx:latest', 'docker.io/library/redis:7'],
    },
    {
      id: 'vaultwarden',
      name: 'Vaultwarden Passwort-Tresor',
      category: 'Sicherheit',
      description: 'Leichtgewichtiger Bitwarden-kompatibler Passwort-Manager in Rust mit minimalem RAM-Bedarf & Auto-TLS.',
      defaultPort: 8222,
      zfsRecordsize: '128K',
      supportsGpu: false,
      defaultSubdomain: 'vault.nas.local',
      images: ['vaultwarden/server:latest'],
    },
    {
      id: 'home-assistant',
      name: 'Home Assistant Smart-Home',
      category: 'Smart Home',
      description: 'Lokale Smart-Home-Zentrale für Zigbee, Matter, PV-Wechselrichter & USV-Automation ohne Cloud-Zwang.',
      defaultPort: 8123,
      zfsRecordsize: '128K',
      supportsGpu: false,
      defaultSubdomain: 'home.nas.local',
      images: ['ghcr.io/home-assistant/home-assistant:stable'],
    },
  ],
  deployed: [
    {
      id: 'jellyfin',
      name: 'Jellyfin Medienserver',
      port: 8096,
      subdomain: 'media.nas.local',
      dataPath: '/tank/apps/jellyfin',
      zfsDataset: 'tank/apps/jellyfin',
      enableGpu: true,
      proxyRegistered: true,
      composeFile: '/srv/arctis-stacks/jellyfin/docker-compose.yml',
      deployedAt: '2026-12-16T18:20:00Z',
      running: true,
    },
  ],
};

export const AppStackDeployerPanel: React.FC<AppStackDeployerPanelProps> = ({
  connectionMode = 'preview',
  adminToken = null,
  onRequireAuth,
  onNotify,
  initialViewMode = 'guided',
}) => {
  const isLive = connectionMode === 'live-host';
  const [viewMode, setViewMode] = useState<'guided' | 'expert'>(initialViewMode);
  const [data, setData] = useLiveDataState<AppStacksStatusResponse>(isLive, PREVIEW_STACKS);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [selectedId, setSelectedId] = useState('immich');
  const [port, setPort] = useState('2283');
  const [subdomain, setSubdomain] = useState('fotos.nas.local');
  const [zfsPool, setZfsPool] = useState('tank');
  const [createZfs, setCreateZfs] = useState(true);
  const [enableGpu, setEnableGpu] = useState(true);
  const [registerProxy, setRegisterProxy] = useState(true);
  const [includeInBackup, setIncludeInBackup] = useState(true);
  const [previewYaml, setPreviewYaml] = useState<string | null>(null);

  const selectedTemplate = data?.catalog.find((c) => c.id === selectedId) || data?.catalog[0];

  const refresh = useCallback(async () => {
    if (!isLive || !adminToken) return;
    setLoading(true);
    try {
      const res = await fetchLiveAppStacksStatus(adminToken);
      setData(res);
      if (res.zfsPools.length > 0 && !res.zfsPools.includes(zfsPool)) {
        setZfsPool(res.zfsPools[0]);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'App-Stack-Katalog konnte nicht geladen werden.');
    } finally {
      setLoading(false);
    }
  }, [adminToken, isLive, onNotify, setData, zfsPool]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const selectTemplate = (id: string) => {
    if (!data) return;
    const def = data.catalog.find((c) => c.id === id);
    if (!def) return;
    setSelectedId(id);
    setPort(String(def.defaultPort));
    setSubdomain(def.defaultSubdomain);
    setEnableGpu(def.supportsGpu && data.gpuDevices.length > 0);
    setPreviewYaml(null);
  };

  const generatedComposeAndEnv = useMemo(() => {
    if (!selectedTemplate) return { yaml: '', env: '' };
    const storagePath = createZfs && zfsPool ? `/${zfsPool}/apps/${selectedTemplate.id}` : `/srv/arctis-stacks/${selectedTemplate.id}/data`;
    const gpuBlock = enableGpu && selectedTemplate.supportsGpu ? '    devices:\n      - /dev/dri:/dev/dri\n' : '';
    const backupLabel = includeInBackup ? '      - "arctis.backup.enabled=true"\n      - "arctis.backup.schedule=daily"\n' : '';
    const proxyLabel = registerProxy ? `      - "arctis.proxy.domain=${subdomain.trim() || selectedTemplate.defaultSubdomain}"\n      - "arctis.proxy.tls=auto-local-ca"\n` : '';
    const yaml = `services:\n  ${selectedTemplate.id}:\n    image: ${selectedTemplate.images[0]}\n    container_name: arctis-${selectedTemplate.id}\n    restart: unless-stopped\n${gpuBlock}    ports:\n      - "${Number(port) || selectedTemplate.defaultPort}:${selectedTemplate.defaultPort}"\n    volumes:\n      - ${storagePath}:/data\n    labels:\n${backupLabel}${proxyLabel}    env_file:\n      - .env`;
    const env = [
      `TZ=Europe/Berlin`,
      `PUID=1000`,
      `PGID=1000`,
      `ARCTIS_APP_DOMAIN=${subdomain.trim() || selectedTemplate.defaultSubdomain}`,
      `ARCTIS_DATA_PATH=${storagePath}`,
      `ARCTIS_BACKUP_INCLUDE=${includeInBackup ? 'true' : 'false'}`,
      selectedTemplate.id === 'paperless-ngx' ? `PAPERLESS_OCR_LANGUAGE=deu+eng` : '',
      selectedTemplate.id === 'vaultwarden' ? `DOMAIN=https://${subdomain.trim() || selectedTemplate.defaultSubdomain}` : '',
    ]
      .filter(Boolean)
      .join('\n');
    return { yaml, env };
  }, [createZfs, enableGpu, includeInBackup, port, registerProxy, selectedTemplate, subdomain, zfsPool]);

  const handleDeploy = async (dryRun: boolean) => {
    if (!selectedTemplate) return;
    if (isLive && !adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusy(dryRun ? 'preview' : 'deploy');
    try {
      const payload = {
        action: 'deploy_stack',
        stackId: selectedId,
        port: Number(port) || selectedTemplate.defaultPort,
        subdomain: subdomain.trim(),
        zfsPool,
        createZfsDataset: createZfs,
        enableGpu: enableGpu && selectedTemplate.supportsGpu,
        registerProxy,
        includeInBackup,
        dryRun,
      };
      if (isLive && adminToken) {
        const res = await runLiveAppStacksAction(adminToken, payload);
        setData(res.status);
        if (res.previewYaml) setPreviewYaml(res.previewYaml);
        onNotify(res.message);
      } else {
        if (dryRun) {
          setPreviewYaml(generatedComposeAndEnv.yaml);
          onNotify(`Compose-Vorschau für ${selectedTemplate.name} erzeugt.`);
        } else {
          setData((prev) => ({
            ...prev,
            deployed: [
              {
                id: selectedId,
                name: selectedTemplate.name,
                port: payload.port,
                subdomain: payload.subdomain,
                dataPath: createZfs ? `/${zfsPool}/apps/${selectedId}` : `/srv/arctis-stacks/${selectedId}/data`,
                zfsDataset: createZfs ? `${zfsPool}/apps/${selectedId}` : null,
                enableGpu: payload.enableGpu,
                proxyRegistered: registerProxy,
                composeFile: `/srv/arctis-stacks/${selectedId}/docker-compose.yml`,
                deployedAt: new Date().toISOString(),
                running: true,
              },
              ...prev.deployed.filter((d) => d.id !== selectedId),
            ],
          }));
          onNotify(
            `${selectedTemplate.name} bereitgestellt (${createZfs ? `ZFS ${zfsPool}/apps/${selectedId}` : 'Host-Pfad'}${registerProxy ? ' · Auto-TLS-Proxy' : ''}${includeInBackup ? ' · Backup-Tag aktiv' : ''}).`
          );
        }
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Bereitstellung fehlgeschlagen.');
    } finally {
      setBusy(null);
    }
  };

  const handleLifecycle = async (stackId: string, action: 'start_stack' | 'stop_stack' | 'remove_stack') => {
    if (isLive && !adminToken) {
      onRequireAuth?.();
      return;
    }
    setBusy(`${action}-${stackId}`);
    try {
      if (isLive && adminToken) {
        const res = await runLiveAppStacksAction(adminToken, { action, stackId });
        setData(res.status);
        onNotify(res.message);
      } else {
        setData((prev) => ({
          ...prev,
          deployed:
            action === 'remove_stack'
              ? prev.deployed.filter((d) => d.id !== stackId)
              : prev.deployed.map((d) => (d.id === stackId ? { ...d, running: action === 'start_stack' } : d)),
        }));
        onNotify(`Stack-Aktion (${action}) ausgeführt.`);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Stack-Aktion fehlgeschlagen.');
    } finally {
      setBusy(null);
    }
  };

  const copySnippet = (key: string, text: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(text);
    }
    setCopiedKey(key);
    onNotify('In die Zwischenablage kopiert.');
    setTimeout(() => setCopiedKey(null), 1800);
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
      <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.1] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white inline-flex items-center gap-2">
              <Rocket className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              1-Klick App-Blueprints (Immich · Jellyfin · Paperless · Vaultwarden)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Kuratierte Self-Hosting-Blueprints mit optimierter ZFS-Recordsize, /dev/dri-GPU-Passthrough, Nginx Auto-TLS-Proxy und automatischem Backup-Tag.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-slate-200 dark:border-white/[0.12] p-0.5 bg-slate-50 dark:bg-[#141414]">
              <button
                type="button"
                onClick={() => setViewMode('guided')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                  viewMode === 'guided'
                    ? 'bg-[#0067C0] dark:bg-[#0078D4] text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Compass className="w-3.5 h-3.5" />
                Ansicht 1: Blueprint-Assistent
              </button>
              <button
                type="button"
                onClick={() => setViewMode('expert')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                  viewMode === 'expert'
                    ? 'bg-[#0067C0] dark:bg-[#0078D4] text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Terminal className="w-3.5 h-3.5" />
                Ansicht 2: Compose &amp; .env
              </button>
            </div>
            <button
              type="button"
              onClick={() => void refresh()}
              disabled={loading}
              className="p-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] hover:bg-slate-50 dark:hover:bg-white/[0.06]"
              title="Aktualisieren"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Blueprint Selector Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          {data.catalog.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              onClick={() => selectTemplate(tpl.id)}
              className={`p-3 rounded-lg border text-left transition-colors ${
                selectedId === tpl.id
                  ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/[0.05] dark:bg-[#4CC2FF]/[0.08]'
                  : 'border-slate-200 dark:border-white/[0.08] hover:bg-slate-50 dark:hover:bg-white/[0.04]'
              }`}
            >
              <div className="text-xs font-semibold text-slate-900 dark:text-white">{tpl.name}</div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {tpl.category} · ZFS {tpl.zfsRecordsize}
              </div>
              <div className="mt-1.5 font-mono text-[10px] text-slate-400">
                Port {tpl.defaultPort} {tpl.supportsGpu ? '· GPU' : '· TLS'}
              </div>
            </button>
          ))}
        </div>

        {selectedTemplate && viewMode === 'guided' && (
          <div className="pt-4 border-t border-slate-100 dark:border-white/[0.08] space-y-3">
            <p className="text-xs text-slate-600 dark:text-slate-300">{selectedTemplate.description}</p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <label className="space-y-1">
                <span className="text-slate-500">Host-Port</span>
                <input
                  type="number"
                  min="1024"
                  max="65535"
                  value={port}
                  onChange={(e) => setPort(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#141414] font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-500">HTTPS-Subdomain (Nginx Auto-TLS)</span>
                <input
                  type="text"
                  value={subdomain}
                  onChange={(e) => setSubdomain(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#141414] font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-500">ZFS Ziel-Pool (recordsize={selectedTemplate.zfsRecordsize})</span>
                <select
                  value={zfsPool}
                  onChange={(e) => setZfsPool(e.target.value)}
                  disabled={!createZfs || data.zfsPools.length === 0}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#141414] font-mono"
                >
                  {data.zfsPools.length === 0 ? (
                    <option value="">Kein ZFS-Pool (Host-Ordner nutzen)</option>
                  ) : (
                    data.zfsPools.map((p) => (
                      <option key={p} value={p}>
                        {p}/apps/{selectedTemplate.id}
                      </option>
                    ))
                  )}
                </select>
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 text-xs pt-1">
              <div className="flex flex-wrap items-center gap-4 text-slate-600 dark:text-slate-300">
                <label className="inline-flex items-center gap-1.5">
                  <input type="checkbox" checked={createZfs} onChange={(e) => setCreateZfs(e.target.checked)} />
                  <HardDrive className="w-3.5 h-3.5 text-slate-400" />
                  <span>Optimiertes ZFS-Dataset</span>
                </label>
                {selectedTemplate.supportsGpu && (
                  <label className="inline-flex items-center gap-1.5">
                    <input type="checkbox" checked={enableGpu} onChange={(e) => setEnableGpu(e.target.checked)} />
                    <Cpu className="w-3.5 h-3.5 text-slate-400" />
                    <span>GPU-Transcoding (/dev/dri)</span>
                  </label>
                )}
                <label className="inline-flex items-center gap-1.5">
                  <input type="checkbox" checked={registerProxy} onChange={(e) => setRegisterProxy(e.target.checked)} />
                  <Globe className="w-3.5 h-3.5 text-slate-400" />
                  <span>Nginx Auto-TLS-Proxy</span>
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <input type="checkbox" checked={includeInBackup} onChange={(e) => setIncludeInBackup(e.target.checked)} />
                  <ShieldCheck className="w-3.5 h-3.5 text-slate-400" />
                  <span>In Backup-Plan aufnehmen</span>
                </label>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleDeploy(true)}
                  disabled={busy !== null}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/[0.12] hover:bg-slate-50 dark:hover:bg-white/[0.06] inline-flex items-center gap-1.5"
                >
                  <Eye className="w-3.5 h-3.5" />
                  Compose-Vorschau
                </button>
                <button
                  type="button"
                  onClick={() => void handleDeploy(false)}
                  disabled={busy !== null}
                  className="px-3.5 py-1.5 rounded-lg text-xs font-medium bg-[#0067C0] hover:bg-[#0057a3] text-white inline-flex items-center gap-1.5"
                >
                  <Rocket className="w-3.5 h-3.5" />
                  {busy === 'deploy' ? 'Stelle bereit…' : '1-Klick bereitstellen'}
                </button>
              </div>
            </div>

            {previewYaml && (
              <pre className="p-3 rounded-lg bg-slate-950 text-slate-100 border border-white/[0.1] font-mono text-[11px] overflow-x-auto">
                {previewYaml}
              </pre>
            )}
          </div>
        )}

        {/* Ansicht 2: Experten Compose-YAML, .env & Docker CLI Befehle */}
        {selectedTemplate && viewMode === 'expert' && (
          <div className="pt-4 border-t border-slate-100 dark:border-white/[0.08] space-y-4">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-900 dark:text-white font-mono">
                    docker-compose.yml ({selectedTemplate.id})
                  </span>
                  <button
                    type="button"
                    onClick={() => copySnippet('yaml', generatedComposeAndEnv.yaml)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-white/[0.14] text-[11px]"
                  >
                    {copiedKey === 'yaml' ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                    Kopieren
                  </button>
                </div>
                <pre className="p-3 rounded-lg bg-slate-950 text-slate-100 border border-white/[0.1] font-mono text-[11px] overflow-x-auto leading-relaxed">
                  {generatedComposeAndEnv.yaml}
                </pre>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-900 dark:text-white font-mono">.env Konfiguration</span>
                  <button
                    type="button"
                    onClick={() => copySnippet('env', generatedComposeAndEnv.env)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-white/[0.14] text-[11px]"
                  >
                    {copiedKey === 'env' ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                    Kopieren
                  </button>
                </div>
                <pre className="p-3 rounded-lg bg-slate-950 text-slate-100 border border-white/[0.1] font-mono text-[11px] overflow-x-auto leading-relaxed">
                  {generatedComposeAndEnv.env}
                </pre>
                <div className="p-2.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#111111] flex items-center justify-between gap-2 text-xs">
                  <code className="font-mono text-[11px] text-[#0067C0] dark:text-[#4CC2FF] truncate">
                    docker compose -f /srv/arctis-stacks/{selectedTemplate.id}/docker-compose.yml up -d
                  </code>
                  <button
                    type="button"
                    onClick={() =>
                      copySnippet(
                        'cli',
                        `docker compose -f /srv/arctis-stacks/${selectedTemplate.id}/docker-compose.yml up -d`
                      )
                    }
                    className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-white/[0.14] text-[11px]"
                  >
                    {copiedKey === 'cli' ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                    CLI
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.1] rounded-xl p-5">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white inline-flex items-center gap-2 mb-3">
          <Boxes className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
          Bereitgestellte App-Stacks ({data.deployed.length})
        </h3>
        {data.deployed.length === 0 ? (
          <p className="text-xs text-slate-500">Noch keine 1-Klick-Stacks über den Deployer ausgerollt.</p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-white/[0.06] text-xs">
            {data.deployed.map((s) => (
              <div key={s.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-semibold text-slate-900 dark:text-white">
                    {s.name}{' '}
                    <span
                      className={`font-mono text-[11px] ${
                        s.running ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500'
                      }`}
                    >
                      · {s.running ? 'Läuft' : 'Gestoppt'}
                    </span>
                  </div>
                  <div className="font-mono text-[11px] text-slate-500 truncate">
                    Port {s.port} · {s.subdomain} · {s.zfsDataset ? `ZFS ${s.zfsDataset}` : s.dataPath}
                    {s.enableGpu ? ' · GPU' : ''}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  {s.running ? (
                    <button
                      type="button"
                      onClick={() => void handleLifecycle(s.id, 'stop_stack')}
                      className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-white/[0.12] hover:bg-slate-50 dark:hover:bg-white/[0.06] inline-flex items-center gap-1"
                    >
                      <Square className="w-3 h-3" />
                      Stopp
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleLifecycle(s.id, 'start_stack')}
                      className="px-2.5 py-1 rounded-md border border-emerald-300 dark:border-emerald-500/35 text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1"
                    >
                      <Play className="w-3 h-3" />
                      Start
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleLifecycle(s.id, 'remove_stack')}
                    className="p-1.5 rounded-md text-slate-400 hover:text-rose-600"
                    title="Stack entfernen (Daten bleiben erhalten)"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
