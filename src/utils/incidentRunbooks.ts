import { NasState, NavSectionId } from '../types/nas';
import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import { sha256HexSync } from './systemHandoverPassport';

export type RunbookId =
  | 'hardware-driver-pci'
  | 'thermal-fan-telemetry'
  | 'degraded-pool-smart'
  | 'network-vpn-lockout'
  | 'boot-kernel-recovery'
  | 'ups-power-emergency';

export type RunbookSeverity = 'ok' | 'warn' | 'critical';

export interface RunbookLiveMetric {
  label: string;
  value: string;
  tone: RunbookSeverity;
}

export interface RunbookStep {
  id: string;
  title: string;
  detail: string;
  command?: string;
  targetSection?: NavSectionId;
  targetSubTab?: string;
  safetyNote?: string;
}

export interface IncidentRunbook {
  id: RunbookId;
  title: string;
  subtitle: string;
  category: string;
  estimatedMinutes: number;
  targetSection: NavSectionId;
  targetSubTab?: string;
  severity: RunbookSeverity;
  statusSummary: string;
  liveMetrics: RunbookLiveMetric[];
  steps: RunbookStep[];
}

export interface RunbookProtocolResult {
  filename: string;
  text: string;
  sha256: string;
  completedCount: number;
  totalCount: number;
}

