import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import { sha256HexSync } from './systemHandoverPassport';

export type RaidFilesystem = 'zfs' | 'btrfs';
export type RaidMediaType = 'hdd-7200' | 'sata-ssd' | 'nvme-gen4';

export type RaidTopologyId =
  | 'zfs-mirror'
  | 'zfs-raid10'
  | 'zfs-raidz1'
  | 'zfs-raidz2'
  | 'zfs-raidz3'
  | 'zfs-draid2'
  | 'btrfs-raid1'
  | 'btrfs-raid1c3'
  | 'btrfs-raid10'
  | 'btrfs-raid5'
  | 'btrfs-raid6';

export interface RaidTopologySpec {
  id: RaidTopologyId;
  filesystem: RaidFilesystem;
  label: string;
  minDrives: number;
  requiresEven?: boolean;
  summary: string;
  recommendedUse: string;
}

export interface RaidPlanInput {
  filesystem: RaidFilesystem;
  topology: RaidTopologyId;
  driveCount: number;
  driveSizeTb: number;
  mediaType: RaidMediaType;
  dedupEnabled: boolean;
  compressionRatio: number; // e.g. 1.0 (off), 1.25 (lz4), 1.45 (zstd)
}

export interface RaidPlanResult {
  valid: boolean;
  validationMessage?: string;
  topologySpec: RaidTopologySpec;
  rawTb: number;
  rawTib: number;
  usableTib: number;
  effectiveCompressedTib: number;
  parityAndSlopTib: number;
  efficiencyPct: number;
  maxFaultToleranceDrives: number;
  seqReadMbPerSec: number;
  seqWriteMbPerSec: number;
  randomReadIops: number;
  randomWriteIops: number;
  recommendedArcRamGb: number;
  idleWatts: number;
  loadWatts: number;
  estimatedAnnualKwh: number;
  resilverRiskLevel: 'Niedrig' | 'Mittel' | 'Erhöht';
}

export interface RaidPlanReport {
  filename: string;
  sha256: string;
  text: string;
}

export const RAID_MEDIA_PROFILES: Record<
  RaidMediaType,
  {
    label: string;
    seqReadMb: number;
    seqWriteMb: number;
    randReadIops: number;
    randWriteIops: number;
    idleW: number;
    loadW: number;
  }
> = {
  'hdd-7200': {
    label: 'NAS HDD 7200 RPM (CMR)',
    seqReadMb: 235,
    seqWriteMb: 220,
    randReadIops: 175,
    randWriteIops: 150,
    idleW: 5.4,
    loadW: 8.6,
  },
  'sata-ssd': {
    label: 'Enterprise SATA SSD',
    seqReadMb: 540,
    seqWriteMb: 500,
    randReadIops: 75000,
    randWriteIops: 32000,
    idleW: 1.5,
    loadW: 3.8,
  },
  'nvme-gen4': {
    label: 'NVMe PCIe 4.0 Enterprise',
    seqReadMb: 3400,
    seqWriteMb: 2400,
    randReadIops: 320000,
    randWriteIops: 140000,
    idleW: 2.2,
    loadW: 7.4,
  },
};

