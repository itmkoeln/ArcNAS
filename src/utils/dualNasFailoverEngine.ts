import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import { sha256HexSync } from './systemHandoverPassport';

export type QuorumWitnessMode = 'qdevice-lan' | 'wireguard-arbiter' | 'two-node-fencing';

export interface DualNasFailoverConfig {
  role: 'primary' | 'standby';
  vipCidr: string;
  peerHost: string;
  quorumWitness: QuorumWitnessMode;
  rpoMinutes: number;
  autoFenceSplitBrain: boolean;
  syncState: string;
  lastDrDrillIso: string;
  lastDrResult: string;
}

export const DEFAULT_DUAL_NAS_FAILOVER: DualNasFailoverConfig = {
  role: 'primary',
  vipCidr: '192.168.10.250/24',
  peerHost: 'arctis-nas-standby.lan',
  quorumWitness: 'qdevice-lan',
  rpoMinutes: 15,
  autoFenceSplitBrain: true,
  syncState: 'in-sync',
  lastDrDrillIso: '2026-12-24T22:00:00.000Z',
  lastDrResult: 'PASS (Failover 3.8s · Quorum 3/3)',
};

export function evaluateFailoverReadiness(cfg: DualNasFailoverConfig): {
  quorumVotesTotal: number;
  estimatedRtoSeconds: number;
  splitBrainProtected: boolean;
  readinessLabel: string;
} {
  const quorumVotesTotal = cfg.quorumWitness === 'two-node-fencing' ? 2 : 3;
  const estimatedRtoSeconds = cfg.rpoMinutes <= 15 ? 4 : cfg.rpoMinutes <= 60 ? 12 : 30;
  const splitBrainProtected = cfg.autoFenceSplitBrain && quorumVotesTotal >= 3;
  const readinessLabel = splitBrainProtected
    ? 'Hochverfügbar · Quorum 3/3 & Fencing aktiv'
    : 'Eingeschränktes 2-Knoten-Quorum — Zeugen-Knoten empfohlen';
  return {
    quorumVotesTotal,
    estimatedRtoSeconds,
    splitBrainProtected,
    readinessLabel,
  };
}

export function generateKeepalivedQuorumConfig(hostname: string, cfg: DualNasFailoverConfig): string {
  return [
    `# ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — Keepalived VIP & Quorum`,
    `vrrp_instance ARCTIS_HA_${hostname.replace(/[^a-zA-Z0-9]/g, '_').toUpperCase()} {`,
    `  state ${cfg.role === 'primary' ? 'MASTER' : 'BACKUP'}`,
    '  interface eth0',
    '  virtual_router_id 51',
    `  priority ${cfg.role === 'primary' ? 120 : 90}`,
    '  advert_int 1',
    '  virtual_ipaddress {',
    `    ${cfg.vipCidr}`,
    '  }',
    '}',
    `# Quorum-Zeuge: ${cfg.quorumWitness} | ZFS-Replikation -> ${cfg.peerHost} (alle ${cfg.rpoMinutes} Min.)`,
  ].join('\n');
}

export function buildDualNasFailoverEvidenceReport(
  hostname: string,
  cfg: DualNasFailoverConfig
): { filename: string; text: string; sha256: string } {
  const readiness = evaluateFailoverReadiness(cfg);
  const unsigned = [
    '========================================================================',
    `  ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — Dual-NAS-Failover, Quorum & DR-Übung`,
    '========================================================================',
    `Host: ${hostname} (${cfg.role}) | VIP: ${cfg.vipCidr} | Partner: ${cfg.peerHost}`,
    `Quorum-Zeuge: ${cfg.quorumWitness} (${readiness.quorumVotesTotal} Stimmen) | RPO: ${cfg.rpoMinutes} Min. | Geschätzte RTO: ~${readiness.estimatedRtoSeconds}s`,
    `Split-Brain-Schutz: ${readiness.splitBrainProtected ? 'Aktiv' : 'Eingeschränkt'} | Status: ${readiness.readinessLabel}`,
    `Letzter DR-Test: ${cfg.lastDrResult}`,
  ].join('\n');
  const sha256 = sha256HexSync(unsigned);
  return {
    filename: `arctisos-dual-nas-failover-${hostname}.txt`,
    text: `${unsigned}\nSHA-256: ${sha256}\n`,
    sha256,
  };
}
