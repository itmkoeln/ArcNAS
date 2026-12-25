import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import { sha256HexSync } from './systemHandoverPassport';

export type LocalSearchItemKind = 'photo' | 'pdf' | 'share';

export interface LocalSearchDocument {
  id: string;
  path: string;
  title: string;
  kind: LocalSearchItemKind;
  shareName: string;
  sizeMb: number;
  modifiedIso: string;
  tags: string[];
  snippet: string;
}

export const DEFAULT_LOCAL_SEARCH_SCOPES: string[] = [
  '/tank/photos',
  '/tank/documents',
  '/srv/shares/team',
];

export const SEED_LOCAL_SEARCH_INDEX: LocalSearchDocument[] = [
  {
    id: 'idx-1',
    path: '/tank/documents/Steuer_2026_Belege.pdf',
    title: 'Steuer_2026_Belege.pdf',
    kind: 'pdf',
    shareName: 'Dokumente',
    sizeMb: 14.8,
    modifiedIso: '2026-12-22T11:20:00Z',
    tags: ['OCR', 'Finanzen', '2026'],
    snippet: 'OCR-Volltext: PV-Einspeisevergütung, Hardware-Abschreibung ArctisOS NAS und Handwerkerrechnung.',
  },
  {
    id: 'idx-2',
    path: '/tank/photos/2026/Norwegen_Fjord_0412.jpg',
    title: 'Norwegen_Fjord_0412.jpg',
    kind: 'photo',
    shareName: 'Fotos',
    sizeMb: 18.4,
    modifiedIso: '2026-12-18T16:45:00Z',
    tags: ['EXIF', 'Leica Q3', 'Tromsø'],
    snippet: 'EXIF: Leica Q3 · 28mm f/2.8 · ISO 200 · GPS Tromsø, Norwegen (Polarlicht).',
  },
  {
    id: 'idx-3',
    path: '/srv/shares/team/Netzwerk_VLAN_Plan_v4.pdf',
    title: 'Netzwerk_VLAN_Plan_v4.pdf',
    kind: 'pdf',
    shareName: 'Team-Share',
    sizeMb: 4.2,
    modifiedIso: '2026-12-24T09:10:00Z',
    tags: ['OCR', 'VLAN', 'WireGuard'],
    snippet: 'OCR-Volltext: 10GbE Trunk, VLAN 20 Storage, WireGuard-Mesh Subnetz 10.66.0.0/24.',
  },
  {
    id: 'idx-4',
    path: '/srv/shares/team/Produktvideo_Master_4K.mov',
    title: 'Produktvideo_Master_4K.mov',
    kind: 'share',
    shareName: 'Team-Share',
    sizeMb: 2840.0,
    modifiedIso: '2026-12-23T19:05:00Z',
    tags: ['SMB3', 'ProRes', 'Media'],
    snippet: 'SMB-Freigabe Team-Share · Apple ProRes 422 HQ · 3840x2160 · 60fps.',
  },
  {
    id: 'idx-5',
    path: '/tank/photos/2026/Familie_Weihnachten_0089.heic',
    title: 'Familie_Weihnachten_0089.heic',
    kind: 'photo',
    shareName: 'Fotos',
    sizeMb: 6.1,
    modifiedIso: '2026-12-24T20:15:00Z',
    tags: ['EXIF', 'iPhone 17 Pro', 'Köln'],
    snippet: 'EXIF: iPhone 17 Pro · 24mm f/1.8 · Köln · HDR-Archiv.',
  },
];

export function filterLocalSearchDocuments(
  docs: LocalSearchDocument[],
  kind: LocalSearchItemKind | 'all',
  query: string
): LocalSearchDocument[] {
  const q = query.trim().toLowerCase();
  return docs.filter((doc) => {
    if (kind !== 'all' && doc.kind !== kind) return false;
    if (!q) return true;
    const hay = `${doc.title} ${doc.path} ${doc.shareName} ${doc.snippet} ${doc.tags.join(' ')}`.toLowerCase();
    return hay.includes(q);
  });
}

export function buildLocalSearchIndexScript(scopes: string[]): string {
  const cleanScopes = scopes.filter((s) => /^\/(tank|mnt|srv|home|data)\//.test(s) && !s.includes('..'));
  return [
    `# ArctisOS NAS v${ARCTIS_CURRENT_VERSION} — Lokaler OCR/EXIF/SMB Volltext-Indexer (100% lokal, ohne Cloud)`,
    ...cleanScopes.map((s) => `sudo arctis-local-indexer --scope "${s}" --ocr de+en --exif --incremental`),
  ].join('\n');
}

export function buildLocalSearchEvidenceReport(
  hostname: string,
  scopes: string[],
  indexedFiles: number,
  sampleHits: LocalSearchDocument[]
): { filename: string; text: string; sha256: string } {
  const unsigned = [
    '========================================================================',
    `  ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — Lokale Volltext-, Foto- & PDF-Suche`,
    '========================================================================',
    `Host: ${hostname} | Indexierte Dateien: ${indexedFiles} | Pfade: ${scopes.length}`,
    `Pfade: ${scopes.join(', ')}`,
    `Aktuelle Treffer-Ansicht: ${sampleHits.length}`,
    ...sampleHits.slice(0, 8).map((h) => `  - [${h.kind.toUpperCase()}] ${h.path} (${h.sizeMb} MB)`),
  ].join('\n');
  const sha256 = sha256HexSync(unsigned);
  return {
    filename: `arctisos-local-search-${hostname}.txt`,
    text: `${unsigned}\nSHA-256: ${sha256}\n`,
    sha256,
  };
}
