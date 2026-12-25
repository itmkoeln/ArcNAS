import { DiskDevice, NasState } from '../types/nas';

export type BtrfsRaidProfile =
  | 'single'
  | 'dup'
  | 'raid0'
  | 'raid1'
  | 'raid1c3'
  | 'raid10'
  | 'raid5'
  | 'raid6';

export type BtrfsWorkloadProfile =
  | 'nas-general'
  | 'k3s-docker'
  | 'vm-databases'
  | 'archive-backup';

export type BtrfsMediaClass = 'nvme' | 'ssd' | 'hdd' | 'mixed';

export interface BtrfsRaidProfileMeta {
  id: BtrfsRaidProfile;
  label: string;
  minDisks: number;
  redundancy: string;
  stability: 'Produktiv' | 'Warnung (Write-Hole)';
  description: string;
  recommendedMeta: BtrfsRaidProfile;
}

export const BTRFS_RAID_PROFILES: BtrfsRaidProfileMeta[] = [
  {
    id: 'single',
    label: 'Single (Keine Redundanz)',
    minDisks: 1,
    redundancy: '0 Laufwerksausfälle',
    stability: 'Produktiv',
    description: 'Maximale Kapazität für Einzellaufwerke oder JBOD; Metadaten sollten auf DUP stehen.',
    recommendedMeta: 'dup',
  },
  {
    id: 'dup',
    label: 'DUP (Dupliziert auf 1 Disk)',
    minDisks: 1,
    redundancy: 'Bit-Rot-Schutz auf 1 Disk',
    stability: 'Produktiv',
    description: 'Speichert 2 Kopien pro Block auf demselben Datenträger — ideal für Metadaten auf Einzel-SSDs.',
    recommendedMeta: 'dup',
  },
  {
    id: 'raid0',
    label: 'RAID0 (Striping)',
    minDisks: 2,
    redundancy: '0 Laufwerksausfälle',
    stability: 'Produktiv',
    description: 'Hoher Durchsatz über alle Laufwerke ohne Ausfallschutz (nur für Scratch/Cache).',
    recommendedMeta: 'raid1',
  },
  {
    id: 'raid1',
    label: 'RAID1 (2-fach Spiegelung)',
    minDisks: 2,
    redundancy: '1 Laufwerksausfall',
    stability: 'Produktiv',
    description: 'Standard-Empfehlung für produktive Btrfs NAS-Pools; unterstützt gemischte Laufwerksgrößen.',
    recommendedMeta: 'raid1',
  },
  {
    id: 'raid1c3',
    label: 'RAID1C3 (3-fach Spiegelung)',
    minDisks: 3,
    redundancy: '2 Laufwerksausfälle',
    stability: 'Produktiv',
    description: 'Höchste Ausfallsicherheit für kritische Metadaten und wichtige NAS-Daten (Kernel ≥ 5.5).',
    recommendedMeta: 'raid1c3',
  },
  {
    id: 'raid10',
    label: 'RAID10 (Stripe + Mirror)',
    minDisks: 4,
    redundancy: 'Mind. 1 Laufwerksausfall',
    stability: 'Produktiv',
    description: 'Hohe IOPS + Spiegelung ab 4 Laufwerken; ideal für VM-Images und schnelle NVMe-Arrays.',
    recommendedMeta: 'raid1c3',
  },
  {
    id: 'raid5',
    label: 'RAID5 (1× Parität)',
    minDisks: 3,
    redundancy: '1 Laufwerksausfall',
    stability: 'Warnung (Write-Hole)',
    description: 'Nicht für Metadaten nutzen! Falls RAID5 für Daten gewählt wird, Metadaten zwingend auf RAID1/RAID1C3 setzen.',
    recommendedMeta: 'raid1c3',
  },
  {
    id: 'raid6',
    label: 'RAID6 (2× Parität)',
    minDisks: 4,
    redundancy: '2 Laufwerksausfälle',
    stability: 'Warnung (Write-Hole)',
    description: 'Btrfs RAID6 hat ein bekanntes Write-Hole bei Stromausfall — Metadaten unbedingt als RAID1C3 absichern.',
    recommendedMeta: 'raid1c3',
  },
];

export interface BtrfsSubvolumeSpec {
  id: string;
  name: string;
  mountpoint: string;
  compression: 'zstd:3' | 'zstd:1' | 'zstd:6' | 'lz4' | 'none';
  nocow: boolean;
  snapperEnabled: boolean;
  purpose: string;
}

export type BtrfsPresetKey = 'arctis-root-k3s' | 'nas-data-pool' | 'minimal-root';

export const BTRFS_SUBVOLUME_PRESETS: Record<
  BtrfsPresetKey,
  { label: string; description: string; subvolumes: BtrfsSubvolumeSpec[] }
