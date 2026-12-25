import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import type { NasState } from '../types/nas';
import { sha256HexSync } from './systemHandoverPassport';

export type ProxyEngineKind = 'caddy' | 'traefik' | 'nginx';
export type ProxyTlsMode = 'acme-dns01' | 'acme-http01' | 'lan-ca';
export type ProxyAccessScope = 'lan' | 'wan-mtls' | 'wan-rate-limited';

export interface ProxyAcmeRoute {
  id: string;
  domain: string;
  upstream: string;
  tlsMode: ProxyTlsMode;
  scope: ProxyAccessScope;
  rateLimitRpm: number;
  hstsEnabled: boolean;
  websocket: boolean;
  certDaysLeft: number;
  status: 'active' | 'warning';
}

export interface ProxyAcmeValidation {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

export interface ProxyAcmeReport {
  filename: string;
  sha256: string;
  text: string;
  routeCount: number;
}

export function buildSeedProxyRoutes(state: NasState): ProxyAcmeRoute[] {
  const hostSlug = (state.hostname || 'arctis').toLowerCase().replace(/[^a-z0-9-]/g, '');
  const baseDomain = `${hostSlug}.lan.arctis.local`;
  const routes: ProxyAcmeRoute[] = [
    {
      id: 'prx-jellyfin',
      domain: `media.${baseDomain}`,
      upstream: '127.0.0.1:8096',
      tlsMode: 'acme-dns01',
      scope: 'lan',
      rateLimitRpm: 600,
      hstsEnabled: true,
      websocket: true,
      certDaysLeft: 64,
      status: 'active',
    },
    {
      id: 'prx-immich',
      domain: `photos.${baseDomain}`,
      upstream: '127.0.0.1:2283',
      tlsMode: 'acme-dns01',
      scope: 'wan-mtls',
      rateLimitRpm: 240,
      hstsEnabled: true,
      websocket: true,
      certDaysLeft: 51,
      status: 'active',
    },
    {
      id: 'prx-nextcloud',
      domain: `cloud.${baseDomain}`,
      upstream: '127.0.0.1:8080',
      tlsMode: 'acme-http01',
      scope: 'wan-rate-limited',
      rateLimitRpm: 180,
      hstsEnabled: true,
      websocket: true,
      certDaysLeft: 14,
      status: 'warning',
    },
    {
      id: 'prx-vault',
      domain: `s3.${baseDomain}`,
      upstream: '127.0.0.1:9000',
      tlsMode: 'lan-ca',
      scope: 'lan',
      rateLimitRpm: 1200,
      hstsEnabled: true,
      websocket: false,
      certDaysLeft: 180,
      status: 'active',
    },
  ];
  return routes;
}

export function validateProxyRoutes(routes: ProxyAcmeRoute[]): ProxyAcmeValidation {
  const errors: string[] = [];
  const warnings: string[] = [];
  const seen = new Set<string>();
  for (const r of routes) {
    const dom = r.domain.trim().toLowerCase();
    if (!dom || !dom.includes('.')) {
      errors.push(`Ungültige Domain: „${r.domain || '(leer)'}“`);
    }
    if (seen.has(dom)) {
      errors.push(`Doppelte Domain-Route erkannt: ${dom}`);
    }
    seen.add(dom);
    if (/(?:^|:)3000(?:\/|$)/.test(r.upstream) && r.scope !== 'lan') {
      errors.push(`Sicherheits-Sperre: WebGUI-Port 3000 (${dom}) darf nicht über WAN freigegeben werden.`);
    }
    if (r.certDaysLeft <= 21) {
      warnings.push(`Zertifikat für ${dom} läuft in ${r.certDaysLeft} Tagen ab (ACME-Erneuerung empfohlen).`);
    }
    if (r.scope === 'wan-rate-limited' && r.rateLimitRpm > 600) {
      warnings.push(`Hohes WAN-Rate-Limit (${r.rateLimitRpm} req/min) für ${dom}.`);
    }
  }
  return { valid: errors.length === 0, errors, warnings };
}

export function renderProxyEngineConfig(engine: ProxyEngineKind, routes: ProxyAcmeRoute[]): string {
  const header = `# ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — Reverse-Proxy (${engine.toUpperCase()})`;
  if (engine === 'caddy') {
    const blocks = routes.map((r) => {
      const tlsLine =
        r.tlsMode === 'acme-dns01'
          ? '  tls {\n    dns cloudflare {env.CF_API_TOKEN}\n  }'
          : r.tlsMode === 'lan-ca'
            ? '  tls internal'
            : '  tls acme@arctis.local';
      const scopeComment =
        r.scope === 'wan-mtls'
          ? '  # WAN mTLS Client-Zertifikat verpflichtend'
          : r.scope === 'lan'
            ? '  @denied not remote_ip private_ranges\n  respond @denied 403'
            : `  # WAN Rate-Limit: ${r.rateLimitRpm} req/min`;
      return `${r.domain} {\n${tlsLine}\n${scopeComment}\n  encode zstd gzip\n  header Strict-Transport-Security "max-age=31536000; includeSubDomains"\n  reverse_proxy ${r.upstream}\n}`;
    });
    return `${header}\n\n${blocks.join('\n\n')}\n`;
  }
  if (engine === 'traefik') {
    const routers = routes
      .map(
        (r) =>
          `    ${r.id}:\n      rule: "Host(\`${r.domain}\`)"\n      entryPoints: ["websecure"]\n      tls:\n        certResolver: "${r.tlsMode === 'acme-dns01' ? 'dns01' : 'http01'}"\n      service: "${r.id}-svc"`
      )
      .join('\n');
    const services = routes
      .map(
        (r) =>
          `    ${r.id}-svc:\n      loadBalancer:\n        servers:\n          - url: "http://${r.upstream}"`
      )
      .join('\n');
    return `${header}\nhttp:\n  routers:\n${routers}\n  services:\n${services}\n`;
  }
  const blocks = routes.map(
    (r) =>
      `server {\n  listen 443 ssl http2;\n  server_name ${r.domain};\n  ssl_certificate /etc/arctisos/acme/${r.domain}/fullchain.pem;\n  ssl_certificate_key /etc/arctisos/acme/${r.domain}/privkey.pem;\n  add_header Strict-Transport-Security "max-age=31536000" always;\n  location / {\n    proxy_pass http://${r.upstream};\n    proxy_set_header Host $host;\n    proxy_set_header X-Forwarded-Proto https;\n  }\n}`
  );
  return `${header}\n\n${blocks.join('\n\n')}\n`;
}

export function buildProxyAcmeReport(
  hostname: string,
  engine: ProxyEngineKind,
  routes: ProxyAcmeRoute[]
): ProxyAcmeReport {
  const val = validateProxyRoutes(routes);
  const now = new Date().toISOString();
  const unsigned = [
    '========================================================================',
    `  ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — Reverse-Proxy & ACME-TLS Nachweis`,
    '========================================================================',
    `Host: ${hostname} | Engine: ${engine.toUpperCase()} | Zeitstempel: ${now}`,
    `Routen: ${routes.length} | Validierung: ${val.valid ? 'OK' : `FEHLER (${val.errors.length})`} | Warnungen: ${val.warnings.length}`,
    '',
    ...routes.map(
      (r) =>
        `  - ${r.domain} -> ${r.upstream} [${r.tlsMode} · ${r.scope} · ${r.rateLimitRpm} req/min · Cert ${r.certDaysLeft}d]`
    ),
  ].join('\n');
  const sha256 = sha256HexSync(unsigned);
  return {
    filename: `arctis-proxy-acme-${hostname}-${now.slice(0, 10)}.txt`,
    sha256,
    text: `${unsigned}\nSHA-256: ${sha256}\n`,
    routeCount: routes.length,
  };
}
