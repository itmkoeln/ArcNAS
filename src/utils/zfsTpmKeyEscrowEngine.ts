import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import { sha256HexSync } from './systemHandoverPassport';

export type ZfsUnlockMode = 'tpm2+passphrase' | 'tang-clevis' | 'yubikey-fido2' | 'passphrase-only';

export interface ZfsEncryptedDatasetSlot {
  dataset: string;
  cipher: string;
  unlockMode: ZfsUnlockMode;
  pcrBank: number[];
  keyLoaded: boolean;
  escrowVerified: boolean;
  lastRotatedIso: string;
}

export const DEFAULT_ZFS_TPM_DATASETS: ZfsEncryptedDatasetSlot[] = [
  {
    dataset: 'tank/vault-encrypted',
    cipher: 'aes-256-gcm',
    unlockMode: 'tpm2+passphrase',
    pcrBank: [0, 2, 7],
    keyLoaded: true,
    escrowVerified: true,
    lastRotatedIso: '2026-12-20T09:15:00.000Z',
  },
  {
    dataset: 'tank/backups-clients',
    cipher: 'aes-256-gcm',
    unlockMode: 'tang-clevis',
    pcrBank: [0, 7],
    keyLoaded: true,
    escrowVerified: true,
    lastRotatedIso: '2026-12-18T14:30:00.000Z',
  },
  {
    dataset: 'nvme-fast/documents-private',
    cipher: 'aes-256-gcm',
    unlockMode: 'yubikey-fido2',
    pcrBank: [0, 7, 14],
    keyLoaded: true,
    escrowVerified: false,
    lastRotatedIso: '2026-11-30T11:00:00.000Z',
  },
];

export function isSafeZfsDatasetPath(ds: string): boolean {
  const clean = String(ds || '').trim();
  if (!clean || clean.length > 96 || clean.includes('..') || clean.startsWith('/') || clean.endsWith('/')) {
    return false;
  }
  return /^[a-zA-Z0-9_.-]+(?:\/[a-zA-Z0-9_.-]+)*$/.test(clean);
}

export function isValidTpmPcrBank(pcrs: number[]): boolean {
  return pcrs.length > 0 && pcrs.every((p) => Number.isInteger(p) && p >= 0 && p <= 15);
}

export function evaluateZfsEscrowReadiness(datasets: ZfsEncryptedDatasetSlot[]): {
  total: number;
  verifiedCount: number;
  autoUnlockCount: number;
  scorePct: number;
} {
  const total = datasets.length;
  const verifiedCount = datasets.filter((d) => d.escrowVerified).length;
  const autoUnlockCount = datasets.filter((d) => d.unlockMode !== 'passphrase-only').length;
  const scorePct = total > 0 ? Math.round(((verifiedCount + autoUnlockCount) / (total * 2)) * 100) : 100;
  return { total, verifiedCount, autoUnlockCount, scorePct };
}

export function generateZfsTpmClevisScript(datasets: ZfsEncryptedDatasetSlot[]): string {
  const lines = [
    '#!/usr/bin/env bash',
    'set -euo pipefail',
    `# ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — ZFS Native Encryption & TPM2/Clevis Auto-Unlock`,
  ];
  for (const ds of datasets) {
    lines.push(
      `# Dataset: ${ds.dataset} (${ds.cipher}, Modus: ${ds.unlockMode}, PCR: ${ds.pcrBank.join(',')})`,
      `zfs get -H -o value encryption,keystatus "${ds.dataset}"`,
      ds.unlockMode === 'tang-clevis'
        ? `clevis encrypt tang '{"url":"https://tang.corp.local"}' < "/etc/arctisos/keys/${ds.dataset.replace(/\//g, '_')}.key" > "/etc/arctisos/keys/${ds.dataset.replace(/\//g, '_')}.jwe"`
        : `systemd-creds encrypt --tpm2-device=auto --tpm2-pcrs=${ds.pcrBank.join('+')} "/etc/arctisos/keys/${ds.dataset.replace(/\//g, '_')}.key" "/etc/arctisos/keys/${ds.dataset.replace(/\//g, '_')}.cred"`
    );
  }
  return lines.join('\n');
}

export function buildZfsTpmEscrowEvidenceReport(
  hostname: string,
  datasets: ZfsEncryptedDatasetSlot[]
): { filename: string; text: string; sha256: string } {
  const summary = evaluateZfsEscrowReadiness(datasets);
  const text = [
    `ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — ZFS-Verschlüsselung, TPM2 & Key-Escrow Audit`,
    `Host: ${hostname} · Score: ${summary.scorePct}% · Verifiziert: ${summary.verifiedCount}/${summary.total} · Auto-Unlock: ${summary.autoUnlockCount}/${summary.total}`,
    '',
    ...datasets.map(
      (d) => `- ${d.dataset} · ${d.cipher} · Modus: ${d.unlockMode} · PCRs: [${d.pcrBank.join(',')}] · Escrow: ${d.escrowVerified ? 'VERIFIZIERT' : 'OFFEN'}`
    ),
  ].join('\n');
  return {
    filename: `arctisos-zfs-tpm-escrow-${hostname}.txt`,
    text,
    sha256: sha256HexSync(text),
  };
}
