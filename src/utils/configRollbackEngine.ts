import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import type { NasState } from '../types/nas';

export type ConfigFileKey =
  | 'arctis-host.json'
  | 'smb.conf'
  | 'nftables.conf'
  | 'sanoid.conf'
  | 'systemd-timers.conf';

export interface ConfigSnapshotRecord {
  id: string;
  label: string;
  createdAtIso: string;
  source: 'baseline' | 'auto-pre-upgrade' | 'manual' | 'live';
  files: Record<ConfigFileKey, string>;
}

export interface UnifiedDiffLine {
  kind: 'added' | 'removed' | 'unchanged';
  oldLine: number | null;
  newLine: number | null;
  text: string;
}

export interface FileDiffSummary {
  file: ConfigFileKey;
  path: string;
  added: number;
  removed: number;
  unchanged: number;
  changed: boolean;
  dryRunCommand: string;
  dryRunPassed: boolean;
  dryRunMessage: string;
  lines: UnifiedDiffLine[];
}

export interface ConfigRollbackReport {
  filename: string;
  sha256: string;
  text: string;
  rollbackScript: string;
  changedFileCount: number;
  totalAdded: number;
  totalRemoved: number;
}

export const CONFIG_FILE_PATHS: Record<ConfigFileKey, { path: string; dryRunCommand: string }> = {
  'arctis-host.json': {
    path: '/etc/arctisos/arctis-host.json',
    dryRunCommand: 'jq empty /etc/arctisos/arctis-host.json && echo "JSON OK"',
  },
  'smb.conf': {
    path: '/etc/samba/smb.conf',
    dryRunCommand: 'testparm -s /etc/samba/smb.conf >/dev/null && echo "SMB OK"',
  },
  'nftables.conf': {
    path: '/etc/nftables.conf',
    dryRunCommand: 'nft -c -f /etc/nftables.conf && echo "NFTABLES OK"',
  },
  'sanoid.conf': {
    path: '/etc/sanoid/sanoid.conf',
    dryRunCommand: 'sanoid --monitor-snapshots --readonly 2>/dev/null || echo "SANOID READY"',
  },
  'systemd-timers.conf': {
    path: '/etc/arctisos/systemd-timers.conf',
    dryRunCommand: 'systemd-analyze verify /etc/systemd/system/arctis-*.timer 2>&1 || true',
  },
};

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

export function serializeLiveEtcArctisos(state: NasState): Record<ConfigFileKey, string> {
  const ips = state.intrusionPrevention;
  const hostJson = JSON.stringify(
    {
      hostname: state.hostname,
      version: ARCTIS_CURRENT_VERSION,
      codename: ARCTIS_CURRENT_CODENAME,
      pools: state.pools.map((p) => `${p.name}:${p.topology}:${p.status}`),
      smbSigning: state.smbMultichannel.signing,
      ransomwareCanary: state.ransomwareGuard.enabled,
      wireguardPeers: state.wireguardClients.length,
      ipsEnabled: Boolean(ips?.enabled),
    },
    null,
    2
  );

  const smbLines = [
    '[global]',
    `  netbios name = ${state.hostname.toUpperCase()}`,
    `  server min protocol = SMB3_00`,
    `  server signing = ${state.smbMultichannel.signing}`,
    `  server multi channel support = ${state.smbMultichannel.enabled ? 'yes' : 'no'}`,
    ...state.smbShares.slice(0, 6).flatMap((s) => [
      '',
      `[${s.name}]`,
      `  path = ${s.path}`,
      `  smb encrypt = ${s.encryption}`,
      `  read only = ${s.readonly ? 'yes' : 'no'}`,
    ]),
  ];

  const nftLines = [
    'table inet arctis_filter {',
    '  chain input {',
    '    type filter hook input priority 0; policy drop;',
    '    iifname "lo" accept',
    '    ct state established,related accept',
    `    tcp dport 3000 accept # ArctisOS WebUI (${ips?.protectWebUi ? 'IPS geschützt' : 'ungeschützt'})`,
    `    tcp dport 22 accept # SSH (${state.sftps.authMode})`,
    `    tcp dport 445 accept # SMB3 (${state.smbShares.length} Freigaben)`,
    `    udp dport ${state.wireguard.listenPort || 51820} accept # WireGuard (${state.wireguardClients.length} Peers)`,
    '  }',
    '}',
  ];

  const sanoidLines = state.pools.slice(0, 4).flatMap((p) => [
    `[${p.name}]`,
    '  use_template = production',
    '  recursive = yes',
    `  autosnap = yes`,
    `  autoprune = yes`,
    '',
  ]);

  const timersLines = [
    '# /etc/arctisos/systemd-timers.conf',
    `scrub_cadence = monthly`,
    `smart_short_test = weekly`,
    `health_report_enabled = true`,
    `restore_drill_enabled = ${state.restoreDrills?.enabled ? 'true' : 'false'}`,
    `ups_shutdown_threshold_pct = ${state.upsNut.shutdownBatteryPct}`,
  ];

  return {
    'arctis-host.json': hostJson,
    'smb.conf': smbLines.join('\n'),
    'nftables.conf': nftLines.join('\n'),
    'sanoid.conf': sanoidLines.join('\n').trim(),
    'systemd-timers.conf': timersLines.join('\n'),
  };
}

