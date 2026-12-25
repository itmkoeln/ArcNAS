import type { NasState, NavSectionId } from '../types/nas';

export type ComplianceBaselineId =
  | 'home-balanced'
  | 'studio-production'
  | 'zero-trust-enterprise';

export type DriftCheckStatus = 'compliant' | 'drift' | 'critical';

export interface ComplianceBaselineMeta {
  id: ComplianceBaselineId;
  title: string;
  shortTitle: string;
  framework: string;
  targetScorePct: number;
  summary: string;
}

export interface ComplianceDriftCheck {
  id: string;
  category: string;
  title: string;
  status: DriftCheckStatus;
  baselineExpected: string;
  liveObserved: string;
  detail: string;
  remediationHint: string;
  cliCommand: string;
  targetSection: NavSectionId;
  targetSubTab?: string;
  weight: number;
}

export interface ComplianceDriftAssessment {
  baseline: ComplianceBaselineMeta;
  generatedAtIso: string;
  scorePct: number;
  grade: 'A' | 'B' | 'C' | 'D';
  meetsBaseline: boolean;
  compliantCount: number;
  driftCount: number;
  criticalCount: number;
  checks: ComplianceDriftCheck[];
  remediationScript: string;
}

export interface ComplianceDriftReport {
  filename: string;
  sha256: string;
  text: string;
  remediationScript: string;
  scorePct: number;
  grade: 'A' | 'B' | 'C' | 'D';
  driftCount: number;
  criticalCount: number;
}

export const COMPLIANCE_BASELINES: ComplianceBaselineMeta[] = [
  {
    id: 'home-balanced',
    title: 'Heim- & Familien-NAS (Ausgewogen)',
    shortTitle: 'Heim-NAS',
    framework: 'ArctisOS Home Baseline v3.10',
    targetScorePct: 80,
    summary:
      'Pragmatische Sicherheit für Familien- und Homelab-Systeme: gesunde Pools, automatische Snapshots, geschützte Freigaben und aktive USV-Absicherung.',
  },
  {
    id: 'studio-production',
    title: 'Studio & Produktion (Hochverfügbarkeit)',
    shortTitle: 'Studio / Prod',
    framework: 'CIS Linux Server + 3-2-1 Production',
    targetScorePct: 90,
    summary:
      'Strenge Produktions-Baseline für Kreative und Teams: SMB3-Signierung, mindestens zwei Offsite-Backups, Boot-Environment-Schutz und SMART-Temperatur-Disziplin.',
  },
  {
    id: 'zero-trust-enterprise',
    title: 'Zero-Trust Enterprise (BSI-Grundschutz)',
    shortTitle: 'Zero-Trust',
    framework: 'BSI IT-Grundschutz SYS.1.3 / ISO 27001',
    targetScorePct: 95,
    summary:
      'Maximale Härtung ohne Kompromisse: SSH-Key-Only, verpflichtende SMB-Verschlüsselung, Ransomware-Canary-Wächter, WORM-Sperren und minimale Angriffsfläche.',
  },
];

// Deterministic pure-JS SHA-256 (synchronous for offline browser & SSR test verification)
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
    for (let i = 0; i < 16; i++) {
      W[i] = view.getUint32(offset + i * 4, false);
    }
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
      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0;
    H[1] = (H[1] + b) >>> 0;
    H[2] = (H[2] + c) >>> 0;
    H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0;
    H[5] = (H[5] + f) >>> 0;
    H[6] = (H[6] + g) >>> 0;
    H[7] = (H[7] + h) >>> 0;
  }

  return Array.from(H)
    .map((v) => v.toString(16).padStart(8, '0'))
    .join('');
}

