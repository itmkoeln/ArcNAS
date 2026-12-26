import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import {
  LayoutGrid,
  Activity,
  HardDrive,
  HeartPulse,
  Camera,
  FolderOpen,
  FolderTree,
  Server,
  Cloud,
  Network,
  Box,
  Cpu,
  Users,
  Terminal,
  Disc,
  Gauge,
  Sun,
  Moon,
  Minus,
  Square,
  Maximize2,
  X,
  Search,
  Bell,
  BellOff,
  PanelRightOpen,
  PanelRightClose,
  PanelLeftClose,
  PanelLeftOpen,
  CheckCircle2,
  AlertTriangle,
  ShieldAlert,
  VolumeX,
  User,
  Monitor,
  ShieldCheck,
  Lock,
  BatteryCharging,
  Thermometer,
  LineChart,
  RefreshCw,
  Tag,
  Globe,
  SlidersHorizontal,
  Star,
  Compass,
  Layers,
  Shield,
  CornerDownLeft,
  History,
  Smartphone,
  Zap,
  Radio,
  Focus,
  Columns2,
  ArrowLeftRight,
  ChevronDown,
  ChevronUp,
  Keyboard,
} from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';
import { GlobalJobDrawer } from './GlobalJobDrawer';
import { NasState, NavSectionId } from '../types/nas';
import {
  ARCTIS_CURRENT_ANIMAL_DE,
  ARCTIS_CURRENT_CODENAME,
  ARCTIS_CURRENT_MASCOT_IMAGE,
  ARCTIS_CURRENT_VERSION,
  ARCTIS_TOTAL_FEATURES,
} from '../data/releaseHistory';
import {
  COMMAND_CATALOG,
  CommandSpecialAction,
  DAILY_CORE_SECTIONS,
  DEFAULT_PINNED_FAVORITES,
  STANDARD_USER_SECTIONS,
} from '../data/commandCatalog';
import { GuidedWorkflowId } from './GuidedWorkflowWizardModal';
import { WORKSPACE_PROFILES, WorkspaceManagerModal } from './WorkspaceManagerModal';
import { ARCTIS_COPYRIGHT } from '../data/thirdPartyLicenses';
import { AppLanguage, getLanguageMeta, useI18n } from '../i18n/LanguageContext';
import { getArchUiLanguages } from '../data/worldLocaleCatalog';
import { getMachineTranslationNotice } from '../i18n/archTranslations';
import { ExperienceModeProvider } from '../context/ExperienceModeContext';
import { ArctisLogo } from './ArctisLogo';
import { AboutDialogTab, ReleaseHistoryModal } from './ReleaseHistoryModal';
import { NotificationInboxModal } from './NotificationInboxModal';
import { SystemHandoverPassportModal } from './SystemHandoverPassportModal';
import { IncidentRunbookModal } from './IncidentRunbookModal';
import type { RunbookId } from '../utils/incidentRunbooks';
import { MaintenancePreflightModal } from './MaintenancePreflightModal';
import type { MaintenanceScenarioId } from '../utils/maintenancePreflight';
import { ComplianceDriftModal } from './ComplianceDriftModal';
import type { ComplianceBaselineId } from '../utils/complianceDriftAuditor';
import { DisasterRecoverySimulatorModal } from './DisasterRecoverySimulatorModal';
import type { DrScenarioId } from '../utils/disasterRecoverySimulator';
import { ConfigDiffRollbackModal } from './ConfigDiffRollbackModal';
import { FleetComplianceDriftModal } from './FleetComplianceDriftModal';
import { DesktopCircleDock } from './DesktopCircleDock';
import { DatasetTreeTimelineModal } from './DatasetTreeTimelineModal';
import { PacmanCveRadarModal } from './PacmanCveRadarModal';
import { WireGuardNftComposerModal } from './WireGuardNftComposerModal';
import { ZfsReplicationPlannerModal } from './ZfsReplicationPlannerModal';
import { DockerComposeStudioModal } from './DockerComposeStudioModal';
import { BackupRestoreDrillModal } from './BackupRestoreDrillModal';
import { ThermalUpsGuardModal } from './ThermalUpsGuardModal';
import { AutomationRulesEngineModal } from './AutomationRulesEngineModal';
import { ReverseProxyAcmeStudioModal } from './ReverseProxyAcmeStudioModal';
import { ProtocolS3StudioModal } from './ProtocolS3StudioModal';
import { RbacSftpManagerModal } from './RbacSftpManagerModal';
import { BootJournalAnalyzerModal } from './BootJournalAnalyzerModal';
import { PowerBurninLabModal } from './PowerBurninLabModal';
import { SelfHostedCatalogModal } from './SelfHostedCatalogModal';
import { VfioPassthroughStudioModal } from './VfioPassthroughStudioModal';
import { BlockTargetStudioModal } from './BlockTargetStudioModal';
import { HaFailoverCockpitModal } from './HaFailoverCockpitModal';
import { CanaryFreezeGuardModal } from './CanaryFreezeGuardModal';
const GithubOtaUpdaterModal = lazy(() =>
  import('./GithubOtaUpdaterModal').then((m) => ({ default: m.GithubOtaUpdaterModal }))
);
const RcloneCloudSyncModal = lazy(() =>
  import('./RcloneCloudSyncModal').then((m) => ({ default: m.RcloneCloudSyncModal }))
);
const KvmSnapshotStudioModal = lazy(() =>
  import('./KvmSnapshotStudioModal').then((m) => ({ default: m.KvmSnapshotStudioModal }))
);
const ObservabilityStackModal = lazy(() =>
  import('./ObservabilityStackModal').then((m) => ({ default: m.ObservabilityStackModal }))
);
const ZeroTrustSiemModal = lazy(() =>
  import('./ZeroTrustSiemModal').then((m) => ({ default: m.ZeroTrustSiemModal }))
);
const LiveTopologyStudioModal = lazy(() =>
  import('./LiveTopologyStudioModal').then((m) => ({ default: m.LiveTopologyStudioModal }))
);
const SnapshotDiffSearchModal = lazy(() =>
  import('./SnapshotDiffSearchModal').then((m) => ({ default: m.SnapshotDiffSearchModal }))
);
const MaintenanceAutopilotModal = lazy(() =>
  import('./MaintenanceAutopilotModal').then((m) => ({ default: m.MaintenanceAutopilotModal }))
);
const EnergyPvAutopilotModal = lazy(() =>
  import('./EnergyPvAutopilotModal').then((m) => ({ default: m.EnergyPvAutopilotModal }))
);
const FleetMeshRolloutModal = lazy(() =>
  import('./FleetMeshRolloutModal').then((m) => ({ default: m.FleetMeshRolloutModal }))
);
const HwNvmeZfsDiagnosticsModal = lazy(() =>
  import('./HwNvmeZfsDiagnosticsModal').then((m) => ({ default: m.HwNvmeZfsDiagnosticsModal }))
);
const LocalFulltextSearchModal = lazy(() =>
  import('./LocalFulltextSearchModal').then((m) => ({ default: m.LocalFulltextSearchModal }))
);
const FamilyQuotaSharesModal = lazy(() =>
  import('./FamilyQuotaSharesModal').then((m) => ({ default: m.FamilyQuotaSharesModal }))
);
const GlobalActivityTimelineModal = lazy(() =>
  import('./GlobalActivityTimelineModal').then((m) => ({ default: m.GlobalActivityTimelineModal }))
);
const CapacityRaidPlannerModal = lazy(() =>
  import('./CapacityRaidPlannerModal').then((m) => ({ default: m.CapacityRaidPlannerModal }))
);
const GpuPassthroughStudioModal = lazy(() =>
  import('./GpuPassthroughStudioModal').then((m) => ({ default: m.GpuPassthroughStudioModal }))
);
const ComposeProxyTlsModal = lazy(() =>
  import('./ComposeProxyTlsModal').then((m) => ({ default: m.ComposeProxyTlsModal }))
);
const DualNasFailoverModal = lazy(() =>
  import('./DualNasFailoverModal').then((m) => ({ default: m.DualNasFailoverModal }))
);
const WebhookNotifyRouterModal = lazy(() =>
  import('./WebhookNotifyRouterModal').then((m) => ({ default: m.WebhookNotifyRouterModal }))
);
const SecurityHardeningGuardModal = lazy(() =>
  import('./SecurityHardeningGuardModal').then((m) => ({ default: m.SecurityHardeningGuardModal }))
);
const AirGapBackupVaultModal = lazy(() =>
  import('./AirGapBackupVaultModal').then((m) => ({ default: m.AirGapBackupVaultModal }))
);
const DiskMigrationWizardModal = lazy(() =>
  import('./DiskMigrationWizardModal').then((m) => ({ default: m.DiskMigrationWizardModal }))
);
const LivePerfBottleneckModal = lazy(() =>
  import('./LivePerfBottleneckModal').then((m) => ({ default: m.LivePerfBottleneckModal }))
);
const LocalMediaOcrPipelineModal = lazy(() =>
  import('./LocalMediaOcrPipelineModal').then((m) => ({ default: m.LocalMediaOcrPipelineModal }))
);
const ZfsTpmKeyEscrowModal = lazy(() =>
  import('./ZfsTpmKeyEscrowModal').then((m) => ({ default: m.ZfsTpmKeyEscrowModal }))
);
const ClientBackupHubModal = lazy(() =>
  import('./ClientBackupHubModal').then((m) => ({ default: m.ClientBackupHubModal }))
);
const LanDnsAdblockModal = lazy(() =>
  import('./LanDnsAdblockModal').then((m) => ({ default: m.LanDnsAdblockModal }))
);
const LocalRegistryMirrorModal = lazy(() =>
  import('./LocalRegistryMirrorModal').then((m) => ({ default: m.LocalRegistryMirrorModal }))
);
const KvmCloudInitSandboxModal = lazy(() =>
  import('./KvmCloudInitSandboxModal').then((m) => ({ default: m.KvmCloudInitSandboxModal }))
);
const PxeBaremetalBurninModal = lazy(() =>
  import('./PxeBaremetalBurninModal').then((m) => ({ default: m.PxeBaremetalBurninModal }))
);
const NvrFrigateStudioModal = lazy(() =>
  import('./NvrFrigateStudioModal').then((m) => ({ default: m.NvrFrigateStudioModal }))
);
const SmarthomeGatewayModal = lazy(() =>
  import('./SmarthomeGatewayModal').then((m) => ({ default: m.SmarthomeGatewayModal }))
);
const EdgeAiConsoleModal = lazy(() =>
  import('./EdgeAiConsoleModal').then((m) => ({ default: m.EdgeAiConsoleModal }))
);
import { DesktopShortcutHudModal } from './DesktopShortcutHudModal';
import {
  loadWorkspaceTilingState,
  saveWorkspaceTilingState,
  type DesktopShortcutItem,
  type DesktopWorkspaceTilingState,
  type VirtualWorkspaceSlot,
  type WindowTilingPreset,
} from '../utils/workspaceTilingStore';
import { DesktopGlassWidgets } from './DesktopGlassWidgets';
import {
  DEFAULT_DESKTOP_ICON_RAIL_POS,
  DesktopIconRail,
  loadDesktopIconRailPosition,
  saveDesktopIconRailPosition,
  type DesktopIconRailPosition,
} from './DesktopIconRail';
import {
  SreCommandCenterModal,
  type SreCommandCenterTab,
} from './SreCommandCenterModal';
import {
  CIRCLE_DOCK_DEFAULT_X_PCT,
  CIRCLE_DOCK_DEFAULT_Y_PCT,
  loadCircleDockState,
  recordCircleDockVisit,
  sanitizeCircleDockState,
  saveCircleDockState,
  type CircleDockItem,
  type CircleDockState,
} from '../utils/circleDockStore';
import {
  createCustomWorkspaceProfile,
  loadWorkspaceProfilesLocal,
  mergeWithBuiltinProfiles,
  saveWorkspaceProfilesLocal,
  type DesktopWorkspaceProfile,
  type WorkspaceProfilesStoreState,
} from '../utils/workspaceProfilesStore';
import {
  loadDesktopWidgetsLocal,
  sanitizeDesktopWidgetsState,
  saveDesktopWidgetsLocal,
  type DesktopWidgetsStoreState,
} from '../utils/desktopWidgetsStore';
import {
  applyArctisDensityToDocument,
  applyArctisGlassPresetToDocument,
  getArctisGlassTokens,
  getUnifiedChromeIconBadgeClass,
} from '../utils/arctisUiTheme';
import {
  ALERT_SOURCE_META,
  AlertMuteState,
  buildUnifiedStateAlerts,
  computeMuteUntil,
  formatHour,
  formatMuteRemaining,
  isAlertSuppressed,
  isMuteActive,
  isWithinQuietHours,
  loadAlertMuteState,
  saveAlertMuteState,
} from '../utils/alertCenterStore';

import {
  ExperienceMode,
  fetchLiveCircleDockState,
  fetchLiveDesktopWidgetsState,
  fetchLiveUiPreferences,
  fetchLiveWorkspaceProfilesState,
  LiveConnectionMode,
  runLiveJobAction,
  saveLiveCircleDockState,
  saveLiveDesktopWidgetsState,
  saveLiveUiPreferences,
  saveLiveWorkspaceProfilesState,
  WorkspaceProfileId,
} from '../utils/liveHostClient';

interface LayoutProps {
  state: NasState;
  activeSection: NavSectionId;
  onSelectSection: (section: NavSectionId, subTab?: string) => void;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onOpenFirstRun?: () => void;
  onOpenWorkflowWizard?: (workflowId?: GuidedWorkflowId) => void;
  connectionMode?: LiveConnectionMode;
  adminToken?: string | null;
  isAdminAuthenticated?: boolean;
  sessionUser?: string | null;
  rootContext?: boolean;
  onOpenAdminModal?: () => void;
  onRefreshLiveHost?: () => void;
  mobileConsoleOpen?: boolean;
  onOpenMobileConsole?: () => void;
  onCloseMobileConsole?: () => void;
  globalConsoleOpen?: boolean;
  onToggleGlobalConsole?: () => void;
  privateCloudMode?: boolean;
  onTogglePrivateCloudMode?: () => void;
  sseStatus?: 'connecting' | 'live' | 'fallback' | 'offline';
  onNotify?: (msg: string) => void;
  splitSection?: NavSectionId | null;
  onChangeSplitSection?: (section: NavSectionId | null) => void;
  splitSecondaryContent?: React.ReactNode;
  children: React.ReactNode;
}

interface DsmAppDef {
  id: NavSectionId;
  label: string;
  shortLabel: string;
  group: string;
  keywords: string;
  iconBg: string;
  icon: React.ComponentType<{ className?: string }>;
}

const DSM_APPS: DsmAppDef[] = [
  {
    id: 'dashboard',
    label: 'Ressourcen-Monitor',
    shortLabel: 'Ressourcen',
    group: 'System & Analyse',
    keywords: 'dashboard status übersicht durchsatz telemetry cpu ram netzwerk ressourcen',
    iconBg: 'bg-gradient-to-br from-[#0ea5e9] to-[#0369a1]',
    icon: Activity,
  },
  {
    id: 'sensors',
    label: 'Hardware-Sensoren',
    shortLabel: 'Sensoren',
    group: 'System & Analyse',
    keywords: 'lm-sensors hwmon temperatur cpu nvme ssd wear-level smart mainboard vrm pch lüfter pwm fancontrol coretemp nct6775 sensors-detect',
    iconBg: 'bg-gradient-to-br from-[#ef4444] to-[#b91c1c]',
    icon: Thermometer,
  },
  {
    id: 'grafana',
    label: 'Grafana Explorer',
    shortLabel: 'Grafana',
    group: 'System & Analyse',
    keywords: 'grafana explore explorer prometheus promql loki logql metriken logs zeitreihe histogramm monitoring observability smartctl exporter',
    iconBg: 'bg-gradient-to-br from-[#f97316] to-[#c2410c]',
    icon: LineChart,
  },
  {
    id: 'storage',
    label: 'Speicher-Manager',
    shortLabel: 'Speicher-Manager',
    group: 'Speicher & Schutz',
    keywords: 'zfs btrfs xfs pool raidz vdev slog l2arc mdadm raid mergerfs snapraid veracrypt bitwarden volume scrub fat32 ntfs refs ext2 ext3 ext4 read-only import assistent usb',
    iconBg: 'bg-gradient-to-br from-[#0077e6] to-[#004c99]',
    icon: HardDrive,
  },
  {
    id: 'smartctl',
    label: 'Laufwerk-Diagnose',
    shortLabel: 'SmartCtl',
    group: 'Speicher & Schutz',
    keywords: 'smartctl smart festplatte nvme ssd hdd temperatur diagnose',
    iconBg: 'bg-gradient-to-br from-[#10b981] to-[#047857]',
    icon: HeartPulse,
  },
  {
    id: 'snapshots',
    label: 'Snapshot Replication',
    shortLabel: 'Snapshots',
    group: 'Speicher & Schutz',
    keywords: 'snapshot boot snapshots boot environments zfsbootmenu sanoid snapper rollback automatisierung',
    iconBg: 'bg-gradient-to-br from-[#3b82f6] to-[#1d4ed8]',
    icon: Camera,
  },
  {
    id: 'backups',
    label: 'Hyper Backup & Sync',
    shortLabel: 'Hyper Backup',
    group: 'Speicher & Schutz',
    keywords: 'cloud backup zfs replication replikation rsync syncthing restic rclone borg s3 backblaze hetzner',
    iconBg: 'bg-gradient-to-br from-[#0284c7] to-[#075985]',
    icon: Cloud,
  },
  {
    id: 'files',
    label: 'Dateimanager',
    shortLabel: 'Dateien',
    group: 'Dateien & Netboot',
    keywords: 'dateimanager file station browser explorer freigaben shares pools ordner upload download vorschau editor dateien',
    iconBg: 'bg-gradient-to-br from-[#14b8a6] to-[#0284c7]',
    icon: FolderTree,
  },
  {
    id: 'shares',
    label: 'Dateidienste & S3',
    shortLabel: 'Dateidienste',
    group: 'Dateien & Netboot',
    keywords: 'samba smb multichannel multipoint nfs exports sftp ftp ftps s3 rustfs webdav time machine afp netatalk dlna upnp',
    iconBg: 'bg-gradient-to-br from-[#f59e0b] to-[#d97706]',
    icon: FolderOpen,
  },
  {
    id: 'pxe',
    label: 'PXE Netboot Server',
    shortLabel: 'PXE Netboot',
    group: 'Dateien & Netboot',
    keywords: 'pxe netboot uefi secure boot shim grub mok dnsmasq tftp',
    iconBg: 'bg-gradient-to-br from-[#6366f1] to-[#4338ca]',
    icon: Server,
  },
  {
    id: 'network',
    label: 'Netzwerk & VPN',
    shortLabel: 'Netzwerk & VPN',
    group: 'Dienste & Virtualisierung',
    keywords: 'wireguard tailscale headscale openvpn ovpn vpn client lacp bonding vlan 802.1q netzwerkkarte nic treiber mellanox intel realtek mtu',
    iconBg: 'bg-gradient-to-br from-[#06b6d4] to-[#0e7490]',
    icon: Network,
  },
  {
    id: 'docker',
    label: 'Docker, K3s & KVM',
    shortLabel: 'Docker & K3s',
    group: 'Dienste & Virtualisierung',
    keywords: 'docker portainer compose stacks images volumes networks container k3s kubernetes k8s kubectl helm traefik pods nodes storageclass lxde desktop novnc kasmvnc xrdp lxc incus kvm qemu vm libvirt virt',
    iconBg: 'bg-gradient-to-br from-[#2563eb] to-[#1e3a8a]',
    icon: Box,
  },
  {
    id: 'virtualization',
    label: 'Hypervisor-Gast',
    shortLabel: 'Hypervisor',
    group: 'Dienste & Virtualisierung',
    keywords: 'esxi vmware hyper-v hyperv kvm proxmox qemu open-vm-tools gast agent',
    iconBg: 'bg-gradient-to-br from-[#475569] to-[#1e293b]',
    icon: Cpu,
  },
  {
    id: 'operations',
    label: 'Hardware & Energie',
    shortLabel: 'Hardware & USV',
    group: 'Systemsteuerung',
    keywords: 'usv ups nut snmp snmpv3 ipmi bmc redfish lüfter lets encrypt acme tls zertifikat pqc',
    iconBg: 'bg-gradient-to-br from-[#14b8a6] to-[#0f766e]',
    icon: Gauge,
  },
  {
    id: 'security',
    label: 'Sicherheits- & Abwehr-Zentrale',
    shortLabel: 'Abwehr & 2FA',
    group: 'Systemsteuerung',
    keywords: 'sicherheit abwehr ransomware kanarienvogel honeypot smb sperre 2fa totp authenticator passkey webauthn recovery config bundle diff rollback',
    iconBg: 'bg-gradient-to-br from-[#dc2626] to-[#7f1d1d]',
    icon: ShieldCheck,
  },
  {
    id: 'identity',
    label: 'Benutzer & Sicherheit',
    shortLabel: 'Benutzer & Rechte',
    group: 'Systemsteuerung',
    keywords: 'systemsteuerung rechte acl benutzer gruppen active directory kerberos ldap radius 2fa totp fido2 webauthn yubikey',
    iconBg: 'bg-gradient-to-br from-[#0284c7] to-[#1e40af]',
    icon: Users,
  },
  {
    id: 'system',
    label: 'Sicherung & PQC Export',
    shortLabel: 'PQC Backup',
    group: 'Systemsteuerung',
    keywords: 'pqc post-quantum ml-kem backup restore export skript bootstrap pacman json konfiguration',
    iconBg: 'bg-gradient-to-br from-[#334155] to-[#0f172a]',
    icon: Terminal,
  },
  {
    id: 'updates',
    label: 'Pacman Updates',
    shortLabel: 'Pacman Updates',
    group: 'Systemsteuerung',
    keywords: 'pacman update upgrade syu arch linux pakete paccache reflector kernel dkms ignorepkg systemaktualisierung',
    iconBg: 'bg-gradient-to-br from-[#0284c7] to-[#0369a1]',
    icon: RefreshCw,
  },
  {
    id: 'terminal',
    label: 'Web-Terminal & Logs',
    shortLabel: 'Web-Terminal',
    group: 'Systemsteuerung',
    keywords: 'terminal konsole shell bash ssh ttyd journalctl logs systemd protokoll zpool targetcli bw lspci',
    iconBg: 'bg-gradient-to-br from-[#10b981] to-[#065f46]',
    icon: Terminal,
  },
  {
    id: 'isobuilder',
    label: 'Arch ISO Studio',
    shortLabel: 'Arch ISO Studio',
    group: 'Systemsteuerung',
    keywords: 'iso archiso installer usb build tar docker mkarchiso powershell',
    iconBg: 'bg-gradient-to-br from-[#0067c0] to-[#003c75]',
    icon: Disc,
  },
];

const GROUP_ORDER = [
  'System & Analyse',
  'Speicher & Schutz',
  'Dateien & Netboot',
  'Dienste & Virtualisierung',
  'Systemsteuerung',
];

const DESKTOP_ICON_IDS: NavSectionId[] = [
  'dashboard',
  'sensors',
  'grafana',
  'storage',
  'smartctl',
  'files',
  'shares',
  'docker',
  'backups',
  'network',
  'security',
  'updates',
  'terminal',
  'isobuilder',
];

