import type { NasState } from '../types/nas';
import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import { sha256HexSync } from './systemHandoverPassport';

export type FanCurveProfileId = 'silent' | 'balanced' | 'performance' | 'custom';

export interface FanCurvePoint {
  tempC: number;
  pwmPct: number;
}

export interface UpsShutdownPolicy {
  shutdownBatteryPct: number;
  shutdownRuntimeMin: number;
  stopDockerBeforePoweroff: boolean;
  zfsSyncBeforePoweroff: boolean;
}

export interface ThermalZoneSnapshot {
  maxDiskTempC: number;
  avgDiskTempC: number;
  hottestDiskLabel: string;
  targetPwmPct: number;
  upsStatus: string;
  upsBatteryPct: number;
  upsRuntimeMin: number;
  upsLoadPct: number;
  upsModel: string;
}

export const FAN_CURVE_PRESETS: Record<Exclude<FanCurveProfileId, 'custom'>, FanCurvePoint[]> = {
  silent: [
    { tempC: 30, pwmPct: 22 },
    { tempC: 44, pwmPct: 36 },
    { tempC: 56, pwmPct: 62 },
    { tempC: 68, pwmPct: 95 },
  ],
  balanced: [
    { tempC: 30, pwmPct: 28 },
    { tempC: 42, pwmPct: 48 },
    { tempC: 55, pwmPct: 74 },
    { tempC: 68, pwmPct: 100 },
  ],
  performance: [
    { tempC: 28, pwmPct: 42 },
    { tempC: 38, pwmPct: 65 },
    { tempC: 48, pwmPct: 86 },
    { tempC: 60, pwmPct: 100 },
  ],
};

export function interpolateFanPwm(points: FanCurvePoint[], tempC: number): number {
  const sorted = [...points].sort((a, b) => a.tempC - b.tempC);
  if (sorted.length === 0) return 50;
  if (tempC <= sorted[0].tempC) return sorted[0].pwmPct;
  if (tempC >= sorted[sorted.length - 1].tempC) return sorted[sorted.length - 1].pwmPct;
  for (let i = 0; i < sorted.length - 1; i += 1) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (tempC >= a.tempC && tempC <= b.tempC) {
      const span = Math.max(1, b.tempC - a.tempC);
      const ratio = (tempC - a.tempC) / span;
      return Math.round(a.pwmPct + ratio * (b.pwmPct - a.pwmPct));
    }
  }
  return sorted[sorted.length - 1].pwmPct;
}

export function evaluateThermalUpsSnapshot(
  state: NasState,
  points: FanCurvePoint[]
): ThermalZoneSnapshot {
  const disks = Array.isArray(state.disks) ? state.disks : [];
  let maxDiskTempC = 36;
  let hottestDiskLabel = 'System-Sensor';
  let sumTemp = 0;

  if (disks.length > 0) {
    maxDiskTempC = 0;
    for (const d of disks) {
      const t = Number(d.temperatureC) || 35;
      sumTemp += t;
      if (t >= maxDiskTempC) {
        maxDiskTempC = t;
        hottestDiskLabel = `${d.devicePath} (${d.model})`;
      }
    }
  }
  const avgDiskTempC = disks.length > 0 ? Math.round(sumTemp / disks.length) : 36;
  const targetPwmPct = interpolateFanPwm(points, maxDiskTempC);

  return {
    maxDiskTempC,
    avgDiskTempC,
    hottestDiskLabel,
    targetPwmPct,
    upsStatus: state.upsNut?.status || 'OL (Netzbetrieb)',
    upsBatteryPct: state.upsNut?.batteryChargePct ?? 100,
    upsRuntimeMin: state.upsNut?.runtimeMinutes ?? 42,
    upsLoadPct: state.upsNut?.loadPct ?? 24,
    upsModel: state.upsNut?.model || 'APC Smart-UPS 1500VA',
  };
}

export function buildUpsGracefulShutdownScript(policy: UpsShutdownPolicy): string {
  const lines = [
    '#!/usr/bin/env bash',
    '# /usr/local/bin/arctis-ups-emergency-poweroff.sh',
    `# Auslöser: Akku < ${policy.shutdownBatteryPct}% ODER Restlaufzeit < ${policy.shutdownRuntimeMin} Min.`,
    'set -euo pipefail',
    'logger -t arctis-ups "USV-Notabschaltung ausgelöst — leite saubere Sequenz ein."',
  ];
  if (policy.stopDockerBeforePoweroff) {
    lines.push('docker stop $(docker ps -q) 2>/dev/null || true');
  }
  if (policy.zfsSyncBeforePoweroff) {
    lines.push('sync && zpool sync 2>/dev/null || sync');
  }
  lines.push('systemctl poweroff');
  return lines.join('\n');
}

export function buildThermalUpsAuditReport(
  hostname: string,
  profile: FanCurveProfileId,
  points: FanCurvePoint[],
  policy: UpsShutdownPolicy,
  snapshot: ThermalZoneSnapshot
): { filename: string; sha256: string; text: string } {
  const ts = new Date().toISOString();
  const unsigned = [
    '========================================================================',
    `  ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — Thermik-, Lüfter- & USV-Plan`,
    '========================================================================',
    `Host: ${hostname} | Zeitstempel: ${ts}`,
    `Max. Laufwerkstemp.: ${snapshot.maxDiskTempC} °C (${snapshot.hottestDiskLabel}) | Ø ${snapshot.avgDiskTempC} °C | Ziel-PWM: ${snapshot.targetPwmPct}%`,
    `Lüfterprofil: ${profile} | Kurve: ${points.map((p) => `${p.tempC}°C=${p.pwmPct}%`).join(', ')}`,
    `USV: ${snapshot.upsModel} (${snapshot.upsStatus}, ${snapshot.upsBatteryPct}% Akku, ${snapshot.upsRuntimeMin} Min.)`,
    `Notabschaltung: < ${policy.shutdownBatteryPct}% Akku oder < ${policy.shutdownRuntimeMin} Min. · Docker-Stop: ${policy.stopDockerBeforePoweroff ? 'Ja' : 'Nein'} · ZFS-Sync: ${policy.zfsSyncBeforePoweroff ? 'Ja' : 'Nein'}`,
  ].join('\n');
  const sha256 = sha256HexSync(unsigned);
  return {
    filename: `arctisos-thermal-ups-${hostname}-${ts.slice(0, 10)}.txt`,
    sha256,
    text: `${unsigned}\n\nSHA-256: ${sha256}\n`,
  };
}
