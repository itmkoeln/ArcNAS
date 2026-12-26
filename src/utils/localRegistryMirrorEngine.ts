import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import { sha256HexSync } from './systemHandoverPassport';

export type LocalMirrorKind = 'oci-registry' | 'pacman-cache' | 'git-mirror';

export interface LocalMirrorService {
  id: string;
  name: string;
  kind: LocalMirrorKind;
  upstreamUrl: string;
  localEndpoint: string;
  cacheQuotaGb: number;
  usedGb: number;
  hitRatioPct: number;
  lastSyncIso: string;
}

export const DEFAULT_LOCAL_MIRROR_SERVICES: LocalMirrorService[] = [
  {
    id: 'mir-oci-ghcr',
    name: 'Lokale OCI Pull-Through Registry',
    kind: 'oci-registry',
    upstreamUrl: 'https://registry-1.docker.io',
    localEndpoint: 'https://registry.corp.local:5000',
    cacheQuotaGb: 250,
    usedGb: 84,
    hitRatioPct: 91,
    lastSyncIso: '2026-12-26T00:30:00.000Z',
  },
  {
    id: 'mir-pacman-lan',
    name: 'Arch Linux Pacman LAN-Cache (pacoloco)',
    kind: 'pacman-cache',
    upstreamUrl: 'https://geo.mirror.pkgbuild.com',
    localEndpoint: 'http://pacman.corp.local:9129/repo/archlinux',
    cacheQuotaGb: 120,
    usedGb: 46,
    hitRatioPct: 96,
    lastSyncIso: '2026-12-26T01:05:00.000Z',
  },
  {
    id: 'mir-git-forgejo',
    name: 'Forgejo Lokaler Git-Spiegel',
    kind: 'git-mirror',
    upstreamUrl: 'https://github.com',
    localEndpoint: 'https://git.corp.local/mirrors',
    cacheQuotaGb: 80,
    usedGb: 19,
    hitRatioPct: 100,
    lastSyncIso: '2026-12-25T23:45:00.000Z',
  },
];

export function isSafeExternalUpstreamUrl(rawUrl: string): boolean {
  try {
    const u = new URL(String(rawUrl || '').trim());
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
    const h = u.hostname.toLowerCase();
    if (
      h === 'localhost' ||
      h === '127.0.0.1' ||
      h === '::1' ||
      h === '0.0.0.0' ||
      h.startsWith('169.254.') ||
      h.startsWith('127.') ||
      h.endsWith('.internal')
    ) {
      return false;
    }
    return h.includes('.');
  } catch {
    return false;
  }
}

export function evaluateMirrorCacheSummary(mirrors: LocalMirrorService[]): {
  totalMirrors: number;
  totalUsedGb: number;
  totalQuotaGb: number;
  avgHitRatioPct: number;
} {
  const totalMirrors = mirrors.length;
  const totalUsedGb = mirrors.reduce((a, m) => a + m.usedGb, 0);
  const totalQuotaGb = mirrors.reduce((a, m) => a + m.cacheQuotaGb, 0);
  const avgHitRatioPct =
    totalMirrors > 0 ? Math.round(mirrors.reduce((a, m) => a + m.hitRatioPct, 0) / totalMirrors) : 0;
  return { totalMirrors, totalUsedGb, totalQuotaGb, avgHitRatioPct };
}

export function generatePacmanLanMirrorlistSnippet(mirrors: LocalMirrorService[]): string {
  const pacman = mirrors.find((m) => m.kind === 'pacman-cache');
  const oci = mirrors.find((m) => m.kind === 'oci-registry');
  return [
    `# ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — Client-Einbindung (Pacman-LAN-Cache & OCI-Registry)`,
    `# /etc/pacman.d/mirrorlist (auf Arch-Clients im LAN):`,
    `Server = ${pacman?.localEndpoint || 'http://pacman.corp.local:9129/repo/archlinux'}/$repo/os/$arch`,
    '',
    `# /etc/docker/daemon.json (Pull-Through Mirror):`,
    `{ "registry-mirrors": ["${oci?.localEndpoint || 'https://registry.corp.local:5000'}"] }`,
  ].join('\n');
}

export function buildLocalRegistryMirrorEvidenceReport(
  hostname: string,
  mirrors: LocalMirrorService[]
): { filename: string; text: string; sha256: string } {
  const sum = evaluateMirrorCacheSummary(mirrors);
  const text = [
    `ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — OCI-Registry, Pacman-Cache & Git-Spiegel Audit`,
    `Host: ${hostname} · Dienste: ${sum.totalMirrors} · Cache: ${sum.totalUsedGb}/${sum.totalQuotaGb} GB · Hit-Rate Ø: ${sum.avgHitRatioPct}%`,
    '',
    ...mirrors.map(
      (m) => `- ${m.name} [${m.kind}] · ${m.usedGb}/${m.cacheQuotaGb} GB · Hit: ${m.hitRatioPct}% · Lokal: ${m.localEndpoint}`
    ),
  ].join('\n');
  return {
    filename: `arctisos-local-registry-mirror-${hostname}.txt`,
    text,
    sha256: sha256HexSync(text),
  };
}