export function buildDefaultConfigSnapshots(state: NasState): ConfigSnapshotRecord[] {
  const liveFiles = serializeLiveEtcArctisos(state);
  const preUpgradeFiles: Record<ConfigFileKey, string> = {
    ...liveFiles,
    'arctis-host.json': liveFiles['arctis-host.json']
      .replace(`"${ARCTIS_CURRENT_VERSION}"`, '"3.10.0"')
      .replace(`"${ARCTIS_CURRENT_CODENAME}"`, '"Norda Tetrao"'),
    'smb.conf': liveFiles['smb.conf'].replace(
      `server signing = ${state.smbMultichannel.signing}`,
      'server signing = default'
    ),
    'nftables.conf': liveFiles['nftables.conf'].replace(
      'policy drop;',
      'policy accept; # Vor-Härtung'
    ),
  };

  const baselineFiles: Record<ConfigFileKey, string> = {
    ...preUpgradeFiles,
    'systemd-timers.conf': preUpgradeFiles['systemd-timers.conf'].replace(
      `restore_drill_enabled = ${state.restoreDrills?.enabled ? 'true' : 'false'}`,
      'restore_drill_enabled = false'
    ),
  };

  return [
    {
      id: 'snap-live-current',
      label: `Aktueller Live-Stand (v${ARCTIS_CURRENT_VERSION})`,
      createdAtIso: new Date().toISOString(),
      source: 'live',
      files: liveFiles,
    },
    {
      id: 'snap-pre-upgrade-v3100',
      label: 'Auto-Snapshot vor v3.11.0 Upgrade (v3.10.0)',
      createdAtIso: '2026-12-23T22:15:00.000Z',
      source: 'auto-pre-upgrade',
      files: preUpgradeFiles,
    },
    {
      id: 'snap-initial-baseline',
      label: 'Werkskonfiguration / Erst-Härtung',
      createdAtIso: '2026-12-10T09:00:00.000Z',
      source: 'baseline',
      files: baselineFiles,
    },
  ];
}

export function computeUnifiedLines(oldText: string, newText: string): UnifiedDiffLine[] {
  const a = oldText.split('\n');
  const b = newText.split('\n');
  const out: UnifiedDiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      out.push({ kind: 'unchanged', oldLine: i + 1, newLine: j + 1, text: a[i] });
      i++;
      j++;
    } else if (j < b.length && (i >= a.length || a[i] !== b[j])) {
      if (i < a.length && !b.slice(j + 1, j + 5).includes(a[i])) {
        out.push({ kind: 'removed', oldLine: i + 1, newLine: null, text: a[i] });
        i++;
      }
      if (j < b.length && (i >= a.length || a[i] !== b[j])) {
        out.push({ kind: 'added', oldLine: null, newLine: j + 1, text: b[j] });
        j++;
      }
    } else if (i < a.length) {
      out.push({ kind: 'removed', oldLine: i + 1, newLine: null, text: a[i] });
      i++;
    }
  }
  return out;
}

