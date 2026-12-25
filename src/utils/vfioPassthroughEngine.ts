import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import { sha256HexSync } from './systemHandoverPassport';

export type VfioDeviceMode = 'container-shared' | 'vfio-exclusive';

export interface IommuPciDevice {
  pciAddress: string;
  pciId: string;
  iommuGroup: number;
  vendor: 'Intel' | 'NVIDIA' | 'AMD' | 'Broadcom/LSI' | 'Samsung';
  label: string;
  deviceClass: 'GPU' | 'Audio' | 'SAS/SATA HBA' | 'NVMe';
  driverInUse: string;
  isPrimaryHostBoot: boolean;
  sharedGroupPeers: number;
  mode: VfioDeviceMode;
  targetVm: string;
}

export const DEFAULT_IOMMU_DEVICES: IommuPciDevice[] = [
  {
    pciAddress: '0000:00:02.0',
    pciId: '8086:a780',
    iommuGroup: 1,
    vendor: 'Intel',
    label: 'Intel UHD Graphics 770 (QuickSync AV1/HEVC)',
    deviceClass: 'GPU',
    driverInUse: 'i915',
    isPrimaryHostBoot: true,
    sharedGroupPeers: 1,
    mode: 'container-shared',
    targetVm: 'host-docker-media',
  },
  {
    pciAddress: '0000:01:00.0',
    pciId: '10de:2504',
    iommuGroup: 14,
    vendor: 'NVIDIA',
    label: 'NVIDIA RTX A2000 12GB (NVENC / Ollama CUDA)',
    deviceClass: 'GPU',
    driverInUse: 'vfio-pci',
    isPrimaryHostBoot: false,
    sharedGroupPeers: 2,
    mode: 'vfio-exclusive',
    targetVm: 'ai-workstation-vm',
  },
  {
    pciAddress: '0000:01:00.1',
    pciId: '10de:228e',
    iommuGroup: 14,
    vendor: 'NVIDIA',
    label: 'NVIDIA GA106 High Definition Audio',
    deviceClass: 'Audio',
    driverInUse: 'vfio-pci',
    isPrimaryHostBoot: false,
    sharedGroupPeers: 2,
    mode: 'vfio-exclusive',
    targetVm: 'ai-workstation-vm',
  },
  {
    pciAddress: '0000:04:00.0',
    pciId: '1000:0097',
    iommuGroup: 19,
    vendor: 'Broadcom/LSI',
    label: 'LSI SAS 3008 9300-8i IT-Mode HBA',
    deviceClass: 'SAS/SATA HBA',
    driverInUse: 'mpt3sas',
    isPrimaryHostBoot: false,
    sharedGroupPeers: 1,
    mode: 'container-shared',
    targetVm: 'truenas-lab-vm',
  },
  {
    pciAddress: '0000:06:00.0',
    pciId: '144d:a80a',
    iommuGroup: 22,
    vendor: 'Samsung',
    label: 'Samsung 990 PRO NVMe (Arch Host OS)',
    deviceClass: 'NVMe',
    driverInUse: 'nvme',
    isPrimaryHostBoot: true,
    sharedGroupPeers: 1,
    mode: 'container-shared',
    targetVm: 'host-os',
  },
];

export interface VfioPlanEvaluation {
  vfioIds: string[];
  kernelParams: string;
  mkinitcpioModules: string;
  modprobeConf: string;
  hostLockoutGuardTriggered: boolean;
  warnings: string[];
  reportText: string;
  sha256: string;
}

export function evaluateVfioPlan(
  devices: IommuPciDevice[],
  cpuVendor: 'intel' | 'amd',
  iommuMode: 'iommu=pt' | 'iommu=force',
  hostname: string
): VfioPlanEvaluation {
  const exclusive = devices.filter((d) => d.mode === 'vfio-exclusive');
  const vfioIds = Array.from(new Set(exclusive.map((d) => d.pciId)));
  const warnings: string[] = [];

  const bootBlocked = exclusive.some((d) => d.isPrimaryHostBoot);
  if (bootBlocked) {
    warnings.push('Kritisch: Ein primäres Host-Boot-Gerät ist als exklusiv VFIO markiert und wird blockiert.');
  }

  // Check IOMMU group split collision (group has both exclusive and shared devices)
  const byGroup = new Map<number, IommuPciDevice[]>();
  for (const d of devices) {
    const arr = byGroup.get(d.iommuGroup) || [];
    arr.push(d);
    byGroup.set(d.iommuGroup, arr);
  }
  for (const [grp, members] of byGroup.entries()) {
    const hasExcl = members.some((m) => m.mode === 'vfio-exclusive');
    const hasShared = members.some((m) => m.mode === 'container-shared');
    if (hasExcl && hasShared) {
      warnings.push(
        `IOMMU-Gruppe ${grp} ist gemischt belegt (${members.map((m) => m.pciAddress).join(', ')}): Alle Geräte der Gruppe müssen gemeinsam isoliert werden.`
      );
    }
  }

  const vendorFlag = cpuVendor === 'intel' ? 'intel_iommu=on' : 'amd_iommu=on';
  const vfioArg = vfioIds.length > 0 ? ` vfio-pci.ids=${vfioIds.join(',')}` : '';
  const kernelParams = `${vendorFlag} ${iommuMode}${vfioArg}`;
  const mkinitcpioModules = 'MODULES=(vfio_pci vfio vfio_iommu_type1)';
  const modprobeConf = [
    '# /etc/modprobe.d/arctis-vfio.conf',
    vfioIds.length > 0 ? `options vfio-pci ids=${vfioIds.join(',')}` : '# Keine exklusiven VFIO-PCI-IDs ausgewählt',
    'softdep nvidia pre: vfio-pci',
    'softdep amdgpu pre: vfio-pci',
  ].join('\n');

  const unsigned = [
    '========================================================================',
    `  ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — IOMMU & VFIO-Passthrough Plan`,
    '========================================================================',
    `Host: ${hostname} | CPU-IOMMU: ${vendorFlag} | Modus: ${iommuMode}`,
    `Kernel-Parameter: ${kernelParams}`,
    `Exklusive VFIO-Geräte: ${exclusive.length} | Warnungen: ${warnings.length}`,
    '',
    modprobeConf,
  ].join('\n');
  const sha256 = sha256HexSync(unsigned);

  return {
    vfioIds,
    kernelParams,
    mkinitcpioModules,
    modprobeConf,
    hostLockoutGuardTriggered: bootBlocked,
    warnings,
    reportText: `${unsigned}\n\nSHA-256: ${sha256}\n`,
    sha256,
  };
}
