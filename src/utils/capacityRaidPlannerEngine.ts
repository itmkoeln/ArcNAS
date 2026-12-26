import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import { sha256HexSync } from './systemHandoverPassport';

export type PlannerRaidLevel =
  | 'mirror'
  | 'raid10'
  | 'raidz1'
  | 'raidz2'
  | 'raidz3'
  | 'draid2'
  | 'btrfs-raid1'
  | 'btrfs-raid1c3'
  | 'md-raid5'
  | 'md-raid6';

export interface CapacityRaidPlanInput {
  driveCount: number;
  driveTb: number;
  raidLevel: PlannerRaidLevel;
  usedTb: number;
  annualGrowthTb: number;
  pricePerDriveEur: number;
  wattsPerDrive: number;
  kwhPriceEur: number;
  hotSpares: number;
}

export interface CapacityRaidPlanResult {
  rawTb: number;
  usableTb: number;
  parityEfficiencyPct: number;
  faultToleranceDisks: number;
  safeUsable85Tb: number;
  runwayMonths: number;
  hardwareCostEur: number;
  annualPowerCostEur: number;
  tco3YearEur: number;
  eurPerUsableTb: number;
  warningText: string | null;
}

export const DEFAULT_CAPACITY_RAID_PLAN: CapacityRaidPlanInput = {
  driveCount: 6,
  driveTb: 12,
  raidLevel: 'raidz2',
  usedTb: 18.4,
  annualGrowthTb: 6.5,
  pricePerDriveEur: 265,
  wattsPerDrive: 6.8,
  kwhPriceEur: 0.34,
  hotSpares: 0,
};

export function evaluateCapacityRaidPlan(input: CapacityRaidPlanInput): CapacityRaidPlanResult {
  const totalDisks = Math.max(1, Math.round(input.driveCount));
  const hotSpares = Math.max(0, Math.min(totalDisks - 1, Math.round(input.hotSpares)));
  const activeDisks = Math.max(1, totalDisks - hotSpares);
  const driveTb = Math.max(1, Number(input.driveTb) || 1);
  const rawTb = Number((totalDisks * driveTb).toFixed(1));

  let dataDisks = activeDisks;
  let faultToleranceDisks = 0;
  let warningText: string | null = null;

  switch (input.raidLevel) {
    case 'mirror':
    case 'btrfs-raid1':
      dataDisks = activeDisks >= 2 ? activeDisks / 2 : activeDisks;
      faultToleranceDisks = activeDisks >= 2 ? 1 : 0;
      if (activeDisks < 2) warningText = 'Mirror / Btrfs RAID1 erfordert mindestens 2 aktive Laufwerke.';
      break;
    case 'btrfs-raid1c3':
      dataDisks = activeDisks >= 3 ? activeDisks / 3 : activeDisks / 2;
      faultToleranceDisks = activeDisks >= 3 ? 2 : 0;
      if (activeDisks < 3) warningText = 'Btrfs RAID1C3 erfordert mindestens 3 aktive Laufwerke.';
      break;
    case 'raid10':
      dataDisks = activeDisks >= 4 ? Math.floor(activeDisks / 2) : activeDisks / 2;
      faultToleranceDisks = activeDisks >= 4 ? 1 : 0;
      if (activeDisks < 4 || activeDisks % 2 !== 0) warningText = 'RAID10 empfiehlt eine gerade Anzahl ab 4 Laufwerken.';
      break;
    case 'raidz1':
    case 'md-raid5':
      dataDisks = Math.max(1, activeDisks - 1);
      faultToleranceDisks = activeDisks >= 3 ? 1 : 0;
      if (activeDisks < 3) warningText = 'RAIDZ1 / RAID5 benötigt mindestens 3 aktive Laufwerke.';
      break;
    case 'raidz2':
    case 'md-raid6':
      dataDisks = Math.max(1, activeDisks - 2);
      faultToleranceDisks = activeDisks >= 4 ? 2 : 0;
      if (activeDisks < 4) warningText = 'RAIDZ2 / RAID6 benötigt mindestens 4 aktive Laufwerke.';
      break;
    case 'raidz3':
      dataDisks = Math.max(1, activeDisks - 3);
      faultToleranceDisks = activeDisks >= 5 ? 3 : 0;
      if (activeDisks < 5) warningText = 'RAIDZ3 benötigt mindestens 5 aktive Laufwerke.';
      break;
    case 'draid2':
      dataDisks = Math.max(1, activeDisks - 3);
      faultToleranceDisks = activeDisks >= 6 ? 2 : 0;
      if (activeDisks < 6) warningText = 'OpenZFS dRAID2 empfiehlt mindestens 6 Laufwerke inkl. verteiltem Spare.';
      break;
  }

  // Factor ~0.91 for binary TiB + ZFS/FS metadata slop overhead
  const usableTb = Number(Math.max(0.5, dataDisks * driveTb * 0.91).toFixed(1));
  const safeUsable85Tb = Number((usableTb * 0.85).toFixed(1));
  const parityEfficiencyPct = rawTb > 0 ? Number(((usableTb / rawTb) * 100).toFixed(1)) : 0;
  const remainingSafeTb = Math.max(0, safeUsable85Tb - Math.max(0, input.usedTb));
  const monthlyGrowthTb = Math.max(0.01, input.annualGrowthTb / 12);
  const runwayMonths = input.annualGrowthTb <= 0 ? 120 : Math.min(120, Math.round(remainingSafeTb / monthlyGrowthTb));

  const hardwareCostEur = Math.round(totalDisks * input.pricePerDriveEur);
  const annualKwh = (totalDisks * input.wattsPerDrive * 24 * 365) / 1000;
  const annualPowerCostEur = Number((annualKwh * input.kwhPriceEur).toFixed(1));
  const tco3YearEur = Math.round(hardwareCostEur + annualPowerCostEur * 3);
  const eurPerUsableTb = Number((hardwareCostEur / Math.max(1, usableTb)).toFixed(1));

  return {
    rawTb,
    usableTb,
    parityEfficiencyPct,
    faultToleranceDisks,
    safeUsable85Tb,
    runwayMonths,
    hardwareCostEur,
    annualPowerCostEur,
    tco3YearEur,
    eurPerUsableTb,
    warningText,
  };
}

