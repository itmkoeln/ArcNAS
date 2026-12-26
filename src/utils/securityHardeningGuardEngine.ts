import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import { sha256HexSync } from './systemHandoverPassport';

export interface SecurityHardeningControl {
  id: string;
  label: string;
  category: string;
  enabled: boolean;
  weight: number;
}

export interface SecurityOpenPortEntry {
  port: number;
  service: string;
  scope: string;
  hardened: boolean;
}

export interface IntrusionBanEntry {
  ip: string;
  jail: string;
  hits: number;
  bannedAtIso: string;
  reason: string;
}

export interface SecurityHardeningSummary {
  score: number;
  grade: 'A+' | 'A' | 'B' | 'C';
  enabledCount: number;
  totalCount: number;
  hardenedPortsCount: number;
  openPortsCount: number;
  activeBanCount: number;
}

export const DEFAULT_HARDENING_CONTROLS: SecurityHardeningControl[] = [
  { id: 'ssh-key-only', label: 'SSH ausschließlich per Ed25519/FIDO2-Key (kein Passwort)', category: 'SSH', enabled: true, weight: 20 },
  { id: 'nftables-lan-only', label: 'nftables Default-Drop auf WAN, Admin-Ports nur im LAN/VPN', category: 'Firewall', enabled: true, weight: 20 },
  { id: 'fail2ban-sshd-smb', label: 'Fail2ban & CrowdSec Auto-Ban für SSH, SMB & Web-Login', category: 'Intrusion', enabled: true, weight: 20 },
  { id: 'smb3-encryption', label: 'SMB3-Transportverschlüsselung & Signierung erzwungen', category: 'Dateidienste', enabled: true, weight: 15 },
  { id: 'kernel-sysctl-harden', label: 'Linux Kernel Sysctl-Härtung (rp_filter, kptr_restrict, SYN-Cookies)', category: 'Kernel', enabled: true, weight: 15 },
  { id: 'unattended-sec-audit', label: 'Täglicher Port-Diff & Paket-Integritäts-Check (Arch Audit)', category: 'Audit', enabled: false, weight: 10 },
];

export const DEFAULT_OPEN_PORTS: SecurityOpenPortEntry[] = [
  { port: 22, service: 'sshd (Ed25519)', scope: 'LAN / WireGuard', hardened: true },
  { port: 443, service: 'ArctisOS HTTPS / Caddy', scope: 'LAN / TLS 1.3', hardened: true },
  { port: 445, service: 'Samba SMB3', scope: 'LAN-only', hardened: true },
  { port: 51820, service: 'WireGuard Mesh', scope: 'UDP / Key-Auth', hardened: true },
];

export const DEFAULT_INTRUSION_BANS: IntrusionBanEntry[] = [
  {
    ip: '198.51.100.42',
    jail: 'sshd',
    hits: 14,
    bannedAtIso: '2026-12-26T00:18:00.000Z',
    reason: 'Wiederholte SSH-Brute-Force-Versuche blockiert',
  },
  {
    ip: '203.0.113.87',
    jail: 'arctis-auth',
    hits: 9,
    bannedAtIso: '2026-12-25T21:44:00.000Z',
    reason: 'Ungültige Web-Login-Serie über Reverse-Proxy abgewehrt',
  },
];

export function isSafeBanIpv4(ip: string): { ok: boolean; code?: 'INVALID_BAN_IP' | 'LOOPBACK_BAN_BLOCKED' } {
  const trimmed = String(ip || '').trim();
  const parts = trimmed.split('.');
  if (parts.length !== 4) return { ok: false, code: 'INVALID_BAN_IP' };
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return { ok: false, code: 'INVALID_BAN_IP' };
    const n = Number(part);
    if (n < 0 || n > 255) return { ok: false, code: 'INVALID_BAN_IP' };
  }
  if (trimmed.startsWith('127.') || trimmed === '0.0.0.0') {
    return { ok: false, code: 'LOOPBACK_BAN_BLOCKED' };
  }
  return { ok: true };
}

