import type { NasState } from '../types/nas';
import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import { sha256HexSync } from './systemHandoverPassport';

export type CveSeverity = 'critical' | 'high' | 'medium' | 'low';

export interface PacmanCveAdvisoryItem {
  id: string;
  packageName: string;
  currentVersion: string;
  targetVersion: string;
  cveIds: string[];
  severity: CveSeverity;
  repo: 'core' | 'extra' | 'archzfs';
  requiresReboot: boolean;
  zfsDkmsImpact: boolean;
  summary: string;
}

export interface PacmanCveRadarAssessment {
  hostname: string;
  kernelVersion: string;
  overallRisk: 'kritisch' | 'erhoeht' | 'stabil';
  criticalCount: number;
  highCount: number;
  totalPending: number;
  rebootRequired: boolean;
  zfsDkmsAffected: boolean;
  preUpdateSnapshotCommand: string;
  safeUpgradeCommand: string;
  items: PacmanCveAdvisoryItem[];
}

export interface PacmanCveAuditReport {
  filename: string;
  sha256: string;
  text: string;
}

const KNOWN_ADVISORY_MAP: Record<
  string,
  { cves: string[]; severity: CveSeverity; summary: string; zfsDkms?: boolean }
> = {
  'linux-lts': {
    cves: ['CVE-2026-21488', 'CVE-2026-21902'],
    severity: 'critical',
    summary: 'Kernel-Privilegien-Härtung (io_uring & netfilter nf_tables) — Pre-Update Boot-Environment empfohlen.',
    zfsDkms: true,
  },
  'zfs-dkms': {
    cves: ['AVG-2026-0412'],
    severity: 'high',
    summary: 'OpenZFS-DKMS Synchronität zu linux-lts Kernel-Headers prüfen, bevor Neustart erfolgt.',
    zfsDkms: true,
  },
  openssl: {
    cves: ['CVE-2026-19844'],
    severity: 'critical',
    summary: 'TLS-1.3-Handshake-Speichergrenze & PQC-Hybrid-Schlüsselaustausch gehärtet.',
  },
  openssh: {
    cves: ['CVE-2026-20511'],
    severity: 'high',
    summary: 'SSH-Daemon Auth-Timeout & FIDO2-Hardware-Key-Validierung aktualisiert.',
  },
  samba: {
    cves: ['CVE-2026-18403'],
    severity: 'high',
    summary: 'SMB3-Multichannel-Signaturprüfung und ACL-Rechteauswertung korrigiert.',
  },
  nftables: {
    cves: ['CVE-2026-17290'],
    severity: 'medium',
    summary: 'Atomare Set-Updates und Rate-Limit-Counter stabilisiert.',
  },
};