> = {
  'arctis-root-k3s': {
    label: 'ArctisOS Root + K3s & Docker',
    description: 'Vollständiges System-Layout mit NoCoW-Subvolumes für K3s/Docker & sauberer Snapper-Trennung.',
    subvolumes: [
      {
        id: 'sv-root',
        name: '@',
        mountpoint: '/',
        compression: 'zstd:3',
        nocow: false,
        snapperEnabled: true,
        purpose: 'Arch Linux System-Root (Snapper-Rollback-fähig)',
      },
      {
        id: 'sv-srv',
        name: '@srv',
        mountpoint: '/srv',
        compression: 'zstd:3',
        nocow: false,
        snapperEnabled: true,
        purpose: 'NAS-Freigaben, K3s Local-Path Storage & Web-Assets',
      },
      {
        id: 'sv-var-log',
        name: '@var_log',
        mountpoint: '/var/log',
        compression: 'zstd:1',
        nocow: false,
        snapperEnabled: false,
        purpose: 'Systemd-Journal & Service-Logs (vom Root-Rollback ausgenommen)',
      },
      {
        id: 'sv-snapshots',
        name: '@snapshots',
        mountpoint: '/.snapshots',
        compression: 'zstd:3',
        nocow: false,
        snapperEnabled: false,
        purpose: 'Snapper Snapshot-Verzeichnis',
      },
      {
        id: 'sv-docker',
        name: '@docker',
        mountpoint: '/var/lib/docker',
        compression: 'none',
        nocow: true,
        snapperEnabled: false,
        purpose: 'Docker Overlay2 Layer (NoCoW verhindert Fragmentierung)',
      },
      {
        id: 'sv-k3s',
        name: '@k3s',
        mountpoint: '/var/lib/rancher/k3s',
        compression: 'none',
        nocow: true,
        snapperEnabled: false,
        purpose: 'K3s containerd & etcd/SQLite State (NoCoW + sauberer Restart)',
      },
    ],
  },
  'nas-data-pool': {
    label: 'NAS Daten- & Medien-Pool',
    description: 'Getrennte Subvolumes für SMB/NFS-Freigaben, Backups und NoCoW VM-Disks.',
    subvolumes: [
      {
        id: 'sv-data',
        name: '@data',
        mountpoint: '/srv/btrfs-pool/data',
        compression: 'zstd:3',
        nocow: false,
        snapperEnabled: true,
        purpose: 'Allgemeine SMB3 / NFSv4.2 Freigaben',
      },
      {
        id: 'sv-backups',
        name: '@backups',
        mountpoint: '/srv/btrfs-pool/backups',
        compression: 'zstd:3',
        nocow: false,
        snapperEnabled: true,
        purpose: 'Restic / Borg / Time Machine Sicherungen',
      },
      {
        id: 'sv-vms',
        name: '@vm_images',
        mountpoint: '/srv/btrfs-pool/vms',
        compression: 'none',
        nocow: true,
        snapperEnabled: false,
        purpose: 'KVM/QEMU qcow2 & raw Images (chattr +C NoCoW)',
      },
    ],
  },
  'minimal-root': {
    label: 'Minimal (ArctisOS Standard)',
    description: 'Kompaktes 4-Subvolume-Layout analog zum archvault-install.sh Standard.',
    subvolumes: [
      {
        id: 'sv-min-root',
        name: '@',
        mountpoint: '/',
        compression: 'zstd:3',
        nocow: false,
        snapperEnabled: true,
        purpose: 'System-Root',
      },
      {
        id: 'sv-min-srv',
        name: '@srv',
        mountpoint: '/srv',
        compression: 'zstd:3',
        nocow: false,
        snapperEnabled: true,
        purpose: 'NAS-Nutzdaten',
      },
      {
        id: 'sv-min-log',
        name: '@var_log',
        mountpoint: '/var/log',
        compression: 'zstd:1',
        nocow: false,
        snapperEnabled: false,
        purpose: 'Systemprotokolle',
      },
      {
        id: 'sv-min-snap',
        name: '@snapshots',
        mountpoint: '/.snapshots',
        compression: 'zstd:3',
        nocow: false,
        snapperEnabled: false,
        purpose: 'Snapshots',
      },
    ],
  },
};

export interface BtrfsWizardConfig {
  poolLabel: string;
  baseMountpoint: string;
  devices: string[];
  dataProfile: BtrfsRaidProfile;
  metadataProfile: BtrfsRaidProfile;
  subvolumes: BtrfsSubvolumeSpec[];
  noatime: boolean;
  spaceCacheV2: boolean;
  discardAsync: boolean;
  autodefrag: boolean;
  stripSubvolId: boolean;
  configureSnapper: boolean;
  ssdFlag?: boolean;
  commitIntervalSec?: number;
  defaultCompression?: 'zstd:1' | 'zstd:3' | 'zstd:6' | 'lz4' | 'none';
}

export interface BtrfsDetailedCapacity {
  rawGb: number;
  usableGb: number;
  redundancyGb: number;
  metadataReserveGb: number;
  unallocatedMismatchGb: number;
  efficiencyPct: number;
  readScaleLabel: string;
  writeScaleLabel: string;
  maxFailuresLabel: string;
  valid: boolean;
}

