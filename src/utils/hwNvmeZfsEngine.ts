import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import { sha256HexSync } from './systemHandoverPassport';

export interface NvmeHealthDevice {
  device: string;
  model: string;
  pcieLinkCurrent: string;
  pcieLinkMax: string;
  wearPct: number;
  tbwWrittenTb: number;
  tbwRatedTb: number;
  tempC: number;
  criticalWarning: number;
}

export interface ZfsArcTuningProfile {
  arcMaxGb: number;
  arcMinGb: number;
  primarycache: 'all' | 'metadata' | 'none';
  l2arcWriteMaxMb: number;
  l2arcNoprefetch: boolean;
  prefetchEnabled: boolean;
}

export interface NvmePcieAuditSummary {
  totalNvme: number;
  degradedPcieLinks: number;
  maxWearPct: number;
  avgTempC: number;
  estimatedYearsLeftMin: number;
}

export const DEFAULT_NVME_DEVICES: NvmeHealthDevice[] = [
  {
    device: '/dev/nvme0n1',
    model: 'Samsung PM9A3 1.92TB NVMe',
    pcieLinkCurrent: 'Gen4 x4',
    pcieLinkMax: 'Gen4 x4',
    wearPct: 8,
    tbwWrittenTb: 142.4,
    tbwRatedTb: 1800,
    tempC: 39,
    criticalWarning: 0,
  },
  {
    device: '/dev/nvme1n1',
    model: 'WD Red SN700 2TB NVMe',
    pcieLinkCurrent: 'Gen3 x4',
    pcieLinkMax: 'Gen3 x4',
    wearPct: 14,
    tbwWrittenTb: 350.0,
    tbwRatedTb: 2500,
    tempC: 42,
    criticalWarning: 0,
  },
  {
    device: '/dev/nvme2n1',
    model: 'Kioxia CD6 3.84TB U.2 NVMe',
    pcieLinkCurrent: 'Gen3 x2',
    pcieLinkMax: 'Gen4 x4',
    wearPct: 21,
    tbwWrittenTb: 810.5,
    tbwRatedTb: 7000,
    tempC: 46,
    criticalWarning: 0,
  },
];

export const DEFAULT_ZFS_ARC_TUNING: ZfsArcTuningProfile = {
  arcMaxGb: 16,
  arcMinGb: 4,
  primarycache: 'all',
  l2arcWriteMaxMb: 64,
  l2arcNoprefetch: true,
  prefetchEnabled: true,
};

export function evaluateNvmePcieAudit(devices: NvmeHealthDevice[]): NvmePcieAuditSummary {
  if (devices.length === 0) {
    return { totalNvme: 0, degradedPcieLinks: 0, maxWearPct: 0, avgTempC: 0, estimatedYearsLeftMin: 0 };
  }
  const degradedPcieLinks = devices.filter((d) => d.pcieLinkCurrent !== d.pcieLinkMax).length;
  const maxWearPct = Math.max(...devices.map((d) => d.wearPct));
  const avgTempC = Number((devices.reduce((s, d) => s + d.tempC, 0) / devices.length).toFixed(1));
  const yearsList = devices.map((d) => {
    const remainingPct = Math.max(1, 100 - d.wearPct);
    const annualWear = Math.max(2, d.wearPct / 1.5);
    return Number((remainingPct / annualWear).toFixed(1));
  });
  return {
    totalNvme: devices.length,
    degradedPcieLinks,
    maxWearPct,
    avgTempC,
    estimatedYearsLeftMin: Math.min(...yearsList),
  };
}

export function generateZfsModprobeConfig(tuning: ZfsArcTuningProfile): string {
  const maxBytes = Math.max(1, Math.round(tuning.arcMaxGb)) * 1024 * 1024 * 1024;
  const minBytes = Math.max(1, Math.min(tuning.arcMaxGb, Math.round(tuning.arcMinGb))) * 1024 * 1024 * 1024;
  const l2WriteBytes = Math.max(8, Math.round(tuning.l2arcWriteMaxMb)) * 1024 * 1024;
  return [
    `# ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — /etc/modprobe.d/zfs.conf`,
    `options zfs zfs_arc_max=${maxBytes}`,
    `options zfs zfs_arc_min=${minBytes}`,
    `options zfs l2arc_write_max=${l2WriteBytes}`,
    `options zfs l2arc_noprefetch=${tuning.l2arcNoprefetch ? 1 : 0}`,
    `options zfs zfs_prefetch_disable=${tuning.prefetchEnabled ? 0 : 1}`,
    `# Dataset-Policy: sudo zfs set primarycache=${tuning.primarycache} tank`,
  ].join('\n');
}

export function buildHwNvmeZfsEvidenceReport(
  hostname: string,
  devices: NvmeHealthDevice[],
  tuning: ZfsArcTuningProfile,
  arcHitRatioPct = 96.4
): { filename: string; text: string; sha256: string } {
  const summary = evaluateNvmePcieAudit(devices);
  const unsigned = [
    '========================================================================',
    `  ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — NVMe SMART, PCIe-Lane & ZFS-ARC Diagnose`,
    '========================================================================',
    `Host: ${hostname}`,
    `NVMe-Laufwerke: ${summary.totalNvme} | PCIe-Link-Engpässe: ${summary.degradedPcieLinks} | Max. Wear: ${summary.maxWearPct}%`,
    `Ø Temperatur: ${summary.avgTempC} °C | Min. Restlaufzeit-Prognose: ~${summary.estimatedYearsLeftMin} Jahre`,
    `ZFS ARC Hit-Ratio: ${arcHitRatioPct.toFixed(1)} % | ARC Min/Max: ${tuning.arcMinGb}/${tuning.arcMaxGb} GiB | primarycache=${tuning.primarycache}`,
    '',
    'Laufwerks-Matrix:',
    ...devices.map(
      (d) =>
        `  - ${d.device} (${d.model}) | PCIe ${d.pcieLinkCurrent}/${d.pcieLinkMax} | Wear ${d.wearPct}% (${d.tbwWrittenTb}/${d.tbwRatedTb} TBW) | ${d.tempC} °C`
    ),
  ].join('\n');
  const sha256 = sha256HexSync(unsigned);
  return {
    filename: `arctisos-hw-nvme-zfs-${hostname}.txt`,
    text: `${unsigned}\nSHA-256: ${sha256}\n`,
    sha256,
  };
}
