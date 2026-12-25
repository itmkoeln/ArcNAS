import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import { NasState } from '../types/nas';
import { sha256HexSync } from './systemHandoverPassport';

export type MobileQuickOpId = 'quick_snapshot' | 'smb_panic_isolate' | 'scrub_pause_toggle' | 'wol_wake';

export interface MobileQuickReadiness {
  onlinePools: number;
  totalPools: number;
  maxDiskTempC: number;
  smbIsolated: boolean;
  scrubPaused: boolean;
  overallLabel: string;
}

export function validateWolMacAddress(mac: string): boolean {
  return /^([0-9a-fA-F]{2}:){5}[0-9a-fA-F]{2}$/.test(mac.trim());
}

export function evaluateMobileQuickReadiness(
  nasState: NasState,
  smbIsolated: boolean,
  scrubPaused: boolean
): MobileQuickReadiness {
  const pools = nasState.pools || [];
  const onlinePools = pools.filter((p) => p.status === 'ONLINE').length;
  const temps = (nasState.disks || []).map((d) => d.temperatureC);
  const maxDiskTempC = temps.length > 0 ? Math.max(...temps) : 38;
  const overallLabel = smbIsolated
    ? 'Notfall-Isolierung aktiv (SMB gesperrt)'
    : onlinePools < pools.length
      ? 'Pool-Warnung erkannt'
      : 'System stabil & einsatzbereit';
  return {
    onlinePools,
    totalPools: pools.length,
    maxDiskTempC,
    smbIsolated,
    scrubPaused,
    overallLabel,
  };
}

export function buildMobileQuickOpsEvidenceReport(
  hostname: string,
  readiness: MobileQuickReadiness
): { filename: string; text: string; sha256: string } {
  const unsigned = [
    '========================================================================',
    `  ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — Mobile Notfall- & Schnellsteuerung`,
    '========================================================================',
    `Host: ${hostname} | Status: ${readiness.overallLabel}`,
    `Pools ONLINE: ${readiness.onlinePools}/${readiness.totalPools} | Max. Disk-Temp: ${readiness.maxDiskTempC} °C`,
    `SMB-Isolierung: ${readiness.smbIsolated ? 'AKTIV' : 'Aus'} | Scrub pausiert: ${readiness.scrubPaused ? 'Ja' : 'Nein'}`,
  ].join('\n');
  const sha256 = sha256HexSync(unsigned);
  return {
    filename: `arctisos-mobile-emergency-${hostname}.txt`,
    text: `${unsigned}\nSHA-256: ${sha256}\n`,
    sha256,
  };
}
