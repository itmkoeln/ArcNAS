import type { NasState } from '../types/nas';
import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import { sha256HexSync } from './systemHandoverPassport';

export interface WireGuardComposerPeer {
  id: string;
  name: string;
  allowedIps: string;
  endpoint: string;
  publicKey: string;
  lastHandshake: string;
  rxMb: number;
  txMb: number;
  active: boolean;
  fullTunnel: boolean;
}

export interface NftComposerRule {
  id: string;
  enabled: boolean;
  chain: 'input' | 'forward';
  protocol: 'tcp' | 'udp' | 'icmp';
  port: string;
  sourceCidr: string;
  action: 'accept' | 'drop' | 'rate-limit';
  comment: string;
}

export interface NetComposerAuditReport {
  filename: string;
  sha256: string;
  text: string;
}

export const DEFAULT_NFT_COMPOSER_RULES: NftComposerRule[] = [
  {
    id: 'nft-webgui-lan',
    enabled: true,
    chain: 'input',
    protocol: 'tcp',
    port: '3000,443',
    sourceCidr: '192.168.0.0/16',
    action: 'accept',
    comment: 'ArctisOS WebGUI & HTTPS im LAN',
  },
  {
    id: 'nft-wireguard-udp',
    enabled: true,
    chain: 'input',
    protocol: 'udp',
    port: '51820',
    sourceCidr: '0.0.0.0/0',
    action: 'accept',
    comment: 'WireGuard VPN-Tunnel (wg0)',
  },
  {
    id: 'nft-smb3-lan',
    enabled: true,
    chain: 'input',
    protocol: 'tcp',
    port: '445',
    sourceCidr: '192.168.0.0/16',
    action: 'accept',
    comment: 'SMB3-Dateifreigaben (nur LAN & VPN)',
  },
  {
    id: 'nft-ssh-ratelimit',
    enabled: true,
    chain: 'input',
    protocol: 'tcp',
    port: '22',
    sourceCidr: '10.66.66.0/24',
    action: 'rate-limit',
    comment: 'SSH-Bastion mit Brute-Force-Limit über WireGuard',
  },
  {
    id: 'nft-wg-forward',
    enabled: true,
    chain: 'forward',
    protocol: 'tcp',
    port: '445,2049',
    sourceCidr: '10.66.66.0/24',
    action: 'accept',
    comment: 'WireGuard-Peers dürfen interne Storage-Dienste erreichen',
  },
];

export function buildInitialWireGuardPeers(state: NasState): WireGuardComposerPeer[] {
  const hostEndpoint = `${state.hostname || 'nas.arctis.local'}:${state.wireguard?.listenPort || 51820}`;

  const fromServerPeers = (state.wireguard?.peers || []).map((p, idx) => ({
    id: p.id || `wg-peer-${idx}`,
    name: p.name,
    allowedIps: p.allowedIps || `10.66.66.${10 + idx}/32`,
    endpoint: p.endpoint || hostEndpoint,
    publicKey: p.publicKey || 'ArctisWgPubKeyPending==',
    lastHandshake: p.lastHandshake || 'vor 42 Sek.',
    rxMb: Math.round((p.rxMb ?? (idx + 1) * 148.5) * 10) / 10,
    txMb: Math.round((p.txMb ?? (idx + 1) * 412.2) * 10) / 10,
    active: p.enabled !== false,
    fullTunnel: idx === 0,
  }));

  if (fromServerPeers.length > 0) return fromServerPeers;

  const fromClients = (state.wireguardClients || []).map((c, idx) => ({
    id: c.id || `wg-client-${idx}`,
    name: c.name,
    allowedIps: c.allowedIps || `10.66.66.${10 + idx}/32`,
    endpoint: c.endpoint || hostEndpoint,
    publicKey: c.serverPublicKey || 'ArctisWgPubKeyPending==',
    lastHandshake: c.lastHandshake || 'vor 42 Sek.',
    rxMb: Math.round((c.rxMb ?? (idx + 1) * 148.5) * 10) / 10,
    txMb: Math.round((c.txMb ?? (idx + 1) * 412.2) * 10) / 10,
    active: c.connected !== false,
    fullTunnel: idx === 0,
  }));

  if (fromClients.length > 0) return fromClients;

  return [
    {
      id: 'wg-peer-admin-laptop',
      name: 'Admin-ThinkPad',
      allowedIps: '10.66.66.2/32',
      endpoint: hostEndpoint,
      publicKey: 'wG9xK2pL4mN8qR1sT6vW3yZ5aB7cD9eF2gH4jK6mN0o=',
      lastHandshake: 'vor 18 Sek.',
      rxMb: 284.4,
      txMb: 912.8,
      active: true,
      fullTunnel: true,
    },
    {
      id: 'wg-peer-mobile-sre',
      name: 'Smartphone-Notfallkonsole',
      allowedIps: '10.66.66.3/32',
      endpoint: hostEndpoint,
      publicKey: 'pQ2rS4tU6vW8xY0zA2bC4dE6fG8hI0jK2lM4nO6pQ8r=',
      lastHandshake: 'vor 3 Min.',
      rxMb: 64.2,
      txMb: 198.0,
      active: true,
      fullTunnel: false,
    },
  ];
}