export const RAID_TOPOLOGY_CATALOG: RaidTopologySpec[] = [
  {
    id: 'zfs-mirror',
    filesystem: 'zfs',
    label: 'ZFS Mirror (2-Way)',
    minDrives: 2,
    summary: 'Spiegelung mit sofortigem Resilver und maximaler Random-IOPS-Leistung.',
    recommendedUse: 'VMs, Datenbanken, Boot- & Docker-Pools',
  },
  {
    id: 'zfs-raid10',
    filesystem: 'zfs',
    label: 'ZFS Striped Mirrors (RAID 10)',
    minDrives: 4,
    requiresEven: true,
    summary: 'Mehrere gespiegelte VDEVs gestriped — beste Balance aus IOPS und schneller Heilung.',
    recommendedUse: 'KVM/Proxmox-Storage, 10GbE-Workstations, hohe IOPS',
  },
  {
    id: 'zfs-raidz1',
    filesystem: 'zfs',
    label: 'ZFS RAIDZ1 (1 Parität)',
    minDrives: 3,
    summary: 'Hohe Nutzkapazität mit Ausfallschutz für 1 Laufwerk pro VDEV.',
    recommendedUse: 'SSDs & kleinere Archive bis 8 TB je Laufwerk',
  },
  {
    id: 'zfs-raidz2',
    filesystem: 'zfs',
    label: 'ZFS RAIDZ2 (2 Paritäten)',
    minDrives: 4,
    summary: 'Produktionsstandard für große NAS-HDDs: übersteht 2 gleichzeitige Laufwerksausfälle.',
    recommendedUse: 'Allgemeine NAS-Daten, 3-2-1 Primärpool, Medien & Backups',
  },
  {
    id: 'zfs-raidz3',
    filesystem: 'zfs',
    label: 'ZFS RAIDZ3 (3 Paritäten)',
    minDrives: 5,
    summary: 'Maximale Redundanz für sehr breite Arrays (10–24 HDDs) mit 3 Paritätslaufwerken.',
    recommendedUse: 'Langzeit-Archive & sehr große 16–24 TB Laufwerks-Arrays',
  },
  {
    id: 'zfs-draid2',
    filesystem: 'zfs',
    label: 'ZFS dRAID2 (Distributed Spare)',
    minDrives: 6,
    summary: 'Verteilte Parität + integrierter Hot-Spare für deutlich verkürzte Wiederherstellungszeiten.',
    recommendedUse: 'Enterprise-Arrays ab 6 Laufwerken mit schnellem Resilver-Bedarf',
  },
  {
    id: 'btrfs-raid1',
    filesystem: 'btrfs',
    label: 'Btrfs RAID1 (2 Kopien)',
    minDrives: 2,
    summary: 'Flexibel bei gemischten Laufwerksgrößen — jeder Block liegt auf 2 physischen Geräten.',
    recommendedUse: 'Flexible Heim-/Studio-NAS mit einfacher Online-Erweiterung',
  },
  {
    id: 'btrfs-raid1c3',
    filesystem: 'btrfs',
    label: 'Btrfs RAID1C3 (3 Kopien)',
    minDrives: 3,
    summary: 'Dreifache Block-Spiegelung für kritische Metadaten und höchste Datensicherheit.',
    recommendedUse: 'Kritische Dokumente, Metadaten-Schutz, 2-Disk-Toleranz',
  },
  {
    id: 'btrfs-raid10',
    filesystem: 'btrfs',
    label: 'Btrfs RAID10',
    minDrives: 4,
    summary: 'Gestripte 2-fach-Kopien für hohen Durchsatz und schnelle Online-Balance.',
    recommendedUse: 'Schnelle Container- & Medien-Volumes unter Btrfs',
  },
  {
    id: 'btrfs-raid5',
    filesystem: 'btrfs',
    label: 'Btrfs RAID5 (mit RAID1C3 Metadaten)',
    minDrives: 3,
    summary: 'Paritäts-Layout (1 Laufwerk Ausfallschutz) — Metadaten zwingend auf RAID1/RAID1C3.',
    recommendedUse: 'Archivdaten mit aktivem Scrub & USV-Schutz',
  },
  {
    id: 'btrfs-raid6',
    filesystem: 'btrfs',
    label: 'Btrfs RAID6 (mit RAID1C3 Metadaten)',
    minDrives: 4,
    summary: 'Doppelte Parität (2 Laufwerke Ausfallschutz) für größere Btrfs-Datenpools.',
    recommendedUse: 'Große Medienpools mit USV und regelmäßiger Scrub-Prüfung',
  },
];

