import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import { sha256HexSync } from './systemHandoverPassport';

export type GpuAccelerationProfile = 'intel-quicksync' | 'amd-vaapi' | 'nvidia-nvenc' | 'cpu-only';

export interface SelfHostedAppBlueprint {
  id: 'immich' | 'jellyfin' | 'nextcloud' | 'paperless-ngx' | 'vaultwarden' | 'ollama';
  name: string;
  category: 'Medien & KI' | 'Fotos & Cloud' | 'Dokumente & Tresor';
  tagline: string;
  image: string;
  internalPort: number;
  defaultSubdomain: string;
  zfsRecordsize: '16K' | '128K' | '1M';
  zfsCompression: 'lz4' | 'zstd';
  supportsGpu: boolean;
  gpuWorkloadNote: string;
  minRamGb: number;
  datasets: string[];
}

export const SELFHOSTED_APP_CATALOG: SelfHostedAppBlueprint[] = [
  {
    id: 'jellyfin',
    name: 'Jellyfin Media Server',
    category: 'Medien & KI',
    tagline: '4K HDR Hardware-Transcoding mit Intel QuickSync, AMD VAAPI oder NVIDIA NVENC',
    image: 'jellyfin/jellyfin:latest',
    internalPort: 8096,
    defaultSubdomain: 'media',
    zfsRecordsize: '1M',
    zfsCompression: 'lz4',
    supportsGpu: true,
    gpuWorkloadNote: 'AV1 / HEVC 10-Bit Tone-Mapping via /dev/dri/renderD128 oder NVENC',
    minRamGb: 2,
    datasets: ['config', 'cache', 'transcode'],
  },
  {
    id: 'immich',
    name: 'Immich Photo & ML Hub',
    category: 'Fotos & Cloud',
    tagline: 'Eigene Foto- & Video-Mediathek mit lokaler KI-Gesichts- und Motiv-Erkennung',
    image: 'ghcr.io/immich-app/immich-server:release',
    internalPort: 2283,
    defaultSubdomain: 'fotos',
    zfsRecordsize: '1M',
    zfsCompression: 'lz4',
    supportsGpu: true,
    gpuWorkloadNote: 'OpenVINO / CUDA / ROCm für Machine-Learning & Video-Transcoding',
    minRamGb: 4,
    datasets: ['library', 'postgres', 'ml-cache'],
  },
  {
    id: 'ollama',
    name: 'Ollama + OpenWebUI',
    category: 'Medien & KI',
    tagline: 'Lokale Sprachmodelle im Heimnetz ohne Cloud-Abhängigkeit',
    image: 'ollama/ollama:latest',
    internalPort: 11434,
    defaultSubdomain: 'ai',
    zfsRecordsize: '1M',
    zfsCompression: 'lz4',
    supportsGpu: true,
    gpuWorkloadNote: 'Dedizierter VRAM-Durchgriff (CUDA / ROCm / Intel SYCL)',
    minRamGb: 8,
    datasets: ['models', 'webui-data'],
  },
  {
    id: 'nextcloud',
    name: 'Nextcloud Hub',
    category: 'Fotos & Cloud',
    tagline: 'Dateisynchronisation, Kalender, Kontakte & Collabora-Dokumente auf ZFS',
    image: 'nextcloud:stable-fpm',
    internalPort: 8080,
    defaultSubdomain: 'cloud',
    zfsRecordsize: '128K',
    zfsCompression: 'zstd',
    supportsGpu: true,
    gpuWorkloadNote: 'Optionales Video-Preview-Transcoding über VAAPI/QuickSync',
    minRamGb: 2,
    datasets: ['html', 'data', 'db'],
  },
  {
    id: 'paperless-ngx',
    name: 'Paperless-ngx DMS',
    category: 'Dokumente & Tresor',
    tagline: 'Volltext-OCR, automatische Beleg-Verschlagwortung & revisionssicheres Archiv',
    image: 'ghcr.io/paperless-ngx/paperless-ngx:latest',
    internalPort: 8000,
    defaultSubdomain: 'docs',
    zfsRecordsize: '128K',
    zfsCompression: 'zstd',
    supportsGpu: false,
    gpuWorkloadNote: 'Multi-Core CPU OCR (Tesseract) mit ZFS-Zstd-Kompression',
    minRamGb: 2,
    datasets: ['consume', 'media', 'data'],
  },
  {
    id: 'vaultwarden',
    name: 'Vaultwarden Passwort-Tresor',
    category: 'Dokumente & Tresor',
    tagline: 'Bitwarden-kompatibler Passwort- & Passkey-Server mit minimalem RAM-Bedarf',
    image: 'vaultwarden/server:latest',
    internalPort: 80,
    defaultSubdomain: 'vault',
    zfsRecordsize: '16K',
    zfsCompression: 'zstd',
    supportsGpu: false,
    gpuWorkloadNote: 'SQLite-optimiertes 16K-Dataset mit täglicher ZFS-Snapshot-Sicherung',
    minRamGb: 1,
    datasets: ['data', 'backups'],
  },
];

