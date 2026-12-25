import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import { sha256HexSync } from './systemHandoverPassport';

export interface KvmVmSnapshotItem {
  id: string;
  vmName: string;
  snapName: string;
  quiesceFs: boolean;
  includeMemory: boolean;
  sizeGb: number;
  createdAt: string;
}

export interface CloudInitTemplateDraft {
  templateName: string;
  hostname: string;
  adminUser: string;
  sshPublicKey: string;
  packages: string[];
  qemuGuestAgent: boolean;
  disablePasswordAuth: boolean;
  staticCidr: string;
  gatewayIp: string;
}

export const DEFAULT_KVM_SNAPSHOTS: KvmVmSnapshotItem[] = [
  {
    id: 'vsnap-arch-prod',
    vmName: 'arch-app-node-01',
    snapName: 'pre-kernel-6.12',
    quiesceFs: true,
    includeMemory: false,
    sizeGb: 2.4,
    createdAt: '2026-12-24 22:15',
  },
  {
    id: 'vsnap-pbs-backup',
    vmName: 'debian-pbs-01',
    snapName: 'weekly-verified',
    quiesceFs: true,
    includeMemory: true,
    sizeGb: 4.1,
    createdAt: '2026-12-23 04:00',
  },
];

export const DEFAULT_CLOUDINIT_TEMPLATE: CloudInitTemplateDraft = {
  templateName: 'arch-nas-worker-ci',
  hostname: 'vm-worker-01',
  adminUser: 'arctis-ops',
  sshPublicKey: 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIArctisOSZeroTrustEd25519KeyPlaceholder01 admin@arctis',
  packages: ['qemu-guest-agent', 'nftables', 'wireguard-tools', 'curl'],
  qemuGuestAgent: true,
  disablePasswordAuth: true,
  staticCidr: '10.10.20.41/24',
  gatewayIp: '10.10.20.1',
};

export function generateCloudInitUserDataYaml(draft: CloudInitTemplateDraft): string {
  const safeHost = draft.hostname.replace(/[^a-zA-Z0-9.-]/g, '').slice(0, 63) || 'vm-arctis-01';
  const safeUser = draft.adminUser.replace(/[^a-z0-9_-]/g, '').slice(0, 32) || 'arctis-ops';
  const pkgs = draft.packages.filter((p) => /^[a-z0-9._+-]+$/i.test(p)).slice(0, 16);
  return [
    '#cloud-config',
    `# Generiert von ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — KVM Cloud-Init Studio`,
    `hostname: ${safeHost}`,
    `manage_etc_hosts: true`,
    `ssh_pwauth: ${draft.disablePasswordAuth ? 'false' : 'true'}`,
    `disable_root: true`,
    `users:`,
    `  - name: ${safeUser}`,
    `    groups: wheel, sudo`,
    `    shell: /bin/bash`,
    `    sudo: ['ALL=(ALL) NOPASSWD:ALL']`,
    `    ssh_authorized_keys:`,
    `      - ${draft.sshPublicKey.trim()}`,
    `package_update: true`,
    `packages:`,
    ...pkgs.map((p) => `  - ${p}`),
    ...(draft.qemuGuestAgent
      ? [
          `runcmd:`,
          `  - systemctl enable --now qemu-guest-agent`,
          `  - systemd-machine-id-setup`,
        ]
      : []),
  ].join('\n');
}

export function buildKvmCloneCommand(sourceVm: string, targetVm: string, mode: 'zfs-thin-clone' | 'full-copy'): string {
  const src = sourceVm.replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 64) || 'arch-app-node-01';
  const dst = targetVm.replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 64) || 'arch-app-node-02';
  if (mode === 'zfs-thin-clone') {
    return [
      `zfs snapshot tank/vms/${src}@clone-base`,
      `zfs clone tank/vms/${src}@clone-base tank/vms/${dst}`,
      `virt-clone --original "${src}" --name "${dst}" --preserve-data --file "/dev/zvol/tank/vms/${dst}" --mac RANDOM`,
    ].join(' && \\\n  ');
  }
  return `virt-clone --original "${src}" --name "${dst}" --auto-clone --mac RANDOM`;
}

export function buildKvmSnapshotsEvidenceReport(
  hostname: string,
  snapshots: KvmVmSnapshotItem[],
  draft: CloudInitTemplateDraft
): { text: string; sha256: string } {
  const unsigned = [
    '========================================================================',
    `  ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — KVM-Snapshot & Cloud-Init Nachweis`,
    '========================================================================',
    `Host:               ${hostname}`,
    `Aktive Snapshots:   ${snapshots.length}`,
    `Cloud-Init Vorlage: ${draft.templateName} (Passwort-SSH: ${draft.disablePasswordAuth ? 'DEAKTIVIERT' : 'aktiv'})`,
    ...snapshots.map(
      (s) => `  • ${s.vmName}@${s.snapName} | Quiesce: ${s.quiesceFs ? 'JA' : 'NEIN'} | RAM: ${s.includeMemory ? 'JA' : 'NEIN'} | ${s.sizeGb} GB`
    ),
  ].join('\n');
  const sha256 = sha256HexSync(unsigned);
  return { text: `${unsigned}\nSHA-256:            ${sha256}\n`, sha256 };
}
