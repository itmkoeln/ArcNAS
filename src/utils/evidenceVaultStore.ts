import { ARCTIS_CURRENT_CODENAME, ARCTIS_CURRENT_VERSION } from '../data/releaseHistory';
import { sha256HexSync } from './systemHandoverPassport';

export type EvidenceVaultKind =
  | 'dr-simulator'
  | 'etc-config-diff'
  | 'fleet-compliance'
  | 'compliance-drift'
  | 'preflight-gate'
  | 'sla-ledger'
  | 'raid-planner'
  | 'dataset-tree'
  | 'pacman-cve'
  | 'net-composer'
  | 'zfs-replication'
  | 'compose-studio'
  | 'backup-drill'
  | 'thermal-ups'
  | 'rule-engine'
  | 'proxy-acme'
  | 'protocol-s3'
  | 'rbac-sftp'
  | 'boot-journal'
  | 'power-burnin'
  | 'selfhosted-catalog'
  | 'vfio-studio'
  | 'block-target'
  | 'ha-failover'
  | 'canary-freeze'
  | 'github-ota'
  | 'rclone-cloud'
  | 'kvm-snapshots'
  | 'observability-stack'
  | 'zero-trust-siem'
  | 'live-topology'
  | 'daily-focus'
  | 'snapshot-diff'
  | 'maintenance-autopilot'
  | 'energy-pv'
  | 'fleet-mesh'
  | 'hw-nvme-zfs'
  | 'local-fulltext-search'
  | 'family-quota-shares'
  | 'global-audit-timeline'
  | 'mobile-quick-ops'
  | 'capacity-raid-planner'
  | 'gpu-passthrough-studio'
  | 'compose-proxy-tls'
  | 'dual-nas-failover'
  | 'webhook-notify-router'
  | 'security-hardening-guard'
  | 'airgap-backup-vault'
  | 'disk-migration-wizard'
  | 'live-perf-bottleneck'
  | 'local-media-ocr'
  | 'zfs-tpm-keyescrow'
  | 'client-backup-hub'
  | 'lan-dns-adblock'
  | 'local-registry-mirror'
  | 'kvm-cloudinit-sandbox'
  | 'handover-passport'
  | 'custom';

export interface EvidenceVaultRecord {
  id: string;
  kind: EvidenceVaultKind;
  title: string;
  hostname: string;
  version: string;
  codename: string;
  actor: string;
  createdAtIso: string;
  filename: string;
  summary: string;
  sha256: string;
  contentText: string;
  source: 'local' | 'live-host';
}

export interface EvidenceVaultBundleResult {
  filename: string;
  sha256: string;
  recordCount: number;
  verifiedCount: number;
  text: string;
}

export const EVIDENCE_VAULT_STORAGE_KEY = 'arctis_sha256_evidence_vault_v1';
export const EVIDENCE_VAULT_UPDATED_EVENT = 'arctis:evidence-vault-updated';

