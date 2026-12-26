import type { NasState, NavSectionId } from '../types/nas';
import {
  DASHBOARD_FAVORITE_CATALOG,
  type DashboardFavoriteItem,
} from './dashboardFavoritesStore';

export type CircleDockMode = 'first-run' | 'recent' | 'favorites' | 'stacks';
export type CircleDockGlassPreset = 'frost' | 'crystal' | 'obsidian';

export type CircleDockIconKey =
  | 'storage'
  | 'users'
  | 'backup'
  | 'shield'
  | 'calculator'
  | 'iso'
  | 'sre'
  | 'files'
  | 'terminal'
  | 'shares'
  | 'snapshots'
  | 'network'
  | 'docker'
  | 'sensors'
  | 'updates'
  | 'system'
  | 'vault'
  | 'sla'
  | 'dr'
  | 'diff'
  | 'fleet'
  | 'folder'
  | 'split'
  | 'tree'
  | 'cve'
  | 'wireguard'
  | 'dashboard';

export interface CircleDockItem {
  id: string;
  label: string;
  shortLabel: string;
  description: string;
  section: NavSectionId;
  subTab?: string;
  customEvent?: string;
  iconKey: CircleDockIconKey;
  kind: 'first-run' | 'recent' | 'favorite' | 'stack-folder' | 'stack-item';
  subRingId?: string;
  hits?: number;
  visitedAt?: string;
  completed?: boolean;
}

export interface CircleDockSubRing {
  id: string;
  label: string;
  shortLabel: string;
  description: string;
  iconKey: CircleDockIconKey;
  items: CircleDockItem[];
}

export interface CircleDockRecentEntry {
  id: string;
  label: string;
  section: NavSectionId;
  subTab?: string;
  customEvent?: string;
  visitedAt: string;
  hits: number;
}

export interface CircleDockHudMetrics {
  cpuPct: number;
  ramPct: number;
  poolPct: number;
  maxTempC: number;
  onlinePools: number;
  totalPools: number;
  statusLevel: 'ok' | 'warn' | 'critical';
}

export interface CircleDockState {
  mode: CircleDockMode;
  xPct: number;
  yPct: number;
  rotationDeg: number;
  visible: boolean;
  collapsed: boolean;
  hudEnabled: boolean;
  glassPreset: CircleDockGlassPreset;
  activeSubRingId: string | null;
  loginCount: number;
  firstRunCompletedSteps: string[];
  favoriteIds: string[];
  recentItems: CircleDockRecentEntry[];
}

export const CIRCLE_DOCK_STORAGE_KEY = 'arctis_circle_dock_state_v1';
export const CIRCLE_DOCK_UPDATED_EVENT = 'arctis:circle-dock-updated';