export const Layout: React.FC<LayoutProps> = ({
  state,
  activeSection,
  onSelectSection,
  darkMode,
  onToggleDarkMode,
  onOpenFirstRun,
  onOpenWorkflowWizard,
  connectionMode = 'preview',
  adminToken = null,
  isAdminAuthenticated = false,
  sessionUser = null,
  rootContext = false,
  onOpenAdminModal,
  onRefreshLiveHost,
  mobileConsoleOpen = false,
  onOpenMobileConsole,
  onCloseMobileConsole,
  globalConsoleOpen = false,
  onToggleGlobalConsole,
  privateCloudMode = false,
  onTogglePrivateCloudMode,
  sseStatus = 'fallback',
  onNotify,
  splitSection = null,
  onChangeSplitSection,
  splitSecondaryContent = null,
  children,
}) => {
  const { lang, setLang } = useI18n();
  const [windowState, setWindowState] = useState<'windowed' | 'maximized' | 'desktop'>('desktop');
  const [openTabs, setOpenTabs] = useState<NavSectionId[]>([]);
  const [sidebarCompact, setSidebarCompact] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [mobileSheetQuery, setMobileSheetQuery] = useState('');
  const [runningJobsCount, setRunningJobsCount] = useState(0);
  const [mainMenuOpen, setMainMenuOpen] = useState(false);
  const [widgetsOpen, setWidgetsOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [inboxModalOpen, setInboxModalOpen] = useState(false);
  const [inboxUnreadCount, setInboxUnreadCount] = useState(0);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const [langQuery, setLangQuery] = useState('');
  const allArchLanguages = useMemo(() => getArchUiLanguages(), []);
  const filteredArchLanguages = useMemo(() => {
    const q = langQuery.trim().toLowerCase();
    if (!q) return allArchLanguages;
    return allArchLanguages.filter(
      (item) =>
        item.code.toLowerCase().includes(q) ||
        item.nativeName.toLowerCase().includes(q) ||
        item.nameDe.toLowerCase().includes(q) ||
        item.nameEn.toLowerCase().includes(q) ||
        item.defaultLocale.toLowerCase().includes(q) ||
        item.region.toLowerCase().includes(q)
    );
  }, [allArchLanguages, langQuery]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [commandFilter, setCommandFilter] = useState<'all' | 'action' | 'app' | 'module' | 'wizard'>('all');
  const [selectedCommandIdx, setSelectedCommandIdx] = useState(0);
  const [releaseModalOpen, setReleaseModalOpen] = useState(false);
  const [aboutModalTab, setAboutModalTab] = useState<AboutDialogTab>('history');

  const [pinnedFavorites, setPinnedFavorites] = useState<NavSectionId[]>(() => {
    try {
      const raw = window.localStorage.getItem('arctis_pinned_favorites');
      if (!raw) return DEFAULT_PINNED_FAVORITES;
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) && parsed.length > 0 ? (parsed as NavSectionId[]) : DEFAULT_PINNED_FAVORITES;
    } catch {
      return DEFAULT_PINNED_FAVORITES;
    }
  });

  const [compactMode, setCompactMode] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('arctis_ui_density') === 'compact';
    } catch {
      return false;
    }
  });

  const [singleAppFocusMode, setSingleAppFocusMode] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('arctis_single_app_focus_mode') === '1';
    } catch {
      return false;
    }
  });

  const [viewRole, setViewRole] = useState<'admin' | 'standard'>(() => {
    try {
      return window.localStorage.getItem('arctis_view_role') === 'standard' ? 'standard' : 'admin';
    } catch {
      return 'admin';
    }
  });

  const [experienceMode, setExperienceMode] = useState<ExperienceMode>(() => {
    try {
      return window.localStorage.getItem('arctis_experience_mode') === 'daily' ? 'daily' : 'expert';
    } catch {
      return 'expert';
    }
  });

  const [workspaceProfile, setWorkspaceProfile] = useState<WorkspaceProfileId>(() => {
    try {
      const raw = window.localStorage.getItem('arctis_workspace_profile');
      if (
        raw === 'consolidated' ||
        raw === 'daily' ||
        raw === 'storage' ||
        raw === 'virtualization' ||
        raw === 'maintenance'
      ) {
        return raw;
      }
      return 'all';
    } catch {
      return 'all';
    }
  });

  const [hiddenSections, setHiddenSections] = useState<NavSectionId[]>(() => {
    try {
      const raw = window.localStorage.getItem('arctis_hidden_sections');
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed)
        ? (parsed.filter((x) => typeof x === 'string' && x !== 'dashboard') as NavSectionId[])
        : [];
    } catch {
      return [];
    }
  });

  const [recentSections, setRecentSections] = useState<NavSectionId[]>(() => {
    try {
      const raw = window.localStorage.getItem('arctis_recent_sections');
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed.slice(0, 6) as NavSectionId[]) : [];
    } catch {
      return [];
    }
  });

  const [workspaceModalOpen, setWorkspaceModalOpen] = useState(false);
  const [passportModalOpen, setPassportModalOpen] = useState(false);
  const [runbookModalOpen, setRunbookModalOpen] = useState(false);
  const [runbookInitialId, setRunbookInitialId] = useState<RunbookId>('hardware-driver-pci');
  const [preflightModalOpen, setPreflightModalOpen] = useState(false);
  const [preflightInitialScenario, setPreflightInitialScenario] =
    useState<MaintenanceScenarioId>('pacman-kernel-upgrade');
  const [complianceModalOpen, setComplianceModalOpen] = useState(false);
  const [complianceInitialBaseline, setComplianceInitialBaseline] =
    useState<ComplianceBaselineId>('studio-production');
  const [drSimulatorOpen, setDrSimulatorOpen] = useState(false);
  const [drInitialScenario, setDrInitialScenario] = useState<DrScenarioId>('boot-nvme-loss');
  const [configDiffModalOpen, setConfigDiffModalOpen] = useState(false);
  const [fleetComplianceModalOpen, setFleetComplianceModalOpen] = useState(false);
  const [sreModalOpen, setSreModalOpen] = useState(false);
  const [sreInitialTab, setSreInitialTab] = useState<SreCommandCenterTab>('evidence-vault');
  const [datasetTreeModalOpen, setDatasetTreeModalOpen] = useState(false);
  const [pacmanCveModalOpen, setPacmanCveModalOpen] = useState(false);
  const [netComposerModalOpen, setNetComposerModalOpen] = useState(false);
  const [zfsReplicationModalOpen, setZfsReplicationModalOpen] = useState(false);
  const [composeStudioModalOpen, setComposeStudioModalOpen] = useState(false);
  const [backupDrillModalOpen, setBackupDrillModalOpen] = useState(false);
  const [thermalUpsModalOpen, setThermalUpsModalOpen] = useState(false);
  const [ruleEngineModalOpen, setRuleEngineModalOpen] = useState(false);
  const [proxyAcmeModalOpen, setProxyAcmeModalOpen] = useState(false);
  const [protocolS3ModalOpen, setProtocolS3ModalOpen] = useState(false);
  const [rbacSftpModalOpen, setRbacSftpModalOpen] = useState(false);
  const [bootJournalModalOpen, setBootJournalModalOpen] = useState(false);
  const [powerBurninModalOpen, setPowerBurninModalOpen] = useState(false);
  const [selfHostedCatalogModalOpen, setSelfHostedCatalogModalOpen] = useState(false);
  const [vfioStudioModalOpen, setVfioStudioModalOpen] = useState(false);
  const [blockTargetModalOpen, setBlockTargetModalOpen] = useState(false);
  const [haFailoverModalOpen, setHaFailoverModalOpen] = useState(false);
  const [canaryFreezeModalOpen, setCanaryFreezeModalOpen] = useState(false);
  const [githubOtaModalOpen, setGithubOtaModalOpen] = useState(false);
  const [rcloneCloudModalOpen, setRcloneCloudModalOpen] = useState(false);
  const [kvmSnapshotsModalOpen, setKvmSnapshotsModalOpen] = useState(false);
  const [observabilityStackModalOpen, setObservabilityStackModalOpen] = useState(false);
  const [zeroTrustSiemModalOpen, setZeroTrustSiemModalOpen] = useState(false);
  const [liveTopologyModalOpen, setLiveTopologyModalOpen] = useState(false);
  const [snapshotDiffModalOpen, setSnapshotDiffModalOpen] = useState(false);
  const [maintenanceAutopilotModalOpen, setMaintenanceAutopilotModalOpen] = useState(false);
  const [energyPvModalOpen, setEnergyPvModalOpen] = useState(false);
  const [fleetMeshModalOpen, setFleetMeshModalOpen] = useState(false);
  const [hwNvmeZfsModalOpen, setHwNvmeZfsModalOpen] = useState(false);
  const [localSearchModalOpen, setLocalSearchModalOpen] = useState(false);
  const [familyQuotasModalOpen, setFamilyQuotasModalOpen] = useState(false);
  const [activityTimelineModalOpen, setActivityTimelineModalOpen] = useState(false);
  const [capacityRaidModalOpen, setCapacityRaidModalOpen] = useState(false);
  const [gpuPassthroughModalOpen, setGpuPassthroughModalOpen] = useState(false);
  const [composeProxyModalOpen, setComposeProxyModalOpen] = useState(false);
  const [dualNasFailoverModalOpen, setDualNasFailoverModalOpen] = useState(false);
  const [webhookRouterModalOpen, setWebhookRouterModalOpen] = useState(false);
  const [securityHardeningModalOpen, setSecurityHardeningModalOpen] = useState(false);
  const [airGapVaultModalOpen, setAirGapVaultModalOpen] = useState(false);
  const [diskMigrationModalOpen, setDiskMigrationModalOpen] = useState(false);
  const [livePerfModalOpen, setLivePerfModalOpen] = useState(false);
  const [localMediaOcrModalOpen, setLocalMediaOcrModalOpen] = useState(false);
  const [zfsTpmKeyEscrowModalOpen, setZfsTpmKeyEscrowModalOpen] = useState(false);
  const [clientBackupHubModalOpen, setClientBackupHubModalOpen] = useState(false);
  const [lanDnsAdblockModalOpen, setLanDnsAdblockModalOpen] = useState(false);
  const [localRegistryMirrorModalOpen, setLocalRegistryMirrorModalOpen] = useState(false);
  const [kvmCloudInitSandboxModalOpen, setKvmCloudInitSandboxModalOpen] = useState(false);
  const [pxeBaremetalModalOpen, setPxeBaremetalModalOpen] = useState(false);
  const [nvrFrigateModalOpen, setNvrFrigateModalOpen] = useState(false);
  const [smarthomeGatewayModalOpen, setSmarthomeGatewayModalOpen] = useState(false);
  const [edgeAiConsoleModalOpen, setEdgeAiConsoleModalOpen] = useState(false);
  const [shortcutHudOpen, setShortcutHudOpen] = useState(false);
  const [workspaceTilingState, setWorkspaceTilingState] = useState<DesktopWorkspaceTilingState>(() =>
    loadWorkspaceTilingState()
  );
  const [splitRatio, setSplitRatio] = useState<'50-50' | '65-35' | '60-40' | '40-60' | 'quad'>('50-50');
  const [workspaceProfilesState, setWorkspaceProfilesState] = useState<WorkspaceProfilesStoreState>(() =>
    loadWorkspaceProfilesLocal()
  );
  const [desktopWidgetsState, setDesktopWidgetsState] = useState<DesktopWidgetsStoreState>(() =>
    loadDesktopWidgetsLocal()
  );
  const [circleDockState, setCircleDockState] = useState<CircleDockState>(() => {
    const firstRunDone =
      typeof window !== 'undefined' &&
      window.localStorage.getItem('arctisos_first_run_done_v1') === '1';
    return loadCircleDockState(firstRunDone);
  });
  const [circleDockLiveSynced, setCircleDockLiveSynced] = useState(false);
  const circleDockSyncTimerRef = useRef<number | null>(null);
  const [iconRailPosition, setIconRailPosition] = useState<DesktopIconRailPosition>(() =>
    loadDesktopIconRailPosition()
  );
  const [rightStatusCollapsed, setRightStatusCollapsed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.localStorage.getItem('arctis_right_status_collapsed_v1') === '1';
  });
  const [alertMuteState, setAlertMuteState] = useState<AlertMuteState>(() => loadAlertMuteState());
  const [notifSeverityFilter, setNotifSeverityFilter] = useState<'all' | 'critical' | 'warn' | 'info'>('all');
  const [inboxInitialTab, setInboxInitialTab] = useState<'inbox' | 'mute' | 'rules'>('inbox');

  const updateIconRailPosition = (next: DesktopIconRailPosition) => {
    setIconRailPosition(next);
    saveDesktopIconRailPosition(next);
  };

  const toggleRightStatusCollapsed = () => {
    setRightStatusCollapsed((prev) => {
      const next = !prev;
      if (typeof window !== 'undefined') {
        try {
          window.localStorage.setItem('arctis_right_status_collapsed_v1', next ? '1' : '0');
        } catch {
          // ignore storage quota
        }
      }
      return next;
    });
  };

  const updateCircleDockState = (next: CircleDockState) => {
    setCircleDockState(next);
    saveCircleDockState(next);
    if (connectionMode === 'live-host' && isAdminAuthenticated && adminToken) {
      if (circleDockSyncTimerRef.current) {
        window.clearTimeout(circleDockSyncTimerRef.current);
      }
      circleDockSyncTimerRef.current = window.setTimeout(() => {
        void saveLiveCircleDockState(adminToken, next)
          .then((res) => {
            if (res.ok) setCircleDockLiveSynced(true);
          })
          .catch(() => {
            setCircleDockLiveSynced(false);
          });
      }, 320);
    }
  };

  const persistWorkspaceProfiles = (next: WorkspaceProfilesStoreState) => {
    setWorkspaceProfilesState(next);
    saveWorkspaceProfilesLocal(next);
    if (connectionMode === 'live-host' && isAdminAuthenticated && adminToken) {
      void saveLiveWorkspaceProfilesState(adminToken, {
        activeProfileId: next.activeProfileId,
        profiles: next.profiles,
      }).catch(() => undefined);
    }
  };

  const persistDesktopWidgets = (next: DesktopWidgetsStoreState) => {
    setDesktopWidgetsState(next);
    saveDesktopWidgetsLocal(next);
    if (connectionMode === 'live-host' && isAdminAuthenticated && adminToken) {
      void saveLiveDesktopWidgetsState(adminToken, {
        enabled: next.enabled,
        glassPreset: next.glassPreset,
        pinnedSplitTabs: next.pinnedSplitTabs,
        widgets: next.widgets,
      }).catch(() => undefined);
    }
  };

  const applyDesktopWorkspaceProfile = (profile: DesktopWorkspaceProfile) => {
    onSelectSection(profile.primarySection);
    if (onChangeSplitSection) {
      onChangeSplitSection(profile.splitSection);
    }
    setSplitRatio(profile.splitRatio);
    setWindowState('maximized');
    updateCircleDockState({
      ...circleDockState,
      mode: profile.dockMode,
      activeSubRingId: profile.dockSubRingId,
      glassPreset: profile.dockGlassPreset,
      hudEnabled: profile.dockHudEnabled,
    });
    persistWorkspaceProfiles({
      ...workspaceProfilesState,
      activeProfileId: profile.id,
    });
    onNotify?.(`Workspace-Profil „${profile.name}“ geladen.`);
  };

  const saveCurrentWorkspaceAsProfile = () => {
    const label = `${currentApp.shortLabel}${splitSection ? ` + ${splitSection}` : ''}`;
    const created = createCustomWorkspaceProfile({
      name: `Profil: ${label}`,
      description: `Gespeichertes Layout (${splitRatio}) mit Circle Dock (${circleDockState.glassPreset}).`,
      primarySection: activeSection,
      splitSection: splitSection || null,
      splitRatio,
      dockMode: circleDockState.mode,
      dockSubRingId: circleDockState.activeSubRingId,
      dockGlassPreset: circleDockState.glassPreset,
      dockHudEnabled: circleDockState.hudEnabled,
    });
    const next: WorkspaceProfilesStoreState = {
      activeProfileId: created.id,
      profiles: [...workspaceProfilesState.profiles, created],
    };
    persistWorkspaceProfiles(next);
    onNotify?.(`Workspace-Profil „${created.name}“ gespeichert.`);
  };

  const syncCircleDockFromHost = async () => {
    if (connectionMode !== 'live-host' || !isAdminAuthenticated || !adminToken) return;
    try {
      const res = await fetchLiveCircleDockState(adminToken);
      if (res.ok && res.state) {
        const merged = sanitizeCircleDockState(
          res.state as Partial<CircleDockState>,
          Boolean(res.firstRunCompleted)
        );
        setCircleDockState(merged);
        saveCircleDockState(merged);
        setCircleDockLiveSynced(true);
      }
    } catch {
      setCircleDockLiveSynced(false);
    }
    try {
      const wsRes = await fetchLiveWorkspaceProfilesState(adminToken);
      if (wsRes.ok && Array.isArray(wsRes.profiles)) {
        const mergedProfiles = mergeWithBuiltinProfiles(wsRes.profiles as DesktopWorkspaceProfile[]);
        const nextWs: WorkspaceProfilesStoreState = {
          activeProfileId: wsRes.activeProfileId || null,
          profiles: mergedProfiles,
        };
        setWorkspaceProfilesState(nextWs);
        saveWorkspaceProfilesLocal(nextWs);
      }
    } catch {
      // keep local profiles
    }
    try {
      const widgetRes = await fetchLiveDesktopWidgetsState(adminToken);
      if (widgetRes.ok) {
        const mergedWidgets = sanitizeDesktopWidgetsState({
          enabled: widgetRes.enabled,
          glassPreset: widgetRes.glassPreset,
          pinnedSplitTabs: widgetRes.pinnedSplitTabs as NavSectionId[],
          widgets: widgetRes.widgets as DesktopWidgetsStoreState['widgets'],
          updatedAtIso: widgetRes.updatedAtIso || new Date().toISOString(),
        });
        setDesktopWidgetsState(mergedWidgets);
        saveDesktopWidgetsLocal(mergedWidgets);
      }
    } catch {
      // keep local desktop widgets
    }
  };

  useEffect(() => {
    if (connectionMode === 'live-host' && isAdminAuthenticated && adminToken) {
      void syncCircleDockFromHost();
    } else {
      setCircleDockLiveSynced(false);
    }
  }, [connectionMode, isAdminAuthenticated, adminToken]);

  useEffect(() => {
    const onOpenPassport = () => setPassportModalOpen(true);
    const onOpenRunbooks = (evt: Event) => {
      const detail = (evt as CustomEvent<{ runbookId?: RunbookId }>)?.detail;
      if (detail?.runbookId) setRunbookInitialId(detail.runbookId);
      setRunbookModalOpen(true);
    };
    const onOpenPreflight = (evt: Event) => {
      const detail = (evt as CustomEvent<{ scenario?: MaintenanceScenarioId }>)?.detail;
      if (detail?.scenario) setPreflightInitialScenario(detail.scenario);
      setPreflightModalOpen(true);
    };
    const onOpenCompliance = (evt: Event) => {
      const detail = (evt as CustomEvent<{ baseline?: ComplianceBaselineId }>)?.detail;
      if (detail?.baseline) setComplianceInitialBaseline(detail.baseline);
      setComplianceModalOpen(true);
    };
    const onOpenDrSimulator = (evt: Event) => {
      const detail = (evt as CustomEvent<{ scenario?: DrScenarioId }>)?.detail;
      if (detail?.scenario) setDrInitialScenario(detail.scenario);
      setDrSimulatorOpen(true);
    };
    const onOpenConfigDiff = () => setConfigDiffModalOpen(true);
    const onOpenFleetCompliance = () => setFleetComplianceModalOpen(true);
    const onOpenSreCommandCenter = (evt: Event) => {
      const detail = (evt as CustomEvent<{ tab?: SreCommandCenterTab }>)?.detail;
      setSreInitialTab(detail?.tab || 'evidence-vault');
      setSreModalOpen(true);
    };
    const onOpenEvidenceVault = () => {
      setSreInitialTab('evidence-vault');
      setSreModalOpen(true);
    };
    const onOpenSlaLedger = () => {
      setSreInitialTab('sla-ledger');
      setSreModalOpen(true);
    };
    const onOpenRaidPlanner = () => {
      setSreInitialTab('raid-planner');
      setSreModalOpen(true);
    };
    const onToggleCircleDock = () => {
      setWindowState('desktop');
      setCircleDockState((prev) => {
        const next = { ...prev, visible: !prev.visible, collapsed: false };
        saveCircleDockState(next);
        return next;
      });
    };
    const onOpenDatasetTree = () => setDatasetTreeModalOpen(true);
    const onOpenPacmanCve = () => setPacmanCveModalOpen(true);
    const onOpenNetComposer = () => setNetComposerModalOpen(true);
    const onOpenZfsReplication = () => setZfsReplicationModalOpen(true);
    const onOpenComposeStudio = () => setComposeStudioModalOpen(true);
    const onOpenBackupDrill = () => setBackupDrillModalOpen(true);
    const onOpenThermalUps = () => setThermalUpsModalOpen(true);
    const onOpenRuleEngine = () => setRuleEngineModalOpen(true);
    const onOpenProxyAcme = () => setProxyAcmeModalOpen(true);
    const onOpenProtocolS3 = () => setProtocolS3ModalOpen(true);
    const onOpenRbacSftp = () => setRbacSftpModalOpen(true);
    const onOpenBootJournal = () => setBootJournalModalOpen(true);
    const onOpenPowerBurnin = () => setPowerBurninModalOpen(true);
    const onOpenSelfHostedCatalog = () => setSelfHostedCatalogModalOpen(true);
    const onOpenVfioStudio = () => setVfioStudioModalOpen(true);
    const onOpenBlockTarget = () => setBlockTargetModalOpen(true);
    const onOpenHaFailover = () => setHaFailoverModalOpen(true);
    const onOpenCanaryFreeze = () => setCanaryFreezeModalOpen(true);
    const onOpenGithubOta = () => setGithubOtaModalOpen(true);
    const onOpenRcloneCloud = () => setRcloneCloudModalOpen(true);
    const onOpenKvmSnapshots = () => setKvmSnapshotsModalOpen(true);
    const onOpenObservabilityStack = () => setObservabilityStackModalOpen(true);
    const onOpenZeroTrustSiem = () => setZeroTrustSiemModalOpen(true);
    const onOpenLiveTopology = () => setLiveTopologyModalOpen(true);
    const onOpenSnapshotDiff = () => setSnapshotDiffModalOpen(true);
    const onOpenMaintenanceAutopilot = () => setMaintenanceAutopilotModalOpen(true);
    const onOpenEnergyPv = () => setEnergyPvModalOpen(true);
    const onOpenFleetMesh = () => setFleetMeshModalOpen(true);
    const onOpenHwNvmeZfs = () => setHwNvmeZfsModalOpen(true);
    const onOpenLocalSearch = () => setLocalSearchModalOpen(true);
    const onOpenFamilyQuotas = () => setFamilyQuotasModalOpen(true);
    const onOpenActivityTimeline = () => setActivityTimelineModalOpen(true);
    const onOpenCapacityRaid = () => setCapacityRaidModalOpen(true);
    const onOpenGpuPassthrough = () => setGpuPassthroughModalOpen(true);
    const onOpenComposeProxy = () => setComposeProxyModalOpen(true);
    const onOpenDualNasFailover = () => setDualNasFailoverModalOpen(true);
    const onOpenWebhookRouter = () => setWebhookRouterModalOpen(true);
    const onOpenSecurityHardening = () => setSecurityHardeningModalOpen(true);
    const onOpenAirGapVault = () => setAirGapVaultModalOpen(true);
    const onOpenDiskMigration = () => setDiskMigrationModalOpen(true);
    const onOpenLivePerf = () => setLivePerfModalOpen(true);
    const onOpenLocalMediaOcr = () => setLocalMediaOcrModalOpen(true);
    const onOpenZfsTpmKeyEscrow = () => setZfsTpmKeyEscrowModalOpen(true);
    const onOpenClientBackupHub = () => setClientBackupHubModalOpen(true);
    const onOpenLanDnsAdblock = () => setLanDnsAdblockModalOpen(true);
    const onOpenLocalRegistryMirror = () => setLocalRegistryMirrorModalOpen(true);
    const onOpenKvmCloudInitSandbox = () => setKvmCloudInitSandboxModalOpen(true);
    const onOpenPxeBaremetal = () => setPxeBaremetalModalOpen(true);
    const onOpenNvrFrigate = () => setNvrFrigateModalOpen(true);
    const onOpenSmarthomeGateway = () => setSmarthomeGatewayModalOpen(true);
    const onOpenEdgeAiConsole = () => setEdgeAiConsoleModalOpen(true);
    const onOpenShortcutHud = () => setShortcutHudOpen((prev) => !prev);
    const onToggleSplitView = () => {
      if (!onChangeSplitSection) return;
      if (splitSection) {
        onChangeSplitSection(null);
      } else {
        const fallbackRight: NavSectionId =
          activeSection === 'storage' ? 'terminal' : activeSection === 'dashboard' ? 'storage' : 'dashboard';
        onChangeSplitSection(fallbackRight);
        setWindowState('maximized');
      }
    };
    window.addEventListener('arctis:open-handover-passport', onOpenPassport);
    window.addEventListener('arctis:open-incident-runbooks', onOpenRunbooks);
    window.addEventListener('arctis:open-maintenance-preflight', onOpenPreflight);
    window.addEventListener('arctis:open-compliance-drift', onOpenCompliance);
    window.addEventListener('arctis:open-dr-simulator', onOpenDrSimulator);
    window.addEventListener('arctis:open-config-diff-rollback', onOpenConfigDiff);
    window.addEventListener('arctis:open-fleet-compliance', onOpenFleetCompliance);
    window.addEventListener('arctis:open-sre-command-center', onOpenSreCommandCenter);
    window.addEventListener('arctis:open-evidence-vault', onOpenEvidenceVault);
    window.addEventListener('arctis:open-sla-ledger', onOpenSlaLedger);
    window.addEventListener('arctis:open-raid-planner', onOpenRaidPlanner);
    window.addEventListener('arctis:toggle-circle-dock', onToggleCircleDock);
    window.addEventListener('arctis:open-dataset-tree', onOpenDatasetTree);
    window.addEventListener('arctis:open-pacman-cve', onOpenPacmanCve);
    window.addEventListener('arctis:open-net-composer', onOpenNetComposer);
    window.addEventListener('arctis:open-zfs-replication', onOpenZfsReplication);
    window.addEventListener('arctis:open-compose-studio', onOpenComposeStudio);
    window.addEventListener('arctis:open-backup-drill', onOpenBackupDrill);
    window.addEventListener('arctis:open-thermal-ups', onOpenThermalUps);
    window.addEventListener('arctis:open-thermal-ups-guard', onOpenThermalUps);
    window.addEventListener('arctis:open-rule-engine', onOpenRuleEngine);
    window.addEventListener('arctis:open-proxy-acme-studio', onOpenProxyAcme);
    window.addEventListener('arctis:open-protocol-s3-studio', onOpenProtocolS3);
    window.addEventListener('arctis:open-rbac-sftp-manager', onOpenRbacSftp);
    window.addEventListener('arctis:open-boot-journal-analyzer', onOpenBootJournal);
    window.addEventListener('arctis:open-power-burnin-lab', onOpenPowerBurnin);
    window.addEventListener('arctis:open-selfhosted-catalog', onOpenSelfHostedCatalog);
    window.addEventListener('arctis:open-vfio-studio', onOpenVfioStudio);
    window.addEventListener('arctis:open-block-target', onOpenBlockTarget);
    window.addEventListener('arctis:open-ha-failover', onOpenHaFailover);
    window.addEventListener('arctis:open-canary-freeze', onOpenCanaryFreeze);
    window.addEventListener('arctis:open-github-ota', onOpenGithubOta);
    window.addEventListener('arctis:open-rclone-cloud', onOpenRcloneCloud);
    window.addEventListener('arctis:open-kvm-snapshots', onOpenKvmSnapshots);
    window.addEventListener('arctis:open-observability-stack', onOpenObservabilityStack);
    window.addEventListener('arctis:open-zero-trust-siem', onOpenZeroTrustSiem);
    window.addEventListener('arctis:open-live-topology', onOpenLiveTopology);
    window.addEventListener('arctis:open-snapshot-diff', onOpenSnapshotDiff);
    window.addEventListener('arctis:open-maintenance-autopilot', onOpenMaintenanceAutopilot);
    window.addEventListener('arctis:open-energy-pv', onOpenEnergyPv);
    window.addEventListener('arctis:open-fleet-mesh', onOpenFleetMesh);
    window.addEventListener('arctis:open-hw-nvme-zfs', onOpenHwNvmeZfs);
    window.addEventListener('arctis:open-local-search', onOpenLocalSearch);
    window.addEventListener('arctis:open-family-quotas', onOpenFamilyQuotas);
    window.addEventListener('arctis:open-activity-timeline', onOpenActivityTimeline);
    window.addEventListener('arctis:open-capacity-raid-planner', onOpenCapacityRaid);
    window.addEventListener('arctis:open-gpu-passthrough', onOpenGpuPassthrough);
    window.addEventListener('arctis:open-compose-proxy-tls', onOpenComposeProxy);
    window.addEventListener('arctis:open-dual-nas-failover', onOpenDualNasFailover);
    window.addEventListener('arctis:open-webhook-router', onOpenWebhookRouter);
    window.addEventListener('arctis:open-security-hardening', onOpenSecurityHardening);
    window.addEventListener('arctis:open-airgap-vault', onOpenAirGapVault);
    window.addEventListener('arctis:open-disk-migration', onOpenDiskMigration);
    window.addEventListener('arctis:open-live-perf', onOpenLivePerf);
    window.addEventListener('arctis:open-local-media-ocr', onOpenLocalMediaOcr);
    window.addEventListener('arctis:open-zfs-tpm-keyescrow', onOpenZfsTpmKeyEscrow);
    window.addEventListener('arctis:open-client-backup-hub', onOpenClientBackupHub);
    window.addEventListener('arctis:open-lan-dns-adblock', onOpenLanDnsAdblock);
    window.addEventListener('arctis:open-local-registry-mirror', onOpenLocalRegistryMirror);
    window.addEventListener('arctis:open-kvm-cloudinit-sandbox', onOpenKvmCloudInitSandbox);
    window.addEventListener('arctis:open-pxe-baremetal', onOpenPxeBaremetal);
    window.addEventListener('arctis:open-nvr-frigate', onOpenNvrFrigate);
    window.addEventListener('arctis:open-smarthome-gateway', onOpenSmarthomeGateway);
    window.addEventListener('arctis:open-edge-ai-console', onOpenEdgeAiConsole);
    window.addEventListener('arctis:open-shortcut-hud', onOpenShortcutHud);
    window.addEventListener('arctis:toggle-split-view', onToggleSplitView);
    return () => {
      window.removeEventListener('arctis:open-handover-passport', onOpenPassport);
      window.removeEventListener('arctis:open-incident-runbooks', onOpenRunbooks);
      window.removeEventListener('arctis:open-maintenance-preflight', onOpenPreflight);
      window.removeEventListener('arctis:open-compliance-drift', onOpenCompliance);
      window.removeEventListener('arctis:open-dr-simulator', onOpenDrSimulator);
      window.removeEventListener('arctis:open-config-diff-rollback', onOpenConfigDiff);
      window.removeEventListener('arctis:open-fleet-compliance', onOpenFleetCompliance);
      window.removeEventListener('arctis:open-sre-command-center', onOpenSreCommandCenter);
      window.removeEventListener('arctis:open-evidence-vault', onOpenEvidenceVault);
      window.removeEventListener('arctis:open-sla-ledger', onOpenSlaLedger);
      window.removeEventListener('arctis:open-raid-planner', onOpenRaidPlanner);
      window.removeEventListener('arctis:toggle-circle-dock', onToggleCircleDock);
      window.removeEventListener('arctis:open-dataset-tree', onOpenDatasetTree);
      window.removeEventListener('arctis:open-pacman-cve', onOpenPacmanCve);
      window.removeEventListener('arctis:open-net-composer', onOpenNetComposer);
      window.removeEventListener('arctis:open-zfs-replication', onOpenZfsReplication);
      window.removeEventListener('arctis:open-compose-studio', onOpenComposeStudio);
      window.removeEventListener('arctis:open-backup-drill', onOpenBackupDrill);
      window.removeEventListener('arctis:open-thermal-ups', onOpenThermalUps);
      window.removeEventListener('arctis:open-thermal-ups-guard', onOpenThermalUps);
      window.removeEventListener('arctis:open-rule-engine', onOpenRuleEngine);
      window.removeEventListener('arctis:open-proxy-acme-studio', onOpenProxyAcme);
      window.removeEventListener('arctis:open-protocol-s3-studio', onOpenProtocolS3);
      window.removeEventListener('arctis:open-rbac-sftp-manager', onOpenRbacSftp);
      window.removeEventListener('arctis:open-boot-journal-analyzer', onOpenBootJournal);
      window.removeEventListener('arctis:open-power-burnin-lab', onOpenPowerBurnin);
      window.removeEventListener('arctis:open-selfhosted-catalog', onOpenSelfHostedCatalog);
      window.removeEventListener('arctis:open-vfio-studio', onOpenVfioStudio);
      window.removeEventListener('arctis:open-block-target', onOpenBlockTarget);
      window.removeEventListener('arctis:open-ha-failover', onOpenHaFailover);
      window.removeEventListener('arctis:open-canary-freeze', onOpenCanaryFreeze);
      window.removeEventListener('arctis:open-github-ota', onOpenGithubOta);
      window.removeEventListener('arctis:open-rclone-cloud', onOpenRcloneCloud);
      window.removeEventListener('arctis:open-kvm-snapshots', onOpenKvmSnapshots);
      window.removeEventListener('arctis:open-observability-stack', onOpenObservabilityStack);
      window.removeEventListener('arctis:open-zero-trust-siem', onOpenZeroTrustSiem);
      window.removeEventListener('arctis:open-live-topology', onOpenLiveTopology);
      window.removeEventListener('arctis:open-snapshot-diff', onOpenSnapshotDiff);
      window.removeEventListener('arctis:open-maintenance-autopilot', onOpenMaintenanceAutopilot);
      window.removeEventListener('arctis:open-energy-pv', onOpenEnergyPv);
      window.removeEventListener('arctis:open-fleet-mesh', onOpenFleetMesh);
      window.removeEventListener('arctis:open-hw-nvme-zfs', onOpenHwNvmeZfs);
      window.removeEventListener('arctis:open-local-search', onOpenLocalSearch);
      window.removeEventListener('arctis:open-family-quotas', onOpenFamilyQuotas);
      window.removeEventListener('arctis:open-activity-timeline', onOpenActivityTimeline);
      window.removeEventListener('arctis:open-capacity-raid-planner', onOpenCapacityRaid);
      window.removeEventListener('arctis:open-gpu-passthrough', onOpenGpuPassthrough);
      window.removeEventListener('arctis:open-compose-proxy-tls', onOpenComposeProxy);
      window.removeEventListener('arctis:open-dual-nas-failover', onOpenDualNasFailover);
      window.removeEventListener('arctis:open-webhook-router', onOpenWebhookRouter);
      window.removeEventListener('arctis:open-security-hardening', onOpenSecurityHardening);
      window.removeEventListener('arctis:open-airgap-vault', onOpenAirGapVault);
      window.removeEventListener('arctis:open-disk-migration', onOpenDiskMigration);
      window.removeEventListener('arctis:open-live-perf', onOpenLivePerf);
      window.removeEventListener('arctis:open-local-media-ocr', onOpenLocalMediaOcr);
      window.removeEventListener('arctis:open-zfs-tpm-keyescrow', onOpenZfsTpmKeyEscrow);
      window.removeEventListener('arctis:open-client-backup-hub', onOpenClientBackupHub);
      window.removeEventListener('arctis:open-lan-dns-adblock', onOpenLanDnsAdblock);
      window.removeEventListener('arctis:open-local-registry-mirror', onOpenLocalRegistryMirror);
      window.removeEventListener('arctis:open-kvm-cloudinit-sandbox', onOpenKvmCloudInitSandbox);
      window.removeEventListener('arctis:open-pxe-baremetal', onOpenPxeBaremetal);
      window.removeEventListener('arctis:open-nvr-frigate', onOpenNvrFrigate);
      window.removeEventListener('arctis:open-smarthome-gateway', onOpenSmarthomeGateway);
      window.removeEventListener('arctis:open-edge-ai-console', onOpenEdgeAiConsole);
      window.removeEventListener('arctis:open-shortcut-hud', onOpenShortcutHud);
      window.removeEventListener('arctis:toggle-split-view', onToggleSplitView);
    };
  }, [activeSection, splitSection, onChangeSplitSection]);

  const handleSelectVirtualWorkspace = (wsId: VirtualWorkspaceSlot['id']) => {
    const target = workspaceTilingState.workspaces.find((w) => w.id === wsId);
    if (!target) return;
    const nextState: DesktopWorkspaceTilingState = {
      ...workspaceTilingState,
      activeWorkspaceId: wsId,
    };
    setWorkspaceTilingState(nextState);
    saveWorkspaceTilingState(nextState);
    if (target.activeAppId) {
      onSelectSection(target.activeAppId);
      setWindowState('maximized');
    } else {
      setWindowState('desktop');
    }
    if (onChangeSplitSection) {
      if (target.tilingPreset === 'full') {
        onChangeSplitSection(null);
      } else {
        onChangeSplitSection(target.secondaryAppId || (target.activeAppId === 'storage' ? 'smartctl' : 'storage'));
        setSplitRatio(
          target.tilingPreset === 'split-65'
            ? '65-35'
            : target.tilingPreset === 'quad'
            ? 'quad'
            : '50-50'
        );
      }
    }
    onNotify?.(`Arbeitsbereich gewechselt: ${target.label} (${target.tilingPreset})`);
  };

  const handleApplyWindowTilingPreset = (preset: WindowTilingPreset) => {
    const nextWorkspaces = workspaceTilingState.workspaces.map((ws) =>
      ws.id === workspaceTilingState.activeWorkspaceId ? { ...ws, tilingPreset: preset } : ws
    );
    const nextState: DesktopWorkspaceTilingState = {
      ...workspaceTilingState,
      workspaces: nextWorkspaces,
    };
    setWorkspaceTilingState(nextState);
    saveWorkspaceTilingState(nextState);
    if (preset === 'full') {
      onChangeSplitSection?.(null);
      setSplitRatio('50-50');
    } else {
      setWindowState('maximized');
      if (!splitSection && onChangeSplitSection) {
        onChangeSplitSection(activeSection === 'storage' ? 'smartctl' : 'storage');
      }
      setSplitRatio(preset === 'split-65' ? '65-35' : preset === 'quad' ? 'quad' : '50-50');
    }
  };

  const handleRunDesktopShortcut = (item: DesktopShortcutItem) => {
    if (item.actionType === 'command-palette') {
      setSearchOpen(true);
    } else if (item.actionType === 'workspace') {
      handleSelectVirtualWorkspace(item.actionValue as VirtualWorkspaceSlot['id']);
    } else if (item.actionType === 'tiling') {
      handleApplyWindowTilingPreset(item.actionValue as WindowTilingPreset);
    } else if (item.actionType === 'event') {
      window.dispatchEvent(new CustomEvent(item.actionValue));
    }
  };

  useEffect(() => {
    const onGlobalKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (e.key === 'Escape' && shortcutHudOpen) {
        setShortcutHudOpen(false);
        return;
      }
      if (inInput) return;
      if (e.key === '?' || (e.altKey && e.key.toLowerCase() === 'k')) {
        e.preventDefault();
        setShortcutHudOpen((prev) => !prev);
      } else if (e.altKey && ['1', '2', '3', '4'].includes(e.key)) {
        e.preventDefault();
        handleSelectVirtualWorkspace(`ws-${e.key}` as VirtualWorkspaceSlot['id']);
      } else if (e.altKey && e.key.toLowerCase() === 'm') {
        e.preventDefault();
        handleApplyWindowTilingPreset('full');
      } else if (e.altKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        handleApplyWindowTilingPreset('split-65');
      } else if (e.altKey && e.key.toLowerCase() === 'q') {
        e.preventDefault();
        handleApplyWindowTilingPreset('quad');
      }
    };
    window.addEventListener('keydown', onGlobalKeyDown);
    return () => window.removeEventListener('keydown', onGlobalKeyDown);
  }, [shortcutHudOpen, workspaceTilingState, activeSection, splitSection]);

  const handleUpdateAlertMuteState = (next: AlertMuteState) => {
    setAlertMuteState(next);
    saveAlertMuteState(next);
  };

  const prefsSyncedFromHostRef = useRef(false);

  // Hydrate user preferences (favorites, compact Pro mode, view role, workspace profile, hidden & recent modules)
  useEffect(() => {
    if (connectionMode !== 'live-host' || !isAdminAuthenticated || !adminToken) {
      prefsSyncedFromHostRef.current = false;
      return;
    }
    let cancelled = false;
    void fetchLiveUiPreferences(adminToken)
      .then((prefs) => {
        if (cancelled) return;
        if (Array.isArray(prefs.pinnedFavorites) && prefs.pinnedFavorites.length > 0) {
          setPinnedFavorites(prefs.pinnedFavorites as NavSectionId[]);
          try {
            window.localStorage.setItem('arctis_pinned_favorites', JSON.stringify(prefs.pinnedFavorites));
          } catch {
            // Ignore
          }
        }
        setCompactMode(Boolean(prefs.compactMode));
        setViewRole(prefs.viewRole === 'standard' ? 'standard' : 'admin');
        if (prefs.experienceMode === 'daily' || prefs.experienceMode === 'expert') {
          setExperienceMode(prefs.experienceMode);
          try {
            window.localStorage.setItem('arctis_experience_mode', prefs.experienceMode);
          } catch {
            // Ignore
          }
        }
        if (prefs.workspaceProfile) {
          setWorkspaceProfile(prefs.workspaceProfile);
          try {
            window.localStorage.setItem('arctis_workspace_profile', prefs.workspaceProfile);
          } catch {
            // Ignore
          }
        }
        if (Array.isArray(prefs.hiddenSections)) {
          const cleanHidden = prefs.hiddenSections.filter((x) => x !== 'dashboard') as NavSectionId[];
          setHiddenSections(cleanHidden);
          try {
            window.localStorage.setItem('arctis_hidden_sections', JSON.stringify(cleanHidden));
          } catch {
            // Ignore
          }
        }
        if (Array.isArray(prefs.recentSections)) {
          setRecentSections(prefs.recentSections.slice(0, 6) as NavSectionId[]);
        }
        prefsSyncedFromHostRef.current = true;
      })
      .catch(() => {
        prefsSyncedFromHostRef.current = true;
      });
    return () => {
      cancelled = true;
    };
  }, [connectionMode, isAdminAuthenticated, adminToken]);

  const persistPrefsToHost = (next: {
    pinnedFavorites: NavSectionId[];
    compactMode: boolean;
    viewRole: 'admin' | 'standard';
    experienceMode?: ExperienceMode;
    workspaceProfile?: WorkspaceProfileId;
    hiddenSections?: NavSectionId[];
    recentSections?: NavSectionId[];
  }) => {
    if (connectionMode !== 'live-host' || !isAdminAuthenticated || !adminToken || !prefsSyncedFromHostRef.current) {
      return;
    }
    void saveLiveUiPreferences(adminToken, {
      pinnedFavorites: next.pinnedFavorites,
      compactMode: next.compactMode,
      viewRole: next.viewRole,
      experienceMode: next.experienceMode ?? experienceMode,
      workspaceProfile: next.workspaceProfile ?? workspaceProfile,
      hiddenSections: next.hiddenSections ?? hiddenSections,
      recentSections: next.recentSections ?? recentSections,
    }).catch(() => {
      // Non-fatal background sync
    });
  };

  const handleChangeExperienceMode = (nextMode: ExperienceMode) => {
    setExperienceMode(nextMode);
    try {
      window.localStorage.setItem('arctis_experience_mode', nextMode);
    } catch {
      // Ignore
    }
    persistPrefsToHost({ pinnedFavorites, compactMode, viewRole, experienceMode: nextMode });
    onNotify?.(
      nextMode === 'daily'
        ? 'Alltags-Modus aktiv — schlanke Kern-Navigation (alle 189 Module weiter über Strg+K erreichbar).'
        : 'Experten-Modus aktiv — alle 189 Fach- und Host-Module eingeblendet.'
    );
  };

  useEffect(() => {
    applyArctisDensityToDocument(compactMode);
    try {
      window.localStorage.setItem('arctis_ui_density', compactMode ? 'compact' : 'comfortable');
    } catch {
      // Ignore storage errors
    }
    persistPrefsToHost({ pinnedFavorites, compactMode, viewRole });
  }, [compactMode]);

  useEffect(() => {
    applyArctisGlassPresetToDocument(circleDockState.glassPreset);
  }, [circleDockState.glassPreset]);

  useEffect(() => {
    try {
      window.localStorage.setItem('arctis_view_role', viewRole);
    } catch {
      // Ignore storage errors
    }
    if (viewRole === 'standard' && !STANDARD_USER_SECTIONS.includes(activeSection)) {
      onSelectSection('dashboard');
    }
    persistPrefsToHost({ pinnedFavorites, compactMode, viewRole });
  }, [viewRole, activeSection, onSelectSection]);

  const handleChangeWorkspaceProfile = (nextProfile: WorkspaceProfileId) => {
    setWorkspaceProfile(nextProfile);
    try {
      window.localStorage.setItem('arctis_workspace_profile', nextProfile);
    } catch {
      // Ignore
    }
    persistPrefsToHost({ pinnedFavorites, compactMode, viewRole, workspaceProfile: nextProfile });
  };

  const handleToggleHiddenSection = (id: NavSectionId) => {
    if (id === 'dashboard') return;
    setHiddenSections((prev) => {
      const next = prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id];
      try {
        window.localStorage.setItem('arctis_hidden_sections', JSON.stringify(next));
      } catch {
        // Ignore
      }
      persistPrefsToHost({ pinnedFavorites, compactMode, viewRole, hiddenSections: next });
      return next;
    });
  };

  const handleApplyHiddenSections = (ids: NavSectionId[]) => {
    const clean = Array.from(new Set(ids)).filter((item) => item !== 'dashboard');
    setHiddenSections(clean);
    try {
      window.localStorage.setItem('arctis_hidden_sections', JSON.stringify(clean));
    } catch {
      // Ignore
    }
    persistPrefsToHost({ pinnedFavorites, compactMode, viewRole, hiddenSections: clean });
  };

  const handleResetHiddenSections = () => {
    setHiddenSections([]);
    try {
      window.localStorage.setItem('arctis_hidden_sections', JSON.stringify([]));
    } catch {
      // Ignore
    }
    persistPrefsToHost({ pinnedFavorites, compactMode, viewRole, hiddenSections: [] });
  };

  const toggleFavorite = (id: NavSectionId, e?: React.MouseEvent) => {
    e?.stopPropagation();
    setPinnedFavorites((prev) => {
      const next = prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id];
      try {
        window.localStorage.setItem('arctis_pinned_favorites', JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      persistPrefsToHost({ pinnedFavorites: next, compactMode, viewRole });
      return next;
    });
  };

  const openAboutDialog = (tab: AboutDialogTab = 'history') => {
    setAboutModalTab(tab);
    setReleaseModalOpen(true);
  };

  const searchInputRef = useRef<HTMLInputElement>(null);
  const initialMountRef = useRef(true);

  const toggleSingleAppFocusMode = () => {
    setSingleAppFocusMode((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('arctis_single_app_focus_mode', next ? '1' : '0');
      } catch {
        // Ignore storage errors
      }
      if (next) {
        setOpenTabs((tabs) => (tabs.length > 0 || windowState !== 'desktop' ? [activeSection] : []));
        onNotify?.(
          'Einzelfenster-Fokusmodus aktiv — es bleibt stets nur 1 Subanwendung auf dem Desktop geöffnet (Funktionsfolge).'
        );
      } else {
        onNotify?.(
          'Einzelfenster-Fokusmodus deaktiviert — mehrere Subanwendungen können wieder parallel geöffnet bleiben.'
        );
      }
      return next;
    });
  };

  useEffect(() => {
    const onToggleFocusEvent = () => {
      toggleSingleAppFocusMode();
    };
    window.addEventListener('arctis:toggle-single-app-focus', onToggleFocusEvent);
    return () => window.removeEventListener('arctis:toggle-single-app-focus', onToggleFocusEvent);
  }, [activeSection, windowState]);

  useEffect(() => {
    setRecentSections((prev) => {
      const next = [activeSection, ...prev.filter((s) => s !== activeSection)].slice(0, 6);
      try {
        window.localStorage.setItem('arctis_recent_sections', JSON.stringify(next));
      } catch {
        // Ignore
      }
      return next;
    });
    if (initialMountRef.current) {
      initialMountRef.current = false;
      return;
    }
    setOpenTabs((prev) => {
      if (singleAppFocusMode) return [activeSection];
      return prev.includes(activeSection) ? prev : [...prev, activeSection];
    });
    setWindowState((prev) => (prev === 'desktop' ? 'windowed' : prev));
  }, [activeSection, singleAppFocusMode]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
        setSelectedCommandIdx(0);
        setMainMenuOpen(false);
        setNotifOpen(false);
        setUserMenuOpen(false);
        setLangMenuOpen(false);
        window.setTimeout(() => searchInputRef.current?.focus(), 40);
      } else if (e.altKey && e.key.toLowerCase() === 'c') {
        e.preventDefault();
        setWindowState('desktop');
        setCircleDockState((prev) => {
          const next = { ...prev, visible: true, collapsed: !prev.collapsed };
          saveCircleDockState(next);
          return next;
        });
      } else if (e.altKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent('arctis:toggle-split-view'));
      } else if (e.key === 'Escape') {
        setMainMenuOpen(false);
        setSearchOpen(false);
        setNotifOpen(false);
        setUserMenuOpen(false);
        setLangMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const isLiveHost = connectionMode === 'live-host';
  const permittedApps = useMemo(() => {
    const baseList = isLiveHost
      ? DSM_APPS.filter((a) => a.id !== 'isobuilder').map((a) =>
          a.id === 'system'
            ? {
                ...a,
                label: 'Sicherung & Backup',
                shortLabel: 'Sicherung',
                keywords: 'pqc post-quantum ml-kem backup restore wiederherstellung json konfiguration audit',
              }
            : a
        )
      : DSM_APPS;
    return viewRole === 'standard'
      ? baseList.filter((a) => STANDARD_USER_SECTIONS.includes(a.id))
      : baseList;
  }, [isLiveHost, viewRole]);

  const activeWorkspaceSpec = useMemo(
    () => WORKSPACE_PROFILES.find((p) => p.id === workspaceProfile) ?? WORKSPACE_PROFILES[0],
    [workspaceProfile]
  );

  const visibleApps = useMemo(() => {
    return permittedApps.filter((app) => {
      if (app.id === 'dashboard') return true;
      if (hiddenSections.includes(app.id)) return false;
      if (activeWorkspaceSpec.sections && !activeWorkspaceSpec.sections.includes(app.id)) return false;
      if (experienceMode === 'daily' && workspaceProfile === 'all' && !DAILY_CORE_SECTIONS.includes(app.id)) {
        return false;
      }
      return true;
    });
  }, [permittedApps, hiddenSections, activeWorkspaceSpec, experienceMode, workspaceProfile]);

  const visibleDesktopIconIds = useMemo(
    () =>
      DESKTOP_ICON_IDS.filter((id) => visibleApps.some((a) => a.id === id)),
    [visibleApps]
  );

  const visibleFavorites = useMemo(
    () =>
      pinnedFavorites
        .map((id) => permittedApps.find((a) => a.id === id))
        .filter((a): a is DsmAppDef => Boolean(a)),
    [pinnedFavorites, permittedApps]
  );

  const visibleRecents = useMemo(
    () =>
      recentSections
        .filter((id) => id !== activeSection)
        .map((id) => permittedApps.find((a) => a.id === id))
        .filter((a): a is DsmAppDef => Boolean(a))
        .slice(0, 4),
    [recentSections, activeSection, permittedApps]
  );

  const currentApp = permittedApps.find((a) => a.id === activeSection) ?? permittedApps[0];

  type PaletteEntry = {
    id: string;
    kind: 'action' | 'app' | 'module' | 'wizard';
    title: string;
    subtitle: string;
    target: NavSectionId;
    subTab?: string;
    appRef?: DsmAppDef;
    specialAction?: CommandSpecialAction;
  };

  const commandResults = useMemo<PaletteEntry[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    const entries: PaletteEntry[] = [];

    // 1. Executable Quick Actions first for rapid keyboard execution
    for (const item of COMMAND_CATALOG) {
      if (item.kind !== 'action') continue;
      if (isLiveHost && item.previewOnly) continue;
      if (viewRole === 'standard' && item.adminOnly) continue;
      if (commandFilter !== 'all' && commandFilter !== 'action') continue;
      if (
        !q ||
        item.title.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q) ||
        item.keywords.toLowerCase().includes(q)
      ) {
        entries.push({
          id: item.id,
          kind: item.kind,
          title: item.title,
          subtitle: item.subtitle,
          target: item.target,
          subTab: item.subTab,
          appRef: permittedApps.find((a) => a.id === item.target),
          specialAction: item.specialAction,
        });
      }
    }

    if (commandFilter === 'all' || commandFilter === 'app') {
      for (const app of permittedApps) {
        if (
          !q ||
          app.label.toLowerCase().includes(q) ||
          app.group.toLowerCase().includes(q) ||
          app.keywords.toLowerCase().includes(q)
        ) {
          const isHidden = hiddenSections.includes(app.id) || (experienceMode === 'daily' && !DAILY_CORE_SECTIONS.includes(app.id));
          entries.push({
            id: `app-${app.id}`,
            kind: 'app',
            title: app.label,
            subtitle: isHidden ? `${app.group} · Experten-Modul (Direktsprung)` : app.group,
            target: app.id,
            appRef: app,
          });
        }
      }
    }

    for (const item of COMMAND_CATALOG) {
      if (item.kind === 'action') continue;
      if (isLiveHost && item.previewOnly) continue;
      if (viewRole === 'standard' && item.adminOnly) continue;
      if (commandFilter !== 'all' && commandFilter !== item.kind) continue;
      if (
        !q ||
        item.title.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q) ||
        item.keywords.toLowerCase().includes(q)
      ) {
        entries.push({
          id: item.id,
          kind: item.kind,
          title: item.title,
          subtitle: item.subtitle,
          target: item.target,
          subTab: item.subTab,
          appRef: permittedApps.find((a) => a.id === item.target),
          specialAction: item.specialAction,
        });
      }
    }

    return entries.slice(0, 22);
  }, [commandFilter, experienceMode, hiddenSections, isLiveHost, permittedApps, searchQuery, viewRole]);

  const triggerQuickHostJob = async (kind: string, label: string) => {
    const primaryPool = state.pools.find((p) => p.fsType === 'ZFS')?.name || state.pools[0]?.name || 'tank';
    if (!isLiveHost) {
      window.dispatchEvent(new CustomEvent('arctis:open-jobs'));
      onNotify?.(`${label} im Vorschau-Job-Monitor geöffnet.`);
      return;
    }
    if (!adminToken) {
      onOpenAdminModal?.();
      onNotify?.('Admin-Anmeldung erforderlich, um Live-Host-Schnellaktionen zu starten.');
      return;
    }
    try {
      const res = await runLiveJobAction(adminToken, {
        action: 'quick_job',
        kind,
        poolName: kind === 'zfs_scrub' ? primaryPool : undefined,
      });
      onNotify?.(res.message);
      window.dispatchEvent(new CustomEvent('arctis:open-jobs', { detail: { jobId: res.job?.id } }));
    } catch (err) {
      const msg = err instanceof Error ? err.message : `${label} fehlgeschlagen.`;
      if (msg === 'AUTH_REQUIRED' || msg === 'ROOT_CONTEXT_REQUIRED') {
        onOpenAdminModal?.();
      }
      onNotify?.(msg);
    }
  };

  const executeCommandEntry = (entry: PaletteEntry) => {
    if (entry.specialAction === 'open_first_run' && onOpenFirstRun) {
      closeAllPopovers();
      onOpenFirstRun();
    } else if (entry.specialAction === 'open_workspace_manager') {
      closeAllPopovers();
      setWorkspaceModalOpen(true);
    } else if (entry.specialAction === 'open_workflow_safe_update' && onOpenWorkflowWizard) {
      closeAllPopovers();
      onOpenWorkflowWizard('safe-update');
    } else if (entry.specialAction === 'open_workflow_storage' && onOpenWorkflowWizard) {
      closeAllPopovers();
      onOpenWorkflowWizard('storage-hardening');
    } else if (entry.specialAction === 'open_workflow_storage_share' && onOpenWorkflowWizard) {
      closeAllPopovers();
      onOpenWorkflowWizard('storage-share-setup');
    } else if (entry.specialAction === 'open_workflow_gpu_vfio' && onOpenWorkflowWizard) {
      closeAllPopovers();
      onOpenWorkflowWizard('gpu-vfio');
    } else if (entry.specialAction === 'open_workflow_rescue_iso' && onOpenWorkflowWizard) {
      closeAllPopovers();
      onOpenWorkflowWizard('rescue-iso');
    } else if (entry.specialAction === 'quick_job_zfs_scrub') {
      closeAllPopovers();
      void triggerQuickHostJob('zfs_scrub', 'ZFS Scrub');
    } else if (entry.specialAction === 'quick_job_pacman_check') {
      closeAllPopovers();
      void triggerQuickHostJob('pacman_check', 'Arch-Paket-Update-Prüfung');
    } else if (entry.specialAction === 'quick_job_preflight_scan') {
      closeAllPopovers();
      void triggerQuickHostJob('preflight_scan', 'Host Pre-Flight Systemdiagnose');
    } else if (entry.specialAction === 'quick_job_journal_errors') {
      closeAllPopovers();
      void triggerQuickHostJob('journal_errors', 'Systemd Journal-Fehlerdiagnose');
    } else if (entry.specialAction === 'quick_job_snapshot_list') {
      closeAllPopovers();
      void triggerQuickHostJob('snapshot_list', 'Snapshot-Bestandsprüfung');
    } else if (entry.specialAction === 'open_live_jobs') {
      closeAllPopovers();
      window.dispatchEvent(new CustomEvent('arctis:open-jobs'));
    } else if (entry.specialAction === 'toggle_experience_mode') {
      closeAllPopovers();
      handleChangeExperienceMode(experienceMode === 'daily' ? 'expert' : 'daily');
    } else if (entry.specialAction === 'toggle_dark_mode') {
      closeAllPopovers();
      onToggleDarkMode();
    } else if (entry.specialAction === 'refresh_live_host') {
      closeAllPopovers();
      onRefreshLiveHost?.();
    } else if (entry.specialAction === 'open_mobile_console') {
      closeAllPopovers();
      onOpenMobileConsole?.();
    } else if (entry.specialAction === 'toggle_global_console') {
      closeAllPopovers();
      onToggleGlobalConsole?.();
    } else if (entry.specialAction === 'toggle_single_app_focus') {
      closeAllPopovers();
      toggleSingleAppFocusMode();
    } else if (entry.specialAction === 'open_incident_runbooks') {
      closeAllPopovers();
      setRunbookModalOpen(true);
    } else if (entry.specialAction === 'open_maintenance_preflight') {
      closeAllPopovers();
      setPreflightModalOpen(true);
    } else if (entry.specialAction === 'open_compliance_drift') {
      closeAllPopovers();
      setComplianceModalOpen(true);
    } else if (entry.specialAction === 'open_dr_simulator') {
      closeAllPopovers();
      setDrSimulatorOpen(true);
    } else if (entry.specialAction === 'open_config_diff_rollback') {
      closeAllPopovers();
      setConfigDiffModalOpen(true);
    } else if (entry.specialAction === 'open_fleet_compliance') {
      closeAllPopovers();
      setFleetComplianceModalOpen(true);
    } else if (entry.specialAction === 'open_sre_command_center') {
      closeAllPopovers();
      setSreInitialTab('evidence-vault');
      setSreModalOpen(true);
    } else if (entry.specialAction === 'open_evidence_vault') {
      closeAllPopovers();
      setSreInitialTab('evidence-vault');
      setSreModalOpen(true);
    } else if (entry.specialAction === 'open_sla_ledger') {
      closeAllPopovers();
      setSreInitialTab('sla-ledger');
      setSreModalOpen(true);
    } else if (entry.specialAction === 'open_raid_planner') {
      closeAllPopovers();
      setSreInitialTab('raid-planner');
      setSreModalOpen(true);
    } else if (entry.specialAction === 'toggle_circle_dock') {
      closeAllPopovers();
      setWindowState('desktop');
      updateCircleDockState({ ...circleDockState, visible: true, collapsed: false });
    } else if (entry.specialAction === 'open_dataset_tree') {
      closeAllPopovers();
      setDatasetTreeModalOpen(true);
    } else if (entry.specialAction === 'open_pacman_cve') {
      closeAllPopovers();
      setPacmanCveModalOpen(true);
    } else if (entry.specialAction === 'open_net_composer') {
      closeAllPopovers();
      setNetComposerModalOpen(true);
    } else if (entry.specialAction === 'open_zfs_replication') {
      closeAllPopovers();
      setZfsReplicationModalOpen(true);
    } else if (entry.specialAction === 'open_compose_studio') {
      closeAllPopovers();
      setComposeStudioModalOpen(true);
    } else if (entry.specialAction === 'open_backup_drill') {
      closeAllPopovers();
      setBackupDrillModalOpen(true);
    } else if (entry.specialAction === 'open_thermal_ups') {
      closeAllPopovers();
      setThermalUpsModalOpen(true);
    } else if (entry.specialAction === 'open_rule_engine') {
      closeAllPopovers();
      setRuleEngineModalOpen(true);
    } else if (entry.specialAction === 'open_proxy_acme') {
      closeAllPopovers();
      setProxyAcmeModalOpen(true);
    } else if (entry.specialAction === 'open_protocol_s3') {
      closeAllPopovers();
      setProtocolS3ModalOpen(true);
    } else if (entry.specialAction === 'open_rbac_sftp') {
      closeAllPopovers();
      setRbacSftpModalOpen(true);
    } else if (entry.specialAction === 'open_boot_journal') {
      closeAllPopovers();
      setBootJournalModalOpen(true);
    } else if (entry.specialAction === 'open_power_burnin') {
      closeAllPopovers();
      setPowerBurninModalOpen(true);
    } else if (entry.specialAction === 'open_selfhosted_catalog') {
      closeAllPopovers();
      setSelfHostedCatalogModalOpen(true);
    } else if (entry.specialAction === 'open_vfio_studio') {
      closeAllPopovers();
      setVfioStudioModalOpen(true);
    } else if (entry.specialAction === 'open_block_target') {
      closeAllPopovers();
      setBlockTargetModalOpen(true);
    } else if (entry.specialAction === 'open_ha_failover') {
      closeAllPopovers();
      setHaFailoverModalOpen(true);
    } else if (entry.specialAction === 'open_canary_freeze') {
      closeAllPopovers();
      setCanaryFreezeModalOpen(true);
    } else if (entry.specialAction === 'open_github_ota') {
      closeAllPopovers();
      setGithubOtaModalOpen(true);
    } else if (entry.specialAction === 'open_rclone_cloud') {
      closeAllPopovers();
      setRcloneCloudModalOpen(true);
    } else if (entry.specialAction === 'open_kvm_snapshots') {
      closeAllPopovers();
      setKvmSnapshotsModalOpen(true);
    } else if (entry.specialAction === 'open_observability_stack') {
      closeAllPopovers();
      setObservabilityStackModalOpen(true);
    } else if (entry.specialAction === 'open_zero_trust_siem') {
      closeAllPopovers();
      setZeroTrustSiemModalOpen(true);
    } else if (entry.specialAction === 'open_live_topology') {
      closeAllPopovers();
      setLiveTopologyModalOpen(true);
    } else if (entry.specialAction === 'open_snapshot_diff') {
      closeAllPopovers();
      setSnapshotDiffModalOpen(true);
    } else if (entry.specialAction === 'open_maintenance_autopilot') {
      closeAllPopovers();
      setMaintenanceAutopilotModalOpen(true);
    } else if (entry.specialAction === 'open_energy_pv') {
      closeAllPopovers();
      setEnergyPvModalOpen(true);
    } else if (entry.specialAction === 'open_fleet_mesh') {
      closeAllPopovers();
      setFleetMeshModalOpen(true);
    } else if (entry.specialAction === 'open_hw_nvme_zfs') {
      closeAllPopovers();
      setHwNvmeZfsModalOpen(true);
    } else if (entry.specialAction === 'open_local_search') {
      closeAllPopovers();
      setLocalSearchModalOpen(true);
    } else if (entry.specialAction === 'open_family_quotas') {
      closeAllPopovers();
      setFamilyQuotasModalOpen(true);
    } else if (entry.specialAction === 'open_activity_timeline') {
      closeAllPopovers();
      setActivityTimelineModalOpen(true);
    } else if (entry.specialAction === 'open_capacity_raid_planner') {
      closeAllPopovers();
      setCapacityRaidModalOpen(true);
    } else if (entry.specialAction === 'open_gpu_passthrough') {
      closeAllPopovers();
      setGpuPassthroughModalOpen(true);
    } else if (entry.specialAction === 'open_compose_proxy_tls') {
      closeAllPopovers();
      setComposeProxyModalOpen(true);
    } else if (entry.specialAction === 'open_dual_nas_failover') {
      closeAllPopovers();
      setDualNasFailoverModalOpen(true);
    } else if (entry.specialAction === 'open_webhook_router') {
      closeAllPopovers();
      setWebhookRouterModalOpen(true);
    } else if (entry.specialAction === 'open_security_hardening') {
      closeAllPopovers();
      setSecurityHardeningModalOpen(true);
    } else if (entry.specialAction === 'open_airgap_vault') {
      closeAllPopovers();
      setAirGapVaultModalOpen(true);
    } else if (entry.specialAction === 'open_disk_migration') {
      closeAllPopovers();
      setDiskMigrationModalOpen(true);
    } else if (entry.specialAction === 'open_live_perf') {
      closeAllPopovers();
      setLivePerfModalOpen(true);
    } else if (entry.specialAction === 'open_local_media_ocr') {
      closeAllPopovers();
      setLocalMediaOcrModalOpen(true);
    } else if (entry.specialAction === 'open_zfs_tpm_keyescrow') {
      closeAllPopovers();
      setZfsTpmKeyEscrowModalOpen(true);
    } else if (entry.specialAction === 'open_client_backup_hub') {
      closeAllPopovers();
      setClientBackupHubModalOpen(true);
    } else if (entry.specialAction === 'open_lan_dns_adblock') {
      closeAllPopovers();
      setLanDnsAdblockModalOpen(true);
    } else if (entry.specialAction === 'open_local_registry_mirror') {
      closeAllPopovers();
      setLocalRegistryMirrorModalOpen(true);
    } else if (entry.specialAction === 'open_kvm_cloudinit_sandbox') {
      closeAllPopovers();
      setKvmCloudInitSandboxModalOpen(true);
    } else if (entry.specialAction === 'open_pxe_baremetal') {
      closeAllPopovers();
      setPxeBaremetalModalOpen(true);
    } else if (entry.specialAction === 'open_nvr_frigate') {
      closeAllPopovers();
      setNvrFrigateModalOpen(true);
    } else if (entry.specialAction === 'open_smarthome_gateway') {
      closeAllPopovers();
      setSmarthomeGatewayModalOpen(true);
    } else if (entry.specialAction === 'open_edge_ai_console') {
      closeAllPopovers();
      setEdgeAiConsoleModalOpen(true);
    } else if (entry.specialAction === 'open_shortcut_hud') {
      closeAllPopovers();
      setShortcutHudOpen(true);
    } else if (entry.specialAction === 'toggle_split_view') {
      closeAllPopovers();
      window.dispatchEvent(new CustomEvent('arctis:toggle-split-view'));
    } else {
      launchApp(entry.target, entry.subTab);
    }
    const customEventMap: Partial<Record<CommandSpecialAction, string>> = {
      open_sre_command_center: 'arctis:open-sre-command-center',
      open_evidence_vault: 'arctis:open-evidence-vault',
      open_sla_ledger: 'arctis:open-sla-ledger',
      open_raid_planner: 'arctis:open-raid-planner',
      open_dr_simulator: 'arctis:open-dr-simulator',
      open_config_diff_rollback: 'arctis:open-config-diff-rollback',
      open_fleet_compliance: 'arctis:open-fleet-compliance',
      open_compliance_drift: 'arctis:open-compliance-drift',
      open_maintenance_preflight: 'arctis:open-maintenance-preflight',
      open_incident_runbooks: 'arctis:open-incident-runbooks',
      open_dataset_tree: 'arctis:open-dataset-tree',
      open_pacman_cve: 'arctis:open-pacman-cve',
      open_net_composer: 'arctis:open-net-composer',
      open_zfs_replication: 'arctis:open-zfs-replication',
      open_compose_studio: 'arctis:open-compose-studio',
      open_backup_drill: 'arctis:open-backup-drill',
      open_thermal_ups: 'arctis:open-thermal-ups',
      open_rule_engine: 'arctis:open-rule-engine',
      open_proxy_acme: 'arctis:open-proxy-acme-studio',
      open_protocol_s3: 'arctis:open-protocol-s3-studio',
      open_rbac_sftp: 'arctis:open-rbac-sftp-manager',
      open_boot_journal: 'arctis:open-boot-journal-analyzer',
      open_power_burnin: 'arctis:open-power-burnin-lab',
      open_selfhosted_catalog: 'arctis:open-selfhosted-catalog',
      open_vfio_studio: 'arctis:open-vfio-studio',
      open_block_target: 'arctis:open-block-target',
      open_ha_failover: 'arctis:open-ha-failover',
      open_canary_freeze: 'arctis:open-canary-freeze',
      open_github_ota: 'arctis:open-github-ota',
      open_rclone_cloud: 'arctis:open-rclone-cloud',
      open_kvm_snapshots: 'arctis:open-kvm-snapshots',
      open_observability_stack: 'arctis:open-observability-stack',
      open_zero_trust_siem: 'arctis:open-zero-trust-siem',
      open_live_topology: 'arctis:open-live-topology',
      open_snapshot_diff: 'arctis:open-snapshot-diff',
      open_maintenance_autopilot: 'arctis:open-maintenance-autopilot',
      open_energy_pv: 'arctis:open-energy-pv',
      open_fleet_mesh: 'arctis:open-fleet-mesh',
      open_hw_nvme_zfs: 'arctis:open-hw-nvme-zfs',
      open_local_search: 'arctis:open-local-search',
      open_family_quotas: 'arctis:open-family-quotas',
      open_activity_timeline: 'arctis:open-activity-timeline',
      open_capacity_raid_planner: 'arctis:open-capacity-raid-planner',
      open_gpu_passthrough: 'arctis:open-gpu-passthrough',
      open_compose_proxy_tls: 'arctis:open-compose-proxy-tls',
      open_dual_nas_failover: 'arctis:open-dual-nas-failover',
      open_webhook_router: 'arctis:open-webhook-router',
      open_security_hardening: 'arctis:open-security-hardening',
      open_airgap_vault: 'arctis:open-airgap-vault',
      open_disk_migration: 'arctis:open-disk-migration',
      open_live_perf: 'arctis:open-live-perf',
      open_local_media_ocr: 'arctis:open-local-media-ocr',
      open_zfs_tpm_keyescrow: 'arctis:open-zfs-tpm-keyescrow',
      open_client_backup_hub: 'arctis:open-client-backup-hub',
      open_lan_dns_adblock: 'arctis:open-lan-dns-adblock',
      open_local_registry_mirror: 'arctis:open-local-registry-mirror',
      open_kvm_cloudinit_sandbox: 'arctis:open-kvm-cloudinit-sandbox',
      open_pxe_baremetal: 'arctis:open-pxe-baremetal',
      open_nvr_frigate: 'arctis:open-nvr-frigate',
      open_smarthome_gateway: 'arctis:open-smarthome-gateway',
      open_edge_ai_console: 'arctis:open-edge-ai-console',
      open_shortcut_hud: 'arctis:open-shortcut-hud',
      toggle_split_view: 'arctis:toggle-split-view',
    };
    const nextDock = recordCircleDockVisit(circleDockState, {
      id: entry.id,
      label: entry.title,
      section: entry.target,
      subTab: entry.subTab,
      customEvent: entry.specialAction ? customEventMap[entry.specialAction] : undefined,
    });
    updateCircleDockState(nextDock);
  };

  useEffect(() => {
    setSelectedCommandIdx(0);
  }, [searchQuery, commandFilter, searchOpen]);

  // Real system metrics for DSM Floating Widgets & Notifications
  const warningDisks = state.disks.filter((d) => d.healthStatus !== 'PASSED');
  const totalStorageGb = state.pools.reduce((acc, p) => acc + p.totalGb, 0);
  const usedStorageGb = state.pools.reduce((acc, p) => acc + p.usedGb, 0);
  const usedPct = totalStorageGb > 0 ? Math.round((usedStorageGb / totalStorageGb) * 100) : 0;
  const runningContainers = state.dockerContainers.filter((c) => c.status === 'running').length;
  const runningLxde = state.lxdeContainers.filter((c) => c.status === 'running').length;
  const runningVms = state.kvmVms.filter((v) => v.status === 'running').length;
  const mountedVcCount = state.veraCryptContainers.filter((v) => v.mounted).length;
  const cpuSensorTemp =
    state.lmSensors.sensors.find((s) => s.category === 'cpu')?.currentC ?? state.ipmi.cpuTempC;
  const nvmeSensorMax = Math.max(
    ...state.lmSensors.sensors.filter((s) => s.category === 'nvme').map((s) => s.currentC),
    38
  );
  const activeSmbClients = state.smbShares.reduce((a, s) => a + (s.enabled ? s.activeClients : 0), 0);
  const activeNfsMounts = state.nfsExports.reduce((a, e) => a + (e.enabled ? e.activeMounts : 0), 0);
  const activeVpnClients =
    state.wireguardClients.filter((c) => c.connected).length +
    (state.tailscale.connected ? 1 : 0) +
    state.openVpnClients.filter((o) => o.connected).length;

  const unifiedStateAlerts = useMemo(() => buildUnifiedStateAlerts(state), [state]);
  const isGlobalAlertMuted = isMuteActive(alertMuteState.globalMuteUntil);
  const isQuietHoursNow = isWithinQuietHours(alertMuteState.quietHours);

  const notifications = useMemo(() => {
    const ackSet = new Set(alertMuteState.acknowledgedIds);
    return unifiedStateAlerts.map((item) => ({
      ...item,
      acknowledged: Boolean(item.acknowledged || ackSet.has(item.id)),
      suppression: isAlertSuppressed(item, alertMuteState),
    }));
  }, [unifiedStateAlerts, alertMuteState]);

  const activeAlertCount = useMemo(
    () =>
      notifications.filter(
        (n) =>
          !n.acknowledged &&
          !n.suppression.suppressed &&
          (n.severity === 'critical' || n.severity === 'warn')
      ).length,
    [notifications]
  );

  const filteredPopoverNotifications = useMemo(
    () =>
      notifications.filter((n) => {
        if (notifSeverityFilter === 'critical') return n.severity === 'critical';
        if (notifSeverityFilter === 'warn') return n.severity === 'warn';
        if (notifSeverityFilter === 'info') return n.severity === 'info' || n.severity === 'ok';
        return true;
      }),
    [notifications, notifSeverityFilter]
  );

  const closeAllPopovers = () => {
    setMainMenuOpen(false);
    setNotifOpen(false);
    setUserMenuOpen(false);
    setLangMenuOpen(false);
    setSearchOpen(false);
  };

  const launchApp = (id: NavSectionId, subTab?: string) => {
    if (isLiveHost && id === 'isobuilder') return;
    onCloseMobileConsole?.();
    onSelectSection(id, subTab);
    setOpenTabs((prev) => {
      if (singleAppFocusMode) return [id];
      return prev.includes(id) ? prev : [...prev, id];
    });
    setWindowState((prev) => (prev === 'desktop' ? 'windowed' : prev));
    closeAllPopovers();
    setMobileNavOpen(false);
    setSearchQuery('');
    const appMeta = DSM_APPS.find((a) => a.id === id);
    if (appMeta) {
      updateCircleDockState(
        recordCircleDockVisit(circleDockState, {
          id: subTab ? `nav-${id}-${subTab}` : `nav-${id}`,
          label: appMeta.label,
          section: id,
          subTab,
        })
      );
    }
  };

  const handleLaunchCircleDockItem = (
    item: CircleDockItem,
    options?: { openInSplit?: boolean }
  ) => {
    if (options?.openInSplit && onChangeSplitSection && !item.customEvent) {
      onChangeSplitSection(item.section);
      setWindowState('maximized');
      onNotify?.(`Split-View rechts geöffnet: ${item.label}`);
      return;
    }
    if (item.customEvent && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(item.customEvent));
      return;
    }
    launchApp(item.section, item.subTab);
  };

  const closeAppTab = (id: NavSectionId, e?: React.MouseEvent) => {
    e?.stopPropagation();
    const remaining = openTabs.filter((t) => t !== id);
    setOpenTabs(remaining);
    if (activeSection === id) {
      if (remaining.length > 0) {
        onSelectSection(remaining[remaining.length - 1]);
      } else {
        setWindowState('desktop');
      }
    }
  };

  const showFloatingWidgets = windowState === 'desktop' || widgetsOpen;
  const uiGlass = getArctisGlassTokens(circleDockState.glassPreset);
  const chromeIconBadge = getUnifiedChromeIconBadgeClass(circleDockState.glassPreset, false);
  const chromeIconBadgeActive = getUnifiedChromeIconBadgeClass(circleDockState.glassPreset, true);

  return (
    <div
      data-arctis-app-shell
      data-arctis-glass={circleDockState.glassPreset}
      data-arctis-density={compactMode ? 'compact' : 'standard'}
      className="h-screen w-screen overflow-hidden flex flex-col dsm-desktop-bg text-slate-900 dark:text-[#F4F6F9] relative select-none"
    >
      {/* ================================================================= */}
      {/* UNIFIED ARCTISOS GLASS TOP TASKBAR (44px, synced to Glass Preset) */}
      {/* ================================================================= */}
      <header
        data-testid="arctis-top-taskbar"
        className={`h-11 px-2.5 sm:px-3.5 border-b flex items-center justify-between gap-2 shrink-0 z-50 transition-colors ${uiGlass.bar}`}
      >
        {/* Left Zone: Main Menu (4-tile) + Brand + Open App Taskbar Tabs */}
        <div className="flex items-center gap-1.5 min-w-0 flex-1 overflow-hidden">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setMainMenuOpen((v) => !v);
              setNotifOpen(false);
              setUserMenuOpen(false);
              setSearchOpen(false);
            }}
            title="Hauptmenü (Alle Apps)"
            aria-label="Hauptmenü öffnen"
            className={`w-8 h-8 rounded-lg inline-flex items-center justify-center transition-colors shrink-0 ${
              mainMenuOpen ? uiGlass.barBtnActiveSolid : uiGlass.barBtn
            }`}
          >
            <LayoutGrid className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => {
              closeAllPopovers();
              if (windowState === 'desktop') {
                setOpenTabs((prev) => {
                  if (singleAppFocusMode) return [activeSection];
                  return prev.includes(activeSection) ? prev : [...prev, activeSection];
                });
                setWindowState('windowed');
              } else {
                setWindowState('desktop');
              }
            }}
            title={windowState === 'desktop' ? 'Aktives Fenster anzeigen' : 'DSM Desktop & Widgets anzeigen'}
            className={`hidden sm:flex items-center gap-2 px-2 py-1 rounded-lg shrink-0 ${uiGlass.barBtn}`}
          >
            <ArctisLogo size="sm" showWordmark />
          </button>

          <span className="hidden sm:inline-block h-4 w-px bg-slate-900/12 dark:bg-white/[0.14] mx-1 shrink-0" />

          {/* Open App Tabs on Top Taskbar (Unified Monochrome Glass Medallions + Arch Blue Focus) */}
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar min-w-0">
            {openTabs.map((tabId) => {
              const app = visibleApps.find((a) => a.id === tabId);
              if (!app) return null;
              const Icon = app.icon;
              const isFocused = activeSection === tabId && windowState !== 'desktop';
              return (
                <div
                  key={tabId}
                  onClick={() => launchApp(tabId)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') launchApp(tabId);
                  }}
                  className={`group relative h-8 px-2.5 rounded-lg inline-flex items-center gap-2 text-xs transition-colors cursor-pointer shrink-0 ${
                    isFocused
                      ? `${uiGlass.barBtnActiveSoft} text-slate-950 dark:text-white`
                      : uiGlass.barBtn
                  }`}
                >
                  <span
                    className={`w-5 h-5 rounded-full inline-flex items-center justify-center shrink-0 transition-colors ${
                      isFocused ? chromeIconBadgeActive : chromeIconBadge
                    }`}
                  >
                    <Icon className="w-3 h-3" />
                  </span>
                  <span className="max-w-[120px] truncate whitespace-nowrap">{app.shortLabel}</span>
                  <button
                    type="button"
                    onClick={(e) => closeAppTab(tabId, e)}
                    aria-label={`${app.shortLabel} schließen`}
                    className="opacity-0 group-hover:opacity-100 p-0.5 rounded-md hover:bg-black/10 dark:hover:bg-white/15 text-slate-400 hover:text-slate-900 dark:hover:text-white transition-opacity"
                  >
                    <X className="w-3 h-3" />
                  </button>
                  {isFocused && (
                    <span
                      aria-hidden="true"
                      className="absolute bottom-0 left-2.5 right-2.5 h-[2px] rounded-full bg-[#0067C0] dark:bg-[#4CC2FF]"
                    />
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Zone: DSM Utility Icons (Live-Host, Version, Desktop, Search, Notifications, OLED/Light, User, Widgets) */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => {
              closeAllPopovers();
              onOpenAdminModal?.();
            }}
            title={
              connectionMode === 'live-host'
                ? isAdminAuthenticated
                  ? `Verbunden mit Arch Linux Live-Host (${state.hostname}) · ${sessionUser || 'admin'}${rootContext ? ' · Root-Kontext (sudo -i)' : ' · Benutzerkontext'}`
                  : `Verbunden mit Arch Linux Live-Host (${state.hostname}) · Klicken zum Anmelden`
                : connectionMode === 'legacy-host'
                ? `Live-Host (${state.hostname}) erkannt · Klicken für Live-Server Upgrade`
                : isAdminAuthenticated
                ? `Vorschau-Sitzung (${sessionUser || 'nasadmin'}${rootContext ? ' · sudo -i' : ''}) · Klicken zum Umschalten`
                : 'Vorschau-Modus · Klicken für Login & sudo -i Kontext'
            }
            className={`h-8 px-2 rounded-md inline-flex items-center gap-1.5 text-[11px] font-mono transition-colors whitespace-nowrap shrink-0 ${
              connectionMode === 'live-host'
                ? isAdminAuthenticated
                  ? rootContext
                    ? 'text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/12 font-semibold'
                    : 'text-amber-700 dark:text-amber-400 hover:bg-amber-500/12 font-semibold'
                  : 'text-[#0067C0] dark:text-[#4CC2FF] hover:bg-[#0077e6]/12 font-semibold'
                : connectionMode === 'legacy-host'
                ? 'text-amber-700 dark:text-amber-400 hover:bg-amber-500/12 font-semibold'
                : isAdminAuthenticated
                ? 'text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/12 font-semibold'
                : 'text-slate-500 dark:text-slate-400 hover:bg-black/[0.06] dark:hover:bg-white/[0.1]'
            }`}
          >
            {connectionMode === 'live-host' ? (
              isAdminAuthenticated ? (
                <ShieldCheck className="w-3.5 h-3.5" />
              ) : (
                <Lock className="w-3.5 h-3.5" />
              )
            ) : (
              <Server className="w-3.5 h-3.5" />
            )}
            <span className="hidden lg:inline">
              {connectionMode === 'live-host'
                ? isAdminAuthenticated
                  ? `${sessionUser || 'Live'}${rootContext ? ' · sudo -i' : ''}`
                  : 'Live (Gesperrt)'
                : connectionMode === 'legacy-host'
                ? 'Server-Update'
                : isAdminAuthenticated
                ? `${sessionUser || 'Vorschau'}${rootContext ? ' · sudo -i' : ''}`
                : 'Vorschau'}
            </span>
          </button>

          {/* v2.91.0 Alltag / Experte Modus-Umschalter */}
          <div
            role="group"
            aria-label="Bedienmodus umschalten"
            className={`hidden sm:inline-flex items-center p-0.5 rounded-lg shrink-0 ${uiGlass.segmentedTrack}`}
          >
            <button
              type="button"
              onClick={() => handleChangeExperienceMode('daily')}
              title="Schlanke Alltags-Ansicht mit Kern-Cockpits"
              className={`px-2 h-7 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                experienceMode === 'daily' ? uiGlass.segmentedActive : uiGlass.segmentedInactive
              }`}
            >
              Alltag
            </button>
            <button
              type="button"
              onClick={() => handleChangeExperienceMode('expert')}
              title="Vollständiger Experten-Modus mit allen 189 Fachmodulen"
              className={`px-2 h-7 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                experienceMode === 'expert' ? uiGlass.segmentedActive : uiGlass.segmentedInactive
              }`}
            >
              Experte
            </button>
          </div>

          {/* Kompakter Dichte-Schalter in der Top-Leiste (Standard | Kompakt) */}
          <div
            role="group"
            data-testid="topbar-density-toggle"
            aria-label="UI-Dichte umschalten"
            className={`hidden md:inline-flex items-center p-0.5 rounded-lg shrink-0 ${uiGlass.segmentedTrack}`}
          >
            <button
              type="button"
              onClick={() => setCompactMode(false)}
              aria-pressed={!compactMode}
              title="Standard-Abstände in allen Ansichten, Listen und Modals"
              className={`px-2 h-7 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                !compactMode ? uiGlass.segmentedActive : uiGlass.segmentedInactive
              }`}
            >
              Standard
            </button>
            <button
              type="button"
              onClick={() => setCompactMode(true)}
              aria-pressed={compactMode}
              title="Kompakte Informationsdichte für Tabellen, Seitenleisten, Widgets und Modals"
              className={`px-2 h-7 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                compactMode ? uiGlass.segmentedActive : uiGlass.segmentedInactive
              }`}
            >
              Kompakt
            </button>
          </div>

          {/* Virtuelle Arbeitsbereiche (1–4) & Shortcut-HUD Trigger */}
          <div
            role="group"
            data-testid="topbar-workspaces-switcher"
            aria-label="Virtuelle Arbeitsbereiche"
            className={`hidden xl:inline-flex items-center p-0.5 rounded-lg shrink-0 ${uiGlass.segmentedTrack}`}
          >
            {workspaceTilingState.workspaces.map((ws) => {
              const active = ws.id === workspaceTilingState.activeWorkspaceId;
              return (
                <button
                  key={ws.id}
                  type="button"
                  onClick={() => handleSelectVirtualWorkspace(ws.id)}
                  aria-pressed={active}
                  title={`Arbeitsbereich ${ws.index}: ${ws.label} (Alt+${ws.index})`}
                  className={`px-2 h-7 rounded-md text-[11px] font-mono tabular-nums transition-colors whitespace-nowrap shrink-0 ${
                    active ? uiGlass.segmentedActive : uiGlass.segmentedInactive
                  }`}
                >
                  {ws.index}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            data-testid="topbar-shortcut-hud-btn"
            onClick={() => setShortcutHudOpen(true)}
            title="Desktop-Tiling, Arbeitsbereiche & Tastenkürzel-HUD öffnen (? / Alt+K)"
            aria-label="Tastenkürzel-HUD öffnen"
            className={`hidden lg:inline-flex items-center gap-1 px-2 h-7 rounded-lg text-[11px] font-mono shrink-0 ${uiGlass.barBtn}`}
          >
            <Keyboard className="w-3.5 h-3.5" />
            <span>?</span>
          </button>

          {connectionMode === 'live-host' && isAdminAuthenticated && (
            <span
              title={
                sseStatus === 'live'
                  ? 'Echtzeit-SSE-Telemetrie verbunden (1s Takt)'
                  : sseStatus === 'offline'
                  ? 'Verbindung unterbrochen — Offline-Modus'
                  : 'HTTP Polling-Fallback aktiv'
              }
              className="hidden xl:inline-flex items-center gap-1 px-1.5 text-[10.5px] font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0"
            >
              <Radio
                className={`w-3 h-3 ${
                  sseStatus === 'live'
                    ? 'text-emerald-500'
                    : sseStatus === 'offline'
                    ? 'text-amber-500'
                    : 'text-slate-400'
                }`}
              />
              {sseStatus === 'live' ? 'SSE' : sseStatus === 'offline' ? 'Off' : 'Poll'}
            </span>
          )}

          {connectionMode !== 'preview' && onRefreshLiveHost && (
            <button
              type="button"
              onClick={onRefreshLiveHost}
              title="Hardware & Dienste live vom Arch-Host neu einlesen"
              aria-label="Live-Hardware aktualisieren"
              className="w-8 h-8 rounded-md inline-flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-black/[0.06] dark:hover:bg-white/[0.1] transition-colors shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          )}

          <GlobalJobDrawer
            connectionMode={connectionMode}
            adminToken={adminToken}
            primaryPoolName={state.pools.find((p) => p.fsType === 'ZFS')?.name || state.pools[0]?.name}
            onRequireAuth={onOpenAdminModal}
            onNotify={onNotify}
            onRunningCountChange={setRunningJobsCount}
          />

          {onToggleGlobalConsole && (
            <button
              type="button"
              onClick={() => {
                closeAllPopovers();
                onToggleGlobalConsole();
              }}
              title="Andockbare globale Live-Konsole & Job-Leiste umschalten (Strg+J)"
              aria-label="Globale Live-Konsole umschalten"
              className={`h-8 px-2 rounded-lg inline-flex items-center gap-1.5 text-xs transition-colors whitespace-nowrap shrink-0 ${
                globalConsoleOpen ? uiGlass.barBtnActiveSolid : uiGlass.barBtn
              }`}
            >
              <Terminal
                className={`w-3.5 h-3.5 ${
                  globalConsoleOpen ? 'text-white' : 'text-[#0067C0] dark:text-[#4CC2FF]'
                }`}
              />
              <span className="hidden xl:inline">Konsole</span>
            </button>
          )}

          <PWAInstallButton compact />

          {onOpenMobileConsole && (
            <button
              type="button"
              onClick={() => {
                closeAllPopovers();
                onOpenMobileConsole();
              }}
              title={
                mobileConsoleOpen
                  ? 'Notfallkonsole schließen und zur Hauptansicht zurückkehren'
                  : 'Kompakte Smartphone-Notfallkonsole für Pools, Dienste, Incidents & Reboot öffnen'
              }
              aria-label="Mobile Notfallkonsole umschalten"
              className={`h-8 px-2 rounded-lg inline-flex items-center gap-1.5 text-xs transition-colors whitespace-nowrap shrink-0 ${
                mobileConsoleOpen ? uiGlass.barBtnActiveSolid : uiGlass.barBtn
              }`}
            >
              <Smartphone
                className={`w-3.5 h-3.5 ${
                  mobileConsoleOpen ? 'text-white' : 'text-[#0067C0] dark:text-[#4CC2FF]'
                }`}
              />
              <span className="hidden xl:inline">
                {mobileConsoleOpen ? 'Notfall aktiv' : 'Notfall-Ansicht'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              closeAllPopovers();
              openAboutDialog('history');
            }}
            title={`Über ArctisOS v${ARCTIS_CURRENT_VERSION} · ${ARCTIS_TOTAL_FEATURES} Features · Lizenzen & Verlauf`}
            aria-label="Über ArctisOS öffnen"
            className={`h-8 px-2 rounded-lg inline-flex items-center gap-1.5 text-[11px] font-mono tabular-nums whitespace-nowrap shrink-0 ${uiGlass.barBtn}`}
          >
            <Tag className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
            <span className="font-semibold">v{ARCTIS_CURRENT_VERSION}</span>
            <span className="hidden xl:inline text-slate-400 dark:text-zinc-500">·</span>
            <span className="hidden xl:inline text-slate-500 dark:text-zinc-400">
              {ARCTIS_TOTAL_FEATURES} Features
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              closeAllPopovers();
              onCloseMobileConsole?.();
              setWindowState((prev) => (prev === 'desktop' ? 'windowed' : 'desktop'));
            }}
            title={windowState === 'desktop' ? 'App-Fenster anzeigen' : 'Desktop & Circle Dock anzeigen'}
            aria-label="Desktop umschalten"
            className={`h-8 px-2 rounded-lg inline-flex items-center gap-1.5 text-xs transition-colors whitespace-nowrap shrink-0 ${
              windowState === 'desktop' ? uiGlass.barBtnActiveSoft : uiGlass.barBtn
            }`}
          >
            <Monitor className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Desktop</span>
          </button>

          <button
            type="button"
            onClick={() => {
              closeAllPopovers();
              setSreInitialTab('evidence-vault');
              setSreModalOpen(true);
            }}
            title="SRE-Kommandozentrale (SHA-256 Tresor, SLA-Ledger, RAID-Planer & Governance)"
            aria-label="SRE-Kommandozentrale öffnen"
            className={`h-8 px-2 rounded-lg inline-flex items-center gap-1.5 text-xs transition-colors whitespace-nowrap shrink-0 ${
              sreModalOpen ? uiGlass.barBtnActiveSoft : uiGlass.barBtn
            }`}
          >
            <Compass className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">SRE</span>
          </button>

          {onChangeSplitSection && (
            <button
              type="button"
              onClick={() => {
                closeAllPopovers();
                if (splitSection) {
                  onChangeSplitSection(null);
                } else {
                  const fallbackRight: NavSectionId =
                    activeSection === 'storage'
                      ? 'terminal'
                      : activeSection === 'dashboard'
                      ? 'storage'
                      : 'dashboard';
                  onChangeSplitSection(fallbackRight);
                  setWindowState('maximized');
                }
              }}
              aria-pressed={Boolean(splitSection)}
              title={
                splitSection
                  ? 'Desktop Split-View beenden (Alt+S)'
                  : 'Desktop Split-View aktivieren: 2 ArctisOS-Apps nebeneinander anzeigen (Alt+S)'
              }
              aria-label="Desktop Split-View umschalten"
              className={`h-8 px-2 rounded-lg inline-flex items-center gap-1.5 text-xs transition-colors whitespace-nowrap shrink-0 ${
                splitSection ? uiGlass.barBtnActiveSolid : uiGlass.barBtn
              }`}
            >
              <Columns2 className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">Split</span>
            </button>
          )}

          <button
            type="button"
            onClick={toggleSingleAppFocusMode}
            aria-pressed={singleAppFocusMode}
            title={
              singleAppFocusMode
                ? 'Einzelfenster-Fokusmodus (Funktionsfolge) AKTIV: Es bleibt stets nur 1 Subanwendung auf dem Desktop geöffnet — beim Wechseln wird die vorherige automatisch geschlossen.'
                : 'Einzelfenster-Fokusmodus (Funktionsfolge) aktivieren: Hält immer nur 1 Subanwendung gleichzeitig auf dem Desktop aktiv.'
            }
            aria-label="Einzelfenster-Fokusmodus (Funktionsfolge) umschalten"
            className={`h-8 px-2 rounded-lg inline-flex items-center gap-1.5 text-xs transition-colors whitespace-nowrap shrink-0 ${
              singleAppFocusMode ? uiGlass.barBtnActiveSoft : uiGlass.barBtn
            }`}
          >
            <Focus className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">{singleAppFocusMode ? 'Fokus: 1 App' : 'Funktionsfolge'}</span>
          </button>

          <button
            type="button"
            onClick={() => setViewRole((r) => (r === 'admin' ? 'standard' : 'admin'))}
            title={
              viewRole === 'admin'
                ? 'Aktuell: Admin-Ansicht (alle System-, Boot-, Storage- & Virtualisierungsmodule). Klicken für Standard-Nutzer-Ansicht.'
                : 'Aktuell: Standard-Nutzer-Ansicht (reduziert auf Dateien, Freigaben, Backups & Status). Klicken für volle Admin-Ansicht.'
            }
            aria-label="Ansichts-Rolle umschalten"
            className={`h-8 px-2 rounded-lg inline-flex items-center gap-1.5 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
              viewRole === 'standard'
                ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 font-semibold'
                : uiGlass.barBtn
            }`}
          >
            <Shield className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">{viewRole === 'admin' ? 'Admin' : 'Nutzer'}</span>
          </button>

          {/* Compact mobile/small-viewport density icon fallback (< md) */}
          <button
            type="button"
            onClick={() => setCompactMode((v) => !v)}
            title={compactMode ? 'Kompakte Dichte aktiv — klicken für Standard-Abstände' : 'Kompakte Informationsdichte aktivieren'}
            aria-label="Kompakten Pro-Modus umschalten"
            className={`md:hidden w-8 h-8 rounded-lg inline-flex items-center justify-center transition-colors shrink-0 ${
              compactMode ? uiGlass.barBtnActiveSoft : uiGlass.barBtn
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setSearchOpen((v) => !v);
              setMainMenuOpen(false);
              setNotifOpen(false);
              setUserMenuOpen(false);
              window.setTimeout(() => searchInputRef.current?.focus(), 40);
            }}
            title="Globale Schnellsuche & Befehlspalette (Strg+K)"
            aria-label="Suche öffnen"
            className={`h-8 px-2 rounded-lg inline-flex items-center gap-1.5 text-xs transition-colors ${
              searchOpen ? uiGlass.barBtnActiveSolid : uiGlass.barBtn
            }`}
          >
            <Search className="w-3.5 h-3.5" />
            <span className="hidden lg:inline font-mono text-[10px] opacity-75">Strg+K</span>
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setNotifOpen((v) => !v);
              setMainMenuOpen(false);
              setSearchOpen(false);
              setUserMenuOpen(false);
            }}
            title={
              isGlobalAlertMuted
                ? `Benachrichtigungen stummgeschaltet (${formatMuteRemaining(alertMuteState.globalMuteUntil)})`
                : isQuietHoursNow
                  ? `Ruhezeit aktiv (${formatHour(alertMuteState.quietHours.startHour)}–${formatHour(alertMuteState.quietHours.endHour)})`
                  : 'Benachrichtigungs- & Alarm-Center'
            }
            aria-label="Benachrichtigungen anzeigen"
            className={`relative w-8 h-8 rounded-lg inline-flex items-center justify-center transition-colors ${
              notifOpen
                ? uiGlass.barBtnActiveSolid
                : isGlobalAlertMuted || isQuietHoursNow
                  ? 'text-amber-600 dark:text-amber-400 hover:bg-black/[0.06] dark:hover:bg-white/[0.1]'
                  : uiGlass.barBtn
            }`}
          >
            {isGlobalAlertMuted || isQuietHoursNow ? (
              <BellOff className="w-4 h-4" />
            ) : (
              <Bell className="w-4 h-4" />
            )}
            {!isGlobalAlertMuted && (activeAlertCount > 0 || inboxUnreadCount > 0) && (
              <span className="absolute top-1 right-1 text-[9px] font-mono font-bold text-amber-500 leading-none">
                {Math.min(9, activeAlertCount + inboxUnreadCount)}
              </span>
            )}
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setLangMenuOpen((v) => !v);
                setLangQuery('');
                setMainMenuOpen(false);
                setNotifOpen(false);
                setSearchOpen(false);
                setUserMenuOpen(false);
              }}
              title={`Sprache wechseln (${allArchLanguages.length} Arch-Linux-Sprachen)`}
              aria-label="Sprache wählen"
              className={`notranslate h-8 px-2 rounded-lg inline-flex items-center gap-1.5 text-[11px] font-mono font-semibold transition-colors whitespace-nowrap shrink-0 ${
                langMenuOpen ? uiGlass.barBtnActiveSolid : uiGlass.barBtn
              }`}
            >
              <Globe className="w-3.5 h-3.5" />
              <span>{getLanguageMeta(lang).code}</span>
            </button>
            {langMenuOpen && (
              <div
                onClick={(e) => e.stopPropagation()}
                className={`notranslate absolute right-0 top-10 z-50 w-72 border rounded-2xl p-2.5 text-xs space-y-2 ${uiGlass.popover}`}
              >
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2 pointer-events-none" />
                  <input
                    type="text"
                    value={langQuery}
                    onChange={(e) => setLangQuery(e.target.value)}
                    placeholder={`Arch-Sprache suchen (${allArchLanguages.length})...`}
                    aria-label="Arch-Linux-Sprache filtern"
                    autoFocus
                    className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded-lg bg-slate-900/[0.04] dark:bg-white/[0.06] border border-slate-900/12 dark:border-white/[0.14] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-[#0067C0] dark:focus:border-[#4CC2FF]"
                  />
                </div>
                <div className="max-h-60 overflow-y-auto space-y-0.5 pr-0.5">
                  {filteredArchLanguages.length === 0 ? (
                    <div className="px-2.5 py-3 text-[11px] text-slate-500 text-center">
                      Keine passende Sprache gefunden.
                    </div>
                  ) : (
                    filteredArchLanguages.map((item) => {
                      const active = lang === item.code;
                      return (
                        <button
                          key={item.code}
                          type="button"
                          onClick={() => {
                            setLang(item.code);
                            setLangMenuOpen(false);
                            setLangQuery('');
                          }}
                          className={`w-full px-2.5 py-1.5 rounded-lg text-left flex items-center justify-between gap-2 transition-colors ${
                            active
                              ? uiGlass.barBtnActiveSoft
                              : 'text-slate-700 dark:text-slate-200 hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08]'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="truncate">{item.nativeName}</div>
                            <div className="text-[10px] text-slate-500 dark:text-zinc-400 truncate">
                              {item.nameDe} · {item.verified ? 'Verifiziert' : 'Auto-Übersetzung'}
                            </div>
                          </div>
                          <span className="font-mono text-[10px] opacity-75 shrink-0">{item.shortCode}</span>
                        </button>
                      );
                    })
                  )}
                </div>
                <div className="pt-1.5 border-t border-slate-900/10 dark:border-white/[0.09] text-[10px] leading-snug text-slate-500 dark:text-zinc-400">
                  {getMachineTranslationNotice(lang)}
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onToggleDarkMode}
            title={darkMode ? 'Zu DSM Hell wechseln' : 'Zu True OLED Dark Mode (#000000) wechseln'}
            className={`h-8 px-2 rounded-lg inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${uiGlass.barBtn}`}
          >
            {darkMode ? (
              <>
                <Moon className="w-3.5 h-3.5 text-[#4CC2FF]" />
                <span className="hidden sm:inline text-[11px]">OLED</span>
              </>
            ) : (
              <>
                <Sun className="w-3.5 h-3.5 text-[#0067C0]" />
                <span className="hidden sm:inline text-[11px]">Hell</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setUserMenuOpen((v) => !v);
              setMainMenuOpen(false);
              setNotifOpen(false);
              setSearchOpen(false);
              setLangMenuOpen(false);
            }}
            title="Konto & Systemoptionen"
            aria-label="Benutzermenü öffnen"
            className={`w-8 h-8 rounded-lg inline-flex items-center justify-center transition-colors ${
              userMenuOpen ? uiGlass.barBtnActiveSolid : uiGlass.barBtn
            }`}
          >
            <User className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setWidgetsOpen((v) => !v);
            }}
            title={showFloatingWidgets ? 'System-Widgets ausblenden' : 'DSM System-Widgets einblenden'}
            aria-label="Widgets umschalten"
            className={`w-8 h-8 rounded-lg inline-flex items-center justify-center transition-colors ${
              showFloatingWidgets ? uiGlass.barBtnActiveSoft : uiGlass.barBtn
            }`}
          >
            {showFloatingWidgets ? (
              <PanelRightClose className="w-4 h-4" />
            ) : (
              <PanelRightOpen className="w-4 h-4" />
            )}
          </button>
        </div>
      </header>

      {/* ================================================================= */}
      {/* DSM DESKTOP WORKSPACE AREA                                        */}
      {/* ================================================================= */}
      <div
        className={`flex-1 min-h-0 relative flex items-center justify-center transition-all duration-200 overflow-hidden ${
          windowState === 'maximized' ? 'p-0' : 'p-0 sm:p-3 lg:p-4'
        }`}
        onClick={closeAllPopovers}
      >
        {/* Dynamic Greyscale Esperanto Release Animal Backdrop (automatically swapped per release) */}
        {ARCTIS_CURRENT_MASCOT_IMAGE && (
          <div
            aria-hidden="true"
            className="pointer-events-none select-none absolute inset-0 z-0 overflow-hidden"
          >
            <img
              src={ARCTIS_CURRENT_MASCOT_IMAGE}
              alt={`${ARCTIS_CURRENT_CODENAME}${ARCTIS_CURRENT_ANIMAL_DE ? ` (${ARCTIS_CURRENT_ANIMAL_DE})` : ''}`}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover object-[72%_center] grayscale transition-opacity duration-500 opacity-[0.16] mix-blend-multiply dark:mix-blend-normal dark:opacity-85"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-[#cfdce8]/85 via-[#cfdce8]/25 to-transparent dark:from-black/80 dark:via-black/20 dark:to-transparent" />
            <div className="absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[#8faec9]/65 to-transparent dark:from-black/85 dark:to-transparent" />
          </div>
        )}

        {/* Subtle Bottom-Left Desktop Release Emblem (synced to active Glass Preset) */}
        {windowState === 'desktop' && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              openAboutDialog('history');
            }}
            className={`hidden sm:flex items-center gap-2.5 absolute bottom-3 left-3 z-10 px-3 py-1.5 rounded-xl border text-left transition-colors ${uiGlass.panel} ${uiGlass.panelRowHover}`}
            title="Über ArctisOS & Release-Historie öffnen"
          >
            <span className={`font-mono text-[11px] font-semibold tabular-nums ${uiGlass.panelText}`}>
              v{ARCTIS_CURRENT_VERSION}
            </span>
            <span className={uiGlass.panelMuted}>·</span>
            <span className={`text-[11px] font-medium ${uiGlass.panelSubText}`}>
              {ARCTIS_CURRENT_CODENAME}
            </span>
            {ARCTIS_CURRENT_ANIMAL_DE && (
              <span className={`text-[10.5px] hidden md:inline ${uiGlass.panelMuted}`}>
                ({ARCTIS_CURRENT_ANIMAL_DE})
              </span>
            )}
          </button>
        )}

        {/* v3.15.0 Verschiebbare Milchglas-Desktop-Widgets in eigener Mittel-Zone */}
        {windowState === 'desktop' && (
          <DesktopGlassWidgets
            nasState={state}
            widgetsState={{
              ...desktopWidgetsState,
              glassPreset: circleDockState.glassPreset,
            }}
            onChangeState={persistDesktopWidgets}
            onNavigateSection={(sec) => launchApp(sec)}
            onTriggerEvent={(evtName) => window.dispatchEvent(new CustomEvent(evtName))}
            iconColumnCount={1}
            reserveLeftIconRail={iconRailPosition.dockedLeft}
            reserveRightSidebar={showFloatingWidgets || (circleDockState.visible && circleDockState.xPct >= 62)}
            onResetAllDesktopLayout={() => {
              updateIconRailPosition({ ...DEFAULT_DESKTOP_ICON_RAIL_POS });
              updateCircleDockState({
                ...circleDockState,
                xPct: CIRCLE_DOCK_DEFAULT_X_PCT,
                yPct: CIRCLE_DOCK_DEFAULT_Y_PCT,
                rotationDeg: 0,
              });
            }}
          />
        )}

        {/* v3.13.0 Circle Dock 2.0 Frosted-Glass Live-HUD (Oben Rechts angedockt & frei verschiebbar) */}
        {windowState === 'desktop' && (
          <DesktopCircleDock
            dockState={circleDockState}
            nasState={state}
            onChangeState={updateCircleDockState}
            onLaunchItem={handleLaunchCircleDockItem}
            onNotify={onNotify}
            liveSynced={circleDockLiveSynced}
            onManualSync={
              connectionMode === 'live-host' && isAdminAuthenticated
                ? () => {
                    void syncCircleDockFromHost();
                    onNotify?.('Circle Dock 2.0 mit dem Arch-Host synchronisiert.');
                  }
                : undefined
            }
          />
        )}

        {/* Kompakte vertikale Milchglas-Icon-Leiste links (im selben Stil wie Circle Dock, verschiebbar) */}
        <DesktopIconRail
          apps={visibleDesktopIconIds
            .map((id) => visibleApps.find((a) => a.id === id))
            .filter((a): a is (typeof visibleApps)[number] => Boolean(a))
            .map((app) => ({
              id: app.id,
              shortLabel: app.shortLabel,
              label: app.label,
              icon: app.icon,
            }))}
          glassPreset={circleDockState.glassPreset}
          position={iconRailPosition}
          onChangePosition={updateIconRailPosition}
          onLaunchApp={(id) => launchApp(id)}
          hidden={windowState === 'maximized'}
        />

        {/* =============================================================== */}
        {/* AUTHENTIC DSM 7 APPLICATION WINDOW                              */}
        {/* =============================================================== */}
        {windowState !== 'desktop' && (
          <div
            onClick={(e) => e.stopPropagation()}
            className={`relative z-20 flex flex-col w-full h-full overflow-hidden transition-all duration-200 select-text ${uiGlass.windowShell} ${
              windowState === 'maximized'
                ? 'rounded-none border-0'
                : 'sm:max-w-[1480px] sm:rounded-2xl border'
            }`}
          >
            {/* Unified Glass Window Title Bar */}
            <div className={`h-11 px-3 sm:px-4 border-b flex items-center justify-between gap-4 shrink-0 select-none ${uiGlass.windowHeader}`}>
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() => setMobileNavOpen((v) => !v)}
                  className={`lg:hidden p-1.5 rounded-lg ${uiGlass.barBtn}`}
                  aria-label="Seitenleiste umschalten"
                >
                  <PanelLeftOpen className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setSidebarCompact((v) => !v)}
                  title={sidebarCompact ? 'Seitenleiste erweitern' : 'Seitenleiste einklappen'}
                  className={`hidden lg:inline-flex p-1.5 rounded-lg ${uiGlass.barBtn}`}
                >
                  {sidebarCompact ? (
                    <PanelLeftOpen className="w-4 h-4" />
                  ) : (
                    <PanelLeftClose className="w-4 h-4" />
                  )}
                </button>
                <span
                  className={`w-7 h-7 rounded-full inline-flex items-center justify-center shrink-0 ${chromeIconBadgeActive}`}
                >
                  <currentApp.icon className="w-3.5 h-3.5" />
                </span>
                <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                  {currentApp.label}
                </span>
                <span className="hidden md:inline text-xs text-slate-400 dark:text-zinc-500 truncate">
                  — {currentApp.group}
                </span>
              </div>

              {/* Window Controls (-, □, ×) */}
              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setWindowState('desktop')}
                  title="Minimieren (DSM Desktop & Widgets anzeigen)"
                  aria-label="Fenster minimieren"
                  className={`w-8 h-7 rounded-lg inline-flex items-center justify-center ${uiGlass.barBtn}`}
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setWindowState((prev) => (prev === 'maximized' ? 'windowed' : 'maximized'))
                  }
                  title={windowState === 'maximized' ? 'Wiederherstellen' : 'Maximieren'}
                  aria-label="Fenstergröße umschalten"
                  className={`w-8 h-7 rounded-lg inline-flex items-center justify-center ${uiGlass.barBtn}`}
                >
                  {windowState === 'maximized' ? (
                    <Square className="w-3 h-3" />
                  ) : (
                    <Maximize2 className="w-3.5 h-3.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => closeAppTab(activeSection)}
                  title="Anwendung schließen"
                  aria-label="Fenster schließen"
                  className="w-8 h-7 rounded-lg inline-flex items-center justify-center text-slate-500 dark:text-zinc-400 hover:bg-red-600 hover:text-white transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Unified Glass Window Body: Left Category Pane + Main Content Area */}
            <div className="flex-1 min-h-0 flex relative">
              <aside
                className={`hidden lg:flex flex-col border-r transition-all duration-200 shrink-0 select-none ${uiGlass.windowSidebar} ${
                  sidebarCompact ? 'w-16' : 'w-60'
                }`}
              >
                <nav className="flex-1 overflow-y-auto px-2 py-3 space-y-4">
                  {/* Arbeitsbereich-Fokus & Modul-Filter (v2.75.0) */}
                  {!sidebarCompact ? (
                    <div className="px-1.5 space-y-1.5">
                      <div className="flex items-center justify-between gap-1.5 px-1.5">
                        <span className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400">
                          Arbeitsbereich
                        </span>
                        <button
                          type="button"
                          onClick={() => setWorkspaceModalOpen(true)}
                          className="inline-flex items-center gap-1 text-[10.5px] font-medium text-[#0067C0] dark:text-[#4CC2FF] hover:underline whitespace-nowrap"
                        >
                          <SlidersHorizontal className="w-3 h-3" />
                          Anpassen
                        </button>
                      </div>
                      <div className={`grid grid-cols-5 gap-1 p-1 rounded-lg ${uiGlass.segmentedTrack}`}>
                        {WORKSPACE_PROFILES.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            title={p.label}
                            onClick={() => handleChangeWorkspaceProfile(p.id)}
                            className={`px-1 py-1 rounded-md text-[10px] font-semibold truncate transition-colors ${
                              workspaceProfile === p.id
                                ? uiGlass.segmentedActive
                                : uiGlass.segmentedInactive
                            }`}
                          >
                            {p.shortLabel}
                          </button>
                        ))}
                      </div>
                      {(workspaceProfile !== 'all' || hiddenSections.length > 0) && (
                        <div className="px-1.5 flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400">
                          <span>
                            {visibleApps.length}/{permittedApps.length} Apps aktiv
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              handleChangeWorkspaceProfile('all');
                              handleResetHiddenSections();
                            }}
                            className="text-[#0077e6] dark:text-[#4CC2FF] hover:underline"
                          >
                            Alle zeigen
                          </button>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="flex justify-center">
                      <button
                        type="button"
                        onClick={() => setWorkspaceModalOpen(true)}
                        title={`Arbeitsbereich: ${activeWorkspaceSpec.label} (klicken zum Anpassen)`}
                        className="w-9 h-9 rounded-lg inline-flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/[0.07]"
                      >
                        <SlidersHorizontal className="w-4 h-4" />
                      </button>
                    </div>
                  )}

                  {/* Zuletzt besucht */}
                  {!sidebarCompact && visibleRecents.length > 0 && (
                    <div>
                      <div className="px-3 mb-1 flex items-center gap-1 text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                        <History className="w-3 h-3" />
                        <span>Zuletzt besucht</span>
                      </div>
                      <div className="flex flex-wrap gap-1 px-2">
                        {visibleRecents.map((item) => (
                          <button
                            key={`rec-${item.id}`}
                            type="button"
                            onClick={() => launchApp(item.id)}
                            className="px-2 py-1 text-[11px] font-medium rounded-md bg-slate-200/60 dark:bg-white/[0.05] text-slate-700 dark:text-slate-300 hover:bg-[#0077e6] hover:text-white transition-colors truncate max-w-[106px]"
                          >
                            {item.shortLabel}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Angeheftete Favoriten */}
                  {visibleFavorites.length > 0 && (
                    <div>
                      {!sidebarCompact && (
                        <div className="px-3 mb-1.5 flex items-center justify-between text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                          <span className="inline-flex items-center gap-1">
                            <Star className="w-3 h-3 fill-current" />
                            Favoriten
                          </span>
                          <span className="font-mono text-[10px] opacity-75">{visibleFavorites.length}</span>
                        </div>
                      )}
                      <div className="space-y-0.5">
                        {visibleFavorites.map((item) => {
                          const Icon = item.icon;
                          const active = activeSection === item.id;
                          return (
                            <div
                              key={`fav-${item.id}`}
                              className={`group flex items-center rounded-lg transition-colors ${
                                active
                                  ? 'bg-[#0077e6] text-white font-semibold shadow-2xs'
                                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/[0.06] hover:text-slate-950 dark:hover:text-white'
                              }`}
                            >
                              <button
                                type="button"
                                title={sidebarCompact ? `★ ${item.label}` : undefined}
                                onClick={() => launchApp(item.id)}
                                className={`flex-1 min-w-0 flex items-center ${
                                  sidebarCompact ? 'justify-center px-0' : 'gap-2.5 px-2.5'
                                } ${compactMode ? 'py-1.5 text-xs' : 'py-2 text-[13px]'}`}
                              >
                                <Icon
                                  className={`w-4 h-4 shrink-0 ${
                                    active ? 'text-white' : 'text-amber-500 dark:text-amber-400'
                                  }`}
                                />
                                {!sidebarCompact && <span className="truncate">{item.shortLabel}</span>}
                              </button>
                              {!sidebarCompact && (
                                <button
                                  type="button"
                                  onClick={(e) => toggleFavorite(item.id, e)}
                                  title="Aus Favoriten lösen"
                                  aria-label={`${item.label} aus Favoriten lösen`}
                                  className={`opacity-0 group-hover:opacity-100 p-1.5 mr-1 rounded transition-opacity ${
                                    active
                                      ? 'text-white/80 hover:text-white'
                                      : 'text-amber-500 hover:text-amber-600'
                                  }`}
                                >
                                  <Star className="w-3 h-3 fill-current" />
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {GROUP_ORDER.map((groupName) => {
                    const items = visibleApps.filter((a) => a.group === groupName);
                    if (items.length === 0) return null;
                    return (
                      <div key={groupName}>
                        {!sidebarCompact && (
                          <div className="px-3 mb-1.5 text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                            {groupName}
                          </div>
                        )}
                        <div className="space-y-0.5">
                          {items.map((item) => {
                            const Icon = item.icon;
                            const active = activeSection === item.id;
                            const isPinned = pinnedFavorites.includes(item.id);
                            return (
                              <div
                                key={item.id}
                                className={`group flex items-center rounded-lg transition-colors ${
                                  active
                                    ? 'bg-[#0077e6] text-white font-semibold shadow-2xs'
                                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/[0.06] hover:text-slate-950 dark:hover:text-white'
                                }`}
                              >
                                <button
                                  type="button"
                                  title={sidebarCompact ? item.label : undefined}
                                  onClick={() => launchApp(item.id)}
                                  className={`flex-1 min-w-0 flex items-center ${
                                    sidebarCompact ? 'justify-center px-0' : 'justify-between px-2.5'
                                  } ${compactMode ? 'py-1.5 text-xs' : 'py-2 text-[13px]'}`}
                                >
                                  <span className="flex items-center gap-2.5 truncate">
                                    <Icon
                                      className={`w-4 h-4 shrink-0 ${
                                        active
                                          ? 'text-white'
                                          : 'text-slate-500 dark:text-slate-400'
                                      }`}
                                    />
                                    {!sidebarCompact && <span className="truncate">{item.label}</span>}
                                  </span>
                                  {!sidebarCompact &&
                                    item.id === 'smartctl' &&
                                    warningDisks.length > 0 && (
                                      <span
                                        className={`text-[11px] font-mono font-semibold ${
                                          active ? 'text-white' : 'text-amber-600 dark:text-amber-400'
                                        }`}
                                      >
                                        {warningDisks.length}
                                      </span>
                                    )}
                                </button>
                                {!sidebarCompact && (
                                  <button
                                    type="button"
                                    onClick={(e) => toggleFavorite(item.id, e)}
                                    title={isPinned ? 'Aus Favoriten lösen' : 'Als Favorit anheften'}
                                    aria-label={isPinned ? `${item.label} aus Favoriten lösen` : `${item.label} als Favorit anheften`}
                                    className={`${
                                      isPinned ? 'opacity-70 group-hover:opacity-100' : 'opacity-0 group-hover:opacity-100'
                                    } p-1.5 mr-1 rounded transition-opacity ${
                                      active
                                        ? 'text-white/85 hover:text-white'
                                        : isPinned
                                        ? 'text-amber-500 hover:text-amber-600'
                                        : 'text-slate-400 hover:text-amber-500'
                                    }`}
                                  >
                                    <Star className={`w-3 h-3 ${isPinned ? 'fill-current' : ''}`} />
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </nav>

                {sidebarCompact ? (
                  <div className="p-2 border-t border-slate-200 dark:border-white/[0.08] flex justify-center">
                    <button
                      type="button"
                      onClick={() => openAboutDialog('history')}
                      title={`Über ArctisOS v${ARCTIS_CURRENT_VERSION} · ${ARCTIS_COPYRIGHT}`}
                      aria-label="Über ArctisOS öffnen"
                      className="w-9 h-9 rounded-lg inline-flex items-center justify-center text-[#0077e6] dark:text-[#4CC2FF] hover:bg-slate-200/70 dark:hover:bg-white/[0.07] transition-colors"
                    >
                      <Tag className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <div className="p-2.5 border-t border-slate-200 dark:border-white/[0.08] text-[11px] text-slate-500 dark:text-slate-400 space-y-1.5">
                    <div className="px-1.5">
                      <div className="font-mono font-medium text-slate-800 dark:text-slate-200 truncate">
                        {state.hostname}
                      </div>
                      <div className="mt-0.5 font-mono">
                        Arch Linux · {state.archKernel.split('-')[0]}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => openAboutDialog('history')}
                      className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-left hover:bg-slate-200/70 dark:hover:bg-white/[0.07] transition-colors group"
                    >
                      <span className="inline-flex items-center gap-1.5 font-mono font-semibold text-slate-800 dark:text-slate-100 tabular-nums">
                        <Tag className="w-3.5 h-3.5 text-[#0077e6] dark:text-[#4CC2FF] shrink-0" />
                        <span>v{ARCTIS_CURRENT_VERSION}</span>
                      </span>
                      <span className="font-mono text-[10px] text-[#0077e6] dark:text-[#4CC2FF] tabular-nums group-hover:underline">
                        {ARCTIS_TOTAL_FEATURES} Features
                      </span>
                    </button>
                    <div className="px-1.5 text-[10px] text-slate-400 dark:text-slate-500 truncate">
                      {ARCTIS_COPYRIGHT}
                    </div>
                  </div>
                )}
              </aside>

              {/* Mobile Drawer */}
              {mobileNavOpen && (
                <div className="lg:hidden absolute inset-0 z-40 flex">
                  <div
                    className="absolute inset-0 bg-black/50 backdrop-blur-xs"
                    onClick={() => setMobileNavOpen(false)}
                  />
                  <aside className={`relative z-10 w-64 max-w-[82%] border-r overflow-y-auto p-3 space-y-4 ${uiGlass.windowSidebar}`}>
                    {GROUP_ORDER.map((groupName) => {
                      const items = visibleApps.filter((a) => a.group === groupName);
                      return (
                        <div key={groupName}>
                          <div className="px-3 mb-1 text-[11px] font-semibold text-slate-400">
                            {groupName}
                          </div>
                          <div className="space-y-0.5">
                            {items.map((item) => {
                              const Icon = item.icon;
                              const active = activeSection === item.id;
                              return (
                                <button
                                  key={item.id}
                                  type="button"
                                  onClick={() => launchApp(item.id)}
                                  className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs transition-colors ${
                                    active
                                      ? uiGlass.barBtnActiveSolid
                                      : uiGlass.barBtn
                                  }`}
                                >
                                  <Icon className="w-4 h-4 shrink-0" />
                                  <span className="truncate">{item.label}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </aside>
                </div>
              )}

              {/* Main Application Content Viewport (Single-Pane or v3.13.0 Desktop Split-View) */}
              <main className={`flex-1 min-w-0 overflow-y-auto pb-20 md:pb-0 ${uiGlass.windowMain}`}>
                {splitSection && splitSecondaryContent ? (
                  <div className="h-full flex flex-col min-h-0">
                    {/* Split-View Workspace Control Bar */}
                    <div className={`px-4 py-2 border-b flex flex-wrap items-center justify-between gap-2 shrink-0 ${uiGlass.subBar}`}>
                      <div className="flex items-center gap-2 text-xs min-w-0">
                        <Columns2 className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />
                        <span className="font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                          Desktop Split-View
                        </span>
                        <span className="text-slate-400 hidden sm:inline">·</span>
                        <span className="text-slate-600 dark:text-zinc-300 truncate font-mono text-[11px]">
                          Links: {currentApp.shortLabel}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <div className={`inline-flex items-center rounded-lg p-0.5 text-[10.5px] font-mono ${uiGlass.segmentedTrack}`}>
                          {(
                            [
                              ['50-50', '50/50'],
                              ['65-35', '65/35'],
                              ['60-40', '60/40'],
                              ['40-60', '40/60'],
                              ['quad', '2×2'],
                            ] as const
                          ).map(([id, label]) => (
                            <button
                              key={id}
                              type="button"
                              onClick={() => setSplitRatio(id)}
                              className={`px-2 py-0.5 rounded-md transition-colors ${
                                splitRatio === id
                                  ? uiGlass.barBtnActiveSolid
                                  : uiGlass.segmentedInactive
                              }`}
                            >
                              {label}
                            </button>
                          ))}
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            if (!onChangeSplitSection || !splitSection) return;
                            const leftSec = activeSection;
                            const rightSec = splitSection;
                            onSelectSection(rightSec);
                            onChangeSplitSection(leftSec);
                          }}
                          title="Linkes und rechtes Fenster tauschen"
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#141414] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.08] whitespace-nowrap"
                        >
                          <ArrowLeftRight className="w-3 h-3" />
                          Tauschen
                        </button>

                        <select
                          aria-label="Rechtes Split-View Modul wählen"
                          value={splitSection}
                          onChange={(e) => onChangeSplitSection?.(e.target.value as NavSectionId)}
                          className="px-2 py-1 rounded-md text-[11px] border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#141414] text-slate-800 dark:text-slate-200"
                        >
                          {permittedApps.map((app) => (
                            <option key={app.id} value={app.id}>
                              Rechts: {app.label}
                            </option>
                          ))}
                        </select>

                        <select
                          aria-label="Desktop Workspace-Profil wählen"
                          value={workspaceProfilesState.activeProfileId || ''}
                          onChange={(e) => {
                            const chosen = workspaceProfilesState.profiles.find((p) => p.id === e.target.value);
                            if (chosen) applyDesktopWorkspaceProfile(chosen);
                          }}
                          className="px-2 py-1 rounded-md text-[11px] border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#141414] text-slate-800 dark:text-slate-200"
                        >
                          <option value="">Workspace-Profil…</option>
                          {workspaceProfilesState.profiles.map((prof) => (
                            <option key={prof.id} value={prof.id}>
                              {prof.name}
                            </option>
                          ))}
                        </select>

                        <button
                          type="button"
                          onClick={saveCurrentWorkspaceAsProfile}
                          title="Aktuelles Split-View & Circle Dock Layout als Workspace-Profil speichern"
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#141414] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.08] whitespace-nowrap"
                        >
                          <Layers className="w-3 h-3" />
                          Profil sichern
                        </button>

                        <button
                          type="button"
                          onClick={() => onChangeSplitSection?.(null)}
                          title="Split-View schließen (Alt+S)"
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#141414] text-slate-600 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 whitespace-nowrap"
                        >
                          <X className="w-3 h-3" />
                          Beenden
                        </button>
                      </div>
                    </div>

                    {/* v3.15.0 Multi-Tab-Schnellleiste für Split-View (Klick = Links · Shift+Klick = Rechts) */}
                    <div className={`flex items-center gap-1.5 px-3 py-1.5 border-b overflow-x-auto shrink-0 ${uiGlass.subBar}`}>
                      <span className="text-[10px] font-mono uppercase tracking-wider text-slate-500 dark:text-zinc-400 mr-1 whitespace-nowrap">
                        Multi-Tab (Shift=Rechts):
                      </span>
                      {desktopWidgetsState.pinnedSplitTabs.map((tabSec) => {
                        const tabApp = permittedApps.find((a) => a.id === tabSec);
                        if (!tabApp) return null;
                        const isLeft = activeSection === tabSec;
                        const isRight = splitSection === tabSec;
                        return (
                          <button
                            key={tabSec}
                            type="button"
                            onClick={(e) => {
                              if (e.shiftKey && onChangeSplitSection) {
                                onChangeSplitSection(tabSec);
                              } else {
                                onSelectSection(tabSec);
                              }
                            }}
                            title={`Klick: ${tabApp.label} links · Shift+Klick: rechts öffnen`}
                            className={`px-2 py-0.5 rounded-lg text-[11px] font-medium border transition-colors whitespace-nowrap ${
                              isLeft || isRight
                                ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0] dark:bg-[#0077e6] text-white font-semibold'
                                : uiGlass.secondaryBtn
                            }`}
                          >
                            {tabApp.shortLabel}
                            {isLeft ? ' · L' : isRight ? ' · R' : ''}
                          </button>
                        );
                      })}
                      {!desktopWidgetsState.pinnedSplitTabs.includes(activeSection) && (
                        <button
                          type="button"
                          onClick={() =>
                            persistDesktopWidgets({
                              ...desktopWidgetsState,
                              pinnedSplitTabs: [...desktopWidgetsState.pinnedSplitTabs, activeSection].slice(0, 8),
                              updatedAtIso: new Date().toISOString(),
                            })
                          }
                          className="px-2 py-0.5 rounded-lg text-[11px] font-medium border border-dashed border-slate-300 dark:border-white/20 text-slate-600 dark:text-zinc-300 hover:border-[#0067C0] dark:hover:border-[#4CC2FF] hover:text-[#0067C0] dark:hover:text-[#4CC2FF] whitespace-nowrap"
                        >
                          + {currentApp.shortLabel} anpinnen
                        </button>
                      )}
                    </div>

                    {/* Dual-Pane Live Split Grid */}
                    <ExperienceModeProvider mode={experienceMode} onChangeMode={handleChangeExperienceMode}>
                      <div
                        className={`flex-1 min-h-0 grid grid-cols-1 ${
                          splitRatio === '65-35'
                            ? 'xl:grid-cols-[13fr_7fr]'
                            : splitRatio === '60-40'
                            ? 'xl:grid-cols-[3fr_2fr]'
                            : splitRatio === '40-60'
                            ? 'xl:grid-cols-[2fr_3fr]'
                            : 'xl:grid-cols-2'
                        } divide-y xl:divide-y-0 xl:divide-x divide-slate-900/10 dark:divide-white/[0.1]`}
                      >
                        <section className="min-w-0 overflow-y-auto p-3 sm:p-4">
                          <div className="flex items-center justify-between gap-2 pb-2.5 mb-3 border-b border-slate-900/10 dark:border-white/[0.09]">
                            <div>
                              <div className="text-[10.5px] font-mono uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                                Links · {currentApp.group}
                              </div>
                              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                                {currentApp.label}
                              </h2>
                            </div>
                          </div>
                          {children}
                        </section>

                        <section className="min-w-0 overflow-y-auto p-3 sm:p-4 bg-white/35 dark:bg-black/30">
                          <div className="flex items-center justify-between gap-2 pb-2.5 mb-3 border-b border-slate-900/10 dark:border-white/[0.09]">
                            <div>
                              <div className="text-[10.5px] font-mono uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                                Rechts · {permittedApps.find((a) => a.id === splitSection)?.group || 'Split-Modul'}
                              </div>
                              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                                {permittedApps.find((a) => a.id === splitSection)?.label || splitSection}
                              </h2>
                            </div>
                          </div>
                          {splitSecondaryContent}
                        </section>
                      </div>
                    </ExperienceModeProvider>
                  </div>
                ) : (
                  <div className={`${compactMode ? 'p-3 sm:p-4 lg:p-5' : 'p-4 sm:p-6 lg:p-7'} max-w-[1360px] mx-auto`}>
                    {viewRole === 'standard' && (
                      <div className="mb-4 px-3.5 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/25 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="inline-flex items-center gap-2 text-emerald-800 dark:text-emerald-200">
                          <Shield className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            <strong>Standard-Nutzer-Ansicht aktiv</strong> — System-, Boot-, Kernel- &amp; Virtualisierungsmodule sind ausgeblendet.
                          </span>
                        </span>
                        <button
                          type="button"
                          onClick={() => setViewRole('admin')}
                          className="font-semibold text-emerald-800 dark:text-emerald-300 hover:underline"
                        >
                          Zur Admin-Ansicht wechseln →
                        </button>
                      </div>
                    )}
                    <div className={`flex flex-wrap items-center justify-between gap-4 ${compactMode ? 'pb-3 mb-4' : 'pb-4 mb-6'} border-b border-slate-900/10 dark:border-white/[0.09]`}>
                      <div>
                        <div className="text-xs text-slate-500 dark:text-zinc-400">
                          {currentApp.group}
                        </div>
                        <h1 className="text-xl font-semibold tracking-tight text-slate-950 dark:text-white mt-0.5">
                          {currentApp.label}
                        </h1>
                      </div>
                      {!isLiveHost && viewRole === 'admin' && (
                        <button
                          type="button"
                          onClick={() => launchApp('isobuilder')}
                          className={`inline-flex items-center gap-2 px-4 py-2 text-xs rounded-lg whitespace-nowrap shrink-0 ${uiGlass.primaryBtn}`}
                        >
                          <Disc className="w-3.5 h-3.5" />
                          Arch Install ISO bauen
                        </button>
                      )}
                    </div>

                    <ExperienceModeProvider mode={experienceMode} onChangeMode={handleChangeExperienceMode}>
                      {children}
                    </ExperienceModeProvider>
                  </div>
                )}
              </main>
            </div>
          </div>
        )}

        {/* =============================================================== */}
        {/* COLLAPSIBLE RIGHT-SIDE SYSTEM STATUS PANEL (DOCKED BELOW DOCK)  */}
        {/* =============================================================== */}
        {showFloatingWidgets && (() => {
          const dockOccupiesTopRight =
            windowState === 'desktop' &&
            circleDockState.visible &&
            circleDockState.xPct >= 62 &&
            circleDockState.yPct <= 54;
          const sidebarTopClass = dockOccupiesTopRight
            ? circleDockState.collapsed
              ? 'top-[74px]'
              : 'top-[428px]'
            : 'top-3';
          const isObsidianGlass = uiGlass.isObsidian;
          const statusCardGlass = uiGlass.panel;
          const statusTitleText = uiGlass.panelText;
          const statusSubText = uiGlass.panelSubText;
          const statusMutedText = uiGlass.panelMuted;
          const statusDivider = uiGlass.panelDivider;

          return (
            <aside
              data-testid="desktop-status-sidebar"
              data-status-collapsed={rightStatusCollapsed ? 'true' : 'false'}
              onClick={(e) => e.stopPropagation()}
              className={`absolute ${sidebarTopClass} right-3 ${
                rightStatusCollapsed ? '' : 'bottom-3'
              } z-20 w-[320px] max-w-[90vw] flex flex-col gap-2.5 pointer-events-auto transition-[top] duration-200`}
            >
              {/* Collapsible Header Bar directly below Circle Dock */}
              <button
                type="button"
                onClick={toggleRightStatusCollapsed}
                aria-expanded={!rightStatusCollapsed}
                aria-label={
                  rightStatusCollapsed
                    ? 'Systemstatus-Leiste aufklappen'
                    : 'Systemstatus-Leiste einklappen'
                }
                className={`w-full px-3.5 py-2.5 rounded-2xl backdrop-blur-2xl border flex items-center justify-between gap-2 text-left transition-colors shrink-0 ${statusCardGlass}`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  {warningDisks.length > 0 ? (
                    <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                  )}
                  <span className={`text-xs font-semibold truncate ${statusTitleText}`}>
                    Systemstatus
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className={`text-[11px] font-mono tabular-nums ${statusMutedText}`}>
                    {usedPct}% · USV {state.upsNut.batteryChargePct}%
                  </span>
                  {rightStatusCollapsed ? (
                    <ChevronDown className={`w-3.5 h-3.5 ${statusMutedText}`} />
                  ) : (
                    <ChevronUp className={`w-3.5 h-3.5 ${statusMutedText}`} />
                  )}
                </div>
              </button>

              {!rightStatusCollapsed && (
                <div className="flex-1 min-h-0 overflow-y-auto space-y-2.5 pr-0.5">
                  {/* Widget 1: Systemzustand (System Health) */}
                  <div className={`p-3.5 rounded-2xl backdrop-blur-2xl border ${statusCardGlass}`}>
                    <div className={`flex items-center justify-between pb-2 border-b ${statusDivider}`}>
                      <span className={`text-xs font-semibold ${statusTitleText}`}>
                        Systemzustand
                      </span>
                      <button
                        type="button"
                        onClick={() => launchApp('operations')}
                        className="text-[11px] font-medium text-[#0077e6] dark:text-[#4CC2FF] hover:underline"
                      >
                        Details
                      </button>
                    </div>
                    <div className="mt-2.5 flex items-center gap-3">
                      {warningDisks.length > 0 ? (
                        <AlertTriangle className="w-7 h-7 text-amber-500 shrink-0" />
                      ) : (
                        <CheckCircle2 className="w-7 h-7 text-emerald-500 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <div className={`text-sm font-semibold ${statusTitleText}`}>
                          {warningDisks.length > 0 ? 'Achtung (SmartCtl)' : 'In Ordnung'}
                        </div>
                        <div className={`text-[11px] font-mono truncate ${statusMutedText}`}>
                          {state.hostname} · {state.uptimeText}
                        </div>
                      </div>
                    </div>
                    <div className={`mt-2.5 pt-2 border-t ${statusDivider} grid grid-cols-2 gap-2 text-[11px] font-mono`}>
                      <button
                        type="button"
                        onClick={() => launchApp('sensors')}
                        className={`flex items-center gap-1.5 hover:text-[#0077e6] dark:hover:text-[#4CC2FF] text-left ${statusSubText}`}
                      >
                        <Thermometer className="w-3.5 h-3.5 text-[#0077e6] dark:text-[#4CC2FF] shrink-0" />
                        <span className="tabular-nums">CPU {cpuSensorTemp.toFixed(0)}° · NVMe {nvmeSensorMax.toFixed(0)}°</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => launchApp('operations')}
                        className={`flex items-center gap-1.5 hover:text-[#0077e6] dark:hover:text-[#4CC2FF] text-left ${statusSubText}`}
                      >
                        <BatteryCharging className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                        <span className="tabular-nums">USV {state.upsNut.batteryChargePct}%</span>
                      </button>
                    </div>
                  </div>

                  {/* Widget 2: Speicher (Storage Pools + VeraCrypt) */}
                  <div className={`p-3.5 rounded-2xl backdrop-blur-2xl border space-y-2.5 ${statusCardGlass}`}>
                    <div className={`flex items-center justify-between pb-2 border-b ${statusDivider}`}>
                      <span className={`text-xs font-semibold ${statusTitleText}`}>
                        Speicher &amp; Tresore
                      </span>
                      <button
                        type="button"
                        onClick={() => launchApp('storage')}
                        className="text-[11px] font-medium text-[#0077e6] dark:text-[#4CC2FF] hover:underline"
                      >
                        Öffnen
                      </button>
                    </div>
                    <div className="space-y-2">
                      {state.pools.map((pool) => {
                        const pct = Math.round((pool.usedGb / pool.totalGb) * 100);
                        return (
                          <div key={pool.id} className="text-xs">
                            <div className="flex items-center justify-between font-mono">
                              <span className={`font-semibold ${statusTitleText}`}>
                                {pool.name}{' '}
                                <span className={`font-normal ${statusMutedText}`}>({pool.fsType})</span>
                              </span>
                              <span className={`tabular-nums ${statusSubText}`}>
                                {pct}%
                              </span>
                            </div>
                            <div className={`mt-1 h-1.5 rounded-full overflow-hidden ${isObsidianGlass ? 'bg-white/10' : 'bg-slate-900/10 dark:bg-white/10'}`}>
                              <div
                                className="h-full bg-[#0077e6] dark:bg-[#4CC2FF] rounded-full"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    <div className={`pt-2 border-t ${statusDivider} flex items-center justify-between text-[11px] font-mono ${statusMutedText}`}>
                      <span className="inline-flex items-center gap-1">
                        <Lock className="w-3 h-3 text-[#0077e6] dark:text-[#4CC2FF]" />
                        VeraCrypt (Bitwarden)
                      </span>
                      <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                        {mountedVcCount} gemountet
                      </span>
                    </div>
                  </div>

                  {/* Widget 3: Ressourcen-Monitor & Dienste */}
                  <div className={`p-3.5 rounded-2xl backdrop-blur-2xl border space-y-2 text-xs ${statusCardGlass}`}>
                    <div className={`flex items-center justify-between pb-2 border-b ${statusDivider}`}>
                      <span className={`font-semibold ${statusTitleText}`}>
                        Ressourcen &amp; Dienste
                      </span>
                      <button
                        type="button"
                        onClick={() => launchApp('dashboard')}
                        className="text-[11px] font-medium text-[#0077e6] dark:text-[#4CC2FF] hover:underline"
                      >
                        Monitor
                      </button>
                    </div>
                    <div className="flex items-center justify-between font-mono">
                      <span className={statusMutedText}>Gesamtbelegung</span>
                      <span className={`tabular-nums font-semibold ${statusTitleText}`}>
                        {(usedStorageGb / 1000).toFixed(1)} / {(totalStorageGb / 1000).toFixed(1)} TB ({usedPct}%)
                      </span>
                    </div>
                    <div className="flex items-center justify-between font-mono">
                      <span className={statusMutedText}>Docker / LXDE / KVM</span>
                      <span className={`tabular-nums ${statusTitleText}`}>
                        {runningContainers} · {runningLxde} · {runningVms}
                      </span>
                    </div>
                    <div className="flex items-center justify-between font-mono">
                      <span className={statusMutedText}>SMB3 / NFS Clients</span>
                      <span className={`tabular-nums ${statusTitleText}`}>
                        {activeSmbClients + activeNfsMounts} aktiv
                      </span>
                    </div>
                    <div className="flex items-center justify-between font-mono">
                      <span className={statusMutedText}>VPN Tunnel aktiv</span>
                      <span className="tabular-nums text-emerald-600 dark:text-emerald-400">
                        {activeVpnClients} Client(s)
                      </span>
                    </div>
                    <div className={`pt-2 border-t ${statusDivider} flex items-center justify-between text-[11px] font-mono ${statusMutedText}`}>
                      <span className="inline-flex items-center gap-1">
                        <ShieldCheck className="w-3 h-3 text-emerald-500" />
                        PQC Hardening
                      </span>
                      <span>ML-KEM-768</span>
                    </div>
                  </div>
                </div>
              )}
            </aside>
          );
        })()}

        {/* =============================================================== */}
        {/* UNIFIED GLASS MAIN MENU APP LAUNCHER OVERLAY                    */}
        {/* =============================================================== */}
        {mainMenuOpen && (
          <div
            onClick={(e) => e.stopPropagation()}
            className={`absolute top-2 left-2.5 z-50 w-[94vw] max-w-[640px] border rounded-2xl overflow-hidden ${uiGlass.popover}`}
          >
            <div className="px-5 py-3.5 border-b border-slate-900/10 dark:border-white/[0.1] flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <ArctisLogo size="sm" showWordmark />
                <span className="text-xs text-slate-500 dark:text-zinc-400">Hauptmenü</span>
              </div>
              <span className="text-[11px] font-mono text-slate-500 dark:text-zinc-400">{state.hostname}</span>
            </div>

            <div className="p-5 grid grid-cols-3 sm:grid-cols-4 gap-3 max-h-[70vh] overflow-y-auto">
              {visibleApps.map((app) => {
                const Icon = app.icon;
                const active = activeSection === app.id && windowState !== 'desktop';
                return (
                  <button
                    key={app.id}
                    type="button"
                    onClick={() => launchApp(app.id)}
                    className={`group flex flex-col items-center gap-2 p-3 rounded-xl transition-colors ${
                      active
                        ? uiGlass.barBtnActiveSoft
                        : 'hover:bg-slate-900/[0.05] dark:hover:bg-white/[0.08] text-slate-800 dark:text-zinc-100'
                    }`}
                  >
                    <span
                      className={`w-11 h-11 rounded-full flex items-center justify-center transition-colors ${
                        active ? chromeIconBadgeActive : chromeIconBadge
                      }`}
                    >
                      <Icon className="w-5 h-5" />
                    </span>
                    <span className="text-[11px] font-medium text-center leading-tight line-clamp-2">
                      {app.shortLabel}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* =============================================================== */}
        {/* GLOBALE SCHNELLSUCHE & BEFEHLSPALETTE (Strg+K)                  */}
        {/* =============================================================== */}
        {searchOpen && (
          <div
            onClick={(e) => e.stopPropagation()}
            className={`absolute inset-x-0 top-6 z-50 mx-auto w-[94vw] max-w-xl border rounded-2xl overflow-hidden ${uiGlass.popover}`}
          >
            <div className="p-3.5 border-b border-slate-100 dark:border-white/[0.08] flex items-center gap-2.5">
              <Search className="w-4 h-4 text-[#0077e6] dark:text-[#4CC2FF] shrink-0" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setSelectedCommandIdx((prev) =>
                      commandResults.length > 0 ? (prev + 1) % commandResults.length : 0
                    );
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setSelectedCommandIdx((prev) =>
                      commandResults.length > 0
                        ? (prev - 1 + commandResults.length) % commandResults.length
                        : 0
                    );
                  } else if (e.key === 'Enter' && commandResults[selectedCommandIdx]) {
                    e.preventDefault();
                    executeCommandEntry(commandResults[selectedCommandIdx]);
                  }
                }}
                placeholder="Schnellaktionen, Apps & alle 189 Module (z. B. Scrub, Updates, Pre-Flight, Experte, ZFS)..."
                className="w-full text-xs sm:text-sm bg-transparent text-slate-900 dark:text-white focus:outline-none"
              />
              <kbd className="hidden sm:inline font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/[0.08] text-slate-500 dark:text-slate-400">
                ESC
              </kbd>
            </div>

            <div className="px-3.5 py-2 bg-slate-50/90 dark:bg-white/[0.02] border-b border-slate-100 dark:border-white/[0.08] flex items-center justify-between gap-2 overflow-x-auto">
              <div className="flex items-center gap-1">
                {(
                  [
                    { id: 'all', label: 'Alle' },
                    { id: 'action', label: 'Schnellaktionen' },
                    { id: 'app', label: 'Apps' },
                    { id: 'module', label: 'Fachmodule' },
                    { id: 'wizard', label: 'Assistenten' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setCommandFilter(tab.id)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                      commandFilter === tab.id
                        ? 'bg-[#0077e6] text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/[0.08]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <span className="text-[10.5px] font-mono tabular-nums text-slate-400 whitespace-nowrap shrink-0">
                {commandResults.length} Treffer
              </span>
            </div>

            {/* Command Palette 2.0: Live Telemetry Peek Strip + Shared Recent Ledger */}
            <div className="px-3.5 py-2 border-b border-slate-100 dark:border-white/[0.08] bg-white dark:bg-[#0D0D0D] space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={state.pools.every((p) => p.status === 'ONLINE') ? 'text-emerald-700 dark:text-emerald-300 font-semibold' : 'text-amber-600 dark:text-amber-400 font-semibold'}>
                    Pools {state.pools.filter((p) => p.status === 'ONLINE').length}/{state.pools.length}
                  </span>
                  <span aria-hidden="true" className="text-slate-400">·</span>
                  <span>Belegt {usedPct}%</span>
                  <span aria-hidden="true" className="text-slate-400">·</span>
                  <span>CPU {cpuSensorTemp}°C</span>
                  <span aria-hidden="true" className="text-slate-400">·</span>
                  <span>NVMe {nvmeSensorMax}°C</span>
                  <span aria-hidden="true" className="text-slate-400">·</span>
                  <span className={activeAlertCount > 0 ? 'text-amber-600 dark:text-amber-400' : ''}>
                    Alarme {activeAlertCount}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    closeAllPopovers();
                    setSreInitialTab('evidence-vault');
                    setSreModalOpen(true);
                  }}
                  className="text-[11px] font-sans font-medium text-[#0067C0] dark:text-[#4CC2FF] hover:underline whitespace-nowrap"
                >
                  SRE-Zentrale →
                </button>
              </div>

              {!searchQuery.trim() && circleDockState.recentItems.length > 0 && (
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-0.5">
                  <span className="inline-flex items-center gap-1 text-[10px] font-mono uppercase text-slate-400 shrink-0 mr-0.5">
                    <History className="w-3 h-3" />
                    Verlauf:
                  </span>
                  {circleDockState.recentItems.slice(0, 5).map((recent) => (
                    <button
                      key={`cp-recent-${recent.id}`}
                      type="button"
                      onClick={() => {
                        closeAllPopovers();
                        if (recent.customEvent) {
                          window.dispatchEvent(new CustomEvent(recent.customEvent));
                        } else {
                          launchApp(recent.section, recent.subTab);
                        }
                      }}
                      className="px-2 py-0.5 rounded-md text-[11px] bg-slate-100 dark:bg-white/[0.07] hover:bg-[#0067C0]/15 dark:hover:bg-[#4CC2FF]/15 text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0 transition-colors"
                    >
                      {recent.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="py-1.5 max-h-[52vh] overflow-y-auto">
              {commandResults.length === 0 ? (
                <div className="px-4 py-6 text-center text-xs text-slate-500">
                  Keine passenden Schnellaktionen, Apps oder Module gefunden.
                </div>
              ) : (
                commandResults.map((entry, idx) => {
                  const active = idx === selectedCommandIdx;
                  const AppIcon = entry.appRef?.icon;
                  const isPinned = entry.kind === 'app' && pinnedFavorites.includes(entry.target);
                  return (
                    <div
                      key={entry.id}
                      onMouseEnter={() => setSelectedCommandIdx(idx)}
                      className={`px-3.5 py-2 flex items-center justify-between gap-2.5 cursor-pointer transition-colors ${
                        active
                          ? 'bg-[#0077e6]/12 dark:bg-[#4CC2FF]/14'
                          : 'hover:bg-slate-100 dark:hover:bg-white/[0.06]'
                      }`}
                      onClick={() => executeCommandEntry(entry)}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`w-7 h-7 rounded-full inline-flex items-center justify-center shrink-0 transition-colors ${
                            active ? chromeIconBadgeActive : chromeIconBadge
                          }`}
                        >
                          {entry.kind === 'action' ? (
                            <Zap className="w-3.5 h-3.5" />
                          ) : entry.kind === 'wizard' ? (
                            <Compass className="w-3.5 h-3.5" />
                          ) : entry.kind === 'module' ? (
                            <Layers className="w-3.5 h-3.5" />
                          ) : AppIcon ? (
                            <AppIcon className="w-3.5 h-3.5" />
                          ) : (
                            <Search className="w-3.5 h-3.5" />
                          )}
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                            {entry.title}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-zinc-400 truncate">
                            {entry.subtitle}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/[0.08] text-slate-500 dark:text-slate-300">
                          {entry.kind === 'wizard'
                            ? 'Assistent'
                            : entry.kind === 'module'
                            ? 'Modul'
                            : 'App'}
                        </span>
                        {entry.kind === 'app' && (
                          <button
                            type="button"
                            onClick={(e) => toggleFavorite(entry.target, e)}
                            title={isPinned ? 'Aus Favoriten lösen' : 'Als Favorit anheften'}
                            aria-label="Favorit umschalten"
                            className={`p-1 rounded hover:bg-black/5 dark:hover:bg-white/10 ${
                              isPinned ? 'text-amber-500' : 'text-slate-400 hover:text-amber-500'
                            }`}
                          >
                            <Star className={`w-3.5 h-3.5 ${isPinned ? 'fill-current' : ''}`} />
                          </button>
                        )}
                        {active && <CornerDownLeft className="w-3.5 h-3.5 text-[#0077e6] dark:text-[#4CC2FF]" />}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="px-3.5 py-2 border-t border-slate-100 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02] flex items-center justify-between text-[10.5px] text-slate-500">
              <span>↑/↓ Navigieren · Enter Öffnen · ★ Favorit anheften</span>
              <span className="font-mono">{viewRole === 'admin' ? 'Admin-Ansicht' : 'Nutzer-Ansicht'}</span>
            </div>
          </div>
        )}

        {/* =============================================================== */}
        {/* UNIFIED NOTIFICATION & ALERT CENTER POPOVER (v3.6.0)            */}
        {/* =============================================================== */}
        {notifOpen && (
          <div
            onClick={(e) => e.stopPropagation()}
            className={`absolute top-2 right-3 z-50 w-96 max-w-[94vw] border rounded-2xl overflow-hidden ${uiGlass.popover}`}
          >
            <div className="px-4 py-3 border-b border-slate-100 dark:border-white/[0.08] flex items-center justify-between gap-2">
              <div>
                <span className="text-xs font-semibold text-slate-900 dark:text-white">
                  Alarm-Center ({activeAlertCount} aktiv · {notifications.length} gesamt)
                </span>
                {(isGlobalAlertMuted || isQuietHoursNow) && (
                  <p className="text-[10px] font-mono text-amber-600 dark:text-amber-400">
                    {isGlobalAlertMuted
                      ? `Stummgeschaltet · ${formatMuteRemaining(alertMuteState.globalMuteUntil)}`
                      : `Ruhezeit ${formatHour(alertMuteState.quietHours.startHour)}–${formatHour(alertMuteState.quietHours.endHour)}`}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setNotifOpen(false);
                  setInboxInitialTab('mute');
                  setInboxModalOpen(true);
                }}
                className="text-[11px] font-medium text-[#0067C0] dark:text-[#4CC2FF] hover:underline whitespace-nowrap"
              >
                Ruhezeiten &amp; Stumm →
              </button>
            </div>

            {/* Quick Snooze Bar */}
            <div className="px-4 py-2 border-b border-slate-100 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02] flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
              <span className="text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
                <VolumeX className="w-3 h-3" />
                Snooze:
              </span>
              <div className="flex items-center gap-1">
                {isGlobalAlertMuted ? (
                  <button
                    type="button"
                    onClick={() =>
                      handleUpdateAlertMuteState({ ...alertMuteState, globalMuteUntil: null })
                    }
                    className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 font-medium hover:bg-amber-500/25"
                  >
                    Stummschaltung aufheben
                  </button>
                ) : (
                  (
                    [
                      ['15 Min', 15 * 60 * 1000],
                      ['1 Std', 60 * 60 * 1000],
                      ['8 Std', 8 * 60 * 60 * 1000],
                      ['24 Std', 24 * 60 * 60 * 1000],
                    ] as const
                  ).map(([label, ms]) => (
                    <button
                      key={label}
                      type="button"
                      onClick={() =>
                        handleUpdateAlertMuteState({
                          ...alertMuteState,
                          globalMuteUntil: computeMuteUntil(ms),
                        })
                      }
                      className="px-2 py-0.5 rounded border border-slate-200 dark:border-white/[0.12] text-slate-600 dark:text-slate-300 hover:border-[#0067C0] dark:hover:border-[#4CC2FF]"
                    >
                      {label}
                    </button>
                  ))
                )}
              </div>
            </div>

            {/* Severity Filter Tabs */}
            <div className="px-4 py-2 border-b border-slate-100 dark:border-white/[0.08] flex items-center gap-1 text-[11px]">
              {(
                [
                  ['all', 'Alle'],
                  ['critical', 'Kritisch'],
                  ['warn', 'Warnung'],
                  ['info', 'Info / OK'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setNotifSeverityFilter(id)}
                  className={`px-2 py-0.5 rounded font-medium transition-colors ${
                    notifSeverityFilter === id
                      ? 'bg-slate-900 text-white dark:bg-white dark:text-black'
                      : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="divide-y divide-slate-100 dark:divide-white/[0.07] max-h-80 overflow-y-auto">
              {filteredPopoverNotifications.length === 0 ? (
                <div className="px-4 py-6 text-center text-xs text-slate-500">
                  Keine Meldungen für diesen Schweregrad.
                </div>
              ) : (
                filteredPopoverNotifications.map((n) => (
                  <div
                    key={n.id}
                    className={`px-4 py-3 hover:bg-slate-50 dark:hover:bg-white/[0.04] transition-colors ${
                      n.acknowledged || n.suppression.suppressed ? 'opacity-65' : ''
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => launchApp(n.targetSection, n.targetSubTab || undefined)}
                      className="w-full text-left"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
                        <span className="inline-flex items-center gap-2 min-w-0">
                          {n.severity === 'critical' ? (
                            <ShieldAlert className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                          ) : n.severity === 'warn' ? (
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                          ) : (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                          )}
                          <span className="truncate">{n.title}</span>
                        </span>
                        <span className="text-[10px] font-mono font-normal text-slate-400 shrink-0">
                          {ALERT_SOURCE_META[n.source].shortLabel}
                          {n.suppression.suppressed ? ' · stumm' : ''}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 pl-5">
                        {n.detail}
                      </p>
                    </button>
                    {!n.acknowledged && (
                      <div className="mt-1.5 pl-5 flex items-center gap-3 text-[11px]">
                        <button
                          type="button"
                          onClick={() =>
                            handleUpdateAlertMuteState({
                              ...alertMuteState,
                              acknowledgedIds: [...alertMuteState.acknowledgedIds, n.id],
                            })
                          }
                          className="text-slate-500 hover:text-slate-900 dark:hover:text-white font-medium"
                        >
                          Quittieren
                        </button>
                        <button
                          type="button"
                          onClick={() => launchApp(n.targetSection, n.targetSubTab || undefined)}
                          className="text-[#0067C0] dark:text-[#4CC2FF] font-medium hover:underline"
                        >
                          Im Modul öffnen →
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
            <div className="px-3 py-2 border-t border-slate-100 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02]">
              <button
                type="button"
                onClick={() => {
                  setNotifOpen(false);
                  setInboxInitialTab('inbox');
                  setInboxModalOpen(true);
                }}
                className="w-full py-1.5 rounded-lg text-xs font-medium bg-[#0067C0] hover:bg-[#0057a3] text-white transition-colors"
              >
                Vollständiges Benachrichtigungs- &amp; Alarm-Center öffnen
              </button>
            </div>
          </div>
        )}

        <NotificationInboxModal
          open={inboxModalOpen}
          onClose={() => setInboxModalOpen(false)}
          liveConnected={connectionMode === 'live-host'}
          liveAuthToken={adminToken}
          stateAlerts={unifiedStateAlerts}
          muteState={alertMuteState}
          onMuteStateChange={handleUpdateAlertMuteState}
          initialTab={inboxInitialTab}
          onNavigate={(sec, sub) => {
            setInboxModalOpen(false);
            launchApp(sec, sub || undefined);
          }}
          onUnreadCountChange={setInboxUnreadCount}
        />

        <SystemHandoverPassportModal
          open={passportModalOpen}
          onClose={() => setPassportModalOpen(false)}
          state={state}
          onNotify={onNotify}
        />

        <IncidentRunbookModal
          open={runbookModalOpen}
          onClose={() => setRunbookModalOpen(false)}
          state={state}
          initialRunbookId={runbookInitialId}
          onNavigate={(sec, sub) => {
            setRunbookModalOpen(false);
            launchApp(sec, sub || undefined);
          }}
          onNotify={onNotify}
        />

        <MaintenancePreflightModal
          open={preflightModalOpen}
          onClose={() => setPreflightModalOpen(false)}
          state={state}
          initialScenario={preflightInitialScenario}
          onNavigate={(sec, sub) => {
            setPreflightModalOpen(false);
            launchApp(sec, sub || undefined);
          }}
          onNotify={onNotify}
        />

        <ComplianceDriftModal
          open={complianceModalOpen}
          onClose={() => setComplianceModalOpen(false)}
          state={state}
          initialBaseline={complianceInitialBaseline}
          onNavigate={(sec, sub) => {
            setComplianceModalOpen(false);
            launchApp(sec, sub || undefined);
          }}
          onNotify={onNotify}
        />

        <DisasterRecoverySimulatorModal
          open={drSimulatorOpen}
          onClose={() => setDrSimulatorOpen(false)}
          state={state}
          initialScenario={drInitialScenario}
          connectionMode={connectionMode}
          adminToken={adminToken}
          onNavigate={(sec, sub) => {
            setDrSimulatorOpen(false);
            launchApp(sec, sub || undefined);
          }}
          onNotify={onNotify}
        />

        <ConfigDiffRollbackModal
          open={configDiffModalOpen}
          onClose={() => setConfigDiffModalOpen(false)}
          state={state}
          connectionMode={connectionMode}
          adminToken={adminToken}
          onNotify={onNotify}
        />

        <FleetComplianceDriftModal
          open={fleetComplianceModalOpen}
          onClose={() => setFleetComplianceModalOpen(false)}
          state={state}
          connectionMode={connectionMode}
          adminToken={adminToken}
          onNotify={onNotify}
        />

        <SreCommandCenterModal
          open={sreModalOpen}
          onClose={() => setSreModalOpen(false)}
          state={state}
          initialTab={sreInitialTab}
          connectionMode={connectionMode}
          adminToken={adminToken}
          onNavigate={(sec, sub) => {
            setSreModalOpen(false);
            launchApp(sec, sub || undefined);
          }}
          onLaunchTool={(tool) => {
            setSreModalOpen(false);
            if (tool === 'dr-simulator') setDrSimulatorOpen(true);
            else if (tool === 'config-diff') setConfigDiffModalOpen(true);
            else if (tool === 'fleet-compliance') setFleetComplianceModalOpen(true);
            else if (tool === 'compliance-drift') setComplianceModalOpen(true);
            else if (tool === 'preflight-gate') setPreflightModalOpen(true);
            else if (tool === 'incident-runbooks') setRunbookModalOpen(true);
            else if (tool === 'handover-passport') setPassportModalOpen(true);
            else if (tool === 'dataset-tree') setDatasetTreeModalOpen(true);
            else if (tool === 'pacman-cve') setPacmanCveModalOpen(true);
            else if (tool === 'net-composer') setNetComposerModalOpen(true);
            else if (tool === 'zfs-replication') setZfsReplicationModalOpen(true);
            else if (tool === 'compose-studio') setComposeStudioModalOpen(true);
            else if (tool === 'backup-drill') setBackupDrillModalOpen(true);
            else if (tool === 'thermal-ups') setThermalUpsModalOpen(true);
            else if (tool === 'rule-engine') setRuleEngineModalOpen(true);
            else if (tool === 'proxy-acme') setProxyAcmeModalOpen(true);
            else if (tool === 'protocol-s3') setProtocolS3ModalOpen(true);
            else if (tool === 'rbac-sftp') setRbacSftpModalOpen(true);
            else if (tool === 'boot-journal') setBootJournalModalOpen(true);
            else if (tool === 'power-burnin') setPowerBurninModalOpen(true);
            else if (tool === 'selfhosted-catalog') setSelfHostedCatalogModalOpen(true);
            else if (tool === 'vfio-studio') setVfioStudioModalOpen(true);
            else if (tool === 'block-target') setBlockTargetModalOpen(true);
            else if (tool === 'ha-failover') setHaFailoverModalOpen(true);
            else if (tool === 'canary-freeze') setCanaryFreezeModalOpen(true);
            else if (tool === 'github-ota') setGithubOtaModalOpen(true);
            else if (tool === 'rclone-cloud') setRcloneCloudModalOpen(true);
            else if (tool === 'kvm-snapshots') setKvmSnapshotsModalOpen(true);
            else if (tool === 'observability-stack') setObservabilityStackModalOpen(true);
            else if (tool === 'zero-trust-siem') setZeroTrustSiemModalOpen(true);
            else if (tool === 'live-topology') setLiveTopologyModalOpen(true);
            else if (tool === 'snapshot-diff') setSnapshotDiffModalOpen(true);
            else if (tool === 'maintenance-autopilot') setMaintenanceAutopilotModalOpen(true);
            else if (tool === 'energy-pv') setEnergyPvModalOpen(true);
            else if (tool === 'fleet-mesh') setFleetMeshModalOpen(true);
            else if (tool === 'hw-nvme-zfs') setHwNvmeZfsModalOpen(true);
            else if (tool === 'local-search') setLocalSearchModalOpen(true);
            else if (tool === 'family-quotas') setFamilyQuotasModalOpen(true);
            else if (tool === 'activity-timeline') setActivityTimelineModalOpen(true);
            else if (tool === 'capacity-raid-planner') setCapacityRaidModalOpen(true);
            else if (tool === 'gpu-passthrough') setGpuPassthroughModalOpen(true);
            else if (tool === 'compose-proxy-tls') setComposeProxyModalOpen(true);
            else if (tool === 'dual-nas-failover') setDualNasFailoverModalOpen(true);
            else if (tool === 'webhook-router') setWebhookRouterModalOpen(true);
            else if (tool === 'security-hardening') setSecurityHardeningModalOpen(true);
            else if (tool === 'airgap-vault') setAirGapVaultModalOpen(true);
            else if (tool === 'disk-migration') setDiskMigrationModalOpen(true);
            else if (tool === 'live-perf') setLivePerfModalOpen(true);
            else if (tool === 'local-media-ocr') setLocalMediaOcrModalOpen(true);
            else if (tool === 'zfs-tpm-keyescrow') setZfsTpmKeyEscrowModalOpen(true);
            else if (tool === 'client-backup-hub') setClientBackupHubModalOpen(true);
            else if (tool === 'lan-dns-adblock') setLanDnsAdblockModalOpen(true);
            else if (tool === 'local-registry-mirror') setLocalRegistryMirrorModalOpen(true);
            else if (tool === 'kvm-cloudinit-sandbox') setKvmCloudInitSandboxModalOpen(true);
            else if (tool === 'pxe-baremetal') setPxeBaremetalModalOpen(true);
            else if (tool === 'nvr-frigate') setNvrFrigateModalOpen(true);
            else if (tool === 'smarthome-gateway') setSmarthomeGatewayModalOpen(true);
            else if (tool === 'edge-ai-console') setEdgeAiConsoleModalOpen(true);
            else if (tool === 'shortcut-hud') setShortcutHudOpen(true);
          }}
          onNotify={onNotify}
        />

        <DatasetTreeTimelineModal
          open={datasetTreeModalOpen}
          onClose={() => setDatasetTreeModalOpen(false)}
          state={state}
          connectionMode={connectionMode}
          adminToken={adminToken}
          onNotify={onNotify}
        />

        <PacmanCveRadarModal
          open={pacmanCveModalOpen}
          onClose={() => setPacmanCveModalOpen(false)}
          state={state}
          connectionMode={connectionMode}
          adminToken={adminToken}
          onNotify={onNotify}
        />

        <WireGuardNftComposerModal
          open={netComposerModalOpen}
          onClose={() => setNetComposerModalOpen(false)}
          state={state}
          connectionMode={connectionMode}
          adminToken={adminToken}
          onNotify={onNotify}
        />

        <ZfsReplicationPlannerModal
          open={zfsReplicationModalOpen}
          onClose={() => setZfsReplicationModalOpen(false)}
          state={state}
          connectionMode={connectionMode}
          adminToken={adminToken}
          onNotify={onNotify}
        />

        <DockerComposeStudioModal
          open={composeStudioModalOpen}
          onClose={() => setComposeStudioModalOpen(false)}
          state={state}
          connectionMode={connectionMode}
          adminToken={adminToken}
          onNotify={onNotify}
        />

        <BackupRestoreDrillModal
          open={backupDrillModalOpen}
          onClose={() => setBackupDrillModalOpen(false)}
          state={state}
          connectionMode={connectionMode}
          adminToken={adminToken}
          onNotify={onNotify}
        />

        <ThermalUpsGuardModal
          open={thermalUpsModalOpen}
          onClose={() => setThermalUpsModalOpen(false)}
          state={state}
          connectionMode={connectionMode}
          adminToken={adminToken}
          onNotify={onNotify}
        />

        <AutomationRulesEngineModal
          open={ruleEngineModalOpen}
          onClose={() => setRuleEngineModalOpen(false)}
          state={state}
          connectionMode={connectionMode}
          adminToken={adminToken}
          onNotify={onNotify}
        />

        <ReverseProxyAcmeStudioModal
          open={proxyAcmeModalOpen}
          onClose={() => setProxyAcmeModalOpen(false)}
          nasState={state}
          connectionMode={connectionMode === 'live-host' ? 'live-host' : 'demo'}
          adminToken={adminToken}
          onNotify={onNotify}
        />

        <ProtocolS3StudioModal
          open={protocolS3ModalOpen}
          onClose={() => setProtocolS3ModalOpen(false)}
          nasState={state}
          connectionMode={connectionMode === 'live-host' ? 'live-host' : 'demo'}
          adminToken={adminToken}
          onNotify={onNotify}
        />

        <RbacSftpManagerModal
          open={rbacSftpModalOpen}
          onClose={() => setRbacSftpModalOpen(false)}
          nasState={state}
          connectionMode={connectionMode === 'live-host' ? 'live-host' : 'demo'}
          adminToken={adminToken}
          onNotify={onNotify}
        />

        <BootJournalAnalyzerModal
          open={bootJournalModalOpen}
          onClose={() => setBootJournalModalOpen(false)}
          nasState={state}
          connectionMode={connectionMode === 'live-host' ? 'live-host' : 'demo'}
          adminToken={adminToken}
          onNotify={onNotify}
        />

        <PowerBurninLabModal
          open={powerBurninModalOpen}
          onClose={() => setPowerBurninModalOpen(false)}
          nasState={state}
          connectionMode={connectionMode === 'live-host' ? 'live-host' : 'demo'}
          adminToken={adminToken}
          onNotify={onNotify}
        />

        <SelfHostedCatalogModal
          open={selfHostedCatalogModalOpen}
          onClose={() => setSelfHostedCatalogModalOpen(false)}
          nasState={state}
          connectionMode={connectionMode === 'live-host' ? 'live-host' : 'demo'}
          adminToken={adminToken}
          onNotify={onNotify}
        />

        <VfioPassthroughStudioModal
          open={vfioStudioModalOpen}
          onClose={() => setVfioStudioModalOpen(false)}
          nasState={state}
          connectionMode={connectionMode === 'live-host' ? 'live-host' : 'demo'}
          adminToken={adminToken}
          onNotify={onNotify}
        />

        <BlockTargetStudioModal
          open={blockTargetModalOpen}
          onClose={() => setBlockTargetModalOpen(false)}
          nasState={state}
          connectionMode={connectionMode === 'live-host' ? 'live-host' : 'demo'}
          adminToken={adminToken}
          onNotify={onNotify}
        />

        <HaFailoverCockpitModal
          open={haFailoverModalOpen}
          onClose={() => setHaFailoverModalOpen(false)}
          nasState={state}
          connectionMode={connectionMode === 'live-host' ? 'live-host' : 'demo'}
          adminToken={adminToken}
          onNotify={onNotify}
        />

        <CanaryFreezeGuardModal
          open={canaryFreezeModalOpen}
          onClose={() => setCanaryFreezeModalOpen(false)}
          nasState={state}
          connectionMode={connectionMode === 'live-host' ? 'live-host' : 'demo'}
          adminToken={adminToken}
          onNotify={onNotify}
        />

        <Suspense fallback={null}>
          {githubOtaModalOpen && (
            <GithubOtaUpdaterModal
              open={githubOtaModalOpen}
              onClose={() => setGithubOtaModalOpen(false)}
              nasState={state}
              connectionMode={connectionMode === 'live-host' ? 'live-host' : 'demo'}
              adminToken={adminToken}
              onNotify={onNotify}
            />
          )}

          {rcloneCloudModalOpen && (
            <RcloneCloudSyncModal
              open={rcloneCloudModalOpen}
              onClose={() => setRcloneCloudModalOpen(false)}
              nasState={state}
              connectionMode={connectionMode === 'live-host' ? 'live-host' : 'demo'}
              adminToken={adminToken}
              onNotify={onNotify}
            />
          )}

          {kvmSnapshotsModalOpen && (
            <KvmSnapshotStudioModal
              open={kvmSnapshotsModalOpen}
              onClose={() => setKvmSnapshotsModalOpen(false)}
              nasState={state}
              connectionMode={connectionMode === 'live-host' ? 'live-host' : 'demo'}
              adminToken={adminToken}
              onNotify={onNotify}
            />
          )}

          {observabilityStackModalOpen && (
            <ObservabilityStackModal
              open={observabilityStackModalOpen}
              onClose={() => setObservabilityStackModalOpen(false)}
              nasState={state}
              connectionMode={connectionMode === 'live-host' ? 'live-host' : 'demo'}
              adminToken={adminToken}
              onNotify={onNotify}
            />
          )}

          {zeroTrustSiemModalOpen && (
            <ZeroTrustSiemModal
              open={zeroTrustSiemModalOpen}
              onClose={() => setZeroTrustSiemModalOpen(false)}
              nasState={state}
              connectionMode={connectionMode === 'live-host' ? 'live-host' : 'demo'}
              adminToken={adminToken}
              onNotify={onNotify}
            />
          )}

          {liveTopologyModalOpen && (
            <LiveTopologyStudioModal
              open={liveTopologyModalOpen}
              onClose={() => setLiveTopologyModalOpen(false)}
              nasState={state}
              connectionMode={connectionMode === 'live-host' ? 'live-host' : 'demo'}
              adminToken={adminToken}
              onNavigate={(sec) => launchApp(sec)}
              onNotify={onNotify}
            />
          )}

          {snapshotDiffModalOpen && (
            <SnapshotDiffSearchModal
              open={snapshotDiffModalOpen}
              onClose={() => setSnapshotDiffModalOpen(false)}
              nasState={state}
              connectionMode={connectionMode === 'live-host' ? 'live-host' : 'demo'}
              adminToken={adminToken}
              onNotify={onNotify}
            />
          )}

          {maintenanceAutopilotModalOpen && (
            <MaintenanceAutopilotModal
              open={maintenanceAutopilotModalOpen}
              onClose={() => setMaintenanceAutopilotModalOpen(false)}
              nasState={state}
              connectionMode={connectionMode === 'live-host' ? 'live-host' : 'demo'}
              adminToken={adminToken}
              onNotify={onNotify}
            />
          )}

          {energyPvModalOpen && (
            <EnergyPvAutopilotModal
              open={energyPvModalOpen}
              onClose={() => setEnergyPvModalOpen(false)}
              nasState={state}
              connectionMode={connectionMode === 'live-host' ? 'live-host' : 'demo'}
              adminToken={adminToken}
              onNotify={onNotify}
            />
          )}

          {fleetMeshModalOpen && (
            <FleetMeshRolloutModal
              open={fleetMeshModalOpen}
              onClose={() => setFleetMeshModalOpen(false)}
              nasState={state}
              connectionMode={connectionMode === 'live-host' ? 'live-host' : 'demo'}
              adminToken={adminToken}
              onNotify={onNotify}
            />
          )}

          {hwNvmeZfsModalOpen && (
            <HwNvmeZfsDiagnosticsModal
              open={hwNvmeZfsModalOpen}
              onClose={() => setHwNvmeZfsModalOpen(false)}
              nasState={state}
              connectionMode={connectionMode === 'live-host' ? 'live-host' : 'demo'}
              adminToken={adminToken}
              onNotify={onNotify}
            />
          )}

          {localSearchModalOpen && (
            <LocalFulltextSearchModal
              open={localSearchModalOpen}
              onClose={() => setLocalSearchModalOpen(false)}
              nasState={state}
              connectionMode={connectionMode === 'live-host' ? 'live-host' : 'demo'}
              adminToken={adminToken}
              onNotify={onNotify}
            />
          )}

          {familyQuotasModalOpen && (
            <FamilyQuotaSharesModal
              open={familyQuotasModalOpen}
              onClose={() => setFamilyQuotasModalOpen(false)}
              nasState={state}
              connectionMode={connectionMode === 'live-host' ? 'live-host' : 'demo'}
              adminToken={adminToken}
              onNotify={onNotify}
            />
          )}

          {activityTimelineModalOpen && (
            <GlobalActivityTimelineModal
              open={activityTimelineModalOpen}
              onClose={() => setActivityTimelineModalOpen(false)}
              nasState={state}
              connectionMode={connectionMode === 'live-host' ? 'live-host' : 'demo'}
              adminToken={adminToken}
              onNotify={onNotify}
            />
          )}

          {capacityRaidModalOpen && (
            <CapacityRaidPlannerModal
              open={capacityRaidModalOpen}
              onClose={() => setCapacityRaidModalOpen(false)}
              nasState={state}
              connectionMode={connectionMode === 'live-host' ? 'live-host' : 'demo'}
              adminToken={adminToken}
              onNotify={onNotify}
            />
          )}

          {gpuPassthroughModalOpen && (
            <GpuPassthroughStudioModal
              open={gpuPassthroughModalOpen}
              onClose={() => setGpuPassthroughModalOpen(false)}
              nasState={state}
              connectionMode={connectionMode === 'live-host' ? 'live-host' : 'demo'}
              adminToken={adminToken}
              onNotify={onNotify}
            />
          )}

          {composeProxyModalOpen && (
            <ComposeProxyTlsModal
              open={composeProxyModalOpen}
              onClose={() => setComposeProxyModalOpen(false)}
              nasState={state}
              connectionMode={connectionMode === 'live-host' ? 'live-host' : 'demo'}
              adminToken={adminToken}
              onNotify={onNotify}
            />
          )}

          {dualNasFailoverModalOpen && (
            <DualNasFailoverModal
              open={dualNasFailoverModalOpen}
              onClose={() => setDualNasFailoverModalOpen(false)}
              nasState={state}
              connectionMode={connectionMode === 'live-host' ? 'live-host' : 'demo'}
              adminToken={adminToken}
              onNotify={onNotify}
            />
          )}

          {webhookRouterModalOpen && (
            <WebhookNotifyRouterModal
              open={webhookRouterModalOpen}
              onClose={() => setWebhookRouterModalOpen(false)}
              nasState={state}
              connectionMode={connectionMode === 'live-host' ? 'live-host' : 'demo'}
              adminToken={adminToken}
              onNotify={onNotify}
            />
          )}

          {securityHardeningModalOpen && (
            <SecurityHardeningGuardModal
              open={securityHardeningModalOpen}
              onClose={() => setSecurityHardeningModalOpen(false)}
              nasState={state}
              connectionMode={connectionMode === 'live-host' ? 'live-host' : 'demo'}
              adminToken={adminToken}
              onNotify={onNotify}
            />
          )}

          {airGapVaultModalOpen && (
            <AirGapBackupVaultModal
              open={airGapVaultModalOpen}
              onClose={() => setAirGapVaultModalOpen(false)}
              nasState={state}
              connectionMode={connectionMode === 'live-host' ? 'live-host' : 'demo'}
              adminToken={adminToken}
              onNotify={onNotify}
            />
          )}

          {diskMigrationModalOpen && (
            <DiskMigrationWizardModal
              open={diskMigrationModalOpen}
              onClose={() => setDiskMigrationModalOpen(false)}
              nasState={state}
              connectionMode={connectionMode === 'live-host' ? 'live-host' : 'demo'}
              adminToken={adminToken}
              onNotify={onNotify}
            />
          )}

          {livePerfModalOpen && (
            <LivePerfBottleneckModal
              open={livePerfModalOpen}
              onClose={() => setLivePerfModalOpen(false)}
              nasState={state}
              connectionMode={connectionMode === 'live-host' ? 'live-host' : 'demo'}
              adminToken={adminToken}
              onNotify={onNotify}
            />
          )}

          {localMediaOcrModalOpen && (
            <LocalMediaOcrPipelineModal
              open={localMediaOcrModalOpen}
              onClose={() => setLocalMediaOcrModalOpen(false)}
              nasState={state}
              connectionMode={connectionMode === 'live-host' ? 'live-host' : 'demo'}
              adminToken={adminToken}
              onNotify={onNotify}
            />
          )}

          {zfsTpmKeyEscrowModalOpen && (
            <ZfsTpmKeyEscrowModal
              open={zfsTpmKeyEscrowModalOpen}
              onClose={() => setZfsTpmKeyEscrowModalOpen(false)}
              nasState={state}
              connectionMode={connectionMode}
              adminToken={adminToken}
              onNotify={onNotify}
            />
          )}

          {clientBackupHubModalOpen && (
            <ClientBackupHubModal
              open={clientBackupHubModalOpen}
              onClose={() => setClientBackupHubModalOpen(false)}
              nasState={state}
              connectionMode={connectionMode}
              adminToken={adminToken}
              onNotify={onNotify}
            />
          )}

          {lanDnsAdblockModalOpen && (
            <LanDnsAdblockModal
              open={lanDnsAdblockModalOpen}
              onClose={() => setLanDnsAdblockModalOpen(false)}
              nasState={state}
              connectionMode={connectionMode}
              adminToken={adminToken}
              onNotify={onNotify}
            />
          )}

          {localRegistryMirrorModalOpen && (
            <LocalRegistryMirrorModal
              open={localRegistryMirrorModalOpen}
              onClose={() => setLocalRegistryMirrorModalOpen(false)}
              nasState={state}
              connectionMode={connectionMode}
              adminToken={adminToken}
              onNotify={onNotify}
            />
          )}

          {kvmCloudInitSandboxModalOpen && (
            <KvmCloudInitSandboxModal
              open={kvmCloudInitSandboxModalOpen}
              onClose={() => setKvmCloudInitSandboxModalOpen(false)}
              nasState={state}
              connectionMode={connectionMode}
              adminToken={adminToken}
              onNotify={onNotify}
            />
          )}

          {pxeBaremetalModalOpen && (
            <PxeBaremetalBurninModal
              open={pxeBaremetalModalOpen}
              onClose={() => setPxeBaremetalModalOpen(false)}
              nasState={state}
              connectionMode={connectionMode}
              adminToken={adminToken}
              onNotify={onNotify}
            />
          )}

          {nvrFrigateModalOpen && (
            <NvrFrigateStudioModal
              open={nvrFrigateModalOpen}
              onClose={() => setNvrFrigateModalOpen(false)}
              nasState={state}
              connectionMode={connectionMode}
              adminToken={adminToken}
              onNotify={onNotify}
            />
          )}

          {smarthomeGatewayModalOpen && (
            <SmarthomeGatewayModal
              open={smarthomeGatewayModalOpen}
              onClose={() => setSmarthomeGatewayModalOpen(false)}
              nasState={state}
              connectionMode={connectionMode}
              adminToken={adminToken}
              onNotify={onNotify}
            />
          )}

          {edgeAiConsoleModalOpen && (
            <EdgeAiConsoleModal
              open={edgeAiConsoleModalOpen}
              onClose={() => setEdgeAiConsoleModalOpen(false)}
              nasState={state}
              connectionMode={connectionMode}
              adminToken={adminToken}
              onNotify={onNotify}
            />
          )}
        </Suspense>

        <DesktopShortcutHudModal
          open={shortcutHudOpen}
          onClose={() => setShortcutHudOpen(false)}
          workspaceState={workspaceTilingState}
          onSelectWorkspace={handleSelectVirtualWorkspace}
          onSelectTilingPreset={handleApplyWindowTilingPreset}
          onRunShortcut={handleRunDesktopShortcut}
        />

        {/* =============================================================== */}
        {/* DSM USER / OPTIONS MENU POPOVER                                 */}
        {/* =============================================================== */}
        {userMenuOpen && (
          <div
            onClick={(e) => e.stopPropagation()}
            className={`absolute top-2 right-3 z-50 w-64 border rounded-2xl p-2 text-xs ${uiGlass.popover}`}
          >
            <div className="px-3 py-2.5 border-b border-slate-100 dark:border-white/[0.08]">
              <div className="font-semibold text-slate-900 dark:text-white">Administrator</div>
              <div className="font-mono text-[11px] text-slate-500 truncate">
                root@{state.hostname}
              </div>
            </div>
            <div className="pt-1 space-y-0.5">
              <button
                type="button"
                onClick={() => launchApp('identity')}
                className="w-full px-3 py-2 text-left rounded-lg hover:bg-slate-100 dark:hover:bg-white/[0.07] text-slate-700 dark:text-slate-200"
              >
                Persönlich &amp; 2FA (TOTP/FIDO2)
              </button>
              <button
                type="button"
                onClick={() => launchApp('system')}
                className="w-full px-3 py-2 text-left rounded-lg hover:bg-slate-100 dark:hover:bg-white/[0.07] text-slate-700 dark:text-slate-200"
              >
                PQC Backup &amp; Wiederherstellung
              </button>
              <button
                type="button"
                onClick={() => launchApp('updates')}
                className="w-full px-3 py-2 text-left rounded-lg hover:bg-slate-100 dark:hover:bg-white/[0.07] text-slate-700 dark:text-slate-200"
              >
                Pacman System-Updates (pacman -Syu)
              </button>
              {!isLiveHost && (
                <button
                  type="button"
                  onClick={() => launchApp('isobuilder')}
                  className="w-full px-3 py-2 text-left rounded-lg hover:bg-slate-100 dark:hover:bg-white/[0.07] text-slate-700 dark:text-slate-200"
                >
                  Arch Install ISO erstellen
                </button>
              )}
              {onTogglePrivateCloudMode && (
                <button
                  type="button"
                  onClick={() => {
                    setUserMenuOpen(false);
                    onTogglePrivateCloudMode();
                  }}
                  className="w-full px-3 py-2 text-left rounded-lg hover:bg-slate-100 dark:hover:bg-white/[0.07] text-slate-700 dark:text-slate-200 flex items-center justify-between gap-2"
                >
                  <span>Privat-Cloud (Familie / Team)</span>
                  <span className="font-mono text-[10px] text-[#0067C0] dark:text-[#4CC2FF]">
                    {privateCloudMode ? 'Aktiv' : 'Wechseln'}
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setUserMenuOpen(false);
                  setInboxModalOpen(true);
                }}
                className="w-full px-3 py-2 text-left rounded-lg hover:bg-slate-100 dark:hover:bg-white/[0.07] text-slate-700 dark:text-slate-200 flex items-center justify-between gap-2"
              >
                <span>Vorfall-Postfach &amp; Alarme</span>
                {inboxUnreadCount > 0 && (
                  <span className="font-mono text-[10px] text-amber-600 dark:text-amber-400">
                    {inboxUnreadCount} offen
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  setUserMenuOpen(false);
                  setPassportModalOpen(true);
                }}
                className="w-full px-3 py-2 text-left rounded-lg hover:bg-slate-100 dark:hover:bg-white/[0.07] text-slate-700 dark:text-slate-200 flex items-center justify-between gap-2"
              >
                <span>System-Übergabe-Pass (HTML)</span>
                <span className="font-mono text-[10px] text-[#0067C0] dark:text-[#4CC2FF]">
                  v3.7.0
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setUserMenuOpen(false);
                  setRunbookModalOpen(true);
                }}
                className="w-full px-3 py-2 text-left rounded-lg hover:bg-slate-100 dark:hover:bg-white/[0.07] text-slate-700 dark:text-slate-200 flex items-center justify-between gap-2"
              >
                <span>Notfall- &amp; Störungs-Runbooks</span>
                <span className="font-mono text-[10px] text-[#0067C0] dark:text-[#4CC2FF]">
                  v3.8.0
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setUserMenuOpen(false);
                  setPreflightModalOpen(true);
                }}
                className="w-full px-3 py-2 text-left rounded-lg hover:bg-slate-100 dark:hover:bg-white/[0.07] text-slate-700 dark:text-slate-200 flex items-center justify-between gap-2"
              >
                <span>Wartungs-Pre-Flight-Gate</span>
                <span className="font-mono text-[10px] text-[#0067C0] dark:text-[#4CC2FF]">
                  v3.9.0
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setUserMenuOpen(false);
                  setComplianceModalOpen(true);
                }}
                className="w-full px-3 py-2 text-left rounded-lg hover:bg-slate-100 dark:hover:bg-white/[0.07] text-slate-700 dark:text-slate-200 flex items-center justify-between gap-2"
              >
                <span>Compliance- &amp; Drift-Auditor</span>
                <span className="font-mono text-[10px] text-[#0067C0] dark:text-[#4CC2FF]">
                  v3.10.0
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setUserMenuOpen(false);
                  setDrSimulatorOpen(true);
                }}
                className="w-full px-3 py-2 text-left rounded-lg hover:bg-slate-100 dark:hover:bg-white/[0.07] text-slate-700 dark:text-slate-200 flex items-center justify-between gap-2"
              >
                <span>DR- &amp; Bare-Metal-Simulator</span>
                <span className="font-mono text-[10px] text-[#0067C0] dark:text-[#4CC2FF]">
                  v3.11.0
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setUserMenuOpen(false);
                  setConfigDiffModalOpen(true);
                }}
                className="w-full px-3 py-2 text-left rounded-lg hover:bg-slate-100 dark:hover:bg-white/[0.07] text-slate-700 dark:text-slate-200 flex items-center justify-between gap-2"
              >
                <span>/etc/arctisos Diff &amp; Rollback</span>
                <span className="font-mono text-[10px] text-[#0067C0] dark:text-[#4CC2FF]">
                  v3.11.0
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setUserMenuOpen(false);
                  setFleetComplianceModalOpen(true);
                }}
                className="w-full px-3 py-2 text-left rounded-lg hover:bg-slate-100 dark:hover:bg-white/[0.07] text-slate-700 dark:text-slate-200 flex items-center justify-between gap-2"
              >
                <span>Flotten-Compliance- &amp; Patch-Drift</span>
                <span className="font-mono text-[10px] text-[#0067C0] dark:text-[#4CC2FF]">
                  v3.11.0
                </span>
              </button>
              {onOpenFirstRun && (
                <button
                  type="button"
                  onClick={() => {
                    setUserMenuOpen(false);
                    onOpenFirstRun();
                  }}
                  className="w-full px-3 py-2 text-left rounded-lg hover:bg-slate-100 dark:hover:bg-white/[0.07] text-slate-700 dark:text-slate-200 flex items-center justify-between gap-2"
                >
                  <span>Ersteinrichtung (First-Run)</span>
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                </button>
              )}
              <div className="notranslate px-3 py-2 border-y border-slate-100 dark:border-white/[0.08] my-1 space-y-1.5">
                <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-slate-500">
                  <span>Sprache / Language</span>
                  <button
                    type="button"
                    onClick={() => {
                      setUserMenuOpen(false);
                      setLangMenuOpen(true);
                    }}
                    className="text-[#0067C0] dark:text-[#4CC2FF] hover:underline normal-case font-sans"
                  >
                    Alle ({allArchLanguages.length})
                  </button>
                </div>
                <div className="grid grid-cols-4 gap-1">
                  {(['de', 'en', 'fr', 'es'] as AppLanguage[]).map((code) => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => setLang(code)}
                      className={`py-1 rounded-md font-mono text-[11px] font-semibold transition-colors ${
                        lang === code
                          ? 'bg-[#0067C0] dark:bg-[#0078D4] text-white'
                          : 'bg-slate-100 dark:bg-white/[0.06] text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-white/[0.12]'
                      }`}
                    >
                      {getLanguageMeta(code).code}
                    </button>
                  ))}
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400 leading-tight">
                  Nur DE &amp; EN sind manuell verifiziert (nicht automatisch übersetzt).
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setUserMenuOpen(false);
                  openAboutDialog('history');
                }}
                className="w-full px-3 py-2 text-left rounded-lg hover:bg-slate-100 dark:hover:bg-white/[0.07] text-slate-700 dark:text-slate-200 flex items-center justify-between gap-2"
              >
                <span>Über ArctisOS</span>
                <span className="font-mono text-[11px] text-[#0077e6] dark:text-[#4CC2FF] tabular-nums">
                  v{ARCTIS_CURRENT_VERSION} · {ARCTIS_TOTAL_FEATURES}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setUserMenuOpen(false);
                  openAboutDialog('licenses');
                }}
                className="w-full px-3 py-2 text-left rounded-lg hover:bg-slate-100 dark:hover:bg-white/[0.07] text-slate-700 dark:text-slate-200"
              >
                Third-Party License Notes
              </button>
              <div className="px-3 py-2 border-t border-slate-100 dark:border-white/[0.08] my-1 space-y-1.5">
                <div className="text-[10px] font-mono uppercase tracking-wider text-slate-500">
                  Ansicht &amp; Dichte
                </div>
                <div className="grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    onClick={() => setViewRole('admin')}
                    className={`py-1 rounded-md text-[11px] font-medium transition-colors ${
                      viewRole === 'admin'
                        ? 'bg-[#0067C0] dark:bg-[#0078D4] text-white'
                        : 'bg-slate-100 dark:bg-white/[0.06] text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    Admin-Ansicht
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewRole('standard')}
                    className={`py-1 rounded-md text-[11px] font-medium transition-colors ${
                      viewRole === 'standard'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-100 dark:bg-white/[0.06] text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    Standard-Nutzer
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setCompactMode((v) => !v)}
                  className="w-full px-2.5 py-1.5 rounded-md bg-slate-100 dark:bg-white/[0.06] hover:bg-slate-200 dark:hover:bg-white/[0.1] text-left text-[11px] text-slate-700 dark:text-slate-200 flex items-center justify-between"
                >
                  <span>Kompakter Pro-Modus</span>
                  <span className="font-mono text-[10px] font-semibold text-[#0077e6] dark:text-[#4CC2FF]">
                    {compactMode ? 'AN' : 'AUS'}
                  </span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  setWorkspaceModalOpen(true);
                  setUserMenuOpen(false);
                }}
                className="w-full px-3 py-2 text-left rounded-lg hover:bg-slate-100 dark:hover:bg-white/[0.07] text-slate-700 dark:text-slate-200 flex items-center justify-between"
              >
                <span>Arbeitsbereiche &amp; Module</span>
                <span className="font-mono text-[10px] text-[#0077e6] dark:text-[#4CC2FF]">
                  {activeWorkspaceSpec.shortLabel}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onToggleDarkMode();
                  setUserMenuOpen(false);
                }}
                className="w-full px-3 py-2 text-left rounded-lg hover:bg-slate-100 dark:hover:bg-white/[0.07] text-slate-700 dark:text-slate-200"
              >
                Design: {darkMode ? 'Zu DSM Hell wechseln' : 'Zu True OLED wechseln'}
              </button>
            </div>
          </div>
        )}
      </div>

      <WorkspaceManagerModal
        open={workspaceModalOpen}
        onClose={() => setWorkspaceModalOpen(false)}
        allPermittedApps={permittedApps.map((a) => ({
          id: a.id,
          label: a.label,
          shortLabel: a.shortLabel,
          group: a.group,
        }))}
        workspaceProfile={workspaceProfile}
        onChangeWorkspaceProfile={handleChangeWorkspaceProfile}
        hiddenSections={hiddenSections}
        onToggleHiddenSection={handleToggleHiddenSection}
        onApplyHiddenSections={handleApplyHiddenSections}
        onResetHiddenSections={handleResetHiddenSections}
        pinnedFavorites={pinnedFavorites}
        onToggleFavorite={(id) => toggleFavorite(id)}
        recentSections={recentSections}
        onJumpToSection={(id) => launchApp(id)}
        connectionMode={connectionMode}
        adminToken={adminToken}
      />

      <ReleaseHistoryModal
        open={releaseModalOpen}
        initialTab={aboutModalTab}
        onClose={() => setReleaseModalOpen(false)}
      />

      {/* Mobile & Tablet Portrait Primary Bottom Tab Bar (< 768px, <= 15% total sticky height, >= 44px touch targets) */}
      <nav
        aria-label="Mobile Hauptnavigation"
        className={`md:hidden fixed bottom-0 inset-x-0 z-40 h-14 border-t grid grid-cols-5 items-stretch px-1 select-none ${uiGlass.bar}`}
      >
        {(
          [
            { id: 'dashboard' as NavSectionId, label: 'Übersicht', icon: Activity },
            { id: 'storage' as NavSectionId, label: 'Speicher', icon: HardDrive },
            { id: 'files' as NavSectionId, label: 'Dateien', icon: FolderOpen },
          ] as const
        ).map((tabItem) => {
          const Icon = tabItem.icon;
          const isPermitted = permittedApps.some((a) => a.id === tabItem.id);
          const targetId: NavSectionId = isPermitted ? tabItem.id : 'dashboard';
          const isActive = windowState !== 'desktop' && activeSection === targetId && !mobileSheetOpen;
          return (
            <button
              key={tabItem.id}
              type="button"
              onClick={() => {
                setMobileSheetOpen(false);
                launchApp(targetId);
              }}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10.5px] font-medium transition-colors ${
                isActive
                  ? 'text-[#0067C0] dark:text-[#4CC2FF] font-semibold'
                  : 'text-slate-500 dark:text-slate-400 active:text-slate-900 dark:active:text-white'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="truncate max-w-[64px]">{tabItem.label}</span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => {
            setMobileSheetOpen(false);
            window.dispatchEvent(new CustomEvent('arctis:open-jobs'));
          }}
          className={`min-h-[44px] relative flex flex-col items-center justify-center gap-0.5 text-[10.5px] font-medium transition-colors ${
            runningJobsCount > 0
              ? 'text-[#0067C0] dark:text-[#4CC2FF] font-semibold'
              : 'text-slate-500 dark:text-slate-400 active:text-slate-900 dark:active:text-white'
          }`}
        >
          <span className="relative">
            <Layers className="w-5 h-5" />
            {runningJobsCount > 0 && (
              <span className="absolute -top-1 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-[#0077e6] text-white text-[9px] font-mono tabular-nums inline-flex items-center justify-center">
                {runningJobsCount}
              </span>
            )}
          </span>
          <span>Jobs</span>
        </button>

        <button
          type="button"
          onClick={() => setMobileSheetOpen((v) => !v)}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10.5px] font-medium transition-colors ${
            mobileSheetOpen
              ? 'text-[#0067C0] dark:text-[#4CC2FF] font-semibold'
              : 'text-slate-500 dark:text-slate-400 active:text-slate-900 dark:active:text-white'
          }`}
        >
          <LayoutGrid className="w-5 h-5" />
          <span>Mehr</span>
        </button>
      </nav>

      {/* Mobile PWA Action & Module Bottom-Sheet (< 768px) */}
      {mobileSheetOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex flex-col justify-end">
          <div
            className="absolute inset-0 bg-black/60 backdrop-blur-xs"
            onClick={() => setMobileSheetOpen(false)}
          />
          <div className={`relative z-10 max-h-[84vh] border-t rounded-t-3xl flex flex-col overflow-hidden ${uiGlass.popover}`}>
            <div className="pt-2.5 pb-3 px-4 border-b border-slate-100 dark:border-white/[0.08] space-y-3 shrink-0">
              <div className="w-10 h-1.5 rounded-full bg-slate-300 dark:bg-white/[0.2] mx-auto" />
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                    ArctisOS Mobil-Cockpit
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    {state.hostname}
                    {state.liveTelemetry
                      ? ` · CPU ${Math.round(state.liveTelemetry.cpuUsagePct)}% · RAM ${Math.round(state.liveTelemetry.memoryUsedPct)}%`
                      : ` · ${state.pools.length} Pools · ${state.disks.length} Disks`}
                    {` · v${ARCTIS_CURRENT_VERSION}`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileSheetOpen(false)}
                  aria-label="Menü schließen"
                  className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-white/[0.12] text-slate-600 dark:text-slate-300 shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Mobile Everyday / Expert Mode Switch */}
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-white/[0.06]">
                <button
                  type="button"
                  onClick={() => handleChangeExperienceMode('daily')}
                  className={`min-h-[40px] rounded-lg text-xs font-semibold transition-colors ${
                    experienceMode === 'daily'
                      ? 'bg-white dark:bg-[#171717] text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Alltags-Modus
                </button>
                <button
                  type="button"
                  onClick={() => handleChangeExperienceMode('expert')}
                  className={`min-h-[40px] rounded-lg text-xs font-semibold transition-colors ${
                    experienceMode === 'expert'
                      ? 'bg-white dark:bg-[#171717] text-[#0067C0] dark:text-[#4CC2FF] shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Experte (189 Module)
                </button>
              </div>

              {/* Mobile Quick-Controls Row */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setMobileSheetOpen(false);
                    void triggerQuickHostJob('pacman_check', 'Update-Prüfung');
                  }}
                  className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-white/12 bg-slate-50 dark:bg-white/[0.04] text-xs font-medium text-slate-800 dark:text-slate-200 inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  <Zap className="w-3.5 h-3.5 text-[#0077e6] dark:text-[#4CC2FF]" />
                  Update-Check
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileSheetOpen(false);
                    void triggerQuickHostJob('preflight_scan', 'Pre-Flight-Diagnose');
                  }}
                  className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-white/12 bg-slate-50 dark:bg-white/[0.04] text-xs font-medium text-slate-800 dark:text-slate-200 inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                  Pre-Flight
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileSheetOpen(false);
                    setSearchOpen(true);
                  }}
                  className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-white/12 bg-slate-50 dark:bg-white/[0.04] text-xs font-medium text-slate-800 dark:text-slate-200 inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  <Search className="w-3.5 h-3.5 text-slate-500" />
                  Schnellsuche
                </button>
                {onOpenMobileConsole && (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileSheetOpen(false);
                      onOpenMobileConsole();
                    }}
                    className="min-h-[44px] px-3 rounded-xl border border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                  >
                    <Smartphone className="w-4 h-4" />
                    Notfallkonsole
                  </button>
                )}
              </div>

              <div className="flex items-center justify-between gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                  <input
                    type="text"
                    value={mobileSheetQuery}
                    onChange={(e) => setMobileSheetQuery(e.target.value)}
                    placeholder="Modul suchen (z. B. ZFS, Systemd, Backup)..."
                    className="w-full min-h-[44px] pl-9 pr-3 py-2 text-xs rounded-xl bg-slate-100 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.12] text-slate-900 dark:text-white placeholder:text-slate-400"
                  />
                </div>
                <PWAInstallButton compact />
              </div>
            </div>

            <div className="overflow-y-auto p-4 pb-8 space-y-4">
              {GROUP_ORDER.map((groupName) => {
                const q = mobileSheetQuery.trim().toLowerCase();
                const sourceApps = q || experienceMode === 'expert' ? permittedApps : visibleApps;
                const items = sourceApps.filter(
                  (a) =>
                    a.group === groupName &&
                    (!q ||
                      a.label.toLowerCase().includes(q) ||
                      a.shortLabel.toLowerCase().includes(q) ||
                      a.keywords.toLowerCase().includes(q))
                );
                if (items.length === 0) return null;
                return (
                  <div key={groupName} className="space-y-2">
                    <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 px-1">
                      {groupName}
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {items.map((item) => {
                        const Icon = item.icon;
                        const active = activeSection === item.id && windowState !== 'desktop';
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              setMobileSheetOpen(false);
                              setMobileSheetQuery('');
                              launchApp(item.id);
                            }}
                            className={`min-h-[48px] flex items-center gap-2.5 px-3 py-2.5 rounded-xl border text-left transition-colors ${
                              active
                                ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/10 dark:bg-[#4CC2FF]/15 text-[#0067C0] dark:text-[#4CC2FF] font-semibold'
                                : 'border-slate-200 dark:border-white/[0.09] bg-slate-50/70 dark:bg-[#111111] text-slate-800 dark:text-slate-200'
                            }`}
                          >
                            <span
                              className={`w-7 h-7 rounded-full inline-flex items-center justify-center shrink-0 ${
                                active ? chromeIconBadgeActive : chromeIconBadge
                              }`}
                            >
                              <Icon className="w-3.5 h-3.5" />
                            </span>
                            <span className="text-xs truncate">{item.shortLabel}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
