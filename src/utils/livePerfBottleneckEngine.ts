import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import { sha256HexSync } from './systemHandoverPassport';

export interface LivePerfProfile {
  mtu: number;
  smbMultichannel: boolean;
  zfsPrefetch: boolean;
  containerMemGuardPct: number;
}

export interface LivePerfProbe {
  id: string;
  domain: string;
  valueLabel: string;
  thresholdLabel: string;
  status: 'ok' | 'warn' | 'info';
  hint: string;
}

export interface PerfBottleneckEvaluation {
  healthScore: number;
  bottleneckCount: number;
  statusLabel: 'Optimal' | 'Engpass erkannt' | 'Hinweis';
  topRecommendation: string;
}

export const DEFAULT_PERF_PROFILE: LivePerfProfile = {
  mtu: 1500,
  smbMultichannel: true,
  zfsPrefetch: true,
  containerMemGuardPct: 80,
};

export const DEFAULT_PERF_PROBES: LivePerfProbe[] = [
  {
    id: 'nic-link',
    domain: 'Netzwerk & MTU',
    valueLabel: '2.5 GbE · 0.00 % Drops',
    thresholdLabel: '< 0.1 % Paketverlust',
    status: 'ok',
    hint: 'Jumbo-Frames (MTU 9000) nur aktivieren, wenn Switch und Clients identische MTU nutzen.',
  },
  {
    id: 'smb-throughput',
    domain: 'SMB3 Multichannel',
    valueLabel: '284 MB/s sequenziell',
    thresholdLabel: '> 220 MB/s Ziel',
    status: 'ok',
    hint: 'SMB3 Multichannel + AES-NI-Hardwarebeschleunigung aktiv.',
  },
  {
    id: 'zfs-iowait',
    domain: 'Storage I/O-Wait',
    valueLabel: '3.2 % I/O-Wait · ARC 94 %',
    thresholdLabel: '< 10 % I/O-Wait',
    status: 'ok',
    hint: 'ZFS Prefetch und NVMe-SLOG halten Schreiblatenz stabil unter 4 ms.',
  },
  {
    id: 'container-mem',
    domain: 'Container-RAM-Guard',
    valueLabel: '54 % belegt (Limit 80 %)',
    thresholdLabel: '< 80 % OOM-Schutz',
    status: 'info',
    hint: 'Docker- & Podman-Container erhalten weiche cgroup-v2-Speicherlimits vor ZFS-ARC-Verdrängung.',
  },
];

export function evaluatePerfBottlenecks(
  profile: LivePerfProfile,
  probes: LivePerfProbe[]
): PerfBottleneckEvaluation {
  const warnProbes = probes.filter((p) => p.status === 'warn');
  const mtuBonus = profile.mtu >= 1500 && profile.mtu <= 9000 ? 0 : 15;
  const multichannelPenalty = profile.smbMultichannel ? 0 : 8;
  const memPenalty = profile.containerMemGuardPct > 90 ? 10 : 0;
  const rawScore = 100 - warnProbes.length * 18 - mtuBonus - multichannelPenalty - memPenalty;
  const healthScore = Math.max(25, Math.min(100, rawScore));

  let statusLabel: 'Optimal' | 'Engpass erkannt' | 'Hinweis' = 'Optimal';
  if (warnProbes.length > 0 || healthScore < 80) {
    statusLabel = 'Engpass erkannt';
  } else if (probes.some((p) => p.status === 'info') || !profile.smbMultichannel) {
    statusLabel = 'Hinweis';
  }

  const topRecommendation =
    warnProbes[0]?.hint ||
    (!profile.smbMultichannel
      ? 'SMB3 Multichannel aktivieren, um mehrere NIC-Queues parallel auszuschöpfen.'
      : 'Alle Netzwerk-, ZFS- und Container-Werte liegen im Zielkorridor.');

  return {
    healthScore,
    bottleneckCount: warnProbes.length,
    statusLabel,
    topRecommendation,
  };
}

export function generatePerfTuningScript(profile: LivePerfProfile): string {
  const safeMtu = Math.max(1500, Math.min(9000, Math.round(profile.mtu || 1500)));
  const safeMem = Math.max(50, Math.min(95, Math.round(profile.containerMemGuardPct || 80)));
  return [
    `# ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — Live-Performance- & Netzwerk-Tuning`,
    'set -euo pipefail',
    `sudo ip link set dev eth0 mtu ${safeMtu}`,
    `# SMB3 Multichannel: ${profile.smbMultichannel ? 'aktiviert' : 'deaktiviert'}`,
    `sudo smbcontrol all reload-config`,
    `# ZFS Prefetch: ${profile.zfsPrefetch ? 'aktiv (0)' : 'deaktiviert (1)'}`,
    `echo ${profile.zfsPrefetch ? '0' : '1'} | sudo tee /sys/module/zfs/parameters/zfs_prefetch_disable`,
    `# Container-RAM-Schutzgrenze: ${safeMem} % (cgroup v2 MemoryHigh)`,
    `sudo systemctl set-property docker.service MemoryHigh=${safeMem}%`,
  ].join('\n');
}

export function buildLivePerfEvidenceReport(
  hostname: string,
  profile: LivePerfProfile,
  probes: LivePerfProbe[]
): { filename: string; text: string; sha256: string } {
  const evaluation = evaluatePerfBottlenecks(profile, probes);
  const unsigned = [
    '========================================================================',
    `  ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — Live-Performance- & Netzwerk-Engpass-Detektor`,
    '========================================================================',
    `Host: ${hostname} | Perf-Score: ${evaluation.healthScore}/100 (${evaluation.statusLabel}) | Engpässe: ${evaluation.bottleneckCount}`,
    `Profil: MTU ${profile.mtu} | SMB-Multichannel: ${profile.smbMultichannel ? 'AN' : 'AUS'} | ZFS-Prefetch: ${profile.zfsPrefetch ? 'AN' : 'AUS'} | Container-RAM-Guard: ${profile.containerMemGuardPct}%`,
    '--- Messpunkte ---',
    ...probes.map((p) => `  [${p.status.toUpperCase()}] ${p.domain}: ${p.valueLabel} (Ziel: ${p.thresholdLabel})`),
  ].join('\n');
  const sha256 = sha256HexSync(unsigned);
  return {
    filename: `arctisos-live-perf-${hostname}.txt`,
    text: `${unsigned}\nSHA-256: ${sha256}\n`,
    sha256,
  };
}