export function calculateBtrfsUsableCapacityGb(
  diskCapacitiesGb: number[],
  dataProfile: BtrfsRaidProfile
): { rawGb: number; usableGb: number; efficiencyPct: number } {
  const detailed = calculateBtrfsDetailedCapacity(diskCapacitiesGb, dataProfile);
  return {
    rawGb: detailed.rawGb,
    usableGb: detailed.usableGb,
    efficiencyPct: detailed.efficiencyPct,
  };
}

export function calculateBtrfsDetailedCapacity(
  diskCapacitiesGb: number[],
  dataProfile: BtrfsRaidProfile
): BtrfsDetailedCapacity {
  if (diskCapacitiesGb.length === 0) {
    return {
      rawGb: 0,
      usableGb: 0,
      redundancyGb: 0,
      metadataReserveGb: 0,
      unallocatedMismatchGb: 0,
      efficiencyPct: 0,
      readScaleLabel: '0×',
      writeScaleLabel: '0×',
      maxFailuresLabel: '0 Disks',
      valid: false,
    };
  }
  const sorted = [...diskCapacitiesGb].sort((a, b) => b - a);
  const rawGb = sorted.reduce((s, v) => s + v, 0);
  const n = sorted.length;
  const minDisk = sorted[n - 1];
  const maxDisk = sorted[0];

  let grossUsable = 0;
  let unallocatedMismatch = 0;
  let valid = true;
  let readScaleLabel = '1×';
  let writeScaleLabel = '1×';
  let maxFailuresLabel = '0 Disks';

  switch (dataProfile) {
    case 'single':
      grossUsable = rawGb;
      readScaleLabel = '1×';
      writeScaleLabel = '1×';
      maxFailuresLabel = '0 Disks';
      break;
    case 'dup':
      grossUsable = rawGb / 2;
      readScaleLabel = '1×';
      writeScaleLabel = '0,5×';
      maxFailuresLabel = 'Bit-Rot (1 Disk)';
      break;
    case 'raid0':
      valid = n >= 2;
      grossUsable = valid ? rawGb : 0;
      readScaleLabel = `${n}× (Striping)`;
      writeScaleLabel = `${n}× (Striping)`;
      maxFailuresLabel = '0 Disks';
      break;
    case 'raid1': {
      valid = n >= 2;
      if (valid) {
        const restSum = rawGb - maxDisk;
        if (maxDisk > restSum) {
          unallocatedMismatch = maxDisk - restSum;
          grossUsable = restSum;
        } else {
          grossUsable = rawGb / 2;
        }
      }
      readScaleLabel = `${Math.min(n, 2)}× (PID-Split)`;
      writeScaleLabel = '1× (Mirror)';
      maxFailuresLabel = '1 Disk';
      break;
    }
    case 'raid1c3': {
      valid = n >= 3;
      if (valid) {
        const maxPossible = Math.min(rawGb / 3, rawGb - maxDisk - (sorted[1] ?? 0));
        grossUsable = Math.max(0, maxPossible);
        unallocatedMismatch = Math.max(0, rawGb - grossUsable * 3);
      }
      readScaleLabel = `${Math.min(n, 3)}× (3-fach Mirror)`;
      writeScaleLabel = '1× (3-fach Copy)';
      maxFailuresLabel = '2 Disks';
      break;
    }
    case 'raid10': {
      valid = n >= 4;
      if (valid) {
        const usableRaw = minDisk * n;
        unallocatedMismatch = Math.max(0, rawGb - usableRaw);
        grossUsable = usableRaw / 2;
      }
      readScaleLabel = `${n}× (Stripe+Mirror)`;
      writeScaleLabel = `${Math.floor(n / 2)}× (Stripe+Mirror)`;
      maxFailuresLabel = '1–2 Disks (je Mirror)';
      break;
    }
    case 'raid5': {
      valid = n >= 3;
      if (valid) {
        const usableRaw = minDisk * n;
        unallocatedMismatch = Math.max(0, rawGb - usableRaw);
        grossUsable = minDisk * (n - 1);
      }
      readScaleLabel = `${Math.max(1, n - 1)}×`;
      writeScaleLabel = `${Math.max(1, n - 1)}× (Parität)`;
      maxFailuresLabel = '1 Disk (Write-Hole)';
      break;
    }
    case 'raid6': {
      valid = n >= 4;
      if (valid) {
        const usableRaw = minDisk * n;
        unallocatedMismatch = Math.max(0, rawGb - usableRaw);
        grossUsable = minDisk * (n - 2);
      }
      readScaleLabel = `${Math.max(1, n - 2)}×`;
      writeScaleLabel = `${Math.max(1, n - 2)}× (2× Parität)`;
      maxFailuresLabel = '2 Disks (Write-Hole)';
      break;
    }
  }

  const metadataReserveGb = valid ? Math.max(2, Math.round(grossUsable * 0.025)) : 0;
  const usableGb = valid ? Math.max(0, Math.round(grossUsable - metadataReserveGb)) : 0;
  const unallocatedMismatchGb = valid ? Math.round(unallocatedMismatch) : 0;
  const redundancyGb = valid
    ? Math.max(0, Math.round(rawGb - usableGb - metadataReserveGb - unallocatedMismatchGb))
    : 0;
  const efficiencyPct = rawGb > 0 && valid ? Math.round((usableGb / rawGb) * 100) : 0;

  return {
    rawGb: Math.round(rawGb),
    usableGb,
    redundancyGb,
    metadataReserveGb,
    unallocatedMismatchGb,
    efficiencyPct,
    readScaleLabel,
    writeScaleLabel,
    maxFailuresLabel,
    valid,
  };
}