export function buildWireGuardClientConfig(
  peer: WireGuardComposerPeer,
  serverEndpoint: string,
  serverPubKey: string,
  dnsServer = '10.66.66.1'
): string {
  const allowedRoute = peer.fullTunnel ? '0.0.0.0/0, ::/0' : '10.66.66.0/24, 192.168.0.0/16';
  return [
    '[Interface]',
    `# ArctisOS Peer: ${peer.name}`,
    'PrivateKey = <CLIENT_PRIVATE_KEY_ON_DEVICE>',
    `Address = ${peer.allowedIps}`,
    `DNS = ${dnsServer}`,
    '',
    '[Peer]',
    `PublicKey = ${serverPubKey || 'ArctisServerWgPublicKeyExample44Chars=='}`,
    `Endpoint = ${serverEndpoint}`,
    `AllowedIPs = ${allowedRoute}`,
    'PersistentKeepalive = 25',
  ].join('\n');
}

/**
 * Deterministic 21x21 QR-style visual matrix (Version 1 layout with standard
 * 7x7 finder patterns, timing tracks, and SHA-256-seeded payload bits).
 * Purely deterministic and SVG-safe for client preview & SSR tests.
 */
export function buildDeterministicQrMatrix(payload: string): boolean[][] {
  const size = 21;
  const grid: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));
  const reserved: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));

  const placeFinder = (row0: number, col0: number) => {
    for (let r = -1; r <= 7; r += 1) {
      for (let c = -1; c <= 7; c += 1) {
        const rr = row0 + r;
        const cc = col0 + c;
        if (rr < 0 || rr >= size || cc < 0 || cc >= size) continue;
        reserved[rr][cc] = true;
        const inOuter = r >= 0 && r <= 6 && c >= 0 && c <= 6;
        const isBorder = r === 0 || r === 6 || c === 0 || c === 6;
        const isCore = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        grid[rr][cc] = inOuter && (isBorder || isCore);
      }
    }
  };

  placeFinder(0, 0);
  placeFinder(0, size - 7);
  placeFinder(size - 7, 0);

  // Timing tracks
  for (let i = 8; i < size - 8; i += 1) {
    reserved[6][i] = true;
    reserved[i][6] = true;
    grid[6][i] = i % 2 === 0;
    grid[i][6] = i % 2 === 0;
  }

  // Fill remaining modules deterministically from SHA-256 rounds of payload
  const h1 = sha256HexSync(payload);
  const h2 = sha256HexSync(`${payload}|r2`);
  const h3 = sha256HexSync(`${payload}|r3`);
  const hexStream = `${h1}${h2}${h3}`;
  let bitIdx = 0;

  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      if (reserved[r][c]) continue;
      const nibble = parseInt(hexStream[Math.floor(bitIdx / 4) % hexStream.length], 16);
      const bit = (nibble >> (3 - (bitIdx % 4))) & 1;
      grid[r][c] = bit === 1;
      bitIdx += 1;
    }
  }

  return grid;
}

