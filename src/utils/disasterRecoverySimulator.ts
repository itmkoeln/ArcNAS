import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import type { NasState, NavSectionId } from '../types/nas';

export type DrScenarioId =
  | 'boot-nvme-loss'
  | 'ransomware-pool-encrypt'
  | 'site-fire-total-loss'
  | 'hba-platform-migration';

export type DrStepRisk = 'ready' | 'attention' | 'critical';

export interface DrScenarioMeta {
  id: DrScenarioId;
  title: string;
  shortTitle: string;
  severity: 'Hoch' | 'Kritisch' | 'Katastrophal';
  summary: string;
  targetRpoLabel: string;
  targetRtoMinutes: number;
}

export interface DrRecoveryStep {
  id: string;
  order: number;
  phase: string;
  title: string;
  estimatedMinutes: number;
  status: DrStepRisk;
  detail: string;
  cliCommand: string;
  verifyHint: string;
  targetSection: NavSectionId;
  targetSubTab?: string;
}

export interface DrSimulationAssessment {
  scenario: DrScenarioMeta;
  generatedAtIso: string;
  readinessPct: number;
  grade: 'A' | 'B' | 'C' | 'D';
  estimatedRtoMinutes: number;
  estimatedRpoLabel: string;
  readyCount: number;
  attentionCount: number;
  criticalCount: number;
  blockers: string[];
  steps: DrRecoveryStep[];
  recoveryScript: string;
}

export interface DrPlanReport {
  filename: string;
  sha256: string;
  text: string;
  readinessPct: number;
  grade: 'A' | 'B' | 'C' | 'D';
  completedChecks: number;
  totalChecks: number;
}

export const DR_SCENARIOS: DrScenarioMeta[] = [
  {
    id: 'boot-nvme-loss',
    title: 'Totalausfall Boot-NVMe & GRUB/EFI',
    shortTitle: 'Boot-NVMe-Ausfall',
    severity: 'Hoch',
    summary:
      'Das Systemlaufwerk mit Arch Linux, /boot und GRUB fällt komplett aus — alle Datenpools bleiben intakt und müssen per Rescue-ISO neu eingehängt werden.',
    targetRpoLabel: '< 15 Min (Config-Snapshot)',
    targetRtoMinutes: 35,
  },
  {
    id: 'ransomware-pool-encrypt',
    title: 'Ransomware-Befall auf Hauptfreigaben',
    shortTitle: 'Ransomware-Befall',
    severity: 'Kritisch',
    summary:
      'Ein kompromittierter SMB-Client verschlüsselt aktive Freigaben — sofortige Netztrennung, SMB-Freeze, ZFS-Snapshot-Rollback und Integritätsprüfung.',
    targetRpoLabel: '< 1 Std (ZFS/Btrfs-Snapshot)',
    targetRtoMinutes: 45,
  },
  {
    id: 'site-fire-total-loss',
    title: 'Standort-Totalverlust (Brand / Diebstahl)',
    shortTitle: 'Standort-Totalverlust',
    severity: 'Katastrophal',
    summary:
      'Vollständiger Bare-Metal-Neuaufbau auf Ersatz-Hardware anhand von ArctisOS Rescue-ISO, Offsite-Cloud-/USB-Tresor und verschlüsselten Schlüsseln.',
    targetRpoLabel: '< 24 Std (Offsite 3-2-1)',
    targetRtoMinutes: 120,
  },
  {
    id: 'hba-platform-migration',
    title: 'Defekter HBA / Mainboard-Plattformwechsel',
    shortTitle: 'Hardware-Plattformwechsel',
    severity: 'Hoch',
    summary:
      'Umzug aller ZFS-/Btrfs-Datenlaufwerke auf ein neues Mainboard mit anderen NIC-Namen, neuer PCI-Topologie und angepasstem mkinitcpio.',
    targetRpoLabel: '0 Min (Datenpools intakt)',
    targetRtoMinutes: 50,
  },
];

