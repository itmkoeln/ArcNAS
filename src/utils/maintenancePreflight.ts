import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import { NasState, NavSectionId } from '../types/nas';

export type MaintenanceScenarioId =
  | 'pacman-kernel-upgrade'
  | 'pool-rebuild-hardware'
  | 'security-zero-trust-change'
  | 'host-reboot-power';

export type PreflightCheckStatus = 'pass' | 'warn' | 'block';
export type PreflightVerdict = 'GO' | 'CAUTION' | 'HOLD';

export interface PreflightCheckItem {
  id: string;
  category: string;
  title: string;
  detail: string;
  status: PreflightCheckStatus;
  metric: string;
  command: string;
  remediation: string;
  targetSection: NavSectionId;
  targetSubTab?: string;
}

export interface PreflightSignoffStep {
  id: string;
  label: string;
  detail: string;
}

export interface MaintenanceScenarioMeta {
  id: MaintenanceScenarioId;
  title: string;
  shortLabel: string;
  subtitle: string;
  estimatedDowntime: string;
  riskTier: 'Mittel' | 'Hoch' | 'Kritisch';
}

export interface PreflightAssessment {
  scenario: MaintenanceScenarioId;
  meta: MaintenanceScenarioMeta;
  verdict: PreflightVerdict;
  verdictLabel: string;
  verdictSummary: string;
  passCount: number;
  warnCount: number;
  blockCount: number;
  readinessPct: number;
  checks: PreflightCheckItem[];
  signoffSteps: PreflightSignoffStep[];
}

export interface PreflightGateReportResult {
  filename: string;
  text: string;
  sha256: string;
  verdict: PreflightVerdict;
  passCount: number;
  warnCount: number;
  blockCount: number;
  completedSignoffs: number;
  totalSignoffs: number;
}

export const MAINTENANCE_SCENARIOS: MaintenanceScenarioMeta[] = [
  {
    id: 'pacman-kernel-upgrade',
    title: 'Arch Linux, Kernel & OpenZFS System-Upgrade',
    shortLabel: 'System-Upgrade',
    subtitle: 'Prüft Boot-Environments, ZFS-Pool-Zustand, USV-Reserve und Backup-Aktualität vor pacman -Syu.',
    estimatedDowntime: '3–8 Min (bei Kernel-Wechsel)',
    riskTier: 'Hoch',
  },
  {
    id: 'pool-rebuild-hardware',
    title: 'Speicher-Pool Umbau, Laufwerkstausch & Scrub',
    shortLabel: 'Pool & Laufwerke',
    subtitle: 'Verifiziert Pool-Redundanz, SMART/NVMe-Werte, aktive SMB-Freigaben und Wiederherstellungs-Snapshots.',
    estimatedDowntime: '0–15 Min (Hot-Swap / Export)',
    riskTier: 'Kritisch',
  },
  {
    id: 'security-zero-trust-change',
    title: 'Zero-Trust Identität, PAM/LDAP, 2FA & Firewall-Wechsel',
    shortLabel: 'Zero-Trust & Audit',
    subtitle: 'Schützt vor Admin-Aussperrung: prüft 2FA-Notfallcodes, Ransomware-/WORM-Schutz und Fallback-Zugang.',
    estimatedDowntime: '0–2 Min (Reload)',
    riskTier: 'Hoch',
  },
  {
    id: 'host-reboot-power',
    title: 'Geplanter Host-Neustart, BIOS/Firmware & USV-Wartung',
    shortLabel: 'Neustart & USV',
    subtitle: 'Validiert laufende VMs/Container, ZFS-Transaktionen, USV-Akkustand und sichere Shutdown-Kette.',
    estimatedDowntime: '5–12 Min',
    riskTier: 'Mittel',
  },
];

// Deterministic pure-JS SHA-256 (synchronous — works in Browser, SSR & Node.js tests)
function sha256HexSync(message: string): string {
  const bytes = new TextEncoder().encode(message);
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

  const w = new Uint32Array(64);
  for (let offset = 0; offset < padLen; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i += 1) {
      const s0 = ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^ ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^ (w[i - 15] >>> 3);
      const s1 = ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^ ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i += 1) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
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
    .map((val) => val.toString(16).padStart(8, '0'))
    .join('');
}