export const CIRCLE_DOCK_SUBRINGS: CircleDockSubRing[] = [
  {
    id: 'stack-storage',
    label: 'Speicher & ZFS',
    shortLabel: 'Speicher',
    description: 'Pools, Dataset-Baum, Snapshot-Zeitstrahl, RAID-Planer & SMART-Diagnose.',
    iconKey: 'storage',
    items: [
      {
        id: 'st-dataset-tree',
        label: 'Dataset-Baum & Zeitstrahl',
        shortLabel: 'Datasets',
        description: 'Interaktiver ZFS/Btrfs-Baum mit Live-Quotas, Kompression & Snapshot-Timeline.',
        section: 'storage',
        customEvent: 'arctis:open-dataset-tree',
        iconKey: 'tree',
        kind: 'stack-item',
      },
      {
        id: 'st-pools',
        label: 'Speicher-Pools',
        shortLabel: 'Pools',
        description: 'ZFS/Btrfs Pools, VDEVs, Scrub-Steuerung und Spezial-VDEVs verwalten.',
        section: 'storage',
        subTab: 'pools',
        iconKey: 'storage',
        kind: 'stack-item',
      },
      {
        id: 'st-snapshots',
        label: 'Snapshot Replication',
        shortLabel: 'Snapshots',
        description: 'Zeitgesteuerte ZFS- und Btrfs-Snapshots sowie Boot-Environments.',
        section: 'snapshots',
        iconKey: 'snapshots',
        kind: 'stack-item',
      },
      {
        id: 'st-raid-planner',
        label: 'RAID- & IOPS-Planer',
        shortLabel: 'RAID',
        description: 'Nutzbare TiB, Ausfalltoleranz, 4K-IOPS und ZFS-ARC vorab berechnen.',
        section: 'storage',
        customEvent: 'arctis:open-raid-planner',
        iconKey: 'calculator',
        kind: 'stack-item',
      },
      {
        id: 'st-smartctl',
        label: 'SMART & NVMe',
        shortLabel: 'SMART',
        description: 'Laufwerkstemperaturen, Verschleißwerte und Selbsttests prüfen.',
        section: 'smartctl',
        iconKey: 'sensors',
        kind: 'stack-item',
      },
      {
        id: 'st-backups',
        label: '3-2-1 Backup',
        shortLabel: 'Backup',
        description: 'Cloud-Tresor, ZFS-Send/Receive und USB-Kaltbackup koordinieren.',
        section: 'backups',
        iconKey: 'backup',
        kind: 'stack-item',
      },
      {
        id: 'st-zfs-repl',
        label: 'ZFS-Replikation',
        shortLabel: 'Syncoid',
        description: 'SSH/Syncoid Offsite-Sync-Planer mit ZFS-Bookmarks & systemd-Timern.',
        section: 'snapshots',
        customEvent: 'arctis:open-zfs-replication',
        iconKey: 'snapshots',
        kind: 'stack-item',
      },
      {
        id: 'st-backup-drill',
        label: 'Restore-Drill',
        shortLabel: 'Drill',
        description: 'Automatisierter ZFS/Borg/Restic Prüfsummen-Restore-Test.',
        section: 'backups',
        customEvent: 'arctis:open-backup-drill',
        iconKey: 'vault',
        kind: 'stack-item',
      },
      {
        id: 'st-zfs-tpm-keyescrow',
        label: 'ZFS-TPM2 & Key-Escrow',
        shortLabel: 'TPM2/ZFS',
        description: 'Native ZFS-Verschlüsselung, TPM2-PCR-Autounlock und Key-Escrow-Studio.',
        section: 'storage',
        customEvent: 'arctis:open-zfs-tpm-keyescrow',
        iconKey: 'shield',
        kind: 'stack-item',
      },
      {
        id: 'st-client-backup-hub',
        label: 'Client-Backup-Zentrale',
        shortLabel: 'Client-Bkp',
        description: 'Time Machine (SMB), BorgBackup und Restic Client-Backups mit Quotas.',
        section: 'backups',
        customEvent: 'arctis:open-client-backup-hub',
        iconKey: 'backup',
        kind: 'stack-item',
      },
    ],
  },
  {
    id: 'stack-security',
    label: 'Sicherheit & Netz',
    shortLabel: 'Netz & Sec',
    description: 'WireGuard-Komposer, nftables, Pacman/CVE-Radar & Zero-Trust-Audit.',
    iconKey: 'wireguard',
    items: [
      {
        id: 'sec-net-composer',
        label: 'WireGuard & nftables',
        shortLabel: 'WG / nft',
        description: 'Peer-Matrix, QR-Code-Generator und visueller nftables-Regelkomposer.',
        section: 'network',
        customEvent: 'arctis:open-net-composer',
        iconKey: 'wireguard',
        kind: 'stack-item',
      },
      {
        id: 'sec-pacman-cve',
        label: 'Pacman & CVE-Radar',
        shortLabel: 'CVE-Radar',
        description: 'Arch-Sicherheitspatches mit 1-Klick-Pre-Update-Snapshot absichern.',
        section: 'updates',
        customEvent: 'arctis:open-pacman-cve',
        iconKey: 'cve',
        kind: 'stack-item',
      },
      {
        id: 'sec-defense',
        label: 'Sicherheits-Abwehr',
        shortLabel: 'Abwehr',
        description: 'IPS/Fail2ban, Ransomware-WORM-Schutz und Firewall-Härtung.',
        section: 'security',
        iconKey: 'shield',
        kind: 'stack-item',
      },
      {
        id: 'sec-identity',
        label: 'Zero-Trust & 2FA',
        shortLabel: 'Identität',
        description: 'Benutzer, PAM/LDAP, Passkeys, TOTP und aktive Sitzungen.',
        section: 'identity',
        iconKey: 'users',
        kind: 'stack-item',
      },
      {
        id: 'sec-network',
        label: 'Netzwerk & VPN',
        shortLabel: 'Netzwerk',
        description: 'Bonds, VLANs, Multichannel-SMB, Tailscale und DNS-Filter.',
        section: 'network',
        iconKey: 'network',
        kind: 'stack-item',
      },
      {
        id: 'sec-lan-dns-adblock',
        label: 'Heimnetz-DNS & Adblock',
        shortLabel: 'LAN-DNS',
        description: 'Split-Horizon-DNS, Werbeblocker, DoT/DoH und DHCP-Reservierungen.',
        section: 'network',
        customEvent: 'arctis:open-lan-dns-adblock',
        iconKey: 'network',
        kind: 'stack-item',
      },
    ],
  },
  {
    id: 'stack-sre',
    label: 'SRE & Audit',
    shortLabel: 'SRE Hub',
    description: 'Kommandozentrale, Nachweis-Tresor, SLA-Ledger, DR-Simulator & /etc-Diff.',
    iconKey: 'sre',
    items: [
      {
        id: 'sre-hub',
        label: 'SRE-Kommandozentrale',
        shortLabel: 'SRE Hub',
        description: 'Alle Governance-, DR-, SLA-, RAID- und Audit-Werkzeuge zentral gebündelt.',
        section: 'operations',
        customEvent: 'arctis:open-sre-command-center',
        iconKey: 'sre',
        kind: 'stack-item',
      },
      {
        id: 'sre-vault',
        label: 'SHA-256 Nachweis-Tresor',
        shortLabel: 'Tresor',
        description: 'Signierte Audit-Berichte prüfen, durchsuchen und als Bundle exportieren.',
        section: 'operations',
        customEvent: 'arctis:open-evidence-vault',
        iconKey: 'vault',
        kind: 'stack-item',
      },
      {
        id: 'sre-sla',
        label: 'Uptime & SLA-Ledger',
        shortLabel: 'SLA',
        description: 'Verfügbarkeits-Budget und automatische Anomalie-Korrelation.',
        section: 'operations',
        customEvent: 'arctis:open-sla-ledger',
        iconKey: 'sla',
        kind: 'stack-item',
      },
      {
        id: 'sre-dr',
        label: 'DR Bare-Metal Simulator',
        shortLabel: 'DR-Plan',
        description: 'Ernstfall-Szenarien (Boot-NVMe, Ransomware, Standort) durchspielen.',
        section: 'operations',
        customEvent: 'arctis:open-dr-simulator',
        iconKey: 'dr',
        kind: 'stack-item',
      },
      {
        id: 'sre-diff',
        label: '/etc Diff & Rollback',
        shortLabel: '/etc-Diff',
        description: 'Konfigurations-Snapshots vergleichen und Dry-Run validieren.',
        section: 'operations',
        customEvent: 'arctis:open-config-diff-rollback',
        iconKey: 'diff',
        kind: 'stack-item',
      },
      {
        id: 'sre-fleet',
        label: 'Flotten-Drift-Matrix',
        shortLabel: 'Flotte',
        description: 'Compliance-Abweichungen über mehrere ArctisOS-Knoten vergleichen.',
        section: 'operations',
        customEvent: 'arctis:open-fleet-compliance',
        iconKey: 'fleet',
        kind: 'stack-item',
      },
    ],
  },
  {
    id: 'stack-ops',
    label: 'Workspace & Apps',
    shortLabel: 'Workspace',
    description: 'Desktop Split-View, Docker, Dateien, Web-Terminal & Live-Sensoren.',
    iconKey: 'split',
    items: [
      {
        id: 'ops-split-view',
        label: 'Desktop Split-View',
        shortLabel: 'Split-View',
        description: 'Zwei ArctisOS-Apps gleichzeitig nebeneinander öffnen (Alt+S).',
        section: 'dashboard',
        customEvent: 'arctis:toggle-split-view',
        iconKey: 'split',
        kind: 'stack-item',
      },
      {
        id: 'ops-docker',
        label: 'Docker & App-Stacks',
        shortLabel: 'Docker',
        description: 'Container, Compose-Stacks, Volumes und GPU-Transcoding.',
        section: 'docker',
        iconKey: 'docker',
        kind: 'stack-item',
      },
      {
        id: 'ops-files',
        label: 'Web-Dateimanager',
        shortLabel: 'Dateien',
        description: 'Dateien, POSIX-ACLs, Freigabelinks und Snapshot-Wiederherstellung.',
        section: 'files',
        iconKey: 'files',
        kind: 'stack-item',
      },
      {
        id: 'ops-terminal',
        label: 'Web-Terminal',
        shortLabel: 'Terminal',
        description: 'Interaktive Arch-Shell und Live-Diagnose direkt im Browser.',
        section: 'terminal',
        iconKey: 'terminal',
        kind: 'stack-item',
      },
      {
        id: 'ops-sensors',
        label: 'Sensoren & Lüfter',
        shortLabel: 'Sensoren',
        description: 'Echtzeit-Temperaturen, PWM-Kurven und Stromverbrauch.',
        section: 'sensors',
        iconKey: 'sensors',
        kind: 'stack-item',
      },
      {
        id: 'ops-compose-studio',
        label: 'Compose-Studio',
        shortLabel: 'Compose',
        description: 'Visueller Docker-Compose-Editor mit Live-Logs & Rollback.',
        section: 'docker',
        customEvent: 'arctis:open-compose-studio',
        iconKey: 'docker',
        kind: 'stack-item',
      },
      {
        id: 'ops-thermal-ups',
        label: 'Thermik & USV',
        shortLabel: 'Lüfter/USV',
        description: 'PWM-Lüfterkurven & NUT USV-Notabschaltungs-Steuerung.',
        section: 'sensors',
        customEvent: 'arctis:open-thermal-ups',
        iconKey: 'sensors',
        kind: 'stack-item',
      },
      {
        id: 'ops-rule-engine',
        label: 'Regel-Engine',
        shortLabel: 'Regeln',
        description: 'Wenn-Dann-Regeln für automatische NAS-Aktionen & Dry-Run.',
        section: 'operations',
        customEvent: 'arctis:open-rule-engine',
        iconKey: 'sre',
        kind: 'stack-item',
      },
      {
        id: 'ops-proxy-acme',
        label: 'Proxy & ACME',
        shortLabel: 'Proxy',
        description: 'Reverse-Proxy-Routen (Caddy/Traefik/Nginx) & Wildcard-TLS.',
        section: 'network',
        customEvent: 'arctis:open-proxy-acme-studio',
        iconKey: 'network',
        kind: 'stack-item',
      },
      {
        id: 'ops-protocol-s3',
        label: 'SMB, ACL & S3',
        shortLabel: 'SMB/S3',
        description: 'SMB3-Multichannel, NFSv4-ACLs & MinIO/Garage WORM-Buckets.',
        section: 'shares',
        customEvent: 'arctis:open-protocol-s3-studio',
        iconKey: 'shares',
        kind: 'stack-item',
      },
      {
        id: 'ops-rbac-sftp',
        label: 'RBAC & SFTP',
        shortLabel: 'RBAC',
        description: 'Multi-User-Rollen, Zeit-Freigaben & SFTP-Chroot-Jails.',
        section: 'security',
        customEvent: 'arctis:open-rbac-sftp-manager',
        iconKey: 'users',
        kind: 'stack-item',
      },
      {
        id: 'ops-boot-journal',
        label: 'Boot & Journald',
        shortLabel: 'Journald',
        description: 'Systemd Boot-Wasserfall & korrelierte Journald-Anomalien.',
        section: 'operations',
        customEvent: 'arctis:open-boot-journal-analyzer',
        iconKey: 'sre',
        kind: 'stack-item',
      },
      {
        id: 'ops-power-burnin',
        label: 'Energie & Burn-In',
        shortLabel: 'Energie',
        description: 'Watt/€-Stromkosten, Spindown & SMART/badblocks Burn-In-Labor.',
        section: 'sensors',
        customEvent: 'arctis:open-power-burnin-lab',
        iconKey: 'sensors',
        kind: 'stack-item',
      },
      {
        id: 'ops-selfhosted-catalog',
        label: 'App-Katalog & GPU',
        shortLabel: 'Apps/GPU',
        description: 'One-Click Immich, Jellyfin, Ollama & Nextcloud mit ZFS & QuickSync/NVENC.',
        section: 'docker',
        customEvent: 'arctis:open-selfhosted-catalog',
        iconKey: 'docker',
        kind: 'stack-item',
      },
      {
        id: 'ops-vfio-studio',
        label: 'IOMMU & VFIO',
        shortLabel: 'VFIO',
        description: 'GPU/HBA-Passthrough, IOMMU-Gruppen-Isolation & Host-Boot-Schutz.',
        section: 'virtualization',
        customEvent: 'arctis:open-vfio-studio',
        iconKey: 'system',
        kind: 'stack-item',
      },
      {
        id: 'ops-block-target',
        label: 'iSCSI & NVMe-oF',
        shortLabel: 'Block-SAN',
        description: 'ZVOL-LUNs & NVMe-oF-Subsysteme mit CHAP & ACLs für Proxmox/ESXi.',
        section: 'storage',
        customEvent: 'arctis:open-block-target',
        iconKey: 'storage',
        kind: 'stack-item',
      },
      {
        id: 'ops-ha-failover',
        label: 'HA-Failover VIP',
        shortLabel: 'HA-VIP',
        description: 'Keepalived VRRP-VIP, Quorum-Split-Brain-Schutz & Failover-Drill.',
        section: 'network',
        customEvent: 'arctis:open-ha-failover',
        iconKey: 'network',
        kind: 'stack-item',
      },
      {
        id: 'ops-canary-freeze',
        label: 'Canary & Freeze',
        shortLabel: 'Canary',
        description: 'Ransomware-Köderdateien mit automatischem ZFS-Snapshot-Freeze.',
        section: 'security',
        customEvent: 'arctis:open-canary-freeze',
        iconKey: 'shield',
        kind: 'stack-item',
      },
      {
        id: 'ops-github-ota',
        label: 'GitHub-OTA-Updater',
        shortLabel: 'GitHub OTA',
        description: 'Mainline-/Stable-Check gegen itmkoeln/ArcNAS mit SHA-256 & 1-Klick-Rollback.',
        section: 'updates',
        customEvent: 'arctis:open-github-ota',
        iconKey: 'updates',
        kind: 'stack-item',
      },
      {
        id: 'ops-rclone-cloud',
        label: 'Rclone & S3 Sync',
        shortLabel: 'Cloud Sync',
        description: 'Multi-Cloud-Sync mit Zero-Knowledge Crypt, Tag/Nacht-Bandbreite & Dry-Run.',
        section: 'backups',
        customEvent: 'arctis:open-rclone-cloud',
        iconKey: 'backup',
        kind: 'stack-item',
      },
      {
        id: 'ops-kvm-snapshots',
        label: 'KVM-Snapshots & CI',
        shortLabel: 'KVM Snaps',
        description: 'FS-Quiesce-Snapshots, ZFS Thin-Clone & gehärtetes Cloud-Init-YAML.',
        section: 'virtualization',
        customEvent: 'arctis:open-kvm-snapshots',
        iconKey: 'system',
        kind: 'stack-item',
      },
      {
        id: 'ops-observability-stack',
        label: 'Prometheus & OTel',
        shortLabel: 'Observability',
        description: 'Scrape-Targets, prometheus.yml, OTLP-Collector & Alertmanager-Testalarm.',
        section: 'operations',
        customEvent: 'arctis:open-observability-stack',
        iconKey: 'sensors',
        kind: 'stack-item',
      },
      {
        id: 'ops-zero-trust-siem',
        label: 'FIDO2, SSH-CA & SIEM',
        shortLabel: 'Zero-Trust',
        description: 'YubiKey/Nitrokey, Kurzzeit-SSH-Zertifikate & RFC-5424 TLS/CEF SIEM-Export.',
        section: 'security',
        customEvent: 'arctis:open-zero-trust-siem',
        iconKey: 'shield',
        kind: 'stack-item',
      },
      {
        id: 'ops-live-topology',
        label: 'Interaktive Live-Topologie',
        shortLabel: 'Topologie',
        description: 'Echtzeit-Abhängigkeiten zwischen Laufwerken, Pools, Netzwerk, Docker & KVM-VMs.',
        section: 'dashboard',
        customEvent: 'arctis:open-live-topology',
        iconKey: 'network',
        kind: 'stack-item',
      },
      {
        id: 'ops-snapshot-diff',
        label: 'Snapshot-Diff & Dateisuche',
        shortLabel: 'Snap-Diff',
        description: 'Gelöschte und geänderte Dateien zwischen ZFS/Btrfs-Snapshots finden & wiederherstellen.',
        section: 'snapshots',
        customEvent: 'arctis:open-snapshot-diff',
        iconKey: 'storage',
        kind: 'stack-item',
      },
      {
        id: 'ops-maintenance-autopilot',
        label: 'Wartungs-Autopilot',
        shortLabel: 'Autopilot',
        description: 'Autonome Scrubs, SMART-Tests & Selbstheilung mit Ruhezeiten und I/O-Schutz.',
        section: 'system',
        customEvent: 'arctis:open-maintenance-autopilot',
        iconKey: 'shield',
        kind: 'stack-item',
      },
      {
        id: 'ops-energy-pv',
        label: 'Energie, Spindown & PV',
        shortLabel: 'Energie/PV',
        description: 'HDD-Spindown, NVMe APST, CPU-Governor & Solar-PV-Überschuss-Laststeuerung.',
        section: 'sensors',
        customEvent: 'arctis:open-energy-pv',
        iconKey: 'sensors',
        kind: 'stack-item',
      },
      {
        id: 'ops-fleet-mesh',
        label: 'WireGuard-Mesh Flotte',
        shortLabel: 'Mesh-Flotte',
        description: 'Multi-NAS WireGuard-Mesh überwachen und zentral per Canary/Rolling patchen.',
        section: 'network',
        customEvent: 'arctis:open-fleet-mesh',
        iconKey: 'network',
        kind: 'stack-item',
      },
      {
        id: 'ops-hw-nvme-zfs',
        label: 'NVMe, PCIe & ZFS-ARC',
        shortLabel: 'NVMe/ARC',
        description: 'NVMe SMART-Wear/TBW, PCIe-Link-Breiten & ZFS-ARC-Tuning im Detail prüfen.',
        section: 'smartctl',
        customEvent: 'arctis:open-hw-nvme-zfs',
        iconKey: 'sensors',
        kind: 'stack-item',
      },
      {
        id: 'ops-local-search',
        label: 'Lokale Volltextsuche',
        shortLabel: 'Volltext',
        description: 'Offline OCR/EXIF-Suche über Fotos, PDFs und SMB-Freigaben.',
        section: 'files',
        customEvent: 'arctis:open-local-search',
        iconKey: 'files',
        kind: 'stack-item',
      },
      {
        id: 'ops-family-quotas',
        label: 'Familien- & Team-Kontingente',
        shortLabel: 'Kontingente',
        description: 'Rollenbasierte ZFS/Btrfs-Speicherlimits mit Soft-Limit-Warnung verwalten.',
        section: 'shares',
        customEvent: 'arctis:open-family-quotas',
        iconKey: 'users',
        kind: 'stack-item',
      },
      {
        id: 'ops-activity-timeline',
        label: 'Live-Aktivitäts-Zeitstrahl',
        shortLabel: 'Zeitstrahl',
        description: 'Globaler Echtzeit- und Audit-Zeitstrahl für Speicher, Hardware & Sicherheit.',
        section: 'operations',
        customEvent: 'arctis:open-activity-timeline',
        iconKey: 'sla',
        kind: 'stack-item',
      },
      {
        id: 'ops-capacity-raid-planner',
        label: 'Kapazitäts- & RAID-Planer',
        shortLabel: 'RAID-Planer',
        description: 'Speicherausbau, RAID-Effizienz, Stromkosten und 3-Jahres-TCO berechnen.',
        section: 'storage',
        customEvent: 'arctis:open-capacity-raid-planner',
        iconKey: 'calculator',
        kind: 'stack-item',
      },
      {
        id: 'ops-gpu-passthrough',
        label: 'GPU & Passthrough',
        shortLabel: 'GPU/VFIO',
        description: 'VA-API, NVENC, VFIO-KVM & SR-IOV GPU-Zuweisungen verwalten.',
        section: 'docker',
        customEvent: 'arctis:open-gpu-passthrough',
        iconKey: 'sensors',
        kind: 'stack-item',
      },
      {
        id: 'ops-compose-proxy-tls',
        label: 'Compose & Auto-TLS',
        shortLabel: 'Auto-TLS',
        description: 'Docker-Compose-Stacks über Caddy/Nginx mit Auto-HTTPS veröffentlichen.',
        section: 'docker',
        customEvent: 'arctis:open-compose-proxy-tls',
        iconKey: 'network',
        kind: 'stack-item',
      },
      {
        id: 'ops-dual-nas-failover',
        label: 'Dual-NAS Failover',
        shortLabel: 'Failover',
        description: 'Keepalived VIP, Cluster-Quorum und unterbrechungsfreie DR-Übungen steuern.',
        section: 'operations',
        customEvent: 'arctis:open-dual-nas-failover',
        iconKey: 'dr',
        kind: 'stack-item',
      },
      {
        id: 'ops-webhook-router',
        label: 'Webhook-Router',
        shortLabel: 'Webhooks',
        description: 'Alarme über ntfy, Matrix, Telegram und E-Mail sicher routen.',
        section: 'sensors',
        customEvent: 'arctis:open-webhook-router',
        iconKey: 'shield',
        kind: 'stack-item',
      },
      {
        id: 'ops-security-hardening',
        label: 'Sicherheits-Härtung',
        shortLabel: 'Härtung',
        description: 'SSH/SMB3-Härtung, Port-Prüfung und Intrusion-Sperrliste steuern.',
        section: 'security',
        customEvent: 'arctis:open-security-hardening',
        iconKey: 'shield',
        kind: 'stack-item',
      },
      {
        id: 'ops-airgap-vault',
        label: '3-2-1 Air-Gap-Tresor',
        shortLabel: 'Air-Gap',
        description: 'Offsite 3-2-1-1-0 Backup-Matrix und LUKS2-USB-Wechselplatten verwalten.',
        section: 'backups',
        customEvent: 'arctis:open-airgap-vault',
        iconKey: 'backup',
        kind: 'stack-item',
      },
      {
        id: 'ops-disk-migration',
        label: 'Disk-Tausch & Migration',
        shortLabel: 'Migration',
        description: 'Geführter ZFS-Festplattentausch und Synology/QNAP/TrueNAS-Import.',
        section: 'storage',
        customEvent: 'arctis:open-disk-migration',
        iconKey: 'storage',
        kind: 'stack-item',
      },
      {
        id: 'ops-live-perf',
        label: 'Performance-Engpass',
        shortLabel: 'Engpass',
        description: 'Netzwerk-MTU, SMB3-Multichannel, ZFS-I/O und Container-RAM-Guard prüfen.',
        section: 'network',
        customEvent: 'arctis:open-live-perf',
        iconKey: 'network',
        kind: 'stack-item',
      },
      {
        id: 'ops-local-media-ocr',
        label: 'Foto- & OCR-Pipeline',
        shortLabel: 'Medien/OCR',
        description: '100 % lokale Foto-Deduplizierung, RAW-Previews und PDF-OCR automatisieren.',
        section: 'files',
        customEvent: 'arctis:open-local-media-ocr',
        iconKey: 'files',
        kind: 'stack-item',
      },
      {
        id: 'ops-zfs-tpm-keyescrow',
        label: 'ZFS-TPM2 & Key-Escrow',
        shortLabel: 'TPM2/ZFS',
        description: 'ZFS-Verschlüsselung, TPM2-PCR-Autounlock & Offline-Schlüssel-Escrow.',
        section: 'storage',
        customEvent: 'arctis:open-zfs-tpm-keyescrow',
        iconKey: 'shield',
        kind: 'stack-item',
      },
      {
        id: 'ops-client-backup-hub',
        label: 'Client-Backup-Hub',
        shortLabel: 'Client-Bkp',
        description: 'Time Machine, Borg und Restic Clients zentral sichern & prüfen.',
        section: 'backups',
        customEvent: 'arctis:open-client-backup-hub',
        iconKey: 'backup',
        kind: 'stack-item',
      },
      {
        id: 'ops-lan-dns-adblock',
        label: 'Heimnetz-DNS & Adblock',
        shortLabel: 'LAN-DNS',
        description: 'Lokales Split-Horizon-DNS, Ad-Blocker & statische DHCP-Leases.',
        section: 'network',
        customEvent: 'arctis:open-lan-dns-adblock',
        iconKey: 'network',
        kind: 'stack-item',
      },
      {
        id: 'ops-local-registry-mirror',
        label: 'OCI-Registry & Cache',
        shortLabel: 'Registry',
        description: 'Lokale Container-Registry, Pacman-LAN-Cache & Offline-Git-Spiegel.',
        section: 'docker',
        customEvent: 'arctis:open-local-registry-mirror',
        iconKey: 'docker',
        kind: 'stack-item',
      },
      {
        id: 'ops-kvm-cloudinit-sandbox',
        label: 'KVM-Cloud-Init-Labor',
        shortLabel: 'KVM-Labor',
        description: 'Cloud-Init-Vorlagen, ZFS-Test-Klone & kurzlebige Labor-Sandboxes.',
        section: 'virtualization',
        customEvent: 'arctis:open-kvm-cloudinit-sandbox',
        iconKey: 'system',
        kind: 'stack-item',
      },
      {
        id: 'ops-pxe-baremetal',
        label: 'Bare-Metal-PXE & Burn-In',
        shortLabel: 'PXE-Lab',
        description: 'LAN iPXE-Netboot, UEFI Secure Boot (sbctl) & geschützter Hardware-Burn-In.',
        section: 'pxe',
        customEvent: 'arctis:open-pxe-baremetal',
        iconKey: 'network',
        kind: 'stack-item',
      },
      {
        id: 'ops-nvr-frigate',
        label: 'NVR & Frigate-Studio',
        shortLabel: 'NVR',
        description: 'Lokale RTSP/ONVIF-Kameras, Objekterkennung & ZFS-Retention-Quotas.',
        section: 'docker',
        customEvent: 'arctis:open-nvr-frigate',
        iconKey: 'sensors',
        kind: 'stack-item',
      },
      {
        id: 'ops-smarthome-gateway',
        label: 'Smart-Home & Matter',
        shortLabel: 'SmartHome',
        description: 'Lokaler Mosquitto-MQTT-Broker, Zigbee2MQTT & Matter/Thread-OTBR.',
        section: 'network',
        customEvent: 'arctis:open-smarthome-gateway',
        iconKey: 'network',
        kind: 'stack-item',
      },
      {
        id: 'ops-edge-ai-console',
        label: 'Lokale Edge-KI-Konsole',
        shortLabel: 'Edge-KI',
        description: 'Lokale Ollama-Modelle, VRAM-Budget, Whisper-Audio & OCR-Suchindex.',
        section: 'docker',
        customEvent: 'arctis:open-edge-ai-console',
        iconKey: 'system',
        kind: 'stack-item',
      },
      {
        id: 'ops-shortcut-hud',
        label: 'Tiling & Shortcut-HUD',
        shortLabel: 'Tiling',
        description: '4 virtuelle Arbeitsbereiche, 65/35- & 2×2-Fenster-Tiling sowie Tastenkürzel.',
        section: 'dashboard',
        customEvent: 'arctis:open-shortcut-hud',
        iconKey: 'split',
        kind: 'stack-item',
      },
    ],
  },
];

