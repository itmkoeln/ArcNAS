import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import { sha256HexSync } from './systemHandoverPassport';

export interface EnergyPvPolicy {
  spindownMinutes: number;
  nvmeApstEnabled: boolean;
  cpuGovernor: 'powersave' | 'schedutil' | 'ondemand' | 'performance';
  pvSurplusEnabled: boolean;
  pvSurplusThresholdW: number;
  currentPvSurplusW: number;
  deferScrubUntilPv: boolean;
  deferBackupUntilPv: boolean;
  tariffEurPerKwh: number;
}

export interface EnergySavingsProjection {
  baselineWatts: number;
  optimizedWatts: number;
  savedWatts: number;
  annualSavedKwh: number;
  annualSavedEur: number;
  pvLoadReady: boolean;
  pvStatusLabel: string;
}

export const DEFAULT_ENERGY_PV_POLICY: EnergyPvPolicy = {
  spindownMinutes: 20,
  nvmeApstEnabled: true,
  cpuGovernor: 'powersave',
  pvSurplusEnabled: true,
  pvSurplusThresholdW: 350,
  currentPvSurplusW: 620,
  deferScrubUntilPv: true,
  deferBackupUntilPv: true,
  tariffEurPerKwh: 0.32,
};

export function evaluateEnergyPvSavings(policy: EnergyPvPolicy, hddCount = 4): EnergySavingsProjection {
  const baselineWatts = 38 + hddCount * 7.5;
  const spindownSaving = policy.spindownMinutes > 0 ? hddCount * 4.4 : 0;
  const nvmeSaving = policy.nvmeApstEnabled ? 3.2 : 0;
  const govSaving =
    policy.cpuGovernor === 'powersave' ? 9.5 : policy.cpuGovernor === 'schedutil' ? 5.5 : policy.cpuGovernor === 'ondemand' ? 4.0 : 0;
  const pvBonus = policy.pvSurplusEnabled ? 4.5 : 0;
  const savedWatts = Number(Math.min(baselineWatts - 16, spindownSaving + nvmeSaving + govSaving + pvBonus).toFixed(1));
  const optimizedWatts = Number((baselineWatts - savedWatts).toFixed(1));
  const annualSavedKwh = Number(((savedWatts * 24 * 365) / 1000).toFixed(1));
  const annualSavedEur = Number((annualSavedKwh * policy.tariffEurPerKwh).toFixed(2));
  const pvLoadReady = policy.pvSurplusEnabled && policy.currentPvSurplusW >= policy.pvSurplusThresholdW;
  const pvStatusLabel = !policy.pvSurplusEnabled
    ? 'PV-Steuerung inaktiv'
    : pvLoadReady
      ? `PV-Überschuss aktiv (${policy.currentPvSurplusW} W ≥ ${policy.pvSurplusThresholdW} W) — Last freigegeben`
      : `Wartet auf PV-Überschuss (${policy.currentPvSurplusW} W < ${policy.pvSurplusThresholdW} W)`;
  return {
    baselineWatts: Number(baselineWatts.toFixed(1)),
    optimizedWatts,
    savedWatts,
    annualSavedKwh,
    annualSavedEur,
    pvLoadReady,
    pvStatusLabel,
  };
}

export function generateEnergySpindownScript(policy: EnergyPvPolicy): string {
  const hdparmS = policy.spindownMinutes === 0 ? 0 : Math.min(240, Math.max(12, Math.round(policy.spindownMinutes * 12)));
  return [
    '#!/usr/bin/env bash',
    `# ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — Energie-, HDD-Spindown- & PV-Profil`,
    'set -euo pipefail',
    `cpupower frequency-set -g ${policy.cpuGovernor}`,
    `# HDD Spindown (${policy.spindownMinutes} min -> hdparm -S ${hdparmS})`,
    `for dev in /dev/disk/by-id/ata-*; do [ -b "$dev" ] && hdparm -S ${hdparmS} "$dev" || true; done`,
    policy.nvmeApstEnabled
      ? '# NVMe APST Power-Saving aktiviert (nvme_core.default_ps_max_latency_us=5500)'
      : '# NVMe APST deaktiviert (maximale Latenz-Stabilität)',
    policy.pvSurplusEnabled
      ? `# PV-Überschuss-Gate: schwere Scrubs/Backups ab ${policy.pvSurplusThresholdW} W Überschuss`
      : '# PV-Überschuss-Gate: deaktiviert',
  ].join('\n');
}

export function buildEnergyPvEvidenceReport(
  hostname: string,
  policy: EnergyPvPolicy,
  projection: EnergySavingsProjection
): { filename: string; sha256: string; text: string } {
  const unsigned = [
    '========================================================================',
    `  ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — Energie-, Spindown- & PV-Steuerung`,
    '========================================================================',
    `Host: ${hostname} | CPU-Governor: ${policy.cpuGovernor} | HDD-Spindown: ${policy.spindownMinutes} min`,
    `NVMe APST: ${policy.nvmeApstEnabled ? 'Aktiv' : 'Aus'} | PV-Schwelle: ${policy.pvSurplusThresholdW} W (aktuell ${policy.currentPvSurplusW} W)`,
    `Verbrauch: ${projection.optimizedWatts} W (Basis ${projection.baselineWatts} W) · Ersparnis: ${projection.annualSavedKwh} kWh/Jahr (${projection.annualSavedEur} EUR)`,
  ].join('\n');
  const sha256 = sha256HexSync(unsigned);
  return {
    filename: `arctisos-energy-pv-${hostname}.txt`,
    sha256,
    text: `${unsigned}\nSHA-256: ${sha256}\n`,
  };
}