export function detectBtrfsMediaClass(
  selectedDevices: string[],
  disks: DiskDevice[]
): BtrfsMediaClass {
  let nvmeCount = 0;
  let ssdCount = 0;
  let hddCount = 0;

  selectedDevices.forEach((devPath) => {
    const match = disks.find((d) => d.devicePath === devPath);
    if (match) {
      if (match.interfaceType.includes('NVMe') || devPath.includes('nvme')) {
        nvmeCount += 1;
      } else if (match.rpm.toLowerCase().includes('ssd') || match.rpm === '0' || match.rpm === 'NVMe') {
        ssdCount += 1;
      } else {
        hddCount += 1;
      }
    } else if (devPath.includes('nvme')) {
      nvmeCount += 1;
    } else {
      hddCount += 1;
    }
  });

  if (nvmeCount > 0 && hddCount === 0 && ssdCount === 0) return 'nvme';
  if (hddCount > 0 && nvmeCount === 0 && ssdCount === 0) return 'hdd';
  if ((nvmeCount > 0 || ssdCount > 0) && hddCount === 0) return 'ssd';
  return 'mixed';
}

export interface BtrfsAutoMountRecommendation {
  mediaClass: BtrfsMediaClass;
  mediaLabel: string;
  noatime: boolean;
  spaceCacheV2: boolean;
  discardAsync: boolean;
  autodefrag: boolean;
  ssdFlag: boolean;
  stripSubvolId: boolean;
  commitIntervalSec: number;
  defaultCompression: 'zstd:1' | 'zstd:3' | 'zstd:6' | 'lz4' | 'none';
  mountPreview: string;
  reasons: string[];
}

export function computeOptimalBtrfsMountOptions(params: {
  mediaClass: BtrfsMediaClass;
  dataProfile: BtrfsRaidProfile;
  workload: BtrfsWorkloadProfile;
}): BtrfsAutoMountRecommendation {
  const { mediaClass, dataProfile, workload } = params;
  const isFlash = mediaClass === 'nvme' || mediaClass === 'ssd';
  const mediaLabelMap: Record<BtrfsMediaClass, string> = {
    nvme: 'Reines NVMe PCIe Flash-Array',
    ssd: 'Flash / SSD-Array',
    hdd: 'Rotierende HDDs (Spindel)',
    mixed: 'Gemischter Flash + HDD Verbund',
  };

  let defaultCompression: BtrfsAutoMountRecommendation['defaultCompression'] = 'zstd:3';
  let autodefrag = false;
  let commitIntervalSec = 30;
  const reasons: string[] = [];

  if (workload === 'k3s-docker') {
    defaultCompression = mediaClass === 'nvme' ? 'zstd:1' : 'zstd:3';
    commitIntervalSec = 60;
    reasons.push('K3s / Docker: zstd:1 + commit=60 reduziert Metadaten-Syncs und erhält niedrige Container-Latenz.');
    reasons.push('Für @k3s & @docker wird automatisch NoCoW (chattr +C) empfohlen.');
  } else if (workload === 'vm-databases') {
    defaultCompression = 'lz4';
    commitIntervalSec = 60;
    reasons.push('VM-Images / Datenbanken: lz4 für Systemdaten + zwingendes NoCoW (chattr +C) auf VM/DB-Subvolumes.');
  } else if (workload === 'archive-backup') {
    defaultCompression = 'zstd:6';
    commitIntervalSec = 120;
    reasons.push('Archiv & Backup: zstd:6 maximiert die Speicherersparnis bei sequenziellen Backups (commit=120).');
  } else {
    defaultCompression = mediaClass === 'nvme' ? 'zstd:1' : 'zstd:3';
    commitIntervalSec = 30;
    reasons.push(
      mediaClass === 'nvme'
        ? 'NVMe erkannt: zstd:1 nutzt maximale PCIe-Bandbreite ohne CPU-Flaschenhals.'
        : 'Standard NAS (SMB3/NFS): zstd:3 bietet das beste Verhältnis aus Kompression & Durchsatz.'
    );
  }

  const discardAsync = isFlash;
  const ssdFlag = isFlash;
  if (isFlash) {
    reasons.push('Flash/NVMe erkannt: ssd + discard=async (asynchrones TRIM ab Kernel 5.6) aktiviert, autodefrag aus.');
  } else {
    autodefrag = workload === 'nas-general';
    reasons.push(
      'HDD-Spindeln erkannt: discard=async deaktiviert; ' +
        (autodefrag ? 'autodefrag für kleinere Dateien aktiviert.' : 'autodefrag für große sequenzielle Blöcke deaktiviert.')
    );
  }

  if (dataProfile === 'raid0') {
    reasons.push('RAID0 Striping: space_cache=v2 + noatime maximieren parallelen Durchsatz (keine Ausfallsicherheit!).');
  } else if (dataProfile === 'raid10') {
    reasons.push('RAID10: Hohe parallele IOPS + Mirror-Schutz — space_cache=v2 & commit-Tuning halten Latenz konstant.');
  } else if (dataProfile === 'raid1' || dataProfile === 'raid1c3') {
    reasons.push(`${dataProfile.toUpperCase()}: PID-basiertes Read-Balancing + Snapper-sichere Mounts ohne subvolid-Lock.`);
  }

  const opts = [
    'noatime',
    'space_cache=v2',
    ssdFlag ? 'ssd' : null,
    discardAsync ? 'discard=async' : null,
    autodefrag ? 'autodefrag' : null,
    `compress=${defaultCompression}`,
    `commit=${commitIntervalSec}`,
  ]
    .filter(Boolean)
    .join(',');

  return {
    mediaClass,
    mediaLabel: mediaLabelMap[mediaClass],
    noatime: true,
    spaceCacheV2: true,
    discardAsync,
    autodefrag,
    ssdFlag,
    stripSubvolId: true,
    commitIntervalSec,
    defaultCompression,
    mountPreview: opts,
    reasons,
  };
}

