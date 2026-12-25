import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import { sha256HexSync } from './systemHandoverPassport';

export interface CanaryFileRule {
  id: string;
  sharePath: string;
  dataset: string;
  filename: string;
  sha256Fingerprint: string;
  status: 'intact' | 'triggered';
}

export interface CanaryGuardPolicy {
  armed: boolean;
  autoSnapshotFreeze: boolean;
  autoSmbIsolate: boolean;
  renameThresholdPerMin: number;
  entropyThreshold: number;
}

export const DEFAULT_CANARY_FILES: CanaryFileRule[] = [
  {
    id: 'cnr-seed-1',
    sharePath: '/tank/finanzen',
    dataset: 'tank/finanzen',
    filename: '.00_arctis_canary_ledger.xlsx',
    sha256Fingerprint: 'a4f9c20e881b74d1',
    status: 'intact',
  },
  {
    id: 'cnr-seed-2',
    sharePath: '/tank/familie',
    dataset: 'tank/familie',
    filename: '.00_arctis_canary_index.docx',
    sha256Fingerprint: '71c80e95b3d412aa',
    status: 'intact',
  },
  {
    id: 'cnr-seed-3',
    sharePath: '/tank/projekte',
    dataset: 'tank/projekte',
    filename: '._arctis_sentinel_doc.pdf',
    sha256Fingerprint: 'e21f809c4410d7bc',
    status: 'intact',
  },
];

export const DEFAULT_CANARY_POLICY: CanaryGuardPolicy = {
  armed: true,
  autoSnapshotFreeze: true,
  autoSmbIsolate: true,
  renameThresholdPerMin: 35,
  entropyThreshold: 7.45,
};

export interface CanaryResponseBundle {
  systemdUnitSnippet: string;
  freezeCommands: string;
  reportText: string;
  sha256: string;
}

export function buildCanaryFreezeBundle(
  canaries: CanaryFileRule[],
  policy: CanaryGuardPolicy,
  hostname: string
): CanaryResponseBundle {
  const freezeCommands = [
    `#!/usr/bin/env bash`,
    `# ArctisOS v${ARCTIS_CURRENT_VERSION} — Sofort-Reaktion bei Ransomware-Canary-Auslösung`,
    `set -euo pipefail`,
    `TS="$(date +%Y%m%d-%H%M%S)"`,
    ...canaries.map((c) => `zfs snapshot "${c.dataset}@ransom-freeze-\${TS}" && zfs set readonly=on "${c.dataset}"`),
    policy.autoSmbIsolate ? `smbcontrol all close-denied-shares || systemctl stop smb.service` : `# SMB-Isolation manuell`,
  ].join('\n');

  const systemdUnitSnippet = [
    `# /etc/systemd/system/arctis-canary-guard.service`,
    `[Unit]`,
    `Description=ArctisOS Ransomware-Canary & Snapshot-Freeze Guard`,
    `After=zfs-mount.service smb.service`,
    `[Service]`,
    `Type=simple`,
    `ExecStart=/usr/local/libexec/arctis-canary-watcher --rename-limit=${policy.renameThresholdPerMin} --entropy=${policy.entropyThreshold.toFixed(2)}`,
    `Restart=always`,
  ].join('\n');

  const unsigned = [
    '========================================================================',
    `  ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — Ransomware-Canary & Snapshot-Freeze Audit`,
    '========================================================================',
    `Host: ${hostname} | Scharfgeschaltet: ${policy.armed ? 'JA' : 'NEIN'} | Auto-Freeze: ${policy.autoSnapshotFreeze ? 'JA' : 'NEIN'}`,
    `Schwellenwerte: ${policy.renameThresholdPerMin} Umbenennungen/Min | Shannon-Entropie >= ${policy.entropyThreshold.toFixed(2)}`,
    `Aktive Canaries: ${canaries.length}`,
    '',
    freezeCommands,
  ].join('\n');
  const sha256 = sha256HexSync(unsigned);

  return {
    systemdUnitSnippet,
    freezeCommands,
    reportText: `${unsigned}\n\nSHA-256: ${sha256}\n`,
    sha256,
  };
}
