import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import { sha256HexSync } from './systemHandoverPassport';

export type MediaOcrPipelineMode = 'photo-dedupe' | 'raw-preview' | 'paperless-ocr' | 'media-healthcheck';

export interface MediaOcrPipelineRule {
  id: string;
  name: string;
  mode: MediaOcrPipelineMode;
  watchPath: string;
  schedule: string;
  processedCount: number;
  savedGb: number;
  enabled: boolean;
}

export interface MediaOcrPipelineSummary {
  totalRules: number;
  enabledRules: number;
  totalProcessed: number;
  totalSavedGb: number;
}

export const DEFAULT_MEDIA_OCR_RULES: MediaOcrPipelineRule[] = [
  {
    id: 'pipe-photo-dedupe',
    name: 'Foto-Duplikate & EXIF-Jahresordner',
    mode: 'photo-dedupe',
    watchPath: '/tank/photos/inbox',
    schedule: 'Täglich 02:30 (Ruhezeit)',
    processedCount: 1428,
    savedGb: 18.4,
    enabled: true,
  },
  {
    id: 'pipe-raw-preview',
    name: 'RAW/HEIC-Vorschaubilder (lokal)',
    mode: 'raw-preview',
    watchPath: '/tank/photos/raw',
    schedule: 'Alle 6 Stunden',
    processedCount: 386,
    savedGb: 2.1,
    enabled: true,
  },
  {
    id: 'pipe-paperless-ocr',
    name: 'PDF- & Beleg-OCR (Tesseract DE/EN)',
    mode: 'paperless-ocr',
    watchPath: '/tank/documents/inbox',
    schedule: 'Alle 15 Minuten',
    processedCount: 614,
    savedGb: 1.3,
    enabled: true,
  },
  {
    id: 'pipe-media-health',
    name: 'Video- & Audio-Container-Prüfung (FFmpeg)',
    mode: 'media-healthcheck',
    watchPath: '/tank/media',
    schedule: 'Sonntags 04:00',
    processedCount: 215,
    savedGb: 0.4,
    enabled: false,
  },
];

const ALLOWED_MEDIA_PREFIXES = ['/tank', '/mnt', '/srv', '/home', '/data'];

export function isAllowedMediaWatchPath(watchPath: string): boolean {
  const clean = String(watchPath || '').trim();
  if (!clean || clean.includes('..') || /[\s;&|`$<>]/.test(clean)) return false;
  return ALLOWED_MEDIA_PREFIXES.some((prefix) => clean === prefix || clean.startsWith(`${prefix}/`));
}

export function evaluateMediaPipelineSummary(rules: MediaOcrPipelineRule[]): MediaOcrPipelineSummary {
  return {
    totalRules: rules.length,
    enabledRules: rules.filter((r) => r.enabled).length,
    totalProcessed: rules.reduce((acc, r) => acc + Math.max(0, Number(r.processedCount) || 0), 0),
    totalSavedGb: Number(rules.reduce((acc, r) => acc + Math.max(0, Number(r.savedGb) || 0), 0).toFixed(1)),
  };
}

export function generateMediaOcrTimerScript(rules: MediaOcrPipelineRule[]): string {
  const active = rules.filter((r) => r.enabled);
  const lines = [
    `# ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — Lokale Foto-, Medien- & OCR-Pipeline`,
    '# 100 % lokal auf dem NAS — kein Cloud-Upload, keine Telemetrie.',
    'set -euo pipefail',
  ];
  for (const rule of active) {
    const safePath = isAllowedMediaWatchPath(rule.watchPath) ? rule.watchPath : '/tank/inbox';
    if (rule.mode === 'paperless-ocr') {
      lines.push(`# [${rule.name}] PDF/Beleg-OCR mit ocrmypdf (DE+EN)`);
      lines.push(`find "${safePath}" -maxdepth 2 -name "*.pdf" -exec ocrmypdf --skip-text -l deu+eng {} {} \\;`);
    } else if (rule.mode === 'photo-dedupe') {
      lines.push(`# [${rule.name}] Foto-Duplikate & EXIF-Sortierung`);
      lines.push(`exiftool -r -d "${safePath}/../%Y/%m" "-directory<DateTimeOriginal" "${safePath}"`);
    } else if (rule.mode === 'raw-preview') {
      lines.push(`# [${rule.name}] Lokale RAW/HEIC-Vorschaubilder`);
      lines.push(`find "${safePath}" -maxdepth 2 \\( -iname "*.dng" -o -iname "*.heic" \\) -exec magick {} -resize 1920x1920\\> {}.preview.jpg \\;`);
    } else {
      lines.push(`# [${rule.name}] Medien-Integritätsprüfung`);
      lines.push(`find "${safePath}" -maxdepth 2 -name "*.mkv" -exec ffprobe -v error -show_format {} \\;`);
    }
  }
  return lines.join('\n');
}

export function buildLocalMediaOcrEvidenceReport(
  hostname: string,
  rules: MediaOcrPipelineRule[]
): { filename: string; text: string; sha256: string } {
  const summary = evaluateMediaPipelineSummary(rules);
  const unsigned = [
    '========================================================================',
    `  ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — Lokale Foto-, Medien- & OCR-Pipeline`,
    '========================================================================',
    `Host: ${hostname} | Aktive Regeln: ${summary.enabledRules}/${summary.totalRules} | Verarbeitet: ${summary.totalProcessed} Dateien | Gespart: ${summary.totalSavedGb} GB`,
    '--- Pipeline-Regeln (100 % lokal) ---',
    ...rules.map(
      (r) => `  [${r.enabled ? 'AKTIV' : 'AUS  '}] ${r.name} (${r.mode}) -> ${r.watchPath} | Zeitplan: ${r.schedule} | ${r.processedCount} Dateien (${r.savedGb} GB)`
    ),
  ].join('\n');
  const sha256 = sha256HexSync(unsigned);
  return {
    filename: `arctisos-local-media-ocr-${hostname}.txt`,
    text: `${unsigned}\nSHA-256: ${sha256}\n`,
    sha256,
  };
}