export function evaluateSecurityHardeningScore(
  controls: SecurityHardeningControl[],
  openPorts: SecurityOpenPortEntry[] = DEFAULT_OPEN_PORTS,
  bans: IntrusionBanEntry[] = DEFAULT_INTRUSION_BANS
): SecurityHardeningSummary {
  const totalWeight = controls.reduce((acc, c) => acc + Math.max(0, Number(c.weight) || 0), 0);
  const enabledWeight = controls
    .filter((c) => c.enabled)
    .reduce((acc, c) => acc + Math.max(0, Number(c.weight) || 0), 0);
  const score = totalWeight > 0 ? Math.round((enabledWeight / totalWeight) * 100) : 0;
  const grade: 'A+' | 'A' | 'B' | 'C' = score >= 95 ? 'A+' : score >= 85 ? 'A' : score >= 70 ? 'B' : 'C';
  return {
    score,
    grade,
    enabledCount: controls.filter((c) => c.enabled).length,
    totalCount: controls.length,
    hardenedPortsCount: openPorts.filter((p) => p.hardened).length,
    openPortsCount: openPorts.length,
    activeBanCount: bans.length,
  };
}

export function generateHardeningScript(
  controls: SecurityHardeningControl[],
  bans: IntrusionBanEntry[]
): string {
  const enabledIds = new Set(controls.filter((c) => c.enabled).map((c) => c.id));
  const lines = [
    `# ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — Sicherheits-Härtungs- & Intrusion-Profil`,
    'set -euo pipefail',
  ];
  if (enabledIds.has('ssh-key-only')) {
    lines.push('sudo tee /etc/ssh/sshd_config.d/90-arctis-hardening.conf <<< "PasswordAuthentication no\nPermitRootLogin prohibit-password"');
    lines.push('sudo systemctl reload sshd');
  }
  if (enabledIds.has('kernel-sysctl-harden')) {
    lines.push('sudo sysctl -w net.ipv4.conf.all.rp_filter=1 net.ipv4.tcp_syncookies=1 kernel.kptr_restrict=2');
  }
  if (enabledIds.has('nftables-lan-only')) {
    lines.push('sudo nft list ruleset > /etc/nftables.conf.bak && sudo systemctl enable --now nftables');
  }
  if (enabledIds.has('fail2ban-sshd-smb')) {
    lines.push('sudo systemctl enable --now fail2ban');
    for (const ban of bans.slice(0, 5)) {
      if (isSafeBanIpv4(ban.ip).ok) {
        lines.push(`sudo fail2ban-client set ${ban.jail.replace(/[^a-zA-Z0-9_-]/g, '') || 'sshd'} banip ${ban.ip}`);
      }
    }
  }
  return lines.join('\n');
}

export function buildSecurityHardeningEvidenceReport(
  hostname: string,
  controls: SecurityHardeningControl[],
  openPorts: SecurityOpenPortEntry[],
  bans: IntrusionBanEntry[]
): { filename: string; text: string; sha256: string } {
  const summary = evaluateSecurityHardeningScore(controls, openPorts, bans);
  const unsigned = [
    '========================================================================',
    `  ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — Sicherheits-Härtungs- & Intrusion-Wächter`,
    '========================================================================',
    `Host: ${hostname} | Härtungs-Score: ${summary.score}/100 (Stufe ${summary.grade})`,
    `Aktive Kontrollen: ${summary.enabledCount}/${summary.totalCount} | Gehärtete Ports: ${summary.hardenedPortsCount}/${summary.openPortsCount} | Aktive Sperren: ${summary.activeBanCount}`,
    '--- Kontrollen ---',
    ...controls.map((c) => `  [${c.enabled ? 'AKTIV' : 'AUS  '}] ${c.id} (${c.category}, Gewicht ${c.weight}): ${c.label}`),
    '--- Intrusion-Sperrliste ---',
    ...(bans.length > 0
      ? bans.map((b) => `  - ${b.ip} (Jail: ${b.jail}, Treffer: ${b.hits}) — ${b.reason}`)
      : ['  Keine aktiven Sperren.']),
  ].join('\n');
  const sha256 = sha256HexSync(unsigned);
  return {
    filename: `arctisos-security-hardening-${hostname}.txt`,
    text: `${unsigned}\nSHA-256: ${sha256}\n`,
    sha256,
  };
}
