import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import { sha256HexSync } from './systemHandoverPassport';

export interface AirGapVaultEntry {
  id: string;
  label: string;
  mountPath: string;
  encryptedLuks2: boolean;
  offsiteLocation: string;
  lastSyncIso: string;
  lastVerifyStatus: string;
  retentionDays: number;
  offlineAirGapped: boolean;
}

export interface AirGapVerifyRecord {
  id: string;
  vaultId: string;
  label: string;
  verifiedAtIso: string;
  checksumErrors: number;
  status: string;
}

export interface Rule32110Status {
  copies: number;
  mediaTypes: number;
  offsiteCopies: number;
  airGappedCopies: number;
  zeroErrors: boolean;
  compliant: boolean;
  compliancePct: number;
}

export const DEFAULT_AIRGAP_VAULTS: AirGapVaultEntry[] = [
  {
    id: 'vault-usb-a',
    label: 'Tresor-USB-A (LUKS2 8TB)',
    mountPath: '/mnt/usb-vault/tresor-a',
    encryptedLuks2: true,
    offsiteLocation: 'Bankschließfach / Außer-Haus-Tresor',
    lastSyncIso: '2026-12-24T04:15:00.000Z',
    lastVerifyStatus: 'OK (0 Fehler)',
    retentionDays: 180,
    offlineAirGapped: true,
  },
  {
    id: 'vault-usb-b',
    label: 'Tresor-USB-B (LUKS2 8TB)',
    mountPath: '/mnt/usb-vault/tresor-b',
    encryptedLuks2: true,
    offsiteLocation: 'Standort Familie / Zweitwohnung',
    lastSyncIso: '2026-12-18T03:40:00.000Z',
    lastVerifyStatus: 'OK (0 Fehler)',
    retentionDays: 365,
    offlineAirGapped: true,
  },
];

export const DEFAULT_AIRGAP_VERIFICATIONS: AirGapVerifyRecord[] = [
  {
    id: 'verify-v322-1',
    vaultId: 'vault-usb-a',
    label: 'Tresor-USB-A (LUKS2 8TB)',
    verifiedAtIso: '2026-12-24T04:32:00.000Z',
    checksumErrors: 0,
    status: 'OK',
  },
];

const ALLOWED_VAULT_PREFIXES = ['/mnt/usb-vault', '/media/vault', '/run/media'];

export function isAllowedVaultMountPath(mountPath: string): boolean {
  const clean = String(mountPath || '').trim();
  if (!clean || clean.includes('..') || /[\s;&|`$<>]/.test(clean)) return false;
  return ALLOWED_VAULT_PREFIXES.some((prefix) => clean === prefix || clean.startsWith(`${prefix}/`));
}

export function evaluateRule32110(
  vaults: AirGapVaultEntry[],
  verifications: AirGapVerifyRecord[] = DEFAULT_AIRGAP_VERIFICATIONS
): Rule32110Status {
  const offsiteCopies = vaults.filter((v) => v.offsiteLocation.trim().length > 0).length;
  const airGappedCopies = vaults.filter((v) => v.offlineAirGapped && v.encryptedLuks2).length;
  // Primary NAS pool + registered vaults
  const copies = 1 + vaults.length;
  const mediaTypes = vaults.length > 0 ? 2 : 1;
  const zeroErrors = verifications.every((r) => r.checksumErrors === 0);

  const checks = [
    copies >= 3,
    mediaTypes >= 2,
    offsiteCopies >= 1,
    airGappedCopies >= 1,
    zeroErrors,
  ];
  const passed = checks.filter(Boolean).length;
  return {
    copies,
    mediaTypes,
    offsiteCopies,
    airGappedCopies,
    zeroErrors,
    compliant: passed === 5,
    compliancePct: Math.round((passed / 5) * 100),
  };
}

export function generateAirGapRotationScript(vault: AirGapVaultEntry): string {
  const safeMount = isAllowedVaultMountPath(vault.mountPath) ? vault.mountPath : '/mnt/usb-vault/tresor-a';
  return [
    `# ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — 3-2-1-1-0 Air-Gap-USB-Tresor`,
    `# Medium: ${vault.label} | Aufbewahrung: ${vault.retentionDays} Tage | Standort: ${vault.offsiteLocation}`,
    'set -euo pipefail',
    `sudo cryptsetup open /dev/disk/by-label/ARCTIS_VAULT arctis_vault_luks`,
    `sudo mkdir -p "${safeMount}" && sudo mount /dev/mapper/arctis_vault_luks "${safeMount}"`,
    `sudo rsync -aHAX --delete --info=progress2 /tank/ "${safeMount}/mirror/"`,
    `sudo find "${safeMount}/mirror" -type f -maxdepth 2 -exec sha256sum {} + > "${safeMount}/verify.sha256"`,
    `sudo sync && sudo umount "${safeMount}" && sudo cryptsetup close arctis_vault_luks`,
    '# Laufwerk jetzt physisch trennen (Air-Gap) und am Offsite-Standort einlagern.',
  ].join('\n');
}

export function buildAirGapVaultEvidenceReport(
  hostname: string,
  vaults: AirGapVaultEntry[],
  verifications: AirGapVerifyRecord[]
): { filename: string; text: string; sha256: string } {
  const rule = evaluateRule32110(vaults, verifications);
  const unsigned = [
    '========================================================================',
    `  ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — 3-2-1-1-0 Air-Gap-USB-Tresor-Planer`,
    '========================================================================',
    `Host: ${hostname} | 3-2-1-1-0-Status: ${rule.compliant ? 'VOLLSTÄNDIG ERFÜLLT' : 'TEILWEISE'} (${rule.compliancePct}%)`,
    `Kopien: ${rule.copies} | Medientypen: ${rule.mediaTypes} | Offsite: ${rule.offsiteCopies} | Air-Gap LUKS2: ${rule.airGappedCopies} | Fehlerfrei: ${rule.zeroErrors ? 'JA' : 'NEIN'}`,
    '--- Registrierte Tresor-Laufwerke ---',
    ...vaults.map(
      (v) =>
        `  - ${v.label} (${v.mountPath}) | LUKS2: ${v.encryptedLuks2 ? 'JA' : 'NEIN'} | Air-Gap: ${v.offlineAirGapped ? 'JA' : 'NEIN'} | Retention: ${v.retentionDays}d | Offsite: ${v.offsiteLocation}`
    ),
  ].join('\n');
  const sha256 = sha256HexSync(unsigned);
  return {
    filename: `arctisos-airgap-vault-${hostname}.txt`,
    text: `${unsigned}\nSHA-256: ${sha256}\n`,
    sha256,
  };
}