export const FIRST_RUN_DOCK_ITEMS: CircleDockItem[] = [
  {
    id: 'fr-storage-pool',
    label: 'Speicher-Pool anlegen',
    shortLabel: 'Pool',
    description: 'Ersten ZFS- oder Btrfs-Speicherpool aus verfügbaren Laufwerken einrichten.',
    section: 'storage',
    subTab: 'pools',
    iconKey: 'storage',
    kind: 'first-run',
  },
  {
    id: 'fr-users-shares',
    label: 'Benutzer & Freigaben',
    shortLabel: 'Freigaben',
    description: 'SMB3-/NFS-Freigaben, Benutzerkonten und ACL-Rechte für das LAN festlegen.',
    section: 'shares',
    iconKey: 'shares',
    kind: 'first-run',
  },
  {
    id: 'fr-backup-321',
    label: '3-2-1 Backup-Ziel',
    shortLabel: '3-2-1',
    description: 'Offsite-Cloud-Backup, ZFS-Replikation oder USB-Tresor nach 3-2-1-Regel aktivieren.',
    section: 'backups',
    iconKey: 'backup',
    kind: 'first-run',
  },
  {
    id: 'fr-net-composer',
    label: 'WireGuard & Firewall',
    shortLabel: 'WG / nft',
    description: 'VPN-Peers mit QR-Code anlegen und nftables-Regelsatz absichern.',
    section: 'network',
    customEvent: 'arctis:open-net-composer',
    iconKey: 'wireguard',
    kind: 'first-run',
  },
  {
    id: 'fr-pacman-cve',
    label: 'Pacman & CVE-Radar',
    shortLabel: 'CVE-Radar',
    description: 'Arch-Sicherheitspatches mit automatischem Pre-Update-Snapshot prüfen.',
    section: 'updates',
    customEvent: 'arctis:open-pacman-cve',
    iconKey: 'cve',
    kind: 'first-run',
  },
  {
    id: 'fr-dataset-tree',
    label: 'Dataset-Baum & Quotas',
    shortLabel: 'Datasets',
    description: 'ZFS/Btrfs-Hierarchie, Kompressions-Gewinn und Snapshot-Zeitstrahl einsehen.',
    section: 'storage',
    customEvent: 'arctis:open-dataset-tree',
    iconKey: 'tree',
    kind: 'first-run',
  },
  {
    id: 'fr-sre-cockpit',
    label: 'SRE-Kommandozentrale',
    shortLabel: 'SRE Hub',
    description: 'Nachweis-Tresor, SLA-Ledger, DR-Simulator, /etc-Diff & Flotten-Drift an einem Ort.',
    section: 'operations',
    customEvent: 'arctis:open-sre-command-center',
    iconKey: 'sre',
    kind: 'first-run',
  },
];