export function calculateRaidPlan(input: RaidPlanInput): RaidPlanResult {
  const spec =
    RAID_TOPOLOGY_CATALOG.find((item) => item.id === input.topology) ||
    RAID_TOPOLOGY_CATALOG[3];
  const media = RAID_MEDIA_PROFILES[input.mediaType] || RAID_MEDIA_PROFILES['hdd-7200'];
  const n = Math.max(2, Math.min(24, Math.round(input.driveCount)));
  const sizeTb = Math.max(1, Math.min(30, Number(input.driveSizeTb) || 4));
  const rawTb = Math.round(n * sizeTb * 100) / 100;
  // Convert decimal TB to binary TiB (1 TB = 0.909495 TiB)
  const rawTib = Math.round(rawTb * 0.9094947 * 100) / 100;

  let valid = n >= spec.minDrives;
  let validationMessage: string | undefined;
  if (!valid) {
    validationMessage = `${spec.label} benötigt mindestens ${spec.minDrives} Laufwerke.`;
  } else if (spec.requiresEven && n % 2 !== 0) {
    valid = false;
    validationMessage = `${spec.label} benötigt eine gerade Anzahl an Laufwerken.`;
  }

  let dataDrives = Math.max(1, n - 1);
  let maxFaultToleranceDrives = 1;
  let readFactor = 1;
  let writeFactor = 1;
  let iopsReadFactor = 1;
  let iopsWriteFactor = 1;

  switch (spec.id) {
    case 'zfs-mirror':
      dataDrives = 1;
      maxFaultToleranceDrives = Math.max(1, n - 1);
      readFactor = n * 0.9;
      writeFactor = 0.95;
      iopsReadFactor = n * 0.9;
      iopsWriteFactor = 1;
      break;
    case 'zfs-raid10': {
      const pairs = Math.max(1, Math.floor(n / 2));
      dataDrives = pairs;
      maxFaultToleranceDrives = 1; // guaranteed 1 per mirror vdev
      readFactor = n * 0.85;
      writeFactor = pairs * 0.88;
      iopsReadFactor = n * 0.85;
      iopsWriteFactor = pairs * 0.9;
      break;
    }
    case 'zfs-raidz1':
      dataDrives = Math.max(1, n - 1);
      maxFaultToleranceDrives = 1;
      readFactor = dataDrives * 0.82;
      writeFactor = dataDrives * 0.72;
      iopsReadFactor = 1.15;
      iopsWriteFactor = 0.95;
      break;
    case 'zfs-raidz2':
      dataDrives = Math.max(1, n - 2);
      maxFaultToleranceDrives = 2;
      readFactor = dataDrives * 0.8;
      writeFactor = dataDrives * 0.68;
      iopsReadFactor = 1.1;
      iopsWriteFactor = 0.88;
      break;
    case 'zfs-raidz3':
      dataDrives = Math.max(1, n - 3);
      maxFaultToleranceDrives = 3;
      readFactor = dataDrives * 0.76;
      writeFactor = dataDrives * 0.62;
      iopsReadFactor = 1.05;
      iopsWriteFactor = 0.82;
      break;
    case 'zfs-draid2': {
      const distributedSpares = n >= 12 ? 2 : 1;
      dataDrives = Math.max(1, n - 2 - distributedSpares);
      maxFaultToleranceDrives = 2;
      readFactor = dataDrives * 0.84;
      writeFactor = dataDrives * 0.72;
      iopsReadFactor = Math.max(1.5, n / 4);
      iopsWriteFactor = Math.max(1.2, n / 5);
      break;
    }
    case 'btrfs-raid1':
      dataDrives = n / 2;
      maxFaultToleranceDrives = 1;
      readFactor = Math.max(1.2, n * 0.65);
      writeFactor = Math.max(0.9, (n / 2) * 0.82);
      iopsReadFactor = n * 0.75;
      iopsWriteFactor = (n / 2) * 0.85;
      break;
    case 'btrfs-raid1c3':
      dataDrives = n / 3;
      maxFaultToleranceDrives = 2;
      readFactor = Math.max(1.2, n * 0.55);
      writeFactor = Math.max(0.7, (n / 3) * 0.78);
      iopsReadFactor = n * 0.65;
      iopsWriteFactor = Math.max(0.7, (n / 3) * 0.8);
      break;
    case 'btrfs-raid10': {
      const stripes = Math.max(1, n / 2);
      dataDrives = stripes;
      maxFaultToleranceDrives = 1;
      readFactor = n * 0.78;
      writeFactor = stripes * 0.8;
      iopsReadFactor = n * 0.8;
      iopsWriteFactor = stripes * 0.82;
      break;
    }
    case 'btrfs-raid5':
      dataDrives = Math.max(1, n - 1);
      maxFaultToleranceDrives = 1;
      readFactor = dataDrives * 0.75;
      writeFactor = dataDrives * 0.58;
      iopsReadFactor = Math.max(1.1, dataDrives * 0.45);
      iopsWriteFactor = Math.max(0.7, dataDrives * 0.25);
      break;
    case 'btrfs-raid6':
      dataDrives = Math.max(1, n - 2);
      maxFaultToleranceDrives = 2;
      readFactor = dataDrives * 0.72;
      writeFactor = dataDrives * 0.52;
      iopsReadFactor = Math.max(1.0, dataDrives * 0.4);
      iopsWriteFactor = Math.max(0.6, dataDrives * 0.22);
      break;
  }

  // ZFS reserves ~3.125% slop space + ~2% ashift/metadata overhead; Btrfs reserves ~3.5% metadata
  const fsOverheadFactor = spec.filesystem === 'zfs' ? 0.948 : 0.962;
  const usableTib = Math.max(
    0,
    Math.round(((rawTib * (dataDrives / n)) * fsOverheadFactor) * 100) / 100
  );
  const parityAndSlopTib = Math.max(0, Math.round((rawTib - usableTib) * 100) / 100);
  const efficiencyPct = rawTib > 0 ? Math.round((usableTib / rawTib) * 1000) / 10 : 0;
  const compRatio = Math.max(1, Math.min(2.5, Number(input.compressionRatio) || 1));
  const effectiveCompressedTib = Math.round(usableTib * compRatio * 100) / 100;

  const seqReadMbPerSec = Math.round(media.seqReadMb * readFactor);
  const seqWriteMbPerSec = Math.round(media.seqWriteMb * writeFactor);
  const randomReadIops = Math.round(media.randReadIops * iopsReadFactor);
  const randomWriteIops = Math.round(media.randWriteIops * iopsWriteFactor);

  // Recommended RAM: ZFS base 8 GiB + ~1 GiB per 2 TiB (or 5 GiB per TiB with Deduplication)
  const recommendedArcRamGb =
    spec.filesystem === 'zfs'
      ? Math.max(
          8,
          Math.min(
            512,
            Math.ceil(8 + usableTib * (input.dedupEnabled ? 4.5 : 0.65))
          )
        )
      : Math.max(4, Math.min(128, Math.ceil(4 + usableTib * 0.25)));

  const idleWatts = Math.round(n * media.idleW * 10) / 10;
  const loadWatts = Math.round(n * media.loadW * 10) / 10;
  // Weighted 70% idle / 30% active over 8760 hours/year
  const avgWatts = idleWatts * 0.7 + loadWatts * 0.3;
  const estimatedAnnualKwh = Math.round((avgWatts * 8760) / 1000);

  const resilverRiskLevel: RaidPlanResult['resilverRiskLevel'] =
    input.mediaType === 'hdd-7200' && sizeTb >= 12 && maxFaultToleranceDrives === 1
      ? 'Erhöht'
      : input.mediaType === 'hdd-7200' && sizeTb >= 8 && maxFaultToleranceDrives === 1
      ? 'Mittel'
      : 'Niedrig';

  return {
    valid,
    validationMessage,
    topologySpec: spec,
    rawTb,
    rawTib,
    usableTib,
    effectiveCompressedTib,
    parityAndSlopTib,
    efficiencyPct,
    maxFaultToleranceDrives,
    seqReadMbPerSec,
    seqWriteMbPerSec,
    randomReadIops,
    randomWriteIops,
    recommendedArcRamGb,
    idleWatts,
    loadWatts,
    estimatedAnnualKwh,
    resilverRiskLevel,
  };
}