export const GPU_PROFILE_META: Record<
  GpuAccelerationProfile,
  { label: string; deviceSnippet: string; envLines: string[]; estimatedWatts: number }
> = {
  'intel-quicksync': {
    label: 'Intel QuickSync (/dev/dri)',
    deviceSnippet: '    devices:\n      - /dev/dri/renderD128:/dev/dri/renderD128\n      - /dev/dri/card0:/dev/dri/card0',
    envLines: ['LIBVA_DRIVER_NAME=iHD', 'QSV_LOW_POWER=1'],
    estimatedWatts: 11,
  },
  'amd-vaapi': {
    label: 'AMD VAAPI / ROCm',
    deviceSnippet: '    devices:\n      - /dev/dri:/dev/dri\n      - /dev/kfd:/dev/kfd',
    envLines: ['LIBVA_DRIVER_NAME=radeonsi', 'HSA_OVERRIDE_GFX_VERSION=10.3.0'],
    estimatedWatts: 18,
  },
  'nvidia-nvenc': {
    label: 'NVIDIA NVENC / CUDA',
    deviceSnippet:
      '    deploy:\n      resources:\n        reservations:\n          devices:\n            - driver: nvidia\n              count: 1\n              capabilities: [gpu, video, compute]',
    envLines: ['NVIDIA_VISIBLE_DEVICES=all', 'NVIDIA_DRIVER_CAPABILITIES=compute,video,utility'],
    estimatedWatts: 34,
  },
  'cpu-only': {
    label: 'CPU-Only (Software)',
    deviceSnippet: '    # Kein dediziertes GPU-Passthrough aktiv',
    envLines: ['ARCTIS_HW_ACCEL=disabled'],
    estimatedWatts: 0,
  },
};

export interface GeneratedSelfHostedBundle {
  zfsCommands: string;
  composeYaml: string;
  caddyRoute: string;
  fullText: string;
  sha256: string;
}

export function buildSelfHostedBundle(
  app: SelfHostedAppBlueprint,
  poolName: string,
  domain: string,
  gpuProfile: GpuAccelerationProfile,
  wanEnabled: boolean
): GeneratedSelfHostedBundle {
  const safePool = poolName.replace(/[^a-zA-Z0-9._-]/g, '') || 'tank';
  const safeDomain = domain.trim().toLowerCase().replace(/[^a-z0-9.-]/g, '') || `${app.defaultSubdomain}.lan.arctis.local`;
  const gpuMeta = GPU_PROFILE_META[gpuProfile];
  const baseDs = `${safePool}/apps/${app.id}`;

  const zfsCommands = [
    `# ZFS-Dataset-Layout für ${app.name} (${app.zfsRecordsize}, ${app.zfsCompression})`,
    `zfs create -p -o compression=${app.zfsCompression} -o atime=off ${baseDs}`,
    ...app.datasets.map(
      (sub) =>
        `zfs create -p -o recordsize=${app.zfsRecordsize} -o compression=${app.zfsCompression} ${baseDs}/${sub}`
    ),
  ].join('\n');

  const composeYaml = [
    `services:`,
    `  ${app.id}:`,
    `    image: ${app.image}`,
    `    container_name: arctis-${app.id}`,
    `    restart: unless-stopped`,
    `    ports:`,
    `      - "127.0.0.1:${app.internalPort}:${app.internalPort}"`,
    `    environment:`,
    `      - TZ=Europe/Berlin`,
    ...gpuMeta.envLines.map((e) => `      - ${e}`),
    `    volumes:`,
    ...app.datasets.map((sub) => `      - /${baseDs}/${sub}:/${sub}`),
    app.supportsGpu ? gpuMeta.deviceSnippet : '    # CPU-optimierter Dienst (kein GPU-Device benötigt)',
  ].join('\n');

  const caddyRoute = [
    `${safeDomain} {`,
    wanEnabled ? `  # WAN-Schutz: ACME TLS + Security-Header` : `  tls internal`,
    `  reverse_proxy 127.0.0.1:${app.internalPort}`,
    `  header Strict-Transport-Security "max-age=31536000; includeSubDomains"`,
    `}`,
  ].join('\n');

  const unsigned = [
    '========================================================================',
    `  ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — Self-Hosted App Blueprint`,
    '========================================================================',
    `App: ${app.name} (${app.id}) | Pool: ${safePool} | GPU-Profil: ${gpuMeta.label}`,
    `Domain: ${safeDomain} | Freigabe: ${wanEnabled ? 'WAN (Rate-Limited)' : 'Nur LAN'}`,
    '',
    '--- ZFS-Provisionierung ---',
    zfsCommands,
    '',
    '--- Docker Compose ---',
    composeYaml,
    '',
    '--- Reverse-Proxy (Caddy) ---',
    caddyRoute,
  ].join('\n');
  const sha256 = sha256HexSync(unsigned);
  return {
    zfsCommands,
    composeYaml,
    caddyRoute,
    fullText: `${unsigned}\n\nSHA-256: ${sha256}\n`,
    sha256,
  };
}