export const DEFAULT_RECENT_DOCK_ITEMS: CircleDockRecentEntry[] = [
  {
    id: 'nav-dataset-tree',
    label: 'Dataset-Baum & Zeitstrahl',
    section: 'storage',
    customEvent: 'arctis:open-dataset-tree',
    visitedAt: '2026-12-24T08:10:00.000Z',
    hits: 4,
  },
  {
    id: 'nav-net-composer',
    label: 'WireGuard & nftables',
    section: 'network',
    customEvent: 'arctis:open-net-composer',
    visitedAt: '2026-12-24T08:05:00.000Z',
    hits: 3,
  },
  {
    id: 'nav-pacman-cve',
    label: 'Pacman & CVE-Radar',
    section: 'updates',
    customEvent: 'arctis:open-pacman-cve',
    visitedAt: '2026-12-24T08:00:00.000Z',
    hits: 3,
  },
  {
    id: 'nav-sre-command-center',
    label: 'SRE-Kommandozentrale',
    section: 'operations',
    customEvent: 'arctis:open-sre-command-center',
    visitedAt: '2026-12-24T07:55:00.000Z',
    hits: 3,
  },
  {
    id: 'nav-storage',
    label: 'Speicher & Pools',
    section: 'storage',
    subTab: 'pools',
    visitedAt: '2026-12-24T07:42:00.000Z',
    hits: 2,
  },
  {
    id: 'nav-docker',
    label: 'Docker & Apps',
    section: 'docker',
    visitedAt: '2026-12-24T07:15:00.000Z',
    hits: 2,
  },
  {
    id: 'nav-terminal',
    label: 'Web-Terminal',
    section: 'terminal',
    visitedAt: '2026-12-24T06:50:00.000Z',
    hits: 1,
  },
];