export function buildRaidPlanReport(
  input: RaidPlanInput,
  result: RaidPlanResult,
  hostname = 'arctis-nas'
): RaidPlanReport {
  const generatedAt = new Date().toISOString();
  const media = RAID_MEDIA_PROFILES[input.mediaType];
  const lines: string[] = [
    '========================================================================',
    `ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — ZFS/BTRFS RAID- & IOPS-PLAN`,
    '========================================================================',
    `Host:               ${hostname}`,
    `Erstellt:           ${generatedAt}`,
    `Dateisystem:        ${input.filesystem.toUpperCase()}`,
    `Topologie:          ${result.topologySpec.label}`,
    `Laufwerke:          ${input.driveCount} × ${input.driveSizeTb} TB (${media.label})`,
    `Deduplizierung:     ${input.dedupEnabled ? 'Aktiv (Hoher RAM-Bedarf)' : 'Aus (Empfohlen)'}`,
    `Kompression:        ${input.compressionRatio.toFixed(2)}×`,
    '',
    '--- KAPAZITÄT & REDUNDANZ ---',
    `Rohkapazität:       ${result.rawTb.toFixed(2)} TB (${result.rawTib.toFixed(2)} TiB)`,
    `Nutzbare Kapazität: ${result.usableTib.toFixed(2)} TiB (${result.efficiencyPct.toFixed(1)} % Effizienz)`,
    `Effektiv (Kompr.):  ${result.effectiveCompressedTib.toFixed(2)} TiB`,
    `Parität + Slop:     ${result.parityAndSlopTib.toFixed(2)} TiB`,
    `Ausfalltoleranz:    Max. ${result.maxFaultToleranceDrives} Laufwerk(e) gleichzeitig`,
    `Resilver-Risiko:    ${result.resilverRiskLevel}`,
    '',
    '--- PERFORMANCE & ENERGIE ---',
    `Seq. Lesen/Schreib: ${result.seqReadMbPerSec} MB/s / ${result.seqWriteMbPerSec} MB/s`,
    `4K Random IOPS:     ${result.randomReadIops.toLocaleString('de-DE')} R / ${result.randomWriteIops.toLocaleString('de-DE')} W`,
    `Empfohlener RAM:    ${result.recommendedArcRamGb} GiB`,
    `Leistungsaufnahme:  ${result.idleWatts} W Idle / ${result.loadWatts} W Last (~${result.estimatedAnnualKwh} kWh/Jahr)`,
  ];

  const body = lines.join('\n');
  const sha256 = sha256HexSync(body);
  return {
    filename: `arctisos-raid-plan-${input.topology}-${input.driveCount}x${input.driveSizeTb}tb.txt`,
    sha256,
    text: `${body}\n\nSHA-256: ${sha256}\n`,
  };
}