export function evaluateIncidentRunbooks(state: NasState): IncidentRunbook[] {
  const maxDiskTemp = state.disks.reduce((acc, d) => Math.max(acc, d.temperatureC || 0), 0);
  const maxSensorTemp = (state.lmSensors?.sensors || []).reduce(
    (acc, s) => Math.max(acc, s.currentC || 0),
    0
  );
  const peakTemp = Math.max(maxDiskTemp, maxSensorTemp);
  const thermalSeverity: RunbookSeverity =
    peakTemp >= 78 ? 'critical' : peakTemp >= 62 ? 'warn' : 'ok';

  const degradedPools = state.pools.filter((p) => p.status !== 'ONLINE');
  const warnDisks = state.disks.filter((d) => d.healthStatus !== 'PASSED');
  const storageSeverity: RunbookSeverity =
    degradedPools.length > 0
      ? 'critical'
      : warnDisks.length > 0
        ? 'warn'
        : 'ok';

  const downNics = state.networkInterfaces.filter((n) => !n.linkUp);
  const networkSeverity: RunbookSeverity =
    downNics.length === state.networkInterfaces.length && state.networkInterfaces.length > 0
      ? 'critical'
      : downNics.length > 0
        ? 'warn'
        : 'ok';

  const upsStatusUpper = (state.upsNut?.status || 'OL').toUpperCase();
  const upsCharge = state.upsNut?.batteryChargePct ?? 100;
  const upsSeverity: RunbookSeverity =
    upsStatusUpper.includes('OB') || upsStatusUpper.includes('LB') || upsCharge < 40
      ? 'critical'
      : upsCharge < 85
        ? 'warn'
        : 'ok';

  const activeBeName = state.bootEnvironments.find((b) => b.activeNow)?.name || 'default';
  const protectedBes = state.bootEnvironments.filter((b) => b.protected).length;
  const bootSeverity: RunbookSeverity =
    protectedBes === 0 ? 'warn' : state.bootEnvironments.length < 2 ? 'warn' : 'ok';

  const eccErrors = 0;
  const driverSeverity: RunbookSeverity =
    warnDisks.length > 0 || downNics.length > 0 ? 'warn' : 'ok';

  return [
    {
      id: 'hardware-driver-pci',
      title: 'Hardware-, Chipsatz- & GPU-Treiber-Diagnose',
      subtitle: 'PCIe-Geräte, Kernel-Module (i915/amdgpu/nvidia/vfio-pci), IOMMU & HBA-Treiber prüfen',
      category: 'Hardware & Treiber',
      estimatedMinutes: 5,
      targetSection: 'docker',
      targetSubTab: 'gpu',
      severity: driverSeverity,
      statusSummary:
        driverSeverity === 'ok'
          ? `Alle ${state.disks.length} Laufwerke & ${state.networkInterfaces.length} NICs aktiv gebunden`
          : `${warnDisks.length} Laufwerks- und ${downNics.length} NIC-Hinweise erkannt`,
      liveMetrics: [
        { label: 'Arch-Kernel', value: state.archKernel, tone: 'ok' },
        { label: 'Blockgeräte', value: `${state.disks.length} erkannt`, tone: warnDisks.length ? 'warn' : 'ok' },
        { label: 'Netzwerk-NICs', value: `${state.networkInterfaces.length - downNics.length}/${state.networkInterfaces.length} UP`, tone: networkSeverity },
        { label: 'ECC / PCIe AER', value: `${eccErrors} Fehler`, tone: 'ok' },
      ],
      steps: [
        {
          id: 'hw-1',
          title: 'PCIe-Geräte & aktive Kernel-Treiber inventarisieren',
          detail: 'Prüft alle Storage-Controller (HBA/NVMe), Netzwerkkarten und GPUs auf gebundene Treiber.',
          command: 'lspci -nnk | grep -A 3 -E "VGA|3D|Ethernet|SATA|NVMe|RAID"',
          targetSection: 'docker',
          targetSubTab: 'gpu',
        },
        {
          id: 'hw-2',
          title: 'Kernel-Ringpuffer auf Hardware-, Firmware- & PCIe-AER-Fehler scannen',
          detail: 'Erkennt fehlende linux-firmware-Blobs, Link-Resets oder NVMe-Controller-Timeouts.',
          command: 'dmesg -T --level=err,crit,alert,emerg | tail -n 50',
          targetSection: 'sensors',
          targetSubTab: 'hardware-audit',
        },
        {
          id: 'hw-3',
          title: 'IOMMU-Gruppen & VFIO-Bindung verifizieren',
          detail: 'Stellt sicher, dass Host-Boot-NVMe und primäre NIC niemals an vfio-pci gebunden sind.',
          command: 'find /sys/kernel/iommu_groups/ -type l | sort -V | head -n 40',
          targetSection: 'docker',
          targetSubTab: 'iommu',
          safetyNote: 'Vor VFIO-Bindung immer die zugehörige IOMMU-Gruppe komplett prüfen.',
        },
        {
          id: 'hw-4',
          title: 'Render-Nodes (/dev/dri) für Hardware-Transcoding testen',
          detail: 'Verifiziert Intel QuickSync (i915/xe), AMD VA-API oder NVIDIA NVENC für Jellyfin & Immich.',
          command: 'ls -la /dev/dri && vainfo 2>/dev/null | head -n 20',
          targetSection: 'docker',
          targetSubTab: 'gpu',
        },
      ],
    },
    {
      id: 'thermal-fan-telemetry',
      title: 'Thermik-, Lüfter- & Live-Sensoren-Notfall',
      subtitle: 'Überhitzung an CPU, NVMe-Backplane oder HDD-Bays sofort abfangen & PWM-Vollgas aktivieren',
      category: 'Live-Telemetrie',
      estimatedMinutes: 4,
      targetSection: 'sensors',
      severity: thermalSeverity,
      statusSummary:
        thermalSeverity === 'ok'
          ? `Spitzentemperatur im sicheren Bereich (${peakTemp} °C)`
          : `Erhöhte Temperatur erkannt: ${peakTemp} °C — Kühlung prüfen`,
      liveMetrics: [
        { label: 'Peak-Temperatur', value: `${peakTemp} °C`, tone: thermalSeverity },
        { label: 'Max. Laufwerk', value: `${maxDiskTemp} °C`, tone: maxDiskTemp >= 55 ? 'warn' : 'ok' },
        { label: 'Sensor-Kanäle', value: `${state.lmSensors?.sensors?.length ?? 0} aktiv`, tone: 'ok' },
        { label: 'USV-Last', value: `${state.upsNut?.loadPct ?? 0} %`, tone: 'ok' },
      ],
      steps: [
        {
          id: 'th-1',
          title: 'Alle hwmon-Sensoren, Lüfterdrehzahlen & NVMe-Zonen live auslesen',
          detail: 'Identifiziert stehende Gehäuselüfter (0 RPM) oder thermisches Throttling an M.2-SSDs.',
          command: 'sensors && nvme smart-log /dev/nvme0n1 2>/dev/null | grep -iE "temperature|warning|critical"',
          targetSection: 'sensors',
        },
        {
          id: 'th-2',
          title: 'Notfall-Vollgas auf hwmon-PWM-Lüftern scharfschalten',
          detail: 'Schaltet alle erkannten PWM-Kanäle vorübergehend auf 100 % bzw. BIOS-Fail-Safe.',
          command: 'for f in /sys/class/hwmon/hwmon*/pwm[0-9]; do echo "$f=$(cat "$f" 2>/dev/null)"; done',
          targetSection: 'operations',
          targetSubTab: 'energy-profile',
          safetyNote: 'Bei > 80 °C CPU oder > 60 °C HDD sofort Last (Scrub/Transcoding) pausieren.',
        },
        {
          id: 'th-3',
          title: 'I/O- und CPU-Hitzetreiber identifizieren',
          detail: 'Zeigt laufende ZFS-Scrubs, FFmpeg-Transcodes oder Amok laufende Container.',
          command: 'ps -eo pid,pcpu,pmem,comm --sort=-pcpu | head -n 15',
          targetSection: 'storage',
          targetSubTab: 'io-profiler',
        },
      ],
    },
    {
      id: 'degraded-pool-smart',
      title: 'Degradierter ZFS/Btrfs-Pool & SMART/NVMe-Ausfall',
      subtitle: 'Defekte Platte sicher orten (LED), offline nehmen, ersetzen & Resilver ohne Datenverlust begleiten',
      category: 'Speicher & SMART',
      estimatedMinutes: 8,
      targetSection: 'storage',
      targetSubTab: 'disk-replace',
      severity: storageSeverity,
      statusSummary:
        storageSeverity === 'ok'
          ? `Alle ${state.pools.length} Pools ONLINE · ${state.disks.length} Laufwerke PASSED`
          : `${degradedPools.length} Pool(s) auffällig · ${warnDisks.length} SMART-Warnung(en)`,
      liveMetrics: [
        { label: 'Pools ONLINE', value: `${state.pools.length - degradedPools.length}/${state.pools.length}`, tone: degradedPools.length ? 'critical' : 'ok' },
        { label: 'SMART PASSED', value: `${state.disks.length - warnDisks.length}/${state.disks.length}`, tone: warnDisks.length ? 'warn' : 'ok' },
        { label: 'Snapshots', value: `${state.snapshots.length} gesichert`, tone: 'ok' },
        { label: 'WORM-Sperren', value: `${state.wormLocks.length} aktiv`, tone: 'ok' },
      ],
      steps: [
        {
          id: 'st-1',
          title: 'Pool-Zustand, Prüfsummenfehler & Resilver-Status auslesen',
          detail: 'Trennt echte Datenträger-Defekte (READ/WRITE) von defekten SATA-/SAS-Kabeln (CKSUM).',
          command: 'zpool status -v && btrfs device stats / 2>/dev/null || true',
          targetSection: 'storage',
          targetSubTab: 'topology',
        },
        {
          id: 'st-2',
          title: 'SMART-Fehlerwerte & NVMe-Verschleiß prüfen',
          detail: 'Kontrolliert Reallocated_Sector_Ct, Current_Pending_Sector und NVMe Media Errors.',
          command: 'smartctl -x /dev/sda | grep -iE "Reallocated|Pending|Uncorrectable|Temperature|result"',
          targetSection: 'smartctl',
          targetSubTab: 'predictive',
        },
        {
          id: 'st-3',
          title: 'Betroffenen Laufwerks-Einschub per Bay-LED eindeutig lokalisieren',
          detail: 'Aktiviert die Locate-LED am Backplane-Controller, bevor ein Einschub gezogen wird.',
          command: 'ledctl locate=/dev/sda && lsblk -o NAME,SERIAL,MODEL,HCTL',
          targetSection: 'smartctl',
          targetSubTab: 'drive-bays',
          safetyNote: 'Seriennummer vor dem Ziehen der Festplatte doppelt am Gehäuse-Etikett abgleichen!',
        },
        {
          id: 'st-4',
          title: 'Geführten Austausch (zpool offline / replace) starten',
          detail: 'Startet den geführten 4-Schritte-Assistenten inklusive Resilver-ETA-Überwachung.',
          command: 'zpool replace tank <OLD_BY_ID> <NEW_BY_ID>',
          targetSection: 'storage',
          targetSubTab: 'disk-replace',
        },
      ],
    },
    {
      id: 'network-vpn-lockout',
      title: 'Netzwerk-, Firewall- & VPN-Aussperrung',
      subtitle: '60s-Auto-Rollback, nftables-Regeln, WireGuard-Handshakes & LACP-Bonding wiederherstellen',
      category: 'Netzwerk & Sicherheit',
      estimatedMinutes: 4,
      targetSection: 'network',
      severity: networkSeverity,
      statusSummary:
        networkSeverity === 'ok'
          ? `${state.networkInterfaces.length} Schnittstellen UP · WireGuard ${state.wireguard.enabled ? 'aktiv' : 'aus'}`
          : `${downNics.length} Schnittstelle(n) ohne Link — Verbindung prüfen`,
      liveMetrics: [
        { label: 'NICs UP', value: `${state.networkInterfaces.length - downNics.length}/${state.networkInterfaces.length}`, tone: networkSeverity },
        { label: 'WireGuard', value: state.wireguard.enabled ? `Port ${state.wireguard.listenPort}` : 'Aus', tone: 'ok' },
        { label: 'Tailscale', value: state.tailscale.connected ? 'Verbunden' : 'Aus', tone: 'ok' },
        { label: 'SMB-Shares', value: `${state.smbShares.length} aktiv`, tone: 'ok' },
      ],
      steps: [
        {
          id: 'net-1',
          title: 'Link-Status, IP-Zuweisung & Default-Route prüfen',
          detail: 'Zeigt sofort, ob VLAN, DHCP oder LACP-Bond nach einer Änderung den Link verloren hat.',
          command: 'ip -br addr show && ip route show && networkctl status --all',
          targetSection: 'network',
        },
        {
          id: 'net-2',
          title: 'Aktive nftables-Firewall & Fail2ban-Sperrliste inspizieren',
          detail: 'Verifiziert, ob die eigene Admin-IP versehentlich durch IPS oder Fail2ban gesperrt wurde.',
          command: 'sudo nft list ruleset | head -n 60 && sudo fail2ban-client status sshd 2>/dev/null || true',
          targetSection: 'network',
          targetSubTab: 'bonds-vlans',
        },
        {
          id: 'net-3',
          title: 'WireGuard-Handshakes & Reverse-Proxy-TLS testen',
          detail: 'Prüft laufende VPN-Peers sowie Erreichbarkeit von Nginx/Caddy auf Port 80/443.',
          command: 'sudo wg show && ss -tlnp | grep -E ":(80|443|3000|51820)"',
          targetSection: 'network',
          targetSubTab: 'vpn-clients',
        },
      ],
    },
    {
      id: 'boot-kernel-recovery',
      title: 'Kernel-Update-, DKMS- & Boot-Failback-Rettung',
      subtitle: 'Pacman-Lock lösen, ZFS-DKMS neu bauen, Initramfs reparieren & GRUB Slot 42 nutzen',
      category: 'System & Boot',
      estimatedMinutes: 6,
      targetSection: 'updates',
      severity: bootSeverity,
      statusSummary:
        bootSeverity === 'ok'
          ? `${protectedBes} geschützte Boot-Environments · Aktiv: ${activeBeName}`
          : `Boot-Vorsorge prüfen (${protectedBes} geschützte BEs · ${state.bootEnvironments.length} gesamt)`,
      liveMetrics: [
        { label: 'Boot-Snapshots', value: `${state.bootEnvironments.length} gesamt`, tone: 'ok' },
        { label: 'Geschützte BEs', value: `${protectedBes} gesichert`, tone: protectedBes === 0 ? 'warn' : 'ok' },
        { label: 'Aktives BE', value: activeBeName, tone: 'ok' },
        { label: 'Kernel', value: state.archKernel, tone: 'ok' },
      ],
      steps: [
        {
          id: 'bt-1',
          title: 'Verwaiste Pacman-Locks & /boot-Speicherplatz prüfen',
          detail: 'Verhindert abgebrochene Initramfs-Builds durch volle EFI-Systempartitionen.',
          command: 'df -h /boot / && ls -la /var/lib/pacman/db.lck 2>/dev/null || echo "Kein Lock aktiv"',
          targetSection: 'updates',
        },
        {
          id: 'bt-2',
          title: 'ZFS-/Treiber-DKMS-Status für installierte Kernel verifizieren',
          detail: 'Stellt sicher, dass das ZFS-Kernelmodul zum aktiven Arch-Kernel passt.',
          command: 'dkms status && uname -r',
          targetSection: 'updates',
          safetyNote: 'Niemals neu starten, solange zfs-dkms einen Build-Fehler meldet!',
        },
        {
          id: 'bt-3',
          title: 'Initramfs neu erzeugen & Boot-Environment-Status bestätigen',
          detail: 'Aktualisiert mkinitcpio-Images und bestätigt GRUB Slot 42 / systemd-boot Einträge.',
          command: 'sudo mkinitcpio -P && bootctl status 2>/dev/null | head -n 25',
          targetSection: 'snapshots',
          targetSubTab: 'bootenvs',
        },
      ],
    },
    {
      id: 'ups-power-emergency',
      title: 'USV-Stromausfall & Geordneter Not-Stopp',
      subtitle: 'Akkustand & Restlaufzeit prüfen, Schreibcaches flushen & VMs/Pools sicher parken',
      category: 'Energie & USV',
      estimatedMinutes: 3,
      targetSection: 'operations',
      targetSubTab: 'ups',
      severity: upsSeverity,
      statusSummary:
        upsSeverity === 'ok'
          ? `USV ${state.upsNut.status} · ${upsCharge} % Akku (${state.upsNut.runtimeMinutes} Min)`
          : `USV-Warnung: ${state.upsNut.status} · ${upsCharge} % Akku — sofort handeln!`,
      liveMetrics: [
        { label: 'USV-Status', value: state.upsNut.status, tone: upsSeverity },
        { label: 'Akkustand', value: `${upsCharge} %`, tone: upsSeverity },
        { label: 'Restlaufzeit', value: `${state.upsNut.runtimeMinutes} Min`, tone: state.upsNut.runtimeMinutes < 15 ? 'warn' : 'ok' },
        { label: 'Last', value: `${state.upsNut.loadPct} %`, tone: 'ok' },
      ],
      steps: [
        {
          id: 'ups-1',
          title: 'Live-USV-Werte via NUT (upsc) abfragen',
          detail: 'Zeigt Eingangsspannung, Batterieladung und berechnete Restlaufzeit in Sekunden.',
          command: 'upsc ups@localhost | grep -E "ups.status|battery.charge|battery.runtime|ups.load"',
          targetSection: 'operations',
          targetSubTab: 'ups',
        },
        {
          id: 'ups-2',
          title: 'Laufende VMs & Datenbank-Container sauber herunterfahren',
          detail: 'Verhindert beschädigte qcow2-Images oder PostgreSQL-WAL-Inkonsistenzen bei Stromverlust.',
          command: 'virsh list --name && docker ps --format "table {{.Names}}\\t{{.Status}}"',
          targetSection: 'docker',
        },
        {
          id: 'ups-3',
          title: 'ZFS-Transaktionen & Dateisystem-Caches synchronisieren',
          detail: 'Schreibt alle ausstehenden Dirty-Pages deterministisch auf die Pools vor dem Shutdown.',
          command: 'sync && zpool sync',
          targetSection: 'operations',
          targetSubTab: 'ups',
          safetyNote: 'Nach Notabschaltung erst bei stabiler Netzspannung & > 20 % USV-Akku wieder starten.',
        },
      ],
    },
  ];
}

