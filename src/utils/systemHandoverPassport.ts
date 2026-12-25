import { NasState } from '../types/nas';
import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';

export type PassportProfileId = 'family-emergency' | 'admin-full' | 'privacy-audit';

export type PassportSectionKey =
  | 'identity'
  | 'storageSmart'
  | 'backupsUps'
  | 'networkVpn'
  | 'servicesContainers'
  | 'emergencyRunbook';

export interface PassportConfig {
  profile: PassportProfileId;
  redactSensitive: boolean;
  includeSections: Record<PassportSectionKey, boolean>;
  operatorName: string;
  emergencyLocationNote: string;
  generatedAtIso?: string;
}

export interface PassportDocumentResult {
  html: string;
  plainTextSummary: string;
  sha256Seal: string;
  filename: string;
  sectionCount: number;
  healthScore: number;
  healthStatusLabel: 'GESUND' | 'HINWEIS' | 'KRITISCH';
  redactedFieldCount: number;
  generatedAtIso: string;
}

export interface PassportProfilePreset {
  id: PassportProfileId;
  label: string;
  shortDesc: string;
  redactSensitive: boolean;
  includeSections: Record<PassportSectionKey, boolean>;
}

export const PASSPORT_SECTION_LABELS: Record<
  PassportSectionKey,
  { title: string; subtitle: string }
> = {
  identity: {
    title: 'System-Identität & Kernel',
    subtitle: 'Hostname, ArctisOS-Release, Arch-Kernel, Uptime & Boot-Snapshots',
  },
  storageSmart: {
    title: 'Speicherpools & SMART/NVMe-Laufwerke',
    subtitle: 'ZFS/Btrfs-Belegung, Pool-Redundanz, Temperaturen & Laufwerksstatus',
  },
  backupsUps: {
    title: 'Datensicherung, USV & Energie-Zeitplan',
    subtitle: 'Cloud-/3-2-1-Jobs, USV-Restlaufzeit, Notabschaltung & Ruhefenster',
  },
  networkVpn: {
    title: 'Netzwerk, VPN & Freigaben',
    subtitle: 'NICs, WireGuard/Tailscale, SMB/NFS-Freigaben & TLS-Status',
  },
  servicesContainers: {
    title: 'Container, VMs & Automatisierung',
    subtitle: 'Docker-Stacks, KVM-VMs, K3s-Cluster & geplante Wartungsaufgaben',
  },
  emergencyRunbook: {
    title: 'Notfall- & Übergabe-Checkliste',
    subtitle: 'Schritt-für-Schritt-Wiederherstellung, Arch-CLI-Befehle & Betreiber-Notiz',
  },
};

export const PASSPORT_PROFILES: PassportProfilePreset[] = [
  {
    id: 'family-emergency',
    label: 'Familien-Notfallpass',
    shortDesc: 'Kompakter A4-Ordner-Pass für Angehörige: Zugang, Speicher, Backups, USV & Notfallschritte.',
    redactSensitive: false,
    includeSections: {
      identity: true,
      storageSmart: true,
      backupsUps: true,
      networkVpn: true,
      servicesContainers: false,
      emergencyRunbook: true,
    },
  },
  {
    id: 'admin-full',
    label: 'Admin-Übergabe Vollständig',
    shortDesc: 'Alle 6 Kapitel inkl. Container, KVM-VMs, Netzwerk-Topologie & Arch-CLI-Prüfbefehlen.',
    redactSensitive: false,
    includeSections: {
      identity: true,
      storageSmart: true,
      backupsUps: true,
      networkVpn: true,
      servicesContainers: true,
      emergencyRunbook: true,
    },
  },
  {
    id: 'privacy-audit',
    label: 'Datenschutz-Audit (Redacted)',
    shortDesc: 'Alle 6 Kapitel mit geschwärzten IP-Adressen, Seriennummern & E-Mail-Konten für Support-Anfragen.',
    redactSensitive: true,
    includeSections: {
      identity: true,
      storageSmart: true,
      backupsUps: true,
      networkVpn: true,
      servicesContainers: true,
      emergencyRunbook: true,
    },
  },
];