export function buildBtrfsMountOptions(
  cfg: BtrfsWizardConfig,
  sv: BtrfsSubvolumeSpec
): string {
  const opts: string[] = [];
  if (cfg.noatime) opts.push('noatime');
  if (cfg.spaceCacheV2) opts.push('space_cache=v2');
  if (cfg.ssdFlag) opts.push('ssd');
  if (cfg.discardAsync) opts.push('discard=async');
  if (cfg.autodefrag && !sv.nocow) opts.push('autodefrag');
  if (sv.nocow) {
    opts.push('nodatacow');
  } else {
    const comp = sv.compression !== 'none' ? sv.compression : cfg.defaultCompression;
    if (comp && comp !== 'none') {
      opts.push(`compress=${comp}`);
    }
  }
  if (cfg.commitIntervalSec && cfg.commitIntervalSec !== 30) {
    opts.push(`commit=${cfg.commitIntervalSec}`);
  }
  opts.push(`subvol=${sv.name}`);
  return opts.join(',');
}

export function generateBtrfsFstabSnippet(cfg: BtrfsWizardConfig): string {
  const lines = [
    `# /etc/fstab — ArctisOS Btrfs Subvolumes (${cfg.poolLabel})`,
    `# Hinweis: Bewusst OHNE subvolid=<id>, damit Snapper-Rollbacks fehlerfrei greifen!`,
  ];
  cfg.subvolumes.forEach((sv) => {
    const opts = buildBtrfsMountOptions(cfg, sv);
    lines.push(`UUID=<BTRFS_UUID_${cfg.poolLabel.toUpperCase()}>  ${sv.mountpoint}  btrfs  ${opts}  0 0`);
  });
  return `${lines.join('\n')}\n`;
}

