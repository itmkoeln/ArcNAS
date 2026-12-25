import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import { sha256HexSync } from './systemHandoverPassport';

export interface FleetMeshPeer {
  id: string;
  name: string;
  role: 'hub' | 'spoke';
  wgAddress: string;
  endpointHost: string;
  endpointPort: number;
  version: string;
  online: boolean;
  latencyMs: number;
}

export interface FleetMeshHealthSummary {
  totalPeers: number;
  onlinePeers: number;
  driftedPeers: number;
  avgLatencyMs: number;
  meshStatus: 'healthy' | 'drift-detected' | 'degraded';
}

export const DEFAULT_FLEET_MESH_PEERS: FleetMeshPeer[] = [
  {
    id: 'mesh-primary',
    name: 'arctis-nas-01',
    role: 'hub',
    wgAddress: '10.66.0.1/24',
    endpointHost: 'nas01.internal.lan',
    endpointPort: 51820,
    version: ARCTIS_CURRENT_VERSION,
    online: true,
    latencyMs: 0.4,
  },
  {
    id: 'mesh-offsite',
    name: 'arctis-vault-02',
    role: 'spoke',
    wgAddress: '10.66.0.2/24',
    endpointHost: 'vault02.wireguard.lan',
    endpointPort: 51820,
    version: '3.18.0',
    online: true,
    latencyMs: 14.2,
  },
  {
    id: 'mesh-edge',
    name: 'arctis-studio-03',
    role: 'spoke',
    wgAddress: '10.66.0.3/24',
    endpointHost: 'studio03.wireguard.lan',
    endpointPort: 51820,
    version: '3.18.0',
    online: true,
    latencyMs: 8.6,
  },
];

export function evaluateFleetMeshHealth(peers: FleetMeshPeer[]): FleetMeshHealthSummary {
  const totalPeers = peers.length;
  const onlinePeers = peers.filter((p) => p.online).length;
  const driftedPeers = peers.filter((p) => p.version !== ARCTIS_CURRENT_VERSION).length;
  const avgLatencyMs =
    totalPeers > 0 ? Number((peers.reduce((acc, p) => acc + p.latencyMs, 0) / totalPeers).toFixed(1)) : 0;
  const meshStatus =
    onlinePeers < totalPeers ? 'degraded' : driftedPeers > 0 ? 'drift-detected' : 'healthy';
  return {
    totalPeers,
    onlinePeers,
    driftedPeers,
    avgLatencyMs,
    meshStatus,
  };
}

export function generateFleetMeshRolloutScript(
  peers: FleetMeshPeer[],
  releaseTag = 'mainline',
  strategy: 'canary' | 'rolling' = 'canary'
): string {
  const ordered = [...peers].sort((a, b) => (a.role === 'spoke' ? -1 : b.role === 'spoke' ? 1 : 0));
  return [
    '#!/usr/bin/env bash',
    `# ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — WireGuard-Mesh Flotten-Update (${strategy})`,
    'set -euo pipefail',
    `RELEASE_TAG="${releaseTag.replace(/[^a-zA-Z0-9._-]/g, '')}"`,
    ...ordered.map(
      (p) =>
        `ssh -o BatchMode=yes -o ConnectTimeout=8 root@${p.wgAddress.split('/')[0]} "sudo /usr/local/bin/arctis-deploy-webui.sh --github-mainline itmkoeln/ArcNAS --if-changed" # ${p.name} (${p.role})`
    ),
  ].join('\n');
}

export function buildFleetMeshEvidenceReport(
  hostname: string,
  peers: FleetMeshPeer[],
  releaseTag = 'mainline'
): { filename: string; sha256: string; text: string } {
  const summary = evaluateFleetMeshHealth(peers);
  const unsigned = [
    '========================================================================',
    `  ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — Multi-NAS WireGuard-Mesh & Flotten-Update`,
    '========================================================================',
    `Steuerknoten: ${hostname} | Ziel-Release: ${releaseTag} | Online: ${summary.onlinePeers}/${summary.totalPeers}`,
    `Versions-Drift: ${summary.driftedPeers} Knoten | Mittlere Mesh-Latenz: ${summary.avgLatencyMs} ms`,
    '',
    'Mesh-Teilnehmer:',
    ...peers.map((p) => `  - ${p.name} [${p.role.toUpperCase()}] ${p.wgAddress} (${p.endpointHost}:${p.endpointPort}) -> v${p.version}`),
  ].join('\n');
  const sha256 = sha256HexSync(unsigned);
  return {
    filename: `arctisos-fleet-mesh-${hostname}.txt`,
    sha256,
    text: `${unsigned}\nSHA-256: ${sha256}\n`,
  };
}
