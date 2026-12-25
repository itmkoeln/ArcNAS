import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import { sha256HexSync } from './systemHandoverPassport';

export interface HaClusterConfig {
  primaryHost: string;
  peerHost: string;
  vipAddress: string;
  interfaceName: string;
  vrid: number;
  primaryPriority: number;
  standbyPriority: number;
  quorumOnline: boolean;
  quorumWitnessIp: string;
  zfsPoolName: string;
}

export const DEFAULT_HA_CLUSTER_CONFIG: HaClusterConfig = {
  primaryHost: 'arctis-nas-01.lan',
  peerHost: 'arctis-nas-02.lan',
  vipAddress: '192.168.10.250/24',
  interfaceName: 'eth0',
  vrid: 51,
  primaryPriority: 120,
  standbyPriority: 90,
  quorumOnline: true,
  quorumWitnessIp: '192.168.10.1',
  zfsPoolName: 'tank',
};

export interface HaClusterArtifact {
  keepalivedConf: string;
  healthScript: string;
  splitBrainBlocked: boolean;
  warnings: string[];
  reportText: string;
  sha256: string;
}

export function buildHaClusterArtifacts(cfg: HaClusterConfig): HaClusterArtifact {
  const warnings: string[] = [];
  if (!cfg.quorumOnline) {
    warnings.push('Split-Brain-Schutz aktiv: Quorum-Witness nicht erreichbar — automatischer Failover wird blockiert.');
  }
  if (cfg.primaryPriority <= cfg.standbyPriority) {
    warnings.push('Primär-Priorität sollte höher als Standby-Priorität sein, um deterministisches Preemption-Verhalten zu sichern.');
  }

  const keepalivedConf = [
    `# /etc/keepalived/keepalived.conf — ArctisOS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME})`,
    `global_defs {`,
    `  router_id ${cfg.primaryHost}`,
    `  enable_script_security`,
    `  script_user root`,
    `}`,
    ``,
    `vrrp_script chk_arctis_nas {`,
    `  script "/usr/local/libexec/arctis-ha-healthcheck.sh"`,
    `  interval 3`,
    `  weight -40`,
    `  fall 2`,
    `  rise 2`,
    `}`,
    ``,
    `vrrp_instance ARCTIS_VIP_${cfg.vrid} {`,
    `  state MASTER`,
    `  interface ${cfg.interfaceName}`,
    `  virtual_router_id ${cfg.vrid}`,
    `  priority ${cfg.primaryPriority}`,
    `  advert_int 1`,
    `  unicast_peer {`,
    `    # Peer: ${cfg.peerHost}`,
    `  }`,
    `  virtual_ipaddress {`,
    `    ${cfg.vipAddress}`,
    `  }`,
    `  track_script {`,
    `    chk_arctis_nas`,
    `  }`,
    `}`,
  ].join('\n');

  const healthScript = [
    `#!/usr/bin/env bash`,
    `# /usr/local/libexec/arctis-ha-healthcheck.sh`,
    `set -euo pipefail`,
    `ping -c 1 -W 1 "${cfg.quorumWitnessIp}" >/dev/null 2>&1 || exit 1`,
    `zpool list -H -o health "${cfg.zfsPoolName}" | grep -qx "ONLINE" || exit 1`,
    `systemctl is-active --quiet arctis-server.service || exit 1`,
  ].join('\n');

  const unsigned = [
    '========================================================================',
    `  ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — Keepalived-VIP & HA-Failover Audit`,
    '========================================================================',
    `Primär: ${cfg.primaryHost} (Prio ${cfg.primaryPriority}) <-> Standby: ${cfg.peerHost} (Prio ${cfg.standbyPriority})`,
    `VIP: ${cfg.vipAddress} | Interface: ${cfg.interfaceName} | VRID: ${cfg.vrid} | Quorum: ${cfg.quorumOnline ? 'AKTIV' : 'OFFLINE'}`,
    '',
    keepalivedConf,
  ].join('\n');
  const sha256 = sha256HexSync(unsigned);

  return {
    keepalivedConf,
    healthScript,
    splitBrainBlocked: !cfg.quorumOnline,
    warnings,
    reportText: `${unsigned}\n\nSHA-256: ${sha256}\n`,
    sha256,
  };
}
