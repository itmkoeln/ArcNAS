import type { NavSectionId } from '../types/nas';

export interface DashboardFavoriteItem {
  id: string;
  label: string;
  section: NavSectionId;
  subTab?: string;
  kind?: 'action' | 'module';
  customEvent?: string;
}

export const DASHBOARD_FAVORITES_STORAGE_KEY = 'arctis_dashboard_favorites_v1';

export const DASHBOARD_FAVORITE_CATALOG: DashboardFavoriteItem[] = [
  // 1-Klick Plattform-Schnellaktionen (v3.7–v3.13)
  {
    id: 'fav-split-view',
    label: 'Desktop Split-View (2 Apps)',
    section: 'dashboard',
    kind: 'action',
    customEvent: 'arctis:toggle-split-view',
  },
  {
    id: 'fav-dataset-tree',
    label: 'Dataset-Baum & Zeitstrahl',
    section: 'storage',
    kind: 'action',
    customEvent: 'arctis:open-dataset-tree',
  },
  {
    id: 'fav-pacman-cve',
    label: 'Pacman & CVE-Radar',
    section: 'updates',
    kind: 'action',
    customEvent: 'arctis:open-pacman-cve',
  },
  {
    id: 'fav-net-composer',
    label: 'WireGuard & nftables',
    section: 'network',
    kind: 'action',
    customEvent: 'arctis:open-net-composer',
  },
  {
    id: 'fav-sre-command-center',
    label: 'SRE-Kommandozentrale',
    section: 'operations',
    kind: 'action',
    customEvent: 'arctis:open-sre-command-center',
  },
  {
    id: 'fav-evidence-vault',
    label: 'SHA-256 Nachweis-Tresor',
    section: 'operations',
    kind: 'action',
    customEvent: 'arctis:open-evidence-vault',
  },
  {
    id: 'fav-sla-ledger',
    label: 'Uptime- & SLA-Ledger',
    section: 'operations',
    kind: 'action',
    customEvent: 'arctis:open-sla-ledger',
  },
  {
    id: 'fav-raid-planner',
    label: 'RAID- & IOPS-Planer',
    section: 'storage',
    kind: 'action',
    customEvent: 'arctis:open-raid-planner',
  },
  {
    id: 'fav-dr-simulator',
    label: 'DR-Simulator (SHA-256)',
    section: 'backups',
    kind: 'action',
    customEvent: 'arctis:open-dr-simulator',
  },
  {
    id: 'fav-config-diff',
    label: '/etc/arctisos Diff & Rollback',
    section: 'system',
    kind: 'action',
    customEvent: 'arctis:open-config-diff-rollback',
  },
  {
    id: 'fav-fleet-compliance',
    label: 'Flotten-Drift-Matrix',
    section: 'operations',
    kind: 'action',
    customEvent: 'arctis:open-fleet-compliance',
  },
  {
    id: 'fav-compliance-drift',
    label: 'Compliance & Drift',
    section: 'dashboard',
    kind: 'action',
    customEvent: 'arctis:open-compliance-drift',
  },
  {
    id: 'fav-preflight-gate',
    label: 'Pre-Flight-Gate',
    section: 'updates',
    kind: 'action',
    customEvent: 'arctis:open-maintenance-preflight',
  },
  {
    id: 'fav-incident-runbooks',
    label: 'Notfall-Runbooks',
    section: 'operations',
    kind: 'action',
    customEvent: 'arctis:open-incident-runbooks',
  },
  {
    id: 'fav-handover-passport',
    label: 'Übergabe-Pass (HTML)',
    section: 'system',
    kind: 'action',
    customEvent: 'arctis:open-handover-passport',
  },
  {
    id: 'fav-zfs-replication',
    label: 'ZFS-Replikation (Syncoid)',
    section: 'snapshots',
    kind: 'action',
    customEvent: 'arctis:open-zfs-replication',
  },
  {
    id: 'fav-compose-studio',
    label: 'Compose-Studio & Rollback',
    section: 'docker',
    kind: 'action',
    customEvent: 'arctis:open-compose-studio',
  },
  {
    id: 'fav-backup-drill',
    label: 'Backup-Restore-Drill',
    section: 'backups',
    kind: 'action',
    customEvent: 'arctis:open-backup-drill',
  },
  {
    id: 'fav-thermal-ups',
    label: 'Lüfterkurve & USV-Guard',
    section: 'sensors',
    kind: 'action',
    customEvent: 'arctis:open-thermal-ups',
  },
  {
    id: 'fav-rule-engine',
    label: 'Wenn-Dann-Regel-Engine',
    section: 'operations',
    kind: 'action',
    customEvent: 'arctis:open-rule-engine',
  },
  {
    id: 'fav-proxy-acme',
    label: 'Reverse-Proxy & ACME-TLS',
    section: 'network',
    kind: 'action',
    customEvent: 'arctis:open-proxy-acme-studio',
  },
  {
    id: 'fav-protocol-s3',
    label: 'SMB, NFSv4-ACL & S3',
    section: 'shares',
    kind: 'action',
    customEvent: 'arctis:open-protocol-s3-studio',
  },
  {
    id: 'fav-rbac-sftp',
    label: 'RBAC, TTL-Shares & SFTP',
    section: 'security',
    kind: 'action',
    customEvent: 'arctis:open-rbac-sftp-manager',
  },
  {
    id: 'fav-boot-journal',
    label: 'Systemd-Boot & Journald',
    section: 'operations',
    kind: 'action',
    customEvent: 'arctis:open-boot-journal-analyzer',
  },
  {
    id: 'fav-power-burnin',
    label: 'Energie & SMART-Burn-In',
    section: 'sensors',
    kind: 'action',
    customEvent: 'arctis:open-power-burnin-lab',
  },
  {
    id: 'fav-selfhosted-catalog',
    label: 'Self-Hosted Apps & GPU',
    section: 'docker',
    kind: 'action',
    customEvent: 'arctis:open-selfhosted-catalog',
  },
  {
    id: 'fav-vfio-studio',
    label: 'IOMMU & VFIO-Passthrough',
    section: 'virtualization',
    kind: 'action',
    customEvent: 'arctis:open-vfio-studio',
  },
  {
    id: 'fav-block-target',
    label: 'iSCSI & NVMe-oF Targets',
    section: 'storage',
    kind: 'action',
    customEvent: 'arctis:open-block-target',
  },
  {
    id: 'fav-ha-failover',
    label: 'Keepalived-VIP & HA',
    section: 'network',
    kind: 'action',
    customEvent: 'arctis:open-ha-failover',
  },
  {
    id: 'fav-canary-freeze',
    label: 'Ransomware-Canary-Wächter',
    section: 'security',
    kind: 'action',
    customEvent: 'arctis:open-canary-freeze',
  },
  {
    id: 'fav-github-ota',
    label: 'GitHub-OTA-Updater',
    section: 'updates',
    kind: 'action',
    customEvent: 'arctis:open-github-ota',
  },
  {
    id: 'fav-rclone-cloud',
    label: 'Rclone & S3 Multi-Cloud',
    section: 'backups',
    kind: 'action',
    customEvent: 'arctis:open-rclone-cloud',
  },
  {
    id: 'fav-kvm-snapshots',
    label: 'KVM-Snapshots & Cloud-Init',
    section: 'virtualization',
    kind: 'action',
    customEvent: 'arctis:open-kvm-snapshots',
  },
  {
    id: 'fav-observability-stack',
    label: 'Prometheus & OTel Studio',
    section: 'operations',
    kind: 'action',
    customEvent: 'arctis:open-observability-stack',
  },
  {
    id: 'fav-zero-trust-siem',
    label: 'FIDO2, SSH-CA & SIEM',
    section: 'security',
    kind: 'action',
    customEvent: 'arctis:open-zero-trust-siem',
  },
  {
    id: 'fav-live-topology',
    label: 'Live-Topologie Karte',
    section: 'dashboard',
    kind: 'action',
    customEvent: 'arctis:open-live-topology',
  },
  {
    id: 'fav-snapshot-diff',
    label: 'Snapshot-Diff Dateisuche',
    section: 'snapshots',
    kind: 'action',
    customEvent: 'arctis:open-snapshot-diff',
  },
  {
    id: 'fav-maintenance-autopilot',
    label: 'Wartungs-Autopilot',
    section: 'system',
    kind: 'action',
    customEvent: 'arctis:open-maintenance-autopilot',
  },
  {
    id: 'fav-energy-pv',
    label: 'Energie, Spindown & PV',
    section: 'sensors',
    kind: 'action',
    customEvent: 'arctis:open-energy-pv',
  },
  {
    id: 'fav-fleet-mesh',
    label: 'WireGuard-Mesh Flotte',
    section: 'network',
    kind: 'action',
    customEvent: 'arctis:open-fleet-mesh',
  },
  {
    id: 'fav-hw-nvme-zfs',
    label: 'NVMe, PCIe & ZFS-ARC',
    section: 'smartctl',
    kind: 'action',
    customEvent: 'arctis:open-hw-nvme-zfs',
  },
  {
    id: 'fav-local-search',
    label: 'Lokale Volltextsuche',
    section: 'files',
    kind: 'action',
    customEvent: 'arctis:open-local-search',
  },
  {
    id: 'fav-family-quotas',
    label: 'Familien- & Team-Kontingente',
    section: 'shares',
    kind: 'action',
    customEvent: 'arctis:open-family-quotas',
  },
  {
    id: 'fav-activity-timeline',
    label: 'Live-Aktivitäts-Zeitstrahl',
    section: 'operations',
    kind: 'action',
    customEvent: 'arctis:open-activity-timeline',
  },
  {
    id: 'fav-capacity-raid-planner',
    label: 'Kapazitäts- & RAID-Planer',
    section: 'storage',
    kind: 'action',
    customEvent: 'arctis:open-capacity-raid-planner',
  },
  {
    id: 'fav-gpu-passthrough',
    label: 'GPU & Passthrough',
    section: 'docker',
    kind: 'action',
    customEvent: 'arctis:open-gpu-passthrough',
  },
  {
    id: 'fav-compose-proxy-tls',
    label: 'Compose & Auto-TLS',
    section: 'docker',
    kind: 'action',
    customEvent: 'arctis:open-compose-proxy-tls',
  },
  {
    id: 'fav-dual-nas-failover',
    label: 'Dual-NAS Failover & DR',
    section: 'operations',
    kind: 'action',
    customEvent: 'arctis:open-dual-nas-failover',
  },
  {
    id: 'fav-webhook-router',
    label: 'Webhook- & Alarm-Router',
    section: 'sensors',
    kind: 'action',
    customEvent: 'arctis:open-webhook-router',
  },
  {
    id: 'fav-security-hardening',
    label: 'Sicherheits-Härtung',
    section: 'security',
    kind: 'action',
    customEvent: 'arctis:open-security-hardening',
  },
  {
    id: 'fav-airgap-vault',
    label: '3-2-1 Air-Gap-Tresor',
    section: 'backups',
    kind: 'action',
    customEvent: 'arctis:open-airgap-vault',
  },
  {
    id: 'fav-disk-migration',
    label: 'Disk-Tausch & Migration',
    section: 'storage',
    kind: 'action',
    customEvent: 'arctis:open-disk-migration',
  },
  {
    id: 'fav-live-perf',
    label: 'Performance-Engpass',
    section: 'network',
    kind: 'action',
    customEvent: 'arctis:open-live-perf',
  },
  {
    id: 'fav-local-media-ocr',
    label: 'Foto- & OCR-Pipeline',
    section: 'files',
    kind: 'action',
    customEvent: 'arctis:open-local-media-ocr',
  },
  {
    id: 'fav-zfs-tpm-keyescrow',
    label: 'ZFS-TPM2 & Key-Escrow',
    section: 'storage',
    kind: 'action',
    customEvent: 'arctis:open-zfs-tpm-keyescrow',
  },
  {
    id: 'fav-client-backup-hub',
    label: 'Client-Backup-Hub',
    section: 'backups',
    kind: 'action',
    customEvent: 'arctis:open-client-backup-hub',
  },
  {
    id: 'fav-lan-dns-adblock',
    label: 'Heimnetz-DNS & Adblock',
    section: 'network',
    kind: 'action',
    customEvent: 'arctis:open-lan-dns-adblock',
  },
  {
    id: 'fav-local-registry-mirror',
    label: 'OCI-Registry & Cache',
    section: 'docker',
    kind: 'action',
    customEvent: 'arctis:open-local-registry-mirror',
  },
  {
    id: 'fav-kvm-cloudinit-sandbox',
    label: 'KVM-Cloud-Init-Labor',
    section: 'virtualization',
    kind: 'action',
    customEvent: 'arctis:open-kvm-cloudinit-sandbox',
  },

  // Direkte Fachmodul-Favoriten
  { id: 'fav-storage', label: 'Speicher-Pools', section: 'storage', subTab: 'pools', kind: 'module' },
  { id: 'fav-drive-bays', label: 'Drive-Bay & S.M.A.R.T.', section: 'smartctl', subTab: 'drive-bays', kind: 'module' },
  { id: 'fav-timemachine', label: 'Konfig-Zeitreise', section: 'system', subTab: 'timemachine', kind: 'module' },
  { id: 'fav-iso', label: 'Arch ISO Studio', section: 'isobuilder', kind: 'module' },
  { id: 'fav-shares', label: 'Freigaben (SMB/NFS)', section: 'shares', kind: 'module' },
  { id: 'fav-snapshots', label: 'Snapshots & Boot-BEs', section: 'snapshots', kind: 'module' },
  { id: 'fav-backups', label: 'Cloud & Backup', section: 'backups', kind: 'module' },
  { id: 'fav-docker', label: 'Docker & Apps', section: 'docker', kind: 'module' },
  { id: 'fav-network', label: 'Netzwerk & VPN', section: 'network', kind: 'module' },
  { id: 'fav-updates', label: 'Updates & Pre-Flight', section: 'updates', kind: 'module' },
  { id: 'fav-sensors', label: 'Sensoren & Alarme', section: 'sensors', kind: 'module' },
  { id: 'fav-files', label: 'Dateimanager', section: 'files', kind: 'module' },
  { id: 'fav-terminal', label: 'Web-Terminal', section: 'terminal', kind: 'module' },
  { id: 'fav-fleet', label: 'Multi-NAS Flotte', section: 'operations', subTab: 'fleet', kind: 'module' },
  { id: 'fav-private-safe', label: 'Private Tresore', section: 'files', subTab: 'private-safe', kind: 'module' },
  { id: 'fav-veracrypt', label: 'VeraCrypt & Bitwarden', section: 'storage', subTab: 'veracrypt', kind: 'module' },
  { id: 'fav-security-advisor', label: 'Sicherheits-Berater', section: 'identity', subTab: 'security-advisor', kind: 'module' },
  { id: 'fav-audit-log', label: 'Audit-Log', section: 'identity', subTab: 'audit-log', kind: 'module' },
  { id: 'fav-syslog', label: 'Syslog-Zentrale', section: 'operations', subTab: 'syslog-server', kind: 'module' },
  { id: 'fav-zerotier', label: 'ZeroTier Mesh', section: 'network', subTab: 'zerotier', kind: 'module' },
  { id: 'fav-k3s', label: 'K3s Cluster', section: 'docker', subTab: 'k3s', kind: 'module' },
  { id: 'fav-v2v', label: 'V2V-Migration', section: 'virtualization', subTab: 'v2v-migration', kind: 'module' },
  { id: 'fav-pwm-fans', label: 'PWM-Lüfterkurven', section: 'operations', subTab: 'energy-profile', kind: 'module' },
  { id: 'fav-ssd-tiering', label: 'SSD-Cache-Tiering', section: 'storage', subTab: 'ssd-tiering', kind: 'module' },
  { id: 'fav-media-gallery', label: 'Medien-Galerie', section: 'files', subTab: 'gallery', kind: 'module' },
  { id: 'fav-downloads', label: 'Download-Station', section: 'files', subTab: 'downloads', kind: 'module' },
  { id: 'fav-print-scan', label: 'Druck- & Scan-Hub', section: 'shares', subTab: 'print-scan', kind: 'module' },
];