export const DEFAULT_CIRCLE_DOCK_FAVORITE_IDS: string[] = [
  'fav-dataset-tree',
  'fav-pacman-cve',
  'fav-net-composer',
  'fav-sre-command-center',
  'fav-evidence-vault',
  'fav-raid-planner',
  'fav-storage',
  'fav-terminal',
];

export function computeCircleDockHudMetrics(state?: NasState | null): CircleDockHudMetrics {
  if (!state) {
    return {
      cpuPct: 18,
      ramPct: 42,
      poolPct: 54,
      maxTempC: 36,
      onlinePools: 1,
      totalPools: 1,
      statusLevel: 'ok',
    };
  }
  const cpuPct = Math.max(
    0,
    Math.min(100, Math.round(state.liveTelemetry?.cpuUsagePct ?? 24))
  );
  const ramPct = Math.max(
    0,
    Math.min(100, Math.round(state.liveTelemetry?.memoryUsedPct ?? 42))
  );
  const totalPoolGb = state.pools.reduce((sum, p) => sum + (p.totalGb || 0), 0);
  const usedPoolGb = state.pools.reduce((sum, p) => sum + (p.usedGb || 0), 0);
  const poolPct = totalPoolGb > 0 ? Math.max(0, Math.min(100, Math.round((usedPoolGb / totalPoolGb) * 100))) : 0;
  const maxTempC = state.disks.reduce((mx, d) => Math.max(mx, Math.round(d.temperatureC || 0)), 32);
  const onlinePools = state.pools.filter((p) => p.status === 'ONLINE').length;
  const totalPools = state.pools.length;
  const hasDegraded = state.pools.some((p) => p.status !== 'ONLINE');
  const statusLevel: 'ok' | 'warn' | 'critical' =
    hasDegraded || maxTempC >= 55 || poolPct >= 90
      ? 'critical'
      : cpuPct >= 82 || ramPct >= 88 || poolPct >= 80 || maxTempC >= 48
      ? 'warn'
      : 'ok';

  return {
    cpuPct,
    ramPct,
    poolPct,
    maxTempC,
    onlinePools,
    totalPools,
    statusLevel,
  };
}

