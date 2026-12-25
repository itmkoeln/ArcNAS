import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import { sha256HexSync } from './systemHandoverPassport';

export interface Fido2HardwareKeyRecord {
  id: string;
  label: string;
  user: string;
  residentKey: boolean;
  aaguid: string;
  enrolledAt: string;
}

export interface ZeroTrustSiemDraft {
  sshCaPrincipal: string;
  sshCaTtlHours: number;
  siemHost: string;
  siemPort: number;
  siemProtocol: 'tls-rfc5424' | 'tcp-rfc5424' | 'udp-rfc5424';
  cefFormat: boolean;
  enforceFido2ForSudo: boolean;
}

export const DEFAULT_FIDO2_KEYS: Fido2HardwareKeyRecord[] = [
  {
    id: 'fido-primary-yubikey',
    label: 'YubiKey 5C NFC (Admin Primary)',
    user: 'admin',
    residentKey: true,
    aaguid: '2fc0579f-8113-47ea-b116-bb5a8db9202a',
    enrolledAt: '2026-12-20',
  },
  {
    id: 'fido-backup-nitrokey',
    label: 'Nitrokey 3A Mini (Tresor Backup)',
    user: 'admin',
    residentKey: true,
    aaguid: 'a9095bc0-8982-4030-9f16-a2a03595958a',
    enrolledAt: '2026-12-22',
  },
];

export const DEFAULT_ZERO_TRUST_SIEM: ZeroTrustSiemDraft = {
  sshCaPrincipal: 'admin',
  sshCaTtlHours: 8,
  siemHost: 'siem.corp.local',
  siemPort: 6514,
  siemProtocol: 'tls-rfc5424',
  cefFormat: true,
  enforceFido2ForSudo: true,
};

export function generateZeroTrustSshCaAndSiemConfig(draft: ZeroTrustSiemDraft): string {
  const safePrincipal = draft.sshCaPrincipal.replace(/[^a-z0-9_-]/g, '').slice(0, 32) || 'admin';
  const ttl = Math.max(1, Math.min(720, Math.round(draft.sshCaTtlHours || 8)));
  const safeHost = draft.siemHost.replace(/[^a-zA-Z0-9.-]/g, '').slice(0, 120) || 'siem.corp.local';
  const port = Math.max(1, Math.min(65535, Math.round(draft.siemPort || 6514)));

  return [
    `# 1) OpenSSH Zertifikatsstelle (CA) — Kurzzeit-Zertifikat signieren (ArctisOS v${ARCTIS_CURRENT_VERSION})`,
    `ssh-keygen -s /etc/ssh/arctis_user_ca_ed25519 \\`,
    `  -I "arctis-${safePrincipal}-$(date +%s)" \\`,
    `  -n "${safePrincipal}" \\`,
    `  -V "+${ttl}h" \\`,
    `  -O no-port-forwarding -O no-agent-forwarding \\`,
    `  /etc/arctisos/user-keys/${safePrincipal}_sk.pub`,
    '',
    `# 2) /etc/ssh/sshd_config.d/95-arctis-zerotrust-ca.conf`,
    `TrustedUserCAKeys /etc/ssh/arctis_user_ca_ed25519.pub`,
    `PubkeyAcceptedAlgorithms sk-ssh-ed25519@openssh.com,ssh-ed25519-cert-v01@openssh.com,sk-ssh-ed25519-cert-v01@openssh.com`,
    `PasswordAuthentication no`,
    `KbdInteractiveAuthentication no`,
    '',
    `# 3) /etc/rsyslog.d/65-arctis-siem-rfc5424.conf (${draft.siemProtocol.toUpperCase()})`,
    `action(type="omfwd"`,
    `  target="${safeHost}"`,
    `  port="${port}"`,
    `  protocol="${draft.siemProtocol === 'udp-rfc5424' ? 'udp' : 'tcp'}"`,
    ...(draft.siemProtocol === 'tls-rfc5424'
      ? [
          `  StreamDriver="gtls"`,
          `  StreamDriverMode="1"`,
          `  StreamDriverAuthMode="x509/name"`,
        ]
      : []),
    `  template="${draft.cefFormat ? 'RSYSLOG_SyslogProtocol23Format' : 'RSYSLOG_ForwardFormat'}"`,
    `  queue.type="LinkedList" queue.filename="arctis_siem_q" action.resumeRetryCount="-1")`,
  ].join('\n');
}

export function buildZeroTrustSiemEvidenceReport(
  hostname: string,
  keys: Fido2HardwareKeyRecord[],
  draft: ZeroTrustSiemDraft
): { text: string; sha256: string } {
  const unsigned = [
    '========================================================================',
    `  ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — Zero-Trust FIDO2, SSH-CA & SIEM Nachweis`,
    '========================================================================',
    `Host:             ${hostname}`,
    `FIDO2-Keys aktiv: ${keys.length} (Sudo-FIDO2-Pflicht: ${draft.enforceFido2ForSudo ? 'AN' : 'AUS'})`,
    `SSH-CA Principal: ${draft.sshCaPrincipal} (max. TTL: ${draft.sshCaTtlHours}h, kein Passwort-SSH)`,
    `SIEM-Export:      ${draft.siemHost}:${draft.siemPort} (${draft.siemProtocol}, CEF: ${draft.cefFormat ? 'JA' : 'NEIN'})`,
    ...keys.map((k) => `  • ${k.label} [${k.user}] · Resident Key: ${k.residentKey ? 'JA' : 'NEIN'}`),
  ].join('\n');
  const sha256 = sha256HexSync(unsigned);
  return { text: `${unsigned}\nSHA-256:          ${sha256}\n`, sha256 };
}