export function evaluateComplianceDrift(
  state: NasState,
  baselineId: ComplianceBaselineId = 'studio-production'
): ComplianceDriftAssessment {
  const baseline =
    COMPLIANCE_BASELINES.find((b) => b.id === baselineId) || COMPLIANCE_BASELINES[1];

  const isZeroTrust = baselineId === 'zero-trust-enterprise';
  const isStudio = baselineId === 'studio-production' || isZeroTrust;

  const degradedPools = state.pools.filter((p) => p.status === 'DEGRADED');
  const maxPoolUsedPct = state.pools.reduce(
    (max, p) => Math.max(max, p.totalGb > 0 ? Math.round((p.usedGb / p.totalGb) * 100) : 0),
    0
  );
  const errorDisks = state.disks.filter((d) => d.healthStatus === 'FEHLER');
  const warnDisks = state.disks.filter((d) => d.healthStatus === 'WARNUNG');
  const maxTemp = state.disks.reduce((max, d) => Math.max(max, d.temperatureC), 0);
  const protectedBes = state.bootEnvironments.filter((be) => be.protected);
  const guestShares = state.smbShares.filter((s) => s.enabled && s.guestOk);
  const unencryptedShares = state.smbShares.filter((s) => s.enabled && s.encryption === 'off');
  const smbSigning = state.smbMultichannel.signing;
  const activeAdmins = state.users.filter((u) => u.webGuiRole === 'Administrator' && u.active);
  const adminsWithoutSshKey = activeAdmins.filter((u) => !u.sshKeyConfigured);
  const sftpAuthMode = state.sftps.authMode;
  const enabledBackups = state.cloudBackups.filter((b) => b.enabled);
  const encryptedBackups = enabledBackups.filter((b) => b.encrypted);
  const upsCharge = state.upsNut.batteryChargePct;
  const upsOnline = state.upsNut.status === 'OL (Netzbetrieb)';
  const wormCount = state.wormLocks.length;
  const ransomwareEnabled = state.ransomwareGuard.enabled;
  const ips = state.intrusionPrevention;
  const ipsProtectedServices = [ips?.protectWebUi, ips?.protectSsh, ips?.protectSmb].filter(Boolean).length;
  const ipsEnabled = Boolean(ips?.enabled);
  const wireguardPeersCount = state.wireguardClients.length;
  const memPct = state.liveTelemetry?.memoryUsedPct ?? 52;

  const checks: ComplianceDriftCheck[] = [
    // 1. Storage Pool Integrity & Headroom
    {
      id: 'zfs-pool-redundancy',
      category: 'Speicher & ZFS',
      title: 'Pool-Redundanz & Auslastungs-Reserve',
      status:
        degradedPools.length > 0 || maxPoolUsedPct >= 92
          ? 'critical'
          : maxPoolUsedPct >= (isZeroTrust ? 75 : 82)
          ? 'drift'
          : 'compliant',
      baselineExpected: isZeroTrust ? '100% ONLINE · < 75% belegt' : '100% ONLINE · < 82% belegt',
      liveObserved: `${state.pools.length - degradedPools.length}/${state.pools.length} ONLINE · max. ${maxPoolUsedPct}%`,
      detail:
        degradedPools.length > 0
          ? `${degradedPools.length} Pool(s) DEGRADED — sofortiger Resilvering-Handlungsbedarf.`
          : `Alle ${state.pools.length} Pools ONLINE, maximale Pool-Belegung bei ${maxPoolUsedPct}%.`,
      remediationHint: 'Speicher-Pool-Status prüfen, Scrub anstoßen oder alte Snapshots bereinigen.',
      cliCommand: 'zpool status -x && zpool list -o name,size,alloc,free,cap,health',
      targetSection: 'storage',
      targetSubTab: 'pools',
      weight: 12,
    },

    // 2. SMART / NVMe Hardware Health
    {
      id: 'smart-nvme-health',
      category: 'Hardware & SMART',
      title: 'SMART/NVMe-Laufwerksgesundheit & Thermik',
      status:
        errorDisks.length > 0 || maxTemp >= 65
          ? 'critical'
          : warnDisks.length > 0 || maxTemp >= (isStudio ? 52 : 58)
          ? 'drift'
          : 'compliant',
      baselineExpected: isStudio ? '0 Fehler/Warn · < 52 °C' : '0 Fehler · < 58 °C',
      liveObserved: `${errorDisks.length} FEHLER · ${warnDisks.length} WARN · max. ${maxTemp} °C`,
      detail:
        errorDisks.length > 0
          ? `${errorDisks.length} Datenträger im kritischen SMART-Zustand.`
          : warnDisks.length > 0
          ? `${warnDisks.length} Laufwerk(e) zeigen SMART-Warnungen; maximale Temperatur ${maxTemp} °C.`
          : `Alle ${state.disks.length} Laufwerke PASSED innerhalb des thermischen Fensters (${maxTemp} °C).`,
      remediationHint: 'Laufwerks-Doktor öffnen, langen SMART-Test starten und Ersatzlaufwerk bereithalten.',
      cliCommand: 'smartctl --scan && for d in /dev/sd? /dev/nvme?n1; do [ -e "$d" ] && smartctl -H "$d"; done',
      targetSection: 'smartctl',
      weight: 10,
    },

    // 3. Snapshots & Protected Boot Environments
    {
      id: 'snapshot-boot-recovery',
      category: 'Rollback & Kontinuität',
      title: 'Snapshot-Tiefe & geschützte Boot-Umgebungen',
      status:
        state.snapshots.length === 0
          ? 'critical'
          : protectedBes.length === 0 || state.snapshots.length < (isStudio ? 3 : 2)
          ? 'drift'
          : 'compliant',
      baselineExpected: isStudio ? '≥ 3 Snapshots · ≥ 1 geschütztes BE' : '≥ 2 Snapshots · ≥ 1 geschütztes BE',
      liveObserved: `${state.snapshots.length} Snapshots · ${protectedBes.length} geschützte BEs`,
      detail:
        protectedBes.length === 0
          ? 'Kein geschütztes Boot-Environment für sofortigen Kernel-Rollback markiert.'
          : `${state.snapshots.length} Snapshots und ${protectedBes.length} geschützte Boot-Umgebungen aktiv.`,
      remediationHint: 'Aktuelles Boot-Environment schützen und automatischen Snapshot-Zeitplan prüfen.',
      cliCommand: 'zfs list -t snapshot -o name,used,creation | tail -n 12',
      targetSection: 'snapshots',
      weight: 10,
    },

    // 4. SMB Signing, Encryption & Guest Lockout
    {
      id: 'smb-transport-hardening',
      category: 'Freigaben & SMB3',
      title: 'SMB3-Signierung, Verschlüsselung & Gast-Sperre',
      status:
        (isZeroTrust && (guestShares.length > 0 || smbSigning === 'disabled'))
          ? 'critical'
          : guestShares.length > 0 ||
            (isStudio && smbSigning !== 'mandatory') ||
            (isZeroTrust && unencryptedShares.length > 0)
          ? 'drift'
          : 'compliant',
      baselineExpected: isZeroTrust
        ? '0 Gast-Shares · Signing mandatory · Encryption on'
        : isStudio
        ? '0 Gast-Shares · Signing mandatory'
        : '0 Gast-Shares · Signing aktiv',
      liveObserved: `${guestShares.length} Gast · Signing: ${smbSigning} · ${unencryptedShares.length} unverschl.`,
      detail:
        guestShares.length > 0
          ? `${guestShares.length} aktive SMB-Freigabe(n) erlauben anonymen Gastzugriff.`
          : `Gastzugriff gesperrt, SMB-Signierung auf „${smbSigning}“, ${unencryptedShares.length} Freigabe(n) ohne Transport-Verschlüsselung.`,
      remediationHint: 'Gastzugriff deaktivieren und SMB3-Signierung auf „mandatory“ setzen.',
      cliCommand: 'testparm -s --parameter-name="server signing" && smbstatus --shares',
      targetSection: 'shares',
      weight: 10,
    },

    // 5. Zero-Trust Identity, SSH Keys & SFTP Auth
    {
      id: 'zero-trust-identity',
      category: 'Identität & SSH',
      title: 'Admin-SSH-Keys & SFTP-Authentifizierung',
      status:
        activeAdmins.length === 0
          ? 'critical'
          : adminsWithoutSshKey.length > 0 || (isZeroTrust && sftpAuthMode !== 'key-only')
          ? 'drift'
          : 'compliant',
      baselineExpected: isZeroTrust
        ? 'Alle Admins mit SSH-Key · SFTP key-only'
        : 'Aktive Admins mit SSH-Key hinterlegt',
      liveObserved: `${activeAdmins.length - adminsWithoutSshKey.length}/${activeAdmins.length} Admin-Keys · SFTP: ${sftpAuthMode}`,
      detail:
        adminsWithoutSshKey.length > 0
          ? `${adminsWithoutSshKey.length} aktive(r) Administrator(en) ohne hinterlegten SSH-Public-Key.`
          : `Alle ${activeAdmins.length} aktiven Administratoren besitzen SSH-Keys; SFTP-Modus: ${sftpAuthMode}.`,
      remediationHint: 'Ed25519-SSH-Schlüssel für jeden Admin hinterlegen und Passwort-SSH abschalten.',
      cliCommand: 'sshd -T | grep -E "permitrootlogin|passwordauthentication|pubkeyauthentication"',
      targetSection: 'identity',
      weight: 10,
    },

    // 6. Ransomware Guard & WORM Compliance Locks
    {
      id: 'ransomware-worm-shield',
      category: 'Dateischutz & WORM',
      title: 'Ransomware-Canary-Wächter & WORM-Sperren',
      status:
        isZeroTrust && (!ransomwareEnabled || wormCount === 0)
          ? 'critical'
          : !ransomwareEnabled || (isStudio && wormCount === 0)
          ? 'drift'
          : 'compliant',
      baselineExpected: isZeroTrust
        ? 'Ransomware-Guard AKTIV · ≥ 1 WORM-Sperre'
        : isStudio
        ? 'Ransomware-Guard AKTIV · WORM aktiv'
        : 'Ransomware-Guard empfohlen',
      liveObserved: `Guard: ${ransomwareEnabled ? 'AKTIV' : 'AUS'} · ${wormCount} WORM-Sperren`,
      detail: ransomwareEnabled
        ? `Ransomware-Canary-Schutz ist aktiv mit ${wormCount} unveränderlichen WORM-Sperren.`
        : 'Ransomware-Früherkennung ist deaktiviert — potenzielles Risiko bei SMB-Befall.',
      remediationHint: 'Ransomware-Canary-Dateien aktivieren und kritische Archive mit WORM sperren.',
      cliCommand: 'lsattr -d /srv/nas/* 2>/dev/null || true',
      targetSection: 'security',
      weight: 10,
    },

    // 7. Offsite 3-2-1 Encrypted Backups
    {
      id: 'offsite-backup-321',
      category: 'Backup & 3-2-1',
      title: 'Verschlüsselte Offsite-Backups (3-2-1-Regel)',
      status:
        enabledBackups.length === 0
          ? 'critical'
          : encryptedBackups.length < enabledBackups.length ||
            (isStudio && enabledBackups.length < 2)
          ? 'drift'
          : 'compliant',
      baselineExpected: isStudio
        ? '≥ 2 aktive Jobs · 100% verschlüsselt'
        : '≥ 1 aktiver Job · 100% verschlüsselt',
      liveObserved: `${enabledBackups.length} aktiv · ${encryptedBackups.length}/${enabledBackups.length} verschlüsselt`,
      detail:
        enabledBackups.length === 0
          ? 'Kein aktiver Offsite-Backup-Job konfiguriert.'
          : `${enabledBackups.length} aktive Backup-Ziele (${encryptedBackups.length} Ende-zu-Ende verschlüsselt).`,
      remediationHint: 'Zweites verschlüsseltes Offsite-Ziel (Restic/Borg/S3) aktivieren und Restore-Drill prüfen.',
      cliCommand: 'systemctl list-timers --all | grep -E "restic|borg|arctis-backup" || true',
      targetSection: 'backups',
      weight: 10,
    },

    // 8. UPS & Power Continuity
    {
      id: 'ups-power-resilience',
      category: 'Energie & USV',
      title: 'USV-Netzstabilität & Batteriereserve',
      status:
        !upsOnline && upsCharge < 40
          ? 'critical'
          : !upsOnline || upsCharge < (isStudio ? 90 : 75)
          ? 'drift'
          : 'compliant',
      baselineExpected: isStudio ? 'Netzbetrieb (OL) · ≥ 90% Akku' : 'Netzbetrieb (OL) · ≥ 75% Akku',
      liveObserved: `${state.upsNut.status} · ${upsCharge}%`,
      detail: upsOnline
        ? `USV im regulären Netzbetrieb bei ${upsCharge}% Ladezustand.`
        : `USV läuft auf Batterie (${upsCharge}%) — Wartungs- oder Stromereignis aktiv.`,
      remediationHint: 'NUT-USV-Status prüfen und geordneten Shutdown-Schwellenwert verifizieren.',
      cliCommand: 'upsc ups@localhost 2>/dev/null | grep -E "ups.status|battery.charge|battery.runtime" || true',
      targetSection: 'operations',
      weight: 9,
    },

    // 9. Firewall & Perimeter Defense
    {
      id: 'firewall-network-posture',
      category: 'Netzwerk & Firewall',
      title: 'IPS-Schutz, nftables-Sync & WireGuard-Perimeter',
      status:
        !ipsEnabled
          ? 'critical'
          : ipsProtectedServices < (isZeroTrust ? 3 : 2)
          ? 'drift'
          : 'compliant',
      baselineExpected: isZeroTrust
        ? 'IPS aktiv · WebUI+SSH+SMB geschützt'
        : 'IPS aktiv · ≥ 2 Dienste geschützt',
      liveObserved: `${ipsEnabled ? 'IPS aktiv' : 'IPS aus'} (${ipsProtectedServices}/3 Dienste) · ${wireguardPeersCount} VPN-Peers`,
      detail:
        !ipsEnabled
          ? 'Intrusion Prevention (IPS) ist deaktiviert — Management- und Datei-Dienste sind nicht gegen Brute-Force geschützt.'
          : `IPS schützt ${ipsProtectedServices}/3 Dienste (WebUI/SSH/SMB) mit ${wireguardPeersCount} WireGuard-Peers.`,
      remediationHint: 'IPS für WebUI, SSH und SMB aktivieren sowie nftables-Auto-Sync einschalten.',
      cliCommand: 'nft list ruleset | head -n 40 && fail2ban-client status 2>/dev/null || true',
      targetSection: 'network',
      weight: 10,
    },

    // 10. Memory Headroom & Workload Hygiene
    {
      id: 'container-vm-hygiene',
      category: 'Ressourcen & Workloads',
      title: 'RAM-Reserve für ZFS-ARC, Docker & KVM',
      status:
        memPct >= 92
          ? 'critical'
          : memPct >= (isZeroTrust ? 80 : 85)
          ? 'drift'
          : 'compliant',
      baselineExpected: isZeroTrust ? 'RAM-Auslastung < 80%' : 'RAM-Auslastung < 85%',
      liveObserved: `${memPct}% RAM belegt · ${state.dockerContainers.filter((c) => c.status === 'running').length} Container · ${state.kvmVms.filter((v) => v.status === 'running').length} VMs`,
      detail:
        memPct >= 85
          ? `Hohe Speicherauslastung (${memPct}%) — ZFS ARC und Container-Limits prüfen.`
          : `Ausreichende Speicherreserve (${100 - memPct}% frei) für ZFS ARC und aktive Workloads.`,
      remediationHint: 'ZFS ARC-Max-Limit in /etc/modprobe.d/zfs.conf und Container-Memory-Limits prüfen.',
      cliCommand: 'free -h && cat /proc/spl/kstat/zfs/arcstats 2>/dev/null | grep -E "^size |^c_max " || true',
      targetSection: 'sensors',
      weight: 9,
    },
  ];

  const totalWeight = checks.reduce((acc, c) => acc + c.weight, 0);
  const earnedWeight = checks.reduce((acc, c) => {
    if (c.status === 'compliant') return acc + c.weight;
    if (c.status === 'drift') return acc + Math.round(c.weight * 0.5);
    return acc;
  }, 0);

  const scorePct = totalWeight > 0 ? Math.round((earnedWeight / totalWeight) * 100) : 100;
  const compliantCount = checks.filter((c) => c.status === 'compliant').length;
  const driftCount = checks.filter((c) => c.status === 'drift').length;
  const criticalCount = checks.filter((c) => c.status === 'critical').length;

  const grade: 'A' | 'B' | 'C' | 'D' =
    criticalCount === 0 && scorePct >= 90
      ? 'A'
      : criticalCount === 0 && scorePct >= 80
      ? 'B'
      : scorePct >= 65
      ? 'C'
      : 'D';

  const nonCompliant = checks.filter((c) => c.status !== 'compliant');
  const scriptLines = [
    '#!/usr/bin/env bash',
    '# ArctisOS NAS v3.10.0 (Norda Tetrao) — Compliance- & Drift-Remediation-Checkliste',
    `# Baseline: ${baseline.title} (${baseline.framework})`,
    `# Host: ${state.hostname} · Score: ${scorePct}% (Note ${grade})`,
    'set -euo pipefail',
    '',
    ...(nonCompliant.length === 0
      ? ['echo "[OK] Keine offenen Konfigurations-Drifts erkannt."']
      : nonCompliant.flatMap((c, idx) => [
          `echo "=== [${idx + 1}/${nonCompliant.length}] ${c.status.toUpperCase()}: ${c.title} ==="`,
          `# Soll: ${c.baselineExpected} | Ist: ${c.liveObserved}`,
          c.cliCommand,
          '',
        ])),
  ];

  return {
    baseline,
    generatedAtIso: new Date().toISOString(),
    scorePct,
    grade,
    meetsBaseline: criticalCount === 0 && scorePct >= baseline.targetScorePct,
    compliantCount,
    driftCount,
    criticalCount,
    checks,
    remediationScript: scriptLines.join('\n'),
  };
}

