import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import type { NasState } from '../types/nas';
import {
  evaluateComplianceDrift,
  type ComplianceBaselineId,
} from './complianceDriftAuditor';

export type FleetNodeDriftStatus = 'compliant' | 'drift' | 'critical';

export interface FleetNodeAuditRow {
  id: string;
  hostname: string;
  role: 'Primär-Host' | 'Offsite-Tresor' | 'Studio-Replikat' | 'Zweigstelle';
  endpoint: string;
  osVersion: string;
  kernelVersion: string;
  pendingSecurityPatches: number;
  complianceScorePct: number;
  grade: 'A' | 'B' | 'C' | 'D';
  criticalDrifts: number;
  versionDrifted: boolean;
  status: FleetNodeDriftStatus;
  lastSeenLabel: string;
  patchCommand: string;
}

export interface FleetComplianceMatrix {
  baselineId: ComplianceBaselineId;
  targetVersion: string;
  generatedAtIso: string;
  nodes: FleetNodeAuditRow[];
  avgCompliancePct: number;
  driftedNodesCount: number;
  totalPendingPatches: number;
  fleetSyncScript: string;
}

export interface FleetComplianceReport {
  filename: string;
  sha256: string;
  text: string;
  fleetSyncScript: string;
  avgCompliancePct: number;
  driftedNodesCount: number;
}