// Deterministic pure-JS SHA-256 (synchronous for offline browser, LAN HTTP & SSR tests)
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
    .map((x) => x.toString(16).padStart(8, '0'))
    .join('');
}

export function evaluateDisasterRecovery(
  state: NasState,
  scenarioId: DrScenarioId
): DrSimulationAssessment {
  const scenario = DR_SCENARIOS.find((s) => s.id === scenarioId) ?? DR_SCENARIOS[0];
  const healthyPools = state.pools.filter((p) => p.status === 'ONLINE');
  const primaryPool = healthyPools[0]?.name || state.pools[0]?.name || 'tank';
  const enabledBackups = state.cloudBackups.filter((b) => b.enabled);
  const encryptedBackups = enabledBackups.filter((b) => b.encrypted);
  const offsiteRepl = state.zfsReplications.filter((r) => r.enabled);
  const wormCount = state.wormLocks.length;
  const ransomwareReady = state.ransomwareGuard.enabled;
  const drillVerified = Boolean(state.restoreDrills?.enabled);
  const upsHealthy = state.upsNut.batteryChargePct >= 75;
  const offlineIsoReady = Boolean(state.isoConfig?.offlineRepoEnabled || state.isoConfig?.isoName);

  const steps: DrRecoveryStep[] = [
    {
      id: 'dr-step-1-rescue-iso',
      order: 1,
      phase: 'Phase 1 · Boot & Rettungsumgebung',
      title:
        scenarioId === 'ransomware-pool-encrypt'
          ? 'SMB/NFS sofort einfrieren & Netzwerk isolieren'
          : 'ArctisOS Archiso Rescue-Stick starten & Hardware inventarisieren',
      estimatedMinutes: scenarioId === 'site-fire-total-loss' ? 20 : 8,
      status:
        scenarioId === 'ransomware-pool-encrypt'
          ? ransomwareReady
            ? 'ready'
            : 'critical'
          : offlineIsoReady
          ? 'ready'
          : 'attention',
      detail:
        scenarioId === 'ransomware-pool-encrypt'
          ? ransomwareReady
            ? 'Ransomware-Canary-Schutz ist aktiv — SMB-Dienste lassen sich verzögerungsfrei sperren.'
            : 'Ransomware-Schutz ist inaktiv — manuelle sofortige Dienst-Sperre erforderlich.'
          : `ISO-Profil „${state.isoConfig.isoName || state.hostname}“ konfiguriert · Kernel- und ZFS-Treiber abrufbar.`,
      cliCommand:
        scenarioId === 'ransomware-pool-encrypt'
          ? 'systemctl stop smb nmb nfs-server && nft add rule inet filter input tcp dport 445 drop'
          : 'lsblk -o NAME,SIZE,MODEL,SERIAL,FSTYPE,MOUNTPOINTS && lspci -nn | grep -iE "nvme|sata|sas|eth"',
      verifyHint: 'Prüfen, dass alle Daten-Laufwerke sichtbar sind bzw. keine Schreibprozesse mehr aktiv laufen.',
      targetSection: scenarioId === 'ransomware-pool-encrypt' ? 'security' : 'isobuilder',
    },
    {
      id: 'dr-step-2-keys-config',
      order: 2,
      phase: 'Phase 2 · Schlüssel & Konfiguration',
      title: 'Konfigurations-Tresor (/etc/arctisos) & ZFS-Schlüssel bereitstellen',
      estimatedMinutes: scenarioId === 'site-fire-total-loss' ? 18 : 7,
      status: encryptedBackups.length > 0 ? 'ready' : 'attention',
      detail:
        encryptedBackups.length > 0
          ? `${encryptedBackups.length} verschlüsselte Backup-Ziele inventarisiert — Konfigurations- & Schlüssel-Restore bereit.`
          : 'Kein verschlüsseltes Offsite-Ziel erkannt — Schlüssel-Backup manuell verifizieren.',
      cliCommand:
        'tar --zstd -xvf /mnt/recovery/arctisos-etc-backup.tar.zst -C / && chmod 600 /etc/arctisos/*.cred 2>/dev/null || true',
      verifyHint: 'Dateiberechtigungen 0600 auf Schlüsseldateien und Hostname in /etc/hostname prüfen.',
      targetSection: 'security',
      targetSubTab: 'encryption',
    },
    {
      id: 'dr-step-3-pool-import',
      order: 3,
      phase: 'Phase 3 · Speicher-Wiederherstellung',
      title:
        scenarioId === 'site-fire-total-loss'
          ? `Neuen ZFS-Pool „${primaryPool}“ anlegen & Offsite-Restore starten`
          : scenarioId === 'ransomware-pool-encrypt'
          ? `ZFS-Snapshot-Rollback auf sauberen WORM-Stand („${primaryPool}“)`
          : `ZFS/Btrfs-Datenpool „${primaryPool}“ sauber importieren`,
      estimatedMinutes: scenarioId === 'site-fire-total-loss' ? 45 : 12,
      status:
        scenarioId === 'site-fire-total-loss'
          ? enabledBackups.length + offsiteRepl.length >= 2
            ? 'ready'
            : enabledBackups.length > 0
            ? 'attention'
            : 'critical'
          : scenarioId === 'ransomware-pool-encrypt'
          ? wormCount > 0
            ? 'ready'
            : 'attention'
          : healthyPools.length === state.pools.length
          ? 'ready'
          : 'critical',
      detail:
        scenarioId === 'site-fire-total-loss'
          ? `${enabledBackups.length} Cloud/Tresor-Backups & ${offsiteRepl.length} ZFS-Replikationen als Datenquelle verfügbar.`
          : scenarioId === 'ransomware-pool-encrypt'
          ? `${wormCount} unveränderliche WORM-Sperren sichern saubere Rückkehrpunkte.`
          : `${healthyPools.length}/${state.pools.length} Pools im Zustand ONLINE — sofortiger Pool-Import möglich.`,
      cliCommand:
        scenarioId === 'site-fire-total-loss'
          ? `zpool import -f ${primaryPool} 2>/dev/null || true && restic -r sftp:backup@offsite:/srv/arctis restore latest --target /srv/${primaryPool}`
          : scenarioId === 'ransomware-pool-encrypt'
          ? `zfs list -t snapshot -o name,creation ${primaryPool} | tail -n 10 && zfs rollback -r ${primaryPool}@autosnap_clean`
          : `zpool import -d /dev/disk/by-id -f ${primaryPool} && zpool status -v ${primaryPool}`,
      verifyHint: 'Pool-Zustand ONLINE und 0 READ/WRITE/CKSUM-Fehler sicherstellen.',
      targetSection: scenarioId === 'site-fire-total-loss' ? 'backups' : 'storage',
      targetSubTab: scenarioId === 'site-fire-total-loss' ? 'vault' : 'pools',
    },
    {
      id: 'dr-step-4-boot-network',
      order: 4,
      phase: 'Phase 4 · Bootloader, Kernel & Netzwerk',
      title:
        scenarioId === 'hba-platform-migration'
          ? 'systemd-networkd NIC-Mapping & mkinitcpio für neues Mainboard erzeugen'
          : 'Arch-Bootloader (GRUB Slot 42), Initramfs & Netzwerk-Stack prüfen',
      estimatedMinutes: scenarioId === 'hba-platform-migration' ? 15 : 8,
      status: upsHealthy ? 'ready' : 'attention',
      detail: upsHealthy
        ? `USV-Puffer ${state.upsNut.batteryChargePct}% — sicheres Initramfs- & GRUB-Rebuild ohne Stromabbruch-Risiko.`
        : `USV-Ladestand ${state.upsNut.batteryChargePct}% — vor Bootloader-Neubau Netzstabilität prüfen.`,
      cliCommand:
        scenarioId === 'hba-platform-migration'
          ? 'ip -br link && mkinitcpio -P && systemctl restart systemd-networkd'
          : 'mkinitcpio -P && grub-mkconfig -o /boot/grub/grub.cfg && systemctl enable --now arctis-nas.service',
      verifyHint: 'Alle Netzwerk-Interfaces UP und WebUI-Port 3000 lokal erreichbar.',
      targetSection: scenarioId === 'hba-platform-migration' ? 'network' : 'updates',
    },
    {
      id: 'dr-step-5-services-stacks',
      order: 5,
      phase: 'Phase 5 · Dienste, Freigaben & Container',
      title: `Docker-Stacks (${state.dockerStacks.length}), SMB/NFS-Freigaben & WireGuard anfahren`,
      estimatedMinutes: 10,
      status: state.dockerContainers.length > 0 || state.smbShares.length > 0 ? 'ready' : 'attention',
      detail: `${state.smbShares.length} SMB-Freigaben, ${state.nfsExports.length} NFS-Exporte und ${state.dockerContainers.length} Container werden geordnet gestartet.`,
      cliCommand:
        'testparm -s >/dev/null && systemctl restart smb nfs-server docker && docker ps --format "table {{.Names}}\\t{{.Status}}"',
      verifyHint: 'Client-Mount auf mindestens einer Produktiv-Freigabe schreibend/lesend verifizieren.',
      targetSection: 'docker',
    },
    {
      id: 'dr-step-6-sha256-drill',
      order: 6,
      phase: 'Phase 6 · Integritäts-Stichprobe & Abnahme',
      title: 'SHA-256 Stichproben-Verifikation & Post-Recovery Compliance-Check',
      estimatedMinutes: 8,
      status: drillVerified ? 'ready' : 'attention',
      detail: drillVerified
        ? 'Automatisierte Restore-Drills sind aktiv — Referenz-Prüfsummen liegen zur Abnahme bereit.'
        : 'Restore-Drills sind noch nicht aktiviert — manuelle SHA-256-Stichprobe wichtiger Dateien ausführen.',
      cliCommand:
        `zpool scrub ${primaryPool} && systemctl --failed --no-pager && curl -fsS http://127.0.0.1:3000/api/health`,
      verifyHint: 'Null fehlgeschlagene systemd-Units und bestandene SHA-256-Stichprobe protokollieren.',
      targetSection: 'backups',
      targetSubTab: 'drills',
    },
  ];

  const readyCount = steps.filter((s) => s.status === 'ready').length;
  const attentionCount = steps.filter((s) => s.status === 'attention').length;
  const criticalCount = steps.filter((s) => s.status === 'critical').length;

  const readinessPct = Math.max(
    0,
    Math.min(100, Math.round(((readyCount * 1 + attentionCount * 0.55) / steps.length) * 100))
  );
  const grade: 'A' | 'B' | 'C' | 'D' =
    criticalCount === 0 && readinessPct >= 90
      ? 'A'
      : criticalCount === 0 && readinessPct >= 75
      ? 'B'
      : readinessPct >= 55
      ? 'C'
      : 'D';

  const estimatedRtoMinutes = steps.reduce(
    (sum, s) => sum + s.estimatedMinutes + (s.status === 'critical' ? 15 : s.status === 'attention' ? 5 : 0),
    0
  );

  const blockers = steps
    .filter((s) => s.status !== 'ready')
    .map((s) => `[${s.status === 'critical' ? 'KRITISCH' : 'PRÜFEN'}] ${s.title}: ${s.detail}`);

  const scriptLines = [
    '#!/usr/bin/env bash',
    'set -euo pipefail',
    `# ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — Disaster-Recovery Runbook`,
    `# Szenario: ${scenario.title} | Host: ${state.hostname}`,
    `# Bereitschaft: ${readinessPct}% (Note ${grade}) | Geschätzte RTO: ${estimatedRtoMinutes} Min.`,
    '',
    ...steps.flatMap((s) => [
      `echo "=== [Schritt ${s.order}/${steps.length}] ${s.title} (~${s.estimatedMinutes} Min.) ==="`,
      `# Prüfpunkt: ${s.verifyHint}`,
      s.cliCommand,
      '',
    ]),
  ];

  return {
    scenario,
    generatedAtIso: new Date().toISOString(),
    readinessPct,
    grade,
    estimatedRtoMinutes,
    estimatedRpoLabel: scenario.targetRpoLabel,
    readyCount,
    attentionCount,
    criticalCount,
    blockers,
    steps,
    recoveryScript: scriptLines.join('\n'),
  };
}