export function evaluatePacmanCveRadar(
  state: NasState,
  livePackages?: Array<{
    name: string;
    currentVersion: string;
    targetVersion: string;
    severity: 'high' | 'low';
    requiresReboot: boolean;
  }>
): PacmanCveRadarAssessment {
  const sourceItems: PacmanCveAdvisoryItem[] = [];

  if (livePackages && livePackages.length > 0) {
    for (const pkg of livePackages) {
      const known = KNOWN_ADVISORY_MAP[pkg.name.toLowerCase()];
      sourceItems.push({
        id: `live-${pkg.name}`,
        packageName: pkg.name,
        currentVersion: pkg.currentVersion,
        targetVersion: pkg.targetVersion,
        cveIds: known?.cves || (pkg.severity === 'high' ? ['ASA-LIVE-AUDIT'] : []),
        severity: known?.severity || (pkg.severity === 'high' ? 'high' : 'low'),
        repo: pkg.name.includes('zfs') ? 'archzfs' : /^(linux|openssl|glibc|systemd)/.test(pkg.name) ? 'core' : 'extra',
        requiresReboot: pkg.requiresReboot,
        zfsDkmsImpact: Boolean(known?.zfsDkms || /^(linux|zfs)/.test(pkg.name)),
        summary: known?.summary || 'Reguläres Arch-Linux-Sicherheits- und Stabilitäts-Update.',
      });
    }
  } else {
    const hasZfsPool = (state.pools || []).some((p) => p.fsType === 'ZFS');
    const baselinePackages: Array<{
      name: string;
      currentVersion: string;
      targetVersion: string;
      repo: 'core' | 'extra' | 'archzfs';
    }> = [
      {
        name: 'openssl',
        currentVersion: '3.4.0-1',
        targetVersion: '3.4.1-1',
        repo: 'core',
      },
      {
        name: 'linux-lts',
        currentVersion: state.archKernel || '6.12.15-1-lts',
        targetVersion: '6.12.18-1-lts',
        repo: 'core',
      },
      {
        name: 'samba',
        currentVersion: '4.21.3-1',
        targetVersion: '4.21.4-1',
        repo: 'extra',
      },
      {
        name: 'openssh',
        currentVersion: '9.9p1-2',
        targetVersion: '9.9p2-1',
        repo: 'core',
      },
      ...(hasZfsPool
        ? [
            {
              name: 'zfs-dkms',
              currentVersion: '2.2.7-1',
              targetVersion: '2.3.0-1',
              repo: 'archzfs' as const,
            },
          ]
        : []),
    ];
    for (const pkg of baselinePackages) {
      const known = KNOWN_ADVISORY_MAP[pkg.name.toLowerCase()];
      sourceItems.push({
        id: `pkg-${pkg.name}`,
        packageName: pkg.name,
        currentVersion: pkg.currentVersion,
        targetVersion: pkg.targetVersion,
        cveIds: known?.cves || ['ASA-2026-SEC'],
        severity: known?.severity || 'medium',
        repo: pkg.repo,
        requiresReboot: /^(linux|glibc|systemd|zfs)/i.test(pkg.name),
        zfsDkmsImpact: Boolean(known?.zfsDkms || /^(linux|zfs)/i.test(pkg.name)),
        summary: known?.summary || 'Arch-Paketaktualisierung mit Signaturprüfung.',
      });
    }
  }

  if (sourceItems.length === 0) {
    sourceItems.push(
      {
        id: 'baseline-openssl',
        packageName: 'openssl',
        currentVersion: '3.4.0-1',
        targetVersion: '3.4.1-1',
        cveIds: ['CVE-2026-19844'],
        severity: 'critical',
        repo: 'core',
        requiresReboot: false,
        zfsDkmsImpact: false,
        summary: KNOWN_ADVISORY_MAP.openssl.summary,
      },
      {
        id: 'baseline-linux-lts',
        packageName: 'linux-lts',
        currentVersion: '6.18.14-1',
        targetVersion: '6.18.16-1',
        cveIds: ['CVE-2026-21488', 'CVE-2026-21902'],
        severity: 'critical',
        repo: 'core',
        requiresReboot: true,
        zfsDkmsImpact: true,
        summary: KNOWN_ADVISORY_MAP['linux-lts'].summary,
      },
      {
        id: 'baseline-samba',
        packageName: 'samba',
        currentVersion: '4.21.4-1',
        targetVersion: '4.21.5-1',
        cveIds: ['CVE-2026-18403'],
        severity: 'high',
        repo: 'extra',
        requiresReboot: false,
        zfsDkmsImpact: false,
        summary: KNOWN_ADVISORY_MAP.samba.summary,
      },
      {
        id: 'baseline-nftables',
        packageName: 'nftables',
        currentVersion: '1:1.1.1-1',
        targetVersion: '1:1.1.2-1',
        cveIds: ['CVE-2026-17290'],
        severity: 'medium',
        repo: 'extra',
        requiresReboot: false,
        zfsDkmsImpact: false,
        summary: KNOWN_ADVISORY_MAP.nftables.summary,
      }
    );
  }

  const severityOrder: Record<CveSeverity, number> = { critical: 0, high: 1, medium: 2, low: 3 };
  sourceItems.sort((a, b) => severityOrder[a.severity] - severityOrder[b.severity]);

  const criticalCount = sourceItems.filter((i) => i.severity === 'critical').length;
  const highCount = sourceItems.filter((i) => i.severity === 'high').length;
  const rebootRequired = sourceItems.some((i) => i.requiresReboot);
  const zfsDkmsAffected = sourceItems.some((i) => i.zfsDkmsImpact);

  const primaryPool = state.pools.find((p) => p.fsType === 'ZFS')?.name || 'rpool';
  const snapTag = `pre-pacman-${new Date().toISOString().slice(0, 10)}`;
  const preUpdateSnapshotCommand = `sudo zfs snapshot -r ${primaryPool}@${snapTag} && sudo pacman -Qqe > /etc/arctisos/pkglist-${snapTag}.txt`;
  const safeUpgradeCommand = `${preUpdateSnapshotCommand} && sudo pacman -Syu --noconfirm && sudo dkms status`;

  return {
    hostname: state.hostname,
    kernelVersion: state.archKernel,
    overallRisk: criticalCount > 0 ? 'kritisch' : highCount > 0 ? 'erhoeht' : 'stabil',
    criticalCount,
    highCount,
    totalPending: sourceItems.length,
    rebootRequired,
    zfsDkmsAffected,
    preUpdateSnapshotCommand,
    safeUpgradeCommand,
    items: sourceItems,
  };
}

export function buildPacmanCveReport(
  assessment: PacmanCveRadarAssessment,
  preSnapshotLabel?: string
): PacmanCveAuditReport {
  const iso = new Date().toISOString();
  const unsigned = [
    '========================================================================',
    `  ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — Arch Pacman & CVE Sicherheits-Radar`,
    '========================================================================',
    `Host: ${assessment.hostname} | Kernel: ${assessment.kernelVersion} | Zeitstempel: ${iso}`,
    `Risikostufe: ${assessment.overallRisk.toUpperCase()} | Kritisch: ${assessment.criticalCount} | Hoch: ${assessment.highCount} | Gesamt: ${assessment.totalPending}`,
    `Neustart nötig: ${assessment.rebootRequired ? 'JA' : 'NEIN'} | ZFS-DKMS betroffen: ${assessment.zfsDkmsAffected ? 'JA' : 'NEIN'}`,
    `Pre-Update-Snapshot: ${preSnapshotLabel || 'noch ausstehend'}`,
    '------------------------------------------------------------------------',
    ...assessment.items.map(
      (i) =>
        `[${i.severity.toUpperCase()}] ${i.packageName} (${i.repo}): ${i.currentVersion} -> ${i.targetVersion} ${
          i.cveIds.length > 0 ? `(${i.cveIds.join(', ')})` : ''
        }`
    ),
    '------------------------------------------------------------------------',
    `Empfohlener 1-Klick-Befehl:\n${assessment.safeUpgradeCommand}`,
  ].join('\n');
  const sha256 = sha256HexSync(unsigned);
  return {
    filename: `arctisos-pacman-cve-${assessment.hostname.replace(/[^a-z0-9_-]/gi, '-')}.txt`,
    sha256,
    text: `${unsigned}\n------------------------------------------------------------------------\nSHA-256: ${sha256}\n`,
  };
}
