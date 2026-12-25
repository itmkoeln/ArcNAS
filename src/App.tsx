import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, X } from 'lucide-react';
import { ViewErrorBoundary } from './components/ViewErrorBoundary';
import { INITIAL_NAS_STATE } from './data/initialNasState';
import { ARCTIS_CURRENT_VERSION, ARCTIS_RELEASE_HISTORY_ASC } from './data/releaseHistory';
import {
  AclEntry,
  AfpConfig,
  AppStoreConfig,
  AuditLogConfig,
  BitwardenCliConfig,
  BootEnvironment,
  CloudBackupJob,
  DirectoryServicesConfig,
  DlnaConfig,
  DockerContainer,
  DockerImage,
  DockerNetwork,
  DockerStack,
  DockerVolume,
  ForeignImportJob,
  ForeignMountDevice,
  HypervisorPlatform,
  IntrusionPreventionConfig,
  IommuConfig,
  IommuGroup,
  IpmiConfig,
  IscsiTarget,
  IsoBuilderConfig,
  K3sClusterConfig,
  KvmVirtualMachine,
  LetsEncryptConfig,
  LmSensorsConfig,
  LxdeContainer,
  MaintenanceCalendarConfig,
  MdRaidArray,
  MergerFsPool,
  NasState,
  NasUser,
  NavSectionId,
  NetworkBond,
  NetworkVlan,
  NfsExport,
  NfsGlobalConfig,
  NvmeAlertingConfig,
  OpenVpnClientProfile,
  PowerManagementConfig,
  PowerScheduleConfig,
  PqcSecurityConfig,
  PushNotificationsConfig,
  PxeServerConfig,
  RansomwareGuardConfig,
  RestoreDrillConfig,
  RsyncJob,
  S3ObjectStorageConfig,
  SftpsConfig,
  ShareAclEntry,
  SmbMultichannelConfig,
  SmbShare,
  SnapRaidConfig,
  SnapshotSchedule,
  SnmpConfig,
  StoragePool,
  StorageSnapshot,
  SyncthingConfig,
  TailscaleClientConfig,
  TimeMachineConfig,
  TwoFactorConfig,
  UpsNutConfig,
  UsbCopyConfig,
  VeraCryptContainer,
  WebDavConfig,
  WireGuardClientProfile,
  WireGuardConfig,
  WormSnapshotLock,
  ZfsEncryptedDataset,
  ZfsReplicationJob,
  ZfsSpecialVdev,
} from './types/nas';
import { Layout } from './components/Layout';
import { DashboardView } from './components/views/DashboardView';
import { OfflineIndicator } from './components/PWAInstallButton';
import { LiveHostAdminModal } from './components/LiveHostAdminModal';
import { GlobalLiveConsoleDrawer } from './components/GlobalLiveConsoleDrawer';

// v2.77.0 Code-Splitting: Secondary views & Mobile Emergency Console load on demand
const HardwareSensorsView = lazy(() =>
  import('./components/views/HardwareSensorsView').then((m) => ({ default: m.HardwareSensorsView }))
);
const GrafanaExplorerView = lazy(() =>
  import('./components/views/GrafanaExplorerView').then((m) => ({ default: m.GrafanaExplorerView }))
);
const StoragePoolsView = lazy(() =>
  import('./components/views/StoragePoolsView').then((m) => ({ default: m.StoragePoolsView }))
);
const SmartCtlView = lazy(() =>
  import('./components/views/SmartCtlView').then((m) => ({ default: m.SmartCtlView }))
);
const SnapshotsView = lazy(() =>
  import('./components/views/SnapshotsView').then((m) => ({ default: m.SnapshotsView }))
);
const FileManagerView = lazy(() =>
  import('./components/views/FileManagerView').then((m) => ({ default: m.FileManagerView }))
);
const SharesView = lazy(() =>
  import('./components/views/SharesView').then((m) => ({ default: m.SharesView }))
);
const PxeServerView = lazy(() =>
  import('./components/views/PxeServerView').then((m) => ({ default: m.PxeServerView }))
);
const CloudBackupView = lazy(() =>
  import('./components/views/CloudBackupView').then((m) => ({ default: m.CloudBackupView }))
);
const NetworkVpnView = lazy(() =>
  import('./components/views/NetworkVpnView').then((m) => ({ default: m.NetworkVpnView }))
);
const DockerView = lazy(() =>
  import('./components/views/DockerView').then((m) => ({ default: m.DockerView }))
);
const VirtualizationView = lazy(() =>
  import('./components/views/VirtualizationView').then((m) => ({ default: m.VirtualizationView }))
);
const SecurityDefenseView = lazy(() =>
  import('./components/views/SecurityDefenseView').then((m) => ({ default: m.SecurityDefenseView }))
);
const OperationsView = lazy(() =>
  import('./components/views/OperationsView').then((m) => ({ default: m.OperationsView }))
);
const IdentityAccessView = lazy(() =>
  import('./components/views/IdentityAccessView').then((m) => ({ default: m.IdentityAccessView }))
);
const IsoBuilderView = lazy(() =>
  import('./components/views/IsoBuilderView').then((m) => ({ default: m.IsoBuilderView }))
);
const PacmanUpdatesView = lazy(() =>
  import('./components/views/PacmanUpdatesView').then((m) => ({ default: m.PacmanUpdatesView }))
);
const SystemExportView = lazy(() =>
  import('./components/views/SystemExportView').then((m) => ({ default: m.SystemExportView }))
);
const WebTerminalView = lazy(() =>
  import('./components/views/WebTerminalView').then((m) => ({ default: m.WebTerminalView }))
);
const MobileEmergencyView = lazy(() =>
  import('./components/views/MobileEmergencyView').then((m) => ({ default: m.MobileEmergencyView }))
);
const PrivateCloudPortalPanel = lazy(() =>
  import('./components/views/PrivateCloudPortalPanel').then((m) => ({
    default: m.PrivateCloudPortalPanel,
  }))
);
import { FirstRunApplyResult, FirstRunWizard } from './components/FirstRunWizard';
import {
  GuidedWorkflowId,
  GuidedWorkflowWizardModal,
} from './components/GuidedWorkflowWizardModal';
import { checkBackupRestoreCompatibility } from './utils/backupVersionGuard';
import {
  applyLiveInventoryToState,
  executeHostAction,
  fetchAuthStatus,
  fetchFirstRunStatus,
  LiveAuthStatus,
  LiveConnectionMode,
  LiveFirstRunStatus,
  LiveHostInventory,
  probeLiveHost,
  subscribeSystemTelemetryStream,
} from './utils/liveHostClient';

const STORAGE_KEY = 'arctisos_nas_state_v1';
const THEME_KEY = 'arctisos_nas_theme';
const FIRST_RUN_PREVIEW_KEY = 'arctisos_first_run_done_v1';
const PRIVATE_CLOUD_KEY = 'arctis_private_cloud_mode';

function mergeWithDefaults(parsed: Partial<NasState>): NasState {
  const mergedDisks = (parsed.disks ?? INITIAL_NAS_STATE.disks).map((disk) => {
    const defaultDisk = INITIAL_NAS_STATE.disks.find((d) => d.id === disk.id);
    if (disk.nvmeLog && defaultDisk?.nvmeLog) {
      return {
        ...disk,
        nvmeLog: {
          ...defaultDisk.nvmeLog,
          ...disk.nvmeLog,
        },
      };
    }
    return disk;
  });

  return {
    ...INITIAL_NAS_STATE,
    ...parsed,
    disks: mergedDisks,
    zfsSpecialVdevs: parsed.zfsSpecialVdevs ?? INITIAL_NAS_STATE.zfsSpecialVdevs,
    mdRaidArrays: parsed.mdRaidArrays ?? INITIAL_NAS_STATE.mdRaidArrays,
    mergerFsPools: parsed.mergerFsPools ?? INITIAL_NAS_STATE.mergerFsPools,
    snapRaid: parsed.snapRaid ?? INITIAL_NAS_STATE.snapRaid,
    iscsiTargets: parsed.iscsiTargets ?? INITIAL_NAS_STATE.iscsiTargets,
    zfsEncryptedDatasets: parsed.zfsEncryptedDatasets ?? INITIAL_NAS_STATE.zfsEncryptedDatasets,
    bitwardenCli: parsed.bitwardenCli
      ? { ...INITIAL_NAS_STATE.bitwardenCli, ...parsed.bitwardenCli }
      : INITIAL_NAS_STATE.bitwardenCli,
    veraCryptContainers: parsed.veraCryptContainers ?? INITIAL_NAS_STATE.veraCryptContainers,
    foreignMounts: parsed.foreignMounts ?? INITIAL_NAS_STATE.foreignMounts,
    foreignImportJobs: parsed.foreignImportJobs ?? INITIAL_NAS_STATE.foreignImportJobs,
    bootEnvironments: parsed.bootEnvironments ?? INITIAL_NAS_STATE.bootEnvironments,
    wormLocks: parsed.wormLocks ?? INITIAL_NAS_STATE.wormLocks,
    ransomwareGuard: parsed.ransomwareGuard ?? INITIAL_NAS_STATE.ransomwareGuard,
    nfsGlobal: parsed.nfsGlobal ?? INITIAL_NAS_STATE.nfsGlobal,
    nfsExports: parsed.nfsExports ?? INITIAL_NAS_STATE.nfsExports,
    s3Storage: parsed.s3Storage ?? INITIAL_NAS_STATE.s3Storage,
    webDav: parsed.webDav ?? INITIAL_NAS_STATE.webDav,
    timeMachine: parsed.timeMachine ?? INITIAL_NAS_STATE.timeMachine,
    afp: parsed.afp ?? INITIAL_NAS_STATE.afp,
    dlna: parsed.dlna ?? INITIAL_NAS_STATE.dlna,
    pxe: parsed.pxe ?? INITIAL_NAS_STATE.pxe,
    restoreDrills: parsed.restoreDrills ?? INITIAL_NAS_STATE.restoreDrills,
    powerManagement: parsed.powerManagement ?? INITIAL_NAS_STATE.powerManagement,
    zfsReplications: parsed.zfsReplications ?? INITIAL_NAS_STATE.zfsReplications,
    rsyncJobs: parsed.rsyncJobs ?? INITIAL_NAS_STATE.rsyncJobs,
    syncthing: parsed.syncthing ?? INITIAL_NAS_STATE.syncthing,
    networkBonds: parsed.networkBonds ?? INITIAL_NAS_STATE.networkBonds,
    networkVlans: parsed.networkVlans ?? INITIAL_NAS_STATE.networkVlans,
    wireguardClients: parsed.wireguardClients ?? INITIAL_NAS_STATE.wireguardClients,
    tailscale: parsed.tailscale ?? INITIAL_NAS_STATE.tailscale,
    openVpnClients: parsed.openVpnClients ?? INITIAL_NAS_STATE.openVpnClients,
    dockerStacks: parsed.dockerStacks ?? INITIAL_NAS_STATE.dockerStacks,
    dockerImages: parsed.dockerImages ?? INITIAL_NAS_STATE.dockerImages,
    dockerVolumes: parsed.dockerVolumes ?? INITIAL_NAS_STATE.dockerVolumes,
    dockerNetworks: parsed.dockerNetworks ?? INITIAL_NAS_STATE.dockerNetworks,
    k3s: parsed.k3s
      ? { ...INITIAL_NAS_STATE.k3s, ...parsed.k3s }
      : INITIAL_NAS_STATE.k3s,
    lxdeContainers: parsed.lxdeContainers ?? INITIAL_NAS_STATE.lxdeContainers,
    kvmVms: parsed.kvmVms ?? INITIAL_NAS_STATE.kvmVms,
    iommuConfig: parsed.iommuConfig ?? INITIAL_NAS_STATE.iommuConfig,
    iommuGroups: parsed.iommuGroups ?? INITIAL_NAS_STATE.iommuGroups,
    lmSensors: parsed.lmSensors ?? INITIAL_NAS_STATE.lmSensors,
    nvmeAlerting: parsed.nvmeAlerting
      ? {
          ...INITIAL_NAS_STATE.nvmeAlerting,
          ...parsed.nvmeAlerting,
          emailPolicy: parsed.nvmeAlerting.emailPolicy
            ? {
                ...INITIAL_NAS_STATE.nvmeAlerting.emailPolicy!,
                ...parsed.nvmeAlerting.emailPolicy,
                triggers: {
                  ...INITIAL_NAS_STATE.nvmeAlerting.emailPolicy!.triggers,
                  ...parsed.nvmeAlerting.emailPolicy.triggers,
                },
              }
            : INITIAL_NAS_STATE.nvmeAlerting.emailPolicy,
          emailDispatchLog:
            parsed.nvmeAlerting.emailDispatchLog ?? INITIAL_NAS_STATE.nvmeAlerting.emailDispatchLog,
          rules: [
            ...parsed.nvmeAlerting.rules,
            ...INITIAL_NAS_STATE.nvmeAlerting.rules.filter(
              (defRule) => !parsed.nvmeAlerting!.rules.some((r) => r.id === defRule.id)
            ),
          ],
        }
      : INITIAL_NAS_STATE.nvmeAlerting,
    upsNut: parsed.upsNut ?? INITIAL_NAS_STATE.upsNut,
    snmp: parsed.snmp ?? INITIAL_NAS_STATE.snmp,
    ipmi: parsed.ipmi ?? INITIAL_NAS_STATE.ipmi,
    letsEncrypt: parsed.letsEncrypt ?? INITIAL_NAS_STATE.letsEncrypt,
    twoFactor: parsed.twoFactor ?? INITIAL_NAS_STATE.twoFactor,
    pqcSecurity: parsed.pqcSecurity ?? INITIAL_NAS_STATE.pqcSecurity,
    isoConfig: parsed.isoConfig
      ? {
          ...INITIAL_NAS_STATE.isoConfig,
          ...parsed.isoConfig,
          isoVersion:
            [
              '2026.12.09',
              '2.4.1',
              '2.4.2',
              ...ARCTIS_RELEASE_HISTORY_ASC.map((r) => r.version),
            ].includes(parsed.isoConfig.isoVersion)
              ? INITIAL_NAS_STATE.isoConfig.isoVersion
              : parsed.isoConfig.isoVersion,
        }
      : INITIAL_NAS_STATE.isoConfig,
  };
}

function loadInitialState(): NasState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return INITIAL_NAS_STATE;
    const parsed = JSON.parse(raw) as Partial<NasState>;
    return mergeWithDefaults(parsed);
  } catch {
    return INITIAL_NAS_STATE;
  }
}