function getSignoffSteps(scenario: MaintenanceScenarioId): PreflightSignoffStep[] {
  switch (scenario) {
    case 'pacman-kernel-upgrade':
      return [
        {
          id: 'so-be',
          label: 'Boot-Environment & Root-Snapshot vorab angelegt',
          detail: 'Ermöglicht 1-Klick-Rollback über ZFSBootMenu / GRUB bei Kernel-Regression.',
        },
        {
          id: 'so-dkms',
          label: 'ZFS-DKMS & Kernel-Header Kompatibilität geprüft',
          detail: 'Sicherstellen, dass linux-lts-headers und openzfs-dkms ohne Fehler bauen.',
        },
        {
          id: 'so-clients',
          label: 'Betroffene Teams über mögliches Neustart-Fenster informiert',
          detail: 'Offene SMB/NFS-Dateisperren und laufende Transkodierungen abgeschlossen.',
        },
        {
          id: 'so-config',
          label: 'Aktueller Konfigurations-Export (AES-256-GCM) extern abgelegt',
          detail: 'Notfall-Kopie der NAS-Einstellungen außerhalb des Ziel-Hosts gesichert.',
        },
      ];
    case 'pool-rebuild-hardware':
      return [
        {
          id: 'so-serial',
          label: 'Seriennummer & Einschub-LED des Ziellaufwerks verifiziert',
          detail: 'Verwechslungsschutz durch lsblk -o NAME,SERIAL und ledctl-Identifikation.',
        },
        {
          id: 'so-backup',
          label: 'Letztes 3-2-1 Offsite-/Offline-Backup erfolgreich verifiziert',
          detail: 'Zusätzliche Sicherheitsebene vor Resilver- oder VDEV-Last.',
        },
        {
          id: 'so-scrub',
          label: 'Kein konkurrierender Scrub oder Balance aktiv',
          detail: 'Vermeidet doppelte I/O-Sättigung und verlängerte Resilver-Zeiten.',
        },
        {
          id: 'so-spare',
          label: 'Ersatzlaufwerk vorab mit SMART Short-Test geprüft',
          detail: 'Schließt DOA-Datenträger vor dem Einfügen in den Produktiv-Pool aus.',
        },
      ];
    case 'security-zero-trust-change':
      return [
        {
          id: 'so-root-tty',
          label: 'Zweiter Admin- oder Out-of-Band-Zugang (IPMI/SSH-Session) offen',
          detail: 'Offene Sitzung bleibt bis zum erfolgreichen Test-Login als Rückfallpfad aktiv.',
        },
        {
          id: 'so-2fa-codes',
          label: '2FA-Notfall-Wiederherstellungscodes offline hinterlegt',
          detail: 'Mindestens 4 ungenutzte Recovery-Codes im Passwort-Tresor bestätigt.',
        },
        {
          id: 'so-worm',
          label: 'WORM-Locks & Ransomware-Quarantäne-Ausnahmen geprüft',
          detail: 'Kritische GoBD-Tresore und Audit-Logs bleiben unverändert schreibgeschützt.',
        },
        {
          id: 'so-rollback',
          label: 'nftables / PAM Rollback-Timer (60s) oder Snapshot bereit',
          detail: 'Automatische Wiederherstellung bei fehlerhafter Regeländerung aktiv.',
        },
      ];
    case 'host-reboot-power':
    default:
      return [
        {
          id: 'so-vm-stop',
          label: 'Gast-VMs und produktive Datenbank-Container geordnet gestoppt',
          detail: 'Schützt qcow2-Images und PostgreSQL-/MariaDB-Transaktionen vor Inkonsistenzen.',
        },
        {
          id: 'so-sync',
          label: 'Dateisystem-Caches & ZFS-Transaktionen synchronisiert (sync && zpool sync)',
          detail: 'Alle ausstehenden Dirty-Pages deterministisch auf Datenträger geschrieben.',
        },
        {
          id: 'so-ups',
          label: 'USV im Netzbetrieb (OL) & IPMI/BMC-Konsole erreichbar',
          detail: 'Fernzugriff auf BIOS/UEFI-Phase und Boot-Loader abgesichert.',
        },
        {
          id: 'so-postcheck',
          label: 'Post-Reboot Smoke-Check (Pools, SMB, VPN, Timer) eingeplant',
          detail: 'Direkte Funktionskontrolle innerhalb von 5 Minuten nach Wiederanlauf.',
        },
      ];
  }
}

