import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import { sha256HexSync } from './systemHandoverPassport';

export type CloudInitTemplateId = 'arch-minimal' | 'debian-12' | 'ubuntu-2404-lts' | 'alpine-edge';

export interface KvmSandboxInstance {
  id: string;
  name: string;
  template: CloudInitTemplateId;
  vcpus: number;
  ramMb: number;
  vlanId: number;
  snapshotBase: string;
  isolatedNetwork: boolean;
  state: 'running' | 'paused';
  createdAtIso: string;
}

export const DEFAULT_KVM_SANDBOXES: KvmSandboxInstance[] = [
  {
    id: 'sbx-arch-lab-01',
    name: 'arch-kernel-testlab',
    template: 'arch-minimal',
    vcpus: 4,
    ramMb: 4096,
    vlanId: 90,
    snapshotBase: 'snap-clean-boot',
    isolatedNetwork: true,
    state: 'running',
    createdAtIso: '2026-12-25T20:10:00.000Z',
  },
  {
    id: 'sbx-debian-proxy-02',
    name: 'debian-reverse-proxy-clone',
    template: 'debian-12',
    vcpus: 2,
    ramMb: 2048,
    vlanId: 92,
    snapshotBase: 'snap-pre-upgrade',
    isolatedNetwork: true,
    state: 'paused',
    createdAtIso: '2026-12-25T22:00:00.000Z',
  },
];

export function isValidSandboxSpec(vcpus: number, ramMb: number, vlanId: number): boolean {
  return (
    Number.isInteger(vcpus) &&
    vcpus >= 1 &&
    vcpus <= 16 &&
    Number.isInteger(ramMb) &&
    ramMb >= 512 &&
    ramMb <= 32768 &&
    Number.isInteger(vlanId) &&
    vlanId >= 10 &&
    vlanId <= 4094
  );
}

export function isIsolatedSandboxId(id: string): boolean {
  return String(id || '').trim().startsWith('sbx-');
}

export function generateCloudInitUserDataYaml(name: string, template: CloudInitTemplateId, vlanId: number): string {
  return [
    '#cloud-config',
    `# ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — Isolierte Labor-Sandbox`,
    `hostname: ${name}`,
    `manage_etc_hosts: true`,
    `# Vorlage: ${template} · Isoliertes Test-VLAN: ${vlanId}`,
    'users:',
    '  - name: labops',
    '    sudo: ALL=(ALL) NOPASSWD:ALL',
    '    lock_passwd: true',
    '    shell: /bin/bash',
    'package_update: true',
    'packages:',
    '  - qemu-guest-agent',
    '  - curl',
    '  - htop',
    'runcmd:',
    '  - systemctl enable --now qemu-guest-agent',
  ].join('\n');
}

export function buildKvmSandboxEvidenceReport(
  hostname: string,
  sandboxes: KvmSandboxInstance[]
): { filename: string; text: string; sha256: string } {
  const totalVcpus = sandboxes.reduce((a, s) => a + s.vcpus, 0);
  const totalRamGb = (sandboxes.reduce((a, s) => a + s.ramMb, 0) / 1024).toFixed(1);
  const text = [
    `ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — KVM-Cloud-Init & Labor-Sandbox Bericht`,
    `Host: ${hostname} · Aktive Sandboxes: ${sandboxes.length} · Belegt: ${totalVcpus} vCPU · ${totalRamGb} GB RAM`,
    '',
    ...sandboxes.map(
      (s) => `- ${s.name} (${s.template}) · ${s.vcpus} vCPU / ${s.ramMb} MB · VLAN ${s.vlanId} · Snapshot: ${s.snapshotBase} · Status: ${s.state}`
    ),
  ].join('\n');
  return {
    filename: `arctisos-kvm-cloudinit-sandbox-${hostname}.txt`,
    text,
    sha256: sha256HexSync(text),
  };
}