export function generateBtrfsWizardScript(cfg: BtrfsWizardConfig): string {
  const cleanLabel = cfg.poolLabel.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '_') || 'ARCTIS_BTRFS';
  const devices = cfg.devices.length > 0 ? cfg.devices : ['/dev/nvme0n1p3'];
  const primaryDev = devices[0];
  const devList = devices.map((d) => `"${d}"`).join(' ');

  const createSubvolLines = cfg.subvolumes
    .map((sv) => `btrfs subvolume create "\${TMP_MNT}/${sv.name}"`)
    .join('\n');

  const nocowLines = cfg.subvolumes
    .filter((sv) => sv.nocow)
    .map(
      (sv) =>
        `chattr +C "\${TMP_MNT}/${sv.name}" && echo "  [✓] NoCoW (chattr +C) gesetzt für ${sv.name} (${sv.mountpoint})"`
    )
    .join('\n');

  const mountLines = cfg.subvolumes
    .map((sv) => {
      const opts = buildBtrfsMountOptions(cfg, sv);
      const target = sv.mountpoint === '/' ? '/mnt' : `\${TARGET_PREFIX}${sv.mountpoint}`;
      return `mkdir -p "${target}"\nmount -t btrfs -o "${opts}" "${primaryDev}" "${target}"`;
    })
    .join('\n');

  const fstabLines = cfg.subvolumes
    .map((sv) => {
      const opts = buildBtrfsMountOptions(cfg, sv);
      return `printf 'UUID=%s  ${sv.mountpoint}  btrfs  ${opts}  0 0\\n' "\${FS_UUID}" >> "\${FSTAB_FILE}"`;
    })
    .join('\n');

  const isRootLayout = cfg.subvolumes.some((sv) => sv.mountpoint === '/');

  return `#!/usr/bin/env bash
# ==============================================================================
# ArctisOS NAS — Btrfs Subvolume & RAID-Profil Einrichtungs-Skript
# Label: ${cleanLabel} · Data: ${cfg.dataProfile.toUpperCase()} · Metadata: ${cfg.metadataProfile.toUpperCase()}
# Geräte: ${devices.join(', ')}
# ==============================================================================
set -euo pipefail

if [[ "$(id -u)" -ne 0 ]]; then
  echo "FEHLER: Bitte als root (sudo) ausführen."
  exit 1
fi

TARGET_PREFIX="${isRootLayout ? '/mnt' : ''}"
FSTAB_FILE="${isRootLayout ? '/mnt/etc/fstab' : '/etc/fstab'}"
TMP_MNT="$(mktemp -d /tmp/arctis-btrfs-init.XXXXXX)"

cleanup() {
  umount "\${TMP_MNT}" 2>/dev/null || true
  rmdir "\${TMP_MNT}" 2>/dev/null || true
}
trap cleanup EXIT

echo "[1/5] Formatiere Btrfs-Verbund (${cleanLabel} · -d ${cfg.dataProfile} -m ${cfg.metadataProfile})..."
mkfs.btrfs -f -L "${cleanLabel}" -d "${cfg.dataProfile}" -m "${cfg.metadataProfile}" ${devList}

echo "[2/5] Hänge Top-Level Subvolume (ID 5) ein und lege Subvolumes an..."
mount -t btrfs "${primaryDev}" "\${TMP_MNT}"
${createSubvolLines}

${
  nocowLines
    ? `echo "[3/5] Setze NoCoW-Attribute (chattr +C) vor dem ersten Schreibvorgang..."\n${nocowLines}`
    : 'echo "[3/5] Keine NoCoW-Subvolumes konfiguriert — überspringe chattr +C."'
}

umount "\${TMP_MNT}"

echo "[4/5] Hänge alle Subvolumes mit optimierten Mount-Optionen ein..."
${mountLines}

echo "[5/5] Schreibe saubere /etc/fstab Einträge (ohne subvolid-Lock)..."
FS_UUID="$(blkid -s UUID -o value "${primaryDev}")"
mkdir -p "$(dirname "\${FSTAB_FILE}")"
${cfg.stripSubvolId ? `sed -i -E 's/,subvolid=[0-9]+//g' "\${FSTAB_FILE}" 2>/dev/null || true` : '# subvolid Bereinigung deaktiviert'}
${fstabLines}

${
  cfg.configureSnapper
    ? `if command -v snapper >/dev/null 2>&1; then
  echo "[Bonus] Prüfe Snapper-Konfiguration & aktiviere automatische Timeline-Timer..."
  systemctl enable --now snapper-timeline.timer snapper-cleanup.timer 2>/dev/null || true
fi`
    : '# Snapper Timer nicht aktiviert'
}

echo "=================================================================="
echo "  Btrfs-Verbund '${cleanLabel}' erfolgreich eingerichtet!"
echo "  • UUID:     \${FS_UUID}"
echo "  • Profile:  Data=${cfg.dataProfile} · Metadata=${cfg.metadataProfile}"
echo "  • Status:   btrfs filesystem df ${isRootLayout ? '/mnt' : cfg.baseMountpoint}"
echo "  • Prüfung:  btrfs device stats ${isRootLayout ? '/mnt' : cfg.baseMountpoint}"
echo "=================================================================="
`;
}

export interface BtrfsDiagnosticCheck {
  id: string;
  title: string;
  category: 'Subvolumes & fstab' | 'Boot & Kernel' | 'K3s / Docker / WebGUI' | 'RAID & Integrität';
  status: 'OK' | 'WARNUNG' | 'KRITISCH';
  summary: string;
  detail: string;
  inspectCmd: string;
  fixSummary: string;
  fixSnippet: string;
}

