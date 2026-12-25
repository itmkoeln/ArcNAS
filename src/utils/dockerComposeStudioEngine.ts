import type { NasState } from '../types/nas';
import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import { sha256HexSync } from './systemHandoverPassport';

export interface ComposeServiceSummary {
  name: string;
  image: string;
  ports: string[];
  volumesCount: number;
  hasHealthcheck: boolean;
}

export interface ComposeStackRevision {
  id: string;
  label: string;
  createdAt: string;
  sha256: string;
  composeYaml: string;
  note: string;
}

export interface ComposeStudioStack {
  id: string;
  name: string;
  status: 'active' | 'inactive';
  composeYaml: string;
  updatedAt: string;
  revisions: ComposeStackRevision[];
  sampleLogs: string[];
}

export interface ComposeValidationResult {
  valid: boolean;
  services: ComposeServiceSummary[];
  portConflicts: string[];
  warnings: string[];
}

export function parseComposeServices(composeYaml: string): ComposeValidationResult {
  const lines = composeYaml.split('\n');
  const services: ComposeServiceSummary[] = [];
  const warnings: string[] = [];
  const seenHostPorts = new Map<string, string>();
  const portConflicts: string[] = [];

  let inServices = false;
  let current: ComposeServiceSummary | null = null;
  let inPorts = false;
  let inVolumes = false;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const indent = rawLine.length - rawLine.trimStart().length;

    if (indent === 0) {
      inServices = trimmed === 'services:';
      inPorts = false;
      inVolumes = false;
      if (!inServices && current) {
        services.push(current);
        current = null;
      }
      continue;
    }

    if (!inServices) continue;

    if (indent === 2 && trimmed.endsWith(':')) {
      if (current) services.push(current);
      current = {
        name: trimmed.slice(0, -1).trim(),
        image: 'unbekannt',
        ports: [],
        volumesCount: 0,
        hasHealthcheck: false,
      };
      inPorts = false;
      inVolumes = false;
      continue;
    }

    if (!current) continue;

    if (indent === 4) {
      inPorts = trimmed === 'ports:';
      inVolumes = trimmed === 'volumes:';
      if (trimmed.startsWith('image:')) {
        current.image = trimmed.slice('image:'.length).trim().replace(/^["']|["']$/g, '');
      }
      if (trimmed === 'healthcheck:') {
        current.hasHealthcheck = true;
      }
      continue;
    }

    if (indent >= 6 && trimmed.startsWith('-')) {
      const val = trimmed.slice(1).trim().replace(/^["']|["']$/g, '');
      if (inPorts) {
        current.ports.push(val);
        const hostPort = val.split(':')[0];
        if (/^\d+$/.test(hostPort)) {
          if (seenHostPorts.has(hostPort)) {
            portConflicts.push(
              `Port ${hostPort} doppelt belegt (${seenHostPorts.get(hostPort)} & ${current.name})`
            );
          } else {
            seenHostPorts.set(hostPort, current.name);
          }
          if (hostPort === '3000') {
            warnings.push(`Service „${current.name}“ nutzt Port 3000 (ArctisOS WebGUI-Port).`);
          }
        }
      } else if (inVolumes) {
        current.volumesCount += 1;
      }
    }
  }
  if (current) services.push(current);

  if (services.length === 0) {
    warnings.push('Kein gültiger services:-Block mit mindestens einem Container-Dienst gefunden.');
  }
  for (const svc of services) {
    if (svc.image.endsWith(':latest')) {
      warnings.push(`Dienst „${svc.name}“ nutzt :latest — für sichere Rollbacks Version pinnen.`);
    }
    if (!svc.hasHealthcheck) {
      warnings.push(`Dienst „${svc.name}“ besitzt keinen healthcheck:-Block.`);
    }
  }

  return {
    valid: services.length > 0 && portConflicts.length === 0,
    services,
    portConflicts,
    warnings,
  };
}

export function buildInitialComposeStacks(state: NasState): ComposeStudioStack[] {
  const existing = Array.isArray(state.dockerStacks) ? state.dockerStacks : [];
  if (existing.length > 0) {
    return existing.map((s) => {
      const prevYaml = s.composeYaml.replace(/:latest/g, ':stable-prev');
      return {
        id: s.id,
        name: s.name,
        status: s.status,
        composeYaml: s.composeYaml,
        updatedAt: s.updatedAt,
        revisions: [
          {
            id: `${s.id}-rev-2`,
            label: 'rev-2 (Aktiv)',
            createdAt: s.updatedAt,
            sha256: sha256HexSync(s.composeYaml),
            composeYaml: s.composeYaml,
            note: 'Aktive Produktiv-Konfiguration',
          },
          {
            id: `${s.id}-rev-1`,
            label: 'rev-1 (Rollback-Anker)',
            createdAt: 'Vor 6 Tagen',
            sha256: sha256HexSync(prevYaml),
            composeYaml: prevYaml,
            note: 'Verifizierte Vorgänger-Revision vor Image-Update',
          },
        ],
        sampleLogs: [
          `[INFO] ${s.name}: Compose-Stack gestartet (${s.servicesCount} Dienste aktiv)`,
          `[INFO] ${s.name}: Healthcheck HTTP 200 OK (Latenz 4 ms)`,
          `[INFO] ${s.name}: ZFS-Bind-Mount /srv/docker-stacks/${s.name} synchronisiert`,
        ],
      };
    });
  }

  const fallbackYaml = [
    'services:',
    '  jellyfin:',
    '    image: jellyfin/jellyfin:10.9.11',
    '    restart: unless-stopped',
    '    ports:',
    '      - "8096:8096"',
    '    volumes:',
    '      - /srv/docker-stacks/media/config:/config',
    '      - /tank/media:/media:ro',
    '    healthcheck:',
    '      test: ["CMD", "curl", "-f", "http://localhost:8096/health"]',
    '      interval: 30s',
  ].join('\n');

  const prevFallbackYaml = fallbackYaml.replace('10.9.11', '10.9.9');

  return [
    {
      id: 'stack-media-studio',
      name: 'media-hub',
      status: 'active',
      composeYaml: fallbackYaml,
      updatedAt: 'Heute 06:40',
      revisions: [
        {
          id: 'rev-media-2',
          label: 'rev-2 (Aktiv · 10.9.11)',
          createdAt: 'Heute 06:40',
          sha256: sha256HexSync(fallbackYaml),
          composeYaml: fallbackYaml,
          note: 'Sicherheits-Update Jellyfin 10.9.11',
        },
        {
          id: 'rev-media-1',
          label: 'rev-1 (Rollback · 10.9.9)',
          createdAt: 'Vor 9 Tagen',
          sha256: sha256HexSync(prevFallbackYaml),
          composeYaml: prevFallbackYaml,
          note: 'Stabiler Rollback-Anker',
        },
      ],
      sampleLogs: [
        '[INFO] jellyfin: VA-API Hardware-Transcoding (/dev/dri/renderD128) aktiv',
        '[INFO] jellyfin: Bibliothek /media indexiert (0 Fehler)',
        '[INFO] jellyfin: Healthcheck bestanden (200 OK)',
      ],
    },
  ];
}

export function buildComposeStudioAuditReport(
  stacks: ComposeStudioStack[],
  hostname: string
): { filename: string; sha256: string; text: string } {
  const ts = new Date().toISOString();
  const unsigned = [
    '========================================================================',
    `  ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — Docker-Compose-Studio Audit`,
    '========================================================================',
    `Host: ${hostname} | Zeitstempel: ${ts} | Stacks: ${stacks.length}`,
    '',
    ...stacks.map((s) => {
      const parsed = parseComposeServices(s.composeYaml);
      return `• Stack ${s.name} (${s.status}): ${parsed.services.length} Dienste · Revisionen: ${s.revisions.length} · Port-Konflikte: ${parsed.portConflicts.length} · SHA-256: ${sha256HexSync(s.composeYaml).slice(0, 16)}`;
    }),
  ].join('\n');
  const sha256 = sha256HexSync(unsigned);
  return {
    filename: `arctisos-compose-studio-${hostname}-${ts.slice(0, 10)}.txt`,
    sha256,
    text: `${unsigned}\n\nSHA-256: ${sha256}\n`,
  };
}