export function mapSectionToCircleIcon(
  section: NavSectionId,
  customEvent?: string
): CircleDockIconKey {
  if (customEvent === 'arctis:open-sre-command-center') return 'sre';
  if (customEvent === 'arctis:open-evidence-vault') return 'vault';
  if (customEvent === 'arctis:open-sla-ledger') return 'sla';
  if (customEvent === 'arctis:open-raid-planner') return 'calculator';
  if (customEvent === 'arctis:open-dr-simulator') return 'dr';
  if (customEvent === 'arctis:open-config-diff-rollback') return 'diff';
  if (customEvent === 'arctis:open-fleet-compliance') return 'fleet';
  if (customEvent === 'arctis:open-compliance-drift') return 'shield';
  if (customEvent === 'arctis:open-dataset-tree') return 'tree';
  if (customEvent === 'arctis:open-pacman-cve') return 'cve';
  if (customEvent === 'arctis:open-net-composer') return 'wireguard';
  if (customEvent === 'arctis:open-hw-nvme-zfs') return 'sensors';
  if (customEvent === 'arctis:open-local-search') return 'files';
  if (customEvent === 'arctis:open-family-quotas') return 'users';
  if (customEvent === 'arctis:open-activity-timeline') return 'sla';
  if (customEvent === 'arctis:open-capacity-raid-planner') return 'calculator';
  if (customEvent === 'arctis:open-gpu-passthrough') return 'sensors';
  if (customEvent === 'arctis:open-compose-proxy-tls') return 'network';
  if (customEvent === 'arctis:open-dual-nas-failover') return 'dr';
  if (customEvent === 'arctis:open-webhook-router') return 'shield';
  if (customEvent === 'arctis:open-security-hardening') return 'shield';
  if (customEvent === 'arctis:open-airgap-vault') return 'backup';
  if (customEvent === 'arctis:open-disk-migration') return 'storage';
  if (customEvent === 'arctis:open-live-perf') return 'network';
  if (customEvent === 'arctis:open-local-media-ocr') return 'files';
  if (customEvent === 'arctis:open-zfs-tpm-keyescrow') return 'shield';
  if (customEvent === 'arctis:open-client-backup-hub') return 'backup';
  if (customEvent === 'arctis:open-lan-dns-adblock') return 'network';
  if (customEvent === 'arctis:open-local-registry-mirror') return 'docker';
  if (customEvent === 'arctis:open-kvm-cloudinit-sandbox') return 'system';
  if (customEvent === 'arctis:open-pxe-baremetal') return 'network';
  if (customEvent === 'arctis:open-nvr-frigate') return 'sensors';
  if (customEvent === 'arctis:open-smarthome-gateway') return 'network';
  if (customEvent === 'arctis:open-edge-ai-console') return 'system';
  if (customEvent === 'arctis:open-shortcut-hud') return 'split';
  if (customEvent === 'arctis:toggle-split-view') return 'split';
  switch (section) {
    case 'storage':
    case 'smartctl':
      return 'storage';
    case 'shares':
      return 'shares';
    case 'snapshots':
      return 'snapshots';
    case 'backups':
      return 'backup';
    case 'files':
      return 'files';
    case 'terminal':
      return 'terminal';
    case 'network':
    case 'pxe':
      return 'network';
    case 'docker':
    case 'virtualization':
      return 'docker';
    case 'sensors':
    case 'grafana':
      return 'sensors';
    case 'security':
    case 'identity':
      return 'shield';
    case 'updates':
      return 'updates';
    case 'isobuilder':
      return 'iso';
    case 'operations':
      return 'sre';
    case 'system':
      return 'system';
    default:
      return 'dashboard';
  }
}