export function evaluateBtrfsDiagnostics(
  state: NasState,
  targetLabel: string,
  targetMount: string,
  targetDevice: string
): BtrfsDiagnosticCheck[] {
  const btrfsPools = state.pools.filter((p) => p.fsType === 'Btrfs');
  const activePool = btrfsPools.find((p) => p.name === targetLabel);
  const usesRaid56 = activePool ? /raid[56]/i.test(activePool.topology) : false;
  const k3sEnabled = state.k3s.enabled;
  const hasDemoK3sIp = state.k3s.nodeIp === '10.10.20.10';

  return [
    {
      id: 'btrfs-subvol-fstab',
      title: 'Subvolume-Layout & /etc/fstab (subvolid-Lock Prüfung)',
      category: 'Subvolumes & fstab',
      status: 'WARNUNG',
      summary: 'genfstab schreibt oft festes subvolid=256 in /etc/fstab — blockiert Snapper-Rollbacks',
      detail:
        'Wird bei der Arch-Installation genfstab genutzt, trägt es subvolid=<ID> neben subvol=@ ein. Nach einem Snapshot-Rollback bootet das System weiter das alte Subvolume statt des neuen @-Ziels.',
      inspectCmd: `grep btrfs /etc/fstab && btrfs subvolume list -p ${targetMount}`,
      fixSummary: 'Entfernt alle starren subvolid=<id> Einträge aus /etc/fstab und validiert Mounts mit findmnt.',
      fixSnippet: `# Entferne subvolid-Locks aus /etc/fstab (Backup wird angelegt)
cp -a /etc/fstab /etc/fstab.bak-arctis
sed -i -E 's/,?subvolid=[0-9]+//g' /etc/fstab
systemctl daemon-reload
findmnt --verify --verbose || true`,
    },
    {
      id: 'btrfs-k3s-nocow',
      title: 'K3s & Docker auf Btrfs (NoCoW, Live-IP & Snapshotter)',
      category: 'K3s / Docker / WebGUI',
      status: k3sEnabled && hasDemoK3sIp ? 'KRITISCH' : 'WARNUNG',
      summary:
        k3sEnabled && hasDemoK3sIp
          ? 'K3s config.yaml nutzt Demo-IP 10.10.20.10 + fehlendes NoCoW auf /var/lib/rancher/k3s'
          : 'K3s & Docker Container-Layer profitieren auf Btrfs von NoCoW (chattr +C) & native-Snapshotter-Fallback',
      detail:
        'Eine nicht-lokale node-ip in /etc/rancher/k3s/config.yaml lässt k3s.service in einer Neustartschleife abstürzen. Zusätzlich verhindert chattr +C auf /var/lib/rancher/k3s und /var/lib/docker Copy-on-Write-Fragmentierung.',
      inspectCmd: `systemctl status k3s arctis-k3s-firstboot --no-pager; lsattr -d /var/lib/rancher/k3s /var/lib/docker 2>/dev/null`,
      fixSummary: 'Setzt Live-IP in /etc/rancher/k3s/config.yaml, aktiviert chattr +C, prüft Btrfs-Snapshotter und startet K3s neu.',
      fixSnippet: `# K3s Live-IP & Btrfs-Kompatibilität reparieren
mkdir -p /var/lib/rancher/k3s /var/lib/docker
chattr +C /var/lib/rancher/k3s /var/lib/docker 2>/dev/null || true
LIVE_IP="$(ip -4 route get 1.1.1.1 2>/dev/null | awk '{for(i=1;i<=NF;i++) if($i=="src") {print $(i+1); exit}}' || ip -br -4 addr show scope global | awk '{print $3}' | cut -d/ -f1 | head -n1)"
if [[ -n "\${LIVE_IP}" && -f /etc/rancher/k3s/config.yaml ]]; then
  sed -i "s|^node-ip:.*|node-ip: \\"\${LIVE_IP}\\"|" /etc/rancher/k3s/config.yaml
  sed -i "s|^node-name:.*|node-name: \\"$(hostname -s)\\"|" /etc/rancher/k3s/config.yaml
fi
rm -f /var/lib/arctisos/.k3s-installed
/usr/local/bin/arctis-install-k3s.sh`,
    },
    {
      id: 'btrfs-webui-firstboot',
      title: 'ArctisOS React WebGUI Auto-Deploy & Nginx Port 80',
      category: 'K3s / Docker / WebGUI',
      status: 'WARNUNG',
      summary: 'Prüft, ob /opt/archvault-webui/dist/index.html entpackt ist und nginx + archvault-webui laufen',
      detail:
        'Falls beim 1. Boot von Btrfs noch die Fallback-Seite erscheint oder arctis-webui-firstboot übersprungen wurde, entpackt dieser Fix /root/arctisos-dist.tar.gz direkt nach /opt/archvault-webui/dist und startet beide Dienste neu.',
      inspectCmd: `ls -lh /root/arctisos-dist.tar.gz /opt/archvault-webui/dist/index.html; systemctl status archvault-webui nginx --no-pager`,
      fixSummary: 'Entpackt /root/arctisos-dist.tar.gz zwangsweise neu und startet archvault-webui & nginx.',
      fixSnippet: `# React WebGUI Bundle erzwingen & Dienste neu starten
rm -f /var/lib/arctisos/.webui-deployed
/usr/local/bin/arctis-deploy-webui.sh /root/arctisos-dist.tar.gz
systemctl enable --now archvault-webui.service nginx.service`,
    },
    {
      id: 'btrfs-boot-initramfs',
      title: 'mkinitcpio Btrfs-Binary & GRUB rootflags=subvol=@',
      category: 'Boot & Kernel',
      status: 'OK',
      summary: 'Multi-Device Btrfs benötigt btrfs-Binary im Initramfs für sauberes Device-Scanning beim Boot',
      detail:
        'Bei Btrfs RAID1/RAID10 über mehrere Laufwerke scheitert der Boot ohne "btrfs" in BINARIES=(...) bzw. systemd-Hook in /etc/mkinitcpio.conf mit "failed to mount rootfs".',
      inspectCmd: `grep -E '^(BINARIES|HOOKS)=' /etc/mkinitcpio.conf && grep 'rootflags' /boot/grub/grub.cfg | head -n 3`,
      fixSummary: 'Ergänzt btrfs in /etc/mkinitcpio.conf BINARIES und baut Initramfs + GRUB neu.',
      fixSnippet: `# Multi-Device Btrfs Initramfs-Scanning absichern
if ! grep -q 'btrfs' /etc/mkinitcpio.conf; then
  sed -i 's/^BINARIES=(\\(.*\\))/BINARIES=(\\1 btrfs)/' /etc/mkinitcpio.conf
fi
mkinitcpio -P
grub-mkconfig -o /boot/grub/grub.cfg`,
    },
    {
      id: 'btrfs-raid-integrity',
      title: 'RAID-Metadaten-Profil, Scrub & Device-Stats',
      category: 'RAID & Integrität',
      status: usesRaid56 ? 'KRITISCH' : 'OK',
      summary: usesRaid56
        ? 'RAID5/6 erkannt: Metadaten müssen zwingend auf RAID1/RAID1C3 konvertiert werden (Write-Hole-Schutz)'
        : 'Prüft Checksum-, Read- und Write-Fehlerzähler aller Btrfs-Mitgliedslaufwerke',
      detail:
        'btrfs device stats --check meldet sofort nicht-Null-Fehlerzähler (write_io_errs, corruption_errs). Bei RAID5/6 schützt ein Online-Balance der Metadaten auf RAID1/RAID1C3 vor Datenverlust bei Stromausfall.',
      inspectCmd: `btrfs filesystem df ${targetMount} && btrfs device stats --check ${targetMount}`,
      fixSummary: usesRaid56
        ? 'Konvertiert Metadaten online auf RAID1C3/RAID1 und startet einen Integritäts-Scrub.'
        : 'Prüft device stats und führt einen Online-Scrub für vollständige Checksummen-Validierung aus.',
      fixSnippet: usesRaid56
        ? `# RAID5/6 Metadaten online auf sicheres RAID1 absichern + Scrub
btrfs balance start -mconvert=raid1 ${targetMount}
btrfs scrub start -Bd ${targetMount}
btrfs device stats --check ${targetMount}`
        : `# Integritätsprüfung & Scrub für ${targetMount}
btrfs device stats --check ${targetMount}
btrfs scrub start -Bd ${targetMount}`,
    },
    {
      id: 'btrfs-enospc-balance',
      title: 'Chunk-Allokation & ENOSPC-Prävention (Balance)',
      category: 'RAID & Integrität',
      status: 'OK',
      summary: 'Verhindert "No space left on device" durch schwach belegte Daten-/Metadaten-Chunks',
      detail:
        'Auch bei 30 % freiem Speicherplatz kann Btrfs ENOSPC melden, wenn alle Chunks zugewiesen sind. Ein gezielter Balance mit -dusage=50 -musage=50 gibt freie Chunks sicher zurück.',
      inspectCmd: `btrfs filesystem usage -h ${targetMount}`,
      fixSummary: 'Führt einen schonenden Online-Balance (-dusage=50 -musage=50) auf dem Ziel-Mountpoint aus.',
      fixSnippet: `# Schonender Online-Balance zur ENOSPC-Prävention (${targetDevice})
btrfs balance start -dusage=50 -musage=50 ${targetMount}
btrfs filesystem usage -h ${targetMount}`,
    },
  ];
}