export function buildDisasterRecoveryPlanReport(
  assessment: DrSimulationAssessment,
  checkedStepIds: string[],
  state: NasState,
  operatorNote = ''
): DrPlanReport {
  const safeHost = (state.hostname || 'arctis-nas').replace(/[^a-zA-Z0-9._-]/g, '_');
  const datePart = assessment.generatedAtIso.slice(0, 10);
  const filename = `arctisos-dr-plan-${assessment.scenario.id}-${safeHost}-${datePart}.txt`;
  const checkedSet = new Set(checkedStepIds);
  const completedChecks = assessment.steps.filter((s) => checkedSet.has(s.id)).length;

  const bodyLines = [
    '========================================================================',
    `  ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — Disaster-Recovery-Notfallplan`,
    '========================================================================',
    `Zeitstempel (UTC):  ${assessment.generatedAtIso}`,
    `Hostname:           ${state.hostname}`,
    `DR-Szenario:        ${assessment.scenario.title} (${assessment.scenario.severity})`,
    `Bereitschafts-Grad: ${assessment.readinessPct}% (Note ${assessment.grade})`,
    `Geschätzte RTO:     ${assessment.estimatedRtoMinutes} Minuten (Ziel: ${assessment.scenario.targetRtoMinutes} Min.)`,
    `RPO-Zielwert:       ${assessment.estimatedRpoLabel}`,
    `Abgehakte Schritte: ${completedChecks}/${assessment.steps.length}`,
    ...(operatorNote.trim() ? [`Notfall-Vermerk:    ${operatorNote.trim()}`] : []),
    '',
    '------------------------------------------------------------------------',
    '  BARE-METAL & RECOVERY-ABLAUFPLAN (6 PHASEN)',
    '------------------------------------------------------------------------',
    ...assessment.steps.flatMap((s) => [
      `${String(s.order).padStart(2, '0')}. [${checkedSet.has(s.id) ? 'ABGEHAKT' : 'OFFEN   '}] [${s.status.toUpperCase()}] ${s.title} (~${s.estimatedMinutes} Min.)`,
      `    Phase:      ${s.phase}`,
      `    Status:     ${s.detail}`,
      `    Verifikation: ${s.verifyHint}`,
      `    Arch-CLI:   ${s.cliCommand}`,
      '',
    ]),
    '------------------------------------------------------------------------',
    '  ARCH-LINUX WIEDERHERSTELLUNGS-SKRIPT',
    '------------------------------------------------------------------------',
    assessment.recoveryScript,
  ];

  const unsignedBody = bodyLines.join('\n');
  const sha256 = sha256HexSync(unsignedBody);
  const text = `${unsignedBody}\n\n========================================================================\nSHA-256 INTEGRITÄTS-PRÜFSUMME: ${sha256}\n========================================================================\n`;

  return {
    filename,
    sha256,
    text,
    readinessPct: assessment.readinessPct,
    grade: assessment.grade,
    completedChecks,
    totalChecks: assessment.steps.length,
  };
}
