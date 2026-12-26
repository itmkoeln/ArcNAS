import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import { sha256HexSync } from './systemHandoverPassport';

export type GpuAssignmentMode = 'host-vaapi' | 'nvenc-container' | 'vfio-kvm' | 'sriov-vgpu';

export interface GpuPassthroughDevice {
  id: string;
  pciAddress: string;
  vendor: string;
  model: string;
  driver: string;
  iommuGroup: number;
  renderNode: string;
  mode: GpuAssignmentMode;
  assignedTarget: string;
  maxTranscodeStreams: number;
  vramGb: number;
  tempC: number;
}

export interface GpuPassthroughSummary {
  totalGpus: number;
  totalMaxStreams: number;
  vfioBoundCount: number;
  hostMediaCount: number;
  maxTempC: number;
}

export const DEFAULT_GPU_DEVICES: GpuPassthroughDevice[] = [
  {
    id: 'gpu-igpu-0',
    pciAddress: '0000:00:02.0',
    vendor: 'Intel',
    model: 'Intel Arc / UHD Graphics (QuickSync VA-API)',
    driver: 'i915',
    iommuGroup: 2,
    renderNode: '/dev/dri/renderD128',
    mode: 'host-vaapi',
    assignedTarget: 'jellyfin + immich',
    maxTranscodeStreams: 6,
    vramGb: 4,
    tempC: 44,
  },
  {
    id: 'gpu-dgpu-1',
    pciAddress: '0000:01:00.0',
    vendor: 'NVIDIA',
    model: 'NVIDIA RTX A2000 12GB (NVENC/NVDEC)',
    driver: 'nvidia',
    iommuGroup: 14,
    renderNode: '/dev/nvidia0',
    mode: 'nvenc-container',
    assignedTarget: 'plex-transcode',
    maxTranscodeStreams: 12,
    vramGb: 12,
    tempC: 51,
  },
];

export function evaluateGpuPassthrough(devices: GpuPassthroughDevice[]): GpuPassthroughSummary {
  const totalMaxStreams = devices.reduce((s, d) => s + (d.mode === 'vfio-kvm' ? 0 : d.maxTranscodeStreams), 0);
  const vfioBoundCount = devices.filter((d) => d.mode === 'vfio-kvm').length;
  const hostMediaCount = devices.filter((d) => d.mode === 'host-vaapi' || d.mode === 'nvenc-container').length;
  const maxTempC = devices.length > 0 ? Math.max(...devices.map((d) => d.tempC)) : 0;
  return {
    totalGpus: devices.length,
    totalMaxStreams,
    vfioBoundCount,
    hostMediaCount,
    maxTempC,
  };
}

export function generateGpuRuntimeSnippet(devices: GpuPassthroughDevice[]): string {
  const lines = [
    `# ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — GPU-Transcoding & VFIO-Passthrough`,
  ];
  for (const d of devices) {
    if (d.mode === 'host-vaapi') {
      lines.push(`# ${d.model} (VA-API / QuickSync -> ${d.assignedTarget})`);
      lines.push(`docker run --device ${d.renderNode}:${d.renderNode} -e LIBVA_DRIVER_NAME=iHD ${d.assignedTarget.split(/\s+/)[0] || 'jellyfin'}`);
    } else if (d.mode === 'nvenc-container') {
      lines.push(`# ${d.model} (NVIDIA Container Toolkit NVENC -> ${d.assignedTarget})`);
      lines.push(`docker run --gpus all -e NVIDIA_DRIVER_CAPABILITIES=compute,video,utility ${d.assignedTarget.split(/\s+/)[0] || 'plex'}`);
    } else if (d.mode === 'vfio-kvm') {
      lines.push(`# ${d.model} (Exklusives KVM VFIO-PCI Passthrough -> ${d.assignedTarget})`);
      lines.push(`echo "options vfio-pci ids=${d.pciAddress}" | sudo tee /etc/modprobe.d/vfio-${d.id}.conf`);
    } else {
      lines.push(`# ${d.model} (SR-IOV vGPU Partitionierung -> ${d.assignedTarget})`);
      lines.push(`echo 2 | sudo tee /sys/bus/pci/devices/${d.pciAddress}/sriov_numvfs`);
    }
  }
  return lines.join('\n');
}

export function buildGpuPassthroughEvidenceReport(
  hostname: string,
  devices: GpuPassthroughDevice[],
  sriovVfs = 2
): { filename: string; text: string; sha256: string } {
  const summary = evaluateGpuPassthrough(devices);
  const unsigned = [
    '========================================================================',
    `  ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — GPU-Transcoding & Hardware-Passthrough`,
    '========================================================================',
    `Host: ${hostname} | GPUs: ${summary.totalGpus} | Parallel-Streams (Host): ${summary.totalMaxStreams} | VFIO-KVM: ${summary.vfioBoundCount} | SR-IOV VFs: ${sriovVfs}`,
    '',
    ...devices.map(
      (d) =>
        `  - ${d.pciAddress} [${d.vendor}] ${d.model} · IOMMU #${d.iommuGroup} · ${d.mode} -> ${d.assignedTarget} (${d.tempC} °C)`
    ),
  ].join('\n');
  const sha256 = sha256HexSync(unsigned);
  return {
    filename: `arctisos-gpu-passthrough-${hostname}.txt`,
    text: `${unsigned}\nSHA-256: ${sha256}\n`,
    sha256,
  };
}