export const EVIDENCE_KIND_LABELS: Record<EvidenceVaultKind, string> = {
  'dr-simulator': 'DR-Simulator',
  'etc-config-diff': '/etc Diff & Rollback',
  'fleet-compliance': 'Flotten-Drift',
  'compliance-drift': 'Compliance-Auditor',
  'preflight-gate': 'Pre-Flight-Gate',
  'sla-ledger': 'Uptime & SLA-Ledger',
  'raid-planner': 'RAID- & IOPS-Planer',
  'dataset-tree': 'Dataset-Baum & Zeitstrahl',
  'pacman-cve': 'Pacman & CVE-Radar',
  'net-composer': 'WireGuard & nftables',
  'zfs-replication': 'ZFS-Replikation',
  'compose-studio': 'Docker-Compose-Studio',
  'backup-drill': 'Backup-Restore-Drill',
  'thermal-ups': 'Thermik, Lüfter & USV',
  'rule-engine': 'Wenn-Dann-Regel-Engine',
  'proxy-acme': 'Reverse-Proxy & ACME-TLS',
  'protocol-s3': 'SMB, NFSv4-ACL & S3',
  'rbac-sftp': 'Multi-User-RBAC & SFTP',
  'boot-journal': 'Systemd-Boot & Journald',
  'power-burnin': 'Energie & SMART-Burn-In',
  'selfhosted-catalog': 'Self-Hosted App-Katalog & GPU',
  'vfio-studio': 'IOMMU & VFIO-Passthrough',
  'block-target': 'iSCSI & NVMe-oF Targets',
  'ha-failover': 'Keepalived-VIP & HA-Failover',
  'canary-freeze': 'Ransomware-Canary & Freeze',
  'github-ota': 'GitHub-OTA-Updater',
  'rclone-cloud': 'Rclone & Multi-Cloud-Sync',
  'kvm-snapshots': 'KVM-Snapshots & Cloud-Init',
  'observability-stack': 'Prometheus, Alertmanager & OTel',
  'zero-trust-siem': 'FIDO2, SSH-CA & SIEM-Export',
  'live-topology': 'Interaktive Live-Topologie',
  'daily-focus': 'Alltags-Fokus Bereitschaft',
  'snapshot-diff': 'Snapshot-Diff & Dateisuche',
  'maintenance-autopilot': 'Wartungs- & Selbstheilungs-Autopilot',
  'energy-pv': 'Energie-, Spindown- & PV-Steuerung',
  'fleet-mesh': 'WireGuard-Mesh & Flotten-Update',
  'hw-nvme-zfs': 'NVMe SMART, PCIe & ZFS-ARC',
  'local-fulltext-search': 'Lokale Volltext- & Foto-Suche',
  'family-quota-shares': 'Familien- & Team-Kontingente',
  'global-audit-timeline': 'Live-Aktivitäts- & Audit-Zeitstrahl',
  'mobile-quick-ops': 'Mobile Notfall-Schnellsteuerung',
  'capacity-raid-planner': 'Kapazitäts-, Kosten- & RAID-Planer',
  'gpu-passthrough-studio': 'GPU-Transcoding & Passthrough',
  'compose-proxy-tls': 'Docker-Compose & Reverse-Proxy Auto-TLS',
  'dual-nas-failover': 'Dual-NAS-Failover & Cluster-Quorum',
  'webhook-notify-router': 'Benachrichtigungs- & Webhook-Router',
  'security-hardening-guard': 'Sicherheits-Härtung & Intrusion-Wächter',
  'airgap-backup-vault': '3-2-1 Air-Gap-USB-Tresor',
  'disk-migration-wizard': 'Festplattentausch & NAS-Migration',
  'live-perf-bottleneck': 'Live-Performance & Engpass-Detektor',
  'local-media-ocr': 'Lokale Foto-, Medien- & OCR-Pipeline',
  'zfs-tpm-keyescrow': 'ZFS-Verschlüsselung & TPM2-Escrow',
  'client-backup-hub': 'Time-Machine-, Borg- & Restic-Hub',
  'lan-dns-adblock': 'Heimnetz-DNS, Ad-Blocker & DHCP',
  'local-registry-mirror': 'OCI-Registry, Pacman-Cache & Git-Spiegel',
  'kvm-cloudinit-sandbox': 'KVM-Cloud-Init & Labor-Sandboxes',
  'handover-passport': 'Übergabe-Pass',
  custom: 'Archiv-Nachweis',
};

export function createSeedEvidenceRecords(hostname = 'arctis-nas-01'): EvidenceVaultRecord[] {
  const sampleText = [
    `ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — Initialer Nachweis-Tresor-Anker`,
    `Host: ${hostname}`,
    `Prüfumfang: ZFS/Btrfs Integrität, /etc/arctisos Konfigurations-Anker, Zero-Trust Baseline`,
    `Status: VERIFIZIERT`,
  ].join('\n');
  return [
    {
      id: 'ev-seed-baseline-anchor',
      kind: 'compliance-drift',
      title: 'System-Baseline-Anker (Initial)',
      hostname,
      version: ARCTIS_CURRENT_VERSION,
      codename: ARCTIS_CURRENT_CODENAME,
      actor: 'system',
      createdAtIso: '2026-12-24T07:00:00.000Z',
      filename: `arctisos-baseline-anchor-${hostname}.txt`,
      summary: 'Initialer kryptografischer Referenz-Anker für den zentralen SHA-256 Nachweis-Tresor.',
      sha256: sha256HexSync(sampleText),
      contentText: sampleText,
      source: 'local',
    },
  ];
}

export function loadLocalEvidenceVault(hostname = 'arctis-nas-01'): EvidenceVaultRecord[] {
  if (typeof window === 'undefined') return createSeedEvidenceRecords(hostname);
  try {
    const raw = window.localStorage.getItem(EVIDENCE_VAULT_STORAGE_KEY);
    if (!raw) return createSeedEvidenceRecords(hostname);
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed.filter(
        (item): item is EvidenceVaultRecord =>
          Boolean(item && typeof item.id === 'string' && typeof item.sha256 === 'string' && typeof item.contentText === 'string')
      );
    }
    return createSeedEvidenceRecords(hostname);
  } catch {
    return createSeedEvidenceRecords(hostname);
  }
}

