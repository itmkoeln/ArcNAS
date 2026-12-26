import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import { sha256HexSync } from './systemHandoverPassport';

export type NvrDetectorType = 'coral-usb' | 'intel-openvino' | 'nvidia-tensorrt' | 'cpu-fallback';
export type NvrRecordMode = 'motion-and-objects' | 'continuous-24x7' | 'alerts-only';

export interface NvrCameraSlot {
  id: string;
  name: string;
  rtspUrl: string;
  resolution: '1080p' | '1440p' | '4k';
  fps: number;
  bitrateMbps: number;
  recordMode: NvrRecordMode;
  retentionDays: number;
  zfsDataset: string;
  privacyZoneEnabled: boolean;
  enabled: boolean;
}

export const DEFAULT_NVR_CAMERAS: NvrCameraSlot[] = [
  {
    id: 'cam-front-gate',
    name: 'Hauseingang Nord',
    rtspUrl: 'rtsp://192.168.10.81:554/h265Preview_01_main',
    resolution: '4k',
    fps: 20,
    bitrateMbps: 6.5,
    recordMode: 'motion-and-objects',
    retentionDays: 14,
    zfsDataset: 'tank/nvr-recordings/front-gate',
    privacyZoneEnabled: true,
    enabled: true,
  },
  {
    id: 'cam-garage-drive',
    name: 'Einfahrt & Garage',
    rtspUrl: 'rtsp://192.168.10.82:554/stream1',
    resolution: '1440p',
    fps: 15,
    bitrateMbps: 4.0,
    recordMode: 'continuous-24x7',
    retentionDays: 10,
    zfsDataset: 'tank/nvr-recordings/garage',
    privacyZoneEnabled: true,
    enabled: true,
  },
  {
    id: 'cam-garden-south',
    name: 'Garten Süd (PoE)',
    rtspUrl: 'rtsp://192.168.10.83:554/stream1',
    resolution: '1080p',
    fps: 15,
    bitrateMbps: 2.5,
    recordMode: 'alerts-only',
    retentionDays: 21,
    zfsDataset: 'tank/nvr-recordings/garden',
    privacyZoneEnabled: false,
    enabled: true,
  },
];

export function isAllowedLanRtspUrl(rawUrl: string): boolean {
  const clean = String(rawUrl || '').trim();
  if (!clean || clean.length > 220) return false;
  let parsed: URL;
  try {
    parsed = new URL(clean);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'rtsp:' && parsed.protocol !== 'rtsps:') return false;
  const host = parsed.hostname;
  if (!host || host === 'localhost' || host === '127.0.0.1' || host === '169.254.169.254') return false;
  const parts = host.split('.').map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return false;
  }
  const [a, b] = parts;
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

export function isSafeNvrDatasetPath(dataset: string): boolean {
  const clean = String(dataset || '').trim();
  if (!clean || clean.includes('..') || clean.startsWith('/') || clean.length > 96) return false;
  return /^[a-zA-Z0-9_.-]+(?:\/[a-zA-Z0-9_.-]+)+$/.test(clean);
}

export function estimateNvrStorageFootprint(cameras: NvrCameraSlot[]): {
  activeCount: number;
  totalBitrateMbps: number;
  estimatedGbPerDay: number;
  estimatedTotalQuotaGb: number;
} {
  const active = cameras.filter((c) => c.enabled);
  const totalBitrateMbps = Number(active.reduce((sum, c) => sum + c.bitrateMbps, 0).toFixed(1));
  let estimatedGbPerDay = 0;
  let estimatedTotalQuotaGb = 0;
  for (const cam of active) {
    const dutyFactor =
      cam.recordMode === 'continuous-24x7' ? 1.0 : cam.recordMode === 'motion-and-objects' ? 0.35 : 0.12;
    const gbDay = ((cam.bitrateMbps * 86400) / 8 / 1024) * dutyFactor;
    estimatedGbPerDay += gbDay;
    estimatedTotalQuotaGb += gbDay * cam.retentionDays;
  }
  return {
    activeCount: active.length,
    totalBitrateMbps,
    estimatedGbPerDay: Math.round(estimatedGbPerDay),
    estimatedTotalQuotaGb: Math.round(estimatedTotalQuotaGb),
  };
}

export function generateFrigateYamlConfig(
  cameras: NvrCameraSlot[],
  detector: NvrDetectorType
): string {
  const detectorBlock =
    detector === 'coral-usb'
      ? ['detectors:', '  coral:', '    type: edgetpu', '    device: usb']
      : detector === 'intel-openvino'
        ? ['detectors:', '  ov:', '    type: openvino', '    device: GPU']
        : detector === 'nvidia-tensorrt'
          ? ['detectors:', '  tensorrt:', '    type: tensorrt', '    device: 0']
          : ['detectors:', '  cpu1:', '    type: cpu', '    num_threads: 4'];

  const lines = [
    `# ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — Lokale Frigate NVR-Konfiguration`,
    'mqtt:',
    '  enabled: true',
    '  host: 127.0.0.1',
    '  port: 1883',
    ...detectorBlock,
    'cameras:',
  ];
  for (const cam of cameras.filter((c) => c.enabled)) {
    const safeKey = cam.id.replace(/[^a-zA-Z0-9_-]/g, '_');
    lines.push(
      `  ${safeKey}:`,
      '    ffmpeg:',
      '      inputs:',
      `        - path: ${cam.rtspUrl}`,
      '          roles: [detect, record]',
      '    record:',
      '      enabled: true',
      '      retain:',
      `        days: ${cam.retentionDays}`,
      `        mode: ${cam.recordMode === 'continuous-24x7' ? 'all' : 'motion'}`,
      '    objects:',
      '      track: [person, car, package, bicycle]'
    );
  }
  return lines.join('\n');
}

export function buildNvrFrigateEvidenceReport(
  hostname: string,
  cameras: NvrCameraSlot[],
  detector: NvrDetectorType
): { filename: string; text: string; sha256: string } {
  const stats = estimateNvrStorageFootprint(cameras);
  const text = [
    `ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — Lokales NVR- & Frigate-Aufnahme-Audit`,
    `Host: ${hostname} · Detektor: ${detector} · Aktive Kameras: ${stats.activeCount} · Bitrate: ${stats.totalBitrateMbps} Mbit/s`,
    `Geschätzter Speicherbedarf: ~${stats.estimatedGbPerDay} GB/Tag · ZFS-Retention-Budget: ~${stats.estimatedTotalQuotaGb} GB`,
    '',
    ...cameras.map(
      (c) => `- ${c.name} (${c.resolution} @ ${c.fps}fps) · ${c.recordMode} · ${c.retentionDays}d · Dataset: ${c.zfsDataset} · Privacy-Zone: ${c.privacyZoneEnabled ? 'AN' : 'AUS'}`
    ),
  ].join('\n');
  return {
    filename: `arctisos-nvr-frigate-audit-${hostname}.txt`,
    text,
    sha256: sha256HexSync(text),
  };
}