export const DEFAULT_FAVORITE_IDS: string[] = [
  'fav-sre-command-center',
  'fav-dr-simulator',
  'fav-config-diff',
  'fav-fleet-compliance',
  'fav-storage',
  'fav-drive-bays',
  'fav-timemachine',
  'fav-iso',
  'fav-files',
  'fav-terminal',
];

export function loadDashboardFavorites(): string[] {
  if (typeof window === 'undefined') return DEFAULT_FAVORITE_IDS;
  try {
    const raw = window.localStorage.getItem(DASHBOARD_FAVORITES_STORAGE_KEY);
    if (!raw) return DEFAULT_FAVORITE_IDS;
    const parsed = JSON.parse(raw);
    const validIds = new Set(DASHBOARD_FAVORITE_CATALOG.map((f) => f.id));
    if (Array.isArray(parsed)) {
      const cleaned = parsed.filter((id): id is string => typeof id === 'string' && validIds.has(id));
      if (cleaned.length > 0) return cleaned;
    }
    return DEFAULT_FAVORITE_IDS;
  } catch {
    return DEFAULT_FAVORITE_IDS;
  }
}

export function saveDashboardFavorites(ids: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(DASHBOARD_FAVORITES_STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // ignore storage quota errors
  }
}

export function toggleFavoriteSelection(currentIds: string[], targetId: string): string[] {
  const exists = currentIds.includes(targetId);
  if (exists) {
    return currentIds.length > 1 ? currentIds.filter((id) => id !== targetId) : currentIds;
  }
  return [...currentIds, targetId];
}

export function moveFavoriteId(
  currentIds: string[],
  targetId: string,
  direction: 'left' | 'right'
): string[] {
  const idx = currentIds.indexOf(targetId);
  if (idx < 0) return currentIds;
  const swapIdx = direction === 'left' ? idx - 1 : idx + 1;
  if (swapIdx < 0 || swapIdx >= currentIds.length) return currentIds;
  const copy = [...currentIds];
  const tmp = copy[idx];
  copy[idx] = copy[swapIdx];
  copy[swapIdx] = tmp;
  return copy;
}