export function evaluateMaintenancePreflight(
  state: NasState,
  scenario: MaintenanceScenarioId = 'pacman-kernel-upgrade'
): PreflightAssessment {
  const meta =
    MAINTENANCE_SCENARIOS.find((s) => s.id === scenario) || MAINTENANCE_SCENARIOS[0];

  const degradedPools = state.pools.filter((p) => p.status === 'DEGRADED');
  const scrubbingPools = state.pools.filter((p) => p.status === 'SCRUBBING');
  const errorDisks = state.disks.filter((d) => d.healthStatus === 'FEHLER');
  const warnDisks = state.disks.filter((d) => d.healthStatus === 'WARNUNG');
  const maxTemp = state.disks.reduce((max, d) => Math.max(max, d.temperatureC), 0);
  const protectedBes = state.bootEnvironments.filter((be) => be.protected);
  const upsCharge = state.upsNut.batteryChargePct;
  const upsOnBattery = state.upsNut.status !== 'OL (Netzbetrieb)';
  const enabledBackups = state.cloudBackups.filter((b) => b.enabled);
  const runningContainers = state.dockerContainers.filter((c) => c.status === 'running');
  const runningVms = state.kvmVms.filter((v) => v.status === 'running');
  const activeShares = state.smbShares.filter((s) => s.enabled);
  const adminUsers = state.users.filter((u) => u.webGuiRole === 'Administrator' && u.active);
  const memPct = state.liveTelemetry?.memoryUsedPct ?? 54;
  const cpuPct = state.liveTelemetry?.cpuUsagePct ?? 18;
  const wormActive = state.wormLocks.length > 0;
  const ransomwareActive = state.ransomwareGuard.enabled;

  // Check 1: Storage Pools & Scrub
  const poolStatus: PreflightCheckStatus =
    degradedPools.length > 0
      ? 'block'
      : scrubbingPools.length > 0
      ? scenario === 'pool-rebuild-hardware'
        ? 'block'
        : 'warn'
      : 'pass';

  // Check 2: SMART & NVMe Health
  const diskStatus: PreflightCheckStatus =
    errorDisks.length > 0
      ? 'block'
      : warnDisks.length > 0 || maxTemp >= 60
      ? 'warn'
      : 'pass';

  // Check 3: Boot Environments & Snapshots
  const bootStatus: PreflightCheckStatus =
    state.bootEnvironments.length === 0 && state.snapshots.length === 0
      ? 'block'
      : protectedBes.length === 0 || state.snapshots.length < 2
      ? 'warn'
      : 'pass';

  // Check 4: UPS Reserve
  const upsStatus: PreflightCheckStatus =
    upsOnBattery || upsCharge < 40
      ? 'block'
      : !state.upsNut.enabled || upsCharge < 80
      ? 'warn'
      : 'pass';

  // Check 5: Zero-Trust Identity, 2FA & File Shield
  const zeroTrustStatus: PreflightCheckStatus =
    adminUsers.length === 0
      ? 'block'
      : !state.twoFactor.enabled || state.twoFactor.backupCodesRemaining < 2 || !ransomwareActive
      ? scenario === 'security-zero-trust-change'
        ? 'warn'
        : 'warn'
      : 'pass';

  // Check 6: 3-2-1 Backup & WORM Readiness
  const backupStatus: PreflightCheckStatus =
    enabledBackups.length === 0 && !wormActive
      ? scenario === 'pool-rebuild-hardware'
        ? 'block'
        : 'warn'
      : enabledBackups.length === 0
      ? 'warn'
      : 'pass';

  // Check 7: Active Workloads (Shares, Docker, KVM)
  const totalWorkloads = runningContainers.length + runningVms.length;
  const workloadStatus: PreflightCheckStatus =
    scenario === 'host-reboot-power' && runningVms.length > 0
      ? 'warn'
      : totalWorkloads > 8
      ? 'warn'
      : 'pass';

  // Check 8: Resource Headroom (CPU / RAM)
  const resourceStatus: PreflightCheckStatus =
    memPct >= 92 || cpuPct >= 90
      ? 'block'
      : memPct >= 82 || cpuPct >= 75
      ? 'warn'
      : 'pass';

  const checks: PreflightCheckItem[] = [
    {
      id: 'gate-pools',
      category: 'Speicher & ZFS',
      title: 'Speicher-Pools & Scrub-Stabilität',
      detail:
        degradedPools.length > 0
          ? `${degradedPools.length} Pool(s) DEGRADED (${degradedPools.map((p) => p.name).join(', ')}) — Wartung bis Resilver blockiert.`
          : scrubbingPools.length > 0
          ? `${scrubbingPools.length} aktiver Scrub läuft — Abschluss vor Eingriff abwarten.`
          : `Alle ${state.pools.length} Speicher-Pools sind ONLINE und ohne aktive Konflikte.`,
      status: poolStatus,
      metric:
        degradedPools.length > 0
          ? `${degradedPools.length} DEGRADED`
          : scrubbingPools.length > 0
          ? `${scrubbingPools.length} SCRUB`
          : `${state.pools.length}/${state.pools.length} ONLINE`,
      command: 'zpool status -x && btrfs filesystem show',
      remediation: 'Degradierte Pools zuerst im Speicher-Manager reparieren bzw. laufenden Scrub abwarten.',
      targetSection: 'storage',
    },
    {
      id: 'gate-disks',
      category: 'Hardware & SMART',
      title: 'SMART- & NVMe-Datenträgerintegrität',
      detail:
        errorDisks.length > 0
          ? `${errorDisks.length} Laufwerk(e) melden SMART-FEHLER — sofortige Datensicherung vor Wartung nötig.`
          : warnDisks.length > 0
          ? `${warnDisks.length} Laufwerk(e) mit SMART-Warnung · max. Temperatur ${maxTemp} °C.`
          : `${state.disks.length} Laufwerke fehlerfrei (PASSED) · max. Temperatur ${maxTemp} °C.`,
      status: diskStatus,
      metric:
        errorDisks.length > 0
          ? `${errorDisks.length} FEHLER`
          : warnDisks.length > 0
          ? `${warnDisks.length} WARN · ${maxTemp} °C`
          : `${state.disks.length} OK · ${maxTemp} °C`,
      command: 'smartctl --scan && lsblk -o NAME,MODEL,SERIAL,SIZE,FSTYPE',
      remediation: 'Betroffene Laufwerke im SMART-Dashboard prüfen und vor Pool-Umbau ersetzen.',
      targetSection: 'smartctl',
    },
    {
      id: 'gate-bootenv',
      category: 'Rollback & Snapshots',
      title: 'Boot-Environments & Pre-Flight Snapshot-Anker',
      detail:
        bootStatus === 'pass'
          ? `${protectedBes.length} geschützte Boot-Umgebung(en) & ${state.snapshots.length} Snapshots als Rollback-Anker vorhanden.`
          : `Nur ${protectedBes.length} geschützte Boot-Umgebung(en) und ${state.snapshots.length} Snapshots erkannt — vor Eingriff Snapshot erzeugen.`,
      status: bootStatus,
      metric: `${protectedBes.length} BE · ${state.snapshots.length} Snaps`,
      command: 'zfs list -t snapshot | tail -n 10',
      remediation: 'Geschütztes Boot-Environment und Pre-Update-Snapshot vor dem Wartungsfenster anlegen.',
      targetSection: 'snapshots',
      targetSubTab: 'bootenvs',
    },
    {
      id: 'gate-ups',
      category: 'Energie & USV',
      title: 'USV-Stromreserve & Notstrom-Autonomie',
      detail:
        upsOnBattery
          ? `USV läuft auf Batterie (${state.upsNut.status}, ${upsCharge} %) — riskante Wartung sofort blockieren!`
          : `USV ${state.upsNut.status} · ${upsCharge} % Akku (${state.upsNut.runtimeMinutes} Min Autonomie, ${state.upsNut.loadPct} % Last).`,
      status: upsStatus,
      metric: `${upsCharge} % · ${state.upsNut.runtimeMinutes} Min`,
      command: 'upsc ups@localhost | grep -E "ups.status|battery.charge|battery.runtime"',
      remediation: 'Netzspannung wiederherstellen und USV-Ladung über 80 % abwarten.',
      targetSection: 'operations',
      targetSubTab: 'ups',
    },
    {
      id: 'gate-zerotrust',
      category: 'Zero-Trust & Audit',
      title: 'Zero-Trust-Zugang, 2FA-Notfallcodes & Dateischutz',
      detail:
        zeroTrustStatus === 'pass'
          ? `${adminUsers.length} aktiver Admin · 2FA aktiv (${state.twoFactor.backupCodesRemaining} Recovery-Codes) · Ransomware-Guard aktiv.`
          : `Admins: ${adminUsers.length} · 2FA: ${state.twoFactor.enabled ? 'aktiv' : 'inaktiv'} (${state.twoFactor.backupCodesRemaining} Codes) · Ransomware-Guard: ${ransomwareActive ? 'aktiv' : 'aus'}.`,
      status: zeroTrustStatus,
      metric: `${state.twoFactor.enabled ? '2FA AN' : '2FA AUS'} · ${state.twoFactor.backupCodesRemaining} Codes`,
      command: 'grep -E "PermitRootLogin|PasswordAuthentication|AuthenticationMethods" /etc/ssh/sshd_config /etc/ssh/sshd_config.d/*',
      remediation: '2FA-Notfallcodes sichern, zweiten Admin-Pfad verifizieren und Ransomware-Dateischutz aktivieren.',
      targetSection: 'identity',
    },
    {
      id: 'gate-backup',
      category: '3-2-1 Backup & WORM',
      title: 'Backup-Tresor & Unveränderbare WORM-Absicherung',
      detail:
        backupStatus === 'pass'
          ? `${enabledBackups.length} aktive Backup-Aufträge & ${state.wormLocks.length} WORM-Compliance-Locks schützen gegen Datenverlust.`
          : `${enabledBackups.length} aktive Backup-Aufträge & ${state.wormLocks.length} WORM-Locks — vor kritischem Umbau Sicherungslauf anstoßen.`,
      status: backupStatus,
      metric: `${enabledBackups.length} Jobs · ${state.wormLocks.length} WORM`,
      command: 'systemctl list-timers arctis-* restic* --all',
      remediation: 'Aktuellen Backup-Lauf und Restore-Drill im Backup-Center verifizieren.',
      targetSection: 'backups',
    },
    {
      id: 'gate-workloads',
      category: 'Freigaben & Dienste',
      title: 'Aktive SMB-Freigaben, Container & KVM-VMs',
      detail: `${activeShares.length} SMB-Freigaben, ${runningContainers.length} Docker-Container und ${runningVms.length} laufende KVM-VMs im Betrieb.`,
      status: workloadStatus,
      metric: `${activeShares.length} SMB · ${runningContainers.length} App · ${runningVms.length} VM`,
      command: 'smbstatus --brief && docker ps -q | wc -l && virsh list --name',
      remediation: 'Offene Clients warnen und kritische VMs/Datenbanken vor Neustart geordnet herunterfahren.',
      targetSection: 'shares',
    },
    {
      id: 'gate-resources',
      category: 'System-Telemetrie',
      title: 'RAM-, ZFS-ARC- & CPU-Lastreserve',
      detail:
        resourceStatus === 'pass'
          ? `Ausreichend Headroom für Wartung/DKMS-Builds: CPU ${cpuPct} %, RAM ${memPct} %.`
          : `Erhöhte Systemlast erkannt (CPU ${cpuPct} %, RAM ${memPct} %) — DKMS- oder Resilver-Last beobachten.`,
      status: resourceStatus,
      metric: `CPU ${cpuPct} % · RAM ${memPct} %`,
      command: 'free -h && uptime && arcstat 1 2 2>/dev/null || true',
      remediation: 'Speicherintensive Container temporär pausieren, um OOM-Kills während DKMS-Builds zu verhindern.',
      targetSection: 'sensors',
    },
  ];

  const passCount = checks.filter((c) => c.status === 'pass').length;
  const warnCount = checks.filter((c) => c.status === 'warn').length;
  const blockCount = checks.filter((c) => c.status === 'block').length;
  const readinessPct = Math.round(((passCount + warnCount * 0.5) / checks.length) * 100);

  let verdict: PreflightVerdict = 'GO';
  let verdictLabel = 'FREIGABE ERTEILT (GO)';
  let verdictSummary = 'Keine Blocker erkannt — das Wartungsfenster kann sicher gestartet werden.';

  if (blockCount > 0) {
    verdict = 'HOLD';
    verdictLabel = `WARTUNG GESPERRT (HOLD · ${blockCount} Blocker)`;
    verdictSummary =
      'Mindestens ein kritischer Risikoblocker ist aktiv. Bitte Blocker vor Eingriff vollständig beheben.';
  } else if (warnCount >= 2) {
    verdict = 'CAUTION';
    verdictLabel = `BEDINGTE FREIGABE (CAUTION · ${warnCount} Hinweise)`;
    verdictSummary =
      'Keine harten Blocker, aber mehrere Risikohinweise — manuelle Betreiber-Abnahme vor Start erforderlich.';
  }

  return {
    scenario,
    meta,
    verdict,
    verdictLabel,
    verdictSummary,
    passCount,
    warnCount,
    blockCount,
    readinessPct,
    checks,
    signoffSteps: getSignoffSteps(scenario),
  };
}