export function generateRaidExpansionScript(plan: CapacityRaidPlanInput): string {
  const disks = Array.from({ length: Math.min(plan.driveCount, 8) }, (_, i) => `/dev/disk/by-id/ata-NAS_DISK_${i + 1}`).join(' ');
  const isBtrfs = plan.raidLevel.startsWith('btrfs-');
  const isMd = plan.raidLevel.startsWith('md-');
  const lines = [
    `# ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — RAID-Ausbau- & Kapazitätsplan`,
    `# Layout: ${plan.driveCount}× ${plan.driveTb} TB (${plan.raidLevel}) · Hot-Spares: ${plan.hotSpares}`,
  ];
  if (isBtrfs) {
    const profile = plan.raidLevel === 'btrfs-raid1c3' ? 'raid1c3' : 'raid1';
    lines.push(`sudo mkfs.btrfs -f -d ${profile} -m raid1c3 ${disks}`);
    lines.push('# Online-Ausbau um neue Platte: sudo btrfs device add /dev/sdX /mnt/btrfs && sudo btrfs balance start -dconvert=' + profile + ' /mnt/btrfs');
  } else if (isMd) {
    const level = plan.raidLevel === 'md-raid6' ? '6' : '5';
    lines.push(`sudo mdadm --create /dev/md0 --level=${level} --raid-devices=${plan.driveCount} ${disks}`);
    lines.push('sudo mkfs.xfs -f /dev/md0');
  } else {
    const zfsVdev = plan.raidLevel === 'raid10' ? 'mirror' : plan.raidLevel;
    lines.push(`sudo zpool create -o ashift=12 -O compression=zstd -O atime=off tank ${zfsVdev} ${disks}`);
    lines.push('# OpenZFS 2.3+ RAIDZ-Erweiterung: sudo zpool attach tank raidz2-0 /dev/disk/by-id/ata-NEW_DISK');
  }
  return lines.join('\n');
}

export function buildCapacityPlannerEvidenceReport(
  hostname: string,
  plan: CapacityRaidPlanInput,
  result: CapacityRaidPlanResult
): { filename: string; text: string; sha256: string } {
  const unsigned = [
    '========================================================================',
    `  ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — Kapazitäts-, Kosten- & RAID-Ausbau-Planer`,
    '========================================================================',
    `Host: ${hostname} | Layout: ${plan.driveCount}× ${plan.driveTb} TB (${plan.raidLevel}, Hot-Spares: ${plan.hotSpares})`,
    `Roh: ${result.rawTb} TB | Nutzbar: ${result.usableTb} TB (${result.parityEfficiencyPct}%) | Ausfalltoleranz: ${result.faultToleranceDisks} Disk(s)`,
    `85%-Schwelle: ${result.safeUsable85Tb} TB | Reichweite bei ${plan.annualGrowthTb} TB/Jahr: ~${result.runwayMonths} Monate`,
    `Hardware: ${result.hardwareCostEur} € (${result.eurPerUsableTb} €/TB) | Strom/Jahr: ${result.annualPowerCostEur} € | 3-Jahres-TCO: ${result.tco3YearEur} €`,
  ].join('\n');
  const sha256 = sha256HexSync(unsigned);
  return {
    filename: `arctisos-capacity-raid-plan-${hostname}.txt`,
    text: `${unsigned}\nSHA-256: ${sha256}\n`,
    sha256,
  };
}