export function generateBtrfsRepairScript(
  checks: BtrfsDiagnosticCheck[],
  selectedIds: string[],
  targetMount: string,
  targetDevice: string
): string {
  const chosen = checks.filter((c) => selectedIds.includes(c.id));
  const body =
    chosen.length > 0
      ? chosen
          .map(
            (c, idx) =>
              `echo "[${idx + 1}/${chosen.length}] ${c.title}..."\n${c.fixSnippet}\n`
          )
          .join('\n')
      : 'echo "Keine Reparatur-Module ausgewählt."';

  return `#!/usr/bin/env bash
# ==============================================================================
# ArctisOS NAS — Btrfs Diagnose- & Reparatur-Skript
# Ziel: ${targetMount} (${targetDevice}) · Ausgewählte Fixes: ${chosen.length}
# ==============================================================================
set -euo pipefail

if [[ "$(id -u)" -ne 0 ]]; then
  echo "FEHLER: Bitte als root (sudo) ausführen."
  exit 1
fi

LOG_FILE="/var/log/arctis-btrfs-repair.log"
mkdir -p /var/log
exec > >(tee -a "\${LOG_FILE}") 2>&1

echo "=== [$(date -Iseconds)] Starte ArctisOS Btrfs-Reparatur (${targetMount}) ==="
${body}
echo "=================================================================="
echo "  ArctisOS Btrfs-Reparatur abgeschlossen! Log: \${LOG_FILE}"
echo "=================================================================="
`;
}

export function generateBtrfsEmergencyRecoveryCommands(devicePath: string): string {
  return `# 1. Read-Only Degraded Mount (falls eine RAID1/10-Disk ausgefallen ist):
mkdir -p /mnt/btrfs-rescue
mount -t btrfs -o ro,degraded,rescue=usebackuproot ${devicePath} /mnt/btrfs-rescue

# 2. Subvolumes & defekte Transaktionen prüfen (NIEMALS blind --repair ausführen!):
btrfs subvolume list -p /mnt/btrfs-rescue
btrfs check --readonly ${devicePath}

# 3. Nach Datensicherung: Fehlende Disk im RAID1 ersetzen (im RW degraded Mount):
# btrfs replace start -B missing /dev/sdX /mnt/btrfs-rescue`;
}