export default function App() {
  const [state, setState] = useState<NasState>(loadInitialState);
  const [activeSection, setActiveSection] = useState<NavSectionId>('dashboard');
  const [splitSection, setSplitSection] = useState<NavSectionId | null>(null);
  const [sectionSubTab, setSectionSubTab] = useState<{ section: NavSectionId; subTab: string } | null>(null);
  const [sensorsInitialTab, setSensorsInitialTab] = useState<'live' | 'fans' | 'alerts' | 'config'>('live');
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem(THEME_KEY);
      return saved ? saved === 'dark' : true;
    } catch {
      return true;
    }
  });
  const [toast, setToast] = useState<string | null>(null);

  // Live Arch Linux Host State (in-memory Bearer token only — never stored in localStorage)
  const [connectionMode, setConnectionMode] = useState<LiveConnectionMode>('preview');
  const [liveInventory, setLiveInventory] = useState<LiveHostInventory | null>(null);
  const [authStatus, setAuthStatus] = useState<LiveAuthStatus | null>(null);
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [adminModalOpen, setAdminModalOpen] = useState(false);
  const [firstRunStatus, setFirstRunStatus] = useState<LiveFirstRunStatus | null>(null);
  const [firstRunOpen, setFirstRunOpen] = useState(false);
  const [mobileConsoleOpen, setMobileConsoleOpen] = useState(false);
  const [globalConsoleOpen, setGlobalConsoleOpen] = useState(false);
  const [sseStatus, setSseStatus] = useState<'connecting' | 'live' | 'fallback' | 'offline'>('fallback');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onShortcut = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'j') {
        e.preventDefault();
        setGlobalConsoleOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onShortcut);
    return () => window.removeEventListener('keydown', onShortcut);
  }, []);
  const [lastTelemetryAt, setLastTelemetryAt] = useState<string | null>(null);
  const [privateCloudMode, setPrivateCloudMode] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(PRIVATE_CLOUD_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [workflowWizard, setWorkflowWizard] = useState<{
    open: boolean;
    workflow: GuidedWorkflowId;
  }>({ open: false, workflow: 'safe-update' });
  const firstRunDismissedRef = useRef(false);
  const upgradeNoticeShownRef = useRef(false);

  const notify = (message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 4400);
  };

  const applyFirstRunAutoLaunch = (fr: LiveFirstRunStatus | null) => {
    if (!fr) {
      if (!firstRunDismissedRef.current) setFirstRunOpen(true);
      return;
    }
    const shouldForceFresh =
      Boolean(fr.freshInstallPending) ||
      (!fr.completed && fr.autoLaunchFirstRun !== false) ||
      !fr.authConfigured;
    if (shouldForceFresh && !firstRunDismissedRef.current) {
      setFirstRunOpen(true);
    } else if (
      fr.installMode === 'inplace-upgrade' &&
      fr.completed &&
      fr.upgradedFromVersion &&
      !upgradeNoticeShownRef.current
    ) {
      upgradeNoticeShownRef.current = true;
      notify(
        `In-Place-Upgrade abgeschlossen (v${fr.upgradedFromVersion} → v${fr.installedVersion || fr.apiVersion}) — bestehende Konfiguration & Daten-Pools wurden übernommen.`
      );
    }
  };

  const refreshLiveHost = async (fresh = false, silent = true) => {
    const res = await probeLiveHost(fresh);
    if (res.inventory || connectionMode === 'preview') {
      setConnectionMode(res.connectionMode);
    }
    if (res.inventory) {
      setLiveInventory(res.inventory);
      setState((prev) => applyLiveInventoryToState(prev, res.inventory!));
      if (res.connectionMode === 'live-host') {
        const [st, fr] = await Promise.all([fetchAuthStatus(adminToken), fetchFirstRunStatus()]);
        setAuthStatus(st);
        if (fr) {
          setFirstRunStatus(fr);
          applyFirstRunAutoLaunch(fr);
        }
      }
      if (!silent) {
        notify(
          `Live-Hardware von ${res.inventory.hostname} aktualisiert (${res.inventory.disks.length} Laufwerke, ${res.inventory.pools.length} Volumes).`
        );
      }
    } else if (!silent) {
      notify('Kein lokaler Arch Linux Host unter /api/system/inventory erreichbar (Vorschau-Modus).');
    }
  };

  useEffect(() => {
    let active = true;
    void (async () => {
      const res = await probeLiveHost(true);
      if (!active) return;
      setConnectionMode(res.connectionMode);
      if (res.inventory) {
        setLiveInventory(res.inventory);
        setState((prev) => applyLiveInventoryToState(prev, res.inventory!));
        if (res.connectionMode === 'live-host') {
          const [st, fr] = await Promise.all([fetchAuthStatus(null), fetchFirstRunStatus()]);
          if (!active) return;
          setAuthStatus(st);
          setFirstRunStatus(fr);
          applyFirstRunAutoLaunch(fr);
          return;
        }
      }
      try {
        if (window.localStorage.getItem(FIRST_RUN_PREVIEW_KEY) !== 'true') {
          setFirstRunOpen(true);
        }
      } catch {
        // Ignore storage errors
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (connectionMode === 'live-host' && activeSection === 'isobuilder') {
      setActiveSection('dashboard');
    }
    if (connectionMode === 'live-host' && splitSection === 'isobuilder') {
      setSplitSection('storage');
    }
  }, [connectionMode, activeSection, splitSection]);

  // v2.91.0 Real-Time 1s Telemetry SSE Stream (single-use ticket auth, automatic offline/fallback handling)
  useEffect(() => {
    if (connectionMode !== 'live-host' || !adminToken) {
      setSseStatus('fallback');
      return;
    }
    const unsubscribe = subscribeSystemTelemetryStream(adminToken, {
      onStateChange: (nextState) => {
        setSseStatus(nextState);
      },
      onTelemetry: (payload) => {
        const ts = payload.collectedAt || new Date().toISOString();
        setLastTelemetryAt(ts);
        setState((prev) => ({
          ...prev,
          liveTelemetry: {
            cpuUsagePct:
              typeof payload.current?.cpuUsagePct === 'number'
                ? payload.current.cpuUsagePct
                : prev.liveTelemetry?.cpuUsagePct ?? 0,
            memoryUsedPct:
              typeof payload.memoryUsedPct === 'number'
                ? payload.memoryUsedPct
                : prev.liveTelemetry?.memoryUsedPct ?? 0,
            netMbps:
              typeof payload.current?.netMbps === 'number'
                ? payload.current.netMbps
                : prev.liveTelemetry?.netMbps ?? 0,
            readMBs:
              typeof payload.current?.readMBs === 'number'
                ? payload.current.readMBs
                : prev.liveTelemetry?.readMBs ?? 0,
            writeMBs:
              typeof payload.current?.writeMBs === 'number'
                ? payload.current.writeMBs
                : prev.liveTelemetry?.writeMBs ?? 0,
            collectedAt: ts,
          },
        }));
        window.dispatchEvent(new CustomEvent('arctis:telemetry-tick', { detail: payload }));
      },
    });
    return () => {
      unsubscribe();
    };
  }, [connectionMode, adminToken]);

  useEffect(() => {
    if (connectionMode === 'preview') return;
    // When 1s SSE telemetry is live, reduce heavy full-inventory polling to 30s; fallback keeps 8s
    const intervalMs = sseStatus === 'live' ? 30000 : 8000;
    const id = window.setInterval(() => {
      void refreshLiveHost(false, true);
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [connectionMode, adminToken, sseStatus]);

  useEffect(() => {
    if (connectionMode !== 'preview') return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors
    }
  }, [state, connectionMode]);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      window.localStorage.setItem(THEME_KEY, darkMode ? 'dark' : 'light');
    } catch {
      // Ignore
    }
  }, [darkMode]);

  const runLiveAction = async (
    action: string,
    params: Record<string, unknown> = {}
  ): Promise<boolean> => {
    if (connectionMode === 'legacy-host') {
      setAdminModalOpen(true);
      notify('Bitte zuerst Live-Server v2.23 aktivieren, um echte Aktionen auszuführen.');
      return false;
    }
    if (connectionMode !== 'live-host') return false;
    try {
      const res = await executeHostAction(adminToken, action, params);
      notify(res.message);
      await refreshLiveHost(true, true);
      return true;
    } catch (err) {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        setAdminModalOpen(true);
        notify('Bitte anmelden, um Änderungen auf dem Arch-Host auszuführen.');
      } else if (err instanceof Error && err.message === 'ROOT_CONTEXT_REQUIRED') {
        setAdminModalOpen(true);
        notify('Root-Kontext (sudo -i) nicht aktiv — bitte Sitzung im Login-Dialog mit dem 2. Passwort erhöhen.');
      } else {
        notify(`Fehler: ${err instanceof Error ? err.message : 'Host-Aktion fehlgeschlagen.'}`);
      }
      return false;
    }
  };

  const handleServiceAction = async (service: string, action: 'start' | 'stop' | 'restart') => {
    await runLiveAction('service_action', { service, subAction: action });
  };

  const handleRepairK3s = async () => {
    await runLiveAction('repair_k3s', {});
  };

  // Storage Handlers
  const handleAddPool = (pool: StoragePool) => {
    if (connectionMode === 'live-host') {
      void runLiveAction('create_pool', {
        name: pool.name,
        fsType: pool.fsType,
        raidProfile: pool.topology.split(' ')[0].toLowerCase(),
        devices: pool.devices,
      });
      return;
    }
    setState((prev) => ({
      ...prev,
      pools: [pool, ...prev.pools],
      disks: prev.disks.map((d) =>
        pool.devices.includes(d.devicePath) ? { ...d, poolName: pool.name } : d
      ),
    }));
    notify(`Speicher-Pool "${pool.name}" (${pool.fsType}) erstellt und unter ${pool.mountpoint} eingebunden.`);
  };

  const handleTriggerScrub = (poolId: string) => {
    const targetPool = state.pools.find((p) => p.id === poolId);
    if (connectionMode === 'live-host' && targetPool) {
      void runLiveAction('scrub_pool', {
        fsType: targetPool.fsType,
        poolName: targetPool.name,
        mountpoint: targetPool.mountpoint,
      });
      return;
    }
    setState((prev) => ({
      ...prev,
      pools: prev.pools.map((p) =>
        p.id === poolId ? { ...p, status: 'SCRUBBING', lastScrub: 'Prüfung aktiv...' } : p
      ),
    }));
    notify('Integritätsprüfung (Scrub) gestartet.');
    window.setTimeout(() => {
      setState((prev) => ({
        ...prev,
        pools: prev.pools.map((p) =>
          p.id === poolId
            ? {
                ...p,
                status: 'ONLINE',
                lastScrub: `Heute ${new Date().toLocaleTimeString('de-DE', {
                  hour: '2-digit',
                  minute: '2-digit',
                })} (0 Fehler)`,
              }
            : p
        ),
      }));
    }, 2400);
  };

  const handleToggleCompression = (
    poolId: string,
    compression: StoragePool['compression']
  ) => {
    const targetPool = state.pools.find((p) => p.id === poolId);
    if (connectionMode === 'live-host' && targetPool) {
      void runLiveAction('set_pool_compression', {
        fsType: targetPool.fsType,
        poolName: targetPool.name,
        mountpoint: targetPool.mountpoint,
        compression,
      });
      return;
    }
    setState((prev) => ({
      ...prev,
      pools: prev.pools.map((p) => (p.id === poolId ? { ...p, compression } : p)),
    }));
    notify(`Kompression aktualisiert (${compression.toUpperCase()}).`);
  };

  const handleUpdateZfsSpecialVdevs = (vdevs: ZfsSpecialVdev[]) => {
    if (connectionMode === 'live-host') {
      if (vdevs.length > state.zfsSpecialVdevs.length) {
        const added = vdevs.find((v) => !state.zfsSpecialVdevs.some((p) => p.id === v.id));
        if (added) {
          const typeMap: Record<ZfsSpecialVdev['vdevType'], string> = {
            'SLOG (ZIL)': 'log',
            'L2ARC (Cache)': 'cache',
            'Special Metadata': 'special',
            'Hot Spare': 'spare',
            dRAID: 'special',
          };
          void runLiveAction('zfs_add_vdev', {
            poolName: added.poolName,
            vdevType: typeMap[added.vdevType] || 'cache',
            devices: added.devices,
          });
        }
      }
      void runLiveAction('save_host_state_section', { section: 'zfsSpecialVdevs', value: vdevs });
    }
    setState((prev) => ({ ...prev, zfsSpecialVdevs: vdevs }));
  };

  const handleUpdateMdRaidArrays = (arrays: MdRaidArray[]) => {
    if (connectionMode === 'live-host') {
      if (arrays.length > state.mdRaidArrays.length) {
        const added = arrays.find((a) => !state.mdRaidArrays.some((p) => p.id === a.id));
        if (added) {
          void runLiveAction('create_mdadm_array', {
            name: added.devicePath.replace(/^\/dev\//, '') || 'md0',
            level: added.level.replace(/^RAID/i, ''),
            devices: added.devices,
          });
        }
      }
      void runLiveAction('save_host_state_section', { section: 'mdRaidArrays', value: arrays });
    }
    setState((prev) => ({ ...prev, mdRaidArrays: arrays }));
  };

  const handleUpdateMergerFsPools = (pools: MergerFsPool[]) => {
    if (connectionMode === 'live-host') {
      const added = pools.find((p) => !state.mergerFsPools.some((prev) => prev.id === p.id));
      const removed = state.mergerFsPools.find((prev) => !pools.some((p) => p.id === prev.id));
      if (added) {
        void runLiveAction('mergerfs_action', {
          subAction: 'mount',
          mountpoint: added.mountpoint,
          branches: added.branches,
          createPolicy: added.createPolicy,
          minFreeSpaceGb: added.minFreeSpaceGb,
          persistFstab: true,
        });
      } else if (removed) {
        void runLiveAction('mergerfs_action', {
          subAction: 'umount',
          mountpoint: removed.mountpoint,
        });
      }
      void runLiveAction('save_host_state_section', { section: 'mergerFsPools', value: pools });
    }
    setState((prev) => ({ ...prev, mergerFsPools: pools }));
  };

  const handleUpdateSnapRaid = (cfg: SnapRaidConfig) => {
    if (connectionMode === 'live-host') {
      if (cfg.status !== state.snapRaid.status) {
        if (cfg.status === 'Sync läuft') {
          void runLiveAction('snapraid_action', { subAction: 'sync' });
        } else if (cfg.status === 'Scrub läuft') {
          void runLiveAction('snapraid_action', { subAction: 'scrub' });
        }
      }
      void runLiveAction('save_host_state_section', { section: 'snapRaid', value: cfg });
    }
    setState((prev) => ({ ...prev, snapRaid: cfg }));
  };

  const handleUpdateBitwardenCli = (cfg: BitwardenCliConfig) => {
    if (connectionMode === 'live-host') {
      if (cfg.lastSync !== state.bitwardenCli.lastSync) {
        void runLiveAction('bitwarden_cli_action', { subAction: 'sync' });
      }
      void runLiveAction('save_host_state_section', { section: 'bitwardenCli', value: cfg });
    }
    setState((prev) => ({ ...prev, bitwardenCli: cfg }));
  };

  const handleUpdateVeraCryptContainers = (containers: VeraCryptContainer[]) => {
    if (connectionMode === 'live-host') {
      for (const next of containers) {
        const prev = state.veraCryptContainers.find((c) => c.id === next.id);
        if (prev && prev.mounted !== next.mounted) {
          void runLiveAction('veracrypt_action', {
            subAction: next.mounted ? 'mount' : 'dismount',
            containerPath: next.containerPath,
            mountpoint: next.mountpoint,
          });
        }
      }
    }
    setState((prev) => ({ ...prev, veraCryptContainers: containers }));
  };

  const handleUpdateForeignMounts = (devices: ForeignMountDevice[]) => {
    if (connectionMode === 'live-host') {
      for (const next of devices) {
        const prev = state.foreignMounts.find((d) => d.id === next.id);
        if (prev && prev.mounted !== next.mounted) {
          void runLiveAction('foreign_mount_action', {
            devicePath: next.devicePath,
            subAction: next.mounted ? 'mount_ro' : 'umount',
          });
        }
      }
    }
    setState((prev) => ({ ...prev, foreignMounts: devices }));
  };

  const handleCompleteImportJob = (
    job: ForeignImportJob,
    deviceId: string,
    unmountAfter: boolean
  ) => {
    const srcDev = state.foreignMounts.find((d) => d.id === deviceId);
    if (connectionMode === 'live-host' && srcDev) {
      void runLiveAction('foreign_import_copy', {
        sourcePath: srcDev.mountpoint,
        targetPath: job.targetPath,
        devicePath: srcDev.devicePath,
        unmountAfter,
      });
    }
    setState((prev) => ({
      ...prev,
      pools: prev.pools.map((p) =>
        p.name === job.targetPoolName
          ? { ...p, usedGb: Math.min(p.totalGb, p.usedGb + job.copiedGb) }
          : p
      ),
      foreignMounts: prev.foreignMounts.map((d) =>
        d.id === deviceId
          ? {
              ...d,
              importStatus: 'Importiert',
              lastImportedTarget: job.targetPath,
              mounted: unmountAfter ? false : d.mounted,
            }
          : d
      ),
      foreignImportJobs: [job, ...prev.foreignImportJobs],
    }));
    notify(
      `Import von „${job.sourceLabel}“ (${job.sourceFs}) nach ${job.targetPath} abgeschlossen (${job.copiedGb} GB).`
    );
  };

  // SmartCtl Handlers
  const handleRunSelfTest = (diskId: string, testType: 'short' | 'long') => {
    const disk = state.disks.find((d) => d.id === diskId);
    if (!disk) return;
    if (connectionMode === 'live-host') {
      void runLiveAction('smart_selftest', { devicePath: disk.devicePath, testType });
      return;
    }
    setState((prev) => ({
      ...prev,
      disks: prev.disks.map((d) =>
        d.id === diskId
          ? {
              ...d,
              selfTestRunning: testType,
              lastSelfTest: `${testType === 'short' ? 'Kurzer' : 'Erweiterter'} Test gestartet (smartctl -t ${testType})`,
            }
          : d
      ),
    }));
    notify(`smartctl -t ${testType} ${disk.devicePath} gestartet.`);
  };

  // Snapshots & Boot Environments Handlers
  const handleCreateSnapshot = (snap: StorageSnapshot) => {
    if (connectionMode === 'live-host') {
      void runLiveAction('create_snapshot', {
        fsType: snap.fsType,
        dataset: snap.dataset,
        name: snap.name,
      });
      return;
    }
    setState((prev) => ({ ...prev, snapshots: [snap, ...prev.snapshots] }));
    notify(`Snapshot "${snap.name}" erfolgreich angelegt.`);
  };

  const handleDeleteSnapshot = (snapId: string) => {
    const targetSnap = state.snapshots.find((s) => s.id === snapId);
    if (connectionMode === 'live-host' && targetSnap) {
      void runLiveAction('delete_snapshot', {
        fsType: targetSnap.fsType,
        dataset: targetSnap.dataset,
        name: targetSnap.name,
      });
      return;
    }
    setState((prev) => ({
      ...prev,
      snapshots: prev.snapshots.filter((s) => s.id !== snapId),
    }));
    notify('Snapshot entfernt.');
  };

  const handleRollbackSnapshot = (snap: StorageSnapshot) => {
    if (connectionMode === 'live-host') {
      void runLiveAction('rollback_snapshot', {
        fsType: snap.fsType,
        dataset: snap.dataset,
        name: snap.name,
      });
      return;
    }
    notify(`Rollback auf Snapshot "${snap.name}" (${snap.fsType}) ausgeführt.`);
  };

  const buildSanoidConfigText = (schedules: SnapshotSchedule[]) =>
    schedules
      .filter((s) => s.engine === 'sanoid')
      .map(
        (s) =>
          `[${s.dataset}]\n\thourly = ${s.hourly}\n\tdaily = ${s.daily}\n\tweekly = ${s.weekly}\n\tmonthly = ${s.monthly}\n\tautosnap = ${s.enabled ? 'yes' : 'no'}\n\tautoprune = yes\n`
      )
      .join('\n');

  const buildSnapperConfigText = (s: SnapshotSchedule) =>
    `SUBVOLUME="${s.dataset}"\nTIMELINE_CREATE="${s.enabled ? 'yes' : 'no'}"\nTIMELINE_CLEANUP="yes"\nTIMELINE_LIMIT_HOURLY="${s.hourly}"\nTIMELINE_LIMIT_DAILY="${s.daily}"\nTIMELINE_LIMIT_WEEKLY="${s.weekly}"\nTIMELINE_LIMIT_MONTHLY="${s.monthly}"\n`;

  const handleToggleSchedule = (scheduleId: string) => {
    const target = state.snapshotSchedules.find((s) => s.id === scheduleId);
    if (connectionMode === 'live-host' && target) {
      void runLiveAction('toggle_snapshot_schedule', {
        engine: target.engine === 'snapper' ? 'snapper' : 'sanoid',
        dataset: target.dataset,
        enabled: !target.enabled,
      });
    }
    setState((prev) => ({
      ...prev,
      snapshotSchedules: prev.snapshotSchedules.map((s) =>
        s.id === scheduleId ? { ...s, enabled: !s.enabled } : s
      ),
    }));
  };

  const handleAddSchedule = (schedule: SnapshotSchedule) => {
    const nextSchedules = [schedule, ...state.snapshotSchedules];
    if (connectionMode === 'live-host') {
      const cfg =
        schedule.engine === 'sanoid'
          ? buildSanoidConfigText(nextSchedules)
          : buildSnapperConfigText(schedule);
      void runLiveAction('apply_snapshot_schedule', {
        engine: schedule.engine === 'snapper' ? 'snapper' : 'sanoid',
        configText: cfg,
      });
    }
    setState((prev) => ({
      ...prev,
      snapshotSchedules: nextSchedules,
    }));
    notify(`Snapshot-Automatisierung "${schedule.name}" (${schedule.engine}) gespeichert.`);
  };

  const handleUpdateSchedule = (schedule: SnapshotSchedule) => {
    const nextSchedules = state.snapshotSchedules.map((s) =>
      s.id === schedule.id ? schedule : s
    );
    if (connectionMode === 'live-host') {
      const cfg =
        schedule.engine === 'sanoid'
          ? buildSanoidConfigText(nextSchedules)
          : buildSnapperConfigText(schedule);
      void runLiveAction('apply_snapshot_schedule', {
        engine: schedule.engine === 'snapper' ? 'snapper' : 'sanoid',
        configText: cfg,
      });
    }
    setState((prev) => ({
      ...prev,
      snapshotSchedules: nextSchedules,
    }));
    notify(`Snapshot-Zeitplan "${schedule.name}" aktualisiert.`);
  };

  const handleDeleteSchedule = (scheduleId: string) => {
    const target = state.snapshotSchedules.find((s) => s.id === scheduleId);
    if (connectionMode === 'live-host' && target) {
      void runLiveAction('delete_snapshot_schedule', {
        engine: target.engine === 'snapper' ? 'snapper' : 'sanoid',
        dataset: target.dataset,
      });
    }
    setState((prev) => ({
      ...prev,
      snapshotSchedules: prev.snapshotSchedules.filter((s) => s.id !== scheduleId),
    }));
    if (target) {
      notify(`Snapshot-Zeitplan "${target.name}" entfernt.`);
    }
  };

  const handleUpdateBootEnvironments = (envs: BootEnvironment[]) => {
    if (connectionMode === 'live-host') {
      const nextBoot = envs.find(
        (e) => e.activeNextBoot && !state.bootEnvironments.find((p) => p.id === e.id)?.activeNextBoot
      );
      if (nextBoot) {
        void runLiveAction('boot_environment_action', {
          subAction: 'activate',
          name: nextBoot.name,
        });
      }
    }
    setState((prev) => ({ ...prev, bootEnvironments: envs }));
  };

  const handleAddBootEnvironment = (env: BootEnvironment) => {
    if (connectionMode === 'live-host') {
      void runLiveAction('boot_environment_action', {
        subAction: 'create',
        name: env.name,
      });
    }
    setState((prev) => ({
      ...prev,
      bootEnvironments: [env, ...prev.bootEnvironments],
    }));
  };

  const handleUpdateKernel = (archKernel: string) => {
    if (connectionMode === 'live-host') {
      const pkg = archKernel.includes('zen')
        ? 'linux-zen'
        : archKernel.includes('hardened')
        ? 'linux-hardened'
        : archKernel.includes('lts')
        ? 'linux-lts'
        : 'linux';
      void runLiveAction('switch_kernel', { kernelPackage: pkg });
    }
    setState((prev) => ({ ...prev, archKernel }));
  };

  // Shares & Protocols Handlers
  const handleUpdateSmbMultichannel = (cfg: SmbMultichannelConfig) => {
    if (connectionMode === 'live-host') {
      void runLiveAction('apply_smb_multichannel', {
        enabled: cfg.enabled,
        minProtocol: cfg.minProtocol,
        maxChannelsPerClient: cfg.maxChannelsPerClient,
        signing: cfg.signing,
      });
    }
    setState((prev) => ({ ...prev, smbMultichannel: cfg }));
  };

  const handleToggleSmbShare = (id: string) => {
    const target = state.smbShares.find((s) => s.id === id);
    if (connectionMode === 'live-host' && target) {
      void runLiveAction('toggle_or_delete_smb_share', {
        shareName: target.name,
        mode: target.enabled ? 'disable' : 'enable',
      });
      return;
    }
    setState((prev) => ({
      ...prev,
      smbShares: prev.smbShares.map((s) => (s.id === id ? { ...s, enabled: !s.enabled } : s)),
    }));
  };

  const handleAddSmbShare = (share: SmbShare) => {
    if (connectionMode === 'live-host') {
      void runLiveAction('create_smb_share', {
        name: share.name,
        path: share.path,
        comment: share.comment,
        readonly: share.readonly,
        browseable: share.browseable,
        guestOk: share.guestOk,
        encryption: share.encryption,
        recycleBin: share.recycleBin,
        shadowCopies: share.shadowCopies,
        timeMachine: share.timeMachine,
        validUsers: share.validUsers,
        writeList: share.writeList,
        readList: share.readList,
        adminUsers: share.adminUsers,
        forceGroup: share.forceGroup,
        createMask: share.createMask,
        directoryMask: share.directoryMask,
      });
      return;
    }
    setState((prev) => ({ ...prev, smbShares: [share, ...prev.smbShares] }));
    notify(`Samba Share "${share.name}" angelegt.`);
  };

  const handleUpdateSmbShare = (share: SmbShare) => {
    if (connectionMode === 'live-host') {
      void runLiveAction('update_smb_share', {
        name: share.name,
        path: share.path,
        comment: share.comment,
        enabled: share.enabled,
        readonly: share.readonly,
        browseable: share.browseable,
        guestOk: share.guestOk,
        encryption: share.encryption,
        recycleBin: share.recycleBin,
        shadowCopies: share.shadowCopies,
        timeMachine: share.timeMachine,
        validUsers: share.validUsers,
        writeList: share.writeList,
        readList: share.readList,
        adminUsers: share.adminUsers,
        invalidUsers: share.invalidUsers || [],
        aclRules: share.aclRules || [],
        applyAclRecursive: Boolean(share.applyAclRecursive),
        forceGroup: share.forceGroup,
        createMask: share.createMask,
        directoryMask: share.directoryMask,
      });
    }
    setState((prev) => ({
      ...prev,
      smbShares: prev.smbShares.map((s) => (s.id === share.id ? share : s)),
    }));
    if (connectionMode !== 'live-host') {
      notify(`SMB-Berechtigungen & Windows-ACL für "${share.name}" gespeichert.`);
    }
  };

  const handleDeleteSmbShare = (id: string) => {
    const target = state.smbShares.find((s) => s.id === id);
    if (connectionMode === 'live-host' && target) {
      void runLiveAction('toggle_or_delete_smb_share', {
        shareName: target.name,
        mode: 'delete',
      });
    }
    setState((prev) => ({
      ...prev,
      smbShares: prev.smbShares.filter((s) => s.id !== id),
    }));
    if (connectionMode !== 'live-host' && target) {
      notify(`Samba Share "${target.name}" entfernt.`);
    }
  };

  const handleUpdateNfsGlobal = (cfg: NfsGlobalConfig) => {
    if (connectionMode === 'live-host') {
      void runLiveAction('apply_nfs_global', {
        enabled: cfg.enabled,
        threads: cfg.threads,
      });
    }
    setState((prev) => ({ ...prev, nfsGlobal: cfg }));
  };

  const handleToggleNfsExport = (id: string) => {
    const target = state.nfsExports.find((e) => e.id === id);
    if (connectionMode === 'live-host' && target) {
      void runLiveAction('toggle_or_delete_nfs_export', {
        path: target.path,
        mode: target.enabled ? 'disable' : 'enable',
      });
      return;
    }
    setState((prev) => ({
      ...prev,
      nfsExports: prev.nfsExports.map((e) => (e.id === id ? { ...e, enabled: !e.enabled } : e)),
    }));
  };

  const handleAddNfsExport = (exp: NfsExport) => {
    if (connectionMode === 'live-host') {
      void runLiveAction('create_nfs_export', {
        path: exp.path,
        allowedClients: exp.allowedClients,
        accessMode: exp.accessMode,
        syncMode: exp.syncMode,
        squashMode: exp.squashMode,
        secFlavors: exp.secFlavors,
      });
      return;
    }
    setState((prev) => ({ ...prev, nfsExports: [exp, ...prev.nfsExports] }));
    notify(`NFS-Export "${exp.path}" für ${exp.allowedClients} angelegt.`);
  };

  const handleUpdateNfsExport = (originalPath: string, exp: NfsExport) => {
    if (connectionMode === 'live-host') {
      void runLiveAction('update_nfs_export', {
        originalPath,
        path: exp.path,
        allowedClients: exp.allowedClients,
        accessMode: exp.accessMode,
        syncMode: exp.syncMode,
        squashMode: exp.squashMode,
        secFlavors: exp.secFlavors,
        enabled: exp.enabled,
        comment: exp.comment,
        hypervisorPreset: exp.hypervisorPreset,
        validUsers: exp.validUsers || [],
        validGroups: exp.validGroups || [],
        adLdapGroups: exp.adLdapGroups || [],
        readList: exp.readList || [],
        invalidUsers: exp.invalidUsers || [],
        aclRules: exp.aclRules || [],
        applyAclRecursive: Boolean(exp.applyAclRecursive),
      });
    }
    setState((prev) => ({
      ...prev,
      nfsExports: prev.nfsExports.map((e) => (e.id === exp.id ? exp : e)),
    }));
    if (connectionMode !== 'live-host') {
      notify(`NFS-Export "${exp.path}" & Windows-ACL gespeichert.`);
    }
  };

  const handleDeleteNfsExport = (id: string) => {
    const target = state.nfsExports.find((e) => e.id === id);
    if (connectionMode === 'live-host' && target) {
      void runLiveAction('toggle_or_delete_nfs_export', {
        path: target.path,
        mode: 'delete',
      });
    }
    setState((prev) => ({
      ...prev,
      nfsExports: prev.nfsExports.filter((e) => e.id !== id),
    }));
    if (connectionMode !== 'live-host' && target) {
      notify(`NFS-Export "${target.path}" gelöscht.`);
    }
  };

  const handleUpdateSftps = (cfg: SftpsConfig) => {
    if (connectionMode === 'live-host') {
      void runLiveAction('apply_sftps_config', {
        sftpEnabled: cfg.sftpEnabled,
        sftpPort: cfg.sftpPort,
        chrootBaseDir: cfg.chrootBaseDir,
        authMode: cfg.authMode,
        maxAuthTries: cfg.maxAuthTries,
        bandwidthLimitKbps: cfg.bandwidthLimitKbps,
        ftpsEnabled: cfg.ftpsEnabled,
        ftpsPort: cfg.ftpsPort,
        tlsMinVersion: cfg.tlsMinVersion,
        passivePortRange: cfg.passivePortRange,
        certPath: cfg.certPath,
        jailedAccounts: cfg.jailedAccounts,
      });
    }
    setState((prev) => ({ ...prev, sftps: cfg }));
  };

  const handleManageSftpAccount = (
    op: 'add' | 'remove' | 'toggle' | 'update',
    payload: {
      username: string;
      jailPath?: string;
      readonly?: boolean;
      password?: string;
      active?: boolean;
      validUsers?: string[];
      validGroups?: string[];
      adLdapGroups?: string[];
      readList?: string[];
      invalidUsers?: string[];
      aclRules?: ShareAclEntry[];
      applyAclRecursive?: boolean;
    }
  ) => {
    const cleanUser = payload.username.trim().toLowerCase();
    const defaultJail = payload.jailPath || `${state.sftps.chrootBaseDir.replace(/\/+$/, '')}/${cleanUser}`;
    if (connectionMode === 'live-host') {
      void runLiveAction('manage_sftp_account', {
        subAction: op === 'toggle' ? 'toggle_ro' : op,
        username: cleanUser,
        jailPath: defaultJail,
        readonly: Boolean(payload.readonly),
        active: payload.active !== false,
        validUsers: payload.validUsers || [],
        validGroups: payload.validGroups || [],
        adLdapGroups: payload.adLdapGroups || [],
        readList: payload.readList || [],
        invalidUsers: payload.invalidUsers || [],
        aclRules: payload.aclRules || [],
        applyAclRecursive: Boolean(payload.applyAclRecursive),
      });
    }
    setState((prev) => {
      const cur = prev.sftps.jailedAccounts;
      let nextAccounts = cur;
      if (op === 'add') {
        nextAccounts = [
          ...cur.filter((a) => a.username !== cleanUser),
          {
            username: cleanUser,
            jailPath: defaultJail,
            readonly: Boolean(payload.readonly),
            active: true,
          },
        ];
      } else if (op === 'remove') {
        nextAccounts = cur.filter((a) => a.username !== cleanUser);
      } else if (op === 'toggle') {
        nextAccounts = cur.map((a) =>
          a.username === cleanUser
            ? {
                ...a,
                readonly: payload.readonly ?? a.readonly,
                active: payload.active ?? !a.active,
              }
            : a
        );
      } else if (op === 'update') {
        nextAccounts = cur.map((a) =>
          a.username === cleanUser
            ? {
                ...a,
                jailPath: defaultJail,
                readonly: Boolean(payload.readonly),
                active: payload.active !== false,
                validUsers: payload.validUsers || [],
                validGroups: payload.validGroups || [],
                adLdapGroups: payload.adLdapGroups || [],
                readList: payload.readList || [],
                invalidUsers: payload.invalidUsers || [],
                aclRules: payload.aclRules || [],
                applyAclRecursive: Boolean(payload.applyAclRecursive),
              }
            : a
        );
      }
      return {
        ...prev,
        sftps: {
          ...prev.sftps,
          jailedAccounts: nextAccounts,
        },
      };
    });
  };

  const persistAndControlProtocol = (
    section: 's3Storage' | 'webDav' | 'timeMachine' | 'afp' | 'dlna',
    protocol: 'rustfs' | 'webdav' | 'timemachine' | 'afp' | 'dlna',
    cfg: { enabled: boolean },
    prevEnabled: boolean
  ) => {
    if (connectionMode !== 'live-host') return;
    void (async () => {
      // Save configuration FIRST so newly created buckets/shares/targets never vanish on refresh
      const savedOk = await runLiveAction('save_host_state_section', { section, value: cfg });
      if (savedOk && cfg.enabled !== prevEnabled) {
        await runLiveAction('control_protocol_service', { protocol, enabled: cfg.enabled });
      }
    })();
  };

  const handleUpdateS3 = (cfg: S3ObjectStorageConfig) => {
    persistAndControlProtocol('s3Storage', 'rustfs', cfg, state.s3Storage.enabled);
    setState((prev) => ({ ...prev, s3Storage: cfg }));
  };

  const handleUpdateWebDav = (cfg: WebDavConfig) => {
    persistAndControlProtocol('webDav', 'webdav', cfg, state.webDav.enabled);
    setState((prev) => ({ ...prev, webDav: cfg }));
  };

  const handleUpdateTimeMachine = (cfg: TimeMachineConfig) => {
    persistAndControlProtocol('timeMachine', 'timemachine', cfg, state.timeMachine.enabled);
    setState((prev) => ({ ...prev, timeMachine: cfg }));
  };

  const handleUpdateAfp = (cfg: AfpConfig) => {
    persistAndControlProtocol('afp', 'afp', cfg, state.afp.enabled);
    setState((prev) => ({ ...prev, afp: cfg }));
  };

  const handleUpdateDlna = (cfg: DlnaConfig) => {
    persistAndControlProtocol('dlna', 'dlna', cfg, state.dlna.enabled);
    setState((prev) => ({ ...prev, dlna: cfg }));
  };

  const handleUpdatePxe = (cfg: PxeServerConfig) => {
    if (connectionMode === 'live-host') {
      void runLiveAction('pxe_config_action', {
        pxe: cfg,
      });
    }
    setState((prev) => ({ ...prev, pxe: cfg }));
  };

  // Backups, ZFS Replication, Rsync & Syncthing Handlers
  const handleRunBackupJob = (jobId: string) => {
    const targetJob = state.cloudBackups.find((j) => j.id === jobId);
    if (connectionMode === 'live-host' && targetJob) {
      const engine =
        targetJob.engine === 'restic'
          ? 'restic'
          : targetJob.engine === 'rclone'
          ? 'rclone'
          : targetJob.engine === 'borg'
          ? 'borg'
          : 'rsync';
      void runLiveAction('run_backup_sync', {
        engine,
        source: targetJob.sourceDataset,
        destination: targetJob.bucketOrTarget,
        jobId: targetJob.id,
        section: 'cloudBackups',
        bandwidthLimitMbps: targetJob.bandwidthLimitMbps,
        bandwidthSchedule: targetJob.bandwidthSchedule,
        e2eEncryption: targetJob.e2eEncryption,
      });
      return;
    }
    setState((prev) => ({
      ...prev,
      cloudBackups: prev.cloudBackups.map((j) =>
        j.id === jobId ? { ...j, lastStatus: 'Läuft' } : j
      ),
    }));
    notify('Cloud-Backup-Synchronisation gestartet...');
    window.setTimeout(() => {
      setState((prev) => ({
        ...prev,
        cloudBackups: prev.cloudBackups.map((j) =>
          j.id === jobId
            ? {
                ...j,
                lastStatus: 'Erfolgreich',
                lastRun: `Heute ${new Date().toLocaleTimeString('de-DE', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}`,
                transferredGb: Number((j.transferredGb + 1.4).toFixed(1)),
              }
            : j
        ),
      }));
      notify('Cloud-Backup erfolgreich abgeschlossen und verifiziert.');
    }, 2200);
  };

  const handleToggleBackupJob = (jobId: string) => {
    const target = state.cloudBackups.find((j) => j.id === jobId);
    const nextList = state.cloudBackups.map((j) =>
      j.id === jobId
        ? { ...j, enabled: !j.enabled, lastStatus: (!j.enabled ? 'Erfolgreich' : 'Pausiert') as CloudBackupJob['lastStatus'] }
        : j
    );
    if (connectionMode === 'live-host' && target) {
      void runLiveAction('backup_job_action', {
        subAction: 'toggle',
        id: target.id,
        enabled: !target.enabled,
      });
      void runLiveAction('save_host_state_section', { section: 'cloudBackups', value: nextList });
    }
    setState((prev) => ({
      ...prev,
      cloudBackups: nextList,
    }));
  };

  const handleAddBackupJob = (job: CloudBackupJob) => {
    const nextList = [job, ...state.cloudBackups];
    if (connectionMode === 'live-host') {
      void runLiveAction('backup_job_action', {
        subAction: 'create',
        id: job.id,
        engine: job.engine,
        source: job.sourceDataset,
        destination: job.bucketOrTarget,
        schedule: job.scheduleLabel || job.scheduleCron,
        bandwidthLimitMbps: job.bandwidthLimitMbps,
        bandwidthSchedule: job.bandwidthSchedule,
        e2eEncryption: job.e2eEncryption,
      });
      void runLiveAction('save_host_state_section', { section: 'cloudBackups', value: nextList });
    }
    setState((prev) => ({ ...prev, cloudBackups: nextList }));
    notify(`Cloud-Backup "${job.name}" (${job.provider}) erstellt.`);
  };

  const handleUpdateCloudBackups = (jobs: CloudBackupJob[]) => {
    if (connectionMode === 'live-host') {
      void runLiveAction('save_host_state_section', { section: 'cloudBackups', value: jobs });
    }
    setState((prev) => ({ ...prev, cloudBackups: jobs }));
  };

  const handleUpdateRestoreDrills = (cfg: RestoreDrillConfig) => {
    if (connectionMode === 'live-host') {
      void runLiveAction('save_host_state_section', { section: 'restoreDrills', value: cfg });
    }
    setState((prev) => ({ ...prev, restoreDrills: cfg }));
  };

  const handleUpdatePowerManagement = (cfg: PowerManagementConfig) => {
    if (connectionMode === 'live-host') {
      void runLiveAction('save_host_state_section', { section: 'powerManagement', value: cfg });
    }
    setState((prev) => ({ ...prev, powerManagement: cfg }));
  };

  const handleUpdateAuditConfig = (cfg: AuditLogConfig) => {
    if (connectionMode === 'live-host') {
      void runLiveAction('save_host_state_section', { section: 'auditConfig', value: cfg });
    }
    setState((prev) => ({ ...prev, auditConfig: cfg }));
  };

  const handleUpdateMaintenanceCalendar = (cfg: MaintenanceCalendarConfig) => {
    if (connectionMode === 'live-host') {
      void runLiveAction('save_host_state_section', { section: 'maintenanceCalendar', value: cfg });
    }
    setState((prev) => ({ ...prev, maintenanceCalendar: cfg }));
  };

  const handleUpdateIntrusionPrevention = (cfg: IntrusionPreventionConfig) => {
    if (connectionMode === 'live-host') {
      void runLiveAction('save_host_state_section', { section: 'intrusionPrevention', value: cfg });
    }
    setState((prev) => ({ ...prev, intrusionPrevention: cfg }));
  };

  const handleUpdateAppStore = (cfg: AppStoreConfig) => {
    if (connectionMode === 'live-host') {
      void runLiveAction('save_host_state_section', { section: 'appStore', value: cfg });
    }
    setState((prev) => ({ ...prev, appStore: cfg }));
  };

  const handleUpdateUsbCopy = (cfg: UsbCopyConfig) => {
    if (connectionMode === 'live-host') {
      void runLiveAction('save_host_state_section', { section: 'usbCopy', value: cfg });
    }
    setState((prev) => ({ ...prev, usbCopy: cfg }));
  };

  const handleUpdatePushNotifications = (cfg: PushNotificationsConfig) => {
    if (connectionMode === 'live-host') {
      void runLiveAction('save_host_state_section', { section: 'pushNotifications', value: cfg });
    }
    setState((prev) => ({ ...prev, pushNotifications: cfg }));
  };

  const handleUpdatePowerSchedule = (cfg: PowerScheduleConfig) => {
    if (connectionMode === 'live-host') {
      void runLiveAction('save_host_state_section', { section: 'powerSchedule', value: cfg });
    }
    setState((prev) => ({ ...prev, powerSchedule: cfg }));
  };

  const handleDeleteBackupJob = (jobId: string) => {
    const target = state.cloudBackups.find((j) => j.id === jobId);
    const nextList = state.cloudBackups.filter((j) => j.id !== jobId);
    if (connectionMode === 'live-host' && target) {
      void runLiveAction('backup_job_action', {
        subAction: 'delete',
        id: target.id,
      });
      void runLiveAction('save_host_state_section', { section: 'cloudBackups', value: nextList });
    }
    setState((prev) => ({ ...prev, cloudBackups: nextList }));
    if (target) {
      notify(`Cloud-Backup "${target.name}" entfernt.`);
    }
  };

  const handleUpdateZfsReplications = (jobs: ZfsReplicationJob[]) => {
    if (connectionMode === 'live-host') {
      const added = jobs.find((j) => !state.zfsReplications.some((p) => p.id === j.id));
      const removed = state.zfsReplications.find((p) => !jobs.some((j) => j.id === p.id));
      if (added) {
        void runLiveAction('backup_job_action', {
          subAction: 'create',
          id: added.id,
          engine: 'zfs_send',
          source: added.sourceDataset,
          destination: added.targetHost ? `${added.targetHost}:${added.targetDataset}` : added.targetDataset,
          schedule: added.schedule,
          recursive: added.recursive,
        });
      } else if (removed) {
        void runLiveAction('backup_job_action', {
          subAction: 'delete',
          id: removed.id,
        });
      }
      void runLiveAction('save_host_state_section', { section: 'zfsReplications', value: jobs });
    }
    setState((prev) => ({ ...prev, zfsReplications: jobs }));
  };

  const handleRunZfsReplication = (job: ZfsReplicationJob) => {
    if (connectionMode === 'live-host') {
      void runLiveAction('run_backup_sync', {
        engine: 'zfs_send',
        source: job.sourceDataset,
        destination: job.targetHost ? `${job.targetHost}:${job.targetDataset}` : job.targetDataset,
        jobId: job.id,
        section: 'zfsReplications',
        recursive: job.recursive,
      });
      return;
    }
    setState((prev) => ({
      ...prev,
      zfsReplications: prev.zfsReplications.map((j) =>
        j.id === job.id ? { ...j, lastStatus: 'Synchron', lastRun: 'Gerade eben' } : j
      ),
    }));
    notify(`ZFS Send/Receive Replikation „${job.name}“ abgeschlossen (Vorschau).`);
  };

  const handleUpdateRsyncJobs = (jobs: RsyncJob[]) => {
    if (connectionMode === 'live-host') {
      const added = jobs.find((j) => !state.rsyncJobs.some((p) => p.id === j.id));
      const removed = state.rsyncJobs.find((p) => !jobs.some((j) => j.id === p.id));
      if (added) {
        void runLiveAction('backup_job_action', {
          subAction: 'create',
          id: added.id,
          engine: 'rsync',
          source: added.source,
          destination: added.destination,
          schedule: added.schedule,
          deleteExtra: added.deleteExtra,
        });
      } else if (removed) {
        void runLiveAction('backup_job_action', {
          subAction: 'delete',
          id: removed.id,
        });
      }
      void runLiveAction('save_host_state_section', { section: 'rsyncJobs', value: jobs });
    }
    setState((prev) => ({ ...prev, rsyncJobs: jobs }));
  };

  const handleRunRsyncJob = (job: RsyncJob) => {
    if (connectionMode === 'live-host') {
      void runLiveAction('run_backup_sync', {
        engine: 'rsync',
        source: job.source,
        destination: job.destination,
        jobId: job.id,
        section: 'rsyncJobs',
        deleteExtra: job.deleteExtra,
      });
      return;
    }
    setState((prev) => ({
      ...prev,
      rsyncJobs: prev.rsyncJobs.map((j) =>
        j.id === job.id ? { ...j, status: 'OK', lastRun: 'Gerade eben' } : j
      ),
    }));
    notify(`Rsync-Job „${job.name}“ abgeschlossen (Vorschau).`);
  };

  const handleUpdateSyncthing = (cfg: SyncthingConfig) => {
    if (connectionMode === 'live-host') {
      if (cfg.enabled !== state.syncthing.enabled) {
        void runLiveAction('control_syncthing', { enabled: cfg.enabled });
      }
      void runLiveAction('save_host_state_section', { section: 'syncthing', value: cfg });
    }
    setState((prev) => ({ ...prev, syncthing: cfg }));
  };

  // Network, LACP, VLAN & VPN Handlers
  const handleUpdateMtu = (nicId: string, mtu: number) => {
    const targetNic = state.networkInterfaces.find((n) => n.id === nicId);
    if (connectionMode === 'live-host' && targetNic) {
      void runLiveAction('set_nic_mtu', { iface: targetNic.name, mtu });
      return;
    }
    setState((prev) => ({
      ...prev,
      networkInterfaces: prev.networkInterfaces.map((n) =>
        n.id === nicId ? { ...n, mtu } : n
      ),
    }));
    notify(`MTU auf ${mtu} Bytes aktualisiert.`);
  };

  const handleToggleNicDriverAutoload = (driverId: string) => {
    const target = state.nicDrivers.find((d) => d.id === driverId);
    if (connectionMode === 'live-host' && target) {
      void runLiveAction('toggle_nic_driver_autoload', {
        moduleName: target.moduleName,
        autoload: !target.autoload,
      });
    }
    setState((prev) => ({
      ...prev,
      nicDrivers: prev.nicDrivers.map((d) =>
        d.id === driverId ? { ...d, autoload: !d.autoload } : d
      ),
    }));
  };

  const handleUpdateWireGuard = (cfg: WireGuardConfig) => {
    if (connectionMode === 'live-host' && cfg.enabled !== state.wireguard.enabled) {
      void runLiveAction('wireguard_action', {
        subAction: cfg.enabled ? 'up' : 'down',
        iface: cfg.interfaceName || 'wg0',
      });
    }
    if (connectionMode === 'live-host' && cfg.peers.length > state.wireguard.peers.length) {
      const added = cfg.peers.find((p) => !state.wireguard.peers.some((prev) => prev.id === p.id));
      if (added) {
        void runLiveAction('wireguard_peer_action', {
          subAction: 'add',
          publicKey: added.publicKey,
          allowedIps: added.allowedIps,
        });
      }
    }
    setState((prev) => ({ ...prev, wireguard: cfg }));
  };

  const handleUpdateWireGuardClients = (clients: WireGuardClientProfile[]) => {
    if (connectionMode === 'live-host') {
      const added = clients.find((c) => !state.wireguardClients.some((p) => p.id === c.id));
      const removed = state.wireguardClients.find((p) => !clients.some((c) => c.id === p.id));
      if (added) {
        void runLiveAction('wireguard_client_action', {
          subAction: 'create',
          profile: added,
        });
      } else if (removed) {
        void runLiveAction('wireguard_client_action', {
          subAction: 'delete',
          interfaceName: removed.interfaceName,
        });
      } else {
        for (const next of clients) {
          const prev = state.wireguardClients.find((c) => c.id === next.id);
          if (prev && prev.connected !== next.connected) {
            void runLiveAction('wireguard_client_action', {
              subAction: next.connected ? 'up' : 'down',
              interfaceName: next.interfaceName,
              profile: next,
            });
          }
        }
      }
      void runLiveAction('save_host_state_section', {
        section: 'wireguardClients',
        value: clients.map(({ rawConfig: _omit, ...rest }) => rest),
      });
    }
    setState((prev) => ({ ...prev, wireguardClients: clients }));
  };

  const handleUpdateTailscale = (cfg: TailscaleClientConfig) => {
    if (connectionMode === 'live-host' && cfg.enabled !== state.tailscale.enabled) {
      void runLiveAction('tailscale_action', {
        subAction: cfg.enabled ? 'up' : 'down',
        advertiseRoutes: cfg.advertiseRoutes,
        exitNode: cfg.advertiseExitNode,
      });
    }
    setState((prev) => ({ ...prev, tailscale: cfg }));
  };

  const handleUpdateOpenVpnClients = (clients: OpenVpnClientProfile[]) => {
    if (connectionMode === 'live-host') {
      const added = clients.find((c) => !state.openVpnClients.some((p) => p.id === c.id));
      const removed = state.openVpnClients.find((p) => !clients.some((c) => c.id === p.id));
      if (added) {
        void runLiveAction('openvpn_client_action', {
          subAction: 'create',
          profile: added,
        });
      } else if (removed) {
        void runLiveAction('openvpn_client_action', {
          subAction: 'delete',
          profileName: removed.name.toLowerCase().replace(/[^a-z0-9._-]/g, '-'),
        });
      } else {
        for (const next of clients) {
          const prev = state.openVpnClients.find((c) => c.id === next.id);
          if (prev && prev.connected !== next.connected) {
            void runLiveAction('openvpn_action', {
              profileName: next.name.toLowerCase().replace(/[^a-z0-9._-]/g, '-'),
              subAction: next.connected ? 'start' : 'stop',
            });
          }
        }
      }
      void runLiveAction('save_host_state_section', {
        section: 'openVpnClients',
        value: clients.map(({ rawOvpnSnippet: _omit, ...rest }) => rest),
      });
    }
    setState((prev) => ({ ...prev, openVpnClients: clients }));
  };

  const handleUpdateNetworkBonds = (bonds: NetworkBond[]) => {
    if (connectionMode === 'live-host') {
      const added = bonds.find((b) => !state.networkBonds.some((p) => p.id === b.id));
      const removed = state.networkBonds.find((p) => !bonds.some((b) => b.id === p.id));
      if (added) {
        void runLiveAction('create_network_bond_or_vlan', {
          kind: 'bond',
          name: added.name,
          bondMode: added.mode.startsWith('802.3ad') ? '802.3ad' : added.mode,
          members: added.slaves,
        });
      } else if (removed) {
        void runLiveAction('delete_network_bond_or_vlan', { name: removed.name });
      }
      void runLiveAction('save_host_state_section', { section: 'networkBonds', value: bonds });
    }
    setState((prev) => ({ ...prev, networkBonds: bonds }));
  };

  const handleUpdateNetworkVlans = (vlans: NetworkVlan[]) => {
    if (connectionMode === 'live-host') {
      const added = vlans.find((v) => !state.networkVlans.some((p) => p.id === v.id));
      const removed = state.networkVlans.find((p) => !vlans.some((v) => v.id === p.id));
      if (added) {
        void runLiveAction('create_network_bond_or_vlan', {
          kind: 'vlan',
          name: added.name,
          parentIface: added.parentInterface,
          vlanId: added.vlanId,
        });
      } else if (removed) {
        void runLiveAction('delete_network_bond_or_vlan', { name: removed.name });
      }
      void runLiveAction('save_host_state_section', { section: 'networkVlans', value: vlans });
    }
    setState((prev) => ({ ...prev, networkVlans: vlans }));
  };

  // Docker (Portainer) & KVM / QEMU Handlers
  const handleContainerAction = (id: string, action: 'start' | 'stop' | 'restart') => {
    if (connectionMode === 'live-host') {
      void runLiveAction('docker_container_action', { containerId: id, subAction: action });
      return;
    }
    setState((prev) => ({
      ...prev,
      dockerContainers: prev.dockerContainers.map((c) => {
        if (c.id !== id) return c;
        if (action === 'stop') {
          return { ...c, status: 'stopped', cpuPct: 0, memoryMb: 0, uptime: 'Gestoppt' };
        }
        return {
          ...c,
          status: 'running',
          cpuPct: c.cpuPct || 1.2,
          memoryMb: c.memoryMb || 240,
          uptime: 'Gerade gestartet',
        };
      }),
    }));
    notify(
      action === 'stop'
        ? 'Docker Container gestoppt.'
        : action === 'restart'
        ? 'Docker Container neu gestartet.'
        : 'Docker Container gestartet.'
    );
  };

  const handleAddContainer = (container: DockerContainer) => {
    if (connectionMode === 'live-host') {
      const ports = container.ports
        ? container.ports
            .split(',')
            .map((p) => p.trim().replace(/->/g, ':').replace(/\/.*$/, ''))
            .filter(Boolean)
        : [];
      void runLiveAction('docker_run_container', {
        name: container.name,
        image: container.image,
        ports,
        restartPolicy: container.restartPolicy || 'unless-stopped',
      });
      return;
    }
    setState((prev) => ({
      ...prev,
      dockerContainers: [container, ...prev.dockerContainers],
    }));
    notify(`Docker Container "${container.name}" gestartet.`);
  };

  const handleDeleteContainer = (id: string) => {
    if (connectionMode === 'live-host') {
      void runLiveAction('docker_container_action', { containerId: id, subAction: 'rm' });
      return;
    }
    setState((prev) => ({
      ...prev,
      dockerContainers: prev.dockerContainers.filter((c) => c.id !== id),
    }));
    notify('Docker Container entfernt.');
  };

  const handleUpdateDockerStacks = (stacks: DockerStack[]) => {
    if (connectionMode === 'live-host') {
      const added = stacks.find((s) => !state.dockerStacks.some((p) => p.id === s.id));
      if (added) {
        void runLiveAction('docker_compose_deploy', {
          stackName: added.name,
          composeYaml: added.composeYaml,
          subAction: 'up',
        });
      } else {
        for (const next of stacks) {
          const prev = state.dockerStacks.find((s) => s.id === next.id);
          if (prev && prev.status !== next.status) {
            void runLiveAction('docker_compose_deploy', {
              stackName: next.name,
              composeYaml: next.composeYaml,
              subAction: next.status === 'active' ? 'up' : 'down',
            });
          }
        }
      }
    }
    setState((prev) => ({ ...prev, dockerStacks: stacks }));
  };

  const handleUpdateDockerImages = (images: DockerImage[]) => {
    if (connectionMode === 'live-host' && images.length > state.dockerImages.length) {
      const added = images.find((img) => !state.dockerImages.some((p) => p.id === img.id));
      if (added) {
        void runLiveAction('docker_pull_image', {
          image: `${added.repository}:${added.tag || 'latest'}`,
        });
      }
    }
    setState((prev) => ({ ...prev, dockerImages: images }));
  };

  const handleUpdateDockerVolumes = (volumes: DockerVolume[]) => {
    if (connectionMode === 'live-host') {
      const added = volumes.find((v) => !state.dockerVolumes.some((p) => p.id === v.id));
      const removed = state.dockerVolumes.find((p) => !volumes.some((v) => v.id === p.id));
      if (added) {
        void runLiveAction('docker_volume_action', {
          subAction: 'create',
          name: added.name,
          driver: added.driver,
        });
      } else if (removed) {
        void runLiveAction('docker_volume_action', {
          subAction: 'remove',
          name: removed.name,
        });
      }
    }
    setState((prev) => ({ ...prev, dockerVolumes: volumes }));
  };

  const handleUpdateDockerNetworks = (networks: DockerNetwork[]) => {
    if (connectionMode === 'live-host') {
      const added = networks.find((n) => !state.dockerNetworks.some((p) => p.id === n.id));
      const removed = state.dockerNetworks.find((p) => !networks.some((n) => n.id === p.id));
      if (added) {
        void runLiveAction('docker_network_action', {
          subAction: 'create',
          name: added.name,
          driver: added.driver,
          subnet: added.subnet,
        });
      } else if (removed) {
        void runLiveAction('docker_network_action', {
          subAction: 'remove',
          name: removed.name,
        });
      }
    }
    setState((prev) => ({ ...prev, dockerNetworks: networks }));
  };

  const handleUpdateK3s = (k3s: K3sClusterConfig) => {
    if (connectionMode === 'live-host') {
      for (const nextW of k3s.workloads) {
        const prevW = state.k3s.workloads.find((w) => w.id === nextW.id);
        if (prevW && prevW.replicas !== nextW.replicas) {
          void runLiveAction('k3s_scale_workload', {
            namespace: nextW.namespace,
            name: nextW.name,
            replicas: nextW.replicas,
          });
        }
      }
    }
    setState((prev) => ({ ...prev, k3s }));
  };

  const handleToggleContainerRuntime = async (runtime: 'docker' | 'k3s', enabled: boolean) => {
    if (connectionMode === 'live-host') {
      const ok = await runLiveAction('toggle_container_runtime', { runtime, enabled });
      if (ok && runtime === 'k3s') {
        setState((prev) => ({ ...prev, k3s: { ...prev.k3s, enabled } }));
      }
      return;
    }
    if (runtime === 'k3s') {
      setState((prev) => ({ ...prev, k3s: { ...prev.k3s, enabled } }));
    }
    notify(
      `${runtime === 'docker' ? 'Docker Engine' : 'K3s Kubernetes'} ${enabled ? 'aktiviert' : 'deaktiviert'} (Vorschau).`
    );
  };

  const handleUpdateLxdeContainers = (containers: LxdeContainer[]) => {
    if (connectionMode === 'live-host') {
      const added = containers.find((c) => !state.lxdeContainers.some((p) => p.id === c.id));
      const removed = state.lxdeContainers.find((p) => !containers.some((c) => c.id === p.id));
      if (added) {
        void runLiveAction('lxde_container_action', {
          subAction: 'create',
          name: added.name,
          image: added.image,
          webPort: added.webVncPort,
        });
      } else if (removed) {
        void runLiveAction('lxde_container_action', {
          subAction: 'rm',
          name: removed.name,
        });
      } else {
        for (const next of containers) {
          const prev = state.lxdeContainers.find((p) => p.id === next.id);
          if (prev && prev.status !== next.status) {
            void runLiveAction('lxde_container_action', {
              subAction: next.status === 'running' ? 'start' : 'stop',
              name: next.name,
            });
          }
        }
      }
    }
    setState((prev) => ({ ...prev, lxdeContainers: containers }));
  };

  const handleUpdateKvmVms = (vms: KvmVirtualMachine[]) => {
    if (connectionMode === 'live-host') {
      const added = vms.find((v) => !state.kvmVms.some((p) => p.id === v.id));
      const removed = state.kvmVms.find((p) => !vms.some((v) => v.id === p.id));
      if (added) {
        void runLiveAction('kvm_vm_action', {
          vmName: added.name,
          subAction: 'create',
          vcpus: added.vcpus,
          ramGb: added.ramGb,
          diskSizeGb: added.diskSizeGb,
          bridge: added.bridge,
          uefiOvmf: added.uefiOvmf,
        });
      } else if (removed) {
        void runLiveAction('kvm_vm_action', {
          vmName: removed.name,
          subAction: 'undefine',
        });
      } else {
        for (const nextVm of vms) {
          const prevVm = state.kvmVms.find((v) => v.id === nextVm.id);
          if (prevVm && prevVm.status !== nextVm.status) {
            void runLiveAction('kvm_vm_action', {
              vmName: nextVm.name,
              subAction: nextVm.status === 'running' ? 'start' : 'shutdown',
            });
          }
        }
      }
      void runLiveAction('save_host_state_section', { section: 'kvmVms', value: vms });
    }
    setState((prev) => ({ ...prev, kvmVms: vms }));
  };

  const handleUpdateLmSensors = (cfg: LmSensorsConfig) => {
    if (connectionMode === 'live-host') {
      cfg.fans.forEach((nextFan) => {
        const prevFan = state.lmSensors.fans.find((f) => f.id === nextFan.id);
        if (prevFan && prevFan.pwmPct !== nextFan.pwmPct) {
          if (!nextFan.hwmonPath || !/^\/sys\/class\/hwmon\/hwmon\d+\/pwm\d+$/.test(nextFan.hwmonPath)) {
            notify(`Lüfter „${nextFan.label}“ besitzt keinen schreibbaren Linux-hwmon-PWM-Kanal (BIOS/IPMI-gesteuert).`);
            return;
          }
          const pwmValue = Math.round((Math.min(100, Math.max(0, nextFan.pwmPct)) / 100) * 255);
          void runLiveAction('set_pwm_fan', {
            hwmonPath: nextFan.hwmonPath,
            pwmValue,
          });
        }
      });
    }
    setState((prev) => ({ ...prev, lmSensors: cfg }));
  };

  const handleUpdateNvmeAlerting = (cfg: NvmeAlertingConfig) => {
    if (connectionMode === 'live-host') {
      const prevLogLen = state.nvmeAlerting.emailDispatchLog?.length ?? 0;
      const nextLogLen = cfg.emailDispatchLog?.length ?? 0;
      const smtpChanged =
        cfg.smtp.enabled !== state.nvmeAlerting.smtp.enabled ||
        cfg.smtp.host !== state.nvmeAlerting.smtp.host ||
        cfg.smtp.port !== state.nvmeAlerting.smtp.port;
      if (smtpChanged || nextLogLen > prevLogLen) {
        const firstRecipient = cfg.smtp.recipients[0] || '';
        const smartdConf = [
          '# ArctisOS smartd.conf',
          `DEVICESCAN -a -o on -S on -n standby,q -W 4,${state.lmSensors.alertThresholds.nvmeWarnC},${state.lmSensors.alertThresholds.nvmeCritC}${firstRecipient ? ` -m ${firstRecipient}` : ''}`,
          '',
        ].join('\n');
        const msmtpConf = cfg.smtp.host
          ? [
              'defaults',
              'auth on',
              `tls ${cfg.smtp.tlsMode === 'Keine' ? 'off' : 'on'}`,
              `tls_starttls ${cfg.smtp.tlsMode === 'STARTTLS' ? 'on' : 'off'}`,
              'account default',
              `host ${cfg.smtp.host}`,
              `port ${cfg.smtp.port}`,
              `from ${cfg.smtp.fromAddress}`,
              `user ${cfg.smtp.username}`,
              '',
            ].join('\n')
          : '';
        void runLiveAction('apply_smartd_mail_config', {
          smartdConf,
          msmtpConf,
          testRecipient: nextLogLen > prevLogLen ? firstRecipient : '',
        });
      }
      void runLiveAction('save_host_state_section', { section: 'nvmeAlerting', value: cfg });
    }
    setState((prev) => ({ ...prev, nvmeAlerting: cfg }));
  };

  // Hypervisor Guest Profile Handlers
  const handleSelectHypervisor = (platform: HypervisorPlatform) => {
    if (connectionMode === 'live-host') {
      void runLiveAction('operations_action', {
        subsystem: 'hypervisor',
        platform,
      });
    }
    setState((prev) => ({ ...prev, activeHypervisor: platform }));
    notify(`Hypervisor-Client-Profil auf ${platform} umgestellt.`);
  };

  const handleToggleHypervisorDaemon = (platform: HypervisorPlatform, serviceName: string) => {
    if (connectionMode === 'live-host') {
      const profile = state.hypervisorProfiles[platform];
      const daemon = profile?.daemons.find((d) => d.serviceName === serviceName);
      if (daemon) {
        const cleanUnit = serviceName.replace(/\.service$/, '');
        void runLiveAction('service_action', {
          service: cleanUnit,
          subAction: daemon.enabled ? 'stop' : 'start',
        });
      }
    }
    setState((prev) => {
      const profile = prev.hypervisorProfiles[platform];
      return {
        ...prev,
        hypervisorProfiles: {
          ...prev.hypervisorProfiles,
          [platform]: {
            ...profile,
            daemons: profile.daemons.map((d) =>
              d.serviceName === serviceName
                ? { ...d, enabled: !d.enabled, active: !d.enabled }
                : d
            ),
          },
        },
      };
    });
  };

  const handleToggleHypervisorOption = (
    platform: HypervisorPlatform,
    key: 'quiesceFsFreeze' | 'timeSync' | 'memoryBallooning'
  ) => {
    const currentVal = state.hypervisorProfiles[platform][key];
    if (connectionMode === 'live-host') {
      void runLiveAction('hypervisor_option_action', {
        option: key,
        enabled: !currentVal,
      });
    }
    setState((prev) => {
      const profile = prev.hypervisorProfiles[platform];
      return {
        ...prev,
        hypervisorProfiles: {
          ...prev.hypervisorProfiles,
          [platform]: { ...profile, [key]: !profile[key] },
        },
      };
    });
  };

  // Operations (USV, SNMP, IPMI, ACME) Handlers
  const handleUpdateUps = (cfg: UpsNutConfig) => {
    if (connectionMode === 'live-host') {
      if (cfg.enabled !== state.upsNut.enabled) {
        void runLiveAction('operations_action', {
          subsystem: 'nut',
          subAction: cfg.enabled ? 'enable' : 'stop',
          configText: `[${cfg.upsName}]\n  driver = ${cfg.driver}\n  port = ${cfg.port}\n  desc = "${cfg.model}"\n`,
        });
      }
      void runLiveAction('save_host_state_section', { section: 'upsNut', value: cfg });
    }
    setState((prev) => ({ ...prev, upsNut: cfg }));
  };

  const handleUpdateSnmp = (cfg: SnmpConfig) => {
    if (connectionMode === 'live-host') {
      if (cfg.enabled !== state.snmp.enabled) {
        void runLiveAction('operations_action', {
          subsystem: 'snmp',
          subAction: cfg.enabled ? 'enable' : 'stop',
          configText: `sysLocation ${cfg.sysLocation}\nsysContact ${cfg.sysContact}\nagentAddress udp:${cfg.port}\n`,
        });
      }
      void runLiveAction('save_host_state_section', { section: 'snmp', value: cfg });
    }
    setState((prev) => ({ ...prev, snmp: cfg }));
  };

  const handleUpdateIpmi = (cfg: IpmiConfig) => {
    if (connectionMode === 'live-host' && cfg.powerState !== state.ipmi.powerState) {
      void runLiveAction('operations_action', {
        subsystem: 'ipmi',
        subAction: cfg.powerState === 'ON' ? 'on' : 'soft',
      });
    }
    setState((prev) => ({ ...prev, ipmi: cfg }));
  };

  const handleUpdateLetsEncrypt = (cfg: LetsEncryptConfig) => {
    if (connectionMode === 'live-host') {
      if (cfg.certificates.length > state.letsEncrypt.certificates.length) {
        const added = cfg.certificates.find(
          (c) => !state.letsEncrypt.certificates.some((p) => p.id === c.id)
        );
        if (added) {
          void runLiveAction('letsencrypt_action', {
            subAction: 'issue',
            domain: added.domain,
            email: cfg.email,
          });
        }
      } else if (cfg.enabled !== state.letsEncrypt.enabled && cfg.enabled) {
        void runLiveAction('letsencrypt_action', { subAction: 'renew' });
      }
      void runLiveAction('save_host_state_section', { section: 'letsEncrypt', value: cfg });
    }
    setState((prev) => ({ ...prev, letsEncrypt: cfg }));
  };

  // Identity, ACL, 2FA, PQC & ISO Handlers
  const handleAddUser = (user: NasUser) => {
    if (connectionMode === 'live-host') {
      void runLiveAction('create_user', {
        username: user.username,
        fullName: user.fullName,
      });
      return;
    }
    setState((prev) => ({ ...prev, users: [user, ...prev.users] }));
    notify(`Benutzer "${user.username}" erstellt.`);
  };

  const handleToggleUserActive = (userId: string) => {
    const targetUser = state.users.find((u) => u.id === userId);
    if (connectionMode === 'live-host' && targetUser) {
      void runLiveAction('user_account_action', {
        username: targetUser.username,
        subAction: targetUser.active ? 'lock' : 'unlock',
      });
      return;
    }
    setState((prev) => ({
      ...prev,
      users: prev.users.map((u) => (u.id === userId ? { ...u, active: !u.active } : u)),
    }));
  };

  const handleUpdateAcl = (entries: AclEntry[]) => {
    if (connectionMode === 'live-host') {
      if (entries.length > state.aclEntries.length) {
        const added = entries.find((e) => !state.aclEntries.some((p) => p.id === e.id));
        if (added) {
          const perms = `${added.read ? 'r' : ''}${added.write ? 'w' : ''}${added.execute ? 'x' : ''}` || '---';
          void runLiveAction('apply_posix_acl', {
            path: added.targetPath,
            principalType: added.principalType === 'Gruppe' ? 'group' : 'user',
            principal: added.principalName,
            perms: ['rwx', 'rx', 'r', '---'].includes(perms) ? perms : 'rx',
            recursive: added.inheritFlags !== 'none',
          });
        }
      }
      void runLiveAction('save_host_state_section', { section: 'aclEntries', value: entries });
    }
    setState((prev) => ({ ...prev, aclEntries: entries }));
  };

  const handleUpdateDirectoryServices = (cfg: DirectoryServicesConfig) => {
    if (connectionMode === 'live-host') {
      const mode = cfg.adKerberos.enabled
        ? 'Active Directory'
        : cfg.ldap.enabled
        ? 'LDAP'
        : 'Standalone';
      void runLiveAction('directory_service_action', {
        mode,
        domain: cfg.adKerberos.domain || cfg.ldap.baseDn,
      });
      void runLiveAction('save_host_state_section', { section: 'directoryServices', value: cfg });
    }
    setState((prev) => ({ ...prev, directoryServices: cfg }));
  };

  const handleUpdateTwoFactor = (cfg: TwoFactorConfig) => {
    if (connectionMode === 'live-host') {
      void runLiveAction('two_factor_action', {
        enabled: cfg.enabled,
        enforceAdmin: cfg.requireForAdmins,
        pamSshdEnabled: cfg.requireForSsh,
        enrolledUsers: cfg.enrolledUsers,
      });
    }
    setState((prev) => ({ ...prev, twoFactor: cfg }));
  };

  const handleUpdatePqcSecurity = (cfg: PqcSecurityConfig) => {
    if (connectionMode === 'live-host') {
      void runLiveAction('pqc_security_action', {
        sshHybridKexEnabled: cfg.sshPqcKex,
        tlsHybridKemEnabled: cfg.tlsPqcHybrid,
      });
      void runLiveAction('save_host_state_section', { section: 'pqcSecurity', value: cfg });
    }
    setState((prev) => ({ ...prev, pqcSecurity: cfg }));
  };

  const handleUpdateIsoConfig = (cfg: IsoBuilderConfig) => {
    if (connectionMode === 'live-host') {
      void runLiveAction('save_host_state_section', { section: 'isoConfig', value: cfg });
    }
    setState((prev) => ({ ...prev, isoConfig: cfg }));
  };

  const handleUpdateIscsiTargets = (targets: IscsiTarget[]) => {
    if (connectionMode === 'live-host') {
      const added = targets.find((t) => !state.iscsiTargets.some((p) => p.id === t.id));
      const removed = state.iscsiTargets.find((p) => !targets.some((t) => t.id === p.id));
      if (added) {
        void runLiveAction('iscsi_apply_target', {
          subAction: 'create',
          iqn: added.iqn,
        });
      } else if (removed) {
        void runLiveAction('iscsi_apply_target', {
          subAction: 'delete',
          iqn: removed.iqn,
        });
      } else {
        for (const next of targets) {
          const prev = state.iscsiTargets.find((t) => t.id === next.id);
          if (prev && prev.enabled !== next.enabled) {
            void runLiveAction('iscsi_apply_target', {
              subAction: 'toggle',
              iqn: next.iqn,
              enabled: next.enabled,
            });
          }
        }
      }
      void runLiveAction('save_host_state_section', { section: 'iscsiTargets', value: targets });
    }
    setState((prev) => ({ ...prev, iscsiTargets: targets }));
  };

  const handleUpdateZfsEncryptedDatasets = (datasets: ZfsEncryptedDataset[]) => {
    if (connectionMode === 'live-host') {
      for (const next of datasets) {
        const prev = state.zfsEncryptedDatasets.find((d) => d.id === next.id);
        if (prev && prev.keyStatus === 'available' && next.keyStatus === 'unavailable') {
          void runLiveAction('zfs_encryption_action', {
            dataset: next.dataset,
            subAction: 'unload_key',
          });
        }
      }
    }
    setState((prev) => ({ ...prev, zfsEncryptedDatasets: datasets }));
  };

  const handleUpdateIommuConfig = (cfg: IommuConfig) => {
    if (connectionMode === 'live-host') {
      void runLiveAction('apply_iommu_config', {
        enabled: cfg.iommuEnabled,
        cpuVendor: cfg.cpuVendor === 'amd' ? 'AMD' : 'Intel',
        passthroughMode: cfg.iommuPt,
        acsOverride: cfg.acsOverride,
      });
    }
    setState((prev) => ({ ...prev, iommuConfig: cfg }));
  };

  const handleUpdateIommuGroups = (groups: IommuGroup[]) => {
    if (connectionMode === 'live-host') {
      const boundIds = groups.flatMap((g) =>
        g.devices.filter((d) => d.vfioBound).map((d) => d.vendorDeviceId)
      );
      void runLiveAction('apply_iommu_vfio', { pciIds: boundIds });
    }
    setState((prev) => ({ ...prev, iommuGroups: groups }));
  };

  const handleUpdateWormLocks = (locks: WormSnapshotLock[]) => {
    if (connectionMode === 'live-host') {
      const added = locks.find((l) => !state.wormLocks.some((p) => p.id === l.id));
      if (added) {
        void runLiveAction('zfs_worm_hold', {
          dataset: added.dataset,
          snapshotName: added.snapshotName,
          tag: added.holdTag,
          release: false,
        });
      }
      const removed = state.wormLocks.find((p) => !locks.some((l) => l.id === p.id));
      if (removed) {
        void runLiveAction('zfs_worm_hold', {
          dataset: removed.dataset,
          snapshotName: removed.snapshotName,
          tag: removed.holdTag,
          release: true,
        });
      }
      void runLiveAction('save_host_state_section', { section: 'wormLocks', value: locks });
    }
    setState((prev) => ({ ...prev, wormLocks: locks }));
  };

  const handleUpdateRansomwareGuard = (cfg: RansomwareGuardConfig) => {
    if (connectionMode === 'live-host') {
      if (cfg.quarantinedShares.length !== state.ransomwareGuard.quarantinedShares.length) {
        void runLiveAction('ransomware_quarantine', {
          enable: cfg.quarantinedShares.length > 0,
        });
      }
      void runLiveAction('save_host_state_section', { section: 'ransomwareGuard', value: cfg });
    }
    setState((prev) => ({ ...prev, ransomwareGuard: cfg }));
  };

  const handleRestoreFullState = async (restored: NasState | Record<string, unknown>) => {
    const targetVersion = liveInventory?.apiVersion ?? ARCTIS_CURRENT_VERSION;
    const versionCheck = checkBackupRestoreCompatibility(restored, targetVersion);
    if (!versionCheck.allowed) {
      notify(versionCheck.reason);
      throw new Error(versionCheck.reason);
    }
    if (connectionMode === 'live-host') {
      try {
        const res = await executeHostAction(adminToken, 'restore_host_config', {
          config: restored,
        });
        notify(res.message);
        await refreshLiveHost(true, true);
      } catch (err) {
        if (err instanceof Error && (err.message === 'AUTH_REQUIRED' || err.message === 'ROOT_CONTEXT_REQUIRED')) {
          setAdminModalOpen(true);
          notify('Für den System-Restore sind Admin-Login und Root-Kontext (sudo -i) erforderlich.');
        } else {
          notify(`Restore fehlgeschlagen: ${err instanceof Error ? err.message : 'Unbekannter Fehler'}`);
        }
        throw err;
      }
      return;
    }
    const maybeNas = restored as Partial<NasState> & { nasConfig?: Partial<NasState> };
    const merged = maybeNas.nasConfig ? { ...state, ...maybeNas.nasConfig } : restored;
    setState(mergeWithDefaults(merged as Partial<NasState>));
  };

  const handleResetDefaults = async (confirmPhrase: string) => {
    const expectedPhrase = `RESET ${state.hostname}`;
    if (confirmPhrase.trim() !== expectedPhrase) {
      notify(`Sicherheitsprüfung fehlgeschlagen: Bitte exakt „${expectedPhrase}“ eingeben.`);
      return;
    }
    if (connectionMode === 'live-host') {
      try {
        const res = await executeHostAction(adminToken, 'factory_reset', {
          confirmPhrase: confirmPhrase.trim(),
        });
        notify(res.message);
        try {
          window.localStorage.removeItem(FIRST_RUN_PREVIEW_KEY);
        } catch {
          // Ignore storage errors
        }
        setFirstRunStatus((prev) => (prev ? { ...prev, completed: false, completedAt: null } : prev));
        setActiveSection('dashboard');
        await refreshLiveHost(true, true);
        setFirstRunOpen(true);
      } catch (err) {
        if (err instanceof Error && (err.message === 'AUTH_REQUIRED' || err.message === 'ROOT_CONTEXT_REQUIRED')) {
          setAdminModalOpen(true);
          notify('Werkseinstellungen erfordern Admin-Anmeldung & Root-Kontext (sudo -i).');
        } else {
          notify(`Werkseinstellungen fehlgeschlagen: ${err instanceof Error ? err.message : 'Unbekannter Fehler'}`);
        }
      }
      return;
    }
    setState(INITIAL_NAS_STATE);
    try {
      window.localStorage.removeItem(STORAGE_KEY);
      window.localStorage.removeItem(FIRST_RUN_PREVIEW_KEY);
    } catch {
      // Ignore storage errors
    }
    setFirstRunStatus((prev) => (prev ? { ...prev, completed: false, completedAt: null } : prev));
    setActiveSection('dashboard');
    setFirstRunOpen(true);
    notify('Werkseinstellungen wiederhergestellt — Ersteinrichtungsassistent wird gestartet.');
  };

  const handleCompleteFirstRun = (result: FirstRunApplyResult) => {
    setFirstRunOpen(false);
    try {
      window.localStorage.setItem(FIRST_RUN_PREVIEW_KEY, 'true');
    } catch {
      // Ignore
    }
    setFirstRunStatus((prev) =>
      prev ? { ...prev, completed: true, authConfigured: true, completedAt: new Date().toISOString() } : prev
    );
    setState((prev) => ({
      ...prev,
      hostname: result.hostname || prev.hostname,
      isoConfig: {
        ...prev.isoConfig,
        timezone: result.timezone || prev.isoConfig.timezone,
        keymap: result.keymap || prev.isoConfig.keymap,
        locale: result.locale || prev.isoConfig.locale,
      },
      users: result.createdUser ? [result.createdUser, ...prev.users] : prev.users,
      pools: result.createdPool ? [result.createdPool, ...prev.pools] : prev.pools,
      smbShares: result.createdShare ? [result.createdShare, ...prev.smbShares] : prev.smbShares,
    }));
    if (connectionMode === 'live-host') {
      void refreshLiveHost(true, true);
    }
    notify(`Ersteinrichtung für „${result.hostname}“ abgeschlossen — willkommen bei ArctisOS.`);
  };

  const handleSkipFirstRun = () => {
    setFirstRunOpen(false);
    try {
      window.localStorage.setItem(FIRST_RUN_PREVIEW_KEY, 'true');
    } catch {
      // Ignore
    }
  };

  const handleSelectSection = (section: NavSectionId, subTab?: string) => {
    setMobileConsoleOpen(false);
    setActiveSection(section);
    setSectionSubTab(subTab ? { section, subTab } : null);
  };

  return (
    <>
    <Layout
      state={state}
      activeSection={activeSection}
      onSelectSection={handleSelectSection}
      darkMode={darkMode}
      onToggleDarkMode={() => setDarkMode((d) => !d)}
      onOpenFirstRun={() => {
        setMobileConsoleOpen(false);
        setFirstRunOpen(true);
      }}
      onOpenWorkflowWizard={(wf) => {
        setMobileConsoleOpen(false);
        setWorkflowWizard({ open: true, workflow: wf || 'safe-update' });
      }}
      connectionMode={connectionMode}
      adminToken={adminToken}
      isAdminAuthenticated={Boolean(adminToken && authStatus?.authenticated)}
      sessionUser={authStatus?.sessionUser ?? authStatus?.webUser ?? null}
      rootContext={Boolean(authStatus?.rootContext)}
      onOpenAdminModal={() => setAdminModalOpen(true)}
      onRefreshLiveHost={() => void refreshLiveHost(true, false)}
      mobileConsoleOpen={mobileConsoleOpen}
      onOpenMobileConsole={() => setMobileConsoleOpen((prev) => !prev)}
      onCloseMobileConsole={() => setMobileConsoleOpen(false)}
      globalConsoleOpen={globalConsoleOpen}
      onToggleGlobalConsole={() => setGlobalConsoleOpen((prev) => !prev)}
      privateCloudMode={privateCloudMode}
      onTogglePrivateCloudMode={() => {
        setMobileConsoleOpen(false);
        setPrivateCloudMode((prev) => {
          const next = !prev;
          try {
            window.localStorage.setItem(PRIVATE_CLOUD_KEY, next ? 'true' : 'false');
          } catch {
            // Ignore
          }
          return next;
        });
        setActiveSection('dashboard');
      }}
      sseStatus={sseStatus}
      onNotify={notify}
      splitSection={splitSection}
      onChangeSplitSection={setSplitSection}
      splitSecondaryContent={
        splitSection ? (
          <ViewErrorBoundary sectionKey={`split-${splitSection}`}>
            <Suspense
              fallback={
                <div className="p-6 text-xs font-mono text-slate-500 dark:text-slate-400">
                  Split-Modul wird geladen…
                </div>
              }
            >
              {(() => {
                const sec = splitSection;
                if (sec === 'dashboard') {
                  return (
                    <DashboardView
                      state={state}
                      onNavigate={(s, sub) => setSplitSection(s)}
                      connectionMode={connectionMode}
                      liveInventory={liveInventory}
                      adminToken={adminToken}
                      isAdminAuthenticated={Boolean(adminToken && authStatus?.authenticated)}
                      onRefreshLiveHost={() => void refreshLiveHost(true, false)}
                      onOpenAdminModal={() => setAdminModalOpen(true)}
                      onOpenFirstRun={() => setFirstRunOpen(true)}
                      onOpenWorkflowWizard={(wf) =>
                        setWorkflowWizard({ open: true, workflow: wf || 'safe-update' })
                      }
                      onNotify={notify}
                      onServiceAction={handleServiceAction}
                      onRepairK3s={handleRepairK3s}
                    />
                  );
                }
                if (sec === 'sensors') {
                  return (
                    <HardwareSensorsView
                      state={state}
                      onUpdateLmSensors={handleUpdateLmSensors}
                      onUpdateNvmeAlerting={handleUpdateNvmeAlerting}
                      onNotify={notify}
                      onOpenSmartCtl={() => setSplitSection('smartctl')}
                      initialTab={sensorsInitialTab}
                      connectionMode={connectionMode}
                      adminToken={adminToken}
                      onRequireAuth={() => setAdminModalOpen(true)}
                      onRefreshHost={() => refreshLiveHost(true, true)}
                    />
                  );
                }
                if (sec === 'grafana') {
                  return (
                    <GrafanaExplorerView
                      state={state}
                      onNotify={notify}
                      connectionMode={connectionMode}
                      adminToken={adminToken}
                      onRequireAuth={() => setAdminModalOpen(true)}
                    />
                  );
                }
                if (sec === 'storage') {
                  return (
                    <StoragePoolsView
                      state={state}
                      onAddPool={handleAddPool}
                      onTriggerScrub={handleTriggerScrub}
                      onToggleCompression={handleToggleCompression}
                      onUpdateZfsSpecialVdevs={handleUpdateZfsSpecialVdevs}
                      onUpdateMdRaidArrays={handleUpdateMdRaidArrays}
                      onUpdateMergerFsPools={handleUpdateMergerFsPools}
                      onUpdateSnapRaid={handleUpdateSnapRaid}
                      onUpdateIscsiTargets={handleUpdateIscsiTargets}
                      onUpdateZfsEncryptedDatasets={handleUpdateZfsEncryptedDatasets}
                      onUpdateBitwardenCli={handleUpdateBitwardenCli}
                      onUpdateVeraCryptContainers={handleUpdateVeraCryptContainers}
                      onUpdateForeignMounts={handleUpdateForeignMounts}
                      onCompleteImportJob={handleCompleteImportJob}
                      onAddSmbShare={handleAddSmbShare}
                      onNotify={notify}
                      connectionMode={connectionMode}
                      adminToken={adminToken}
                      onRequireAuth={() => setAdminModalOpen(true)}
                      onRefreshLiveHost={() => void refreshLiveHost(true, true)}
                    />
                  );
                }
                if (sec === 'smartctl') {
                  return (
                    <SmartCtlView
                      state={state}
                      onRunSelfTest={handleRunSelfTest}
                      onUpdateNvmeAlerting={handleUpdateNvmeAlerting}
                      onUpdateMaintenanceCalendar={handleUpdateMaintenanceCalendar}
                      onNotify={notify}
                      onOpenAlertRules={() => setSplitSection('sensors')}
                      connectionMode={connectionMode}
                      adminToken={adminToken}
                      onRequireAuth={() => setAdminModalOpen(true)}
                    />
                  );
                }
                if (sec === 'snapshots') {
                  return (
                    <SnapshotsView
                      state={state}
                      onCreateSnapshot={handleCreateSnapshot}
                      onDeleteSnapshot={handleDeleteSnapshot}
                      onRollbackSnapshot={handleRollbackSnapshot}
                      onToggleSchedule={handleToggleSchedule}
                      onAddSchedule={handleAddSchedule}
                      onUpdateSchedule={handleUpdateSchedule}
                      onDeleteSchedule={handleDeleteSchedule}
                      onUpdateBootEnvironments={handleUpdateBootEnvironments}
                      onUpdateWormLocks={handleUpdateWormLocks}
                      onUpdateRansomwareGuard={handleUpdateRansomwareGuard}
                      onNotify={notify}
                      connectionMode={connectionMode}
                      adminToken={adminToken}
                      onRequireAuth={() => setAdminModalOpen(true)}
                    />
                  );
                }
                if (sec === 'files') {
                  return (
                    <FileManagerView
                      state={state}
                      connectionMode={connectionMode}
                      adminToken={adminToken}
                      onRequireAuth={() => setAdminModalOpen(true)}
                      onNotify={notify}
                    />
                  );
                }
                if (sec === 'shares') {
                  return (
                    <SharesView
                      state={state}
                      onUpdateSmbMultichannel={handleUpdateSmbMultichannel}
                      onToggleSmbShare={handleToggleSmbShare}
                      onAddSmbShare={handleAddSmbShare}
                      onUpdateSmbShare={handleUpdateSmbShare}
                      onDeleteSmbShare={handleDeleteSmbShare}
                      onUpdateNfsGlobal={handleUpdateNfsGlobal}
                      onToggleNfsExport={handleToggleNfsExport}
                      onAddNfsExport={handleAddNfsExport}
                      onUpdateNfsExport={handleUpdateNfsExport}
                      onDeleteNfsExport={handleDeleteNfsExport}
                      onUpdateSftps={handleUpdateSftps}
                      onManageSftpAccount={handleManageSftpAccount}
                      onUpdateS3={handleUpdateS3}
                      onUpdateWebDav={handleUpdateWebDav}
                      onUpdateTimeMachine={handleUpdateTimeMachine}
                      onUpdateAfp={handleUpdateAfp}
                      onUpdateDlna={handleUpdateDlna}
                      onNotify={notify}
                      connectionMode={connectionMode}
                      adminToken={adminToken}
                      onRequireAuth={() => setAdminModalOpen(true)}
                    />
                  );
                }
                if (sec === 'pxe') {
                  return (
                    <PxeServerView
                      state={state}
                      onUpdatePxe={handleUpdatePxe}
                      onNotify={notify}
                      connectionMode={connectionMode}
                      adminToken={adminToken}
                      onRequireAuth={() => setAdminModalOpen(true)}
                    />
                  );
                }
                if (sec === 'backups') {
                  return (
                    <CloudBackupView
                      state={state}
                      connectionMode={connectionMode}
                      adminToken={adminToken}
                      onRequireAuth={() => setAdminModalOpen(true)}
                      onRunBackupJob={handleRunBackupJob}
                      onToggleBackupJob={handleToggleBackupJob}
                      onAddBackupJob={handleAddBackupJob}
                      onUpdateCloudBackups={handleUpdateCloudBackups}
                      onDeleteBackupJob={handleDeleteBackupJob}
                      onUpdateRestoreDrills={handleUpdateRestoreDrills}
                      onUpdateUsbCopy={handleUpdateUsbCopy}
                      onUpdateZfsReplications={handleUpdateZfsReplications}
                      onRunZfsReplication={handleRunZfsReplication}
                      onUpdateRsyncJobs={handleUpdateRsyncJobs}
                      onRunRsyncJob={handleRunRsyncJob}
                      onUpdateSyncthing={handleUpdateSyncthing}
                      onNotify={notify}
                    />
                  );
                }
                if (sec === 'network') {
                  return (
                    <NetworkVpnView
                      state={state}
                      onUpdateMtu={handleUpdateMtu}
                      onToggleNicDriverAutoload={handleToggleNicDriverAutoload}
                      onUpdateWireGuard={handleUpdateWireGuard}
                      onUpdateWireGuardClients={handleUpdateWireGuardClients}
                      onUpdateTailscale={handleUpdateTailscale}
                      onUpdateOpenVpnClients={handleUpdateOpenVpnClients}
                      onUpdateNetworkBonds={handleUpdateNetworkBonds}
                      onUpdateNetworkVlans={handleUpdateNetworkVlans}
                      onUpdateIntrusionPrevention={handleUpdateIntrusionPrevention}
                      onNotify={notify}
                      connectionMode={connectionMode}
                      adminToken={adminToken}
                      onRequireAuth={() => setAdminModalOpen(true)}
                      onRefreshLiveHost={() => void refreshLiveHost(true, true)}
                    />
                  );
                }
                if (sec === 'docker') {
                  return (
                    <DockerView
                      state={state}
                      onContainerAction={handleContainerAction}
                      onAddContainer={handleAddContainer}
                      onDeleteContainer={handleDeleteContainer}
                      onUpdateStacks={handleUpdateDockerStacks}
                      onUpdateImages={handleUpdateDockerImages}
                      onUpdateVolumes={handleUpdateDockerVolumes}
                      onUpdateNetworks={handleUpdateDockerNetworks}
                      onUpdateK3s={handleUpdateK3s}
                      onUpdateLxdeContainers={handleUpdateLxdeContainers}
                      onUpdateKvmVms={handleUpdateKvmVms}
                      onUpdateIommuConfig={handleUpdateIommuConfig}
                      onUpdateIommuGroups={handleUpdateIommuGroups}
                      onUpdateAppStore={handleUpdateAppStore}
                      onNotify={notify}
                      connectionMode={connectionMode}
                      adminToken={adminToken}
                      onRequireAuth={() => setAdminModalOpen(true)}
                      dockerServiceActive={
                        connectionMode === 'live-host'
                          ? liveInventory?.services?.docker === 'active'
                          : state.dockerContainers.some((c) => c.status === 'running')
                      }
                      k3sServiceActive={
                        connectionMode === 'live-host'
                          ? liveInventory?.services?.k3s === 'active'
                          : state.k3s.enabled
                      }
                      onToggleContainerRuntime={handleToggleContainerRuntime}
                    />
                  );
                }
                if (sec === 'virtualization') {
                  return (
                    <VirtualizationView
                      state={state}
                      onSelectHypervisor={handleSelectHypervisor}
                      onToggleHypervisorDaemon={handleToggleHypervisorDaemon}
                      onToggleHypervisorOption={handleToggleHypervisorOption}
                      onNotify={notify}
                      connectionMode={connectionMode}
                      adminToken={adminToken}
                      onRequireAuth={() => setAdminModalOpen(true)}
                    />
                  );
                }
                if (sec === 'operations') {
                  return (
                    <OperationsView
                      state={state}
                      onUpdateUps={handleUpdateUps}
                      onUpdateSnmp={handleUpdateSnmp}
                      onUpdateIpmi={handleUpdateIpmi}
                      onUpdateLetsEncrypt={handleUpdateLetsEncrypt}
                      onUpdatePowerManagement={handleUpdatePowerManagement}
                      onUpdatePushNotifications={handleUpdatePushNotifications}
                      onUpdatePowerSchedule={handleUpdatePowerSchedule}
                      onNotify={notify}
                      connectionMode={connectionMode}
                      adminToken={adminToken}
                      onRequireAuth={() => setAdminModalOpen(true)}
                    />
                  );
                }
                if (sec === 'security') {
                  return (
                    <SecurityDefenseView
                      state={state}
                      connectionMode={connectionMode}
                      adminToken={adminToken}
                      onRequireAuth={() => setAdminModalOpen(true)}
                      onNotify={notify}
                    />
                  );
                }
                if (sec === 'identity') {
                  return (
                    <IdentityAccessView
                      state={state}
                      onAddUser={handleAddUser}
                      onToggleUserActive={handleToggleUserActive}
                      onUpdateAcl={handleUpdateAcl}
                      onUpdateDirectoryServices={handleUpdateDirectoryServices}
                      onUpdateTwoFactor={handleUpdateTwoFactor}
                      onUpdateAuditConfig={handleUpdateAuditConfig}
                      onNotify={notify}
                      onNavigate={setSplitSection}
                      connectionMode={connectionMode}
                      adminToken={adminToken}
                      onRequireAuth={() => setAdminModalOpen(true)}
                    />
                  );
                }
                if (sec === 'updates') {
                  return (
                    <PacmanUpdatesView
                      state={state}
                      onUpdateKernel={handleUpdateKernel}
                      onAddBootEnvironment={handleAddBootEnvironment}
                      onNavigate={setSplitSection}
                      onNotify={notify}
                      connectionMode={connectionMode}
                      adminToken={adminToken}
                      onRequireAuth={() => setAdminModalOpen(true)}
                      onRefreshLiveHost={() => void refreshLiveHost(true, true)}
                    />
                  );
                }
                if (sec === 'terminal') {
                  return (
                    <WebTerminalView
                      state={state}
                      onNotify={notify}
                      connectionMode={connectionMode}
                      adminToken={adminToken}
                      onRequireAuth={() => setAdminModalOpen(true)}
                      consoleLocked={
                        connectionMode === 'live-host'
                          ? liveInventory?.services?.['arctis-console'] === 'active'
                          : true
                      }
                      bootSplashEnabled={
                        connectionMode === 'live-host'
                          ? liveInventory?.bootSplashEnabled ?? true
                          : true
                      }
                      onRefreshLiveHost={() => void refreshLiveHost(true, true)}
                      sessionUser={authStatus?.sessionUser ?? authStatus?.webUser ?? null}
                      rootContext={
                        connectionMode === 'live-host'
                          ? Boolean(authStatus?.rootContext)
                          : authStatus?.authenticated
                          ? Boolean(authStatus?.rootContext)
                          : true
                      }
                    />
                  );
                }
                if (sec === 'isobuilder' && connectionMode !== 'live-host') {
                  return (
                    <IsoBuilderView
                      state={state}
                      onUpdateIsoConfig={handleUpdateIsoConfig}
                      onNotify={notify}
                      connectionMode={connectionMode}
                      adminToken={adminToken}
                      onRequireAuth={() => setAdminModalOpen(true)}
                    />
                  );
                }
                return (
                  <SystemExportView
                    state={state}
                    onUpdatePqcSecurity={handleUpdatePqcSecurity}
                    onRestoreState={handleRestoreFullState}
                    onResetDefaults={handleResetDefaults}
                    onNotify={notify}
                    connectionMode={connectionMode}
                    adminToken={adminToken}
                    onRequireAuth={() => setAdminModalOpen(true)}
                    hostApiVersion={liveInventory?.apiVersion ?? ARCTIS_CURRENT_VERSION}
                  />
                );
              })()}
            </Suspense>
          </ViewErrorBoundary>
        ) : null
      }
    >
      <OfflineIndicator lastSyncedAt={lastTelemetryAt} />
      <ViewErrorBoundary sectionKey={activeSection}>
      <Suspense
        fallback={
          <div className="p-8 text-xs font-mono text-slate-500 dark:text-slate-400">
            Modul wird geladen…
          </div>
        }
      >
      {activeSection === 'dashboard' && privateCloudMode && (
        <PrivateCloudPortalPanel
          state={state}
          currentUsername={authStatus?.sessionUser || authStatus?.webUser || 'Familie'}
          onNavigate={(sec, sub) => handleSelectSection(sec, sub || undefined)}
          onExitPrivateCloud={() => {
            setPrivateCloudMode(false);
            try {
              window.localStorage.setItem(PRIVATE_CLOUD_KEY, 'false');
            } catch {
              // Ignore
            }
          }}
        />
      )}
      {activeSection === 'dashboard' && !privateCloudMode && (
        <DashboardView
          state={state}
          onNavigate={handleSelectSection}
          connectionMode={connectionMode}
          liveInventory={liveInventory}
          adminToken={adminToken}
          isAdminAuthenticated={Boolean(adminToken && authStatus?.authenticated)}
          onRefreshLiveHost={() => void refreshLiveHost(true, false)}
          onOpenAdminModal={() => setAdminModalOpen(true)}
          onOpenFirstRun={() => setFirstRunOpen(true)}
          onOpenWorkflowWizard={(wf) =>
            setWorkflowWizard({ open: true, workflow: wf || 'safe-update' })
          }
          onNotify={notify}
          onServiceAction={handleServiceAction}
          onRepairK3s={handleRepairK3s}
        />
      )}
      {activeSection === 'sensors' && (
        <HardwareSensorsView
          state={state}
          onUpdateLmSensors={handleUpdateLmSensors}
          onUpdateNvmeAlerting={handleUpdateNvmeAlerting}
          onNotify={notify}
          onOpenSmartCtl={() => setActiveSection('smartctl')}
          initialTab={sensorsInitialTab}
          initialSubTab={sectionSubTab?.section === 'sensors' ? sectionSubTab.subTab : null}
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={() => setAdminModalOpen(true)}
          onRefreshHost={() => refreshLiveHost(true, true)}
        />
      )}
      {activeSection === 'grafana' && (
        <GrafanaExplorerView
          state={state}
          onNotify={notify}
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={() => setAdminModalOpen(true)}
        />
      )}
      {activeSection === 'storage' && (
        <StoragePoolsView
          state={state}
          onAddPool={handleAddPool}
          onTriggerScrub={handleTriggerScrub}
          onToggleCompression={handleToggleCompression}
          onUpdateZfsSpecialVdevs={handleUpdateZfsSpecialVdevs}
          onUpdateMdRaidArrays={handleUpdateMdRaidArrays}
          onUpdateMergerFsPools={handleUpdateMergerFsPools}
          onUpdateSnapRaid={handleUpdateSnapRaid}
          onUpdateIscsiTargets={handleUpdateIscsiTargets}
          onUpdateZfsEncryptedDatasets={handleUpdateZfsEncryptedDatasets}
          onUpdateBitwardenCli={handleUpdateBitwardenCli}
          onUpdateVeraCryptContainers={handleUpdateVeraCryptContainers}
          onUpdateForeignMounts={handleUpdateForeignMounts}
          onCompleteImportJob={handleCompleteImportJob}
          onAddSmbShare={handleAddSmbShare}
          onNotify={notify}
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={() => setAdminModalOpen(true)}
          onRefreshLiveHost={() => void refreshLiveHost(true, true)}
          initialSubTab={sectionSubTab?.section === 'storage' ? sectionSubTab.subTab : null}
        />
      )}
      {activeSection === 'smartctl' && (
        <SmartCtlView
          state={state}
          onRunSelfTest={handleRunSelfTest}
          onUpdateNvmeAlerting={handleUpdateNvmeAlerting}
          onUpdateMaintenanceCalendar={handleUpdateMaintenanceCalendar}
          onNotify={notify}
          onOpenAlertRules={() => {
            setSensorsInitialTab('alerts');
            setActiveSection('sensors');
          }}
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={() => setAdminModalOpen(true)}
          initialSubTab={sectionSubTab?.section === 'smartctl' ? sectionSubTab.subTab : null}
        />
      )}
      {activeSection === 'snapshots' && (
        <SnapshotsView
          state={state}
          onCreateSnapshot={handleCreateSnapshot}
          onDeleteSnapshot={handleDeleteSnapshot}
          onRollbackSnapshot={handleRollbackSnapshot}
          onToggleSchedule={handleToggleSchedule}
          onAddSchedule={handleAddSchedule}
          onUpdateSchedule={handleUpdateSchedule}
          onDeleteSchedule={handleDeleteSchedule}
          onUpdateBootEnvironments={handleUpdateBootEnvironments}
          onUpdateWormLocks={handleUpdateWormLocks}
          onUpdateRansomwareGuard={handleUpdateRansomwareGuard}
          onNotify={notify}
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={() => setAdminModalOpen(true)}
          initialSubTab={sectionSubTab?.section === 'snapshots' ? sectionSubTab.subTab : null}
        />
      )}
      {activeSection === 'files' && (
        <FileManagerView
          state={state}
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={() => setAdminModalOpen(true)}
          onNotify={notify}
          initialSubTab={sectionSubTab?.section === 'files' ? sectionSubTab.subTab : null}
        />
      )}
      {activeSection === 'shares' && (
        <SharesView
          state={state}
          onUpdateSmbMultichannel={handleUpdateSmbMultichannel}
          onToggleSmbShare={handleToggleSmbShare}
          onAddSmbShare={handleAddSmbShare}
          onUpdateSmbShare={handleUpdateSmbShare}
          onDeleteSmbShare={handleDeleteSmbShare}
          onUpdateNfsGlobal={handleUpdateNfsGlobal}
          onToggleNfsExport={handleToggleNfsExport}
          onAddNfsExport={handleAddNfsExport}
          onUpdateNfsExport={handleUpdateNfsExport}
          onDeleteNfsExport={handleDeleteNfsExport}
          onUpdateSftps={handleUpdateSftps}
          onManageSftpAccount={handleManageSftpAccount}
          onUpdateS3={handleUpdateS3}
          onUpdateWebDav={handleUpdateWebDav}
          onUpdateTimeMachine={handleUpdateTimeMachine}
          onUpdateAfp={handleUpdateAfp}
          onUpdateDlna={handleUpdateDlna}
          onNotify={notify}
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={() => setAdminModalOpen(true)}
          initialSubTab={sectionSubTab?.section === 'shares' ? sectionSubTab.subTab : null}
        />
      )}
      {activeSection === 'pxe' && (
        <PxeServerView
          state={state}
          onUpdatePxe={handleUpdatePxe}
          onNotify={notify}
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={() => setAdminModalOpen(true)}
        />
      )}
      {activeSection === 'backups' && (
        <CloudBackupView
          state={state}
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={() => setAdminModalOpen(true)}
          onRunBackupJob={handleRunBackupJob}
          onToggleBackupJob={handleToggleBackupJob}
          onAddBackupJob={handleAddBackupJob}
          onUpdateCloudBackups={handleUpdateCloudBackups}
          onDeleteBackupJob={handleDeleteBackupJob}
          onUpdateRestoreDrills={handleUpdateRestoreDrills}
          onUpdateUsbCopy={handleUpdateUsbCopy}
          onUpdateZfsReplications={handleUpdateZfsReplications}
          onRunZfsReplication={handleRunZfsReplication}
          onUpdateRsyncJobs={handleUpdateRsyncJobs}
          onRunRsyncJob={handleRunRsyncJob}
          onUpdateSyncthing={handleUpdateSyncthing}
          onNotify={notify}
          initialSubTab={sectionSubTab?.section === 'backups' ? sectionSubTab.subTab : null}
        />
      )}
      {activeSection === 'network' && (
        <NetworkVpnView
          state={state}
          onUpdateMtu={handleUpdateMtu}
          onToggleNicDriverAutoload={handleToggleNicDriverAutoload}
          onUpdateWireGuard={handleUpdateWireGuard}
          onUpdateWireGuardClients={handleUpdateWireGuardClients}
          onUpdateTailscale={handleUpdateTailscale}
          onUpdateOpenVpnClients={handleUpdateOpenVpnClients}
          onUpdateNetworkBonds={handleUpdateNetworkBonds}
          onUpdateNetworkVlans={handleUpdateNetworkVlans}
          onUpdateIntrusionPrevention={handleUpdateIntrusionPrevention}
          onNotify={notify}
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={() => setAdminModalOpen(true)}
          onRefreshLiveHost={() => void refreshLiveHost(true, true)}
          initialSubTab={sectionSubTab?.section === 'network' ? sectionSubTab.subTab : null}
        />
      )}
      {activeSection === 'docker' && (
        <DockerView
          state={state}
          onContainerAction={handleContainerAction}
          onAddContainer={handleAddContainer}
          onDeleteContainer={handleDeleteContainer}
          onUpdateStacks={handleUpdateDockerStacks}
          onUpdateImages={handleUpdateDockerImages}
          onUpdateVolumes={handleUpdateDockerVolumes}
          onUpdateNetworks={handleUpdateDockerNetworks}
          onUpdateK3s={handleUpdateK3s}
          onUpdateLxdeContainers={handleUpdateLxdeContainers}
          onUpdateKvmVms={handleUpdateKvmVms}
          onUpdateIommuConfig={handleUpdateIommuConfig}
          onUpdateIommuGroups={handleUpdateIommuGroups}
          onUpdateAppStore={handleUpdateAppStore}
          onNotify={notify}
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={() => setAdminModalOpen(true)}
          dockerServiceActive={
            connectionMode === 'live-host'
              ? liveInventory?.services?.docker === 'active'
              : state.dockerContainers.some((c) => c.status === 'running')
          }
          k3sServiceActive={
            connectionMode === 'live-host'
              ? liveInventory?.services?.k3s === 'active'
              : state.k3s.enabled
          }
          onToggleContainerRuntime={handleToggleContainerRuntime}
          initialSubTab={sectionSubTab?.section === 'docker' ? sectionSubTab.subTab : null}
        />
      )}
      {activeSection === 'virtualization' && (
        <VirtualizationView
          state={state}
          onSelectHypervisor={handleSelectHypervisor}
          onToggleHypervisorDaemon={handleToggleHypervisorDaemon}
          onToggleHypervisorOption={handleToggleHypervisorOption}
          onNotify={notify}
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={() => setAdminModalOpen(true)}
        />
      )}
      {activeSection === 'operations' && (
        <OperationsView
          state={state}
          onUpdateUps={handleUpdateUps}
          onUpdateSnmp={handleUpdateSnmp}
          onUpdateIpmi={handleUpdateIpmi}
          onUpdateLetsEncrypt={handleUpdateLetsEncrypt}
          onUpdatePowerManagement={handleUpdatePowerManagement}
          onUpdatePushNotifications={handleUpdatePushNotifications}
          onUpdatePowerSchedule={handleUpdatePowerSchedule}
          onNotify={notify}
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={() => setAdminModalOpen(true)}
          initialSubTab={sectionSubTab?.section === 'operations' ? sectionSubTab.subTab : null}
        />
      )}
      {activeSection === 'security' && (
        <SecurityDefenseView
          state={state}
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={() => setAdminModalOpen(true)}
          onNotify={notify}
          initialSubTab={sectionSubTab?.section === 'security' ? sectionSubTab.subTab : null}
        />
      )}
      {activeSection === 'identity' && (
        <IdentityAccessView
          state={state}
          onAddUser={handleAddUser}
          onToggleUserActive={handleToggleUserActive}
          onUpdateAcl={handleUpdateAcl}
          onUpdateDirectoryServices={handleUpdateDirectoryServices}
          onUpdateTwoFactor={handleUpdateTwoFactor}
          onUpdateAuditConfig={handleUpdateAuditConfig}
          onNotify={notify}
          onNavigate={setActiveSection}
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={() => setAdminModalOpen(true)}
          initialSubTab={sectionSubTab?.section === 'identity' ? sectionSubTab.subTab : null}
        />
      )}
      {activeSection === 'updates' && (
        <PacmanUpdatesView
          state={state}
          onUpdateKernel={handleUpdateKernel}
          onAddBootEnvironment={handleAddBootEnvironment}
          onNavigate={setActiveSection}
          onNotify={notify}
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={() => setAdminModalOpen(true)}
          onRefreshLiveHost={() => void refreshLiveHost(true, true)}
        />
      )}
      {activeSection === 'terminal' && (
        <WebTerminalView
          state={state}
          onNotify={notify}
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={() => setAdminModalOpen(true)}
          consoleLocked={
            connectionMode === 'live-host'
              ? liveInventory?.services?.['arctis-console'] === 'active'
              : true
          }
          bootSplashEnabled={
            connectionMode === 'live-host'
              ? liveInventory?.bootSplashEnabled ?? true
              : true
          }
          onRefreshLiveHost={() => void refreshLiveHost(true, true)}
          sessionUser={authStatus?.sessionUser ?? authStatus?.webUser ?? null}
          rootContext={
            connectionMode === 'live-host'
              ? Boolean(authStatus?.rootContext)
              : authStatus?.authenticated
              ? Boolean(authStatus?.rootContext)
              : true
          }
          initialSubTab={sectionSubTab?.section === 'terminal' ? sectionSubTab.subTab : null}
        />
      )}
      {activeSection === 'isobuilder' && connectionMode !== 'live-host' && (
        <IsoBuilderView
          state={state}
          onUpdateIsoConfig={handleUpdateIsoConfig}
          onNotify={notify}
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={() => setAdminModalOpen(true)}
        />
      )}
      {activeSection === 'system' && (
        <SystemExportView
          state={state}
          onUpdatePqcSecurity={handleUpdatePqcSecurity}
          onRestoreState={handleRestoreFullState}
          onResetDefaults={handleResetDefaults}
          onNotify={notify}
          connectionMode={connectionMode}
          adminToken={adminToken}
          onRequireAuth={() => setAdminModalOpen(true)}
          hostApiVersion={liveInventory?.apiVersion ?? ARCTIS_CURRENT_VERSION}
          initialSubTab={sectionSubTab?.section === 'system' ? sectionSubTab.subTab : null}
        />
      )}
      </Suspense>
      </ViewErrorBoundary>
    </Layout>

      <GlobalLiveConsoleDrawer
        open={globalConsoleOpen}
        onClose={() => setGlobalConsoleOpen(false)}
        connectionMode={connectionMode}
        adminToken={adminToken}
        hostname={state.hostname}
        primaryPoolName={state.pools.find((p) => p.fsType === 'ZFS')?.name || state.pools[0]?.name}
        onRequireAuth={() => setAdminModalOpen(true)}
        onNotify={notify}
      />

      {mobileConsoleOpen && (
        <div className="fixed inset-0 z-[120] bg-[#EEF3F9] dark:bg-black overflow-y-auto">
          <Suspense
            fallback={
              <div className="p-8 text-xs font-mono text-slate-400">
                Notfallkonsole wird geladen…
              </div>
            }
          >
            <MobileEmergencyView
              state={state}
              connectionMode={connectionMode}
              adminToken={adminToken}
              onRequireAuth={() => setAdminModalOpen(true)}
              onNotify={notify}
              onExitMobileMode={() => setMobileConsoleOpen(false)}
              onNavigateSection={(section) => {
                setMobileConsoleOpen(false);
                handleSelectSection(section as NavSectionId);
              }}
              onOpenPlaybook={(wf) => {
                setMobileConsoleOpen(false);
                setWorkflowWizard({ open: true, workflow: wf ?? 'mobile-emergency-drill' });
              }}
            />
          </Suspense>
        </div>
      )}

      {/* Arch Linux Live-Host Admin Auth & Server Upgrade Modal */}
      <LiveHostAdminModal
        open={adminModalOpen}
        connectionMode={connectionMode}
        hostname={state.hostname}
        apiVersion={liveInventory?.apiVersion ?? ARCTIS_CURRENT_VERSION}
        authStatus={authStatus}
        adminToken={adminToken}
        onClose={() => setAdminModalOpen(false)}
        onAuthenticated={(token, meta) => {
          setAdminToken(token);
          setAuthStatus((prev) => ({
            mode: prev?.mode ?? 'claimed',
            configured: true,
            authenticated: true,
            webUser: meta?.webUser ?? prev?.webUser ?? null,
            hasSudoPassword: meta?.hasSudoPassword ?? prev?.hasSudoPassword ?? false,
            sessionUser: meta?.sessionUser ?? meta?.webUser ?? prev?.webUser ?? 'admin',
            rootContext: meta?.rootContext ?? true,
            apiVersion: prev?.apiVersion ?? ARCTIS_CURRENT_VERSION,
          }));
          notify(
            meta?.rootContext === false
              ? `Angemeldet als ${meta?.sessionUser || 'Webnutzer'} (Standard-Benutzerkontext ohne sudo -i).`
              : `Angemeldet als ${meta?.sessionUser || 'Webnutzer'} — alle Prozesse laufen im Root-Kontext (sudo -i).`
          );
        }}
        onAuthStatusChanged={(patch) => {
          setAuthStatus((prev) =>
            prev
              ? { ...prev, ...patch }
              : {
                  mode: 'claimed',
                  configured: true,
                  authenticated: Boolean(adminToken),
                  apiVersion: ARCTIS_CURRENT_VERSION,
                  ...patch,
                }
          );
        }}
        onLoggedOut={() => {
          setAdminToken(null);
          setAuthStatus((prev) => (prev ? { ...prev, authenticated: false, rootContext: false } : prev));
          notify('Sitzung gesperrt.');
        }}
        onRefreshInventory={() => void refreshLiveHost(true, false)}
      />

      {/* Interactive Multi-Step Guided Workflow Wizard Center (v2.74.1 / v2.93.0) */}
      <GuidedWorkflowWizardModal
        open={workflowWizard.open}
        initialWorkflow={workflowWizard.workflow}
        connectionMode={connectionMode}
        adminToken={adminToken}
        existingPools={state.pools}
        existingUsers={state.users}
        onProvisionStorageShare={(payload) => {
          setState((prev) => {
            const existingPool = prev.pools.find((p) => p.name === payload.poolName);
            const newPool =
              payload.createNewPool && !existingPool
                ? {
                    id: `pool-${Date.now()}`,
                    name: payload.poolName,
                    fsType: payload.poolFsType,
                    topology: payload.poolTopology,
                    mountpoint: `/mnt/${payload.poolName}`,
                    status: 'ONLINE' as const,
                    totalGb: 8000,
                    usedGb: 12,
                    compression: payload.poolCompression,
                    dedup: false,
                    atime: false,
                    devices: ['/dev/nvme0n1', '/dev/nvme1n1'],
                    lastScrub: 'Neu angelegt',
                    readIops: 0,
                    writeIops: 0,
                    arcHitRatio: payload.poolFsType === 'ZFS' ? 99 : undefined,
                    mountOptions:
                      payload.poolFsType === 'Btrfs'
                        ? `noatime,compress=${payload.poolCompression === 'off' ? 'no' : payload.poolCompression}`
                        : 'defaults,noatime',
                  }
                : null;
            const sharePath = `/mnt/${payload.poolName}/${payload.shareName
              .toLowerCase()
              .replace(/[^a-z0-9_-]+/g, '-')}`;
            const newShare = {
              id: `smb-${Date.now()}`,
              name: payload.shareName,
              path: sharePath,
              comment: payload.shareComment,
              enabled: true,
              readonly: payload.accessLevel === 'ro',
              browseable: true,
              guestOk: false,
              encryption: payload.shareEncryption,
              recycleBin: payload.shareRecycleBin,
              shadowCopies: payload.shareRecycleBin,
              timeMachine: payload.shareTimeMachine,
              multichannelOverride: true,
              validUsers: [payload.username],
              writeList: payload.accessLevel !== 'ro' ? [payload.username] : [],
              readList: payload.accessLevel === 'ro' ? [payload.username] : [],
              adminUsers: payload.accessLevel === 'admin' ? [payload.username] : [],
              activeClients: 0,
            };
            const existingUser = prev.users.find((u) => u.username === payload.username);
            const newUser =
              payload.createNewUser && !existingUser
                ? {
                    id: `usr-${Date.now()}`,
                    username: payload.username,
                    fullName: payload.userFullName,
                    uid: 1000 + prev.users.length + 1,
                    primaryGroup: 'nas-users',
                    groups: payload.accessLevel === 'admin' ? ['nas-users', 'wheel'] : ['nas-users'],
                    source: 'Lokal' as const,
                    smbEnabled: true,
                    sftpChroot: true,
                    webGuiRole:
                      payload.accessLevel === 'admin'
                        ? ('Administrator' as const)
                        : payload.accessLevel === 'ro'
                        ? ('Nur Lesen' as const)
                        : ('Operator' as const),
                    sshKeyConfigured: false,
                    active: true,
                  }
                : null;
            return {
              ...prev,
              pools: newPool ? [newPool, ...prev.pools] : prev.pools,
              smbShares: [newShare, ...prev.smbShares],
              users: newUser ? [newUser, ...prev.users] : prev.users,
            };
          });
          notify(
            `Eingerichtet: Pool „${payload.poolName}“, SMB3-Freigabe „${payload.shareName}“ und Rechte für „${payload.username}“.`
          );
        }}
        onClose={() => setWorkflowWizard((prev) => ({ ...prev, open: false }))}
        onRequireAuth={() => setAdminModalOpen(true)}
        onNotify={notify}
        onNavigate={handleSelectSection}
      />

      {/* Full-Screen WebUI First-Run Onboarding Experience */}
      <FirstRunWizard
        open={firstRunOpen}
        state={state}
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode((d) => !d)}
        connectionMode={connectionMode}
        liveInventory={liveInventory}
        firstRunStatus={firstRunStatus}
        authStatus={authStatus}
        adminToken={adminToken}
        canDismiss={
          connectionMode !== 'live-host' ||
          Boolean(authStatus?.configured || firstRunStatus?.authConfigured)
        }
        onAuthenticated={(token, meta) => {
          setAdminToken(token);
          setAuthStatus((prev) => ({
            mode: prev?.mode ?? 'claimed',
            configured: true,
            authenticated: true,
            webUser: meta?.webUser ?? prev?.webUser ?? null,
            hasSudoPassword: meta?.hasSudoPassword ?? prev?.hasSudoPassword ?? false,
            sessionUser: meta?.sessionUser ?? meta?.webUser ?? prev?.webUser ?? 'admin',
            rootContext: meta?.rootContext ?? true,
            apiVersion: prev?.apiVersion ?? ARCTIS_CURRENT_VERSION,
          }));
        }}
        onRefreshLiveHost={() => refreshLiveHost(true, true)}
        onComplete={(result) => {
          firstRunDismissedRef.current = true;
          handleCompleteFirstRun(result);
        }}
        onSkip={() => {
          firstRunDismissedRef.current = true;
          handleSkipFirstRun();
        }}
      />

      {/* DSM Style Action Toast */}
      {toast &&
        (() => {
          const isWarningToast =
            /(fehlt|fehlgeschlagen|fehler|nicht installiert|nicht erreichbar|nicht möglich|blockiert|gesperrt|abgelehnt|ungültig|kein |keine )/i.test(
              toast
            );
          return (
            <div
              role="status"
              className={`fixed bottom-4 right-4 z-50 max-w-md bg-white/95 dark:bg-[#0D0D0D]/95 backdrop-blur-xl text-slate-900 dark:text-slate-50 border rounded-xl px-4 py-3 shadow-2xl flex items-center gap-3 text-xs ${
                isWarningToast
                  ? 'border-amber-300 dark:border-amber-500/40'
                  : 'border-slate-200 dark:border-white/[0.14]'
              }`}
            >
              {isWarningToast ? (
                <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-[#0077e6] dark:text-[#4CC2FF] shrink-0" />
              )}
              <span className="leading-snug">{toast}</span>
              <button
                type="button"
                onClick={() => setToast(null)}
                className="text-slate-400 hover:text-slate-900 dark:hover:text-white ml-1"
                aria-label="Meldung schließen"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })()}
    </>
  );
}