export function buildPreflightGateReport(
  assessment: PreflightAssessment,
  checkedSignoffIds: string[],
  state: NasState,
  maintenanceWindowLabel = 'Sofortiges Wartungsfenster (30 Min)',
  operatorNote = ''
): PreflightGateReportResult {
  const nowIso = new Date().toISOString();
  const checkedSet = new Set(checkedSignoffIds);
  const completedSignoffs = assessment.signoffSteps.filter((s) => checkedSet.has(s.id)).length;

  const lines = [
    `ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — Wartungsfenster- & Risiko-Pre-Flight-Gate`,
    `============================================================================`,
    `Zeitstempel:      ${nowIso}`,
    `Hostname:         ${state.hostname}`,
    `Kernel:           ${state.archKernel}`,
    `Szenario:         ${assessment.meta.title} [${assessment.scenario}]`,
    `Wartungsfenster:  ${maintenanceWindowLabel.trim() || 'Nicht angegeben'}`,
    `Gate-Entscheid:   ${assessment.verdict} — ${assessment.verdictLabel}`,
    `Bereitschaft:     ${assessment.readinessPct} % (${assessment.passCount} OK · ${assessment.warnCount} Hinweis · ${assessment.blockCount} Blocker)`,
    `Betreiber-Abnahme: ${completedSignoffs} / ${assessment.signoffSteps.length} Punkte bestätigt`,
    ``,
    `AUTOMATISCHE PRE-FLIGHT-PRÜFUNGEN (8 GATES):`,
    ...assessment.checks.map(
      (c, idx) =>
        `  [${c.status.toUpperCase().padEnd(5, ' ')}] ${idx + 1}. ${c.title} (${c.metric})\n          ${c.detail}\n          CLI: ${c.command}`
    ),
    ``,
    `MANUELLE BETREIBER-FREIGABE-CHECKLISTE:`,
    ...assessment.signoffSteps.map(
      (s, idx) => `  [${checkedSet.has(s.id) ? 'X' : ' '}] ${idx + 1}. ${s.label} — ${s.detail}`
    ),
  ];

  if (operatorNote.trim()) {
    lines.push('', `BETREIBER-NOTIZ & CHANGE-TICKET:`, `  ${operatorNote.trim()}`);
  }

  const body = lines.join('\n');
  const sha256 = sha256HexSync(body);
  const text = `${body}\n\nSHA-256 Gate-Prüfsiegel: ${sha256}\n`;
  const filename = `arctisos-preflight-${assessment.scenario}-${nowIso.slice(0, 10)}.txt`;

  return {
    filename,
    text,
    sha256,
    verdict: assessment.verdict,
    passCount: assessment.passCount,
    warnCount: assessment.warnCount,
    blockCount: assessment.blockCount,
    completedSignoffs,
    totalSignoffs: assessment.signoffSteps.length,
  };
}