export function createDefaultPassportConfig(
  profile: PassportProfileId = 'admin-full'
): PassportConfig {
  const preset =
    PASSPORT_PROFILES.find((p) => p.id === profile) ?? PASSPORT_PROFILES[1];
  return {
    profile: preset.id,
    redactSensitive: preset.redactSensitive,
    includeSections: { ...preset.includeSections },
    operatorName: '',
    emergencyLocationNote: '',
  };
}

/** Pure synchronous FIPS 180-4 SHA-256 digest (UTF-8 -> 64-char lowercase hex). */
export function sha256HexSync(input: string): string {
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
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);

  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  const W = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));

  for (let offset = 0; offset < paddedLen; offset += 64) {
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

function escapeHtml(raw: string): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function computeHealthScore(state: NasState): {
  score: number;
  label: 'GESUND' | 'HINWEIS' | 'KRITISCH';
} {
  let score = 100;
  const degradedPools = state.pools.filter((p) => p.status !== 'ONLINE').length;
  const failedDisks = state.disks.filter((d) => d.healthStatus === 'FEHLER').length;
  const warnDisks = state.disks.filter((d) => d.healthStatus === 'WARNUNG').length;
  const upsStatus = (state.upsNut.status || '').toUpperCase();

  score -= degradedPools * 22;
  score -= failedDisks * 28;
  score -= warnDisks * 8;
  if (upsStatus.includes('LB')) score -= 25;
  else if (upsStatus.includes('OB')) score -= 10;
  if (!state.twoFactor?.enabled) score -= 4;
  if (state.cloudBackups.length === 0 && state.zfsReplications.length === 0) score -= 8;

  const clamped = Math.max(0, Math.min(100, score));
  const label: 'GESUND' | 'HINWEIS' | 'KRITISCH' =
    clamped >= 85 ? 'GESUND' : clamped >= 65 ? 'HINWEIS' : 'KRITISCH';
  return { score: clamped, label };
}

export function buildSystemHandoverPassport(
  state: NasState,
  config: PassportConfig
): PassportDocumentResult {
  const generatedAtIso = config.generatedAtIso || new Date().toISOString();
  const formattedDate = generatedAtIso.replace('T', ' ').slice(0, 19) + ' UTC';
  let redactedFieldCount = 0;

  const maskIp = (ip: string): string => {
    if (!config.redactSensitive) return ip;
    if (!ip || ip === '—') return ip;
    redactedFieldCount += 1;
    const parts = ip.split('.');
    if (parts.length === 4) return `${parts[0]}.${parts[1]}.•••.•••`;
    return '••••:••••::REDACTED';
  };

  const maskSerial = (serial: string): string => {
    if (!config.redactSensitive) return serial;
    if (!serial) return '—';
    redactedFieldCount += 1;
    return serial.length > 4 ? `S/N ••••${serial.slice(-4)}` : 'S/N ••••';
  };

  const maskHost = (host: string): string => {
    if (!config.redactSensitive) return host;
    if (!host) return 'arctis-host';
    redactedFieldCount += 1;
    const prefix = host.split('.')[0].slice(0, 6);
    return `${prefix || 'host'}-redacted.local`;
  };

  const maskEmail = (email: string): string => {
    if (!config.redactSensitive) return email;
    if (!email) return '—';
    redactedFieldCount += 1;
    return '•••@redacted.local';
  };

  const { score: healthScore, label: healthStatusLabel } = computeHealthScore(state);
  const displayHost = maskHost(state.hostname);
  const versionLabel = `v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME})`;

  const totalGb = state.pools.reduce((acc, p) => acc + p.totalGb, 0);
  const usedGb = state.pools.reduce((acc, p) => acc + p.usedGb, 0);
  const usedPct = totalGb > 0 ? Math.round((usedGb / totalGb) * 100) : 0;
  const maxTemp = state.disks.reduce((m, d) => Math.max(m, d.temperatureC), 0);
  const runningContainers = state.dockerContainers.filter((c) => c.status === 'running').length;
  const runningVms = state.kvmVms.filter((v) => v.status === 'running').length;

  const enabledSections = (
    Object.keys(PASSPORT_SECTION_LABELS) as PassportSectionKey[]
  ).filter((k) => config.includeSections[k]);

  const tocHtml = enabledSections
    .map(
      (key, idx) =>
        `<a href="#sec-${key}">${String(idx + 1).padStart(2, '0')}. ${escapeHtml(
          PASSPORT_SECTION_LABELS[key].title
        )}</a>`
    )
    .join('');

  const sectionHtmlParts: string[] = [];

  if (config.includeSections.identity) {
    const bootRows = state.bootEnvironments
      .slice(0, 6)
      .map(
        (b) => `<tr>
          <td>${escapeHtml(b.name)}</td>
          <td class="mono">${escapeHtml(b.kernelVersion)}</td>
          <td class="mono">${escapeHtml(b.createdAt)}</td>
          <td>${b.activeNow ? 'Aktiv' : 'Fallback'}</td>
        </tr>`
      )
      .join('');

    sectionHtmlParts.push(`
      <section id="sec-identity" class="chapter">
        <h2>01. System-Identität &amp; Kernel</h2>
        <div class="meta-grid">
          <div><span>Hostname</span><strong class="mono">${escapeHtml(displayHost)}</strong></div>
          <div><span>ArctisOS Release</span><strong class="mono">${escapeHtml(versionLabel)}</strong></div>
          <div><span>Arch-Kernel</span><strong class="mono">${escapeHtml(state.archKernel)}</strong></div>
          <div><span>Laufzeit (Uptime)</span><strong class="mono">${escapeHtml(state.uptimeText)}</strong></div>
          <div><span>2FA / PQC-Schutz</span><strong>${state.twoFactor?.enabled ? 'Aktiv' : 'Aus'} · ${escapeHtml(state.pqcSecurity.kemAlgorithm)}</strong></div>
          <div><span>Benutzerkonten</span><strong class="mono">${state.users.length} lokal</strong></div>
        </div>
        ${
          bootRows
            ? `<h3>Boot-Environments &amp; Rollback-Snapshots</h3>
               <table>
                 <thead><tr><th>Boot-Snapshot</th><th>Kernel</th><th>Erstellt</th><th>Status</th></tr></thead>
                 <tbody>${bootRows}</tbody>
               </table>`
            : ''
        }
      </section>
    `);
  }

  if (config.includeSections.storageSmart) {
    const poolRows = state.pools
      .map((p) => {
        const pct = p.totalGb > 0 ? Math.round((p.usedGb / p.totalGb) * 100) : 0;
        return `<tr>
          <td><strong>${escapeHtml(p.name)}</strong></td>
          <td class="mono">${escapeHtml(p.fsType)} · ${escapeHtml(p.topology)}</td>
          <td><span class="state state-${p.status === 'ONLINE' ? 'ok' : 'warn'}">${escapeHtml(p.status)}</span></td>
          <td class="mono num">${p.usedGb.toLocaleString('de-DE')} / ${p.totalGb.toLocaleString('de-DE')} GB (${pct} %)</td>
          <td class="mono">${escapeHtml(p.lastScrub)}</td>
        </tr>`;
      })
      .join('');

    const diskRows = state.disks
      .map(
        (d) => `<tr>
          <td class="mono">${escapeHtml(d.devicePath)}</td>
          <td>${escapeHtml(d.model)}</td>
          <td class="mono">${escapeHtml(maskSerial(d.serial))}</td>
          <td class="mono num">${d.temperatureC} °C</td>
          <td class="mono num">${d.powerOnHours.toLocaleString('de-DE')} h</td>
          <td><span class="state state-${d.healthStatus === 'PASSED' ? 'ok' : d.healthStatus === 'WARNUNG' ? 'warn' : 'crit'}">${escapeHtml(d.healthStatus)}</span></td>
        </tr>`
      )
      .join('');

    sectionHtmlParts.push(`
      <section id="sec-storageSmart" class="chapter">
        <h2>02. Speicherpools &amp; SMART/NVMe-Laufwerke</h2>
        <table>
          <thead><tr><th>Pool</th><th>Dateisystem &amp; Topologie</th><th>Zustand</th><th class="num">Belegung</th><th>Letzter Scrub</th></tr></thead>
          <tbody>${poolRows}</tbody>
        </table>
        <h3>Physische Datenträger (${state.disks.length})</h3>
        <table>
          <thead><tr><th>Gerät</th><th>Modell</th><th>Seriennummer</th><th class="num">Temp.</th><th class="num">Betriebsstd.</th><th>SMART</th></tr></thead>
          <tbody>${diskRows}</tbody>
        </table>
      </section>
    `);
  }

  if (config.includeSections.backupsUps) {
    const backupRows = state.cloudBackups
      .map(
        (b) => `<tr>
          <td><strong>${escapeHtml(b.name)}</strong></td>
          <td class="mono">${escapeHtml(b.provider)} · ${escapeHtml(b.engine)}</td>
          <td class="mono">${escapeHtml(b.scheduleLabel || b.scheduleCron)}</td>
          <td>${b.encrypted ? 'Verschlüsselt' : 'Unverschlüsselt'}</td>
          <td class="mono">${escapeHtml(b.lastRun)}</td>
        </tr>`
      )
      .join('');

    sectionHtmlParts.push(`
      <section id="sec-backupsUps" class="chapter">
        <h2>03. Datensicherung, USV &amp; Energie-Zeitplan</h2>
        <div class="meta-grid">
          <div><span>USV-Modell</span><strong>${escapeHtml(state.upsNut.model)}</strong></div>
          <div><span>USV-Status &amp; Akku</span><strong class="mono">${escapeHtml(state.upsNut.status)} · ${state.upsNut.batteryChargePct} % (${state.upsNut.runtimeMinutes} Min)</strong></div>
          <div><span>USV-Last</span><strong class="mono">${state.upsNut.loadPct} %</strong></div>
          <div><span>ZFS-Replikationen</span><strong class="mono">${state.zfsReplications.length} Job(s)</strong></div>
          <div><span>WORM-Schutzsperren</span><strong class="mono">${state.wormLocks.length} aktiv</strong></div>
          <div><span>Alarm-Empfänger</span><strong class="mono">${escapeHtml(
            state.nvmeAlerting?.smtp?.recipients?.[0]
              ? maskEmail(state.nvmeAlerting.smtp.recipients[0])
              : 'Keine E-Mail hinterlegt'
          )}</strong></div>
        </div>
        ${
          backupRows
            ? `<h3>Konfigurierte Backup-Jobs (${state.cloudBackups.length})</h3>
               <table>
                 <thead><tr><th>Aufgabe</th><th>Ziel &amp; Engine</th><th>Zeitplan</th><th>Schutz</th><th>Letzter Lauf</th></tr></thead>
                 <tbody>${backupRows}</tbody>
               </table>`
            : ''
        }
      </section>
    `);
  }

  if (config.includeSections.networkVpn) {
    const nicRows = state.networkInterfaces
      .map(
        (n) => `<tr>
          <td class="mono"><strong>${escapeHtml(n.name)}</strong></td>
          <td class="mono">${escapeHtml(maskIp(n.ipv4))}</td>
          <td class="mono">${escapeHtml(n.speedMbps >= 1000 ? `${n.speedMbps / 1000} GbE` : `${n.speedMbps} Mbit/s`)}</td>
          <td>${n.linkUp ? 'UP' : 'DOWN'}</td>
          <td class="mono">${escapeHtml(config.redactSensitive ? '••:••:••:••:••:••' : n.mac)}</td>
        </tr>`
      )
      .join('');

    const shareRows = state.smbShares
      .slice(0, 10)
      .map(
        (s) => `<tr>
          <td><strong>${escapeHtml(s.name)}</strong></td>
          <td class="mono">${escapeHtml(s.path)}</td>
          <td>${s.encryption === 'required' ? 'SMB3-Pflicht' : s.encryption === 'desired' ? 'SMB3-Optional' : 'Standard'}</td>
          <td>${s.recycleBin ? 'Aktiv' : 'Aus'}</td>
        </tr>`
      )
      .join('');

    const primaryCertDomain = state.letsEncrypt.certificates?.[0]?.domain;
    sectionHtmlParts.push(`
      <section id="sec-networkVpn" class="chapter">
        <h2>04. Netzwerk, VPN &amp; Freigaben</h2>
        <div class="meta-grid">
          <div><span>WireGuard VPN</span><strong>${state.wireguard.enabled ? `Aktiv (Port ${state.wireguard.listenPort})` : 'Deaktiviert'}</strong></div>
          <div><span>WireGuard Clients</span><strong class="mono">${state.wireguardClients.length} Profil(e)</strong></div>
          <div><span>Tailscale Mesh</span><strong>${state.tailscale.connected ? 'Verbunden' : 'Aus'}</strong></div>
          <div><span>Let's Encrypt TLS</span><strong>${state.letsEncrypt.enabled ? escapeHtml(primaryCertDomain ? maskHost(primaryCertDomain) : 'Aktiv') : 'Lokal / Selbstsigniert'}</strong></div>
        </div>
        <h3>Netzwerk-Schnittstellen</h3>
        <table>
          <thead><tr><th>Interface</th><th>IPv4</th><th>Link</th><th>Status</th><th>MAC</th></tr></thead>
          <tbody>${nicRows}</tbody>
        </table>
        ${
          shareRows
            ? `<h3>SMB-Freigaben (${state.smbShares.length})</h3>
               <table>
                 <thead><tr><th>Freigabe</th><th>Pfad</th><th>Verschlüsselung</th><th>Papierkorb</th></tr></thead>
                 <tbody>${shareRows}</tbody>
               </table>`
            : ''
        }
      </section>
    `);
  }

  if (config.includeSections.servicesContainers) {
    const containerRows = state.dockerContainers
      .slice(0, 12)
      .map(
        (c) => `<tr>
          <td><strong>${escapeHtml(c.name)}</strong></td>
          <td class="mono">${escapeHtml(c.image)}</td>
          <td><span class="state state-${c.status === 'running' ? 'ok' : 'warn'}">${escapeHtml(c.status)}</span></td>
          <td class="mono">${escapeHtml(c.ports || '—')}</td>
        </tr>`
      )
      .join('');

    sectionHtmlParts.push(`
      <section id="sec-servicesContainers" class="chapter">
        <h2>05. Container, VMs &amp; Automatisierung</h2>
        <div class="meta-grid">
          <div><span>Docker Container</span><strong class="mono">${runningContainers} / ${state.dockerContainers.length} aktiv</strong></div>
          <div><span>KVM / libvirt VMs</span><strong class="mono">${runningVms} / ${state.kvmVms.length} aktiv</strong></div>
          <div><span>K3s Cluster</span><strong>${state.k3s.enabled ? 'Aktiv' : 'Deaktiviert'}</strong></div>
          <div><span>Snapshot-Zeitpläne</span><strong class="mono">${state.snapshotSchedules.length} aktiv</strong></div>
        </div>
        ${
          containerRows
            ? `<table>
                 <thead><tr><th>Container</th><th>Image</th><th>Status</th><th>Ports</th></tr></thead>
                 <tbody>${containerRows}</tbody>
               </table>`
            : ''
        }
      </section>
    `);
  }

  if (config.includeSections.emergencyRunbook) {
    sectionHtmlParts.push(`
      <section id="sec-emergencyRunbook" class="chapter">
        <h2>06. Notfall- &amp; Übergabe-Checkliste</h2>
        ${
          config.operatorName || config.emergencyLocationNote
            ? `<div class="note-box">
                 ${config.operatorName ? `<div><strong>Verantwortlicher / Betreiber:</strong> ${escapeHtml(config.operatorName)}</div>` : ''}
                 ${config.emergencyLocationNote ? `<div style="margin-top:6px;"><strong>Hinweis zu Schlüsseln &amp; Zugängen:</strong> ${escapeHtml(config.emergencyLocationNote)}</div>` : ''}
               </div>`
            : ''
        }
        <ol class="steps">
          <li><strong>Stromausfall / USV-Ereignis:</strong> Ruhe bewahren — die USV fährt VMs, Docker-Container und ZFS-Pools geordnet herunter. Erst nach stabiler Netzspannung wieder einschalten.</li>
          <li><strong>WebUI nicht erreichbar:</strong> Per SSH als Root anmelden und Dienst prüfen: <code>systemctl status arctisos-webui --no-pager</code> sowie Neustart via <code>systemctl restart arctisos-webui</code>.</li>
          <li><strong>Speicherpool-Integrität prüfen:</strong> <code>zpool status -v</code> und SMART-Kurzcheck via <code>smartctl -H /dev/sda</code> bzw. <code>nvme smart-log /dev/nvme0n1</code>.</li>
          <li><strong>Nach Kernel-Update kein Boot:</strong> Im GRUB/systemd-boot-Menü den letzten Pre-Update-Snapshot aus Kapitel 01 wählen und starten.</li>
          <li><strong>Notfall-Rollback Netzwerk:</strong> Bei Aussperrung nach VLAN/Bond-Änderung greift der 60-Sekunden-Auto-Rollback oder lokal am Terminal <code>networkctl reload</code>.</li>
        </ol>
      </section>
    `);
  }

  const profileMeta =
    PASSPORT_PROFILES.find((p) => p.id === config.profile) ?? PASSPORT_PROFILES[1];

  const plainTextSummary = [
    `ARCTISOS SYSTEM-ÜBERGABE- & GESUNDHEITS-PASS`,
    `Version: ${versionLabel} · Erstellt: ${formattedDate}`,
    `Host: ${displayHost} · Kernel: ${state.archKernel}`,
    `Profil: ${profileMeta.label} · Datenschutz-Schwärzung: ${config.redactSensitive ? `Aktiv (${redactedFieldCount} Felder)` : 'Aus'}`,
    `Gesundheitswert: ${healthScore}/100 (${healthStatusLabel})`,
    `Speicher: ${usedGb} / ${totalGb} GB (${usedPct} %) · ${state.pools.length} Pool(s) · ${state.disks.length} Laufwerk(e) (max. ${maxTemp} °C)`,
    `USV: ${state.upsNut.status} (${state.upsNut.batteryChargePct} %, ${state.upsNut.runtimeMinutes} Min) · Backups: ${state.cloudBackups.length} Job(s)`,
    `Workloads: ${runningContainers}/${state.dockerContainers.length} Docker · ${runningVms}/${state.kvmVms.length} KVM-VMs`,
    `Enthaltene Kapitel (${enabledSections.length}): ${enabledSections.map((k) => PASSPORT_SECTION_LABELS[k].title).join(', ')}`,
  ].join('\n');

  const sealPayload = `${plainTextSummary}\n${sectionHtmlParts.join('\n')}`;
  const sha256Seal = sha256HexSync(sealPayload);

  const html = `<!doctype html>
<html lang="de">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>ArctisOS Übergabe- &amp; Gesundheits-Pass — ${escapeHtml(displayHost)} (${escapeHtml(versionLabel)})</title>
  <style>
    :root { --bg:#ffffff; --fg:#0f172a; --muted:#475569; --line:#e2e8f0; --soft:#f8fafc; --accent:#0067c0; --ok:#15803d; --warn:#b45309; --crit:#b91c1c; }
    * { box-sizing: border-box; }
    body { margin:0; padding:32px 24px 56px; font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif; color:var(--fg); background:var(--bg); line-height:1.5; font-size:14px; }
    .sheet { max-width:960px; margin:0 auto; }
    header { display:flex; flex-wrap:wrap; justify-content:space-between; align-items:flex-end; gap:16px; border-bottom:2px solid var(--fg); padding-bottom:18px; margin-bottom:24px; }
    .kicker { font-size:11px; letter-spacing:0.06em; text-transform:uppercase; color:var(--muted); margin-bottom:4px; }
    h1 { margin:0; font-size:24px; font-weight:700; letter-spacing:-0.02em; }
    .sub { margin:4px 0 0; color:var(--muted); font-size:13px; }
    .print-btn { padding:8px 14px; font-size:12px; font-weight:600; background:var(--fg); color:#fff; border:none; border-radius:6px; cursor:pointer; }
    .kpi-row { display:grid; grid-template-columns:repeat(auto-fit,minmax(180px,1fr)); gap:12px; margin-bottom:20px; }
    .kpi { border:1px solid var(--line); border-radius:8px; padding:12px 14px; background:var(--soft); }
    .kpi span { display:block; font-size:11px; color:var(--muted); }
    .kpi strong { display:block; margin-top:4px; font-size:18px; font-variant-numeric:tabular-nums; }
    .toc { display:flex; flex-wrap:wrap; gap:10px 18px; padding:10px 0 18px; border-bottom:1px solid var(--line); margin-bottom:24px; font-size:12px; }
    .toc a { color:var(--accent); text-decoration:none; font-weight:500; }
    .chapter { margin-bottom:28px; break-inside:avoid; }
    h2 { font-size:16px; margin:0 0 12px; padding-bottom:6px; border-bottom:1px solid var(--line); }
    h3 { font-size:13px; margin:16px 0 8px; color:var(--muted); }
    .meta-grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(220px,1fr)); gap:10px 16px; margin-bottom:12px; }
    .meta-grid div { border:1px solid var(--line); border-radius:6px; padding:8px 10px; }
    .meta-grid span { display:block; font-size:11px; color:var(--muted); }
    .meta-grid strong { display:block; font-size:13px; margin-top:2px; }
    table { width:100%; border-collapse:collapse; font-size:12.5px; margin-top:6px; }
    th, td { text-align:left; padding:7px 9px; border-bottom:1px solid var(--line); vertical-align:top; }
    th { font-size:11px; color:var(--muted); font-weight:600; background:var(--soft); }
    .num { text-align:right; }
    .mono { font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace; font-variant-numeric:tabular-nums; }
    .state { font-weight:600; font-size:12px; }
    .state-ok { color:var(--ok); }
    .state-warn { color:var(--warn); }
    .state-crit { color:var(--crit); }
    .note-box { border:1px solid var(--line); background:var(--soft); border-radius:8px; padding:12px 14px; margin-bottom:12px; font-size:13px; }
    .steps { margin:8px 0 0 18px; padding:0; }
    .steps li { margin-bottom:8px; }
    code { font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace; font-size:12px; background:var(--soft); border:1px solid var(--line); padding:1px 5px; border-radius:4px; }
    footer { margin-top:36px; padding-top:14px; border-top:1px solid var(--line); font-size:11.5px; color:var(--muted); display:flex; flex-wrap:wrap; justify-content:space-between; gap:8px; }
    @media print {
      body { padding:0; font-size:11pt; }
      .print-btn, .toc { display:none !important; }
      .chapter { break-inside:avoid; }
    }
  </style>
</head>
<body>
  <div class="sheet">
    <header>
      <div>
        <div class="kicker">ArctisOS NAS · ${escapeHtml(profileMeta.label)} · ${escapeHtml(versionLabel)}</div>
        <h1>System-Übergabe- &amp; Gesundheits-Pass</h1>
        <p class="sub">Host: <span class="mono">${escapeHtml(displayHost)}</span> · Erstellt: <span class="mono">${escapeHtml(formattedDate)}</span>${config.redactSensitive ? ` · Datenschutz-Schwärzung aktiv (${redactedFieldCount} Felder)` : ''}</p>
      </div>
      <button type="button" class="print-btn" onclick="window.print()">Drucken / Als PDF speichern</button>
    </header>

    <div class="kpi-row">
      <div class="kpi"><span>Gesamtzustand</span><strong class="mono">${healthScore}/100 · ${healthStatusLabel}</strong></div>
      <div class="kpi"><span>Speicherbelegung</span><strong class="mono">${usedPct} % (${state.pools.length} Pools)</strong></div>
      <div class="kpi"><span>Laufwerke &amp; Max.-Temp.</span><strong class="mono">${state.disks.length} Disks · ${maxTemp} °C</strong></div>
      <div class="kpi"><span>USV &amp; Workloads</span><strong class="mono">${state.upsNut.batteryChargePct} % · ${runningContainers} Ctr / ${runningVms} VMs</strong></div>
    </div>

    <nav class="toc">${tocHtml}</nav>

    ${sectionHtmlParts.join('\n')}

    <footer>
      <span>ArctisOS NAS ${escapeHtml(versionLabel)} · Offline-fähiges Übergabedokument</span>
      <span class="mono">SHA-256 Prüfsiegel: ${sha256Seal}</span>
    </footer>
  </div>
</body>
</html>`;

  const safeHost = state.hostname.replace(/[^a-zA-Z0-9_-]/g, '-').toLowerCase() || 'arctis-nas';
  const suffix = config.redactSensitive ? '-redacted' : '';
  const filename = `arctisos-uebergabepass-${safeHost}-v${ARCTIS_CURRENT_VERSION}${suffix}.html`;

  return {
    html,
    plainTextSummary: `${plainTextSummary}\nSHA-256 Prüfsiegel: ${sha256Seal}`,
    sha256Seal,
    filename,
    sectionCount: enabledSections.length,
    healthScore,
    healthStatusLabel,
    redactedFieldCount,
    generatedAtIso,
  };
}