export function compileNftablesRuleset(rules: NftComposerRule[], hostname: string): {
  text: string;
  lockoutWarning: string | null;
  enabledCount: number;
} {
  const activeRules = rules.filter((r) => r.enabled);
  const inputRules = activeRules.filter((r) => r.chain === 'input');
  const forwardRules = activeRules.filter((r) => r.chain === 'forward');

  const formatRule = (r: NftComposerRule): string => {
    const cleanCidr = r.sourceCidr.replace(/[^0-9a-fA-F:.,/ ]/g, '').trim() || '192.168.0.0/16';
    const cleanPort = r.port.replace(/[^0-9,-]/g, '').trim();
    const srcClause = cleanCidr === '0.0.0.0/0' ? '' : `ip saddr ${cleanCidr} `;
    const protoClause =
      r.protocol === 'icmp'
        ? 'ip protocol icmp'
        : cleanPort
        ? `${r.protocol} dport { ${cleanPort} }`
        : `meta l4proto ${r.protocol}`;
    const actionClause =
      r.action === 'rate-limit'
        ? 'ct state new limit rate 6/minute burst 10 packets accept'
        : r.action;
    const safeComment = r.comment.replace(/"/g, "'").slice(0, 80);
    return `    ${srcClause}${protoClause} ${actionClause} comment "${safeComment}"`;
  };

  const hasWebGuiAccess = inputRules.some(
    (r) =>
      r.action !== 'drop' &&
      r.protocol === 'tcp' &&
      (r.port.includes('3000') || r.port.includes('443') || r.port.includes('80'))
  );

  const lines = [
    `#!/usr/sbin/nft -f`,
    `# ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — ${hostname}`,
    `table inet arctis_filter {`,
    `  chain input {`,
    `    type filter hook input priority 0; policy drop;`,
    `    iif "lo" accept`,
    `    ct state established,related accept`,
    `    ct state invalid drop`,
    ...inputRules.map(formatRule),
    `  }`,
    `  chain forward {`,
    `    type filter hook forward priority 0; policy drop;`,
    `    ct state established,related accept`,
    ...forwardRules.map(formatRule),
    `  }`,
    `  chain output {`,
    `    type filter hook output priority 0; policy accept;`,
    `  }`,
    `}`,
  ];

  return {
    text: `${lines.join('\n')}\n`,
    lockoutWarning: hasWebGuiAccess
      ? null
      : 'Achtung: Keine aktive Input-Regel erlaubt Port 3000/443 — WebGUI-Aussperrung möglich!',
    enabledCount: activeRules.length,
  };
}

export function buildNetComposerAuditReport(
  peers: WireGuardComposerPeer[],
  rules: NftComposerRule[],
  hostname: string
): NetComposerAuditReport {
  const compiled = compileNftablesRuleset(rules, hostname);
  const unsigned = [
    '========================================================================',
    `  ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — WireGuard & nftables Komposer`,
    '========================================================================',
    `Host: ${hostname} | Zeitstempel: ${new Date().toISOString()}`,
    `WireGuard-Peers: ${peers.length} (aktiv: ${peers.filter((p) => p.active).length}) | Aktive nft-Regeln: ${compiled.enabledCount}`,
    '------------------------------------------------------------------------',
    ...peers.map(
      (p) =>
        `- Peer ${p.name}: ${p.allowedIps} · Handshake ${p.lastHandshake} · RX ${p.rxMb} MiB / TX ${p.txMb} MiB`
    ),
    '------------------------------------------------------------------------',
    compiled.text.trim(),
  ].join('\n');
  const sha256 = sha256HexSync(unsigned);
  return {
    filename: `arctisos-net-composer-${hostname.replace(/[^a-z0-9_-]/gi, '-')}.txt`,
    sha256,
    text: `${unsigned}\n------------------------------------------------------------------------\nSHA-256: ${sha256}\n`,
  };
}