export function saveLocalEvidenceVault(records: EvidenceVaultRecord[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(EVIDENCE_VAULT_STORAGE_KEY, JSON.stringify(records.slice(0, 80)));
    window.dispatchEvent(new CustomEvent(EVIDENCE_VAULT_UPDATED_EVENT, { detail: records }));
  } catch {
    // ignore storage quota errors
  }
}

export function appendEvidenceRecord(
  input: {
    kind: EvidenceVaultKind;
    title: string;
    hostname: string;
    filename: string;
    summary: string;
    contentText: string;
    actor?: string;
    createdAtIso?: string;
    source?: 'local' | 'live-host';
  },
  existingRecords?: EvidenceVaultRecord[]
): { record: EvidenceVaultRecord; records: EvidenceVaultRecord[] } {
  const createdAtIso = input.createdAtIso || new Date().toISOString();
  const sha256 = sha256HexSync(input.contentText);
  const record: EvidenceVaultRecord = {
    id: `ev-${Date.now()}-${sha256.slice(0, 8)}`,
    kind: input.kind,
    title: input.title,
    hostname: input.hostname || 'arctis-nas',
    version: ARCTIS_CURRENT_VERSION,
    codename: ARCTIS_CURRENT_CODENAME,
    actor: input.actor || 'admin',
    createdAtIso,
    filename: input.filename,
    summary: input.summary,
    sha256,
    contentText: input.contentText,
    source: input.source || 'local',
  };
  const current = existingRecords ?? loadLocalEvidenceVault(input.hostname);
  const deduped = current.filter(
    (entry) => !(entry.kind === record.kind && entry.sha256 === record.sha256)
  );
  const records = [record, ...deduped].slice(0, 80);
  if (!existingRecords) {
    saveLocalEvidenceVault(records);
  }
  return { record, records };
}

export function verifyEvidenceRecordIntegrity(record: EvidenceVaultRecord): {
  valid: boolean;
  expectedSha256: string;
  computedSha256: string;
} {
  const computedSha256 = sha256HexSync(record.contentText);
  return {
    valid: computedSha256.toLowerCase() === record.sha256.toLowerCase(),
    expectedSha256: record.sha256,
    computedSha256,
  };
}

export function buildEvidenceVaultBundle(
  records: EvidenceVaultRecord[],
  hostname = 'arctis-nas'
): EvidenceVaultBundleResult {
  const generatedAt = new Date().toISOString();
  let verifiedCount = 0;
  const lines: string[] = [
    '========================================================================',
    `ArctisOS NAS v${ARCTIS_CURRENT_VERSION} (${ARCTIS_CURRENT_CODENAME}) — SHA-256 NACHWEIS-TRESOR BUNDLE`,
    '========================================================================',
    `Host:          ${hostname}`,
    `Erstellt:      ${generatedAt}`,
    `Nachweise:     ${records.length}`,
    '',
    '--- MANIFEST & INTEGRITÄTSPRÜFUNG ---',
  ];

  records.forEach((rec, idx) => {
    const check = verifyEvidenceRecordIntegrity(rec);
    if (check.valid) verifiedCount += 1;
    lines.push(
      `${String(idx + 1).padStart(2, '0')}. [${check.valid ? 'OK' : 'MANIPULIERT'}] ${rec.title} (${EVIDENCE_KIND_LABELS[rec.kind] || rec.kind})`,
      `    ID:        ${rec.id}`,
      `    Zeitpunkt: ${rec.createdAtIso}`,
      `    Datei:     ${rec.filename}`,
      `    SHA-256:   ${rec.sha256}`,
      `    Quelle:    ${rec.source === 'live-host' ? 'Arch-Host Backend' : 'Browser-Tresor'}`,
      `    Hinweis:   ${rec.summary}`,
      ''
    );
  });

  lines.push(
    '--- GESAMT-PRÜFERGEBNIS ---',
    `Verifiziert: ${verifiedCount}/${records.length} Nachweise kryptografisch gültig.`
  );

  const body = lines.join('\n');
  const bundleSha256 = sha256HexSync(body);
  const fullText = `${body}\nBundle-SHA-256: ${bundleSha256}\n`;
  const safeHost = hostname.replace(/[^a-zA-Z0-9._-]/g, '-');
  return {
    filename: `arctisos-evidence-bundle-${safeHost}-${generatedAt.slice(0, 10)}.txt`,
    sha256: bundleSha256,
    recordCount: records.length,
    verifiedCount,
    text: fullText,
  };
}