export function buildComplianceDriftReport(
  assessment: ComplianceDriftAssessment,
  state: NasState,
  auditorNote = ''
): ComplianceDriftReport {
  const safeHost = (state.hostname || 'arctis-nas').replace(/[^a-zA-Z0-9._-]/g, '_');
  const datePart = assessment.generatedAtIso.slice(0, 10);
  const filename = `arctisos-compliance-drift-${assessment.baseline.id}-${safeHost}-${datePart}.txt`;

  const bodyLines = [
    '========================================================================',
    '  ArctisOS NAS v3.10.0 (Norda Tetrao) — Compliance- & Drift-Auditbericht',
    '========================================================================',
    `Zeitstempel (UTC): ${assessment.generatedAtIso}`,
    `Hostname:          ${state.hostname}`,
    `Baseline-Profil:   ${assessment.baseline.title}`,
    `Referenzrahmen:    ${assessment.baseline.framework}`,
    `Ziel-Score:        ${assessment.baseline.targetScorePct}%`,
    `Erreichter Score:  ${assessment.scorePct}% (Note ${assessment.grade})`,
    `Baseline erfüllt:  ${assessment.meetsBaseline ? 'JA (KONFORM)' : 'NEIN (DRIFT / HANDLUNGSBEDARF)'}`,
    `Zusammenfassung:   ${assessment.compliantCount} Konform · ${assessment.driftCount} Drift · ${assessment.criticalCount} Kritisch`,
    ...(auditorNote.trim() ? [`Prüfer-Notiz:      ${auditorNote.trim()}`] : []),
    '',
    '------------------------------------------------------------------------',
    '  PRÜFERGEBNISSE IM DETAIL (10 LIVE-CONTROLS)',
    '------------------------------------------------------------------------',
    ...assessment.checks.flatMap((c, i) => [
      `${String(i + 1).padStart(2, '0')}. [${c.status.toUpperCase()}] ${c.title} (${c.category})`,
      `    Soll:        ${c.baselineExpected}`,
      `    Ist:         ${c.liveObserved}`,
      `    Befund:      ${c.detail}`,
      `    Empfehlung:  ${c.remediationHint}`,
      `    Arch-CLI:    ${c.cliCommand}`,
      '',
    ]),
    '------------------------------------------------------------------------',
    '  ARCH-LINUX REMEDIATION-SKRIPT',
    '------------------------------------------------------------------------',
    assessment.remediationScript,
  ];

  const unsignedBody = bodyLines.join('\n');
  const sha256 = sha256HexSync(unsignedBody);
  const text = `${unsignedBody}\n\n========================================================================\nSHA-256 INTEGRITÄTS-PRÜFSUMME: ${sha256}\n========================================================================\n`;

  return {
    filename,
    sha256,
    text,
    remediationScript: assessment.remediationScript,
    scorePct: assessment.scorePct,
    grade: assessment.grade,
    driftCount: assessment.driftCount,
    criticalCount: assessment.criticalCount,
  };
}
