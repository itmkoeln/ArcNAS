import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import type { NasState } from '../types/nas';
import { sha256HexSync } from './systemHandoverPassport';

export type BurnInTestMode = 'smart-extended' | 'badblocks-non-destructive' | 'nvme-selftest';

export interface DriveWearPrediction {
  device: string;
  model: string;
  mediaType: 'NVMe' | 'SSD' | 'HDD';
  tempC: number;
  powerOnHours: number;
  estimatedWattActive: number;
  estimatedWattIdle: number;
  wearPct: number;
  predictedMonthsRemaining: number;
  status: 'healthy' | 'watch' | 'replace-soon';
}

export interface PowerCostEstimate {
  activeWatts: number;
  idleWatts: number;
  avgWattsWithSpindown: number;
  kwhPerMonth: number;
  kwhPerYear: number;
  eurPerMonth: number;
  eurPerYear: number;
  spindownSavingsEurPerYear: number;
}

export interface BurnInLabRun {
  id: string;
  device: string;
  mode: BurnInTestMode;
  stage: string;
  progressPct: number;
  badSectors: number;
  startedAtIso: string;
}

export function buildDriveWearPredictions(state: NasState): DriveWearPrediction[] {
  const disks = state.disks || [];
  if (disks.length === 0) {
    return [
      {
        device: '/dev/nvme0n1',
        model: 'Samsung PM9A3 1.92TB',
        mediaType: 'NVMe',
        tempC: 37,
        powerOnHours: 8420,
        estimatedWattActive: 6.2,
        estimatedWattIdle: 1.8,
        wearPct: 11,
        predictedMonthsRemaining: 62,
        status: 'healthy',
      },
      {
        device: '/dev/sda',
        model: 'Seagate Exos X18 16TB',
        mediaType: 'HDD',
        tempC: 35,
        powerOnHours: 14200,
        estimatedWattActive: 9.4,
        estimatedWattIdle: 5.1,
        wearPct: 24,
        predictedMonthsRemaining: 44,
        status: 'healthy',
      },
    ];
  }
  return disks.map((d, idx) => {
    const iface = String(d.interfaceType || '');
    const mediaType: 'NVMe' | 'SSD' | 'HDD' =
      iface.includes('NVMe') ? 'NVMe' : d.rpm === 'SSD' ? 'SSD' : 'HDD';
    const powerOnHours = Number(d.powerOnHours) || 6500 + idx * 2400;
    const tempC = Number(d.temperatureC) || 34 + (idx % 4) * 2;
    const wearPct = Math.min(95, Math.round((powerOnHours / 48000) * 100) + (d.healthStatus !== 'PASSED' ? 35 : 0));
    const predictedMonthsRemaining = Math.max(3, Math.round(((100 - wearPct) / 100) * 60));
    return {
      device: d.devicePath,
      model: d.model,
      mediaType,
      tempC,
      powerOnHours,
      estimatedWattActive: mediaType === 'HDD' ? 9.2 : mediaType === 'NVMe' ? 5.8 : 3.6,
      estimatedWattIdle: mediaType === 'HDD' ? 4.8 : 1.4,
      wearPct,
      predictedMonthsRemaining,
      status: wearPct >= 75 ? 'replace-soon' : wearPct >= 45 ? 'watch' : 'healthy',
    };
  });
}

export function calculatePowerCostEstimate(
  drives: DriveWearPrediction[],
  tariffEurPerKwh: number,
  spindownMinutes: number,
  baseSystemWatts = 28
): PowerCostEstimate {
  const driveActive = drives.reduce((acc, d) => acc + d.estimatedWattActive, 0);
  const driveIdle = drives.reduce((acc, d) => acc + d.estimatedWattIdle, 0);
  const activeWatts = Number((baseSystemWatts + driveActive).toFixed(1));
  const idleWatts = Number((baseSystemWatts * 0.72 + driveIdle).toFixed(1));
  const spindownFactor = spindownMinutes > 0 && spindownMinutes <= 60 ? 0.58 : spindownMinutes > 60 ? 0.35 : 0;
  const hddSavingsWatts = drives
    .filter((d) => d.mediaType === 'HDD')
    .reduce((acc, d) => acc + Math.max(0, d.estimatedWattActive - 1.1) * spindownFactor, 0);
  const avgWattsNoSpindown = baseSystemWatts * 0.85 + driveActive * 0.45 + driveIdle * 0.55;
  const avgWattsWithSpindown = Number(Math.max(14, avgWattsNoSpindown - hddSavingsWatts).toFixed(1));
  const kwhPerYear = Number(((avgWattsWithSpindown * 24 * 365) / 1000).toFixed(1));
  const kwhPerMonth = Number((kwhPerYear / 12).toFixed(1));
  const eurPerYear = Number((kwhPerYear * tariffEurPerKwh).toFixed(2));
  const eurPerMonth = Number((eurPerYear / 12).toFixed(2));
  const kwhNoSpindown = (avgWattsNoSpindown * 24 * 365) / 1000;
  const spindownSavingsEurPerYear = Number(Math.max(0, (kwhNoSpindown - kwhPerYear) * tariffEurPerKwh).toFixed(2));
  return {
    activeWatts,
    idleWatts,
    avgWattsWithSpindown,
    kwhPerMonth,
    kwhPerYear,
    eurPerMonth,
    eurPerYear,
    spindownSavingsEurPerYear,
  };
}

export function buildBurnInCommand(device: string, mode: BurnInTestMode): string {
  const dev = device.replace(/[^a-zA-Z0-9/_-]/g, '') || '/dev/sda';
  if (mode === 'badblocks-non-destructive') {
    return `badblocks -n -s -v -b 4096 ${dev} && smartctl -t long ${dev}`;
  }
  if (mode === 'nvme-selftest') {
    return `nvme device-self-test ${dev} -s 2 && nvme smart-log ${dev}`;
  }
  return `smartctl -t short ${dev} && smartctl -t long ${dev} && smartctl -A ${dev}`;
}

export function buildPowerBurninReport(
  hostname: string,
  estimate: PowerCostEstimate,
  tariffEurPerKwh: number,
  spindownMinutes: number,
  drives: DriveWearPrediction[]
): { filename: string; sha256: string; text: string } {
  const now = new Date().toISOString();
  const unsigned = [
    '========================================================================',
    `  ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — Energie- & SMART-Burn-In Nachweis`,
    '========================================================================',
    `Host: ${hostname} | Tarif: ${tariffEurPerKwh.toFixed(2)} €/kWh | Spindown: ${spindownMinutes} min | Zeitstempel: ${now}`,
    `Durchschnittsleistung: ${estimate.avgWattsWithSpindown} W | Verbrauch: ${estimate.kwhPerYear} kWh/Jahr (${estimate.eurPerYear.toFixed(2)} €/Jahr)`,
    `Spindown-Ersparnis: ${estimate.spindownSavingsEurPerYear.toFixed(2)} €/Jahr`,
    '',
    ...drives.map(
      (d) =>
        `  - ${d.device} (${d.model} · ${d.mediaType}) :: ${d.tempC}°C · ${d.powerOnHours}h · Wear ${d.wearPct}% · Rest ~${d.predictedMonthsRemaining} Mon.`
    ),
  ].join('\n');
  const sha256 = sha256HexSync(unsigned);
  return {
    filename: `arctis-power-burnin-${hostname}-${now.slice(0, 10)}.txt`,
    sha256,
    text: `${unsigned}\nSHA-256: ${sha256}\n`,
  };
}
