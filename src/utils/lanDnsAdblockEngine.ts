import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import { sha256HexSync } from './systemHandoverPassport';

export interface LanDnsBlocklist {
  id: string;
  name: string;
  entries: number;
  enabled: boolean;
}

export interface LanDnsRecord {
  hostname: string;
  ipv4: string;
  type: string;
  splitHorizon: boolean;
}

export interface LanDhcpLease {
  hostname: string;
  ipv4: string;
  mac: string;
  staticLease: boolean;
}

export const DEFAULT_LAN_DNS_BLOCKLISTS: LanDnsBlocklist[] = [
  { id: 'bl-hagezi-pro', name: 'HaGeZi Multi PRO', entries: 192400, enabled: true },
  { id: 'bl-oisd-big', name: 'OISD Big Ad & Tracker', entries: 248100, enabled: true },
  { id: 'bl-telemetry', name: 'Smart-TV & IoT Telemetrie-Block', entries: 41800, enabled: true },
];

export const DEFAULT_LAN_DNS_RECORDS: LanDnsRecord[] = [
  { hostname: 'nas.corp.local', ipv4: '192.168.10.20', type: 'A', splitHorizon: true },
  { hostname: 'git.corp.local', ipv4: '192.168.10.21', type: 'A', splitHorizon: true },
  { hostname: 'media.lan', ipv4: '192.168.10.22', type: 'A', splitHorizon: false },
];

export const DEFAULT_LAN_DHCP_LEASES: LanDhcpLease[] = [
  { hostname: 'arctis-nas-01', ipv4: '192.168.10.20', mac: '00:1b:21:4a:90:10', staticLease: true },
  { hostname: 'macbook-studio', ipv4: '192.168.10.42', mac: 'a4:83:e7:22:19:c4', staticLease: true },
];

export function isValidLocalLanHostname(host: string): boolean {
  const clean = String(host || '').trim().toLowerCase();
  if (!clean || clean.length > 120) return false;
  if (!/\.(lan|corp\.local|home\.arpa|internal)$/.test(clean)) return false;
  return /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(clean);
}

export function isPrivateRfc1918Ipv4(ip: string): boolean {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(String(ip || '').trim());
  if (!m) return false;
  const parts = m.slice(1).map((n) => Number(n));
  if (parts.some((p) => p < 0 || p > 255)) return false;
  const [a, b] = parts;
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

export function generateUnboundSplitHorizonConfig(records: LanDnsRecord[], dotUpstream: string): string {
  const lines = [
    `# ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — Unbound Split-Horizon & DNS-over-TLS`,
    'server:',
    '  interface: 0.0.0.0',
    '  do-ip6: yes',
    '  qname-minimisation: yes',
    '  harden-dnssec-stripped: yes',
    ...records.map((r) => `  local-data: "${r.hostname}. IN ${r.type} ${r.ipv4}"`),
    'forward-zone:',
    '  name: "."',
    '  forward-tls-upstream: yes',
    `  # Upstreams: ${dotUpstream}`,
    '  forward-addr: 1.1.1.1@853#cloudflare-dns.com',
    '  forward-addr: 9.9.9.9@853#dns.quad9.net',
  ];
  return lines.join('\n');
}

export function buildLanDnsAdblockEvidenceReport(
  hostname: string,
  records: LanDnsRecord[],
  leases: LanDhcpLease[],
  blocklists: LanDnsBlocklist[]
): { filename: string; text: string; sha256: string } {
  const activeEntries = blocklists.filter((b) => b.enabled).reduce((acc, b) => acc + b.entries, 0);
  const text = [
    `ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — Heimnetz-DNS, Ad-Blocker & Split-Horizon-DHCP Audit`,
    `Host: ${hostname} · Aktive Sperrlisten-Einträge: ${activeEntries.toLocaleString('de-DE')} · DNS-Zonen: ${records.length} · DHCP-Leases: ${leases.length}`,
    '',
    ...records.map((r) => `- DNS ${r.hostname} -> ${r.ipv4} (${r.splitHorizon ? 'Split-Horizon' : 'LAN'})`),
    ...leases.map((l) => `- DHCP ${l.hostname} (${l.mac}) -> ${l.ipv4}`),
  ].join('\n');
  return {
    filename: `arctisos-lan-dns-adblock-${hostname}.txt`,
    text,
    sha256: sha256HexSync(text),
  };
}