function sha256HexSync(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]);
  const H = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  const bitLen = bytes.length * 8;
  const padLen = ((bytes.length + 9 + 63) >> 6) << 6;
  const padded = new Uint8Array(padLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(padLen - 4, bitLen >>> 0, false);
  const W = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  for (let offset = 0; offset < padLen; offset += 64) {
    for (let i = 0; i < 16; i++) W[i] = view.getUint32(offset + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(W[i - 15], 7) ^ rotr(W[i - 15], 18) ^ (W[i - 15] >>> 3);
      const s1 = rotr(W[i - 2], 17) ^ rotr(W[i - 2], 19) ^ (W[i - 2] >>> 10);
      W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[i] + W[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + temp1) >>> 0; d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
  }
  return Array.from(H).map((x) => x.toString(16).padStart(8, '0')).join('');
}

function gradeForScore(score: number, criticals: number): 'A' | 'B' | 'C' | 'D' {
  if (criticals === 0 && score >= 90) return 'A';
  if (criticals === 0 && score >= 80) return 'B';
  if (score >= 65) return 'C';
  return 'D';
}

export function evaluateFleetComplianceMatrix(
  state: NasState,
  baselineId: ComplianceBaselineId,
  extraPeers: Array<{ hostname: string; endpoint: string; osVersion?: string }> = []
): FleetComplianceMatrix {
  const localEval = evaluateComplianceDrift(state, baselineId);
  const strictPenalty =
    baselineId === 'zero-trust-enterprise' ? 12 : baselineId === 'studio-production' ? 5 : 0;

  const primaryRow: FleetNodeAuditRow = {
    id: 'node-local-primary',
    hostname: state.hostname || 'arctis-nas',
    role: 'Primär-Host',
    endpoint: '127.0.0.1:3000 (Lokal)',
    osVersion: ARCTIS_CURRENT_VERSION,
    kernelVersion: '6.12.14-lts-arch1',
    pendingSecurityPatches: 0,
    complianceScorePct: localEval.scorePct,
    grade: localEval.grade,
    criticalDrifts: localEval.criticalCount,
    versionDrifted: false,
    status:
      localEval.criticalCount > 0
        ? 'critical'
        : localEval.meetsBaseline
        ? 'compliant'
        : 'drift',
    lastSeenLabel: 'Live aktiv',
    patchCommand: 'pacman -Qu && arctis-self-test --compliance',
  };

  const peerSeeds: Array<{
    id: string;
    hostname: string;
    role: FleetNodeAuditRow['role'];
    endpoint: string;
    osVersion: string;
    kernelVersion: string;
    pendingSecurityPatches: number;
    baseScore: number;
    criticalDrifts: number;
    lastSeenLabel: string;
  }> = [
    {
      id: 'node-offsite-vault',
      hostname: 'arctis-offsite-01',
      role: 'Offsite-Tresor',
      endpoint: '10.66.66.12:3000 (WireGuard)',
      osVersion: ARCTIS_CURRENT_VERSION,
      kernelVersion: '6.12.14-lts-arch1',
      pendingSecurityPatches: 1,
      baseScore: Math.max(60, Math.min(98, 94 - strictPenalty)),
      criticalDrifts: 0,
      lastSeenLabel: 'vor 2 Min.',
    },
    {
      id: 'node-studio-replica',
      hostname: 'arctis-studio-02',
      role: 'Studio-Replikat',
      endpoint: '10.66.66.18:3000 (WireGuard)',
      osVersion: '3.10.0',
      kernelVersion: '6.12.9-lts-arch1',
      pendingSecurityPatches: 4,
      baseScore: Math.max(55, 86 - strictPenalty),
      criticalDrifts: baselineId === 'zero-trust-enterprise' ? 1 : 0,
      lastSeenLabel: 'vor 5 Min.',
    },
    {
      id: 'node-branch-edge',
      hostname: 'arctis-branch-03',
      role: 'Zweigstelle',
      endpoint: '10.66.66.24:3000 (WireGuard)',
      osVersion: '3.9.0',
      kernelVersion: '6.12.6-lts-arch1',
      pendingSecurityPatches: 7,
      baseScore: Math.max(48, 76 - strictPenalty),
      criticalDrifts: baselineId === 'home-balanced' ? 0 : 1,
      lastSeenLabel: 'vor 14 Min.',
    },
  ];

  extraPeers.forEach((p, idx) => {
    const ver = p.osVersion || '3.10.0';
    peerSeeds.push({
      id: `node-custom-${idx + 1}`,
      hostname: p.hostname,
      role: 'Zweigstelle',
      endpoint: p.endpoint,
      osVersion: ver,
      kernelVersion: '6.12.11-lts-arch1',
      pendingSecurityPatches: ver === ARCTIS_CURRENT_VERSION ? 0 : 3,
      baseScore: Math.max(60, 88 - strictPenalty),
      criticalDrifts: 0,
      lastSeenLabel: 'Gerade hinzugefügt',
    });
  });

  const peerRows: FleetNodeAuditRow[] = peerSeeds.map((seed) => {
    const versionDrifted = seed.osVersion !== ARCTIS_CURRENT_VERSION;
    const grade = gradeForScore(seed.baseScore, seed.criticalDrifts);
    const status: FleetNodeDriftStatus =
      seed.criticalDrifts > 0 || seed.pendingSecurityPatches >= 6
        ? 'critical'
        : versionDrifted || seed.pendingSecurityPatches > 0 || seed.baseScore < 85
        ? 'drift'
        : 'compliant';
    const hostIp = seed.endpoint.split(':')[0];
    return {
      id: seed.id,
      hostname: seed.hostname,
      role: seed.role,
      endpoint: seed.endpoint,
      osVersion: seed.osVersion,
      kernelVersion: seed.kernelVersion,
      pendingSecurityPatches: seed.pendingSecurityPatches,
      complianceScorePct: seed.baseScore,
      grade,
      criticalDrifts: seed.criticalDrifts,
      versionDrifted,
      status,
      lastSeenLabel: seed.lastSeenLabel,
      patchCommand: `ssh root@${hostIp} "zfs snapshot tank/ROOT@pre-fleet-patch && pacman -Syu --noconfirm && arctis-webui-update --verify"`,
    };
  });

  const nodes = [primaryRow, ...peerRows];
  const avgCompliancePct = Math.round(
    nodes.reduce((sum, n) => sum + n.complianceScorePct, 0) / nodes.length
  );
  const driftedNodesCount = nodes.filter((n) => n.status !== 'compliant').length;
  const totalPendingPatches = nodes.reduce((sum, n) => sum + n.pendingSecurityPatches, 0);

  const driftedPeers = nodes.filter((n) => n.id !== 'node-local-primary' && n.status !== 'compliant');
  const fleetSyncScript = [
    '#!/usr/bin/env bash',
    'set -euo pipefail',
    `# ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — Flotten-Sync & Patch-Batch`,
    `# Baseline: ${baselineId} | Flotten-Schnitt: ${avgCompliancePct}% | Offene Patches: ${totalPendingPatches}`,
    '',
    ...(driftedPeers.length === 0
      ? ['echo "[OK] Alle Flotten-Knoten sind synchron und konform."']
      : driftedPeers.flatMap((n) => [
          `echo "=== Synchronisiere ${n.hostname} (${n.osVersion} -> v${ARCTIS_CURRENT_VERSION}, ${n.pendingSecurityPatches} Patches) ==="`,
          n.patchCommand,
          '',
        ])),
  ].join('\n');

  return {
    baselineId,
    targetVersion: ARCTIS_CURRENT_VERSION,
    generatedAtIso: new Date().toISOString(),
    nodes,
    avgCompliancePct,
    driftedNodesCount,
    totalPendingPatches,
    fleetSyncScript,
  };
}

export function buildFleetComplianceReport(
  matrix: FleetComplianceMatrix,
  primaryHostname: string
): FleetComplianceReport {
  const safeHost = (primaryHostname || 'arctis-nas').replace(/[^a-zA-Z0-9._-]/g, '_');
  const datePart = matrix.generatedAtIso.slice(0, 10);
  const filename = `arctisos-fleet-compliance-${matrix.baselineId}-${safeHost}-${datePart}.txt`;

  const unsignedBody = [
    '========================================================================',
    `  ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — Flotten-Compliance- & Patch-Drift`,
    '========================================================================',
    `Zeitstempel (UTC):   ${matrix.generatedAtIso}`,
    `Primär-Host:         ${primaryHostname}`,
    `Baseline:            ${matrix.baselineId}`,
    `Ziel-Release:        v${matrix.targetVersion}`,
    `Flotten-Score (Ø):   ${matrix.avgCompliancePct}%`,
    `Knoten mit Drift:    ${matrix.driftedNodesCount}/${matrix.nodes.length}`,
    `Offene Patches:      ${matrix.totalPendingPatches}`,
    '',
    '------------------------------------------------------------------------',
    '  FLOTTEN-KNOTEN IM VERGLEICH',
    '------------------------------------------------------------------------',
    ...matrix.nodes.map(
      (n, idx) =>
        `${String(idx + 1).padStart(2, '0')}. [${n.status.toUpperCase()}] ${n.hostname} (${n.role}) — v${n.osVersion} · Kernel ${n.kernelVersion} · Score ${n.complianceScorePct}% (Note ${n.grade}) · ${n.pendingSecurityPatches} Patches`
    ),
    '',
    '------------------------------------------------------------------------',
    '  FLOTTEN-PATCH- & SYNC-SKRIPT (SSH / WIREGUARD)',
    '------------------------------------------------------------------------',
    matrix.fleetSyncScript,
  ].join('\n');

  const sha256 = sha256HexSync(unsignedBody);
  const text = `${unsignedBody}\n\n========================================================================\nSHA-256 INTEGRITÄTS-PRÜFSUMME: ${sha256}\n========================================================================\n`;

  return {
    filename,
    sha256,
    text,
    fleetSyncScript: matrix.fleetSyncScript,
    avgCompliancePct: matrix.avgCompliancePct,
    driftedNodesCount: matrix.driftedNodesCount,
  };
}
