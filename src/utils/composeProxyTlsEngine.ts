import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import { sha256HexSync } from './systemHandoverPassport';

export type AutoTlsMode = 'acme-letsencrypt' | 'internal-ca' | 'dns-01-wildcard';

export interface ComposeProxyRoute {
  id: string;
  stackName: string;
  domain: string;
  upstreamHost: string;
  upstreamPort: number;
  tlsMode: AutoTlsMode;
  hstsEnabled: boolean;
  websocketEnabled: boolean;
  status: string;
}

export const DEFAULT_COMPOSE_PROXY_ROUTES: ComposeProxyRoute[] = [
  {
    id: 'rt-immich',
    stackName: 'immich-photos',
    domain: 'fotos.nas.home.arpa',
    upstreamHost: '127.0.0.1',
    upstreamPort: 2283,
    tlsMode: 'acme-letsencrypt',
    hstsEnabled: true,
    websocketEnabled: true,
    status: 'active',
  },
  {
    id: 'rt-jellyfin',
    stackName: 'jellyfin-media',
    domain: 'media.nas.home.arpa',
    upstreamHost: '127.0.0.1',
    upstreamPort: 8096,
    tlsMode: 'internal-ca',
    hstsEnabled: true,
    websocketEnabled: true,
    status: 'active',
  },
  {
    id: 'rt-paperless',
    stackName: 'paperless-ngx',
    domain: 'docs.nas.home.arpa',
    upstreamHost: '127.0.0.1',
    upstreamPort: 8000,
    tlsMode: 'dns-01-wildcard',
    hstsEnabled: true,
    websocketEnabled: false,
    status: 'active',
  },
];

export function isValidProxyDomain(domain: string): boolean {
  const d = domain.trim().toLowerCase();
  return /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$/.test(d);
}

export function generateReverseProxyConfig(
  proxyEngine: 'caddy' | 'nginx',
  routes: ComposeProxyRoute[]
): string {
  if (proxyEngine === 'caddy') {
    const blocks = routes.map((r) => {
      const tlsLine =
        r.tlsMode === 'internal-ca'
          ? '  tls internal'
          : r.tlsMode === 'dns-01-wildcard'
            ? '  tls { dns cloudflare {env.CF_API_TOKEN} }'
            : '  # Auto-TLS via ACME Let’s Encrypt';
      const hsts = r.hstsEnabled ? '\n  header Strict-Transport-Security "max-age=31536000; includeSubDomains"' : '';
      return `${r.domain} {\n${tlsLine}${hsts}\n  reverse_proxy ${r.upstreamHost}:${r.upstreamPort}\n}`;
    });
    return `# ArctisOS NAS v${ARCTIS_CURRENT_VERSION} — Caddyfile (Auto-TLS)\n\n${blocks.join('\n\n')}`;
  }
  const blocks = routes.map(
    (r) =>
      `server {\n  listen 443 ssl http2;\n  server_name ${r.domain};\n  ssl_certificate /etc/arctisos/proxy-certs/${r.domain}.crt;\n  ssl_certificate_key /etc/arctisos/proxy-certs/${r.domain}.key;\n  location / {\n    proxy_pass http://${r.upstreamHost}:${r.upstreamPort};\n    proxy_set_header Host $host;\n${r.websocketEnabled ? '    proxy_set_header Upgrade $http_upgrade;\n    proxy_set_header Connection "upgrade";\n' : ''}  }\n}`
  );
  return `# ArctisOS NAS v${ARCTIS_CURRENT_VERSION} — Nginx Reverse-Proxy Auto-TLS\n\n${blocks.join('\n\n')}`;
}

export function buildComposeProxyEvidenceReport(
  hostname: string,
  proxyEngine: 'caddy' | 'nginx',
  routes: ComposeProxyRoute[]
): { filename: string; text: string; sha256: string } {
  const unsigned = [
    '========================================================================',
    `  ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — Docker-Compose & Reverse-Proxy Auto-TLS`,
    '========================================================================',
    `Host: ${hostname} | Proxy-Engine: ${proxyEngine.toUpperCase()} | Aktive Routen: ${routes.length}`,
    '',
    ...routes.map(
      (r) =>
        `  - https://${r.domain} -> ${r.upstreamHost}:${r.upstreamPort} [${r.stackName}] · TLS: ${r.tlsMode} · HSTS: ${r.hstsEnabled ? 'Ja' : 'Nein'}`
    ),
  ].join('\n');
  const sha256 = sha256HexSync(unsigned);
  return {
    filename: `arctisos-compose-proxy-tls-${hostname}.txt`,
    text: `${unsigned}\nSHA-256: ${sha256}\n`,
    sha256,
  };
}