export function clampDockCoord(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.round(value * 10) / 10));
}

export const CIRCLE_DOCK_DEFAULT_X_PCT = 86;
export const CIRCLE_DOCK_DEFAULT_Y_PCT = 28;
const CIRCLE_DOCK_TOPRIGHT_MIGRATION_KEY = 'arctis_circle_dock_topright_v322_migrated';

export function createDefaultCircleDockState(firstRunCompleted: boolean): CircleDockState {
  return {
    mode: firstRunCompleted ? 'recent' : 'first-run',
    xPct: CIRCLE_DOCK_DEFAULT_X_PCT,
    yPct: CIRCLE_DOCK_DEFAULT_Y_PCT,
    rotationDeg: 0,
    visible: true,
    collapsed: false,
    hudEnabled: true,
    glassPreset: 'frost',
    activeSubRingId: null,
    loginCount: firstRunCompleted ? 2 : 1,
    firstRunCompletedSteps: [],
    favoriteIds: [...DEFAULT_CIRCLE_DOCK_FAVORITE_IDS],
    recentItems: [...DEFAULT_RECENT_DOCK_ITEMS],
  };
}

export function sanitizeCircleDockState(
  raw: Partial<CircleDockState> | null | undefined,
  firstRunCompleted: boolean
): CircleDockState {
  const base = createDefaultCircleDockState(firstRunCompleted);
  if (!raw || typeof raw !== 'object') return base;
  const mode: CircleDockMode =
    raw.mode === 'first-run' ||
    raw.mode === 'recent' ||
    raw.mode === 'favorites' ||
    raw.mode === 'stacks'
      ? raw.mode
      : base.mode;
  const glassPreset: CircleDockGlassPreset =
    raw.glassPreset === 'crystal' || raw.glassPreset === 'obsidian' || raw.glassPreset === 'frost'
      ? raw.glassPreset
      : base.glassPreset;
  const activeSubRingId =
    typeof raw.activeSubRingId === 'string' &&
    CIRCLE_DOCK_SUBRINGS.some((r) => r.id === raw.activeSubRingId)
      ? raw.activeSubRingId
      : null;
  const recentItems = Array.isArray(raw.recentItems)
    ? raw.recentItems
        .filter(
          (item): item is CircleDockRecentEntry =>
            Boolean(item && typeof item.id === 'string' && typeof item.label === 'string' && typeof item.section === 'string')
        )
        .slice(0, 12)
    : base.recentItems;
  return {
    mode,
    xPct: clampDockCoord(Number(raw.xPct), 12, 90, base.xPct),
    yPct: clampDockCoord(Number(raw.yPct), 16, 84, base.yPct),
    rotationDeg: Number.isFinite(Number(raw.rotationDeg)) ? Math.round(Number(raw.rotationDeg)) : 0,
    visible: typeof raw.visible === 'boolean' ? raw.visible : true,
    collapsed: typeof raw.collapsed === 'boolean' ? raw.collapsed : false,
    hudEnabled: typeof raw.hudEnabled === 'boolean' ? raw.hudEnabled : true,
    glassPreset,
    activeSubRingId,
    loginCount: Math.max(1, Math.min(9999, Math.round(Number(raw.loginCount) || base.loginCount))),
    firstRunCompletedSteps: Array.isArray(raw.firstRunCompletedSteps)
      ? raw.firstRunCompletedSteps.filter((s): s is string => typeof s === 'string').slice(0, 16)
      : [],
    favoriteIds:
      Array.isArray(raw.favoriteIds) && raw.favoriteIds.length > 0
        ? raw.favoriteIds.filter((s): s is string => typeof s === 'string').slice(0, 10)
        : base.favoriteIds,
    recentItems: recentItems.length > 0 ? recentItems : base.recentItems,
  };
}

export function loadCircleDockState(firstRunCompleted: boolean): CircleDockState {
  const fallback = createDefaultCircleDockState(firstRunCompleted);
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(CIRCLE_DOCK_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<CircleDockState>;
    const sanitized = sanitizeCircleDockState(parsed, firstRunCompleted);
    const alreadyMigrated = window.localStorage.getItem(CIRCLE_DOCK_TOPRIGHT_MIGRATION_KEY) === '1';
    if (!alreadyMigrated) {
      window.localStorage.setItem(CIRCLE_DOCK_TOPRIGHT_MIGRATION_KEY, '1');
      const isLegacyCenterDefault =
        (Math.abs(sanitized.xPct - 72) <= 4 || Math.abs(sanitized.xPct - 50) <= 6 || Math.abs(sanitized.xPct - 76) <= 2) &&
        Math.abs(sanitized.yPct - 52) <= 6;
      if (isLegacyCenterDefault) {
        const migrated = {
          ...sanitized,
          xPct: CIRCLE_DOCK_DEFAULT_X_PCT,
          yPct: CIRCLE_DOCK_DEFAULT_Y_PCT,
        };
        saveCircleDockState(migrated);
        return migrated;
      }
    }
    return sanitized;
  } catch {
    return fallback;
  }
}