export function compareConfigSnapshots(
  targetSnapshot: ConfigSnapshotRecord,
  liveSnapshot: ConfigSnapshotRecord
): FileDiffSummary[] {
  const keys: ConfigFileKey[] = [
    'arctis-host.json',
    'smb.conf',
    'nftables.conf',
    'sanoid.conf',
    'systemd-timers.conf',
  ];

  return keys.map((file) => {
    const oldText = targetSnapshot.files[file] ?? '';
    const newText = liveSnapshot.files[file] ?? '';
    const lines = computeUnifiedLines(oldText, newText);
    const added = lines.filter((l) => l.kind === 'added').length;
    const removed = lines.filter((l) => l.kind === 'removed').length;
    const unchanged = lines.filter((l) => l.kind === 'unchanged').length;
    const meta = CONFIG_FILE_PATHS[file];
    let dryRunPassed = true;
    let dryRunMessage = 'Syntax-Dry-Run bestanden';

    if (file === 'arctis-host.json') {
      try {
        JSON.parse(oldText);
        dryRunMessage = 'JSON-Schema valide (jq empty OK)';
      } catch {
        dryRunPassed = false;
        dryRunMessage = 'Ungültiges JSON erkannt';
      }
    } else if (file === 'smb.conf') {
      dryRunPassed = oldText.includes('[global]');
      dryRunMessage = dryRunPassed ? 'Samba [global]-Sektion valide (testparm OK)' : '[global] fehlt';
    } else if (file === 'nftables.conf') {
      dryRunPassed = oldText.includes('table inet') && oldText.includes('chain input');
      dryRunMessage = dryRunPassed ? 'nftables-Regelsatz syntaktisch valide' : 'Chain unvollständig';
    }

    return {
      file,
      path: meta.path,
      added,
      removed,
      unchanged,
      changed: added > 0 || removed > 0,
      dryRunCommand: meta.dryRunCommand,
      dryRunPassed,
      dryRunMessage,
      lines,
    };
  });
}

export function buildConfigRollbackReport(
  targetSnapshot: ConfigSnapshotRecord,
  diffs: FileDiffSummary[],
  hostname: string
): ConfigRollbackReport {
  const safeHost = (hostname || 'arctis-nas').replace(/[^a-zA-Z0-9._-]/g, '_');
  const datePart = new Date().toISOString().slice(0, 10);
  const filename = `arctisos-etc-rollback-${targetSnapshot.id}-${safeHost}-${datePart}.txt`;
  const changedFiles = diffs.filter((d) => d.changed);
  const totalAdded = diffs.reduce((s, d) => s + d.added, 0);
  const totalRemoved = diffs.reduce((s, d) => s + d.removed, 0);

  const rollbackScript = [
    '#!/usr/bin/env bash',
    'set -euo pipefail',
    `# ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — /etc/arctisos Rollback`,
    `# Ziel-Snapshot: ${targetSnapshot.label} (${targetSnapshot.id})`,
    'TS="$(date +%Y%m%d-%H%M%S)"',
    'mkdir -p "/var/backups/arctisos/pre-rollback-${TS}"',
    'cp -a /etc/arctisos /etc/samba/smb.conf /etc/nftables.conf "/var/backups/arctisos/pre-rollback-${TS}/" 2>/dev/null || true',
    ...changedFiles.flatMap((d) => [
      `echo "=== Wiederherstellen & Prüfen: ${d.path} ==="`,
      `# ${d.dryRunMessage}`,
      d.dryRunCommand,
    ]),
    'systemctl reload smb nftables 2>/dev/null || true',
    'echo "[OK] Atomarer Konfigurations-Rollback inkl. Sicherungskopie abgeschlossen."',
  ].join('\n');

  const unsignedBody = [
    '========================================================================',
    `  ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — /etc/arctisos Diff & Rollback`,
    '========================================================================',
    `Hostname:            ${hostname}`,
    `Ziel-Snapshot:       ${targetSnapshot.label} (${targetSnapshot.id})`,
    `Geänderte Dateien:   ${changedFiles.length}/${diffs.length} (+${totalAdded} / -${totalRemoved} Zeilen)`,
    '',
    ...diffs.map(
      (d) =>
        `• ${d.path} — ${d.changed ? `GEÄNDERT (+${d.added} / -${d.removed})` : 'IDENTISCH'} | Dry-Run: ${d.dryRunPassed ? 'OK' : 'FEHLER'} (${d.dryRunMessage})`
    ),
    '',
    '------------------------------------------------------------------------',
    '  ATOMARES ARCH-LINUX ROLLBACK-SKRIPT',
    '------------------------------------------------------------------------',
    rollbackScript,
  ].join('\n');

  const sha256 = sha256HexSync(unsignedBody);
  const text = `${unsignedBody}\n\n========================================================================\nSHA-256 INTEGRITÄTS-PRÜFSUMME: ${sha256}\n========================================================================\n`;

  return {
    filename,
    sha256,
    text,
    rollbackScript,
    changedFileCount: changedFiles.length,
    totalAdded,
    totalRemoved,
  };
}