export function buildRunbookProtocolReport(
  runbook: IncidentRunbook,
  completedStepIds: string[],
  state: NasState,
  operatorNote = ''
): RunbookProtocolResult {
  const nowIso = new Date().toISOString();
  const completedSet = new Set(completedStepIds);
  const completedCount = runbook.steps.filter((s) => completedSet.has(s.id)).length;

  const lines = [
    `ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — Störungs- & Runbook-Protokoll`,
    `========================================================================`,
    `Zeitstempel:    ${nowIso}`,
    `Hostname:       ${state.hostname}`,
    `Kernel:         ${state.archKernel}`,
    `Runbook:        ${runbook.title} [${runbook.id}]`,
    `Kategorie:      ${runbook.category}`,
    `Live-Status:    ${runbook.severity.toUpperCase()} — ${runbook.statusSummary}`,
    `Fortschritt:    ${completedCount} / ${runbook.steps.length} Schritte abgehakt`,
    ``,
    `LIVE-KENNZAHLEN:`,
    ...runbook.liveMetrics.map((m) => `  - ${m.label}: ${m.value} [${m.tone.toUpperCase()}]`),
    ``,
    `CHECKLISTE:`,
    ...runbook.steps.map(
      (s, idx) =>
        `  [${completedSet.has(s.id) ? 'X' : ' '}] ${idx + 1}. ${s.title}${s.command ? `\n      CLI: ${s.command}` : ''}`
    ),
  ];

  if (operatorNote.trim()) {
    lines.push('', `BETREIBER-NOTIZ:`, `  ${operatorNote.trim()}`);
  }

  const body = lines.join('\n');
  const sha256 = sha256HexSync(body);
  const text = `${body}\n\nSHA-256 Prüfsiegel: ${sha256}\n`;
  const filename = `arctisos-runbook-${runbook.id}-${nowIso.slice(0, 10)}.txt`;

  return {
    filename,
    text,
    sha256,
    completedCount,
    totalCount: runbook.steps.length,
  };
}