export function saveCircleDockState(state: CircleDockState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CIRCLE_DOCK_STORAGE_KEY, JSON.stringify(state));
    window.dispatchEvent(new CustomEvent(CIRCLE_DOCK_UPDATED_EVENT, { detail: state }));
  } catch {
    // ignore storage quota issues
  }
}

export function recordCircleDockVisit(
  state: CircleDockState,
  visit: {
    id: string;
    label: string;
    section: NavSectionId;
    subTab?: string;
    customEvent?: string;
    visitedAt?: string;
  }
): CircleDockState {
  const nowIso = visit.visitedAt || new Date().toISOString();
  const existing = state.recentItems.find((item) => item.id === visit.id);
  const nextEntry: CircleDockRecentEntry = {
    id: visit.id,
    label: visit.label,
    section: visit.section,
    subTab: visit.subTab,
    customEvent: visit.customEvent,
    visitedAt: nowIso,
    hits: (existing?.hits || 0) + 1,
  };
  const rest = state.recentItems.filter((item) => item.id !== visit.id);
  return {
    ...state,
    recentItems: [nextEntry, ...rest].slice(0, 12),
  };
}

export function toggleFirstRunDockStep(state: CircleDockState, stepId: string): CircleDockState {
  const exists = state.firstRunCompletedSteps.includes(stepId);
  const nextSteps = exists
    ? state.firstRunCompletedSteps.filter((id) => id !== stepId)
    : [...state.firstRunCompletedSteps, stepId];
  return {
    ...state,
    firstRunCompletedSteps: nextSteps,
  };
}

export function toggleCircleDockFavorite(state: CircleDockState, favoriteId: string): CircleDockState {
  const exists = state.favoriteIds.includes(favoriteId);
  if (exists) {
    return state.favoriteIds.length > 1
      ? { ...state, favoriteIds: state.favoriteIds.filter((id) => id !== favoriteId) }
      : state;
  }
  return {
    ...state,
    favoriteIds: [...state.favoriteIds, favoriteId].slice(0, 10),
  };
}

export function rotateCircleDock(state: CircleDockState, deltaDeg: number): CircleDockState {
  return {
    ...state,
    rotationDeg: Math.round(state.rotationDeg + deltaDeg),
  };
}

export function cycleCircleDockGlassPreset(state: CircleDockState): CircleDockState {
  const order: CircleDockGlassPreset[] = ['frost', 'crystal', 'obsidian'];
  const idx = order.indexOf(state.glassPreset);
  return {
    ...state,
    glassPreset: order[(idx + 1) % order.length],
  };
}

export function openCircleDockSubRing(state: CircleDockState, subRingId: string | null): CircleDockState {
  return {
    ...state,
    mode: 'stacks',
    activeSubRingId: subRingId,
    rotationDeg: 0,
  };
}

function buildShortLabel(label: string): string {
  const cleaned = label.replace(/\([^)]*\)/g, '').trim();
  if (cleaned.length <= 13) return cleaned;
  const firstWord = cleaned.split(/[\s&/,-]+/).filter(Boolean)[0];
  if (firstWord && firstWord.length <= 13) return firstWord;
  return `${cleaned.slice(0, 12)}…`;
}

export function resolveCircleDockItems(
  state: CircleDockState,
  extraFavoriteCatalog?: DashboardFavoriteItem[]
): CircleDockItem[] {
  if (state.mode === 'stacks') {
    if (state.activeSubRingId) {
      const subRing = CIRCLE_DOCK_SUBRINGS.find((r) => r.id === state.activeSubRingId);
      if (subRing) return subRing.items;
    }
    return [
      ...CIRCLE_DOCK_SUBRINGS.map<CircleDockItem>((ring) => ({
        id: ring.id,
        label: ring.label,
        shortLabel: ring.shortLabel,
        description: `${ring.items.length} Module · ${ring.description}`,
        section: 'dashboard',
        iconKey: ring.iconKey,
        kind: 'stack-folder',
        subRingId: ring.id,
      })),
      {
        id: 'stack-quick-split',
        label: 'Desktop Split-View',
        shortLabel: 'Split-View',
        description: 'Zwei Apps nebeneinander öffnen oder umschalten (Alt+S).',
        section: 'dashboard',
        customEvent: 'arctis:toggle-split-view',
        iconKey: 'split',
        kind: 'stack-item',
      },
      {
        id: 'stack-quick-sre',
        label: 'SRE-Kommandozentrale',
        shortLabel: 'SRE Hub',
        description: 'Nachweis-Tresor, SLA-Ledger, RAID-Planer & Governance direkt öffnen.',
        section: 'operations',
        customEvent: 'arctis:open-sre-command-center',
        iconKey: 'sre',
        kind: 'stack-item',
      },
    ];
  }

  if (state.mode === 'first-run') {
    const doneSet = new Set(state.firstRunCompletedSteps);
    return FIRST_RUN_DOCK_ITEMS.map((item) => ({
      ...item,
      completed: doneSet.has(item.id),
    }));
  }

  if (state.mode === 'favorites') {
    const catalog = extraFavoriteCatalog || DASHBOARD_FAVORITE_CATALOG;
    const byId = new Map(catalog.map((entry) => [entry.id, entry]));
    const resolved: CircleDockItem[] = [];
    for (const favId of state.favoriteIds) {
      const hit = byId.get(favId);
      if (!hit) continue;
      resolved.push({
        id: hit.id,
        label: hit.label,
        shortLabel: buildShortLabel(hit.label),
        description: `Favorit · Bereich ${hit.section}`,
        section: hit.section,
        subTab: hit.subTab,
        customEvent: hit.customEvent,
        iconKey: mapSectionToCircleIcon(hit.section, hit.customEvent),
        kind: 'favorite',
      });
    }
    if (resolved.length > 0) return resolved.slice(0, 9);
  }

  const source = state.recentItems.length > 0 ? state.recentItems : DEFAULT_RECENT_DOCK_ITEMS;
  return source.slice(0, 8).map((entry) => ({
    id: entry.id,
    label: entry.label,
    shortLabel: buildShortLabel(entry.label),
    description: `${entry.hits}× geöffnet · ${entry.visitedAt.slice(0, 16).replace('T', ' ')}`,
    section: entry.section,
    subTab: entry.subTab,
    customEvent: entry.customEvent,
    iconKey: mapSectionToCircleIcon(entry.section, entry.customEvent),
    kind: 'recent',
    hits: entry.hits,
    visitedAt: entry.visitedAt,
  }));
}
