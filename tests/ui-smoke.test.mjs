/**
 * ArctisOS NAS v3.1.0 „Arktika Piko“ — Automated UI Smoke, Interaction & ISO-TAR Test Suite
 *
 * Compiles & server-renders real TSX core views via esbuild + react-dom/server
 * to catch runtime crashes, missing controls, broken ISO Builder generation,
 * or overlay/navigation regressions before shipping.
 */
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';

const ROOT = process.cwd();
let tmpDir = '';
let harness = null;

before(async () => {
  const cacheParent = path.join(ROOT, 'node_modules', '.cache');
  fs.mkdirSync(cacheParent, { recursive: true });
  tmpDir = fs.mkdtempSync(path.join(cacheParent, 'arctis-ui-smoke-'));
  const entryFile = path.join(tmpDir, 'smoke-entry.tsx');
  const outFile = path.join(tmpDir, 'smoke-bundle.mjs');

  fs.writeFileSync(
    entryFile,
    `
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { INITIAL_NAS_STATE } from ${JSON.stringify(path.join(ROOT, 'src/data/initialNasState.ts'))};
import { DAILY_CORE_SECTIONS, COMMAND_CATALOG } from ${JSON.stringify(path.join(ROOT, 'src/data/commandCatalog.ts'))};
import { ARCTIS_CURRENT_VERSION, ARCTIS_CURRENT_CODENAME, ARCTIS_TOTAL_FEATURES, ARCTIS_RELEASE_HISTORY_ASC } from ${JSON.stringify(path.join(ROOT, 'src/data/releaseHistory.ts'))};
import { generateArchIsoProjectFiles } from ${JSON.stringify(path.join(ROOT, 'src/utils/archIsoGenerators.ts'))};
import { buildUstarTarBlob } from ${JSON.stringify(path.join(ROOT, 'src/utils/tarBuilder.ts'))};
import { LanguageProvider, getLanguageMeta, translateUiString } from ${JSON.stringify(path.join(ROOT, 'src/i18n/LanguageContext.tsx'))};
import { getArchUiLanguages, isVerifiedUiLanguage, WORLD_KEYMAPS } from ${JSON.stringify(path.join(ROOT, 'src/data/worldLocaleCatalog.ts'))};
import { getMachineTranslationNotice } from ${JSON.stringify(path.join(ROOT, 'src/i18n/archTranslations.ts'))};
import { FirstRunWizard } from ${JSON.stringify(path.join(ROOT, 'src/components/FirstRunWizard.tsx'))};
import { LiveHostAdminModal } from ${JSON.stringify(path.join(ROOT, 'src/components/LiveHostAdminModal.tsx'))};
import { ExperienceModeProvider } from ${JSON.stringify(path.join(ROOT, 'src/context/ExperienceModeContext.tsx'))};
import { IsoBuilderView } from ${JSON.stringify(path.join(ROOT, 'src/components/views/IsoBuilderView.tsx'))};
import { MobileEmergencyView } from ${JSON.stringify(path.join(ROOT, 'src/components/views/MobileEmergencyView.tsx'))};
import { LiveSystemdTimerSchedulerPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/LiveSystemdTimerSchedulerPanel.tsx'))};
import { GuidedWorkflowWizardModal } from ${JSON.stringify(path.join(ROOT, 'src/components/GuidedWorkflowWizardModal.tsx'))};
import { MultiNasFleetPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/MultiNasFleetPanel.tsx'))};
import { ConfigTimeMachinePanel, computeLocalConfigDiff } from ${JSON.stringify(path.join(ROOT, 'src/components/views/ConfigTimeMachinePanel.tsx'))};
import { DriveBayTopologyPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/DriveBayTopologyPanel.tsx'))};
import { DashboardView } from ${JSON.stringify(path.join(ROOT, 'src/components/views/DashboardView.tsx'))};
import { StoragePoolsView } from ${JSON.stringify(path.join(ROOT, 'src/components/views/StoragePoolsView.tsx'))};
import { NetworkVpnView } from ${JSON.stringify(path.join(ROOT, 'src/components/views/NetworkVpnView.tsx'))};
import { DockerView } from ${JSON.stringify(path.join(ROOT, 'src/components/views/DockerView.tsx'))};
import { CloudBackupView } from ${JSON.stringify(path.join(ROOT, 'src/components/views/CloudBackupView.tsx'))};
import { SharesView } from ${JSON.stringify(path.join(ROOT, 'src/components/views/SharesView.tsx'))};
import { FileManagerView } from ${JSON.stringify(path.join(ROOT, 'src/components/views/FileManagerView.tsx'))};
import { WebTerminalView } from ${JSON.stringify(path.join(ROOT, 'src/components/views/WebTerminalView.tsx'))};
import { DiskReplaceWizardPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/DiskReplaceWizardPanel.tsx'))};
import { SnapshotFileBrowserPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/SnapshotFileBrowserPanel.tsx'))};
import { LiveDockerComposeManagerPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/LiveDockerComposeManagerPanel.tsx'))};
import { SecurityAdvisorPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/SecurityAdvisorPanel.tsx'))};
import { GlobalLiveConsoleDrawer } from ${JSON.stringify(path.join(ROOT, 'src/components/GlobalLiveConsoleDrawer.tsx'))};
import { RestoreDrillsLivePanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/RestoreDrillsLivePanel.tsx'))};
import { LiveNginxProxyTlsPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/LiveNginxProxyTlsPanel.tsx'))};
import { LiveWireGuardPeerManagerPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/LiveWireGuardPeerManagerPanel.tsx'))};
import { SmartEnergyWolPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/SmartEnergyWolPanel.tsx'))};
import { MaintenancePilotPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/MaintenancePilotPanel.tsx'))};
import { CapacityEnergyForecastPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/CapacityEnergyForecastPanel.tsx'))};
import { EmergencyRecoveryPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/EmergencyRecoveryPanel.tsx'))};
import { AppStackDeployerPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/AppStackDeployerPanel.tsx'))};
import { LiveFirewallGuardPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/LiveFirewallGuardPanel.tsx'))};
import { ZfsOffsiteReplicationPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/ZfsOffsiteReplicationPanel.tsx'))};
import { KvmCloudInitSnapshotPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/KvmCloudInitSnapshotPanel.tsx'))};
import { StorageBenchArcPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/StorageBenchArcPanel.tsx'))};
import { ShareAclDebuggerPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/ShareAclDebuggerPanel.tsx'))};
import { PushNotificationsPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/PushNotificationsPanel.tsx'))};
import { UsbColdVaultPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/UsbColdVaultPanel.tsx'))};
import { RustfsObjectBrowserPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/RustfsObjectBrowserPanel.tsx'))};
import { StorageDuplicateAnalyzerPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/StorageDuplicateAnalyzerPanel.tsx'))};
import { IscsiTargetPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/IscsiTargetPanel.tsx'))};
import { Hardware2faPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/Hardware2faPanel.tsx'))};
import { DockerBackupVaultPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/DockerBackupVaultPanel.tsx'))};
import { LocalHttpsCaPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/LocalHttpsCaPanel.tsx'))};
import { FamilyTeamOnboardingPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/FamilyTeamOnboardingPanel.tsx'))};
import { WormRansomwarePanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/WormRansomwarePanel.tsx'))};
import { GpuTranscodingCenterPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/GpuTranscodingCenterPanel.tsx'))};
import { CloudTwoWaySyncPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/CloudTwoWaySyncPanel.tsx'))};
import { KvmVmBackupVaultPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/KvmVmBackupVaultPanel.tsx'))};
import { SshBastionAuditPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/SshBastionAuditPanel.tsx'))};
import { ZfsEncryptionTpm2Panel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/ZfsEncryptionTpm2Panel.tsx'))};
import { NetworkQosDnsPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/NetworkQosDnsPanel.tsx'))};
import { SmartWearGuardPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/SmartWearGuardPanel.tsx'))};
import { PowerSpindownUpsPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/PowerSpindownUpsPanel.tsx'))};
import { IoProcessSmbDetectivePanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/IoProcessSmbDetectivePanel.tsx'))};
import { BackupVerify321Panel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/BackupVerify321Panel.tsx'))};
import { LiveWebuiUpdaterPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/LiveWebuiUpdaterPanel.tsx'))};
import { EnclosureLedBmcPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/EnclosureLedBmcPanel.tsx'))};
import { BtrfsWizardDiagnosticsPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/BtrfsWizardDiagnosticsPanel.tsx'))};
import { HardwareKernelAuditPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/HardwareKernelAuditPanel.tsx'))};
import { IommuPassthroughPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/IommuPassthroughPanel.tsx'))};
import { FleetControlReplicationPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/FleetControlReplicationPanel.tsx'))};
import { BitrotGuardPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/BitrotGuardPanel.tsx'))};
import { GitRegistryHubPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/GitRegistryHubPanel.tsx'))};
import { ArchUpgradeGuardPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/ArchUpgradeGuardPanel.tsx'))};
import { MkinitcpioAutofixPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/MkinitcpioAutofixPanel.tsx'))};
import { MobilePhotoBackupPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/MobilePhotoBackupPanel.tsx'))};
import { MailVaultPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/MailVaultPanel.tsx'))};
import { CalDavServerPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/CalDavServerPanel.tsx'))};
import { OcrInboxPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/OcrInboxPanel.tsx'))};
import { DocumentArchivePanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/DocumentArchivePanel.tsx'))};
import { PrivateSafePanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/PrivateSafePanel.tsx'))};
import { VeraCryptBitwardenPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/VeraCryptBitwardenPanel.tsx'))};
import { AuditLogPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/AuditLogPanel.tsx'))};
import { SyslogServerPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/SyslogServerPanel.tsx'))};
import { ZeroTierPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/ZeroTierPanel.tsx'))};
import { NetworkDiagnosticsPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/NetworkDiagnosticsPanel.tsx'))};
import { LanJumpConsolePanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/LanJumpConsolePanel.tsx'))};
import { K3sClusterPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/K3sClusterPanel.tsx'))};
import { VmMigrationV2vPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/VmMigrationV2vPanel.tsx'))};
import { UsbIpPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/UsbIpPanel.tsx'))};
import { PwmFanControlPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/PwmFanControlPanel.tsx'))};
import { NvmeThermalHeatmapPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/NvmeThermalHeatmapPanel.tsx'))};
import { SsdCacheTieringPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/SsdCacheTieringPanel.tsx'))};
import { MediaGalleryPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/MediaGalleryPanel.tsx'))};
import { DownloadStationPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/DownloadStationPanel.tsx'))};
import { PrintScanHubPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/PrintScanHubPanel.tsx'))};
import { NotificationInboxModal } from ${JSON.stringify(path.join(ROOT, 'src/components/NotificationInboxModal.tsx'))};
import {
  DEFAULT_ALERT_MUTE_STATE,
  isMuteActive,
  isWithinQuietHours,
  isAlertSuppressed,
  buildUnifiedStateAlerts,
  computeMuteUntil,
  formatMuteRemaining,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/alertCenterStore.ts'))};
import { StorageTopologyMapPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/StorageTopologyMapPanel.tsx'))};
import { ZfsArcL2arcMonitorWidget } from ${JSON.stringify(path.join(ROOT, 'src/components/views/ZfsArcL2arcMonitorWidget.tsx'))};
import { ForeignMountImportPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/ForeignMountImportPanel.tsx'))};
import { SmartPredictiveAlertPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/SmartPredictiveAlertPanel.tsx'))};
import { NvmeAlertRulesPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/NvmeAlertRulesPanel.tsx'))};
import { SmartEmailAlertPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/SmartEmailAlertPanel.tsx'))};
import { LiveFileSessionsPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/LiveFileSessionsPanel.tsx'))};
import { SynologyPermissionMatrix } from ${JSON.stringify(path.join(ROOT, 'src/components/views/SynologyPermissionMatrix.tsx'))};
import { ExtraProtocolsPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/ExtraProtocolsPanel.tsx'))};
import { IsoMountPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/IsoMountPanel.tsx'))};
import { IsoIntegritySigningPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/IsoIntegritySigningPanel.tsx'))};
import { BootLifecyclePanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/BootLifecyclePanel.tsx'))};
import { LxdeContainersPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/LxdeContainersPanel.tsx'))};
import { VirtLiveOpsPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/VirtLiveOpsPanel.tsx'))};
import { UpsNutCenterPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/UpsNutCenterPanel.tsx'))};
import { PacmanLiveUpgradePanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/PacmanLiveUpgradePanel.tsx'))};
import { StorageLiveOpsPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/StorageLiveOpsPanel.tsx'))};
import { SmartCtlView } from ${JSON.stringify(path.join(ROOT, 'src/components/views/SmartCtlView.tsx'))};
import { SystemHandoverPassportModal } from ${JSON.stringify(path.join(ROOT, 'src/components/SystemHandoverPassportModal.tsx'))};
import {
  buildSystemHandoverPassport,
  createDefaultPassportConfig,
  sha256HexSync,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/systemHandoverPassport.ts'))};
import { AutomationStudioPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/AutomationStudioPanel.tsx'))};
import { MaintenanceCalendarPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/MaintenanceCalendarPanel.tsx'))};
import { SystemdServiceManagerPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/SystemdServiceManagerPanel.tsx'))};
import { EnergyProfilePanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/EnergyProfilePanel.tsx'))};
import { PowerSchedulePanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/PowerSchedulePanel.tsx'))};
import { WakeOnLanPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/WakeOnLanPanel.tsx'))};
import { EnterpriseBackupTargetsPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/EnterpriseBackupTargetsPanel.tsx'))};
import { OfflineBackupVaultPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/OfflineBackupVaultPanel.tsx'))};
import { LtoLtfsArchivePanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/LtoLtfsArchivePanel.tsx'))};
import { FileTimeMachineHubPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/FileTimeMachineHubPanel.tsx'))};
import { FileShareLinksPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/FileShareLinksPanel.tsx'))};
import { RecycleRestorePanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/RecycleRestorePanel.tsx'))};
import { IoLatencyProfilerPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/IoLatencyProfilerPanel.tsx'))};
import { StorageTreemapDuplicatesPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/StorageTreemapDuplicatesPanel.tsx'))};
import { ZfsSysctlSmbTuningPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/ZfsSysctlSmbTuningPanel.tsx'))};
import { NetworkGuardPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/NetworkGuardPanel.tsx'))};
import { SpeedtestPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/SpeedtestPanel.tsx'))};
import { LiveNetworkRollbackPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/LiveNetworkRollbackPanel.tsx'))};
import { IncidentRunbookModal } from ${JSON.stringify(path.join(ROOT, 'src/components/IncidentRunbookModal.tsx'))};
import {
  evaluateIncidentRunbooks,
  buildRunbookProtocolReport,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/incidentRunbooks.ts'))};
import { HardwareDriverCenterPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/HardwareDriverCenterPanel.tsx'))};
import { PassthroughOrchestratorPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/PassthroughOrchestratorPanel.tsx'))};
import { FirewallIpsPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/FirewallIpsPanel.tsx'))};
import { FirewallVpnLivePanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/FirewallVpnLivePanel.tsx'))};
import { ReverseProxyPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/ReverseProxyPanel.tsx'))};
import { ColdDataIlmPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/ColdDataIlmPanel.tsx'))};
import { StorageQuotaAnalyzerPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/StorageQuotaAnalyzerPanel.tsx'))};
import { WormCompliancePanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/WormCompliancePanel.tsx'))};
import { AppStorePanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/AppStorePanel.tsx'))};
import { AppProxyPortalPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/AppProxyPortalPanel.tsx'))};
import { PrivateCloudPortalPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/PrivateCloudPortalPanel.tsx'))};
import { MultiNasCmsPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/MultiNasCmsPanel.tsx'))};
import { NasMigrationPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/NasMigrationPanel.tsx'))};
import { PeerReplicationManagerPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/PeerReplicationManagerPanel.tsx'))};
import { FolderAutopilotPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/FolderAutopilotPanel.tsx'))};
import { UniversalSearchPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/UniversalSearchPanel.tsx'))};
import { MaintenancePreflightModal } from ${JSON.stringify(path.join(ROOT, 'src/components/MaintenancePreflightModal.tsx'))};
import {
  MAINTENANCE_SCENARIOS,
  evaluateMaintenancePreflight,
  buildPreflightGateReport,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/maintenancePreflight.ts'))};
import { DiskDoctorWizardPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/DiskDoctorWizardPanel.tsx'))};
import { ZfsArcTimelinePanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/ZfsArcTimelinePanel.tsx'))};
import { StorageForecastPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/StorageForecastPanel.tsx'))};
import { LiveProcessIoCockpitPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/LiveProcessIoCockpitPanel.tsx'))};
import { LiveThermalMatrixPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/LiveThermalMatrixPanel.tsx'))};
import { LiveTrafficTopologyPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/LiveTrafficTopologyPanel.tsx'))};
import { LiveDirectoryPamPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/LiveDirectoryPamPanel.tsx'))};
import { LiveUserSshManagerPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/LiveUserSshManagerPanel.tsx'))};
import { FileShieldPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/FileShieldPanel.tsx'))};
import { LiveBackupVaultManagerPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/LiveBackupVaultManagerPanel.tsx'))};
import { RestoreDrillsPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/RestoreDrillsPanel.tsx'))};
import { HybridCloudMountPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/HybridCloudMountPanel.tsx'))};
import { UsbCopyPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/UsbCopyPanel.tsx'))};
import { FamilyBudgetPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/FamilyBudgetPanel.tsx'))};
import { UserStorageQuotasPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/UserStorageQuotasPanel.tsx'))};
import { LiveArchPackageKernelPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/LiveArchPackageKernelPanel.tsx'))};
import { LiveSystemdJournalPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/LiveSystemdJournalPanel.tsx'))};
import { LiveIncidentTimelinePanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/LiveIncidentTimelinePanel.tsx'))};
import { ComplianceDriftModal } from ${JSON.stringify(path.join(ROOT, 'src/components/ComplianceDriftModal.tsx'))};
import {
  COMPLIANCE_BASELINES,
  evaluateComplianceDrift,
  buildComplianceDriftReport,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/complianceDriftAuditor.ts'))};
import { LiveZfsBtrfsPoolManagerPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/LiveZfsBtrfsPoolManagerPanel.tsx'))};
import { LiveSmartNvmeMonitorPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/LiveSmartNvmeMonitorPanel.tsx'))};
import { LiveSpaceDedupePanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/LiveSpaceDedupePanel.tsx'))};
import { DockerGuardComposePanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/DockerGuardComposePanel.tsx'))};
import { AppStoreStacksBackupPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/AppStoreStacksBackupPanel.tsx'))};
import { LiveOpsDaemonsPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/LiveOpsDaemonsPanel.tsx'))};
import { LiveShareClientsPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/LiveShareClientsPanel.tsx'))};
import { LiveShareSessionsMonitorPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/LiveShareSessionsMonitorPanel.tsx'))};
import { LiveExtraProtocolsPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/LiveExtraProtocolsPanel.tsx'))};
import { ZfsEncryptionBitwardenPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/ZfsEncryptionBitwardenPanel.tsx'))};
import { PreFlightGuardPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/PreFlightGuardPanel.tsx'))};
import { HealthReportPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/HealthReportPanel.tsx'))};
import { IsoLifecyclePanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/IsoLifecyclePanel.tsx'))};
import { VirtualDiskMountPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/VirtualDiskMountPanel.tsx'))};
import { PowerManagementPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/PowerManagementPanel.tsx'))};
import { AutomationTimersPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/AutomationTimersPanel.tsx'))};
import { LineMonitorPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/LineMonitorPanel.tsx'))};
import { DisasterRecoverySimulatorModal } from ${JSON.stringify(path.join(ROOT, 'src/components/DisasterRecoverySimulatorModal.tsx'))};
import {
  DR_SCENARIOS,
  evaluateDisasterRecovery,
  buildDisasterRecoveryPlanReport,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/disasterRecoverySimulator.ts'))};
import { ConfigDiffRollbackModal } from ${JSON.stringify(path.join(ROOT, 'src/components/ConfigDiffRollbackModal.tsx'))};
import {
  buildDefaultConfigSnapshots,
  compareConfigSnapshots,
  buildConfigRollbackReport,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/configRollbackEngine.ts'))};
import { FleetComplianceDriftModal } from ${JSON.stringify(path.join(ROOT, 'src/components/FleetComplianceDriftModal.tsx'))};
import {
  evaluateFleetComplianceMatrix,
  buildFleetComplianceReport,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/fleetComplianceEngine.ts'))};
import {
  DASHBOARD_FAVORITE_CATALOG,
  DEFAULT_FAVORITE_IDS,
  toggleFavoriteSelection,
  moveFavoriteId,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/dashboardFavoritesStore.ts'))};
import { LiveHostPlatformPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/LiveHostPlatformPanel.tsx'))};
import { LiveStorageSpecialtiesPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/LiveStorageSpecialtiesPanel.tsx'))};
import { LiveWebFileManagerPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/LiveWebFileManagerPanel.tsx'))};
import { StorageIoArcProfilerPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/StorageIoArcProfilerPanel.tsx'))};
import { WebPushLivePanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/WebPushLivePanel.tsx'))};
import { GrayscaleAsciiStudio } from ${JSON.stringify(path.join(ROOT, 'src/components/views/GrayscaleAsciiStudio.tsx'))};
import { DesktopCircleDock } from ${JSON.stringify(path.join(ROOT, 'src/components/DesktopCircleDock.tsx'))};
import { DesktopIconRail, DEFAULT_DESKTOP_ICON_RAIL_POS } from ${JSON.stringify(path.join(ROOT, 'src/components/DesktopIconRail.tsx'))};
import { SreCommandCenterModal } from ${JSON.stringify(path.join(ROOT, 'src/components/SreCommandCenterModal.tsx'))};
import {
  CIRCLE_DOCK_SUBRINGS,
  computeCircleDockHudMetrics,
  createDefaultCircleDockState,
  cycleCircleDockGlassPreset,
  openCircleDockSubRing,
  recordCircleDockVisit,
  resolveCircleDockItems,
  rotateCircleDock,
  toggleFirstRunDockStep,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/circleDockStore.ts'))};
import {
  appendEvidenceRecord,
  verifyEvidenceRecordIntegrity,
  buildEvidenceVaultBundle,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/evidenceVaultStore.ts'))};
import {
  evaluateSlaAnomalyLedger,
  buildSlaLedgerReport,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/slaAnomalyLedger.ts'))};
import {
  RAID_TOPOLOGY_CATALOG,
  calculateRaidPlan,
  buildRaidPlanReport,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/raidCapacityPlanner.ts'))};
import { DatasetTreeTimelineModal } from ${JSON.stringify(path.join(ROOT, 'src/components/DatasetTreeTimelineModal.tsx'))};
import { PacmanCveRadarModal } from ${JSON.stringify(path.join(ROOT, 'src/components/PacmanCveRadarModal.tsx'))};
import { WireGuardNftComposerModal } from ${JSON.stringify(path.join(ROOT, 'src/components/WireGuardNftComposerModal.tsx'))};
import {
  buildDatasetTreeSummary,
  buildDatasetTreeAuditReport,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/datasetTreeEngine.ts'))};
import {
  evaluatePacmanCveRadar,
  buildPacmanCveReport,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/pacmanCveRadarEngine.ts'))};
import {
  DEFAULT_NFT_COMPOSER_RULES,
  buildInitialWireGuardPeers,
  buildDeterministicQrMatrix,
  buildWireGuardClientConfig,
  compileNftablesRuleset,
  buildNetComposerAuditReport,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/netComposerEngine.ts'))};
import { ZfsReplicationPlannerModal } from ${JSON.stringify(path.join(ROOT, 'src/components/ZfsReplicationPlannerModal.tsx'))};
import { DockerComposeStudioModal } from ${JSON.stringify(path.join(ROOT, 'src/components/DockerComposeStudioModal.tsx'))};
import { BackupRestoreDrillModal } from ${JSON.stringify(path.join(ROOT, 'src/components/BackupRestoreDrillModal.tsx'))};
import { ThermalUpsGuardModal } from ${JSON.stringify(path.join(ROOT, 'src/components/ThermalUpsGuardModal.tsx'))};
import { AutomationRulesEngineModal } from ${JSON.stringify(path.join(ROOT, 'src/components/AutomationRulesEngineModal.tsx'))};
import {
  buildInitialReplicationJobs,
  buildSyncoidCommand,
  buildReplicationSystemdTimer,
  buildZfsReplicationAuditReport,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/zfsReplicationEngine.ts'))};
import {
  buildInitialComposeStacks,
  parseComposeServices,
  buildComposeStudioAuditReport,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/dockerComposeStudioEngine.ts'))};
import {
  buildInitialBackupDrills,
  simulateBackupRestoreDrill,
  buildBackupDrillAuditReport,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/backupRestoreDrillEngine.ts'))};
import {
  FAN_CURVE_PRESETS,
  interpolateFanPwm,
  evaluateThermalUpsSnapshot,
  buildUpsGracefulShutdownScript,
  buildThermalUpsAuditReport,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/thermalUpsGuardEngine.ts'))};
import {
  DEFAULT_AUTOMATION_RULES,
  evaluateRuleDryRun,
  buildAutomationRulesAuditReport,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/automationRulesEngine.ts'))};
import {
  BUILTIN_WORKSPACE_PROFILES,
  createDefaultWorkspaceProfilesState,
  createCustomWorkspaceProfile,
  removeCustomWorkspaceProfile,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/workspaceProfilesStore.ts'))};
import { GRAYSCALE_CURRENT_ANIMAL_LINES } from ${JSON.stringify(path.join(ROOT, 'src/utils/grayscaleAsciiEngine.ts'))};
import { DesktopGlassWidgets } from ${JSON.stringify(path.join(ROOT, 'src/components/DesktopGlassWidgets.tsx'))};
import { ReverseProxyAcmeStudioModal } from ${JSON.stringify(path.join(ROOT, 'src/components/ReverseProxyAcmeStudioModal.tsx'))};
import { ProtocolS3StudioModal } from ${JSON.stringify(path.join(ROOT, 'src/components/ProtocolS3StudioModal.tsx'))};
import { RbacSftpManagerModal } from ${JSON.stringify(path.join(ROOT, 'src/components/RbacSftpManagerModal.tsx'))};
import { BootJournalAnalyzerModal } from ${JSON.stringify(path.join(ROOT, 'src/components/BootJournalAnalyzerModal.tsx'))};
import { PowerBurninLabModal } from ${JSON.stringify(path.join(ROOT, 'src/components/PowerBurninLabModal.tsx'))};
import {
  DEFAULT_DESKTOP_WIDGETS,
  DEFAULT_PINNED_SPLIT_TABS,
  createDefaultDesktopWidgetsState,
  sanitizeDesktopWidgetsState,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/desktopWidgetsStore.ts'))};
import {
  buildSeedProxyRoutes,
  validateProxyRoutes,
  renderProxyEngineConfig,
  buildProxyAcmeReport,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/reverseProxyAcmeEngine.ts'))};
import {
  buildSeedProtocolAcls,
  buildSeedS3Buckets,
  buildProtocolCliScript,
  buildProtocolS3Report,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/protocolS3StudioEngine.ts'))};
import {
  buildSeedRbacMembers,
  buildSeedTempShares,
  buildSeedSftpChroots,
  renderSftpChrootSshdConfig,
  buildRbacSftpReport,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/rbacSftpManagerEngine.ts'))};
import {
  buildSeedBootWaterfall,
  buildSeedJournalEntries,
  summarizeJournalCorrelations,
  buildBootJournalReport,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/bootJournalAnalyzerEngine.ts'))};
import {
  buildDriveWearPredictions,
  calculatePowerCostEstimate,
  buildBurnInCommand,
  buildPowerBurninReport,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/powerBurninLabEngine.ts'))};
import { SelfHostedCatalogModal } from ${JSON.stringify(path.join(ROOT, 'src/components/SelfHostedCatalogModal.tsx'))};
import { VfioPassthroughStudioModal } from ${JSON.stringify(path.join(ROOT, 'src/components/VfioPassthroughStudioModal.tsx'))};
import { BlockTargetStudioModal } from ${JSON.stringify(path.join(ROOT, 'src/components/BlockTargetStudioModal.tsx'))};
import { HaFailoverCockpitModal } from ${JSON.stringify(path.join(ROOT, 'src/components/HaFailoverCockpitModal.tsx'))};
import { CanaryFreezeGuardModal } from ${JSON.stringify(path.join(ROOT, 'src/components/CanaryFreezeGuardModal.tsx'))};
import {
  SELFHOSTED_APP_CATALOG,
  buildSelfHostedBundle,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/selfHostedCatalogEngine.ts'))};
import {
  DEFAULT_IOMMU_DEVICES,
  evaluateVfioPlan,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/vfioPassthroughEngine.ts'))};
import {
  DEFAULT_BLOCK_TARGETS,
  buildBlockTargetProvisioning,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/blockTargetStudioEngine.ts'))};
import {
  DEFAULT_HA_CLUSTER_CONFIG,
  buildHaClusterArtifacts,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/haFailoverCockpitEngine.ts'))};
import {
  DEFAULT_CANARY_FILES,
  DEFAULT_CANARY_POLICY,
  buildCanaryFreezeBundle,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/canaryFreezeGuardEngine.ts'))};
import { GithubOtaUpdaterModal } from ${JSON.stringify(path.join(ROOT, 'src/components/GithubOtaUpdaterModal.tsx'))};
import { RcloneCloudSyncModal } from ${JSON.stringify(path.join(ROOT, 'src/components/RcloneCloudSyncModal.tsx'))};
import { KvmSnapshotStudioModal } from ${JSON.stringify(path.join(ROOT, 'src/components/KvmSnapshotStudioModal.tsx'))};
import { ObservabilityStackModal } from ${JSON.stringify(path.join(ROOT, 'src/components/ObservabilityStackModal.tsx'))};
import { ZeroTrustSiemModal } from ${JSON.stringify(path.join(ROOT, 'src/components/ZeroTrustSiemModal.tsx'))};
import {
  DEFAULT_GITHUB_OTA_POLICY,
  validateGithubRepoSlug,
  buildGithubOtaSnapshot,
  buildGithubOtaEvidenceReport,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/githubOtaUpdaterEngine.ts'))};
import {
  DEFAULT_RCLONE_CLOUD_JOBS,
  generateRcloneConfAndTimer,
  buildRcloneCloudEvidenceReport,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/rcloneCloudSyncEngine.ts'))};
import {
  DEFAULT_KVM_SNAPSHOTS,
  DEFAULT_CLOUDINIT_TEMPLATE,
  generateCloudInitUserDataYaml,
  buildKvmCloneCommand,
  buildKvmSnapshotsEvidenceReport,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/kvmSnapshotStudioEngine.ts'))};
import {
  DEFAULT_OBSERVABILITY_CONFIG,
  generatePrometheusAndOtelYaml,
  buildObservabilityEvidenceReport,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/observabilityStackEngine.ts'))};
import {
  DEFAULT_FIDO2_KEYS,
  DEFAULT_ZERO_TRUST_SIEM,
  generateZeroTrustSshCaAndSiemConfig,
  buildZeroTrustSiemEvidenceReport,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/zeroTrustSiemEngine.ts'))};
import { LiveTopologyStudioModal } from ${JSON.stringify(path.join(ROOT, 'src/components/LiveTopologyStudioModal.tsx'))};
import { DailyFocusDeckPanel } from ${JSON.stringify(path.join(ROOT, 'src/components/views/DailyFocusDeckPanel.tsx'))};
import {
  buildLiveTopologyGraph,
  computeTopologyImpact,
  filterTopologyGraph,
  buildLiveTopologyEvidenceReport,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/liveTopologyEngine.ts'))};
import {
  evaluateDailyFocusTasks,
  buildDailyFocusEvidenceReport,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/dailyFocusEngine.ts'))};
import { SnapshotDiffSearchModal } from ${JSON.stringify(path.join(ROOT, 'src/components/SnapshotDiffSearchModal.tsx'))};
import { MaintenanceAutopilotModal } from ${JSON.stringify(path.join(ROOT, 'src/components/MaintenanceAutopilotModal.tsx'))};
import { EnergyPvAutopilotModal } from ${JSON.stringify(path.join(ROOT, 'src/components/EnergyPvAutopilotModal.tsx'))};
import { FleetMeshRolloutModal } from ${JSON.stringify(path.join(ROOT, 'src/components/FleetMeshRolloutModal.tsx'))};
import {
  DEFAULT_SNAPSHOT_PAIRS,
  computeSnapshotDiff,
  filterSnapshotDiffEntries,
  buildSnapshotRestoreCommand,
  buildSnapshotDiffEvidenceReport,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/snapshotDiffEngine.ts'))};
import {
  DEFAULT_AUTOPILOT_POLICY,
  isInsideQuietHours,
  buildAutopilotTimeline,
  generateAutopilotSystemdBundle,
  buildMaintenanceAutopilotEvidenceReport,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/maintenanceAutopilotEngine.ts'))};
import {
  DEFAULT_ENERGY_PV_POLICY,
  evaluateEnergyPvSavings,
  generateEnergySpindownScript,
  buildEnergyPvEvidenceReport,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/energyPvAutopilotEngine.ts'))};
import {
  DEFAULT_FLEET_MESH_PEERS,
  evaluateFleetMeshHealth,
  generateFleetMeshRolloutScript,
  buildFleetMeshEvidenceReport,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/fleetMeshRolloutEngine.ts'))};
import { HwNvmeZfsDiagnosticsModal } from ${JSON.stringify(path.join(ROOT, 'src/components/HwNvmeZfsDiagnosticsModal.tsx'))};
import { LocalFulltextSearchModal } from ${JSON.stringify(path.join(ROOT, 'src/components/LocalFulltextSearchModal.tsx'))};
import { FamilyQuotaSharesModal } from ${JSON.stringify(path.join(ROOT, 'src/components/FamilyQuotaSharesModal.tsx'))};
import { GlobalActivityTimelineModal } from ${JSON.stringify(path.join(ROOT, 'src/components/GlobalActivityTimelineModal.tsx'))};
import {
  DEFAULT_NVME_DEVICES,
  DEFAULT_ZFS_ARC_TUNING,
  evaluateNvmePcieAudit,
  generateZfsModprobeConfig,
  buildHwNvmeZfsEvidenceReport,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/hwNvmeZfsEngine.ts'))};
import {
  DEFAULT_LOCAL_SEARCH_SCOPES,
  SEED_LOCAL_SEARCH_INDEX,
  filterLocalSearchDocuments,
  buildLocalSearchIndexScript,
  buildLocalSearchEvidenceReport,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/localFulltextSearchEngine.ts'))};
import {
  DEFAULT_FAMILY_QUOTA_MEMBERS,
  evaluateFamilyQuotas,
  generateQuotaEnforcementScript,
  buildFamilyQuotasEvidenceReport,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/familyQuotaSharesEngine.ts'))};
import {
  buildInitialActivityTimeline,
  filterActivityTimeline,
  buildActivityTimelineEvidenceReport,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/globalActivityTimelineEngine.ts'))};
import {
  validateWolMacAddress,
  evaluateMobileQuickReadiness,
  buildMobileQuickOpsEvidenceReport,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/mobileQuickOpsEngine.ts'))};
import { CapacityRaidPlannerModal } from ${JSON.stringify(path.join(ROOT, 'src/components/CapacityRaidPlannerModal.tsx'))};
import { GpuPassthroughStudioModal } from ${JSON.stringify(path.join(ROOT, 'src/components/GpuPassthroughStudioModal.tsx'))};
import { ComposeProxyTlsModal } from ${JSON.stringify(path.join(ROOT, 'src/components/ComposeProxyTlsModal.tsx'))};
import { DualNasFailoverModal } from ${JSON.stringify(path.join(ROOT, 'src/components/DualNasFailoverModal.tsx'))};
import { WebhookNotifyRouterModal } from ${JSON.stringify(path.join(ROOT, 'src/components/WebhookNotifyRouterModal.tsx'))};
import {
  DEFAULT_CAPACITY_RAID_PLAN,
  evaluateCapacityRaidPlan,
  generateRaidExpansionScript,
  buildCapacityPlannerEvidenceReport,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/capacityRaidPlannerEngine.ts'))};
import {
  DEFAULT_GPU_DEVICES,
  evaluateGpuPassthrough,
  generateGpuRuntimeSnippet,
  buildGpuPassthroughEvidenceReport,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/gpuPassthroughEngine.ts'))};
import {
  DEFAULT_COMPOSE_PROXY_ROUTES,
  isValidProxyDomain,
  generateReverseProxyConfig,
  buildComposeProxyEvidenceReport,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/composeProxyTlsEngine.ts'))};
import {
  DEFAULT_DUAL_NAS_FAILOVER,
  evaluateFailoverReadiness,
  generateKeepalivedQuorumConfig,
  buildDualNasFailoverEvidenceReport,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/dualNasFailoverEngine.ts'))};
import {
  DEFAULT_NOTIFY_CHANNELS,
  validateExternalWebhookUrl,
  matchChannelsForEvent,
  buildWebhookRouterEvidenceReport,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/webhookNotifyRouterEngine.ts'))};
import { SecurityHardeningGuardModal } from ${JSON.stringify(path.join(ROOT, 'src/components/SecurityHardeningGuardModal.tsx'))};
import { AirGapBackupVaultModal } from ${JSON.stringify(path.join(ROOT, 'src/components/AirGapBackupVaultModal.tsx'))};
import { DiskMigrationWizardModal } from ${JSON.stringify(path.join(ROOT, 'src/components/DiskMigrationWizardModal.tsx'))};
import { LivePerfBottleneckModal } from ${JSON.stringify(path.join(ROOT, 'src/components/LivePerfBottleneckModal.tsx'))};
import { LocalMediaOcrPipelineModal } from ${JSON.stringify(path.join(ROOT, 'src/components/LocalMediaOcrPipelineModal.tsx'))};
import {
  DEFAULT_HARDENING_CONTROLS,
  DEFAULT_OPEN_PORTS,
  DEFAULT_INTRUSION_BANS,
  isSafeBanIpv4,
  evaluateSecurityHardeningScore,
  generateHardeningScript,
  buildSecurityHardeningEvidenceReport,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/securityHardeningGuardEngine.ts'))};
import {
  DEFAULT_AIRGAP_VAULTS,
  DEFAULT_AIRGAP_VERIFICATIONS,
  isAllowedVaultMountPath,
  evaluateRule32110,
  generateAirGapRotationScript,
  buildAirGapVaultEvidenceReport,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/airGapBackupVaultEngine.ts'))};
import {
  DEFAULT_DISK_REPLACE_PLAN,
  DEFAULT_NAS_MIGRATION_JOBS,
  isProtectedBootDevice,
  estimateResilverHours,
  generateDiskReplaceAndMigrationScript,
  buildDiskMigrationEvidenceReport,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/diskMigrationWizardEngine.ts'))};
import {
  DEFAULT_PERF_PROFILE,
  DEFAULT_PERF_PROBES,
  evaluatePerfBottlenecks,
  generatePerfTuningScript,
  buildLivePerfEvidenceReport,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/livePerfBottleneckEngine.ts'))};
import {
  DEFAULT_MEDIA_OCR_RULES,
  isAllowedMediaWatchPath,
  evaluateMediaPipelineSummary,
  generateMediaOcrTimerScript,
  buildLocalMediaOcrEvidenceReport,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/localMediaOcrPipelineEngine.ts'))};
import { ZfsTpmKeyEscrowModal } from ${JSON.stringify(path.join(ROOT, 'src/components/ZfsTpmKeyEscrowModal.tsx'))};
import { ClientBackupHubModal } from ${JSON.stringify(path.join(ROOT, 'src/components/ClientBackupHubModal.tsx'))};
import { LanDnsAdblockModal } from ${JSON.stringify(path.join(ROOT, 'src/components/LanDnsAdblockModal.tsx'))};
import { LocalRegistryMirrorModal } from ${JSON.stringify(path.join(ROOT, 'src/components/LocalRegistryMirrorModal.tsx'))};
import { KvmCloudInitSandboxModal } from ${JSON.stringify(path.join(ROOT, 'src/components/KvmCloudInitSandboxModal.tsx'))};
import {
  DEFAULT_ZFS_TPM_DATASETS,
  isSafeZfsDatasetPath,
  isValidTpmPcrBank,
  evaluateZfsEscrowReadiness,
  generateZfsTpmClevisScript,
  buildZfsTpmEscrowEvidenceReport,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/zfsTpmKeyEscrowEngine.ts'))};
import {
  DEFAULT_CLIENT_BACKUP_TARGETS,
  isAllowedClientRepoPath,
  evaluateClientBackupSummary,
  generateClientBackupSetupSnippet,
  buildClientBackupHubEvidenceReport,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/clientBackupHubEngine.ts'))};
import {
  DEFAULT_LAN_DNS_BLOCKLISTS,
  DEFAULT_LAN_DNS_RECORDS,
  DEFAULT_LAN_DHCP_LEASES,
  isValidLocalLanHostname,
  isPrivateRfc1918Ipv4,
  generateUnboundSplitHorizonConfig,
  buildLanDnsAdblockEvidenceReport,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/lanDnsAdblockEngine.ts'))};
import {
  DEFAULT_LOCAL_MIRROR_SERVICES,
  isSafeExternalUpstreamUrl,
  evaluateMirrorCacheSummary,
  generatePacmanLanMirrorlistSnippet,
  buildLocalRegistryMirrorEvidenceReport,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/localRegistryMirrorEngine.ts'))};
import {
  DEFAULT_KVM_SANDBOXES,
  isValidSandboxSpec,
  isIsolatedSandboxId,
  generateCloudInitUserDataYaml as generateSandboxCloudInitYaml,
  buildKvmSandboxEvidenceReport,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/kvmCloudInitSandboxEngine.ts'))};
import {
  ARCTIS_GLASS_TOKENS,
  getArctisGlassTokens,
  getUnifiedChromeIconBadgeClass,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/arctisUiTheme.ts'))};
import { DualViewStudioBanner } from ${JSON.stringify(path.join(ROOT, 'src/components/DualViewStudioKit.tsx'))};
import { PxeBaremetalBurninModal } from ${JSON.stringify(path.join(ROOT, 'src/components/PxeBaremetalBurninModal.tsx'))};
import { NvrFrigateStudioModal } from ${JSON.stringify(path.join(ROOT, 'src/components/NvrFrigateStudioModal.tsx'))};
import { SmarthomeGatewayModal } from ${JSON.stringify(path.join(ROOT, 'src/components/SmarthomeGatewayModal.tsx'))};
import { EdgeAiConsoleModal } from ${JSON.stringify(path.join(ROOT, 'src/components/EdgeAiConsoleModal.tsx'))};
import { DesktopShortcutHudModal } from ${JSON.stringify(path.join(ROOT, 'src/components/DesktopShortcutHudModal.tsx'))};
import {
  DEFAULT_PXE_IMAGES,
  DEFAULT_PXE_CLIENTS,
  DEFAULT_SECURE_BOOT_STATE,
  DEFAULT_BURNIN_JOBS,
  isValidPxeMacAddress,
  isValidPrivateLanBootIp,
  isAllowedTftpBootPath,
  isProtectedBurnInDevice,
  evaluateBaremetalReadiness,
  generateIpxeBootMenu,
  generateDnsmasqPxeConfig,
  generateSecureBootAndBurnInScript,
  buildPxeBaremetalEvidenceReport,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/pxeBaremetalBurninEngine.ts'))};
import {
  DEFAULT_NVR_CAMERAS,
  isAllowedLanRtspUrl,
  isSafeNvrDatasetPath,
  estimateNvrStorageFootprint,
  generateFrigateYamlConfig,
  buildNvrFrigateEvidenceReport,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/nvrFrigateStudioEngine.ts'))};
import {
  DEFAULT_SMARTHOME_BROKER,
  DEFAULT_SMARTHOME_DEVICES,
  isAllowedSerialByIdPath,
  isSafeMqttTopicPrefix,
  evaluateSmarthomeHealth,
  generateMosquittoAndZ2mConfig,
  buildSmarthomeGatewayEvidenceReport,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/smarthomeGatewayEngine.ts'))};
import {
  DEFAULT_EDGE_AI_MODELS,
  DEFAULT_WHISPER_OCR_JOBS,
  isSafeOllamaModelTag,
  isAllowedEdgeOcrPath,
  evaluateEdgeAiBudget,
  generateEdgeAiComposeAndSystemd,
  buildEdgeAiEvidenceReport,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/edgeAiConsoleEngine.ts'))};
import {
  DESKTOP_SHORTCUT_CATALOG,
  createDefaultWorkspaceTilingState,
  getTilingGridClass,
} from ${JSON.stringify(path.join(ROOT, 'src/utils/workspaceTilingStore.ts'))};

const noop = () => {};
const wrap = (node: React.ReactElement, mode: 'daily' | 'expert' = 'expert') =>
  renderToStaticMarkup(
    React.createElement(
      LanguageProvider,
      null,
      React.createElement(ExperienceModeProvider, { mode, onChangeMode: noop }, node)
    )
  );

export {
  React,
  INITIAL_NAS_STATE,
  DAILY_CORE_SECTIONS,
  COMMAND_CATALOG,
  ARCTIS_CURRENT_VERSION,
  ARCTIS_CURRENT_CODENAME,
  ARCTIS_TOTAL_FEATURES,
  ARCTIS_RELEASE_HISTORY_ASC,
  generateArchIsoProjectFiles,
  buildUstarTarBlob,
  computeLocalConfigDiff,
  wrap,
  IsoBuilderView,
  MobileEmergencyView,
  LiveSystemdTimerSchedulerPanel,
  GuidedWorkflowWizardModal,
  MultiNasFleetPanel,
  ConfigTimeMachinePanel,
  DriveBayTopologyPanel,
  DashboardView,
  StoragePoolsView,
  NetworkVpnView,
  DockerView,
  CloudBackupView,
  SharesView,
  FileManagerView,
  WebTerminalView,
  DiskReplaceWizardPanel,
  SnapshotFileBrowserPanel,
  LiveDockerComposeManagerPanel,
  SecurityAdvisorPanel,
  GlobalLiveConsoleDrawer,
  RestoreDrillsLivePanel,
  LiveNginxProxyTlsPanel,
  LiveWireGuardPeerManagerPanel,
  SmartEnergyWolPanel,
  MaintenancePilotPanel,
  CapacityEnergyForecastPanel,
  EmergencyRecoveryPanel,
  AppStackDeployerPanel,
  LiveFirewallGuardPanel,
  ZfsOffsiteReplicationPanel,
  KvmCloudInitSnapshotPanel,
  StorageBenchArcPanel,
  ShareAclDebuggerPanel,
  PushNotificationsPanel,
  UsbColdVaultPanel,
  RustfsObjectBrowserPanel,
  StorageDuplicateAnalyzerPanel,
  IscsiTargetPanel,
  Hardware2faPanel,
  DockerBackupVaultPanel,
  LocalHttpsCaPanel,
  FamilyTeamOnboardingPanel,
  WormRansomwarePanel,
  GpuTranscodingCenterPanel,
  CloudTwoWaySyncPanel,
  KvmVmBackupVaultPanel,
  SshBastionAuditPanel,
  ZfsEncryptionTpm2Panel,
  NetworkQosDnsPanel,
  SmartWearGuardPanel,
  PowerSpindownUpsPanel,
  IoProcessSmbDetectivePanel,
  BackupVerify321Panel,
  LiveWebuiUpdaterPanel,
  EnclosureLedBmcPanel,
  BtrfsWizardDiagnosticsPanel,
  HardwareKernelAuditPanel,
  IommuPassthroughPanel,
  FleetControlReplicationPanel,
  BitrotGuardPanel,
  GitRegistryHubPanel,
  ArchUpgradeGuardPanel,
  MkinitcpioAutofixPanel,
  MobilePhotoBackupPanel,
  MailVaultPanel,
  CalDavServerPanel,
  OcrInboxPanel,
  DocumentArchivePanel,
  PrivateSafePanel,
  VeraCryptBitwardenPanel,
  AuditLogPanel,
  SyslogServerPanel,
  ZeroTierPanel,
  NetworkDiagnosticsPanel,
  LanJumpConsolePanel,
  K3sClusterPanel,
  VmMigrationV2vPanel,
  UsbIpPanel,
  PwmFanControlPanel,
  NvmeThermalHeatmapPanel,
  SsdCacheTieringPanel,
  MediaGalleryPanel,
  DownloadStationPanel,
  PrintScanHubPanel,
  NotificationInboxModal,
  DEFAULT_ALERT_MUTE_STATE,
  isMuteActive,
  isWithinQuietHours,
  isAlertSuppressed,
  buildUnifiedStateAlerts,
  computeMuteUntil,
  formatMuteRemaining,
  StorageTopologyMapPanel,
  ZfsArcL2arcMonitorWidget,
  ForeignMountImportPanel,
  SmartPredictiveAlertPanel,
  NvmeAlertRulesPanel,
  SmartEmailAlertPanel,
  LiveFileSessionsPanel,
  SynologyPermissionMatrix,
  ExtraProtocolsPanel,
  IsoMountPanel,
  IsoIntegritySigningPanel,
  BootLifecyclePanel,
  LxdeContainersPanel,
  VirtLiveOpsPanel,
  UpsNutCenterPanel,
  PacmanLiveUpgradePanel,
  StorageLiveOpsPanel,
  SmartCtlView,
  SystemHandoverPassportModal,
  buildSystemHandoverPassport,
  createDefaultPassportConfig,
  sha256HexSync,
  AutomationStudioPanel,
  MaintenanceCalendarPanel,
  SystemdServiceManagerPanel,
  EnergyProfilePanel,
  PowerSchedulePanel,
  WakeOnLanPanel,
  EnterpriseBackupTargetsPanel,
  OfflineBackupVaultPanel,
  LtoLtfsArchivePanel,
  FileTimeMachineHubPanel,
  FileShareLinksPanel,
  RecycleRestorePanel,
  IoLatencyProfilerPanel,
  StorageTreemapDuplicatesPanel,
  ZfsSysctlSmbTuningPanel,
  NetworkGuardPanel,
  SpeedtestPanel,
  LiveNetworkRollbackPanel,
  IncidentRunbookModal,
  evaluateIncidentRunbooks,
  buildRunbookProtocolReport,
  HardwareDriverCenterPanel,
  PassthroughOrchestratorPanel,
  FirewallIpsPanel,
  FirewallVpnLivePanel,
  ReverseProxyPanel,
  ColdDataIlmPanel,
  StorageQuotaAnalyzerPanel,
  WormCompliancePanel,
  AppStorePanel,
  AppProxyPortalPanel,
  PrivateCloudPortalPanel,
  MultiNasCmsPanel,
  NasMigrationPanel,
  PeerReplicationManagerPanel,
  FolderAutopilotPanel,
  UniversalSearchPanel,
  MaintenancePreflightModal,
  MAINTENANCE_SCENARIOS,
  evaluateMaintenancePreflight,
  buildPreflightGateReport,
  DiskDoctorWizardPanel,
  ZfsArcTimelinePanel,
  StorageForecastPanel,
  LiveProcessIoCockpitPanel,
  LiveThermalMatrixPanel,
  LiveTrafficTopologyPanel,
  LiveDirectoryPamPanel,
  LiveUserSshManagerPanel,
  FileShieldPanel,
  LiveBackupVaultManagerPanel,
  RestoreDrillsPanel,
  HybridCloudMountPanel,
  UsbCopyPanel,
  FamilyBudgetPanel,
  UserStorageQuotasPanel,
  LiveArchPackageKernelPanel,
  LiveSystemdJournalPanel,
  LiveIncidentTimelinePanel,
  ComplianceDriftModal,
  COMPLIANCE_BASELINES,
  evaluateComplianceDrift,
  buildComplianceDriftReport,
  LiveZfsBtrfsPoolManagerPanel,
  LiveSmartNvmeMonitorPanel,
  LiveSpaceDedupePanel,
  DockerGuardComposePanel,
  AppStoreStacksBackupPanel,
  LiveOpsDaemonsPanel,
  LiveShareClientsPanel,
  LiveShareSessionsMonitorPanel,
  LiveExtraProtocolsPanel,
  ZfsEncryptionBitwardenPanel,
  PreFlightGuardPanel,
  HealthReportPanel,
  IsoLifecyclePanel,
  VirtualDiskMountPanel,
  PowerManagementPanel,
  AutomationTimersPanel,
  LineMonitorPanel,
  DisasterRecoverySimulatorModal,
  DR_SCENARIOS,
  evaluateDisasterRecovery,
  buildDisasterRecoveryPlanReport,
  ConfigDiffRollbackModal,
  buildDefaultConfigSnapshots,
  compareConfigSnapshots,
  buildConfigRollbackReport,
  FleetComplianceDriftModal,
  evaluateFleetComplianceMatrix,
  buildFleetComplianceReport,
  DASHBOARD_FAVORITE_CATALOG,
  DEFAULT_FAVORITE_IDS,
  toggleFavoriteSelection,
  moveFavoriteId,
  LiveHostPlatformPanel,
  LiveStorageSpecialtiesPanel,
  LiveWebFileManagerPanel,
  StorageIoArcProfilerPanel,
  WebPushLivePanel,
  GrayscaleAsciiStudio,
  DesktopCircleDock,
  DesktopIconRail,
  DEFAULT_DESKTOP_ICON_RAIL_POS,
  SreCommandCenterModal,
  CIRCLE_DOCK_SUBRINGS,
  computeCircleDockHudMetrics,
  createDefaultCircleDockState,
  cycleCircleDockGlassPreset,
  openCircleDockSubRing,
  recordCircleDockVisit,
  resolveCircleDockItems,
  rotateCircleDock,
  toggleFirstRunDockStep,
  appendEvidenceRecord,
  verifyEvidenceRecordIntegrity,
  buildEvidenceVaultBundle,
  evaluateSlaAnomalyLedger,
  buildSlaLedgerReport,
  RAID_TOPOLOGY_CATALOG,
  calculateRaidPlan,
  buildRaidPlanReport,
  DatasetTreeTimelineModal,
  PacmanCveRadarModal,
  WireGuardNftComposerModal,
  buildDatasetTreeSummary,
  buildDatasetTreeAuditReport,
  evaluatePacmanCveRadar,
  buildPacmanCveReport,
  DEFAULT_NFT_COMPOSER_RULES,
  buildInitialWireGuardPeers,
  buildDeterministicQrMatrix,
  buildWireGuardClientConfig,
  compileNftablesRuleset,
  buildNetComposerAuditReport,
  ZfsReplicationPlannerModal,
  DockerComposeStudioModal,
  BackupRestoreDrillModal,
  ThermalUpsGuardModal,
  AutomationRulesEngineModal,
  buildInitialReplicationJobs,
  buildSyncoidCommand,
  buildReplicationSystemdTimer,
  buildZfsReplicationAuditReport,
  buildInitialComposeStacks,
  parseComposeServices,
  buildComposeStudioAuditReport,
  buildInitialBackupDrills,
  simulateBackupRestoreDrill,
  buildBackupDrillAuditReport,
  FAN_CURVE_PRESETS,
  interpolateFanPwm,
  evaluateThermalUpsSnapshot,
  buildUpsGracefulShutdownScript,
  buildThermalUpsAuditReport,
  DEFAULT_AUTOMATION_RULES,
  evaluateRuleDryRun,
  buildAutomationRulesAuditReport,
  BUILTIN_WORKSPACE_PROFILES,
  createDefaultWorkspaceProfilesState,
  createCustomWorkspaceProfile,
  removeCustomWorkspaceProfile,
  GRAYSCALE_CURRENT_ANIMAL_LINES,
  DesktopGlassWidgets,
  ReverseProxyAcmeStudioModal,
  ProtocolS3StudioModal,
  RbacSftpManagerModal,
  BootJournalAnalyzerModal,
  PowerBurninLabModal,
  DEFAULT_DESKTOP_WIDGETS,
  DEFAULT_PINNED_SPLIT_TABS,
  createDefaultDesktopWidgetsState,
  sanitizeDesktopWidgetsState,
  buildSeedProxyRoutes,
  validateProxyRoutes,
  renderProxyEngineConfig,
  buildProxyAcmeReport,
  buildSeedProtocolAcls,
  buildSeedS3Buckets,
  buildProtocolCliScript,
  buildProtocolS3Report,
  buildSeedRbacMembers,
  buildSeedTempShares,
  buildSeedSftpChroots,
  renderSftpChrootSshdConfig,
  buildRbacSftpReport,
  buildSeedBootWaterfall,
  buildSeedJournalEntries,
  summarizeJournalCorrelations,
  buildBootJournalReport,
  buildDriveWearPredictions,
  calculatePowerCostEstimate,
  buildBurnInCommand,
  buildPowerBurninReport,
  SelfHostedCatalogModal,
  VfioPassthroughStudioModal,
  BlockTargetStudioModal,
  HaFailoverCockpitModal,
  CanaryFreezeGuardModal,
  SELFHOSTED_APP_CATALOG,
  buildSelfHostedBundle,
  DEFAULT_IOMMU_DEVICES,
  evaluateVfioPlan,
  DEFAULT_BLOCK_TARGETS,
  buildBlockTargetProvisioning,
  DEFAULT_HA_CLUSTER_CONFIG,
  buildHaClusterArtifacts,
  DEFAULT_CANARY_FILES,
  DEFAULT_CANARY_POLICY,
  buildCanaryFreezeBundle,
  GithubOtaUpdaterModal,
  RcloneCloudSyncModal,
  KvmSnapshotStudioModal,
  ObservabilityStackModal,
  ZeroTrustSiemModal,
  DEFAULT_GITHUB_OTA_POLICY,
  validateGithubRepoSlug,
  buildGithubOtaSnapshot,
  buildGithubOtaEvidenceReport,
  DEFAULT_RCLONE_CLOUD_JOBS,
  generateRcloneConfAndTimer,
  buildRcloneCloudEvidenceReport,
  DEFAULT_KVM_SNAPSHOTS,
  DEFAULT_CLOUDINIT_TEMPLATE,
  generateCloudInitUserDataYaml,
  buildKvmCloneCommand,
  buildKvmSnapshotsEvidenceReport,
  DEFAULT_OBSERVABILITY_CONFIG,
  generatePrometheusAndOtelYaml,
  buildObservabilityEvidenceReport,
  DEFAULT_FIDO2_KEYS,
  DEFAULT_ZERO_TRUST_SIEM,
  generateZeroTrustSshCaAndSiemConfig,
  buildZeroTrustSiemEvidenceReport,
  LiveTopologyStudioModal,
  DailyFocusDeckPanel,
  buildLiveTopologyGraph,
  computeTopologyImpact,
  filterTopologyGraph,
  buildLiveTopologyEvidenceReport,
  evaluateDailyFocusTasks,
  buildDailyFocusEvidenceReport,
  SnapshotDiffSearchModal,
  MaintenanceAutopilotModal,
  EnergyPvAutopilotModal,
  FleetMeshRolloutModal,
  DEFAULT_SNAPSHOT_PAIRS,
  computeSnapshotDiff,
  filterSnapshotDiffEntries,
  buildSnapshotRestoreCommand,
  buildSnapshotDiffEvidenceReport,
  DEFAULT_AUTOPILOT_POLICY,
  isInsideQuietHours,
  buildAutopilotTimeline,
  generateAutopilotSystemdBundle,
  buildMaintenanceAutopilotEvidenceReport,
  DEFAULT_ENERGY_PV_POLICY,
  evaluateEnergyPvSavings,
  generateEnergySpindownScript,
  buildEnergyPvEvidenceReport,
  DEFAULT_FLEET_MESH_PEERS,
  evaluateFleetMeshHealth,
  generateFleetMeshRolloutScript,
  buildFleetMeshEvidenceReport,
  HwNvmeZfsDiagnosticsModal,
  LocalFulltextSearchModal,
  FamilyQuotaSharesModal,
  GlobalActivityTimelineModal,
  DEFAULT_NVME_DEVICES,
  DEFAULT_ZFS_ARC_TUNING,
  evaluateNvmePcieAudit,
  generateZfsModprobeConfig,
  buildHwNvmeZfsEvidenceReport,
  DEFAULT_LOCAL_SEARCH_SCOPES,
  SEED_LOCAL_SEARCH_INDEX,
  filterLocalSearchDocuments,
  buildLocalSearchIndexScript,
  buildLocalSearchEvidenceReport,
  DEFAULT_FAMILY_QUOTA_MEMBERS,
  evaluateFamilyQuotas,
  generateQuotaEnforcementScript,
  buildFamilyQuotasEvidenceReport,
  buildInitialActivityTimeline,
  filterActivityTimeline,
  buildActivityTimelineEvidenceReport,
  validateWolMacAddress,
  evaluateMobileQuickReadiness,
  buildMobileQuickOpsEvidenceReport,
  CapacityRaidPlannerModal,
  GpuPassthroughStudioModal,
  ComposeProxyTlsModal,
  DualNasFailoverModal,
  WebhookNotifyRouterModal,
  DEFAULT_CAPACITY_RAID_PLAN,
  evaluateCapacityRaidPlan,
  generateRaidExpansionScript,
  buildCapacityPlannerEvidenceReport,
  DEFAULT_GPU_DEVICES,
  evaluateGpuPassthrough,
  generateGpuRuntimeSnippet,
  buildGpuPassthroughEvidenceReport,
  DEFAULT_COMPOSE_PROXY_ROUTES,
  isValidProxyDomain,
  generateReverseProxyConfig,
  buildComposeProxyEvidenceReport,
  DEFAULT_DUAL_NAS_FAILOVER,
  evaluateFailoverReadiness,
  generateKeepalivedQuorumConfig,
  buildDualNasFailoverEvidenceReport,
  DEFAULT_NOTIFY_CHANNELS,
  validateExternalWebhookUrl,
  matchChannelsForEvent,
  buildWebhookRouterEvidenceReport,
  SecurityHardeningGuardModal,
  AirGapBackupVaultModal,
  DiskMigrationWizardModal,
  LivePerfBottleneckModal,
  LocalMediaOcrPipelineModal,
  DEFAULT_HARDENING_CONTROLS,
  DEFAULT_OPEN_PORTS,
  DEFAULT_INTRUSION_BANS,
  isSafeBanIpv4,
  evaluateSecurityHardeningScore,
  generateHardeningScript,
  buildSecurityHardeningEvidenceReport,
  DEFAULT_AIRGAP_VAULTS,
  DEFAULT_AIRGAP_VERIFICATIONS,
  isAllowedVaultMountPath,
  evaluateRule32110,
  generateAirGapRotationScript,
  buildAirGapVaultEvidenceReport,
  DEFAULT_DISK_REPLACE_PLAN,
  DEFAULT_NAS_MIGRATION_JOBS,
  isProtectedBootDevice,
  estimateResilverHours,
  generateDiskReplaceAndMigrationScript,
  buildDiskMigrationEvidenceReport,
  DEFAULT_PERF_PROFILE,
  DEFAULT_PERF_PROBES,
  evaluatePerfBottlenecks,
  generatePerfTuningScript,
  buildLivePerfEvidenceReport,
  DEFAULT_MEDIA_OCR_RULES,
  isAllowedMediaWatchPath,
  evaluateMediaPipelineSummary,
  generateMediaOcrTimerScript,
  buildLocalMediaOcrEvidenceReport,
  ZfsTpmKeyEscrowModal,
  ClientBackupHubModal,
  LanDnsAdblockModal,
  LocalRegistryMirrorModal,
  KvmCloudInitSandboxModal,
  DEFAULT_ZFS_TPM_DATASETS,
  isSafeZfsDatasetPath,
  isValidTpmPcrBank,
  evaluateZfsEscrowReadiness,
  generateZfsTpmClevisScript,
  buildZfsTpmEscrowEvidenceReport,
  DEFAULT_CLIENT_BACKUP_TARGETS,
  isAllowedClientRepoPath,
  evaluateClientBackupSummary,
  generateClientBackupSetupSnippet,
  buildClientBackupHubEvidenceReport,
  DEFAULT_LAN_DNS_BLOCKLISTS,
  DEFAULT_LAN_DNS_RECORDS,
  DEFAULT_LAN_DHCP_LEASES,
  isValidLocalLanHostname,
  isPrivateRfc1918Ipv4,
  generateUnboundSplitHorizonConfig,
  buildLanDnsAdblockEvidenceReport,
  DEFAULT_LOCAL_MIRROR_SERVICES,
  isSafeExternalUpstreamUrl,
  evaluateMirrorCacheSummary,
  generatePacmanLanMirrorlistSnippet,
  buildLocalRegistryMirrorEvidenceReport,
  DEFAULT_KVM_SANDBOXES,
  isValidSandboxSpec,
  isIsolatedSandboxId,
  generateSandboxCloudInitYaml,
  buildKvmSandboxEvidenceReport,
  FirstRunWizard,
  LiveHostAdminModal,
  getArchUiLanguages,
  isVerifiedUiLanguage,
  getLanguageMeta,
  translateUiString,
  getMachineTranslationNotice,
  WORLD_KEYMAPS,
  ARCTIS_GLASS_TOKENS,
  getArctisGlassTokens,
  getUnifiedChromeIconBadgeClass,
  DualViewStudioBanner,
  PxeBaremetalBurninModal,
  NvrFrigateStudioModal,
  SmarthomeGatewayModal,
  EdgeAiConsoleModal,
  DesktopShortcutHudModal,
  DEFAULT_PXE_IMAGES,
  DEFAULT_PXE_CLIENTS,
  DEFAULT_SECURE_BOOT_STATE,
  DEFAULT_BURNIN_JOBS,
  isValidPxeMacAddress,
  isValidPrivateLanBootIp,
  isAllowedTftpBootPath,
  isProtectedBurnInDevice,
  evaluateBaremetalReadiness,
  generateIpxeBootMenu,
  generateDnsmasqPxeConfig,
  generateSecureBootAndBurnInScript,
  buildPxeBaremetalEvidenceReport,
  DEFAULT_NVR_CAMERAS,
  isAllowedLanRtspUrl,
  isSafeNvrDatasetPath,
  estimateNvrStorageFootprint,
  generateFrigateYamlConfig,
  buildNvrFrigateEvidenceReport,
  DEFAULT_SMARTHOME_BROKER,
  DEFAULT_SMARTHOME_DEVICES,
  isAllowedSerialByIdPath,
  isSafeMqttTopicPrefix,
  evaluateSmarthomeHealth,
  generateMosquittoAndZ2mConfig,
  buildSmarthomeGatewayEvidenceReport,
  DEFAULT_EDGE_AI_MODELS,
  DEFAULT_WHISPER_OCR_JOBS,
  isSafeOllamaModelTag,
  isAllowedEdgeOcrPath,
  evaluateEdgeAiBudget,
  generateEdgeAiComposeAndSystemd,
  buildEdgeAiEvidenceReport,
  DESKTOP_SHORTCUT_CATALOG,
  createDefaultWorkspaceTilingState,
  getTilingGridClass,
};
`,
    'utf8'
  );

  await esbuild.build({
    entryPoints: [entryFile],
    outfile: outFile,
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node20',
    jsx: 'automatic',
    packages: 'external',
    define: {
      'import.meta.env': JSON.stringify({ DEV: false, PROD: true, MODE: 'test', BASE_URL: '/' }),
    },
    plugins: [
      {
        name: 'vite-raw-loader',
        setup(build) {
          build.onResolve({ filter: /\?raw$/ }, (args) => ({
            path: path.resolve(args.resolveDir, args.path.replace(/\?raw$/, '')),
            namespace: 'vite-raw',
          }));
          build.onLoad({ filter: /.*/, namespace: 'vite-raw' }, (args) => ({
            contents: `export default ${JSON.stringify(fs.readFileSync(args.path, 'utf8'))};`,
            loader: 'js',
          }));
        },
      },
      {
        name: 'stub-static-assets',
        setup(build) {
          build.onLoad({ filter: /\.(jpg|jpeg|png|webp|gif|svg|css)$/ }, (args) => ({
            contents: `export default ${JSON.stringify(`/assets/${path.basename(args.path)}`)};`,
            loader: 'js',
          }));
        },
      },
      {
        name: 'stub-import-meta-glob',
        setup(build) {
          build.onLoad({ filter: /releaseHistory\.ts$/ }, (args) => {
            const raw = fs.readFileSync(args.path, 'utf8');
            const patched = raw.replace(
              /import\.meta\.glob<string>\([\s\S]*?\);/,
              '({} as Record<string, string>);'
            );
            return { contents: patched, loader: 'ts' };
          });
        },
      },
    ],
  });

  harness = await import(pathToFileURL(outFile).href);
});

after(() => {
  if (tmpDir && fs.existsSync(tmpDir)) {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('UI-1. Arch ISO Studio renders hardware presets, 8-point live validator & generates full Archiso files', () => {
  const { React, INITIAL_NAS_STATE, IsoBuilderView, generateArchIsoProjectFiles, wrap } = harness;
  const files = generateArchIsoProjectFiles(INITIAL_NAS_STATE);
  assert.ok(files.length >= 15, `Expected >= 15 generated Archiso files, got ${files.length}`);
  assert.ok(files.some((f) => f.path.endsWith('build-iso.sh')), 'Missing build-iso.sh');
  assert.ok(files.some((f) => f.path.endsWith('build-iso.ps1')), 'Missing build-iso.ps1');
  const pkgFile = files.find((f) => f.path.endsWith('packages.x86_64'));
  assert.ok(pkgFile && pkgFile.content.split('\n').length >= 25, 'Missing or empty packages.x86_64');

  const html = wrap(
    React.createElement(IsoBuilderView, {
      state: INITIAL_NAS_STATE,
      onUpdateIsoConfig: () => {},
      onNotify: () => {},
      connectionMode: 'preview',
      adminToken: null,
    })
  );
  assert.match(html, /Fertige Hardware-Presets/);
  assert.match(html, /Mini-PC &amp; Home-NAS/);
  assert.match(html, /Enterprise ZFS Pro-Server/);
  assert.match(html, /Live-Konfigurationsprüfung vor dem TAR-Export/);
  assert.match(html, /Komplettes Archiso-Paket/);
});

test('UI-2. Overlay & Navigation regression guard: MobileEmergencyView outside Layout & ISO Studio in Daily Mode', () => {
  const { React, INITIAL_NAS_STATE, DAILY_CORE_SECTIONS, MobileEmergencyView, wrap } = harness;
  assert.ok(DAILY_CORE_SECTIONS.includes('isobuilder'), 'isobuilder must remain accessible in DAILY_CORE_SECTIONS');
  assert.ok(DAILY_CORE_SECTIONS.includes('network'), 'network must remain accessible in DAILY_CORE_SECTIONS');
  assert.ok(DAILY_CORE_SECTIONS.includes('terminal'), 'terminal must remain accessible in DAILY_CORE_SECTIONS');

  const appSrc = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');
  const layoutCloseIdx = appSrc.lastIndexOf('</Layout>');
  const mobileOverlayIdx = appSrc.indexOf('{mobileConsoleOpen &&');
  assert.ok(layoutCloseIdx > 0 && mobileOverlayIdx > layoutCloseIdx, 'MobileEmergencyView must render OUTSIDE <Layout> so it never clips behind taskbar');

  const layoutSrc = fs.readFileSync(path.join(ROOT, 'src/components/Layout.tsx'), 'utf8');
  assert.match(
    layoutSrc,
    /getItem\('arctis_experience_mode'\)\s*===\s*'daily'\s*\?\s*'daily'\s*:\s*'expert'/,
    'Browser client default experienceMode must be expert so full Arch UI is immediately usable'
  );

  const mobileHtml = wrap(
    React.createElement(MobileEmergencyView, {
      state: INITIAL_NAS_STATE,
      connectionMode: 'preview',
      adminToken: null,
      onNotify: () => {},
      onExitMobileMode: () => {},
    })
  );
  assert.match(mobileHtml, /Zurück zum Desktop/);
});

test('UI-3. Systemd-Timer Scheduler renders 1-click NAS maintenance templates & calendar presets', () => {
  const { React, LiveSystemdTimerSchedulerPanel, wrap } = harness;
  const html = wrap(
    React.createElement(LiveSystemdTimerSchedulerPanel, {
      isLiveMode: false,
      liveAuthToken: null,
      onLog: () => {},
    })
  );
  assert.match(html, /1-Klick NAS Wartungs-Vorlagen/);
  assert.match(html, /ZFS Pool-Scrub/);
  assert.match(html, /Auto-Snapshots/);
  assert.match(html, /Backup &amp; Sync/);
  assert.match(html, /Arch Update-Check/);
  assert.match(html, /Monatlich 1\. So 02:00/);
  assert.match(html, /arctis-task-zfs-scrub\.timer/);
});

test('UI-4. Guided 4-step Storage, Share & User Rights wizard renders cleanly', () => {
  const { React, INITIAL_NAS_STATE, GuidedWorkflowWizardModal, wrap } = harness;
  const html = wrap(
    React.createElement(GuidedWorkflowWizardModal, {
      open: true,
      initialWorkflow: 'storage-share-setup',
      connectionMode: 'preview',
      adminToken: null,
      existingPools: INITIAL_NAS_STATE.pools,
      existingUsers: INITIAL_NAS_STATE.users,
      onProvisionStorageShare: () => {},
      onClose: () => {},
      onNotify: () => {},
      onNavigate: () => {},
    })
  );
  assert.match(html, /Pool, Freigabe &amp; Nutzerrechte/);
  assert.match(html, /1\. Pool/);
  assert.match(html, /2\. Freigabe/);
  assert.match(html, /3\. Nutzer/);
  assert.match(html, /4\. Anlegen/);
});

test('UI-5. Multi-Node Fleet Cockpit renders side-by-side comparison matrix & remote actions', () => {
  const { React, MultiNasFleetPanel, ARCTIS_CURRENT_VERSION, wrap } = harness;
  const html = wrap(
    React.createElement(MultiNasFleetPanel, {
      connectionMode: 'preview',
      adminToken: null,
      hostname: 'arctis-nas-01',
      onNotify: () => {},
    })
  );
  assert.match(html, /Direktvergleich/);
  assert.match(html, /Remote-Aktionen/);
  assert.match(html, /Pre-Flight/);
  assert.match(html, new RegExp(`v${ARCTIS_CURRENT_VERSION.replace(/\./g, '\\.')}`));
});

test('UI-6. Core NAS views render without runtime exceptions in both Expert and Daily modes', () => {
  const {
    React,
    INITIAL_NAS_STATE,
    wrap,
    DashboardView,
    StoragePoolsView,
    NetworkVpnView,
    DockerView,
    CloudBackupView,
    SharesView,
    FileManagerView,
    WebTerminalView,
  } = harness;
  const noop = () => {};

  const renders = [
    ['DashboardView', React.createElement(DashboardView, { state: INITIAL_NAS_STATE, onNavigate: noop, connectionMode: 'preview', adminToken: null })],
    ['StoragePoolsView (expert)', React.createElement(StoragePoolsView, { state: INITIAL_NAS_STATE, onCreatePool: noop, onScrubPool: noop, onTogglePoolCompression: noop, onAddSpecialVdev: noop, onCreateMdadmArray: noop, onDeleteMdadmArray: noop, onToggleMdadmScrub: noop, onUpdateMergerFs: noop, onUpdateSnapRaid: noop, onRunSnapRaidAction: noop, onCreateVeraCrypt: noop, onToggleMountVeraCrypt: noop, onDeleteVeraCrypt: noop, onUpdateBitwarden: noop, onMountForeign: noop, onUnmountForeign: noop, onStartForeignImport: noop, onNotify: noop, connectionMode: 'preview', adminToken: null })],
    ['NetworkVpnView (daily)', React.createElement(NetworkVpnView, { state: INITIAL_NAS_STATE, onAddWgClient: noop, onToggleWgClient: noop, onDeleteWgClient: noop, onUpdateTailscale: noop, onAddOpenVpnClient: noop, onToggleOpenVpnClient: noop, onDeleteOpenVpnClient: noop, onAddBond: noop, onDeleteBond: noop, onAddVlan: noop, onDeleteVlan: noop, onUpdateNicMtu: noop, onToggleNicDriverAutostart: noop, onNotify: noop, connectionMode: 'preview', adminToken: null }), 'daily'],
    ['DockerView (daily)', React.createElement(DockerView, { state: INITIAL_NAS_STATE, onToggleContainer: noop, onDeployContainer: noop, onToggleLxde: noop, onCreateLxde: noop, onToggleVm: noop, onCreateVm: noop, onToggleK3s: noop, onUpdateK3sConfig: noop, onScaleK3sPod: noop, onInstallHelmChart: noop, onNotify: noop, connectionMode: 'preview', adminToken: null }), 'daily'],
    ['CloudBackupView (daily)', React.createElement(CloudBackupView, { state: INITIAL_NAS_STATE, onCreateCloudJob: noop, onRunCloudJob: noop, onToggleCloudJob: noop, onDeleteCloudJob: noop, onRunReplication: noop, onCreateReplication: noop, onCreateRsync: noop, onRunRsync: noop, onToggleSyncthing: noop, onNotify: noop, connectionMode: 'preview', adminToken: null }), 'daily'],
    ['SharesView', React.createElement(SharesView, { state: INITIAL_NAS_STATE, onAddSmb: noop, onToggleSmb: noop, onUpdateSmb: noop, onDeleteSmb: noop, onAddNfs: noop, onToggleNfs: noop, onDeleteNfs: noop, onUpdateSftps: noop, onUpdateS3: noop, onAddS3Bucket: noop, onDeleteS3Bucket: noop, onUpdateWebDav: noop, onUpdateTimeMachine: noop, onUpdateAfp: noop, onUpdateDlna: noop, onNotify: noop, connectionMode: 'preview', adminToken: null })],
    ['FileManagerView', React.createElement(FileManagerView, { state: INITIAL_NAS_STATE, connectionMode: 'preview', adminToken: null, onNotify: noop })],
    ['WebTerminalView', React.createElement(WebTerminalView, { state: INITIAL_NAS_STATE, connectionMode: 'preview', adminToken: null, onNotify: noop })],
  ];

  for (const [name, el, mode] of renders) {
    const html = wrap(el, mode || 'expert');
    assert.ok(html.length > 200, `${name} rendered unexpectedly short markup (${html.length} chars)`);
  }
});

test('UI-7. Arch ISO Studio TAR-Export packs valid POSIX USTAR headers, checksums & executables across presets', async () => {
  const { INITIAL_NAS_STATE, generateArchIsoProjectFiles, buildUstarTarBlob } = harness;
  const presetVariants = [
    { ...INITIAL_NAS_STATE, isoConfig: { ...INITIAL_NAS_STATE.isoConfig, kernelFlavor: 'linux-lts', includeZfs: true } },
    { ...INITIAL_NAS_STATE, isoConfig: { ...INITIAL_NAS_STATE.isoConfig, kernelFlavor: 'linux-zen', includeDocker: true } },
  ];

  for (const variant of presetVariants) {
    const files = generateArchIsoProjectFiles(variant);
    const entries = files.map((f) => ({
      path: f.path,
      content: f.content,
      mode: f.executable ? 0o755 : 0o644,
    }));
    const blob = buildUstarTarBlob(entries);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    assert.equal(bytes.length % 512, 0, 'TAR archive size must be a multiple of 512 bytes');
    assert.ok(bytes.length >= 2048, 'TAR archive unexpectedly small');

    // Parse every 512-byte POSIX USTAR header and validate magic + header checksum
    let offset = 0;
    const parsedFiles = [];
    const decoder = new TextDecoder();
    while (offset + 512 <= bytes.length) {
      const hdr = bytes.subarray(offset, offset + 512);
      if (hdr.every((b) => b === 0)) break; // EOF zero blocks
      const magic = decoder.decode(hdr.subarray(257, 262));
      assert.equal(magic, 'ustar', `Invalid USTAR magic "${magic}" at offset ${offset}`);
      const storedCksum = parseInt(decoder.decode(hdr.subarray(148, 155)).replace(/\0.*/, '').trim(), 8);
      let computed = 0;
      for (let i = 0; i < 512; i += 1) {
        computed += i >= 148 && i < 156 ? 32 : hdr[i];
      }
      assert.equal(storedCksum, computed, `TAR header checksum mismatch at offset ${offset}`);
      const name = decoder.decode(hdr.subarray(0, 100)).replace(/\0.*/, '');
      const prefix = decoder.decode(hdr.subarray(345, 500)).replace(/\0.*/, '');
      const fullPath = prefix ? `${prefix}/${name}` : name;
      const mode = parseInt(decoder.decode(hdr.subarray(100, 108)).replace(/\0.*/, '').trim(), 8);
      const size = parseInt(decoder.decode(hdr.subarray(124, 136)).replace(/\0.*/, '').trim(), 8);
      parsedFiles.push({ fullPath, mode, size });
      offset += 512 + Math.ceil(size / 512) * 512;
    }

    assert.equal(parsedFiles.length, entries.length, 'Every generated Archiso file must be present in TAR');
    const buildSh = parsedFiles.find((f) => f.fullPath.endsWith('build-iso.sh'));
    assert.ok(buildSh && buildSh.size > 100, 'build-iso.sh must be packed with non-zero payload');
    assert.equal(buildSh.mode, 0o755, 'build-iso.sh must carry executable mode 0755');
  }
});

test('UI-8. Configuration Time-Machine renders timeline/diff/rollback & pure diff engine detects exact changes', () => {
  const { React, INITIAL_NAS_STATE, ConfigTimeMachinePanel, computeLocalConfigDiff, wrap } = harness;
  const modifiedState = {
    ...INITIAL_NAS_STATE,
    hostname: 'arctis-nas-staging',
    smbShares: [...INITIAL_NAS_STATE.smbShares, { ...INITIAL_NAS_STATE.smbShares[0], id: 'smb-extra', name: 'archiv' }],
  };
  const diff = computeLocalConfigDiff(INITIAL_NAS_STATE, modifiedState);
  assert.ok(diff.totalChanges >= 2, `Expected >= 2 diff entries, got ${diff.totalChanges}`);
  assert.ok(
    diff.entries.some((e) => e.path === 'hostname' && e.after === 'arctis-nas-staging'),
    'Diff engine must report hostname modification'
  );

  const html = wrap(
    React.createElement(ConfigTimeMachinePanel, {
      state: INITIAL_NAS_STATE,
      connectionMode: 'preview',
      adminToken: null,
      onRestoreState: () => {},
      onNotify: () => {},
    })
  );
  assert.match(html, /Konfigurations-Zeitreise mit Diff &amp; 1-Klick-Rollback/);
  assert.match(html, /Snapshot jetzt sichern/);
  assert.match(html, /Diff-Inspektor/);
  assert.match(html, /1-Klick-Rollback/);
});

test('UI-9. Interactive Drive-Bay Slot Map with S.M.A.R.T. Quick-Check & Customizable Dashboard Favorites Bar', () => {
  const { React, INITIAL_NAS_STATE, DriveBayTopologyPanel, DashboardView, wrap } = harness;
  const bayHtml = wrap(
    React.createElement(DriveBayTopologyPanel, {
      disks: INITIAL_NAS_STATE.disks,
      connectionMode: 'preview',
      adminToken: null,
      onNotify: () => {},
    })
  );
  assert.match(bayHtml, /Interaktiver Laufwerks-Slot-Plan, S\.M\.A\.R\.T\.-Schnellcheck/);
  assert.match(bayHtml, /S\.M\.A\.R\.T\.-Schnellcheck starten/);
  assert.match(bayHtml, /Kurz-Selbsttest \(-t short\)/);
  assert.match(bayHtml, /LED Ortung/);

  const dashHtml = wrap(
    React.createElement(DashboardView, {
      state: INITIAL_NAS_STATE,
      onNavigate: () => {},
      connectionMode: 'preview',
      adminToken: null,
    })
  );
  assert.match(dashHtml, /Favoriten anpassen/);
  assert.match(dashHtml, /Drive-Bay &amp; S\.M\.A\.R\.T\./);
  assert.match(dashHtml, /Konfig-Zeitreise/);
  assert.match(dashHtml, /Laufwerks-Slot-Übersicht &amp; S\.M\.A\.R\.T\.-Status/);
  assert.match(dashHtml, /Konfigurations-Zeitreise, Diff &amp; 1-Klick-Rollback/);
});

test('UI-10. Dual-View Disk Replacement & Pool Expansion Wizard renders both View 1 (Guided) & View 2 (Expert Checklist)', () => {
  const { React, DiskReplaceWizardPanel, wrap } = harness;
  const guidedHtml = wrap(
    React.createElement(DiskReplaceWizardPanel, {
      liveConnected: false,
      liveAuthToken: null,
      initialViewMode: 'guided',
    })
  );
  assert.match(guidedHtml, /Ansicht 1: Geführter Assistent/);
  assert.match(guidedHtml, /Ansicht 2: Experten-Checkliste &amp; Befehle/);
  assert.match(guidedHtml, /zpool replace starten/);
  assert.match(guidedHtml, /Pool-Erweiterung: Automatische Hot-Spare-Reserve hinzufügen/);

  const expertHtml = wrap(
    React.createElement(DiskReplaceWizardPanel, {
      liveConnected: false,
      liveAuthToken: null,
      initialViewMode: 'expert',
    })
  );
  assert.match(expertHtml, /Experten-Checkliste &amp; Direkte Arch-Linux-Befehle/);
  assert.match(expertHtml, /ledctl locate=\/dev\/sdc/);
  assert.match(expertHtml, /zpool replace -f tank \/dev\/sdc \/dev\/sde/);
  assert.match(expertHtml, /zpool add tank spare \/dev\/sde/);
});

test('UI-11. Snapshot File Browser, Docker Stack-Studio (.env) & Security TLS Scorecard render cleanly', () => {
  const {
    React,
    INITIAL_NAS_STATE,
    SnapshotFileBrowserPanel,
    LiveDockerComposeManagerPanel,
    SecurityAdvisorPanel,
    wrap,
  } = harness;

  const snapHtml = wrap(
    React.createElement(SnapshotFileBrowserPanel, {
      liveConnected: false,
      liveAuthToken: null,
    })
  );
  assert.match(snapHtml, /Interaktiver Snapshot- &amp; Backup-Dateibrowser mit Einzel-Restore/);
  assert.match(snapHtml, /Sicher in _restored\/ Ordner/);
  assert.match(snapHtml, /Einzel-Restore/);

  const dockerHtml = wrap(
    React.createElement(LiveDockerComposeManagerPanel, {
      isLiveMode: false,
      liveAuthToken: null,
      onLog: () => {},
    })
  );
  assert.match(dockerHtml, /Docker Stack-Studio \(\.env-Editor, Live-Logs &amp; Image-Update-Check\)/);
  assert.match(dockerHtml, /Compose-Stacks &amp; \.env/);
  assert.match(dockerHtml, /immich-server/);

  const secHtml = wrap(
    React.createElement(SecurityAdvisorPanel, {
      state: INITIAL_NAS_STATE,
      connectionMode: 'preview',
      adminToken: null,
      onNotify: () => {},
    })
  );
  assert.match(secHtml, /TLS-Zertifikate &amp; Ablaufwarnung/);
  assert.match(secHtml, /in 1 Klick härten/);
  assert.match(secHtml, /Scorecard \(\.json\)/);
});

test('UI-12. Dockable Global Live Console & Job Drawer stays collapsed by default and renders cleanly when docked', () => {
  const { React, GlobalLiveConsoleDrawer, wrap } = harness;
  const closedHtml = wrap(
    React.createElement(GlobalLiveConsoleDrawer, {
      open: false,
      onClose: () => {},
      connectionMode: 'preview',
      adminToken: null,
    })
  );
  assert.equal(closedHtml, '', 'Collapsed GlobalLiveConsoleDrawer must render zero overlay DOM');

  const openHtml = wrap(
    React.createElement(GlobalLiveConsoleDrawer, {
      open: true,
      onClose: () => {},
      connectionMode: 'preview',
      adminToken: null,
      hostname: 'arctisos-nas',
      primaryPoolName: 'tank',
    })
  );
  assert.match(openHtml, /Schnell-Konsole/);
  assert.match(openHtml, /Live-Job-Leiste/);
  assert.match(openHtml, /zpool status/);
  assert.match(openHtml, /Strg\+J zum Umschalten/);

  const appSrc = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');
  const layoutCloseIdx = appSrc.lastIndexOf('</Layout>');
  const drawerIdx = appSrc.indexOf('<GlobalLiveConsoleDrawer');
  assert.ok(layoutCloseIdx > 0 && drawerIdx > layoutCloseIdx, 'GlobalLiveConsoleDrawer must mount outside </Layout>');
});

test('UI-13. Dual-View Restore-Drill Proof Studio & Nginx Reverse-Proxy Studio render Guided + Expert views cleanly', () => {
  const { React, RestoreDrillsLivePanel, LiveNginxProxyTlsPanel, wrap } = harness;
  const drillGuided = wrap(
    React.createElement(RestoreDrillsLivePanel, {
      connectionMode: 'preview',
      adminToken: null,
      initialViewMode: 'guided',
    })
  );
  assert.match(drillGuided, /Ansicht 1: Geführter Assistent/);
  assert.match(drillGuided, /Ansicht 2: Experten-Checkliste/);
  assert.match(drillGuided, /Markdown-Report/);
  assert.match(drillGuided, /JSON-Nachweis/);
  assert.match(drillGuided, /Alle Ziele prüfen/);

  const drillExpert = wrap(
    React.createElement(RestoreDrillsLivePanel, {
      connectionMode: 'preview',
      adminToken: null,
      initialViewMode: 'expert',
    })
  );
  assert.match(drillExpert, /Experten-Checkliste: Restore-Verifikation/);
  assert.match(drillExpert, /restic check --read-data-subset=5%/);

  const nginxGuided = wrap(
    React.createElement(LiveNginxProxyTlsPanel, {
      connectionMode: 'offline-preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'guided',
    })
  );
  assert.match(nginxGuided, /Nginx Reverse-Proxy-Studio mit Auto-TLS &amp; Erreichbarkeitstest/);
  assert.match(nginxGuided, /Erreichbarkeitstest/);
  assert.match(nginxGuided, /Upstream testen/);

  const nginxExpert = wrap(
    React.createElement(LiveNginxProxyTlsPanel, {
      connectionMode: 'offline-preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(nginxExpert, /Generierter Nginx Server-Block/);
  assert.match(nginxExpert, /sudo nginx -t/);
});

test('UI-14. Dual-View WireGuard Split-Tunnel QR Wizard & Energy/Cost/UPS Dry-Run Studio render cleanly', () => {
  const { React, LiveWireGuardPeerManagerPanel, SmartEnergyWolPanel, wrap } = harness;
  const wgGuided = wrap(
    React.createElement(LiveWireGuardPeerManagerPanel, {
      connectionMode: 'offline-preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'guided',
    })
  );
  assert.match(wgGuided, /WireGuard-Client-Assistent mit QR-Code &amp; Split-Tunnel-Profilen/);
  assert.match(wgGuided, /Voll-Tunnel \(Alle Daten über NAS\)/);
  assert.match(wgGuided, /Split-Tunnel: Heimnetz &amp; LAN/);
  assert.match(wgGuided, /Split-Tunnel: Nur NAS &amp; VPN-Subnetz/);

  const wgExpert = wrap(
    React.createElement(LiveWireGuardPeerManagerPanel, {
      connectionMode: 'offline-preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(wgExpert, /sudo wg show wg0/);

  const energyGuided = wrap(
    React.createElement(SmartEnergyWolPanel, {
      liveConnected: false,
      liveAuthToken: null,
      initialViewMode: 'guided',
    })
  );
  assert.match(energyGuided, /Stromkosten-Rechner &amp; Lüfter-Zeitplan/);
  assert.match(energyGuided, /USV-Notabschalt-Trockenlauf/);
  assert.match(energyGuided, /Trockenlauf starten/);

  const energyExpert = wrap(
    React.createElement(SmartEnergyWolPanel, {
      liveConnected: false,
      liveAuthToken: null,
      initialViewMode: 'expert',
    })
  );
  assert.match(energyExpert, /Experten-Checkliste: Energie-, Lüfter- &amp; USV-Befehle/);
});

test('UI-15. Global Unified Log, Audit & Incident Search tab in Console Drawer renders search & filter bar', () => {
  const { React, GlobalLiveConsoleDrawer, wrap } = harness;
  const logsHtml = wrap(
    React.createElement(GlobalLiveConsoleDrawer, {
      open: true,
      onClose: () => {},
      connectionMode: 'preview',
      adminToken: null,
      hostname: 'arctisos-nas',
      primaryPoolName: 'tank',
      initialTab: 'logs',
    })
  );
  assert.match(logsHtml, /Logs &amp; Audits Suche/);
  assert.match(logsHtml, /Globale Log-, Audit- &amp; Ereignissuche/);
  assert.match(logsHtml, /Admin-Audit/);
  assert.match(logsHtml, /Systemd-Journal/);
  assert.match(logsHtml, /restore_drill|SHA-256|TLS-Zertifikat/);
});

test('UI-16. Dual-View Arch Update Pilot (Risk-Check) & Storage Growth Forecast + Space Cleaner render cleanly', () => {
  const { React, MaintenancePilotPanel, CapacityEnergyForecastPanel, wrap } = harness;
  const maintGuided = wrap(
    React.createElement(MaintenancePilotPanel, {
      connectionMode: 'preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'guided',
    })
  );
  assert.match(maintGuided, /Arch-Paket-Risikocheck/);
  assert.match(maintGuided, /linux-lts/);
  assert.match(maintGuided, /KRITISCH/);

  const maintExpert = wrap(
    React.createElement(MaintenancePilotPanel, {
      connectionMode: 'preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(maintExpert, /Experten-Checkliste &amp; Direkte pacman-/);
  assert.match(maintExpert, /sudo pacman -Syu/);

  const capGuided = wrap(
    React.createElement(CapacityEnergyForecastPanel, {
      connectionMode: 'preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'guided',
    })
  );
  assert.match(capGuided, /Wann ist mein Pool voll/);
  assert.match(capGuided, /1-Klick Speicherfresser-Assistent/);
  assert.match(capGuided, /Alle sicheren bereinigen/);

  const capExpert = wrap(
    React.createElement(CapacityEnergyForecastPanel, {
      connectionMode: 'preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(capExpert, /Experten-Checkliste &amp; Direkte Speicher-Diagnosebefehle/);
  assert.match(capExpert, /paccache -rk2/);
});

test('UI-17. Dual-View Offline Emergency Handbook (PDF/HTML) & 1-Click App Blueprints render cleanly', () => {
  const { React, EmergencyRecoveryPanel, AppStackDeployerPanel, wrap } = harness;
  const emergGuided = wrap(
    React.createElement(EmergencyRecoveryPanel, {
      connectionMode: 'preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'guided',
    })
  );
  assert.match(emergGuided, /Offline Notfall-Handbuch Generator/);
  assert.match(emergGuided, /Offline-Handbuch \(\.html\)/);
  assert.match(emergGuided, /Notfall-Handbuch \(\.pdf\) erzeugen/);

  const emergExpert = wrap(
    React.createElement(EmergencyRecoveryPanel, {
      connectionMode: 'preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(emergExpert, /Experten-Recovery-Checkliste/);
  assert.match(emergExpert, /zpool import -f tank/);

  const appGuided = wrap(
    React.createElement(AppStackDeployerPanel, {
      connectionMode: 'preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'guided',
    })
  );
  assert.match(appGuided, /Immich Foto-Cloud/);
  assert.match(appGuided, /Jellyfin Medienserver/);
  assert.match(appGuided, /Paperless-ngx Dokumentenarchiv/);
  assert.match(appGuided, /Vaultwarden Passwort-Tresor/);
  assert.match(appGuided, /In Backup-Plan aufnehmen/);

  const appExpert = wrap(
    React.createElement(AppStackDeployerPanel, {
      connectionMode: 'preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(appExpert, /docker-compose\.yml/);
  assert.match(appExpert, /\.env Konfiguration/);
});

test('UI-18. Dual-View Live Client-Traffic Monitor & Interactive IPS Blocklist render both views cleanly', () => {
  const { React, LiveFirewallGuardPanel, wrap } = harness;
  const fwGuided = wrap(
    React.createElement(LiveFirewallGuardPanel, {
      connectionMode: 'offline-preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'guided',
    })
  );
  assert.match(fwGuided, /Live Client-Traffic-Monitor/);
  assert.match(fwGuided, /Interaktive IPS-Sperrliste/);
  assert.match(fwGuided, /Admin-IP geschützt/);
  assert.match(fwGuided, /Entsperren/);

  const fwExpert = wrap(
    React.createElement(LiveFirewallGuardPanel, {
      connectionMode: 'offline-preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(fwExpert, /sudo ss -tunap state established/);
  assert.match(fwExpert, /sudo nft -a list ruleset/);
});

test('UI-19. Dual-View Offsite 3-2-1 Replication & KVM VM Quick-Assistant render Guided + Expert views cleanly', () => {
  const { React, ZfsOffsiteReplicationPanel, KvmCloudInitSnapshotPanel, wrap } = harness;
  const offGuided = wrap(
    React.createElement(ZfsOffsiteReplicationPanel, {
      connectionMode: 'preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'guided',
    })
  );
  assert.match(offGuided, /Offsite-Replikations-Assistent \(3-2-1 SSH-Sync/);
  assert.match(offGuided, /3-2-1 Backup-Status/);
  assert.match(offGuided, /Upload-Limit \(MBit\/s\)/);
  assert.match(offGuided, /Ansicht 1: Geführter Assistent/);
  assert.match(offGuided, /Ansicht 2: Experten-Checkliste/);

  const offExpert = wrap(
    React.createElement(ZfsOffsiteReplicationPanel, {
      connectionMode: 'preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(offExpert, /Experten-Checkliste für ausfallsichere 3-2-1 ZFS-Offsite-Replikation/);
  assert.match(offExpert, /zfs send/);
  assert.match(offExpert, /zfs recv -s/);

  const kvmGuided = wrap(
    React.createElement(KvmCloudInitSnapshotPanel, {
      liveConnected: false,
      liveAuthToken: null,
      initialViewMode: 'guided',
    })
  );
  assert.match(kvmGuided, /KVM VM-Schnellassistent \(Cloud-Init, VirtIO/);
  assert.match(kvmGuided, /Home Assistant OS/);
  assert.match(kvmGuided, /Windows 11 VirtIO/);
  assert.match(kvmGuided, /Live Cloud-Init user-data Vorschau/);

  const kvmExpert = wrap(
    React.createElement(KvmCloudInitSnapshotPanel, {
      liveConnected: false,
      liveAuthToken: null,
      initialViewMode: 'expert',
    })
  );
  assert.match(kvmExpert, /virt-install/);
  assert.match(kvmExpert, /virsh snapshot-create-as/);
});

test('UI-20. Dual-View LAN & Pool Benchmark Studio renders 1G/2.5G/10G Bottleneck Analyzer + Expert fio/iperf3 commands', () => {
  const { React, StorageBenchArcPanel, wrap } = harness;
  const benchGuided = wrap(
    React.createElement(StorageBenchArcPanel, {
      connectionMode: 'preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'guided',
    })
  );
  assert.match(benchGuided, /LAN- &amp; Pool-Benchmark-Studio \(2\.5G\/10G Durchsatz, IOPS/);
  assert.match(benchGuided, /Flaschenhals-Check starten/);
  assert.match(benchGuided, /2\.5GbE LAN/);
  assert.match(benchGuided, /10GbE LAN/);

  const benchExpert = wrap(
    React.createElement(StorageBenchArcPanel, {
      connectionMode: 'preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(benchExpert, /iperf3 -s -p 5201/);
  assert.match(benchExpert, /fio --name=seq/);
});

test('UI-21. Dual-View Share Rights Matrix & Guest Links + Central Alarm & Daily Digest Studio render cleanly', () => {
  const { React, INITIAL_NAS_STATE, ShareAclDebuggerPanel, PushNotificationsPanel, wrap } = harness;
  const aclGuided = wrap(
    React.createElement(ShareAclDebuggerPanel, {
      connectionMode: 'preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'guided',
    })
  );
  assert.match(aclGuided, /Interaktive Rechte-Matrix \(Benutzer × SMB-Freigaben\)/);
  assert.match(aclGuided, /Ablaufende Gast-Freigabe-Links/);
  assert.match(aclGuided, /RW · Lesen\+Schreiben/);

  const aclExpert = wrap(
    React.createElement(ShareAclDebuggerPanel, {
      connectionMode: 'preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(aclExpert, /getfacl -p/);
  assert.match(aclExpert, /setfacl -R -m/);

  const alarmGuided = wrap(
    React.createElement(PushNotificationsPanel, {
      state: INITIAL_NAS_STATE,
      onUpdatePushNotifications: () => {},
      onNotify: () => {},
      connectionMode: 'preview',
      adminToken: null,
      initialViewMode: 'guided',
    })
  );
  assert.match(alarmGuided, /Zentrales Alarm- &amp; Tagesbericht-Studio/);
  assert.match(alarmGuided, /Ruhezeiten &amp; Alarm-Schwellwerte/);
  assert.match(alarmGuided, /Automatischer Tagesbericht/);
  assert.match(alarmGuided, /Tagesbericht jetzt testen/);

  const alarmExpert = wrap(
    React.createElement(PushNotificationsPanel, {
      state: INITIAL_NAS_STATE,
      onUpdatePushNotifications: () => {},
      onNotify: () => {},
      connectionMode: 'preview',
      adminToken: null,
      initialViewMode: 'expert',
    })
  );
  assert.match(alarmExpert, /ntfy Push-Alarm per curl testen/);
  assert.match(alarmExpert, /msmtp -v/);
});

test('UI-22. v2.99.0 Dual-View USB Cold-Vault & S3/RustFS Studio render Guided + Expert views cleanly', () => {
  const { React, INITIAL_NAS_STATE, UsbColdVaultPanel, RustfsObjectBrowserPanel, wrap } = harness;
  const usbGuided = wrap(
    React.createElement(UsbColdVaultPanel, {
      connectionMode: 'preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'guided',
    })
  );
  assert.match(usbGuided, /Air-Gap USB Cold-Backup-Tresor/);
  assert.match(usbGuided, /SHA-256-Backup-Beleg erstellen/);
  assert.match(usbGuided, /Schritt 1 · Anstecken/);
  assert.match(usbGuided, /LUKS-verschlüsselt/);

  const usbExpert = wrap(
    React.createElement(UsbColdVaultPanel, {
      connectionMode: 'preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(usbExpert, /Air-Gap Cold-Backup Experten-Checkliste/);
  assert.match(usbExpert, /udisksctl power-off/);
  assert.match(usbExpert, /cryptsetup luksOpen/);

  const s3Guided = wrap(
    React.createElement(RustfsObjectBrowserPanel, {
      s3: INITIAL_NAS_STATE.s3Storage,
      connectionMode: 'offline-preview',
      adminToken: null,
      onUpdateS3: () => {},
      onRequireAuth: () => {},
      onNotify: () => {},
      initialViewMode: 'guided',
    })
  );
  assert.match(s3Guided, /S3 \/ RustFS Objekt-Speicher-Studio/);
  assert.match(s3Guided, /Bucket-Quotas/);
  assert.match(s3Guided, /Restic \/ Proxmox Profile/);

  const s3Expert = wrap(
    React.createElement(RustfsObjectBrowserPanel, {
      s3: INITIAL_NAS_STATE.s3Storage,
      connectionMode: 'offline-preview',
      adminToken: null,
      onUpdateS3: () => {},
      onRequireAuth: () => {},
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(s3Expert, /mc alias set arctis/);
  assert.match(s3Expert, /aws --endpoint-url/);
});

test('UI-23. v2.99.0 Dual-View Duplicate Hygiene Scanner & Proxmox/ESXi SAN Assistant render Guided + Expert views', () => {
  const { React, INITIAL_NAS_STATE, StorageDuplicateAnalyzerPanel, IscsiTargetPanel, wrap } = harness;
  const dupGuided = wrap(
    React.createElement(StorageDuplicateAnalyzerPanel, {
      availableRoots: [{ path: '/srv/fotos', label: 'Fotos' }],
      connectionMode: 'offline-preview',
      adminToken: null,
      onRequireAuth: () => {},
      onNotify: () => {},
      initialViewMode: 'guided',
    })
  );
  assert.match(dupGuided, /Duplikat- &amp; Speicher-Hygiene-Scanner/);
  assert.match(dupGuided, /ISOs &amp; Images/);
  assert.match(dupGuided, /Nur sichere Kopien markieren/);

  const dupExpert = wrap(
    React.createElement(StorageDuplicateAnalyzerPanel, {
      availableRoots: [{ path: '/srv/fotos', label: 'Fotos' }],
      connectionMode: 'offline-preview',
      adminToken: null,
      onRequireAuth: () => {},
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(dupExpert, /fdupes -r -S/);
  assert.match(dupExpert, /rdfind -makehardlinks true/);

  const sanGuided = wrap(
    React.createElement(IscsiTargetPanel, {
      state: INITIAL_NAS_STATE,
      onUpdateTargets: () => {},
      onNotify: () => {},
      connectionMode: 'offline-preview',
      adminToken: null,
      initialViewMode: 'guided',
    })
  );
  assert.match(sanGuided, /Proxmox VE &amp; VMware ESXi SAN-Assistent/);
  assert.match(sanGuided, /Proxmox iSCSI \+ LVM-Thin/);
  assert.match(sanGuided, /pvesm add iscsi/);

  const sanExpert = wrap(
    React.createElement(IscsiTargetPanel, {
      state: INITIAL_NAS_STATE,
      onUpdateTargets: () => {},
      onNotify: () => {},
      connectionMode: 'offline-preview',
      adminToken: null,
      initialViewMode: 'expert',
    })
  );
  assert.match(sanExpert, /sudo targetcli ls \/iscsi/);
  assert.match(sanExpert, /esxcli iscsi adapter discovery/);
});

test('UI-24. v2.99.0 Dual-View Zero-Trust 2FA, Passkey, Recovery-Codes & Active Sessions Center renders Guided + Expert views', () => {
  const { React, INITIAL_NAS_STATE, Hardware2faPanel, wrap } = harness;
  const ztGuided = wrap(
    React.createElement(Hardware2faPanel, {
      state: INITIAL_NAS_STATE,
      connectionMode: 'offline-preview',
      adminToken: null,
      onUpdateTwoFactor: () => {},
      onNotify: () => {},
      initialViewMode: 'guided',
    })
  );
  assert.match(ztGuided, /Zero-Trust 2FA-, Passkey- &amp; Sitzungs-Zentrale/);
  assert.match(ztGuided, /Notfall-Recovery-Codes \(8 Einmal-Codes\)/);
  assert.match(ztGuided, /Aktive Admin-Sitzungen/);
  assert.match(ztGuided, /Alle anderen Sitzungen beenden/);

  const ztExpert = wrap(
    React.createElement(Hardware2faPanel, {
      state: INITIAL_NAS_STATE,
      connectionMode: 'offline-preview',
      adminToken: null,
      onUpdateTwoFactor: () => {},
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(ztExpert, /ykman info &amp;&amp; ykman piv info/);
  assert.match(ztExpert, /pamu2fcfg -o pam:\/\/arctis-nas/);
  assert.match(ztExpert, /ssh-keygen -t ed25519-sk/);
});

test('UI-25. v3.0.0 Dual-View Docker Backup Vault & Local LAN-HTTPS-CA (Wildcard + Client-Trust) render Guided + Expert views', () => {
  const { React, DockerBackupVaultPanel, LocalHttpsCaPanel, wrap } = harness;
  const dockGuided = wrap(
    React.createElement(DockerBackupVaultPanel, {
      connectionMode: 'preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'guided',
    })
  );
  assert.match(dockGuided, /Docker- &amp; Datenbank-Backup-Tresor/);
  assert.match(dockGuided, /Immich \+ PostgreSQL/);
  assert.match(dockGuided, /SHA-256 Backup-Manifest erstellen/);
  assert.match(dockGuided, /1-Klick-Restore/);

  const dockExpert = wrap(
    React.createElement(DockerBackupVaultPanel, {
      connectionMode: 'preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(dockExpert, /Konsistenz- &amp; Rollback-Checkliste/);
  assert.match(dockExpert, /pg_dumpall -U/);
  assert.match(dockExpert, /tar --zstd -cf/);

  const caGuided = wrap(
    React.createElement(LocalHttpsCaPanel, {
      connectionMode: 'preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'guided',
    })
  );
  assert.match(caGuided, /Lokale LAN-HTTPS-CA \(Wildcard \*\.nas\.local/);
  assert.match(caGuided, /Wildcard LAN \(\*\.nas\.local\)/);
  assert.match(caGuided, /Client-Trust-Export-Assistent/);
  assert.match(caGuided, /certutil -addstore/);

  const caExpert = wrap(
    React.createElement(LocalHttpsCaPanel, {
      connectionMode: 'preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(caExpert, /LAN-TLS &amp; Root-CA Experten-Checkliste/);
  assert.match(caExpert, /openssl verify -CAfile/);
  assert.match(caExpert, /certbot renew --dry-run/);
});

test('UI-26. v3.0.0 Dual-View Family/Team Onboarding & Ransomware-WORM (Canary + SMB Emergency Freeze) render Guided + Expert views', () => {
  const { React, INITIAL_NAS_STATE, FamilyTeamOnboardingPanel, WormRansomwarePanel, wrap } = harness;
  const obGuided = wrap(
    React.createElement(FamilyTeamOnboardingPanel, {
      connectionMode: 'preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'guided',
    })
  );
  assert.match(obGuided, /Familien- &amp; Team-Onboarding/);
  assert.match(obGuided, /Familienmitglied \(500 GB\)/);
  assert.match(obGuided, /Willkommenspaket \(\.txt\)/);
  assert.match(obGuided, /Linux \/ Arch CIFS-Mount/);

  const obExpert = wrap(
    React.createElement(FamilyTeamOnboardingPanel, {
      connectionMode: 'preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(obExpert, /ZFS-Quota &amp; Konten-Hardening Checkliste/);
  assert.match(obExpert, /zfs create -p -o refquota=/);
  assert.match(obExpert, /useradd -M -s \/usr\/sbin\/nologin/);

  const rwGuided = wrap(
    React.createElement(WormRansomwarePanel, {
      state: INITIAL_NAS_STATE,
      onUpdateWormLocks: () => {},
      onUpdateRansomwareGuard: () => {},
      onNotify: () => {},
      connectionMode: 'preview',
      adminToken: null,
      initialViewMode: 'guided',
    })
  );
  assert.match(rwGuided, /Ransomware-WORM-Tresor, Kanarienvogel-Köder &amp; SMB-Not-Aus/);
  assert.match(rwGuided, /SMB-Not-Aus \(Sofort sperren\)/);
  assert.match(rwGuided, /Kanarienvogel-Köderdatei aktiv überwachen/);
  assert.match(rwGuided, /365 Tage GoBD-Tresor/);

  const rwExpert = wrap(
    React.createElement(WormRansomwarePanel, {
      state: INITIAL_NAS_STATE,
      onUpdateWormLocks: () => {},
      onUpdateRansomwareGuard: () => {},
      onNotify: () => {},
      connectionMode: 'preview',
      adminToken: null,
      initialViewMode: 'expert',
    })
  );
  assert.match(rwExpert, /Ransomware-Abwehr &amp; WORM Experten-Checkliste/);
  assert.match(rwExpert, /smbcontrol smbd close-share/);
  assert.match(rwExpert, /\/usr\/local\/bin\/arctis-ransomware-guard\.sh/);
});

test('UI-27. v3.0.0 Dual-View GPU-Transcoding-Studio (QSV/NVENC/VA-API) for Jellyfin & Immich renders Guided + Expert views', () => {
  const { React, GpuTranscodingCenterPanel, wrap } = harness;
  const gpuGuided = wrap(
    React.createElement(GpuTranscodingCenterPanel, {
      token: null,
      connectionMode: 'preview',
      onNotify: () => {},
      initialViewMode: 'guided',
    })
  );
  assert.match(gpuGuided, /GPU-Transcoding-Studio \(Intel QuickSync, NVENC, VA-API\)/);
  assert.match(gpuGuided, /Intel UHD Graphics 770/);
  assert.match(gpuGuided, /\/dev\/dri\/renderD128/);
  assert.match(gpuGuided, /Immich ML &amp; Video/);

  const gpuExpert = wrap(
    React.createElement(GpuTranscodingCenterPanel, {
      token: null,
      connectionMode: 'preview',
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(gpuExpert, /GPU-Treiber &amp; \/dev\/dri Experten-Checkliste/);
  assert.match(gpuExpert, /vainfo --display drm --device/);
  assert.match(gpuExpert, /intel_gpu_top/);
});

test('UI-28. v3.1.0 Dual-View KVM VM-Backup-Tresor & SSH-Bastion Audit render Guided + Expert views', () => {
  const { React, KvmVmBackupVaultPanel, SshBastionAuditPanel, wrap } = harness;
  const kvmGuided = wrap(
    React.createElement(KvmVmBackupVaultPanel, {
      connectionMode: 'offline-preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'guided',
    })
  );
  assert.match(kvmGuided, /KVM-VM-Snapshot-Backup &amp; qcow2-Export-Tresor/);
  assert.match(kvmGuided, /SHA-256 Nachweis \(\.txt\)/);
  assert.match(kvmGuided, /home-assistant-os/);
  assert.match(kvmGuided, /1-Klick Live-Export \(fsfreeze \+ qcow2\)/);

  const kvmExpert = wrap(
    React.createElement(KvmVmBackupVaultPanel, {
      connectionMode: 'offline-preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(kvmExpert, /Experten-Checkliste: Konsistente KVM-VM-Backups/);
  assert.match(kvmExpert, /virsh domfsfreeze/);
  assert.match(kvmExpert, /qemu-img convert -O qcow2 -c/);

  const sshGuided = wrap(
    React.createElement(SshBastionAuditPanel, {
      connectionMode: 'preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'guided',
    })
  );
  assert.match(sshGuided, /SSH-Bastion, Fail2ban, SFTP-Dropboxes &amp; Fernzugriff-Audit/);
  assert.match(sshGuided, /Audit-Bericht \(\.txt\)/);
  assert.match(sshGuided, /Nur Ed25519 \/ FIDO2-Keys/);
  assert.match(sshGuided, /Gast-Dropbox 7T \(Nur Lesen\)/);

  const sshExpert = wrap(
    React.createElement(SshBastionAuditPanel, {
      connectionMode: 'preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(sshExpert, /Experten-Checkliste: OpenSSH-Bastion &amp; Fail2ban-Härtung/);
  assert.match(sshExpert, /fail2ban-client status sshd/);
  assert.match(sshExpert, /ssh-keygen -t ed25519 -a 100/);
});

test('UI-29. v3.1.0 Dual-View Cloud-2-Wege-Sync & ZFS-Verschlüsselung/TPM2 render Guided + Expert views', () => {
  const { React, CloudTwoWaySyncPanel, ZfsEncryptionTpm2Panel, wrap } = harness;
  const cloudGuided = wrap(
    React.createElement(CloudTwoWaySyncPanel, {
      connectionMode: 'preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'guided',
    })
  );
  assert.match(cloudGuided, /Cloud-2-Wege-Sync &amp; Hetzner \/ S3 \/ Nextcloud Backup-Studio/);
  assert.match(cloudGuided, /Hetzner Storage Box \(WebDAV \/ crypt\)/);
  assert.match(cloudGuided, /Nextcloud 2-Wege-Sync \(Familie\)/);
  assert.match(cloudGuided, /Vorschau des erzeugten rclone-Befehls/);

  const cloudExpert = wrap(
    React.createElement(CloudTwoWaySyncPanel, {
      connectionMode: 'preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(cloudExpert, /Experten-Checkliste: rclone bisync, crypt/);
  assert.match(cloudExpert, /rclone bisync \/srv\/tank\/Dokumente/);
  assert.match(cloudExpert, /arctis-cloud-sync\.timer/);

  const zfsGuided = wrap(
    React.createElement(ZfsEncryptionTpm2Panel, {
      liveConnected: false,
      liveAuthToken: null,
      initialViewMode: 'guided',
    })
  );
  assert.match(zfsGuided, /ZFS-Dataset-Verschlüsselung &amp; TPM2-Auto-Unlock Studio/);
  assert.match(zfsGuided, /Notfall-Recovery-Blatt \(\.txt\)/);
  assert.match(zfsGuided, /Finanzen &amp; Dokumente \(AES-256-GCM \+ TPM2\)/);

  const zfsExpert = wrap(
    React.createElement(ZfsEncryptionTpm2Panel, {
      liveConnected: false,
      liveAuthToken: null,
      initialViewMode: 'expert',
    })
  );
  assert.match(zfsExpert, /Experten-Checkliste: OpenZFS Native Crypto &amp; TPM2/);
  assert.match(zfsExpert, /zfs send -w tank\/vault-finanzen/);
  assert.match(zfsExpert, /systemd-cryptenroll --tpm2-device=list/);
});

test('UI-30. v3.1.0 Dual-View Split-DNS/Werbeblocker/QoS & SMART/NVMe Wear Guard render Guided + Expert views', () => {
  const { React, NetworkQosDnsPanel, SmartWearGuardPanel, wrap } = harness;
  const dnsGuided = wrap(
    React.createElement(NetworkQosDnsPanel, {
      connectionMode: 'preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'guided',
    })
  );
  assert.match(dnsGuided, /Lokales Split-DNS, Werbeblocker &amp; Bandbreiten-QoS Studio/);
  assert.match(dnsGuided, /AdGuard DNS Werbeblocker/);
  assert.match(dnsGuided, /Quad9 Malware-Schutz/);
  assert.match(dnsGuided, /fotos\.nas\.local/);

  const dnsExpert = wrap(
    React.createElement(NetworkQosDnsPanel, {
      connectionMode: 'preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(dnsExpert, /Experten-Checkliste: dnsmasq Split-DNS, Werbeblocker &amp; tc CAKE/);
  assert.match(dnsExpert, /dnsmasq --test/);
  assert.match(dnsExpert, /tc qdisc replace dev enp3s0 root cake/);

  const smartGuided = wrap(
    React.createElement(SmartWearGuardPanel, {
      connectionMode: 'preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'guided',
    })
  );
  assert.match(smartGuided, /S\.M\.A\.R\.T\.- &amp; NVMe-Verschleiß-Wächter mit TBW-Prognose/);
  assert.match(smartGuided, /Gesundheitsbericht \(\.txt\)/);
  assert.match(smartGuided, /Wear \/ TBW-Prognose/);
  assert.match(smartGuided, /92 % Rest/);

  const smartExpert = wrap(
    React.createElement(SmartWearGuardPanel, {
      connectionMode: 'preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(smartExpert, /Experten-Checkliste: S\.M\.A\.R\.T\. &amp; NVMe-Verschleißdiagnose/);
  assert.match(smartExpert, /smartctl -H -A \/dev\/sda/);
  assert.match(smartExpert, /nvme smart-log \/dev\/nvme0n1/);
});

test('UI-31. v3.2.0 Desktop Single-App Focus Mode (Funktionsfolge) + Dual-View Power/UPS & I/O Detective', () => {
  const layoutSrc = fs.readFileSync(path.join(ROOT, 'src/components/Layout.tsx'), 'utf8');
  assert.match(layoutSrc, /arctis_single_app_focus_mode/);
  assert.match(layoutSrc, /Einzelfenster-Fokusmodus \(Funktionsfolge\)/);
  assert.match(layoutSrc, /if \(singleAppFocusMode\) return \[id\]/);
  assert.match(layoutSrc, /arctis:toggle-single-app-focus/);

  const { React, PowerSpindownUpsPanel, IoProcessSmbDetectivePanel, wrap } = harness;
  const powerGuided = wrap(
    React.createElement(PowerSpindownUpsPanel, {
      connectionMode: 'offline-preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'guided',
    })
  );
  assert.match(powerGuided, /USV-Not-Aus \(NUT\), HDD-Spindown &amp; Stromspar-Studio/);
  assert.match(powerGuided, /1-Klick Energiespar- &amp; USV-Profile/);
  assert.match(powerGuided, /Nachtspar-Modus \(Home-NAS\)/);
  assert.match(powerGuided, /APC Back-UPS BX1200MI/);

  const powerExpert = wrap(
    React.createElement(PowerSpindownUpsPanel, {
      connectionMode: 'offline-preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(powerExpert, /Experten-Checkliste: USV-Not-Aus, Spindown/);
  assert.match(powerExpert, /hdparm -C \/dev\/sda/);
  assert.match(powerExpert, /upsc ups@localhost/);

  const ioGuided = wrap(
    React.createElement(IoProcessSmbDetectivePanel, {
      connectionMode: 'preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'guided',
    })
  );
  assert.match(ioGuided, /Live I\/O-, Prozess- &amp; SMB-Client-Detektiv/);
  assert.match(ioGuided, /I\/O-Bericht \(\.txt\) exportieren/);
  assert.match(ioGuided, /Pool \/mnt\/tank prüfen/);

  const ioExpert = wrap(
    React.createElement(IoProcessSmbDetectivePanel, {
      connectionMode: 'preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(ioExpert, /Experten-Checkliste: Live-I\/O, Dateisperren/);
  assert.match(ioExpert, /sudo smbstatus -b -L/);
  assert.match(ioExpert, /zpool iostat -v 2/);
});

test('UI-32. v3.2.0 Dual-View 3-2-1 Backup-Prüfstand & Konfigurations-Zeitreise render Guided + Expert views', () => {
  const { React, INITIAL_NAS_STATE, BackupVerify321Panel, ConfigTimeMachinePanel, wrap } = harness;
  const verifyGuided = wrap(
    React.createElement(BackupVerify321Panel, {
      liveConnected: false,
      liveAuthToken: null,
      initialViewMode: 'guided',
    })
  );
  assert.match(verifyGuided, /3-2-1 Backup-Prüfstand &amp; Integritäts-Audit/);
  assert.match(verifyGuided, /3-2-1 Compliance-Bericht \(\.txt\)/);
  assert.match(verifyGuided, /Alle Datasets Stichproben-Audit/);

  const verifyExpert = wrap(
    React.createElement(BackupVerify321Panel, {
      liveConnected: false,
      liveAuthToken: null,
      initialViewMode: 'expert',
    })
  );
  assert.match(verifyExpert, /Experten-Checkliste: 3-2-1 Backup-Prüfstand/);
  assert.match(verifyExpert, /restic check --read-data-subset=5%/);

  const tmGuided = wrap(
    React.createElement(ConfigTimeMachinePanel, {
      state: INITIAL_NAS_STATE,
      connectionMode: 'offline-preview',
      adminToken: null,
      onRestoreState: () => {},
      onNotify: () => {},
      initialViewMode: 'guided',
    })
  );
  assert.match(tmGuided, /1-Klick Checkpoint-Vorlagen/);
  assert.match(tmGuided, /Vor Arch-Update sichern/);
  assert.match(tmGuided, /Diff \(\.txt\)/);

  const tmExpert = wrap(
    React.createElement(ConfigTimeMachinePanel, {
      state: INITIAL_NAS_STATE,
      connectionMode: 'offline-preview',
      adminToken: null,
      onRestoreState: () => {},
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(tmExpert, /Experten-Checkliste: Konfigurations-Zeitreise/);
  assert.match(tmExpert, /sha256sum \/var\/lib\/arctisos\/nas-config\.json/);
});

test('UI-33. v3.2.0 Dual-View Live WebGUI-Updater & Systemd-Timer-Planer render Guided + Expert views', () => {
  const { React, LiveWebuiUpdaterPanel, LiveSystemdTimerSchedulerPanel, wrap } = harness;
  const webuiGuided = wrap(
    React.createElement(LiveWebuiUpdaterPanel, {
      connectionMode: 'preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'guided',
    })
  );
  assert.match(webuiGuided, /1-Klick Live-WebGUI-Updater &amp; Self-Healing Studio/);
  assert.match(webuiGuided, /Bundle-Integrität &amp; SHA-256 prüfen/);
  assert.match(webuiGuided, /v3\.24\.0 \(Glacia Kalcario\)/);

  const webuiExpert = wrap(
    React.createElement(LiveWebuiUpdaterPanel, {
      connectionMode: 'preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(webuiExpert, /Experten-Checkliste: Live-WebGUI-Update/);
  assert.match(webuiExpert, /sha256sum \/opt\/archvault-webui\/dist\/index\.html/);

  const timerGuided = wrap(
    React.createElement(LiveSystemdTimerSchedulerPanel, {
      isLiveMode: false,
      liveAuthToken: null,
      onLog: () => {},
      initialViewMode: 'guided',
    })
  );
  assert.match(timerGuided, /1-Klick Wartungs-Zeitplan-Pakete/);
  assert.match(timerGuided, /Home-NAS Rundum-Sorglos/);
  assert.match(timerGuided, /Silent-Nachtbetrieb/);

  const timerExpert = wrap(
    React.createElement(LiveSystemdTimerSchedulerPanel, {
      isLiveMode: false,
      liveAuthToken: null,
      onLog: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(timerExpert, /Experten-Checkliste: Systemd-Timer/);
  assert.match(timerExpert, /systemctl list-timers --all/);
});

test('UI-34. v3.3.0 Glacia Bombicilo Release Identity + Dual-View Enclosure/BMC & Btrfs Studios', () => {
  const {
    React,
    INITIAL_NAS_STATE,
    COMMAND_CATALOG,
    ARCTIS_CURRENT_VERSION,
    ARCTIS_CURRENT_CODENAME,
    EnclosureLedBmcPanel,
    BtrfsWizardDiagnosticsPanel,
    wrap,
  } = harness;
  assert.equal(ARCTIS_CURRENT_VERSION, '3.24.0');
  assert.equal(ARCTIS_CURRENT_CODENAME, 'Glacia Kalcario');
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-enclosure-bmc-studio-v330'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-btrfs-wizard-studio-v330'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-hardware-kernel-audit-v330'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-iommu-passthrough-studio-v330'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-fleet-replication-studio-v330'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-bitrot-audit-studio-v330'));

  const encGuided = wrap(
    React.createElement(EnclosureLedBmcPanel, {
      state: INITIAL_NAS_STATE,
      connectionMode: 'preview',
      onNotify: () => {},
      initialViewMode: 'guided',
    })
  );
  assert.match(encGuided, /1-Klick Bay-Diagnose/);
  assert.match(encGuided, /Wärmste Disk orten/);
  assert.match(encGuided, /Redfish \/ IPMI BMC-Steuerung/);

  const encExpert = wrap(
    React.createElement(EnclosureLedBmcPanel, {
      state: INITIAL_NAS_STATE,
      connectionMode: 'preview',
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(encExpert, /Experten-Checkliste: Enclosure, LEDs/);
  assert.match(encExpert, /sudo ledctl locate=\/dev\/sda/);
  assert.match(encExpert, /sudo ipmitool sdr elist/);

  const btrfsGuided = wrap(
    React.createElement(BtrfsWizardDiagnosticsPanel, {
      state: INITIAL_NAS_STATE,
      onAddPool: () => {},
      onTriggerScrub: () => {},
      onNotify: () => {},
      initialViewMode: 'guided',
    })
  );
  assert.match(btrfsGuided, /1-Klick Btrfs-Pflegeprofile/);
  assert.match(btrfsGuided, /Schonend-Balance \(-dusage=50\)/);

  const btrfsExpert = wrap(
    React.createElement(BtrfsWizardDiagnosticsPanel, {
      state: INITIAL_NAS_STATE,
      onAddPool: () => {},
      onTriggerScrub: () => {},
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(btrfsExpert, /Experten-Checkliste: Btrfs Scrub, Balance/);
  assert.match(btrfsExpert, /sudo btrfs scrub start -B -d/);
});

test('UI-35. v3.3.0 Dual-View Hardware/Kernel-Audit & IOMMU/VFIO Passthrough Studios render Guided + Expert', () => {
  const {
    React,
    INITIAL_NAS_STATE,
    HardwareKernelAuditPanel,
    IommuPassthroughPanel,
    wrap,
  } = harness;

  const hwGuided = wrap(
    React.createElement(HardwareKernelAuditPanel, {
      liveConnected: false,
      initialViewMode: 'guided',
    })
  );
  assert.match(hwGuided, /Boot-Failback \(GRUB Slot 42\)/);
  assert.match(hwGuided, /SHA-256 Bericht \(\.txt\)/);
  assert.match(hwGuided, /1-Klick Hardware-/);

  const hwExpert = wrap(
    React.createElement(HardwareKernelAuditPanel, {
      liveConnected: false,
      initialViewMode: 'expert',
    })
  );
  assert.match(hwExpert, /Experten-Checkliste: Boot-Failback, Kernel-Pinning/);
  assert.match(hwExpert, /sudo grub-editenv list/);

  const iommuGuided = wrap(
    React.createElement(IommuPassthroughPanel, {
      state: INITIAL_NAS_STATE,
      onUpdateIommuConfig: () => {},
      onUpdateIommuGroups: () => {},
      onNotify: () => {},
      initialViewMode: 'guided',
    })
  );
  assert.match(iommuGuided, /1-Klick VM-Vorlagen/);
  assert.match(iommuGuided, /Intel VT-d Standard/);
  assert.match(iommuGuided, /AMD-Vi Standard/);

  const iommuExpert = wrap(
    React.createElement(IommuPassthroughPanel, {
      state: INITIAL_NAS_STATE,
      onUpdateIommuConfig: () => {},
      onUpdateIommuGroups: () => {},
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(iommuExpert, /Experten-Checkliste: IOMMU-Isolation, VFIO/);
  assert.match(iommuExpert, /find \/sys\/kernel\/iommu_groups\//);
});

test('UI-36. v3.3.0 Dual-View Multi-NAS Flotten-Kontrolle & Bit-Rot-Wächter render Guided + Expert views', () => {
  const {
    React,
    FleetControlReplicationPanel,
    BitrotGuardPanel,
    wrap,
  } = harness;

  const fleetGuided = wrap(
    React.createElement(FleetControlReplicationPanel, {
      connectionMode: 'preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'guided',
    })
  );
  assert.match(fleetGuided, /1-Klick Flotten-Health/);
  assert.match(fleetGuided, /Flotten-Gesundheitscheck/);
  assert.match(fleetGuided, /Offsite-Sync starten/);

  const fleetExpert = wrap(
    React.createElement(FleetControlReplicationPanel, {
      connectionMode: 'preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(fleetExpert, /Experten-Checkliste: Multi-NAS Flotte/);
  assert.match(fleetExpert, /sudo zfs send -w -c -I/);

  const bitrotGuided = wrap(
    React.createElement(BitrotGuardPanel, {
      connectionMode: 'preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'guided',
    })
  );
  assert.match(bitrotGuided, /SHA-256 Audit-Bericht \(\.txt\)/);
  assert.match(bitrotGuided, /Überwachte Archive/);
  assert.match(bitrotGuided, /Versiegelte Dateien/);

  const bitrotExpert = wrap(
    React.createElement(BitrotGuardPanel, {
      connectionMode: 'preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(bitrotExpert, /Experten-Checkliste: Bit-Rot-Schutz, PAR2/);
  assert.match(bitrotExpert, /par2 verify/);
});

test('UI-37. All Arch Linux WebUI languages, DE/EN verification notice, FirstRunWizard Autocomplete & default root sudo -i login', () => {
  const {
    React,
    INITIAL_NAS_STATE,
    FirstRunWizard,
    LiveHostAdminModal,
    getArchUiLanguages,
    isVerifiedUiLanguage,
    getLanguageMeta,
    translateUiString,
    getMachineTranslationNotice,
    WORLD_KEYMAPS,
    wrap,
  } = harness;

  // 1. Arch Linux catalog coverage & strict DE/EN-only verification
  const archLangs = getArchUiLanguages();
  assert.ok(archLangs.length >= 90, `Expected >= 90 Arch Linux UI languages, got ${archLangs.length}`);
  assert.ok(WORLD_KEYMAPS.length >= 65, `Expected >= 65 Arch Linux console keymaps, got ${WORLD_KEYMAPS.length}`);

  const verifiedCodes = archLangs.filter((l) => l.verified).map((l) => l.code).sort();
  assert.deepEqual(verifiedCodes, ['de', 'en']);
  assert.equal(isVerifiedUiLanguage('de'), true);
  assert.equal(isVerifiedUiLanguage('en'), true);
  assert.equal(isVerifiedUiLanguage('fr'), false);
  assert.equal(isVerifiedUiLanguage('es'), false);
  assert.equal(isVerifiedUiLanguage('pl'), false);
  assert.equal(isVerifiedUiLanguage('ja'), false);
  assert.equal(isVerifiedUiLanguage('ar'), false);

  // 2. RTL metadata & multilingual lexicon translations
  assert.equal(getLanguageMeta('ar').rtl, true);
  assert.equal(getLanguageMeta('he').rtl, true);
  assert.equal(getLanguageMeta('fa').rtl, true);
  assert.equal(getLanguageMeta('de').rtl, false);
  assert.equal(translateUiString('Speicher-Manager', 'pl'), 'Menedżer pamięci');
  assert.equal(translateUiString('Speicher-Manager', 'es'), 'Gestor de almacenamiento');
  assert.equal(translateUiString('Speicher-Manager', 'ja'), 'ストレージマネージャー');
  assert.equal(translateUiString('Speicher-Manager', 'ar'), 'مدير التخزين');
  assert.match(getMachineTranslationNotice('de'), /Deutsch.*Englisch/i);
  assert.match(getMachineTranslationNotice('en'), /German.*English/i);

  // 3. FirstRunWizard renders Language Autocomplete, Keyboard Layout Autocomplete & DE/EN verification disclaimer
  const wizardHtml = wrap(
    React.createElement(FirstRunWizard, {
      open: true,
      state: INITIAL_NAS_STATE,
      darkMode: false,
      onToggleDarkMode: () => {},
      connectionMode: 'preview',
      liveInventory: null,
      firstRunStatus: null,
      authStatus: null,
      adminToken: null,
      canDismiss: true,
      onAuthenticated: () => {},
      onComplete: () => {},
      onSkip: () => {},
    })
  );
  assert.match(wizardHtml, /Alle Arch-Linux-Sprachen \(\d+\)/);
  assert.match(wizardHtml, /Eingabeschema \/ Tastaturlayout/);
  assert.match(wizardHtml, /Deutsch \(DE\)/);
  assert.match(wizardHtml, /English \(EN\)/);
  assert.match(wizardHtml, /Nur Deutsch \(DE\) und Englisch \(EN\) sind manuell verifiziert und nicht automatisch/);

  // 4. LiveHostAdminModal defaults to root (sudo -i) login using the same password
  const loginModalHtml = wrap(
    React.createElement(LiveHostAdminModal, {
      open: true,
      connectionMode: 'live',
      hostname: 'arctis-nas',
      apiVersion: '3.3.0',
      authStatus: {
        configured: true,
        mode: 'local',
        webUser: 'admin',
        hasSudoPassword: true,
        authenticated: false,
        sessionUser: null,
        rootContext: false,
      },
      adminToken: null,
      onClose: () => {},
      onAuthenticated: () => {},
      onLoggedOut: () => {},
      onRefreshInventory: () => {},
    })
  );
  assert.match(loginModalHtml, /sudo -i/);
  assert.match(loginModalHtml, /selbes Passwort/i);
  assert.match(loginModalHtml, /Abweichendes 2\. Sudo-Passwort/);
});

test('UI-38. v3.4.0 Frosta Cinklo: Deeper i18n, Mobile Console Playbooks, Cross-Module Playbooks & 5 Dual-View Studios', () => {
  const {
    React,
    INITIAL_NAS_STATE,
    COMMAND_CATALOG,
    ARCTIS_RELEASE_HISTORY_ASC,
    translateUiString,
    MobileEmergencyView,
    GuidedWorkflowWizardModal,
    GitRegistryHubPanel,
    ArchUpgradeGuardPanel,
    MkinitcpioAutofixPanel,
    MobilePhotoBackupPanel,
    MailVaultPanel,
    CalDavServerPanel,
    OcrInboxPanel,
    DocumentArchivePanel,
    wrap,
  } = harness;

  assert.ok(ARCTIS_RELEASE_HISTORY_ASC.some((r) => r.version === '3.4.0' && r.codename === 'Frosta Cinklo'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-proxy-sso-git-studio-v340'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-arch-update-shield-v340'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-mkinitcpio-autofix-v340'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-photo-vault-studio-v340'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-mail-caldav-studio-v340'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-ocr-archive-studio-v340'));

  // Deeper i18n coverage
  assert.equal(translateUiString('Geführter Assistent', 'en'), 'Guided Assistant');
  assert.equal(translateUiString('Experten-Checkliste', 'en'), 'Expert Checklist');
  assert.equal(translateUiString('Notfall-Playbooks', 'en'), 'Emergency Playbooks');
  assert.equal(translateUiString('Private Cloud & Paperless Alltag', 'en'), 'Private Cloud & Paperless Daily Flow');

  // Mobile Emergency Console 1-Tap Playbooks
  const mobileHtml = wrap(
    React.createElement(MobileEmergencyView, {
      state: INITIAL_NAS_STATE,
      connectionMode: 'preview',
      adminToken: null,
      onNotify: () => {},
      onOpenPlaybook: () => {},
    })
  );
  assert.match(mobileHtml, /Notfall-Playbooks/);
  assert.match(mobileHtml, /SMB-Not-Aus/);
  assert.match(mobileHtml, /Boot-Slot-42/);
  assert.match(mobileHtml, /Modul-Playbooks öffnen/);

  // Cross-Module Guided Playbooks (v3.4.0)
  const playbookHtml = wrap(
    React.createElement(GuidedWorkflowWizardModal, {
      open: true,
      initialWorkflow: 'private-cloud-paperless',
      connectionMode: 'preview',
      adminToken: null,
      onClose: () => {},
      onNotify: () => {},
      onNavigate: () => {},
    })
  );
  assert.match(playbookHtml, /v3\.4\.0 Modulübergreifende Playbooks/);
  assert.match(playbookHtml, /Private Cloud &amp; Paperless Alltag/);
  assert.match(playbookHtml, /Arch-Update-Schutzschild &amp; Initramfs-Heilung/);
  assert.match(playbookHtml, /Persönliche Souveränität: Mail, Kalender &amp; Git/);
  assert.match(playbookHtml, /Mobiler Notfall-Drill &amp; Sofort-Diagnose/);
  assert.match(playbookHtml, /Alle Schritte ausführen/);

  // 5 Dual-View Studios (Guided + Expert verification)
  const gitGuided = wrap(
    React.createElement(GitRegistryHubPanel, {
      token: null,
      connectionMode: 'preview',
      onNotify: () => {},
      initialViewMode: 'guided',
    })
  );
  assert.match(gitGuided, /v3\.4\.0 Frosta Cinklo/);
  assert.match(gitGuided, /Heimnetz Git \+ OCI-Registry/);

  const gitExpert = wrap(
    React.createElement(GitRegistryHubPanel, {
      token: null,
      connectionMode: 'preview',
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(gitExpert, /forgejo doctor check --all/);

  const shieldGuided = wrap(
    React.createElement(ArchUpgradeGuardPanel, {
      connectionMode: 'preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'guided',
    })
  );
  assert.match(shieldGuided, /DKMS- &amp; Kernel-Vorprüfung/);

  const shieldExpert = wrap(
    React.createElement(ArchUpgradeGuardPanel, {
      connectionMode: 'preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(shieldExpert, /checkupdates \|\| pacman -Qu/);

  const mkExpert = wrap(
    React.createElement(MkinitcpioAutofixPanel, {
      iso: INITIAL_NAS_STATE.isoConfig,
      projectFiles: [],
      buildOs: 'linux',
      onUpdateIsoConfig: () => {},
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(mkExpert, /sudo mkinitcpio -P/);

  const photoExpert = wrap(
    React.createElement(MobilePhotoBackupPanel, {
      connectionMode: 'preview',
      adminToken: null,
      onRequireAuth: () => {},
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(photoExpert, /exiftool -DateTimeOriginal/);

  const mailExpert = wrap(
    React.createElement(MailVaultPanel, {
      connectionMode: 'preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(mailExpert, /openssl s_client -connect/);

  const caldavExpert = wrap(
    React.createElement(CalDavServerPanel, {
      connectionMode: 'preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(caldavExpert, /radicale --verify-storage/);

  const ocrExpert = wrap(
    React.createElement(OcrInboxPanel, {
      connectionMode: 'preview',
      adminToken: null,
      onRequireAuth: () => {},
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(ocrExpert, /tesseract --list-langs/);

  const docExpert = wrap(
    React.createElement(DocumentArchivePanel, {
      token: null,
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(docExpert, /pdfgrep -rin/);
});

test('UI-39. v3.5.0 Arktika Paruo: Dashboard Profiles (Heim/Homelab/Studio), i18n & 6 Dual-View Studio Domains (17 Panels)', () => {
  const {
    React,
    INITIAL_NAS_STATE,
    COMMAND_CATALOG,
    ARCTIS_CURRENT_VERSION,
    ARCTIS_CURRENT_CODENAME,
    translateUiString,
    DashboardView,
    PrivateSafePanel,
    VeraCryptBitwardenPanel,
    SecurityAdvisorPanel,
    AuditLogPanel,
    SyslogServerPanel,
    ZeroTierPanel,
    NetworkDiagnosticsPanel,
    LanJumpConsolePanel,
    K3sClusterPanel,
    VmMigrationV2vPanel,
    UsbIpPanel,
    PwmFanControlPanel,
    NvmeThermalHeatmapPanel,
    SsdCacheTieringPanel,
    MediaGalleryPanel,
    DownloadStationPanel,
    PrintScanHubPanel,
    wrap,
  } = harness;

  // Release Identity & Command Palette
  assert.equal(ARCTIS_CURRENT_VERSION, '3.24.0');
  assert.equal(ARCTIS_CURRENT_CODENAME, 'Glacia Kalcario');
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-private-vaults-studio-v350'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-security-audit-syslog-v350'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-zerotier-netdiag-jump-v350'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-k3s-v2v-usbip-v350'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-pwm-nvme-tiering-v350'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-media-dl-print-v350'));

  // v3.5.0 i18n checks
  assert.equal(translateUiString('Dashboard-Profil', 'en'), 'Dashboard Profile');
  assert.equal(translateUiString('Heim', 'en'), 'Home');
  assert.equal(translateUiString('Private Tresore (gocryptfs & VeraCrypt)', 'en'), 'Private Vaults (gocryptfs & VeraCrypt)');
  assert.equal(translateUiString('K3s Kubernetes-Cluster Studio', 'en'), 'K3s Kubernetes Cluster Studio');

  // Dashboard Profiles (Heim, Homelab, Studio)
  for (const prof of ['heim', 'homelab', 'studio']) {
    const dashHtml = wrap(
      React.createElement(DashboardView, {
        state: INITIAL_NAS_STATE,
        onNavigate: () => {},
        onQuickAction: () => {},
        connectionMode: 'preview',
        initialProfile: prof,
      })
    );
    assert.match(dashHtml, /Dashboard-Profil/);
    assert.match(dashHtml, /Heim/);
    assert.match(dashHtml, /Homelab/);
    assert.match(dashHtml, /Studio/);
  }

  // Domain 1: Private Vaults (gocryptfs / LUKS + VeraCrypt / Bitwarden)
  const safeGuided = wrap(
    React.createElement(PrivateSafePanel, {
      connectionMode: 'preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'guided',
    })
  );
  assert.match(safeGuided, /v3\.5\.0 Arktika Paruo/);
  assert.match(safeGuided, /Private Tresore \(gocryptfs &amp; VeraCrypt\)/);

  const vcExpert = wrap(
    React.createElement(VeraCryptBitwardenPanel, {
      state: INITIAL_NAS_STATE,
      onUpdateBitwardenCli: () => {},
      onUpdateVeraCryptContainers: () => {},
      onAddSmbShare: () => {},
      onNotify: () => {},
      connectionMode: 'preview',
      initialViewMode: 'expert',
    })
  );
  assert.match(vcExpert, /v3\.5\.0 Arktika Paruo/);
  assert.match(vcExpert, /veracrypt|bw status/);

  // Domain 2: Security Advisor, Audit-Log & Syslog
  const secExpert = wrap(
    React.createElement(SecurityAdvisorPanel, {
      state: INITIAL_NAS_STATE,
      connectionMode: 'preview',
      adminToken: null,
      onNavigate: () => {},
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(secExpert, /v3\.5\.0 Arktika Paruo/);
  assert.match(secExpert, /nft list ruleset|sshd -T/);

  const auditExpert = wrap(
    React.createElement(AuditLogPanel, {
      state: INITIAL_NAS_STATE,
      onUpdateAuditConfig: () => {},
      onNotify: () => {},
      connectionMode: 'preview',
      initialViewMode: 'expert',
    })
  );
  assert.match(auditExpert, /v3\.5\.0 Arktika Paruo/);

  const syslogExpert = wrap(
    React.createElement(SyslogServerPanel, {
      token: null,
      connectionMode: 'preview',
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(syslogExpert, /v3\.5\.0 Arktika Paruo/);
  assert.match(syslogExpert, /rsyslogd/);

  // Domain 3: ZeroTier Mesh-VPN, Network Diagnostics & LAN Jump Console
  const ztExpert = wrap(
    React.createElement(ZeroTierPanel, {
      token: null,
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(ztExpert, /v3\.5\.0 Arktika Paruo/);
  assert.match(ztExpert, /zerotier-cli/);

  const diagExpert = wrap(
    React.createElement(NetworkDiagnosticsPanel, {
      liveConnected: false,
      liveAuthToken: null,
      initialViewMode: 'expert',
    })
  );
  assert.match(diagExpert, /v3\.5\.0 Arktika Paruo/);
  assert.match(diagExpert, /iperf3|mtr/);

  const jumpExpert = wrap(
    React.createElement(LanJumpConsolePanel, {
      token: null,
      connectionMode: 'preview',
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(jumpExpert, /v3\.5\.0 Arktika Paruo/);

  // Domain 4: K3s Cluster, V2V Migration & USB/IP
  const k3sExpert = wrap(
    React.createElement(K3sClusterPanel, {
      state: INITIAL_NAS_STATE,
      onUpdateK3s: () => {},
      onNotify: () => {},
      showDeployModal: false,
      onCloseDeployModal: () => {},
      connectionMode: 'preview',
      initialViewMode: 'expert',
    })
  );
  assert.match(k3sExpert, /v3\.5\.0 Arktika Paruo/);
  assert.match(k3sExpert, /kubectl/);

  const v2vExpert = wrap(
    React.createElement(VmMigrationV2vPanel, {
      state: INITIAL_NAS_STATE,
      connectionMode: 'preview',
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(v2vExpert, /v3\.5\.0 Arktika Paruo/);
  assert.match(v2vExpert, /virt-v2v|qemu-img/);

  const usbipExpert = wrap(
    React.createElement(UsbIpPanel, {
      onNotify: () => {},
      connectionMode: 'preview',
      initialViewMode: 'expert',
    })
  );
  assert.match(usbipExpert, /v3\.5\.0 Arktika Paruo/);
  assert.match(usbipExpert, /usbip/);

  // Domain 5: PWM Fan Control, NVMe Thermal Heatmap & SSD Cache Tiering
  const pwmExpert = wrap(
    React.createElement(PwmFanControlPanel, {
      connectionMode: 'offline-preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(pwmExpert, /v3\.5\.0 Arktika Paruo/);
  assert.match(pwmExpert, /\/sys\/class\/hwmon\/hwmon\*\/pwm\*/);

  const nvmeSensors = INITIAL_NAS_STATE.lmSensors.sensors.filter((r) => r.category === 'nvme');
  const nvmeExpert = wrap(
    React.createElement(NvmeThermalHeatmapPanel, {
      nvmeSensors,
      disks: INITIAL_NAS_STATE.disks,
      fans: INITIAL_NAS_STATE.lmSensors.fans,
      ambientTempC: 24.5,
      unit: 'C',
      thresholds: INITIAL_NAS_STATE.lmSensors.alertThresholds,
      initialViewMode: 'expert',
    })
  );
  assert.match(nvmeExpert, /v3\.5\.0 Arktika Paruo/);
  assert.match(nvmeExpert, /nvme smart-log/);

  const ssdExpert = wrap(
    React.createElement(SsdCacheTieringPanel, {
      state: INITIAL_NAS_STATE,
      connectionMode: 'preview',
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(ssdExpert, /v3\.5\.0 Arktika Paruo/);
  assert.match(ssdExpert, /zpool iostat -v/);

  // Domain 6: Media Gallery, Download Station & Print/Scan Hub
  const galleryExpert = wrap(
    React.createElement(MediaGalleryPanel, {
      roots: [{ id: 'medien', label: 'Medien', path: '/srv/medien', writable: true }],
      initialPath: '/srv/medien',
      connectionMode: 'preview',
      adminToken: null,
      onRequireAuth: () => {},
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(galleryExpert, /v3\.5\.0 Arktika Paruo/);
  assert.match(galleryExpert, /exiftool/);

  const dlExpert = wrap(
    React.createElement(DownloadStationPanel, {
      roots: [{ id: 'downloads', label: 'Downloads', path: '/srv/downloads', writable: true }],
      initialPath: '/srv/downloads',
      connectionMode: 'preview',
      adminToken: null,
      onRequireAuth: () => {},
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(dlExpert, /v3\.5\.0 Arktika Paruo/);
  assert.match(dlExpert, /aria2c --version/);

  const printExpert = wrap(
    React.createElement(PrintScanHubPanel, {
      connectionMode: 'preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(printExpert, /v3\.5\.0 Arktika Paruo/);
  assert.match(printExpert, /lpstat -p -d/);
});

test('UI-40. v3.6.0 Norda Kardelo: Unified Notification & Alert Center (Snooze/Quiet Hours), i18n & 6 Dual-View Studio Suites (18 Panels)', () => {
  const {
    React,
    INITIAL_NAS_STATE,
    COMMAND_CATALOG,
    ARCTIS_CURRENT_VERSION,
    ARCTIS_CURRENT_CODENAME,
    translateUiString,
    NotificationInboxModal,
    DEFAULT_ALERT_MUTE_STATE,
    isMuteActive,
    isWithinQuietHours,
    isAlertSuppressed,
    buildUnifiedStateAlerts,
    computeMuteUntil,
    formatMuteRemaining,
    StorageTopologyMapPanel,
    ZfsArcL2arcMonitorWidget,
    ForeignMountImportPanel,
    SmartPredictiveAlertPanel,
    NvmeAlertRulesPanel,
    SmartEmailAlertPanel,
    LiveFileSessionsPanel,
    SynologyPermissionMatrix,
    ExtraProtocolsPanel,
    IsoMountPanel,
    IsoIntegritySigningPanel,
    BootLifecyclePanel,
    LxdeContainersPanel,
    VirtLiveOpsPanel,
    LiveDockerComposeManagerPanel,
    UpsNutCenterPanel,
    PacmanLiveUpgradePanel,
    StorageLiveOpsPanel,
    SmartCtlView,
    wrap,
  } = harness;

  // 1. Release Identity & Command Palette
  assert.equal(ARCTIS_CURRENT_VERSION, '3.24.0');
  assert.equal(ARCTIS_CURRENT_CODENAME, 'Glacia Kalcario');
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-unified-alert-center-v360'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-zfs-topology-arc-import-v360'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-smart-predictive-nvme-email-v360'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-sessions-acl-protocols-v360'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-iso-gpg-boot-lifecycle-v360'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-lxc-kvm-compose-v360'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-ups-pacman-storage-ops-v360'));

  // 2. v3.6.0 i18n checks
  assert.equal(translateUiString('Benachrichtigungs- & Alarm-Center', 'en'), 'Notification & Alert Center');
  assert.equal(translateUiString('Stummschaltung & Ruhezeiten', 'en'), 'Snooze & Quiet Hours');
  assert.equal(translateUiString('USV / NUT-Zentrale & Notabschaltung Studio', 'en'), 'UPS / NUT Center & Safe Shutdown Studio');
  assert.equal(translateUiString('SMART-Ausfallprognose Studio', 'en'), 'SMART Failure Forecast Studio');

  // 3. Alert Center Store logic (Snooze, Overnight Quiet Hours, Critical Bypass & State Alerts)
  const now = Date.parse('2026-12-23T23:30:00Z');
  const mute1h = computeMuteUntil(3_600_000, now);
  assert.equal(isMuteActive(mute1h, now), true);
  assert.equal(isMuteActive(mute1h, now + 3_700_000), false);
  assert.match(formatMuteRemaining(mute1h, now), /noch 1 Std|60 Min/);

  const quietState = {
    ...DEFAULT_ALERT_MUTE_STATE,
    quietHours: { enabled: true, startHour: 22, endHour: 7, allowCriticalBypass: true },
  };
  const nightDate = new Date(2026, 11, 23, 23, 15, 0);
  const dayDate = new Date(2026, 11, 23, 14, 0, 0);
  assert.equal(isWithinQuietHours(quietState.quietHours, nightDate), true);
  assert.equal(isWithinQuietHours(quietState.quietHours, dayDate), false);

  const warnAlert = { id: 'a1', title: 'Warn', detail: 'd', severity: 'warn', source: 'storage', read: false, timestamp: '' };
  const critAlert = { id: 'a2', title: 'UPS Low', detail: 'd', severity: 'critical', source: 'ups', read: false, timestamp: '' };
  assert.equal(isAlertSuppressed(warnAlert, quietState, nightDate).suppressed, true);
  assert.equal(isAlertSuppressed(critAlert, quietState, nightDate).suppressed, false);

  const stateAlerts = buildUnifiedStateAlerts(INITIAL_NAS_STATE);
  assert.ok(Array.isArray(stateAlerts));

  // 4. Unified Notification & Alert Center Modal SSR (Inbox + Snooze/Quiet Hours Tabs)
  const modalInbox = wrap(
    React.createElement(NotificationInboxModal, {
      open: true,
      onClose: () => {},
      liveConnected: false,
      stateAlerts: [warnAlert, critAlert],
      muteState: quietState,
      onMuteStateChange: () => {},
      initialTab: 'inbox',
    })
  );
  assert.match(modalInbox, /Benachrichtigungs- &amp; Alarm-Center/);
  assert.match(modalInbox, /Stummschaltung &amp; Ruhezeiten/);

  const modalMute = wrap(
    React.createElement(NotificationInboxModal, {
      open: true,
      onClose: () => {},
      liveConnected: false,
      stateAlerts: [warnAlert, critAlert],
      muteState: quietState,
      onMuteStateChange: () => {},
      initialTab: 'mute',
    })
  );
  assert.match(modalMute, /Globale Stummschaltung/);
  assert.match(modalMute, /Tägliche Ruhezeiten/);
  assert.match(modalMute, /Quellenbezogene Stummschaltung/);

  // 5. Suite 1: ZFS Topology, ARC/L2ARC & Foreign Pool Import
  const topoExpert = wrap(
    React.createElement(StorageTopologyMapPanel, {
      state: INITIAL_NAS_STATE,
      connectionMode: 'preview',
      onTriggerScrub: () => {},
      onOpenAddVdev: () => {},
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(topoExpert, /v3\.6\.0 Norda Kardelo/);
  assert.match(topoExpert, /zpool status/);

  const arcExpert = wrap(
    React.createElement(ZfsArcL2arcMonitorWidget, {
      state: INITIAL_NAS_STATE,
      connectionMode: 'preview',
      onOpenAddVdev: () => {},
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(arcExpert, /v3\.6\.0 Norda Kardelo/);
  assert.match(arcExpert, /arc_summary|arcstats/);

  const foreignExpert = wrap(
    React.createElement(ForeignMountImportPanel, {
      state: INITIAL_NAS_STATE,
      onUpdateForeignMounts: () => {},
      onCompleteImportJob: () => {},
      onNotify: () => {},
      connectionMode: 'preview',
      initialViewMode: 'expert',
    })
  );
  assert.match(foreignExpert, /v3\.6\.0 Norda Kardelo/);
  assert.match(foreignExpert, /zpool import|lsblk/);

  // 6. Suite 2: SMART Predictive Alerts (also mounted in SmartCtlView), NVMe Rules & Email Alerts
  const predExpert = wrap(
    React.createElement(SmartPredictiveAlertPanel, {
      state: INITIAL_NAS_STATE,
      onSelectDisk: () => {},
      onRunSelfTest: () => {},
      onNotify: () => {},
      connectionMode: 'preview',
      initialViewMode: 'expert',
    })
  );
  assert.match(predExpert, /v3\.6\.0 Norda Kardelo/);
  assert.match(predExpert, /smartctl/);

  const smartCtlHtml = wrap(
    React.createElement(SmartCtlView, {
      state: INITIAL_NAS_STATE,
      onRunSelfTest: () => {},
      onUpdateNvmeAlerting: () => {},
      onNotify: () => {},
      connectionMode: 'preview',
      initialSubTab: 'predictive',
    })
  );
  assert.match(smartCtlHtml, /Ausfallprognose/);
  assert.match(smartCtlHtml, /v3\.6\.0 Norda Kardelo/);

  const nvmeRulesExpert = wrap(
    React.createElement(NvmeAlertRulesPanel, {
      state: INITIAL_NAS_STATE,
      liveNvmeSensors: INITIAL_NAS_STATE.lmSensors.sensors.filter((r) => r.category === 'nvme'),
      onUpdateAlerting: () => {},
      onNotify: () => {},
      connectionMode: 'preview',
      initialViewMode: 'expert',
    })
  );
  assert.match(nvmeRulesExpert, /v3\.6\.0 Norda Kardelo/);
  assert.match(nvmeRulesExpert, /nvme list|nvme error-log/);

  const smartEmailExpert = wrap(
    React.createElement(SmartEmailAlertPanel, {
      state: INITIAL_NAS_STATE,
      onNotify: () => {},
      connectionMode: 'preview',
      initialViewMode: 'expert',
    })
  );
  assert.match(smartEmailExpert, /v3\.6\.0 Norda Kardelo/);
  assert.match(smartEmailExpert, /smartd|msmtp/);

  // 7. Suite 3: Live File Sessions, Synology Permission Matrix & Extra Protocols
  const sessionsExpert = wrap(
    React.createElement(LiveFileSessionsPanel, {
      connectionMode: 'preview',
      adminToken: null,
      users: INITIAL_NAS_STATE.users,
      onRequireAuth: () => {},
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(sessionsExpert, /v3\.6\.0 Norda Kardelo/);
  assert.match(sessionsExpert, /smbstatus/);

  const aclExpert = wrap(
    React.createElement(SynologyPermissionMatrix, {
      protocolName: 'SMB',
      localUsers: INITIAL_NAS_STATE.users.map((u) => u.username),
      localGroups: ['nas-admins', 'familie'],
      adGroups: [],
      aclRules: [],
      onChangeRules: () => {},
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(aclExpert, /v3\.6\.0 Norda Kardelo/);
  assert.match(aclExpert, /getfacl|setfacl/);

  const extraProtoExpert = wrap(
    React.createElement(ExtraProtocolsPanel, {
      state: INITIAL_NAS_STATE,
      mode: 's3-webdav',
      onUpdateS3: () => {},
      onUpdateWebDav: () => {},
      onUpdateTimeMachine: () => {},
      onUpdateAfp: () => {},
      onUpdateDlna: () => {},
      onNotify: () => {},
      connectionMode: 'preview',
      initialViewMode: 'expert',
    })
  );
  assert.match(extraProtoExpert, /v3\.6\.0 Norda Kardelo/);

  // 8. Suite 4: ISO Mount, GPG Signing & Boot Lifecycle
  const isoMountExpert = wrap(
    React.createElement(IsoMountPanel, {
      state: INITIAL_NAS_STATE,
      onAddSmbShare: () => {},
      connectionMode: 'preview',
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(isoMountExpert, /v3\.6\.0 Norda Kardelo/);
  assert.match(isoMountExpert, /losetup/);

  const isoGpgExpert = wrap(
    React.createElement(IsoIntegritySigningPanel, {
      iso: INITIAL_NAS_STATE.isoConfig,
      onUpdateIsoConfig: () => {},
      onNotify: () => {},
      connectionMode: 'preview',
      adminToken: null,
      lastTarHash: null,
      initialViewMode: 'expert',
    })
  );
  assert.match(isoGpgExpert, /v3\.6\.0 Norda Kardelo/);
  assert.match(isoGpgExpert, /gpg|sha256sum/);

  const bootLifeExpert = wrap(
    React.createElement(BootLifecyclePanel, {
      connectionMode: 'preview',
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(bootLifeExpert, /v3\.6\.0 Norda Kardelo/);
  assert.match(bootLifeExpert, /bootctl|mkinitcpio/);

  // 9. Suite 5: LXC Containers, KVM Live-Ops & Docker Compose
  const lxcExpert = wrap(
    React.createElement(LxdeContainersPanel, {
      state: INITIAL_NAS_STATE,
      onUpdateLxdeContainers: () => {},
      onNotify: () => {},
      showCreateModal: false,
      onCloseCreateModal: () => {},
      connectionMode: 'preview',
      initialViewMode: 'expert',
    })
  );
  assert.match(lxcExpert, /v3\.6\.0 Norda Kardelo/);
  assert.match(lxcExpert, /incus list/);

  const virtOpsExpert = wrap(
    React.createElement(VirtLiveOpsPanel, {
      connectionMode: 'preview',
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(virtOpsExpert, /v3\.6\.0 Norda Kardelo/);
  assert.match(virtOpsExpert, /virsh/);

  const composeExpert = wrap(
    React.createElement(LiveDockerComposeManagerPanel, {
      isLiveMode: false,
      liveAuthToken: null,
      onLog: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(composeExpert, /v3\.6\.0 Norda Kardelo/);
  assert.match(composeExpert, /docker compose/);

  // 10. Suite 6: UPS/NUT Center, Pacman Live Upgrade & Storage Live-Ops
  const upsExpert = wrap(
    React.createElement(UpsNutCenterPanel, {
      token: null,
      connectionMode: 'preview',
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(upsExpert, /v3\.6\.0 Norda Kardelo/);
  assert.match(upsExpert, /upsc/);

  const pacmanExpert = wrap(
    React.createElement(PacmanLiveUpgradePanel, {
      connectionMode: 'preview',
      adminToken: null,
      onRequireAuth: () => {},
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(pacmanExpert, /v3\.6\.0 Norda Kardelo/);
  assert.match(pacmanExpert, /pacman/);

  const storageOpsExpert = wrap(
    React.createElement(StorageLiveOpsPanel, {
      connectionMode: 'preview',
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(storageOpsExpert, /v3\.6\.0 Norda Kardelo/);
  assert.match(storageOpsExpert, /zpool|mdadm|lvs/);
});

test('UI-41. v3.7.0 Polusa Alaudo: HTML System Handover Passport (Profiles/Redaction/SHA-256), i18n & 6 Dual-View Studio Suites (18 Panels)', () => {
  const {
    React,
    INITIAL_NAS_STATE,
    COMMAND_CATALOG,
    ARCTIS_CURRENT_VERSION,
    ARCTIS_CURRENT_CODENAME,
    translateUiString,
    SystemHandoverPassportModal,
    buildSystemHandoverPassport,
    createDefaultPassportConfig,
    sha256HexSync,
    AutomationStudioPanel,
    MaintenanceCalendarPanel,
    SystemdServiceManagerPanel,
    EnergyProfilePanel,
    PowerSchedulePanel,
    WakeOnLanPanel,
    EnterpriseBackupTargetsPanel,
    OfflineBackupVaultPanel,
    LtoLtfsArchivePanel,
    FileTimeMachineHubPanel,
    FileShareLinksPanel,
    RecycleRestorePanel,
    IoLatencyProfilerPanel,
    StorageTreemapDuplicatesPanel,
    ZfsSysctlSmbTuningPanel,
    NetworkGuardPanel,
    SpeedtestPanel,
    LiveNetworkRollbackPanel,
    wrap,
  } = harness;

  // 1. Release Identity & Command Palette
  assert.equal(ARCTIS_CURRENT_VERSION, '3.24.0');
  assert.equal(ARCTIS_CURRENT_CODENAME, 'Glacia Kalcario');
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-system-handover-passport-v370'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-automation-calendar-systemd-v370'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-energy-schedule-wol-v370'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-enterprise-offline-lto-v370'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-timemachine-sharelinks-recycle-v370'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-iolatency-treemap-tuning-v370'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-netguard-speedtest-rollback-v370'));

  // 2. v3.7.0 i18n checks
  assert.equal(
    translateUiString('System-Übergabe- & Gesundheits-Pass (HTML)', 'en'),
    'System Handover & Health Passport (HTML)'
  );
  assert.equal(translateUiString('Familien-Notfallpass', 'en'), 'Family Emergency Passport');
  assert.equal(translateUiString('Datenschutz-Audit (Redacted)', 'en'), 'Privacy Audit (Redacted)');
  assert.equal(
    translateUiString('Automations-Studio & Ereignis-Autopilot', 'en'),
    'Automation Studio & Event Autopilot'
  );
  assert.equal(
    translateUiString('Live-Netzwerk-Manager & 60s-Rollback-Studio', 'en'),
    'Live Network Manager & 60s Rollback Studio'
  );

  // 3. HTML Handover & Health Passport Generator (Admin Full + Privacy Audit Redaction + SHA-256)
  assert.equal(
    sha256HexSync('abc'),
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
  );

  const adminPassport = buildSystemHandoverPassport(
    INITIAL_NAS_STATE,
    createDefaultPassportConfig('admin-full')
  );
  assert.match(adminPassport.html, /^<!doctype html>/i);
  assert.match(adminPassport.html, /@media print/);
  assert.match(adminPassport.html, /v3\.24\.0/);
  assert.match(adminPassport.html, /Glacia Kalcario/);
  assert.match(adminPassport.sha256Seal, /^[a-f0-9]{64}$/);
  assert.equal(adminPassport.sectionCount, 6);
  assert.equal(adminPassport.redactedFieldCount, 0);

  const privacyPassport = buildSystemHandoverPassport(
    INITIAL_NAS_STATE,
    createDefaultPassportConfig('privacy-audit')
  );
  assert.match(privacyPassport.html, /^<!doctype html>/i);
  assert.match(privacyPassport.sha256Seal, /^[a-f0-9]{64}$/);
  assert.ok(privacyPassport.redactedFieldCount > 0, 'privacy-audit must redact sensitive fields');
  assert.match(privacyPassport.html, /nas-redacted\.local/);
  assert.match(privacyPassport.html, /••:••:••:••:••:••/);
  assert.match(privacyPassport.html, /•••\.•••/);

  // 4. HTML Handover Passport Modal SSR
  const passportModalHtml = wrap(
    React.createElement(SystemHandoverPassportModal, {
      open: true,
      onClose: () => {},
      state: INITIAL_NAS_STATE,
      onNotify: () => {},
      initialProfile: 'family-emergency',
    })
  );
  assert.match(passportModalHtml, /System-Übergabe- &amp; Gesundheits-Pass/);
  assert.match(passportModalHtml, /Familien-Notfallpass/);
  assert.match(passportModalHtml, /HTML-Pass herunterladen/);
  assert.match(passportModalHtml, /A4 drucken \/ PDF/);

  // 5. Suite 1: Automation, Maintenance Calendar & Systemd Services
  const autoExpert = wrap(
    React.createElement(AutomationStudioPanel, {
      token: null,
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(autoExpert, /v3\.7\.0 Polusa Alaudo/);
  assert.match(autoExpert, /systemctl list-timers arctis-\* --all/);

  const calExpert = wrap(
    React.createElement(MaintenanceCalendarPanel, {
      state: INITIAL_NAS_STATE,
      onUpdateMaintenanceCalendar: () => {},
      onNotify: () => {},
      connectionMode: 'preview',
      initialViewMode: 'expert',
    })
  );
  assert.match(calExpert, /v3\.7\.0 Polusa Alaudo/);
  assert.match(calExpert, /zpool status -v/);

  const systemdExpert = wrap(
    React.createElement(SystemdServiceManagerPanel, {
      liveConnected: false,
      liveAuthToken: null,
      onAddLog: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(systemdExpert, /v3\.7\.0 Polusa Alaudo/);
  assert.match(systemdExpert, /systemd-analyze blame/);

  // 6. Suite 2: Energy Profiles, Power Schedules & Wake-on-LAN
  const energyExpert = wrap(
    React.createElement(EnergyProfilePanel, {
      connectionMode: 'preview',
      adminToken: null,
      onRequireAuth: () => {},
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(energyExpert, /v3\.7\.0 Polusa Alaudo/);
  assert.match(energyExpert, /cpupower frequency-info/);

  const powerSchedExpert = wrap(
    React.createElement(PowerSchedulePanel, {
      state: INITIAL_NAS_STATE,
      onUpdatePowerSchedule: () => {},
      onNotify: () => {},
      connectionMode: 'preview',
      initialViewMode: 'expert',
    })
  );
  assert.match(powerSchedExpert, /v3\.7\.0 Polusa Alaudo/);
  assert.match(powerSchedExpert, /rtcwake -m show/);

  const wolExpert = wrap(
    React.createElement(WakeOnLanPanel, {
      connectionMode: 'preview',
      adminToken: null,
      onRequireAuth: () => {},
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(wolExpert, /v3\.7\.0 Polusa Alaudo/);
  assert.match(wolExpert, /ethtool eth0/);

  // 7. Suite 3: Enterprise Backups, Offline USB Vault & LTO/LTFS Archive
  const enterpriseExpert = wrap(
    React.createElement(EnterpriseBackupTargetsPanel, {
      state: INITIAL_NAS_STATE,
      connectionMode: 'preview',
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(enterpriseExpert, /v3\.7\.0 Polusa Alaudo/);
  assert.match(enterpriseExpert, /proxmox-backup-manager/);

  const offlineVaultExpert = wrap(
    React.createElement(OfflineBackupVaultPanel, {
      connectionMode: 'preview',
      adminToken: null,
      onRequireAuth: () => {},
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(offlineVaultExpert, /v3\.7\.0 Polusa Alaudo/);
  assert.match(offlineVaultExpert, /restic snapshots/);

  const ltoExpert = wrap(
    React.createElement(LtoLtfsArchivePanel, {
      state: INITIAL_NAS_STATE,
      connectionMode: 'preview',
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(ltoExpert, /v3\.7\.0 Polusa Alaudo/);
  assert.match(ltoExpert, /lsscsi -g/);

  // 8. Suite 4: File Manager Time Machine Hub, Share Links & Recycle Restore
  const tmExpert = wrap(
    React.createElement(FileTimeMachineHubPanel, {
      liveConnected: false,
      liveAuthToken: null,
      onAddLog: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(tmExpert, /v3\.7\.0 Polusa Alaudo/);
  assert.match(tmExpert, /zfs list -t snapshot/);

  const shareLinksExpert = wrap(
    React.createElement(FileShareLinksPanel, {
      liveConnected: false,
      liveAuthToken: null,
      onAddLog: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(shareLinksExpert, /v3\.7\.0 Polusa Alaudo/);
  assert.match(shareLinksExpert, /journalctl -u arctis-nas\.service/);

  const recycleExpert = wrap(
    React.createElement(RecycleRestorePanel, {
      connectionMode: 'preview',
      adminToken: null,
      onRequireAuth: () => {},
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(recycleExpert, /v3\.7\.0 Polusa Alaudo/);
  assert.match(recycleExpert, /testparm -s/);

  // 9. Suite 5: I/O Latency Profiler, Storage Treemap & Duplicates, ZFS/Sysctl/SMB Tuning
  const ioProfExpert = wrap(
    React.createElement(IoLatencyProfilerPanel, {
      token: null,
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(ioProfExpert, /v3\.7\.0 Polusa Alaudo/);
  assert.match(ioProfExpert, /iostat -xz 1 3/);

  const treemapExpert = wrap(
    React.createElement(StorageTreemapDuplicatesPanel, {
      liveConnected: false,
      liveAuthToken: null,
      onAddLog: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(treemapExpert, /v3\.7\.0 Polusa Alaudo/);
  assert.match(treemapExpert, /rdfind -dryrun true/);

  const tuningExpert = wrap(
    React.createElement(ZfsSysctlSmbTuningPanel, {
      liveConnected: false,
      liveAuthToken: null,
      onAddLog: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(tuningExpert, /v3\.7\.0 Polusa Alaudo/);
  assert.match(tuningExpert, /sysctl -p \/etc\/sysctl\.d\/99-arctis-tuning\.conf/);

  // 10. Suite 6: Network Guard, Speedtest & Live Network Rollback
  const netGuardExpert = wrap(
    React.createElement(NetworkGuardPanel, {
      connectionMode: 'preview',
      adminToken: null,
      onRequireAuth: () => {},
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(netGuardExpert, /v3\.7\.0 Polusa Alaudo/);
  assert.match(netGuardExpert, /smbstatus -b/);

  const speedtestExpert = wrap(
    React.createElement(SpeedtestPanel, {
      state: INITIAL_NAS_STATE,
      connectionMode: 'preview',
      adminToken: null,
      onRequireAuth: () => {},
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(speedtestExpert, /v3\.7\.0 Polusa Alaudo/);
  assert.match(speedtestExpert, /iperf3 -s/);

  const netRollbackExpert = wrap(
    React.createElement(LiveNetworkRollbackPanel, {
      connectionMode: 'preview',
      adminToken: null,
      onRequireAuth: () => {},
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(netRollbackExpert, /v3\.7\.0 Polusa Alaudo/);
  assert.match(netRollbackExpert, /networkctl status --all/);
});

test('UI-42. v3.8.0 Arktika Lanio: Interactive Incident Runbook Assistant (Live Telemetry/SHA-256), i18n & 6 Dual-View Studio Suites (18 Panels)', () => {
  const {
    React,
    INITIAL_NAS_STATE,
    COMMAND_CATALOG,
    ARCTIS_CURRENT_VERSION,
    ARCTIS_CURRENT_CODENAME,
    translateUiString,
    IncidentRunbookModal,
    evaluateIncidentRunbooks,
    buildRunbookProtocolReport,
    DriveBayTopologyPanel,
    HardwareDriverCenterPanel,
    PassthroughOrchestratorPanel,
    FirewallIpsPanel,
    FirewallVpnLivePanel,
    ReverseProxyPanel,
    ColdDataIlmPanel,
    StorageQuotaAnalyzerPanel,
    WormCompliancePanel,
    AppStorePanel,
    AppProxyPortalPanel,
    PrivateCloudPortalPanel,
    MultiNasCmsPanel,
    NasMigrationPanel,
    PeerReplicationManagerPanel,
    FolderAutopilotPanel,
    SnapshotFileBrowserPanel,
    UniversalSearchPanel,
    wrap,
  } = harness;

  // 1. Release Identity & Command Palette
  assert.equal(ARCTIS_CURRENT_VERSION, '3.24.0');
  assert.equal(ARCTIS_CURRENT_CODENAME, 'Glacia Kalcario');
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-incident-runbook-assistant-v380'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-drivebays-drivers-passthrough-v380'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-firewall-vpn-reverseproxy-v380'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-ilm-quotas-worm-v380'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-appstore-proxy-privatecloud-v380'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-multinas-migration-peerrepl-v380'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-autopilot-snapbrowser-search-v380'));

  // 2. v3.8.0 i18n checks
  assert.equal(
    translateUiString('Notfall- & Störungs-Runbook-Assistent', 'en'),
    'Incident & Troubleshooting Runbook Assistant'
  );
  assert.equal(
    translateUiString('Chipsatz- & GPU-Treiber-Zentrale Studio', 'en'),
    'Chipset & GPU Driver Center Studio'
  );
  assert.equal(
    translateUiString('Universal Search & Volltext-Index Studio', 'en'),
    'Universal Search & Full-Text Index Studio'
  );

  // 3. Incident Runbook Evaluator & SHA-256 Protocol Generator
  const runbooks = evaluateIncidentRunbooks(INITIAL_NAS_STATE);
  assert.equal(runbooks.length, 6);
  const hwBook = runbooks.find((r) => r.id === 'hardware-driver-pci');
  assert.ok(hwBook && hwBook.steps.length >= 4 && hwBook.liveMetrics.length === 4);

  const proto = buildRunbookProtocolReport(
    hwBook,
    [hwBook.steps[0].id],
    INITIAL_NAS_STATE,
    'PCIe-Link-Prüfung erfolgreich abgeschlossen'
  );
  assert.match(proto.filename, /^arctisos-runbook-hardware-driver-pci-.*\.txt$/);
  assert.match(proto.sha256, /^[a-f0-9]{64}$/);
  assert.match(proto.text, /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);
  assert.match(proto.text, /PCIe-Link-Prüfung erfolgreich abgeschlossen/);
  assert.equal(proto.completedCount, 1);

  // 4. Incident Runbook Modal SSR
  const runbookModalHtml = wrap(
    React.createElement(IncidentRunbookModal, {
      open: true,
      onClose: () => {},
      state: INITIAL_NAS_STATE,
      onNavigate: () => {},
      onNotify: () => {},
      initialRunbookId: 'hardware-driver-pci',
    })
  );
  assert.match(runbookModalHtml, /Notfall- &amp; Störungs-Runbook-Assistent/);
  assert.match(runbookModalHtml, /Hardware-, Chipsatz- &amp; GPU-Treiber-Diagnose/);
  assert.match(runbookModalHtml, /SHA-256 Protokoll \(\.txt\)/);

  // 5. Suite 1: Drive Bays, Hardware Driver Center & IOMMU/VFIO Passthrough
  const bayExpert = wrap(
    React.createElement(DriveBayTopologyPanel, {
      disks: INITIAL_NAS_STATE.disks,
      connectionMode: 'preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(bayExpert, /v3\.8\.0 Arktika Lanio/);
  assert.match(bayExpert, /ledctl locate=\/dev\/sda/);

  const drvExpert = wrap(
    React.createElement(HardwareDriverCenterPanel, {
      connectionMode: 'preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(drvExpert, /v3\.8\.0 Arktika Lanio/);
  assert.match(drvExpert, /dkms status/);

  const pthExpert = wrap(
    React.createElement(PassthroughOrchestratorPanel, {
      connectionMode: 'preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(pthExpert, /v3\.8\.0 Arktika Lanio/);
  assert.match(pthExpert, /\/sys\/kernel\/iommu_groups\//);

  // 6. Suite 2: Firewall/IPS, Live VPN & Reverse Proxy
  const ipsExpert = wrap(
    React.createElement(FirewallIpsPanel, {
      state: INITIAL_NAS_STATE,
      onUpdateIntrusionPrevention: () => {},
      onNotify: () => {},
      connectionMode: 'preview',
      initialViewMode: 'expert',
    })
  );
  assert.match(ipsExpert, /v3\.8\.0 Arktika Lanio/);
  assert.match(ipsExpert, /sudo nft list ruleset/);

  const vpnLiveExpert = wrap(
    React.createElement(FirewallVpnLivePanel, {
      connectionMode: 'preview',
      adminToken: null,
      hostname: 'arctis-nas',
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(vpnLiveExpert, /v3\.8\.0 Arktika Lanio/);
  assert.match(vpnLiveExpert, /sudo wg show/);

  const rproxyExpert = wrap(
    React.createElement(ReverseProxyPanel, {
      liveConnected: false,
      liveAuthToken: null,
      onAddLog: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(rproxyExpert, /v3\.8\.0 Arktika Lanio/);
  assert.match(rproxyExpert, /caddy validate/);

  // 7. Suite 3: Cold Data ILM, Storage Quotas & WORM Compliance
  const ilmExpert = wrap(
    React.createElement(ColdDataIlmPanel, {
      token: null,
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(ilmExpert, /v3\.8\.0 Arktika Lanio/);
  assert.match(ilmExpert, /sha256sum -c/);

  const quotaExpert = wrap(
    React.createElement(StorageQuotaAnalyzerPanel, {
      state: INITIAL_NAS_STATE,
      onNotify: () => {},
      connectionMode: 'preview',
      initialViewMode: 'expert',
    })
  );
  assert.match(quotaExpert, /v3\.8\.0 Arktika Lanio/);
  assert.match(quotaExpert, /zfs get quota,refquota/);

  const wormExpert = wrap(
    React.createElement(WormCompliancePanel, {
      token: null,
      connectionMode: 'preview',
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(wormExpert, /v3\.8\.0 Arktika Lanio/);
  assert.match(wormExpert, /zfs holds -r tank/);

  // 8. Suite 4: App Store, App Proxy Portal & Private Cloud Portal
  const appStoreExpert = wrap(
    React.createElement(AppStorePanel, {
      state: INITIAL_NAS_STATE,
      onUpdateAppStore: () => {},
      onNotify: () => {},
      connectionMode: 'preview',
      initialViewMode: 'expert',
    })
  );
  assert.match(appStoreExpert, /v3\.8\.0 Arktika Lanio/);
  assert.match(appStoreExpert, /docker stats --no-stream/);

  const appProxyExpert = wrap(
    React.createElement(AppProxyPortalPanel, {
      connectionMode: 'preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(appProxyExpert, /v3\.8\.0 Arktika Lanio/);
  assert.match(appProxyExpert, /sudo certbot certificates/);

  const privCloudExpert = wrap(
    React.createElement(PrivateCloudPortalPanel, {
      state: INITIAL_NAS_STATE,
      currentUsername: 'admin',
      onNavigate: () => {},
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(privCloudExpert, /v3\.8\.0 Arktika Lanio/);
  assert.match(privCloudExpert, /smbstatus -S/);

  // 9. Suite 5: Multi-NAS CMS, NAS Migration & Peer-to-Peer DR Replication
  const cmsExpert = wrap(
    React.createElement(MultiNasCmsPanel, {
      connectionMode: 'preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(cmsExpert, /v3\.8\.0 Arktika Lanio/);
  assert.match(cmsExpert, /timedatectl status/);

  const migExpert = wrap(
    React.createElement(NasMigrationPanel, {
      token: null,
      connectionMode: 'preview',
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(migExpert, /v3\.8\.0 Arktika Lanio/);
  assert.match(migExpert, /rsync -aHAX --info=progress2 --dry-run/);

  const peerExpert = wrap(
    React.createElement(PeerReplicationManagerPanel, {
      state: INITIAL_NAS_STATE,
      connectionMode: 'preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(peerExpert, /v3\.8\.0 Arktika Lanio/);
  assert.match(peerExpert, /zfs send -w -i/);

  // 10. Suite 6: Folder Autopilot, Snapshot File Browser & Universal Search
  const fautoExpert = wrap(
    React.createElement(FolderAutopilotPanel, {
      connectionMode: 'preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(fautoExpert, /v3\.8\.0 Arktika Lanio/);
  assert.match(fautoExpert, /systemctl list-timers arctis-autopilot/);

  const snapBrowserExpert = wrap(
    React.createElement(SnapshotFileBrowserPanel, {
      liveConnected: false,
      liveAuthToken: null,
      onAddLog: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(snapBrowserExpert, /v3\.8\.0 Arktika Lanio/);
  assert.match(snapBrowserExpert, /zfs list -t snapshot -r/);

  const usearchExpert = wrap(
    React.createElement(UniversalSearchPanel, {
      connectionMode: 'preview',
      adminToken: null,
      roots: [{ id: 'dokumente', label: 'Dokumente', path: '/srv/dokumente', writable: true }],
      onRequireAuth: () => {},
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(usearchExpert, /v3\.8\.0 Arktika Lanio/);
  assert.match(usearchExpert, /pdftotext/);
});

test('UI-43. v3.9.0 Glacia Pandiono: Maintenance Window & Risk Pre-Flight Gate (8 Live Gates/SHA-256), i18n & 6 Dual-View Studio Suites (18 Panels)', () => {
  const {
    React,
    INITIAL_NAS_STATE,
    COMMAND_CATALOG,
    ARCTIS_CURRENT_VERSION,
    ARCTIS_CURRENT_CODENAME,
    translateUiString,
    MaintenancePreflightModal,
    MAINTENANCE_SCENARIOS,
    evaluateMaintenancePreflight,
    buildPreflightGateReport,
    DiskDoctorWizardPanel,
    ZfsArcTimelinePanel,
    StorageForecastPanel,
    LiveProcessIoCockpitPanel,
    LiveThermalMatrixPanel,
    LiveTrafficTopologyPanel,
    LiveDirectoryPamPanel,
    LiveUserSshManagerPanel,
    FileShieldPanel,
    LiveBackupVaultManagerPanel,
    RestoreDrillsPanel,
    HybridCloudMountPanel,
    UsbCopyPanel,
    FamilyBudgetPanel,
    UserStorageQuotasPanel,
    LiveArchPackageKernelPanel,
    LiveSystemdJournalPanel,
    LiveIncidentTimelinePanel,
    wrap,
  } = harness;

  // 1. Release Identity & Command Palette
  assert.equal(ARCTIS_CURRENT_VERSION, '3.24.0');
  assert.equal(ARCTIS_CURRENT_CODENAME, 'Glacia Kalcario');
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-maintenance-preflight-gate-v390'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-storage-forensics-arc-forecast-v390'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-live-process-thermal-traffic-v390'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-zerotrust-pam-fileshield-v390'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-backup-vault-drills-hybridcloud-v390'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-usbcopy-familybudget-userquotas-v390'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-kernel-journal-incident-audit-v390'));

  // 2. v3.9.0 i18n checks
  assert.equal(
    translateUiString('Wartungsfenster- & Risiko-Pre-Flight-Gate', 'en'),
    'Maintenance Window & Risk Pre-Flight Gate'
  );
  assert.equal(
    translateUiString('Ransomware-Dateischutz & Papierkorb-Studio', 'en'),
    'Ransomware File Shield & Recycle Bin Studio'
  );
  assert.equal(
    translateUiString('Live-Vorfall-Zeitlinie & SSE-Audit-Studio', 'en'),
    'Live Incident Timeline & SSE Audit Studio'
  );

  // 3. Maintenance Pre-Flight Evaluator & SHA-256 Release Protocol
  assert.equal(MAINTENANCE_SCENARIOS.length, 4);
  const assessment = evaluateMaintenancePreflight(INITIAL_NAS_STATE, 'pacman-kernel-upgrade');
  assert.equal(assessment.checks.length, 8);
  assert.equal(assessment.signoffSteps.length, 4);
  assert.ok(['GO', 'CAUTION', 'HOLD'].includes(assessment.verdict));

  const gateReport = buildPreflightGateReport(
    assessment,
    [assessment.signoffSteps[0].id, assessment.signoffSteps[1].id],
    INITIAL_NAS_STATE,
    'Sa 02:00–03:30 MEZ',
    'Kernel-Upgrade & Zero-Trust-Freigabe geprüft'
  );
  assert.match(gateReport.filename, /^arctisos-preflight-pacman-kernel-upgrade-.*\.txt$/);
  assert.match(gateReport.sha256, /^[a-f0-9]{64}$/);
  assert.match(gateReport.text, /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);
  assert.match(gateReport.text, /Sa 02:00–03:30 MEZ/);
  assert.match(gateReport.text, /Kernel-Upgrade & Zero-Trust-Freigabe geprüft/);
  assert.equal(gateReport.completedSignoffs, 2);
  assert.equal(gateReport.totalSignoffs, 4);

  // 4. Maintenance Pre-Flight Gate Modal SSR
  const preflightModalHtml = wrap(
    React.createElement(MaintenancePreflightModal, {
      open: true,
      onClose: () => {},
      state: INITIAL_NAS_STATE,
      onNavigate: () => {},
      onNotify: () => {},
      initialScenario: 'security-zero-trust-change',
    })
  );
  assert.match(preflightModalHtml, /Wartungsfenster- &amp; Risiko-Pre-Flight-Gate/);
  assert.match(preflightModalHtml, /SHA-256 Freigabeprotokoll \(\.txt\)/);

  // 5. Suite 1: Storage Forensics, ZFS ARC Timeline & Capacity Forecast
  const diskDocExpert = wrap(
    React.createElement(DiskDoctorWizardPanel, {
      connectionMode: 'preview',
      adminToken: null,
      onRequireAuth: () => {},
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(diskDocExpert, /v3\.9\.0 Glacia Pandiono/);
  assert.match(diskDocExpert, /zpool status -v/);

  const arcExpert = wrap(
    React.createElement(ZfsArcTimelinePanel, {
      state: INITIAL_NAS_STATE,
      connectionMode: 'preview',
      timeRange: '1h',
      tickOffset: 0,
      nowMs: Date.now(),
      onInspectPromQl: () => {},
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(arcExpert, /v3\.9\.0 Glacia Pandiono/);
  assert.match(arcExpert, /arcstat 1 5/);

  const forecastExpert = wrap(
    React.createElement(StorageForecastPanel, {
      token: null,
      connectionMode: 'preview',
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(forecastExpert, /v3\.9\.0 Glacia Pandiono/);
  assert.match(forecastExpert, /nvme smart-log \/dev\/nvme0n1/);

  // 6. Suite 2: Live Process/I/O, Thermal Matrix & Traffic Topology
  const procExpert = wrap(
    React.createElement(LiveProcessIoCockpitPanel, {
      connectionMode: 'preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(procExpert, /v3\.9\.0 Glacia Pandiono/);
  assert.match(procExpert, /iotop -b -n 1 -o/);

  const thermalExpert = wrap(
    React.createElement(LiveThermalMatrixPanel, {
      connectionMode: 'preview',
      authToken: null,
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(thermalExpert, /v3\.9\.0 Glacia Pandiono/);
  assert.match(thermalExpert, /sensors -u \| head -n 45/);

  const trafficExpert = wrap(
    React.createElement(LiveTrafficTopologyPanel, {
      liveConnected: false,
      liveAuthToken: null,
      onAddLog: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(trafficExpert, /v3\.9\.0 Glacia Pandiono/);
  assert.match(trafficExpert, /ss -tinpH state established/);

  // 7. Suite 3: Zero-Trust Identity, PAM/LDAP & File Shield
  const pamExpert = wrap(
    React.createElement(LiveDirectoryPamPanel, {
      mode: 'directories',
      connectionMode: 'preview',
      authToken: null,
      initialViewMode: 'expert',
    })
  );
  assert.match(pamExpert, /v3\.9\.0 Glacia Pandiono/);
  assert.match(pamExpert, /realm list/);

  const usersSshExpert = wrap(
    React.createElement(LiveUserSshManagerPanel, {
      connectionMode: 'preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(usersSshExpert, /v3\.9\.0 Glacia Pandiono/);
  assert.match(usersSshExpert, /pdbedit -L -v/);

  const fileShieldExpert = wrap(
    React.createElement(FileShieldPanel, {
      connectionMode: 'preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(fileShieldExpert, /v3\.9\.0 Glacia Pandiono/);
  assert.match(fileShieldExpert, /\.arctis-canary-guard\.txt/);

  // 8. Suite 4: Backup Vault, Restore Drills & Hybrid Cloud Mount
  const vaultExpert = wrap(
    React.createElement(LiveBackupVaultManagerPanel, {
      isLiveMode: false,
      liveAuthToken: null,
      onLog: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(vaultExpert, /v3\.9\.0 Glacia Pandiono/);
  assert.match(vaultExpert, /which restic borg/);

  const drillsExpert = wrap(
    React.createElement(RestoreDrillsPanel, {
      state: INITIAL_NAS_STATE,
      connectionMode: 'preview',
      adminToken: null,
      onUpdateRestoreDrills: () => {},
      onRequireAuth: () => {},
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(drillsExpert, /v3\.9\.0 Glacia Pandiono/);
  assert.match(drillsExpert, /arctis-restore-drill\.service/);

  const hybridCloudExpert = wrap(
    React.createElement(HybridCloudMountPanel, {
      token: null,
      connectionMode: 'preview',
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(hybridCloudExpert, /v3\.9\.0 Glacia Pandiono/);
  assert.match(hybridCloudExpert, /rclone listremotes/);

  // 9. Suite 5: USB Copy, Family Budget & User Storage Quotas
  const usbCopyExpert = wrap(
    React.createElement(UsbCopyPanel, {
      state: INITIAL_NAS_STATE,
      onUpdateUsbCopy: () => {},
      onNotify: () => {},
      connectionMode: 'preview',
      initialViewMode: 'expert',
    })
  );
  assert.match(usbCopyExpert, /v3\.9\.0 Glacia Pandiono/);
  assert.match(usbCopyExpert, /99-arctis-usb-copy\.rules/);

  const familyBudgetExpert = wrap(
    React.createElement(FamilyBudgetPanel, {
      connectionMode: 'preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(familyBudgetExpert, /v3\.9\.0 Glacia Pandiono/);
  assert.match(familyBudgetExpert, /zfs list -o name,used,avail,quota,refquota/);

  const userQuotasExpert = wrap(
    React.createElement(UserStorageQuotasPanel, {
      liveConnected: false,
      liveAuthToken: null,
      onAddLog: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(userQuotasExpert, /v3\.9\.0 Glacia Pandiono/);
  assert.match(userQuotasExpert, /zfs list -t filesystem -o name,used,quota,refquota/);

  // 10. Suite 6: Live Arch Kernel, Systemd Journal & Incident Timeline
  const archKernelExpert = wrap(
    React.createElement(LiveArchPackageKernelPanel, {
      connectionMode: 'preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(archKernelExpert, /v3\.9\.0 Glacia Pandiono/);
  assert.match(archKernelExpert, /mkinitcpio -L/);

  const systemdJournalExpert = wrap(
    React.createElement(LiveSystemdJournalPanel, {
      connectionMode: 'offline-preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(systemdJournalExpert, /v3\.9\.0 Glacia Pandiono/);
  assert.match(systemdJournalExpert, /systemctl --failed --no-pager/);

  const incidentTimelineExpert = wrap(
    React.createElement(LiveIncidentTimelinePanel, {
      connectionMode: 'preview',
      adminToken: null,
      hostname: 'arctis-nas',
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(incidentTimelineExpert, /v3\.9\.0 Glacia Pandiono/);
  assert.match(incidentTimelineExpert, /journalctl -u arctis-nas\.service -n 50 --no-pager/);
});

test('UI-44. v3.10.0 Norda Tetrao: Baseline Compliance & Configuration Drift Auditor (3 Baselines/10 Controls/SHA-256), i18n & 6 Dual-View Studio Suites (18 Panels)', () => {
  const {
    React,
    INITIAL_NAS_STATE,
    COMMAND_CATALOG,
    ARCTIS_CURRENT_VERSION,
    ARCTIS_CURRENT_CODENAME,
    ARCTIS_RELEASE_HISTORY_ASC,
    translateUiString,
    ComplianceDriftModal,
    COMPLIANCE_BASELINES,
    evaluateComplianceDrift,
    buildComplianceDriftReport,
    LiveZfsBtrfsPoolManagerPanel,
    LiveSmartNvmeMonitorPanel,
    LiveSpaceDedupePanel,
    DockerGuardComposePanel,
    AppStoreStacksBackupPanel,
    LiveOpsDaemonsPanel,
    LiveShareClientsPanel,
    LiveShareSessionsMonitorPanel,
    LiveExtraProtocolsPanel,
    ZfsEncryptionBitwardenPanel,
    PreFlightGuardPanel,
    HealthReportPanel,
    IsoLifecyclePanel,
    VirtualDiskMountPanel,
    MultiNasFleetPanel,
    PowerManagementPanel,
    AutomationTimersPanel,
    LineMonitorPanel,
    wrap,
  } = harness;

  // 1. Release Identity, Artwork Metadata & Command Palette
  assert.equal(ARCTIS_CURRENT_VERSION, '3.24.0');
  assert.equal(ARCTIS_CURRENT_CODENAME, 'Glacia Kalcario');
  const rel310 = ARCTIS_RELEASE_HISTORY_ASC.find((r) => r.version === '3.10.0');
  assert.ok(rel310);
  assert.equal(rel310.animalNameDe, 'Auerhahn');
  assert.equal(rel310.isWidescreenHero, true);
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-compliance-drift-auditor-v3100'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-live-pools-smart-dedupe-v3100'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-docker-guard-stacks-daemons-v3100'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-live-shares-sessions-protocols-v3100'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-bitwarden-preflight-health-v3100'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-iso-vdisk-fleet-v3100'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-power-timers-linemonitor-v3100'));

  // 2. v3.10.0 i18n checks (DE -> EN / FR / IT)
  assert.equal(
    translateUiString('Baseline-Compliance- & Konfigurations-Drift-Auditor', 'en'),
    'Baseline Compliance & Configuration Drift Auditor'
  );
  assert.equal(
    translateUiString('Baseline-Compliance- & Konfigurations-Drift-Auditor', 'fr'),
    'Auditeur de conformité & dérive de configuration'
  );
  assert.equal(
    translateUiString('Baseline-Compliance- & Konfigurations-Drift-Auditor', 'it'),
    'Auditor conformità baseline e drift configurazione'
  );
  assert.equal(
    translateUiString('Live ZFS- & Btrfs-Pool- & Snapshot-Studio', 'en'),
    'Live ZFS & Btrfs Pool & Snapshot Studio'
  );

  // 3. Compliance & Drift Evaluator + SHA-256 Report
  assert.equal(COMPLIANCE_BASELINES.length, 3);
  const assessment = evaluateComplianceDrift(INITIAL_NAS_STATE, 'studio-production');
  assert.equal(assessment.checks.length, 10);
  assert.ok(['A', 'B', 'C', 'D'].includes(assessment.grade));
  assert.ok(assessment.scorePct >= 0 && assessment.scorePct <= 100);
  assert.ok(assessment.remediationScript.includes('#!/usr/bin/env bash'));

  const driftReport = buildComplianceDriftReport(
    assessment,
    INITIAL_NAS_STATE,
    'Quartals-Audit Q4 abgeschlossen'
  );
  assert.match(driftReport.filename, /^arctisos-compliance-drift-studio-production-.*\.txt$/);
  assert.match(driftReport.sha256, /^[a-f0-9]{64}$/);
  assert.match(driftReport.text, /ArctisOS NAS v3\.10\.0 \(Norda Tetrao\)/);
  assert.match(driftReport.text, /Quartals-Audit Q4 abgeschlossen/);

  // 4. Compliance & Drift Modal SSR
  const complianceModalHtml = wrap(
    React.createElement(ComplianceDriftModal, {
      open: true,
      onClose: () => {},
      state: INITIAL_NAS_STATE,
      onNavigate: () => {},
      onNotify: () => {},
      initialBaseline: 'zero-trust-enterprise',
    })
  );
  assert.match(complianceModalHtml, /Baseline-Compliance- &amp; Konfigurations-Drift-Auditor/);
  assert.match(complianceModalHtml, /SHA-256 Compliance-Bericht \(\.txt\)/);
  assert.match(complianceModalHtml, /v3\.10\.0 Norda Tetrao/);

  // 5. Suite 1: Live ZFS/Btrfs Pools, SMART/NVMe Monitor & Space Dedupe
  const livePoolsExpert = wrap(
    React.createElement(LiveZfsBtrfsPoolManagerPanel, {
      isLiveMode: false,
      liveAuthToken: null,
      onLog: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(livePoolsExpert, /v3\.10\.0 Norda Tetrao/);
  assert.match(livePoolsExpert, /zpool status -v/);

  const liveSmartExpert = wrap(
    React.createElement(LiveSmartNvmeMonitorPanel, {
      connectionMode: 'preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(liveSmartExpert, /v3\.10\.0 Norda Tetrao/);
  assert.match(liveSmartExpert, /smartctl --scan/);

  const liveDedupeExpert = wrap(
    React.createElement(LiveSpaceDedupePanel, {
      connectionMode: 'offline-preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(liveDedupeExpert, /v3\.10\.0 Norda Tetrao/);
  assert.match(liveDedupeExpert, /du -xh --max-depth=2/);

  // 6. Suite 2: Docker Guard, App Stack Backups & Live Daemons
  const dockerGuardExpert = wrap(
    React.createElement(DockerGuardComposePanel, {
      liveConnected: false,
      liveAuthToken: null,
      onAddLog: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(dockerGuardExpert, /v3\.10\.0 Norda Tetrao/);
  assert.match(dockerGuardExpert, /docker ps --format/);

  const appStacksExpert = wrap(
    React.createElement(AppStoreStacksBackupPanel, {
      connectionMode: 'preview',
      adminToken: null,
      availablePools: ['tank'],
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(appStacksExpert, /v3\.10\.0 Norda Tetrao/);
  assert.match(appStacksExpert, /\/var\/backups\/arctisos\/docker-stacks/);

  const liveDaemonsExpert = wrap(
    React.createElement(LiveOpsDaemonsPanel, {
      mode: 'snmp',
      connectionMode: 'preview',
      authToken: null,
      initialViewMode: 'expert',
    })
  );
  assert.match(liveDaemonsExpert, /v3\.10\.0 Norda Tetrao/);
  assert.match(liveDaemonsExpert, /systemctl status snmpd/);

  // 7. Suite 3: Live Share Clients, Sessions Monitor & Extra Protocols
  const shareClientsExpert = wrap(
    React.createElement(LiveShareClientsPanel, {
      connectionMode: 'preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(shareClientsExpert, /v3\.10\.0 Norda Tetrao/);
  assert.match(shareClientsExpert, /smbstatus --processes --encryption/);

  const shareSessionsExpert = wrap(
    React.createElement(LiveShareSessionsMonitorPanel, {
      connectionMode: 'offline-preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(shareSessionsExpert, /v3\.10\.0 Norda Tetrao/);
  assert.match(shareSessionsExpert, /exportfs -v/);

  const extraProtocolsExpert = wrap(
    React.createElement(LiveExtraProtocolsPanel, {
      mode: 's3-webdav',
      connectionMode: 'preview',
      authToken: null,
      initialViewMode: 'expert',
    })
  );
  assert.match(extraProtocolsExpert, /v3\.10\.0 Norda Tetrao/);
  assert.match(extraProtocolsExpert, /systemctl status avahi-daemon/);

  // 8. Suite 4: ZFS Bitwarden Vault, Pre-Flight Guard & Health Report
  const zfsBwExpert = wrap(
    React.createElement(ZfsEncryptionBitwardenPanel, {
      state: INITIAL_NAS_STATE,
      onUpdateBitwardenCli: () => {},
      onUpdateEncryptedDatasets: () => {},
      onNotify: () => {},
      connectionMode: 'preview',
      adminToken: null,
      initialViewMode: 'expert',
    })
  );
  assert.match(zfsBwExpert, /v3\.10\.0 Norda Tetrao/);
  assert.match(zfsBwExpert, /zfs get -r encryption,keyformat,keylocation,keystatus/);

  const preflightGuardExpert = wrap(
    React.createElement(PreFlightGuardPanel, {
      connectionMode: 'preview',
      adminToken: null,
      hostname: 'arctis-nas',
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(preflightGuardExpert, /v3\.10\.0 Norda Tetrao/);
  assert.match(preflightGuardExpert, /systemctl --failed --no-pager/);

  const healthReportExpert = wrap(
    React.createElement(HealthReportPanel, {
      state: INITIAL_NAS_STATE,
      connectionMode: 'preview',
      adminToken: null,
      onRequireAuth: () => {},
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(healthReportExpert, /v3\.10\.0 Norda Tetrao/);
  assert.match(healthReportExpert, /systemctl list-timers --all/);

  // 9. Suite 5: ISO Lifecycle, Virtual Disk Mount & Multi-NAS Fleet
  const isoLifecycleExpert = wrap(
    React.createElement(IsoLifecyclePanel, {
      connectionMode: 'preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(isoLifecycleExpert, /v3\.10\.0 Norda Tetrao/);
  assert.match(isoLifecycleExpert, /sha256sum -c \*\.sha256/);

  const virtualDiskExpert = wrap(
    React.createElement(VirtualDiskMountPanel, {
      connectionMode: 'preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(virtualDiskExpert, /v3\.10\.0 Norda Tetrao/);
  assert.match(virtualDiskExpert, /lsmod \| grep nbd/);

  const multiNasFleetExpert = wrap(
    React.createElement(MultiNasFleetPanel, {
      connectionMode: 'preview',
      adminToken: null,
      hostname: 'arctis-nas',
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(multiNasFleetExpert, /v3\.10\.0 Norda Tetrao/);
  assert.match(multiNasFleetExpert, /wg show all latest-handshakes/);

  // 10. Suite 6: Power Management, Automation Timers & Line Monitor
  const powerMgmtExpert = wrap(
    React.createElement(PowerManagementPanel, {
      state: INITIAL_NAS_STATE,
      connectionMode: 'preview',
      adminToken: null,
      onUpdatePowerManagement: () => {},
      onRequireAuth: () => {},
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(powerMgmtExpert, /v3\.10\.0 Norda Tetrao/);
  assert.match(powerMgmtExpert, /hdparm -C/);

  const autoTimersExpert = wrap(
    React.createElement(AutomationTimersPanel, {
      liveConnected: false,
      liveAuthToken: null,
      onAddLog: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(autoTimersExpert, /v3\.10\.0 Norda Tetrao/);
  assert.match(autoTimersExpert, /systemctl list-timers --all --no-pager/);

  const lineMonitorExpert = wrap(
    React.createElement(LineMonitorPanel, {
      connectionMode: 'preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(lineMonitorExpert, /v3\.10\.0 Norda Tetrao/);
  assert.match(lineMonitorExpert, /ip route show default/);
});

test('UI-45. v3.11.0 Arktika Somaterio: DR Bare-Metal Simulator, /etc/arctisos Diff & Rollback, Fleet Compliance Matrix, Dashboard Favorites & Final 6 Dual-View Studios', () => {
  const {
    React,
    INITIAL_NAS_STATE,
    COMMAND_CATALOG,
    ARCTIS_CURRENT_VERSION,
    ARCTIS_CURRENT_CODENAME,
    ARCTIS_RELEASE_HISTORY_ASC,
    translateUiString,
    DisasterRecoverySimulatorModal,
    DR_SCENARIOS,
    evaluateDisasterRecovery,
    buildDisasterRecoveryPlanReport,
    ConfigDiffRollbackModal,
    buildDefaultConfigSnapshots,
    compareConfigSnapshots,
    buildConfigRollbackReport,
    FleetComplianceDriftModal,
    evaluateFleetComplianceMatrix,
    buildFleetComplianceReport,
    DASHBOARD_FAVORITE_CATALOG,
    DEFAULT_FAVORITE_IDS,
    toggleFavoriteSelection,
    moveFavoriteId,
    LiveHostPlatformPanel,
    LiveStorageSpecialtiesPanel,
    LiveWebFileManagerPanel,
    StorageIoArcProfilerPanel,
    WebPushLivePanel,
    GrayscaleAsciiStudio,
    wrap,
  } = harness;

  // 1. Release Identity, Artwork Metadata & Command Palette
  assert.equal(ARCTIS_CURRENT_VERSION, '3.24.0');
  assert.equal(ARCTIS_CURRENT_CODENAME, 'Glacia Kalcario');
  const v311Rel = ARCTIS_RELEASE_HISTORY_ASC.find((r) => r.version === '3.11.0');
  assert.ok(v311Rel);
  assert.equal(v311Rel.animalNameDe, 'Eiderente');
  assert.equal(v311Rel.isWidescreenHero, true);
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-dr-baremetal-simulator-v3110'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-etc-config-diff-rollback-v3110'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-fleet-compliance-patch-drift-v3110'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-dashboard-quick-favorites-v3110'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-host-platform-special-storage-v3110'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-webfm-arc-push-ascii-studios-v3110'));

  // 2. v3.11.0 i18n checks (DE -> EN / FR / IT)
  assert.equal(
    translateUiString('Disaster-Recovery- & Bare-Metal-Restore-Simulator', 'en'),
    'Disaster Recovery & Bare-Metal Restore Simulator'
  );
  assert.equal(
    translateUiString('Disaster-Recovery- & Bare-Metal-Restore-Simulator', 'fr'),
    'Simulateur de reprise après sinistre & Bare-Metal'
  );
  assert.equal(
    translateUiString('Disaster-Recovery- & Bare-Metal-Restore-Simulator', 'it'),
    'Simulatore Disaster Recovery e Ripristino Bare-Metal'
  );
  assert.equal(
    translateUiString('Live-Konfigurations-Diff- & Rollback-Zentrale (/etc/arctisos)', 'en'),
    'Live Configuration Diff & Rollback Center (/etc/arctisos)'
  );
  assert.equal(
    translateUiString('Flottenweiter Compliance- & Patch-Drift-Vergleich', 'en'),
    'Fleet-Wide Compliance & Patch Drift Comparison'
  );

  // 3. Disaster Recovery & Bare-Metal Restore Simulator + SHA-256 Plan
  assert.equal(DR_SCENARIOS.length, 4);
  const drEval = evaluateDisasterRecovery(INITIAL_NAS_STATE, 'boot-nvme-loss');
  assert.equal(drEval.steps.length, 6);
  assert.ok(['A', 'B', 'C', 'D'].includes(drEval.grade));
  assert.ok(drEval.readinessPct >= 0 && drEval.readinessPct <= 100);
  assert.ok(drEval.estimatedRtoMinutes > 0);
  assert.ok(drEval.recoveryScript.includes('#!/usr/bin/env bash'));

  const drPlan = buildDisasterRecoveryPlanReport(
    drEval,
    [drEval.steps[0].id, drEval.steps[1].id],
    INITIAL_NAS_STATE,
    'Quartals-DR-Drill verifiziert'
  );
  assert.match(drPlan.filename, /^arctisos-dr-plan-boot-nvme-loss-.*\.txt$/);
  assert.match(drPlan.sha256, /^[a-f0-9]{64}$/);
  assert.match(drPlan.text, /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);
  assert.match(drPlan.text, /Quartals-DR-Drill verifiziert/);

  const drModalHtml = wrap(
    React.createElement(DisasterRecoverySimulatorModal, {
      open: true,
      onClose: () => {},
      state: INITIAL_NAS_STATE,
      onNavigate: () => {},
      onNotify: () => {},
      initialScenario: 'boot-nvme-loss',
    })
  );
  assert.match(drModalHtml, /Disaster-Recovery- &amp; Bare-Metal-Restore-Simulator/);
  assert.match(drModalHtml, /SHA-256 DR-Notfallplan \(\.txt\)/);
  assert.match(drModalHtml, /v3\.24\.0 Glacia Kalcario/);

  // 4. Live /etc/arctisos Config Diff & Rollback Engine + Modal SSR
  const snapshots = buildDefaultConfigSnapshots(INITIAL_NAS_STATE);
  assert.ok(snapshots.length >= 3);
  const diffs = compareConfigSnapshots(snapshots[1], snapshots[0]);
  assert.equal(diffs.length, 5);
  assert.ok(diffs.some((d) => d.changed));

  const rollbackReport = buildConfigRollbackReport(snapshots[1], diffs, INITIAL_NAS_STATE.hostname);
  assert.match(rollbackReport.filename, /^arctisos-etc-rollback-.*\.txt$/);
  assert.match(rollbackReport.sha256, /^[a-f0-9]{64}$/);
  assert.match(rollbackReport.text, /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);
  assert.ok(rollbackReport.rollbackScript.includes('#!/usr/bin/env bash'));

  const configModalHtml = wrap(
    React.createElement(ConfigDiffRollbackModal, {
      open: true,
      onClose: () => {},
      state: INITIAL_NAS_STATE,
      onNotify: () => {},
    })
  );
  assert.match(configModalHtml, /Live-Konfigurations-Diff- &amp; Rollback-Zentrale/);
  assert.match(configModalHtml, /SHA-256 Rollback-Protokoll \(\.txt\)/);
  assert.match(configModalHtml, /v3\.24\.0 Glacia Kalcario/);

  // 5. Fleet-Wide Compliance & Patch Drift Comparison + Modal SSR
  const fleetMatrix = evaluateFleetComplianceMatrix(INITIAL_NAS_STATE, 'studio-production', [
    { hostname: 'arctis-branch-04', endpoint: '10.66.0.40:51820', osVersion: '3.9.0' },
  ]);
  assert.ok(fleetMatrix.nodes.length >= 4);
  assert.ok(fleetMatrix.avgCompliancePct >= 0 && fleetMatrix.avgCompliancePct <= 100);
  assert.ok(fleetMatrix.fleetSyncScript.includes('#!/usr/bin/env bash'));

  const fleetReport = buildFleetComplianceReport(fleetMatrix, INITIAL_NAS_STATE.hostname);
  assert.match(fleetReport.filename, /^arctisos-fleet-compliance-studio-production-.*\.txt$/);
  assert.match(fleetReport.sha256, /^[a-f0-9]{64}$/);
  assert.match(fleetReport.text, /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);

  const fleetModalHtml = wrap(
    React.createElement(FleetComplianceDriftModal, {
      open: true,
      onClose: () => {},
      state: INITIAL_NAS_STATE,
      onNotify: () => {},
      initialBaseline: 'studio-production',
    })
  );
  assert.match(fleetModalHtml, /Flottenweiter Compliance- &amp; Patch-Drift-Vergleich/);
  assert.match(fleetModalHtml, /SHA-256 Flotten-Audit \(\.txt\)/);
  assert.match(fleetModalHtml, /v3\.24\.0 Glacia Kalcario/);

  // 6. Customizable Dashboard Favorites & Quick Actions Store
  assert.ok(DASHBOARD_FAVORITE_CATALOG.filter((i) => i.kind === 'action').length >= 11);
  assert.ok(DEFAULT_FAVORITE_IDS.includes('fav-dr-simulator'));
  assert.ok(DEFAULT_FAVORITE_IDS.includes('fav-config-diff'));
  assert.ok(DEFAULT_FAVORITE_IDS.includes('fav-fleet-compliance'));
  const toggled = toggleFavoriteSelection(['fav-storage', 'fav-files'], 'fav-terminal');
  assert.deepEqual(toggled, ['fav-storage', 'fav-files', 'fav-terminal']);
  const moved = moveFavoriteId(toggled, 'fav-terminal', 'left');
  assert.deepEqual(moved, ['fav-storage', 'fav-terminal', 'fav-files']);

  // 7. Final 6 Remaining Sub-Panels Upgraded to Dual-View Studios (100% Completion)
  const hostPlatformExpert = wrap(
    React.createElement(LiveHostPlatformPanel, {
      mode: 'guest-agents',
      connectionMode: 'preview',
      authToken: null,
      initialViewMode: 'expert',
    })
  );
  assert.match(hostPlatformExpert, /v3\.11\.0 Arktika Somaterio/);
  assert.match(hostPlatformExpert, /systemd-detect-virt/);

  const specialStorageExpert = wrap(
    React.createElement(LiveStorageSpecialtiesPanel, {
      connectionMode: 'preview',
      authToken: null,
      initialSection: 'mdadm',
      initialViewMode: 'expert',
    })
  );
  assert.match(specialStorageExpert, /v3\.11\.0 Arktika Somaterio/);
  assert.match(specialStorageExpert, /cat \/proc\/mdstat/);

  const webFmExpert = wrap(
    React.createElement(LiveWebFileManagerPanel, {
      connectionMode: 'offline-preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(webFmExpert, /v3\.11\.0 Arktika Somaterio/);
  assert.match(webFmExpert, /ls -la \/srv/);

  const ioArcExpert = wrap(
    React.createElement(StorageIoArcProfilerPanel, {
      connectionMode: 'preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(ioArcExpert, /v3\.11\.0 Arktika Somaterio/);
  assert.match(ioArcExpert, /zpool iostat -v -y 1 3/);

  const webPushExpert = wrap(
    React.createElement(WebPushLivePanel, {
      connectionMode: 'preview',
      adminToken: null,
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(webPushExpert, /v3\.11\.0 Arktika Somaterio/);
  assert.match(webPushExpert, /curl -fsSI http:\/\/127\.0\.0\.1:3000\/sw\.js/);

  const asciiStudioExpert = wrap(
    React.createElement(GrayscaleAsciiStudio, {
      activeCustomAscii: null,
      onPreviewAsciiChange: () => {},
      onApplyToHost: () => {},
      onNotify: () => {},
      initialViewMode: 'expert',
    })
  );
  assert.match(asciiStudioExpert, /v3\.11\.0 Arktika Somaterio/);
  assert.match(asciiStudioExpert, /head -n 25 \/etc\/issue/);
});

test('UI-46. v3.12.0 Glacia Mergulo: Desktop Frosted-Glass Circle Dock, Unified SRE Command Center, SHA-256 Evidence Vault, SLA Anomaly Ledger & ZFS/Btrfs RAID Planner', () => {
  const {
    React,
    INITIAL_NAS_STATE,
    COMMAND_CATALOG,
    ARCTIS_CURRENT_VERSION,
    ARCTIS_CURRENT_CODENAME,
    ARCTIS_RELEASE_HISTORY_ASC,
    translateUiString,
    DesktopCircleDock,
    SreCommandCenterModal,
    createDefaultCircleDockState,
    recordCircleDockVisit,
    resolveCircleDockItems,
    rotateCircleDock,
    toggleFirstRunDockStep,
    appendEvidenceRecord,
    verifyEvidenceRecordIntegrity,
    buildEvidenceVaultBundle,
    evaluateSlaAnomalyLedger,
    buildSlaLedgerReport,
    RAID_TOPOLOGY_CATALOG,
    calculateRaidPlan,
    buildRaidPlanReport,
    wrap,
  } = harness;

  // 1. Release metadata, artwork & 6 new Command Palette entries
  assert.equal(ARCTIS_CURRENT_VERSION, '3.24.0');
  assert.equal(ARCTIS_CURRENT_CODENAME, 'Glacia Kalcario');
  const v312Rel = ARCTIS_RELEASE_HISTORY_ASC.find((r) => r.version === '3.12.0');
  assert.ok(v312Rel);
  assert.equal(v312Rel.animalNameDe, 'Krabbentaucher');
  assert.equal(v312Rel.isWidescreenHero, true);
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-circle-dock-desktop-v3120'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-sre-command-center-v3120'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-sha256-evidence-vault-v3120'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-uptime-sla-anomaly-ledger-v3120'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-raid-capacity-iops-planner-v3120'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-command-palette-telemetry-v3120'));

  // 2. Curated v3.12.0 i18n checks (DE -> EN / FR / IT)
  assert.equal(translateUiString('SRE-Kommandozentrale', 'en'), 'SRE Command Center');
  assert.equal(translateUiString('SRE-Kommandozentrale', 'fr'), 'Centre de commande SRE');
  assert.equal(translateUiString('SRE-Kommandozentrale', 'it'), 'Centro di comando SRE');
  assert.equal(translateUiString('SHA-256 Nachweis-Tresor', 'en'), 'SHA-256 Evidence Vault');
  assert.equal(translateUiString('Uptime- & SLA-Ledger', 'en'), 'Uptime & SLA Ledger');
  assert.equal(translateUiString('RAID- & IOPS-Planer', 'en'), 'RAID & IOPS Planner');

  // 3. Context-Aware Desktop Circle Dock Engine & Frosted-Glass SSR
  const frDock = createDefaultCircleDockState(false);
  assert.equal(frDock.mode, 'first-run');
  const frItems = resolveCircleDockItems(frDock);
  assert.equal(frItems.length, 7);
  const frDone = toggleFirstRunDockStep(frDock, frItems[0].id);
  assert.ok(frDone.firstRunCompletedSteps.includes(frItems[0].id));

  const recentDockBase = createDefaultCircleDockState(true);
  assert.equal(recentDockBase.mode, 'recent');
  const visitedDock = recordCircleDockVisit(recentDockBase, {
    id: 'nav-zfs-test',
    label: 'ZFS-Test-Pool',
    section: 'storage',
  });
  assert.equal(visitedDock.recentItems[0].id, 'nav-zfs-test');
  const spunDock = rotateCircleDock(visitedDock, 45);
  assert.equal(spunDock.rotationDeg, 45);

  const dockHtml = wrap(
    React.createElement(DesktopCircleDock, {
      dockState: spunDock,
      onChangeState: () => {},
      onLaunchItem: () => {},
    })
  );
  assert.match(dockHtml, /Circle Dock/);
  assert.match(dockHtml, /Erst-Start/);
  assert.match(dockHtml, /Verlauf/);
  assert.match(dockHtml, /Favoriten/);
  assert.match(dockHtml, /backdrop-blur-2xl/);

  // 4. Central SHA-256 Evidence Vault Verification & Bundle Export
  const { record, records } = appendEvidenceRecord(
    {
      kind: 'dr-simulator',
      title: 'DR-Drill Boot-NVMe',
      hostname: INITIAL_NAS_STATE.hostname,
      filename: 'arctisos-dr-boot.txt',
      summary: 'Note A · 100%',
      contentText: 'ArctisOS DR-Plan Inhalt v3.12.0',
    },
    []
  );
  assert.match(record.sha256, /^[a-f0-9]{64}$/);
  assert.equal(verifyEvidenceRecordIntegrity(record).valid, true);
  assert.equal(
    verifyEvidenceRecordIntegrity({ ...record, contentText: 'Manipulierter Inhalt' }).valid,
    false
  );
  const bundle = buildEvidenceVaultBundle(records, INITIAL_NAS_STATE.hostname);
  assert.match(bundle.sha256, /^[a-f0-9]{64}$/);
  assert.equal(bundle.verifiedCount, 1);
  assert.match(bundle.text, /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);

  // 5. Uptime & SLA Anomaly Ledger Engine
  const slaEval = evaluateSlaAnomalyLedger(INITIAL_NAS_STATE, 30, 99.9);
  assert.ok(slaEval.availabilityPct >= 90 && slaEval.availabilityPct <= 100);
  assert.equal(slaEval.timeline.length, 7);
  const slaReport = buildSlaLedgerReport(slaEval, INITIAL_NAS_STATE);
  assert.match(slaReport.sha256, /^[a-f0-9]{64}$/);
  assert.match(slaReport.text, /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);

  // 6. ZFS/Btrfs RAID Capacity & IOPS Planner
  assert.ok(RAID_TOPOLOGY_CATALOG.length >= 11);
  const raidZ2 = calculateRaidPlan({
    filesystem: 'zfs',
    topology: 'zfs-raidz2',
    driveCount: 6,
    driveSizeTb: 12,
    mediaType: 'hdd-7200',
    dedupEnabled: false,
    compressionRatio: 1.25,
  });
  assert.equal(raidZ2.valid, true);
  assert.equal(raidZ2.maxFaultToleranceDrives, 2);
  assert.ok(raidZ2.usableTib > 38 && raidZ2.usableTib < 45);
  assert.ok(raidZ2.recommendedArcRamGb >= 16);
  assert.ok(raidZ2.estimatedAnnualKwh > 100);

  const raidReport = buildRaidPlanReport(
    {
      filesystem: 'zfs',
      topology: 'zfs-raidz2',
      driveCount: 6,
      driveSizeTb: 12,
      mediaType: 'hdd-7200',
      dedupEnabled: false,
      compressionRatio: 1.25,
    },
    raidZ2,
    INITIAL_NAS_STATE.hostname
  );
  assert.match(raidReport.sha256, /^[a-f0-9]{64}$/);
  assert.match(raidReport.text, /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);

  // 7. Unified SRE Command Center Modal SSR across Tabs
  const sreVaultHtml = wrap(
    React.createElement(SreCommandCenterModal, {
      open: true,
      onClose: () => {},
      state: INITIAL_NAS_STATE,
      initialTab: 'evidence-vault',
      onNavigate: () => {},
      onLaunchTool: () => {},
    })
  );
  assert.match(sreVaultHtml, /SRE-Kommandozentrale/);
  assert.match(sreVaultHtml, /v3\.24\.0 Glacia Kalcario/);
  assert.match(sreVaultHtml, /SHA-256 Gesamt-Bundle \(\.txt\)/);

  const sreSlaHtml = wrap(
    React.createElement(SreCommandCenterModal, {
      open: true,
      onClose: () => {},
      state: INITIAL_NAS_STATE,
      initialTab: 'sla-ledger',
      onNavigate: () => {},
      onLaunchTool: () => {},
    })
  );
  assert.match(sreSlaHtml, /Automatische Anomalie-Korrelation/);
  assert.match(sreSlaHtml, /SHA-256 SLA-Bericht \(\.txt\)/);

  const sreRaidHtml = wrap(
    React.createElement(SreCommandCenterModal, {
      open: true,
      onClose: () => {},
      state: INITIAL_NAS_STATE,
      initialTab: 'raid-planner',
      onNavigate: () => {},
      onLaunchTool: () => {},
    })
  );
  assert.match(sreRaidHtml, /ZFS RAIDZ2/);
  assert.match(sreRaidHtml, /SHA-256 RAID-Plan \(\.txt\)/);
});

test('UI-47. v3.13.0 Norda Arenario: Circle Dock 2.0 Live-HUD & Sub-Rings, Desktop Split-View, Dataset Tree & Timeline, Pacman CVE Radar & WireGuard/nftables Composer', () => {
  const {
    React,
    INITIAL_NAS_STATE,
    COMMAND_CATALOG,
    ARCTIS_CURRENT_VERSION,
    ARCTIS_CURRENT_CODENAME,
    ARCTIS_RELEASE_HISTORY_ASC,
    translateUiString,
    DesktopCircleDock,
    CIRCLE_DOCK_SUBRINGS,
    computeCircleDockHudMetrics,
    createDefaultCircleDockState,
    cycleCircleDockGlassPreset,
    openCircleDockSubRing,
    resolveCircleDockItems,
    DatasetTreeTimelineModal,
    PacmanCveRadarModal,
    WireGuardNftComposerModal,
    buildDatasetTreeSummary,
    buildDatasetTreeAuditReport,
    evaluatePacmanCveRadar,
    buildPacmanCveReport,
    DEFAULT_NFT_COMPOSER_RULES,
    buildInitialWireGuardPeers,
    buildDeterministicQrMatrix,
    buildWireGuardClientConfig,
    compileNftablesRuleset,
    buildNetComposerAuditReport,
    wrap,
  } = harness;

  // 1. Release metadata, artwork & 5 v3.13.0 Command Palette entries
  assert.equal(ARCTIS_CURRENT_VERSION, '3.24.0');
  assert.equal(ARCTIS_CURRENT_CODENAME, 'Glacia Kalcario');
  const v313Rel = ARCTIS_RELEASE_HISTORY_ASC.find((r) => r.version === '3.13.0');
  assert.ok(v313Rel);
  assert.equal(v313Rel.animalNameDe, 'Steinwälzer');
  assert.equal(v313Rel.isWidescreenHero, true);
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-circle-dock-hud-v3130'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-desktop-split-view-v3130'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-dataset-tree-timeline-v3130'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-pacman-cve-radar-v3130'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-wireguard-nft-composer-v3130'));

  // 2. Curated v3.13.0 i18n checks (DE -> EN / FR / IT)
  assert.equal(translateUiString('Desktop Split-View', 'en'), 'Desktop Split-View');
  assert.equal(translateUiString('Desktop Split-View', 'fr'), 'Vue partagée du bureau');
  assert.equal(translateUiString('Desktop Split-View', 'it'), 'Vista divisa desktop');
  assert.equal(translateUiString('Dataset-Baum & Zeitstrahl', 'en'), 'Dataset Tree & Timeline');
  assert.equal(translateUiString('Pacman & CVE-Radar', 'en'), 'Pacman & CVE Radar');
  assert.equal(translateUiString('WireGuard- & nftables-Komposer', 'en'), 'WireGuard & nftables Composer');

  // 3. Circle Dock 2.0 Live-HUD, Sub-Rings & Glass Presets + SSR
  assert.equal(CIRCLE_DOCK_SUBRINGS.length, 4);
  const hudMetrics = computeCircleDockHudMetrics(INITIAL_NAS_STATE);
  assert.ok(hudMetrics.cpuPct >= 0 && hudMetrics.cpuPct <= 100);
  assert.ok(hudMetrics.ramPct >= 0 && hudMetrics.ramPct <= 100);
  assert.ok(hudMetrics.poolPct >= 0 && hudMetrics.poolPct <= 100);
  assert.ok(hudMetrics.maxTempC >= 20 && hudMetrics.maxTempC <= 110);

  let dock2 = createDefaultCircleDockState(true);
  assert.equal(dock2.hudEnabled, true);
  assert.equal(dock2.glassPreset, 'frost');
  dock2 = cycleCircleDockGlassPreset(dock2);
  assert.equal(dock2.glassPreset, 'crystal');
  dock2 = openCircleDockSubRing(dock2, 'stack-storage');
  assert.equal(dock2.mode, 'stacks');
  assert.equal(dock2.activeSubRingId, 'stack-storage');
  const stackItems = resolveCircleDockItems(dock2);
  assert.ok(stackItems.length >= 4);

  const dock2Html = wrap(
    React.createElement(DesktopCircleDock, {
      dockState: dock2,
      nasState: INITIAL_NAS_STATE,
      onChangeState: () => {},
      onLaunchItem: () => {},
    })
  );
  assert.match(dock2Html, /Zurück|Speicher/);
  assert.match(dock2Html, /CPU|RAM|Pool/);

  // 4. Interactive ZFS/Btrfs Dataset Tree & Snapshot Timeline Engine + Modal SSR
  const dsTree = buildDatasetTreeSummary(INITIAL_NAS_STATE);
  assert.ok(dsTree.nodes.length >= 4);
  assert.ok(dsTree.timeline.length >= 1);
  const dsRpt = buildDatasetTreeAuditReport(dsTree, INITIAL_NAS_STATE.hostname);
  assert.match(dsRpt.sha256, /^[a-f0-9]{64}$/);
  assert.match(dsRpt.text, /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);

  const dsModalHtml = wrap(
    React.createElement(DatasetTreeTimelineModal, {
      open: true,
      onClose: () => {},
      state: INITIAL_NAS_STATE,
    })
  );
  assert.match(dsModalHtml, /Dataset-Baum/);
  assert.match(dsModalHtml, /v3\.24\.0 \(?Glacia Kalcario\)?/);

  // 5. Arch Pacman & CVE Security Radar Engine + Modal SSR
  const cveRadar = evaluatePacmanCveRadar(INITIAL_NAS_STATE);
  assert.ok(cveRadar.items.length >= 4);
  assert.ok(cveRadar.safeUpgradeCommand.includes('pacman -Syu'));
  const cveRpt = buildPacmanCveReport(cveRadar, 'pre-syu-2026');
  assert.match(cveRpt.sha256, /^[a-f0-9]{64}$/);
  assert.match(cveRpt.text, /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);

  const cveModalHtml = wrap(
    React.createElement(PacmanCveRadarModal, {
      open: true,
      onClose: () => {},
      state: INITIAL_NAS_STATE,
    })
  );
  assert.match(cveModalHtml, /Pacman/);
  assert.match(cveModalHtml, /CVE/);
  assert.match(cveModalHtml, /Pre-Update-Snapshot/);

  // 6. Visual WireGuard & nftables Composer (21x21 QR-Matrix + Lockout Guard) + Modal SSR
  const wgPeers = buildInitialWireGuardPeers(INITIAL_NAS_STATE);
  assert.ok(wgPeers.length >= 2);
  assert.ok(DEFAULT_NFT_COMPOSER_RULES.length >= 4);
  const wgConf = buildWireGuardClientConfig(
    wgPeers[0],
    `${INITIAL_NAS_STATE.hostname}:51820`,
    INITIAL_NAS_STATE.wireguard.serverPublicKey
  );
  assert.match(wgConf, /\[Interface\]/);
  assert.match(wgConf, /\[Peer\]/);
  const qrMatrix = buildDeterministicQrMatrix(wgConf);
  assert.equal(qrMatrix.length, 21);
  assert.equal(qrMatrix[0].length, 21);

  const compiledOk = compileNftablesRuleset(DEFAULT_NFT_COMPOSER_RULES, INITIAL_NAS_STATE.hostname);
  assert.match(compiledOk.text, /table inet arctis_filter/);
  assert.equal(compiledOk.lockoutWarning, null);

  // Disabling the WebGUI allow rule under default DROP must trigger the lockout warning!
  const rulesWithoutWebGui = DEFAULT_NFT_COMPOSER_RULES.map((r) =>
    r.port.includes('3000') || r.port.includes('443') ? { ...r, enabled: false } : r
  );
  const compiledLockout = compileNftablesRuleset(rulesWithoutWebGui, INITIAL_NAS_STATE.hostname);
  assert.ok(compiledLockout.lockoutWarning && compiledLockout.lockoutWarning.includes('3000'));

  const netRpt = buildNetComposerAuditReport(wgPeers, DEFAULT_NFT_COMPOSER_RULES, INITIAL_NAS_STATE.hostname);
  assert.match(netRpt.sha256, /^[a-f0-9]{64}$/);
  assert.match(netRpt.text, /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);

  const netModalHtml = wrap(
    React.createElement(WireGuardNftComposerModal, {
      open: true,
      onClose: () => {},
      state: INITIAL_NAS_STATE,
    })
  );
  assert.match(netModalHtml, /WireGuard/);
  assert.match(netModalHtml, /nftables/);
  assert.match(netModalHtml, /v3\.24\.0 \(?Glacia Kalcario\)?/);
});

test('UI-48. v3.14.0 Polusa Cepfo: ZFS Replication, Docker Compose Studio, Backup Restore Drill, Thermal/UPS Guard, If-Then Rule Engine & Workspace Profiles', () => {
  const {
    React,
    INITIAL_NAS_STATE,
    COMMAND_CATALOG,
    ARCTIS_CURRENT_VERSION,
    ARCTIS_CURRENT_CODENAME,
    ARCTIS_RELEASE_HISTORY_ASC,
    GRAYSCALE_CURRENT_ANIMAL_LINES,
    translateUiString,
    ZfsReplicationPlannerModal,
    DockerComposeStudioModal,
    BackupRestoreDrillModal,
    ThermalUpsGuardModal,
    AutomationRulesEngineModal,
    buildInitialReplicationJobs,
    buildSyncoidCommand,
    buildReplicationSystemdTimer,
    buildZfsReplicationAuditReport,
    buildInitialComposeStacks,
    parseComposeServices,
    buildComposeStudioAuditReport,
    buildInitialBackupDrills,
    simulateBackupRestoreDrill,
    buildBackupDrillAuditReport,
    FAN_CURVE_PRESETS,
    interpolateFanPwm,
    evaluateThermalUpsSnapshot,
    buildUpsGracefulShutdownScript,
    buildThermalUpsAuditReport,
    DEFAULT_AUTOMATION_RULES,
    evaluateRuleDryRun,
    buildAutomationRulesAuditReport,
    BUILTIN_WORKSPACE_PROFILES,
    createDefaultWorkspaceProfilesState,
    createCustomWorkspaceProfile,
    removeCustomWorkspaceProfile,
    wrap,
  } = harness;

  // 1. Release metadata, artwork, 38x15 pure 7-bit ASCII art & 5 Command Palette entries
  assert.equal(ARCTIS_CURRENT_VERSION, '3.24.0');
  assert.equal(ARCTIS_CURRENT_CODENAME, 'Glacia Kalcario');
  const rel314 = ARCTIS_RELEASE_HISTORY_ASC.find((r) => r.version === '3.14.0');
  assert.ok(rel314);
  assert.equal(rel314.animalNameDe, 'Gryllteiste');
  assert.equal(rel314.isWidescreenHero, true);
  assert.equal(GRAYSCALE_CURRENT_ANIMAL_LINES.length, 15);
  assert.ok(GRAYSCALE_CURRENT_ANIMAL_LINES.every((l) => l.length === 38 && /^[\x20-\x7E]+$/.test(l)));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-zfs-replication-planner-v3140'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-docker-compose-studio-v3140'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-backup-restore-drill-v3140'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-thermal-ups-guard-v3140'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-automation-rule-engine-v3140'));

  // 2. Curated v3.14.0 i18n checks (DE -> EN / FR / IT)
  assert.equal(translateUiString('ZFS-Replikation', 'en'), 'ZFS Replication');
  assert.equal(translateUiString('ZFS-Replikation', 'fr'), 'Réplication ZFS');
  assert.equal(translateUiString('Profil sichern', 'it'), 'Salva profilo');

  // 3. Desktop Workspace Profiles Store
  assert.equal(BUILTIN_WORKSPACE_PROFILES.length, 4);
  const wsDefault = createDefaultWorkspaceProfilesState();
  const customProf = createCustomWorkspaceProfile({
    name: 'Mein Sync-Workspace',
    description: 'Test',
    primarySection: 'storage',
    splitSection: 'snapshots',
    splitRatio: '60-40',
    dockMode: 'stacks',
    dockSubRingId: 'stack-storage',
    dockGlassPreset: 'obsidian',
    dockHudEnabled: true,
  });
  const wsWithCustom = { activeProfileId: customProf.id, profiles: [...wsDefault.profiles, customProf] };
  assert.equal(wsWithCustom.profiles.length, 5);
  const wsAfterRemove = removeCustomWorkspaceProfile(wsWithCustom, customProf.id);
  assert.equal(wsAfterRemove.profiles.length, 4);

  // 4. ZFS Replication Engine + Modal SSR
  const replJobs = buildInitialReplicationJobs(INITIAL_NAS_STATE);
  assert.ok(replJobs.length >= 1);
  const syncCmd = buildSyncoidCommand({
    sourceDataset: 'tank/finanzen',
    sshUser: 'zfs-sync',
    targetHost: 'offsite.wg',
    targetDataset: 'backup/finanzen',
    sshPort: 22,
    bandwidthMbps: 300,
    compression: 'zstd-fast',
    useMbuffer: true,
    useBookmarks: true,
  });
  assert.match(syncCmd, /syncoid.*--create-bookmark.*--source-bwlimit=300m/);
  assert.match(buildReplicationSystemdTimer('Offsite', 'Stündlich'), /OnCalendar=hourly/);
  const replRpt = buildZfsReplicationAuditReport(replJobs, INITIAL_NAS_STATE.hostname);
  assert.match(replRpt.sha256, /^[a-f0-9]{64}$/);
  assert.match(replRpt.text, /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);
  const replHtml = wrap(React.createElement(ZfsReplicationPlannerModal, { open: true, onClose: () => {}, state: INITIAL_NAS_STATE }));
  assert.match(replHtml, /ZFS-Replikations-/);
  assert.match(replHtml, /v3\.24\.0 \(Glacia Kalcario\)/);

  // 5. Docker Compose Studio Engine (Port Conflict & Port 3000 Guard) + Modal SSR
  const stacks = buildInitialComposeStacks(INITIAL_NAS_STATE);
  assert.ok(stacks.length >= 1);
  const conflictParse = parseComposeServices(
    'services:\n  app1:\n    image: nginx:1.27\n    ports:\n      - "3000:80"\n  app2:\n    image: caddy:2.8\n    ports:\n      - "3000:80"\n'
  );
  assert.equal(conflictParse.valid, false);
  assert.ok(conflictParse.portConflicts.length >= 1);
  assert.ok(conflictParse.warnings.some((w) => w.includes('3000')));
  const compRpt = buildComposeStudioAuditReport(stacks, INITIAL_NAS_STATE.hostname);
  assert.match(compRpt.sha256, /^[a-f0-9]{64}$/);
  const compHtml = wrap(React.createElement(DockerComposeStudioModal, { open: true, onClose: () => {}, state: INITIAL_NAS_STATE }));
  assert.match(compHtml, /Docker-Compose-Studio/);
  assert.match(compHtml, /v3\.24\.0 \(Glacia Kalcario\)/);

  // 6. Backup Restore Drill Engine + Modal SSR
  const drills = buildInitialBackupDrills(INITIAL_NAS_STATE);
  assert.ok(drills.length >= 3);
  const simDrill = simulateBackupRestoreDrill(INITIAL_NAS_STATE.hostname, 'zfs-clone', 'tank/finanzen@latest');
  assert.equal(simDrill.passed, true);
  assert.match(simDrill.checksumSha256, /^[a-f0-9]{64}$/);
  const drillRpt = buildBackupDrillAuditReport(drills, INITIAL_NAS_STATE.hostname);
  assert.match(drillRpt.sha256, /^[a-f0-9]{64}$/);
  const drillHtml = wrap(React.createElement(BackupRestoreDrillModal, { open: true, onClose: () => {}, state: INITIAL_NAS_STATE }));
  assert.match(drillHtml, /Backup-Restore-Drill/);
  assert.match(drillHtml, /v3\.24\.0 \(Glacia Kalcario\)/);

  // 7. Thermal, PWM Fan-Curve & UPS Shutdown Guard + Modal SSR
  const pwmMid = interpolateFanPwm(FAN_CURVE_PRESETS.balanced, 48);
  assert.ok(pwmMid >= 48 && pwmMid <= 74);
  const thSnap = evaluateThermalUpsSnapshot(INITIAL_NAS_STATE, FAN_CURVE_PRESETS.balanced);
  assert.ok(thSnap.maxDiskTempC > 0);
  const upsScript = buildUpsGracefulShutdownScript({
    shutdownBatteryPct: 25,
    shutdownRuntimeMin: 6,
    stopDockerBeforePoweroff: true,
    zfsSyncBeforePoweroff: true,
  });
  assert.match(upsScript, /zpool sync/);
  assert.match(upsScript, /systemctl poweroff/);
  const thRpt = buildThermalUpsAuditReport(
    INITIAL_NAS_STATE.hostname,
    'balanced',
    FAN_CURVE_PRESETS.balanced,
    { shutdownBatteryPct: 25, shutdownRuntimeMin: 6, stopDockerBeforePoweroff: true, zfsSyncBeforePoweroff: true },
    thSnap
  );
  assert.match(thRpt.sha256, /^[a-f0-9]{64}$/);
  const thHtml = wrap(React.createElement(ThermalUpsGuardModal, { open: true, onClose: () => {}, state: INITIAL_NAS_STATE }));
  assert.match(thHtml, /PWM-Lüfter-/);
  assert.match(thHtml, /v3\.24\.0 \(Glacia Kalcario\)/);

  // 8. If-Then Automation Rules Engine + Modal SSR
  assert.ok(DEFAULT_AUTOMATION_RULES.length >= 4);
  const dryEval = evaluateRuleDryRun(DEFAULT_AUTOMATION_RULES[0], INITIAL_NAS_STATE);
  assert.ok(typeof dryEval.matched === 'boolean' && dryEval.observedValue.endsWith('%'));
  const ruleRpt = buildAutomationRulesAuditReport(DEFAULT_AUTOMATION_RULES, INITIAL_NAS_STATE);
  assert.match(ruleRpt.sha256, /^[a-f0-9]{64}$/);
  const ruleHtml = wrap(React.createElement(AutomationRulesEngineModal, { open: true, onClose: () => {}, state: INITIAL_NAS_STATE }));
  assert.match(ruleHtml, /Wenn-Dann-Regel-Engine/);
  assert.match(ruleHtml, /v3\.24\.0 \(Glacia Kalcario\)/);
});

test('UI-49. v3.15.0 Arktika Harlekeno: Draggable Desktop Glass Widgets, Multi-Tab Split-View & 5 Live Host Studios', () => {
  const {
    React,
    INITIAL_NAS_STATE,
    ARCTIS_CURRENT_VERSION,
    ARCTIS_CURRENT_CODENAME,
    ARCTIS_RELEASE_HISTORY_ASC,
    COMMAND_CATALOG,
    GRAYSCALE_CURRENT_ANIMAL_LINES,
    translateUiString,
    DesktopGlassWidgets,
    ReverseProxyAcmeStudioModal,
    ProtocolS3StudioModal,
    RbacSftpManagerModal,
    BootJournalAnalyzerModal,
    PowerBurninLabModal,
    DEFAULT_DESKTOP_WIDGETS,
    DEFAULT_PINNED_SPLIT_TABS,
    createDefaultDesktopWidgetsState,
    sanitizeDesktopWidgetsState,
    buildSeedProxyRoutes,
    validateProxyRoutes,
    renderProxyEngineConfig,
    buildProxyAcmeReport,
    buildSeedProtocolAcls,
    buildSeedS3Buckets,
    buildProtocolCliScript,
    buildProtocolS3Report,
    buildSeedRbacMembers,
    buildSeedTempShares,
    buildSeedSftpChroots,
    renderSftpChrootSshdConfig,
    buildRbacSftpReport,
    buildSeedBootWaterfall,
    buildSeedJournalEntries,
    summarizeJournalCorrelations,
    buildBootJournalReport,
    buildDriveWearPredictions,
    calculatePowerCostEstimate,
    buildBurnInCommand,
    buildPowerBurninReport,
    wrap,
  } = harness;

  // 1. Release metadata, artwork, 38x15 pure 7-bit ASCII Kragenente & 5 Command Palette entries
  assert.equal(ARCTIS_CURRENT_VERSION, '3.24.0');
  assert.equal(ARCTIS_CURRENT_CODENAME, 'Glacia Kalcario');
  const rel315 = ARCTIS_RELEASE_HISTORY_ASC.find((r) => r.version === '3.15.0');
  assert.ok(rel315);
  assert.equal(rel315.animalNameDe, 'Kragenente');
  assert.equal(rel315.isWidescreenHero, true);
  assert.equal(GRAYSCALE_CURRENT_ANIMAL_LINES.length, 15);
  assert.ok(GRAYSCALE_CURRENT_ANIMAL_LINES.every((l) => l.length === 38 && /^[\x20-\x7E]+$/.test(l)));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-proxy-acme-studio-v3150'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-protocol-s3-studio-v3150'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-rbac-sftp-manager-v3150'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-boot-journal-analyzer-v3150'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-power-burnin-lab-v3150'));

  // 2. Curated v3.15.0 i18n checks
  assert.equal(translateUiString('Reverse-Proxy- & ACME-TLS-Studio', 'en'), 'Reverse Proxy & ACME TLS Studio');
  assert.equal(translateUiString('Desktop-Widgets', 'fr'), 'Widgets du bureau');
  assert.equal(translateUiString('Desktop-Widgets', 'it'), 'Widget desktop');

  // 3. Draggable Frosted-Glass Desktop Widgets & Pinned Split Tabs
  assert.equal(DEFAULT_DESKTOP_WIDGETS.length, 4);
  assert.ok(DEFAULT_PINNED_SPLIT_TABS.length >= 6);
  const wDef = createDefaultDesktopWidgetsState();
  const wSan = sanitizeDesktopWidgetsState({ glassPreset: 'obsidian', widgets: [{ id: 'storage-health', xPct: 999, yPct: -5, visible: true, compact: true }] });
  assert.equal(wSan.glassPreset, 'obsidian');
  assert.ok(wSan.widgets[0].xPct <= 78 && wSan.widgets[0].yPct >= 6);
  const widgetsHtml = wrap(
    React.createElement(DesktopGlassWidgets, {
      nasState: INITIAL_NAS_STATE,
      widgetsState: wDef,
      onChangeState: () => {},
      onNavigateSection: () => {},
      onTriggerEvent: () => {},
      iconColumnCount: 3,
      reserveRightSidebar: true,
    })
  );
  assert.match(widgetsHtml, /data-testid="desktop-widgets-zone"/);
  assert.match(widgetsHtml, /sm:left-\[324px\]/);
  assert.match(widgetsHtml, /Speicher &amp; Pools/);
  assert.match(widgetsHtml, /Energie &amp; Thermik/);

  // 4. Reverse Proxy & ACME-TLS Studio + WAN Port-3000 Guard + Modal SSR
  const prxRoutes = buildSeedProxyRoutes(INITIAL_NAS_STATE);
  assert.ok(prxRoutes.length >= 3);
  const badWan = validateProxyRoutes([
    { ...prxRoutes[0], domain: 'admin.example.com', upstream: '127.0.0.1:3000', scope: 'wan-rate-limited' },
  ]);
  assert.equal(badWan.valid, false);
  assert.match(renderProxyEngineConfig('caddy', prxRoutes), /reverse_proxy/);
  const prxRpt = buildProxyAcmeReport(INITIAL_NAS_STATE.hostname, 'caddy', prxRoutes);
  assert.match(prxRpt.sha256, /^[a-f0-9]{64}$/);
  assert.match(prxRpt.text, /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);
  const prxHtml = wrap(
    React.createElement(ReverseProxyAcmeStudioModal, {
      open: true,
      onClose: () => {},
      nasState: INITIAL_NAS_STATE,
      connectionMode: 'demo',
      adminToken: null,
    })
  );
  assert.match(prxHtml, /Reverse-Proxy-/);

  // 5. SMB, NFSv4-ACL & S3 Storage Studio + Modal SSR
  const acls = buildSeedProtocolAcls(INITIAL_NAS_STATE);
  const buckets = buildSeedS3Buckets();
  assert.match(buildProtocolCliScript(acls, buckets), /setfacl/);
  const s3Rpt = buildProtocolS3Report(INITIAL_NAS_STATE.hostname, acls, buckets);
  assert.match(s3Rpt.sha256, /^[a-f0-9]{64}$/);
  const s3Html = wrap(
    React.createElement(ProtocolS3StudioModal, {
      open: true,
      onClose: () => {},
      nasState: INITIAL_NAS_STATE,
      connectionMode: 'demo',
      adminToken: null,
    })
  );
  assert.match(s3Html, /S3-Object-Storage/);

  // 6. Multi-User RBAC, Time-Bound Shares & SFTP Chroot Manager + Modal SSR
  const members = buildSeedRbacMembers();
  const shares = buildSeedTempShares();
  const jails = buildSeedSftpChroots();
  assert.match(renderSftpChrootSshdConfig(jails), /ChrootDirectory/);
  const rbacRpt = buildRbacSftpReport(INITIAL_NAS_STATE.hostname, members, shares, jails);
  assert.match(rbacRpt.sha256, /^[a-f0-9]{64}$/);
  const rbacHtml = wrap(
    React.createElement(RbacSftpManagerModal, {
      open: true,
      onClose: () => {},
      nasState: INITIAL_NAS_STATE,
      connectionMode: 'demo',
      adminToken: null,
    })
  );
  assert.match(rbacHtml, /Multi-User-RBAC/);

  // 7. Systemd Boot Analyzer & Live Journald Correlator + Modal SSR
  const wf = buildSeedBootWaterfall();
  const jrns = buildSeedJournalEntries();
  const corr = summarizeJournalCorrelations(jrns);
  assert.ok(corr['zfs-io'] >= 1);
  const bootRpt = buildBootJournalReport(INITIAL_NAS_STATE.hostname, wf, jrns);
  assert.match(bootRpt.sha256, /^[a-f0-9]{64}$/);
  const bootHtml = wrap(
    React.createElement(BootJournalAnalyzerModal, {
      open: true,
      onClose: () => {},
      nasState: INITIAL_NAS_STATE,
      connectionMode: 'demo',
      adminToken: null,
    })
  );
  assert.match(bootHtml, /Systemd-Boot-Analyzer/);

  // 8. Energy, Power Cost & SMART Burn-In Lab + Modal SSR
  const wear = buildDriveWearPredictions(INITIAL_NAS_STATE);
  const cost = calculatePowerCostEstimate(wear, 0.34, 20);
  assert.ok(cost.avgWattsWithSpindown > 0 && cost.eurPerYear > 0);
  assert.match(buildBurnInCommand('/dev/sda', 'badblocks-non-destructive'), /badblocks -n/);
  const pwrRpt = buildPowerBurninReport(INITIAL_NAS_STATE.hostname, cost, 0.34, 20, wear);
  assert.match(pwrRpt.sha256, /^[a-f0-9]{64}$/);
  const pwrHtml = wrap(
    React.createElement(PowerBurninLabModal, {
      open: true,
      onClose: () => {},
      nasState: INITIAL_NAS_STATE,
      connectionMode: 'demo',
      adminToken: null,
    })
  );
  assert.match(pwrHtml, /SMART-Burn-In-Labor/);
});

test('UI-50. v3.16.0 Glacia Hematopo: Self-Hosted App-Catalog/GPU, IOMMU/VFIO, iSCSI/NVMe-oF, Keepalived-HA & Ransomware-Canary', () => {
  const {
    React,
    INITIAL_NAS_STATE,
    ARCTIS_CURRENT_VERSION,
    ARCTIS_CURRENT_CODENAME,
    ARCTIS_RELEASE_HISTORY_ASC,
    COMMAND_CATALOG,
    GRAYSCALE_CURRENT_ANIMAL_LINES,
    translateUiString,
    SelfHostedCatalogModal,
    VfioPassthroughStudioModal,
    BlockTargetStudioModal,
    HaFailoverCockpitModal,
    CanaryFreezeGuardModal,
    SELFHOSTED_APP_CATALOG,
    buildSelfHostedBundle,
    DEFAULT_IOMMU_DEVICES,
    evaluateVfioPlan,
    DEFAULT_BLOCK_TARGETS,
    buildBlockTargetProvisioning,
    DEFAULT_HA_CLUSTER_CONFIG,
    buildHaClusterArtifacts,
    DEFAULT_CANARY_FILES,
    DEFAULT_CANARY_POLICY,
    buildCanaryFreezeBundle,
    wrap,
  } = harness;

  // 1. Release metadata, historical v3.16.0 artwork & 5 Command Palette entries
  assert.equal(ARCTIS_CURRENT_VERSION, '3.24.0');
  assert.equal(ARCTIS_CURRENT_CODENAME, 'Glacia Kalcario');
  const rel316 = ARCTIS_RELEASE_HISTORY_ASC.find((r) => r.version === '3.16.0');
  assert.ok(rel316, 'v3.16.0 release entry missing');
  assert.equal(rel316.animalNameDe, 'Austernfischer');
  assert.equal(rel316.isWidescreenHero, true);
  assert.equal(GRAYSCALE_CURRENT_ANIMAL_LINES.length, 15);
  assert.ok(GRAYSCALE_CURRENT_ANIMAL_LINES.every((l) => l.length === 38 && /^[\x20-\x7E]+$/.test(l)));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-selfhosted-catalog-v3160'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-vfio-passthrough-studio-v3160'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-block-target-studio-v3160'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-ha-failover-cockpit-v3160'));
  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-canary-freeze-guard-v3160'));

  // 2. Curated v3.16.0 i18n checks
  assert.equal(
    translateUiString('Self-Hosted App-Katalog & GPU-Media-Acceleration', 'en'),
    'Self-Hosted App Catalog & GPU Media Acceleration'
  );
  assert.equal(
    translateUiString('Keepalived-VIP & 2-Knoten-HA-Failover-Cockpit', 'fr'),
    'Cockpit VIP Keepalived et basculement HA 2 nœuds'
  );
  assert.equal(
    translateUiString('Ransomware-Canary & automatischer Snapshot-Freeze-Wächter', 'it'),
    'Canary ransomware e blocco automatico snapshot'
  );

  // 3. Self-Hosted App Catalog & GPU Media Acceleration Engine + Modal SSR
  assert.ok(SELFHOSTED_APP_CATALOG.length >= 6);
  const appBundle = buildSelfHostedBundle(
    SELFHOSTED_APP_CATALOG[0],
    'tank',
    'media.arctis.lan',
    'intel-quicksync',
    false
  );
  assert.match(appBundle.zfsCommands, /zfs create/);
  assert.match(appBundle.composeYaml, /\/dev\/dri\/renderD128/);
  assert.match(appBundle.caddyRoute, /reverse_proxy 127\.0\.0\.1:8096/);
  assert.match(appBundle.sha256, /^[a-f0-9]{64}$/);
  const appHtml = wrap(
    React.createElement(SelfHostedCatalogModal, {
      open: true,
      onClose: () => {},
      nasState: INITIAL_NAS_STATE,
      connectionMode: 'demo',
      adminToken: null,
    })
  );
  assert.match(appHtml, /Self-Hosted App-Katalog/);
  assert.match(appHtml, /v3\.24\.0 \(Glacia Kalcario\)/);

  // 4. IOMMU & VFIO GPU/HBA Passthrough Engine + Modal SSR
  const vfioPlan = evaluateVfioPlan(DEFAULT_IOMMU_DEVICES, 'intel', 'iommu=pt', INITIAL_NAS_STATE.hostname);
  assert.match(vfioPlan.kernelParams, /intel_iommu=on iommu=pt/);
  assert.equal(vfioPlan.hostLockoutGuardTriggered, false);
  assert.match(vfioPlan.sha256, /^[a-f0-9]{64}$/);
  const vfioHtml = wrap(
    React.createElement(VfioPassthroughStudioModal, {
      open: true,
      onClose: () => {},
      nasState: INITIAL_NAS_STATE,
      connectionMode: 'demo',
      adminToken: null,
    })
  );
  assert.match(vfioHtml, /IOMMU-/);
  assert.match(vfioHtml, /VFIO-GPU\/HBA-Passthrough/);

  // 5. iSCSI & NVMe-oF Block-Storage Target Engine + Modal SSR
  const blkProv = buildBlockTargetProvisioning(DEFAULT_BLOCK_TARGETS, INITIAL_NAS_STATE.hostname);
  assert.match(blkProv.script, /targetcli/);
  assert.match(blkProv.script, /nvmet/);
  assert.match(blkProv.sha256, /^[a-f0-9]{64}$/);
  const blkHtml = wrap(
    React.createElement(BlockTargetStudioModal, {
      open: true,
      onClose: () => {},
      nasState: INITIAL_NAS_STATE,
      connectionMode: 'demo',
      adminToken: null,
    })
  );
  assert.match(blkHtml, /iSCSI-/);
  assert.match(blkHtml, /NVMe-oF/);

  // 6. Keepalived-VIP & 2-Node HA Failover Cockpit Engine + Modal SSR
  const haArt = buildHaClusterArtifacts(DEFAULT_HA_CLUSTER_CONFIG);
  assert.match(haArt.keepalivedConf, /vrrp_instance ARCTIS_VIP_/);
  assert.equal(haArt.splitBrainBlocked, false);
  assert.match(haArt.sha256, /^[a-f0-9]{64}$/);
  const haBlocked = buildHaClusterArtifacts({ ...DEFAULT_HA_CLUSTER_CONFIG, quorumOnline: false });
  assert.equal(haBlocked.splitBrainBlocked, true);
  const haHtml = wrap(
    React.createElement(HaFailoverCockpitModal, {
      open: true,
      onClose: () => {},
      nasState: INITIAL_NAS_STATE,
      connectionMode: 'demo',
      adminToken: null,
    })
  );
  assert.match(haHtml, /Keepalived-VIP/);

  // 7. Ransomware-Canary & Snapshot-Freeze Guard Engine + Modal SSR
  const cnrBundle = buildCanaryFreezeBundle(DEFAULT_CANARY_FILES, DEFAULT_CANARY_POLICY, INITIAL_NAS_STATE.hostname);
  assert.match(cnrBundle.freezeCommands, /zfs set readonly=on/);
  assert.match(cnrBundle.sha256, /^[a-f0-9]{64}$/);
  const cnrHtml = wrap(
    React.createElement(CanaryFreezeGuardModal, {
      open: true,
      onClose: () => {},
      nasState: INITIAL_NAS_STATE,
      connectionMode: 'demo',
      adminToken: null,
    })
  );
  assert.match(cnrHtml, /Ransomware-Canary/);
});

test('UI-51. v3.17.0 Polusa Riso: Zero-Trust FIDO2/SSH-CA/SIEM, GitHub-OTA, Rclone-Cloud, KVM-Snapshots, Observability & Mainline Update-Check', () => {
  const {
    React,
    INITIAL_NAS_STATE,
    ARCTIS_CURRENT_VERSION,
    ARCTIS_CURRENT_CODENAME,
    ARCTIS_RELEASE_HISTORY_ASC,
    COMMAND_CATALOG,
    DASHBOARD_FAVORITE_CATALOG,
    CIRCLE_DOCK_SUBRINGS,
    GRAYSCALE_CURRENT_ANIMAL_LINES,
    translateUiString,
    LiveWebuiUpdaterPanel,
    GithubOtaUpdaterModal,
    RcloneCloudSyncModal,
    KvmSnapshotStudioModal,
    ObservabilityStackModal,
    ZeroTrustSiemModal,
    DEFAULT_GITHUB_OTA_POLICY,
    validateGithubRepoSlug,
    buildGithubOtaSnapshot,
    buildGithubOtaEvidenceReport,
    DEFAULT_RCLONE_CLOUD_JOBS,
    generateRcloneConfAndTimer,
    buildRcloneCloudEvidenceReport,
    DEFAULT_KVM_SNAPSHOTS,
    DEFAULT_CLOUDINIT_TEMPLATE,
    generateCloudInitUserDataYaml,
    buildKvmCloneCommand,
    buildKvmSnapshotsEvidenceReport,
    DEFAULT_OBSERVABILITY_CONFIG,
    generatePrometheusAndOtelYaml,
    buildObservabilityEvidenceReport,
    DEFAULT_FIDO2_KEYS,
    DEFAULT_ZERO_TRUST_SIEM,
    generateZeroTrustSshCaAndSiemConfig,
    buildZeroTrustSiemEvidenceReport,
    wrap,
  } = harness;

  // 1. Release metadata, artwork, 38x15 pure 7-bit ASCII Dreizehenmöwe & navigation registries
  assert.equal(ARCTIS_CURRENT_VERSION, '3.24.0');
  assert.equal(ARCTIS_CURRENT_CODENAME, 'Glacia Kalcario');
  const latestRel = ARCTIS_RELEASE_HISTORY_ASC.find((r) => r.version === '3.17.0');
  assert.ok(latestRel);
  assert.equal(latestRel.version, '3.17.0');
  assert.equal(latestRel.animalNameDe, 'Dreizehenmöwe');
  assert.equal(latestRel.isWidescreenHero, true);
  assert.equal(GRAYSCALE_CURRENT_ANIMAL_LINES.length, 15);
  assert.ok(GRAYSCALE_CURRENT_ANIMAL_LINES.every((l) => l.length === 38 && /^[\x20-\x7E]+$/.test(l)));

  for (const cmdId of [
    'mod-github-ota-updater-v3170',
    'mod-rclone-cloud-sync-v3170',
    'mod-kvm-snapshots-cloudinit-v3170',
    'mod-observability-stack-v3170',
    'mod-zero-trust-siem-v3170',
  ]) {
    assert.ok(COMMAND_CATALOG.some((c) => c.id === cmdId), `Missing Command Catalog item ${cmdId}`);
  }
  for (const favId of ['fav-github-ota', 'fav-rclone-cloud', 'fav-kvm-snapshots', 'fav-observability-stack', 'fav-zero-trust-siem']) {
    assert.ok(DASHBOARD_FAVORITE_CATALOG.some((f) => f.id === favId), `Missing Favorite ${favId}`);
  }
  const opsRing = CIRCLE_DOCK_SUBRINGS.find((r) => r.id === 'stack-ops');
  assert.ok(opsRing, 'Missing stack-ops Circle Dock subring');
  for (const dockId of ['ops-github-ota', 'ops-rclone-cloud', 'ops-kvm-snapshots', 'ops-observability-stack', 'ops-zero-trust-siem']) {
    assert.ok(opsRing.items.some((i) => i.id === dockId), `Missing Circle Dock item ${dockId}`);
  }

  // 2. Curated v3.17.0 i18n checks
  assert.equal(
    translateUiString('GitHub-OTA-Updater & Mainline-Release-Zentrale', 'en'),
    'GitHub OTA Updater & Mainline Release Center'
  );
  assert.equal(
    translateUiString('Rclone- & S3-Multi-Cloud-Sync-Studio', 'fr'),
    'Studio de synchronisation multi-cloud Rclone et S3'
  );
  assert.equal(
    translateUiString('FIDO2-Hardware-Keys, OpenSSH-CA & SIEM-Syslog-Studio', 'it'),
    'Chiavi hardware FIDO2, CA OpenSSH e studio SIEM Syslog'
  );

  // 3. GitHub OTA Engine + Modal SSR + Direct Mainline Check inside LiveWebuiUpdaterPanel
  assert.equal(validateGithubRepoSlug('itmkoeln/ArcNAS').valid, true);
  assert.equal(validateGithubRepoSlug('https://evil.test/x').valid, false);
  const otaSnap = buildGithubOtaSnapshot(DEFAULT_GITHUB_OTA_POLICY);
  assert.equal(otaSnap.repo, 'itmkoeln/ArcNAS');
  assert.equal(otaSnap.isoReleaseTag, 'mainline-iso');
  const otaReport = buildGithubOtaEvidenceReport(INITIAL_NAS_STATE.hostname, DEFAULT_GITHUB_OTA_POLICY);
  assert.match(otaReport.text, /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);
  assert.match(otaReport.sha256, /^[a-f0-9]{64}$/);
  const otaHtml = wrap(
    React.createElement(GithubOtaUpdaterModal, {
      open: true,
      onClose: () => {},
      nasState: INITIAL_NAS_STATE,
      connectionMode: 'demo',
      adminToken: null,
    })
  );
  assert.match(otaHtml, /GitHub-OTA-Updater/);
  assert.match(otaHtml, /itmkoeln\/ArcNAS/);

  const updaterHtml = wrap(
    React.createElement(LiveWebuiUpdaterPanel, {
      nasState: INITIAL_NAS_STATE,
      connectionMode: 'demo',
      adminToken: null,
    })
  );
  assert.match(updaterHtml, /GitHub Mainline Update-Check/);
  assert.match(updaterHtml, /itmkoeln\/ArcNAS/);

  // 4. Rclone & S3 Multi-Cloud Sync Engine + Modal SSR
  assert.ok(DEFAULT_RCLONE_CLOUD_JOBS.length >= 2);
  const rclConf = generateRcloneConfAndTimer(DEFAULT_RCLONE_CLOUD_JOBS[0]);
  assert.match(rclConf, /env_auth = true/);
  assert.match(rclConf, /--bwlimit/);
  const rclRpt = buildRcloneCloudEvidenceReport(INITIAL_NAS_STATE.hostname, DEFAULT_RCLONE_CLOUD_JOBS);
  assert.match(rclRpt.text, /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);
  assert.match(rclRpt.sha256, /^[a-f0-9]{64}$/);
  const rclHtml = wrap(
    React.createElement(RcloneCloudSyncModal, {
      open: true,
      onClose: () => {},
      nasState: INITIAL_NAS_STATE,
      connectionMode: 'demo',
      adminToken: null,
    })
  );
  assert.match(rclHtml, /Multi-Cloud-Sync-Studio/);

  // 5. KVM VM Snapshots & Cloud-Init Engine + Modal SSR
  const ciYaml = generateCloudInitUserDataYaml(DEFAULT_CLOUDINIT_TEMPLATE);
  assert.match(ciYaml, /#cloud-config/);
  assert.match(ciYaml, /ssh_pwauth: false/);
  const cloneCmd = buildKvmCloneCommand('arch-prod-01', 'arch-staging-01', 'zfs-thin-clone');
  assert.match(cloneCmd, /zfs clone/);
  const kvmRpt = buildKvmSnapshotsEvidenceReport(INITIAL_NAS_STATE.hostname, DEFAULT_KVM_SNAPSHOTS, DEFAULT_CLOUDINIT_TEMPLATE);
  assert.match(kvmRpt.text, /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);
  assert.match(kvmRpt.sha256, /^[a-f0-9]{64}$/);
  const kvmHtml = wrap(
    React.createElement(KvmSnapshotStudioModal, {
      open: true,
      onClose: () => {},
      nasState: INITIAL_NAS_STATE,
      connectionMode: 'demo',
      adminToken: null,
    })
  );
  assert.match(kvmHtml, /KVM-VM-Snapshot-Manager/);

  // 6. Prometheus, Alertmanager & OpenTelemetry Engine + Modal SSR
  const obsYaml = generatePrometheusAndOtelYaml(DEFAULT_OBSERVABILITY_CONFIG);
  assert.match(obsYaml, /scrape_configs:/);
  assert.match(obsYaml, /receivers:/);
  const obsRpt = buildObservabilityEvidenceReport(INITIAL_NAS_STATE.hostname, DEFAULT_OBSERVABILITY_CONFIG);
  assert.match(obsRpt.text, /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);
  assert.match(obsRpt.sha256, /^[a-f0-9]{64}$/);
  const obsHtml = wrap(
    React.createElement(ObservabilityStackModal, {
      open: true,
      onClose: () => {},
      nasState: INITIAL_NAS_STATE,
      connectionMode: 'demo',
      adminToken: null,
    })
  );
  assert.match(obsHtml, /Observability-Studio/);

  // 7. Zero-Trust FIDO2, OpenSSH CA & SIEM Syslog Engine + Modal SSR
  const ztCfg = generateZeroTrustSshCaAndSiemConfig(DEFAULT_ZERO_TRUST_SIEM);
  assert.match(ztCfg, /TrustedUserCAKeys/);
  assert.match(ztCfg, /rsyslog/);
  const ztRpt = buildZeroTrustSiemEvidenceReport(INITIAL_NAS_STATE.hostname, DEFAULT_FIDO2_KEYS, DEFAULT_ZERO_TRUST_SIEM);
  assert.match(ztRpt.text, /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);
  assert.match(ztRpt.sha256, /^[a-f0-9]{64}$/);
  const ztHtml = wrap(
    React.createElement(ZeroTrustSiemModal, {
      open: true,
      onClose: () => {},
      nasState: INITIAL_NAS_STATE,
      connectionMode: 'demo',
      adminToken: null,
    })
  );
  assert.match(ztHtml, /FIDO2-Hardware-Keys/);
  assert.match(ztHtml, /OpenSSH-CA/);
});

test('UI-52. v3.18.0 Norda Numenio: Daily Focus Deck, Interactive Live Topology Studio, 38x15 ASCII Regenbrachvogel & Daily Mode Declutter', () => {
  const {
    React,
    INITIAL_NAS_STATE,
    ARCTIS_CURRENT_VERSION,
    ARCTIS_CURRENT_CODENAME,
    ARCTIS_RELEASE_HISTORY_ASC,
    COMMAND_CATALOG,
    DASHBOARD_FAVORITE_CATALOG,
    CIRCLE_DOCK_SUBRINGS,
    GRAYSCALE_CURRENT_ANIMAL_LINES,
    translateUiString,
    DashboardView,
    LiveTopologyStudioModal,
    DailyFocusDeckPanel,
    buildLiveTopologyGraph,
    computeTopologyImpact,
    filterTopologyGraph,
    buildLiveTopologyEvidenceReport,
    evaluateDailyFocusTasks,
    buildDailyFocusEvidenceReport,
    wrap,
  } = harness;

  // 1. Release metadata, 16:9 hero flag, 38x15 pure 7-bit ASCII & registries
  assert.equal(ARCTIS_CURRENT_VERSION, '3.24.0');
  assert.equal(ARCTIS_CURRENT_CODENAME, 'Glacia Kalcario');
  const latestRel = ARCTIS_RELEASE_HISTORY_ASC.find((r) => r.version === '3.18.0');
  assert.ok(latestRel, 'Expected v3.18.0 in release history');
  assert.equal(latestRel.version, '3.18.0');
  assert.equal(latestRel.codename, 'Norda Numenio');
  assert.equal(latestRel.animalNameDe, 'Regenbrachvogel');
  assert.equal(latestRel.isWidescreenHero, true);
  assert.equal(GRAYSCALE_CURRENT_ANIMAL_LINES.length, 15);
  assert.ok(GRAYSCALE_CURRENT_ANIMAL_LINES.every((l) => l.length === 38 && /^[\x20-\x7E]+$/.test(l)));

  assert.ok(COMMAND_CATALOG.some((c) => c.id === 'mod-live-topology-v3180'), 'Missing mod-live-topology-v3180');
  assert.ok(DASHBOARD_FAVORITE_CATALOG.some((f) => f.id === 'fav-live-topology'), 'Missing fav-live-topology');
  const opsRing = CIRCLE_DOCK_SUBRINGS.find((r) => r.id === 'stack-ops');
  assert.ok(opsRing?.items.some((i) => i.id === 'ops-live-topology'), 'Missing ops-live-topology in Circle Dock');

  // 2. Curated v3.18.0 i18n checks
  assert.equal(
    translateUiString('Interaktive Live-Topologie — Speicher, Netzwerk & Workloads', 'en'),
    'Interactive Live Topology — Storage, Network & Workloads'
  );
  assert.equal(
    translateUiString('Alltags-Fokus — Geführte Aufgabenkarten', 'fr'),
    'Focus quotidien — Cartes d’action guidées'
  );
  assert.equal(
    translateUiString('Interaktive Live-Topologie', 'it'),
    'Topologia live interattiva'
  );

  // 3. Interactive Live Topology Engine + Impact Analysis + SHA-256 Report + Modal SSR
  const graph = buildLiveTopologyGraph(INITIAL_NAS_STATE);
  assert.ok(graph.nodes.length >= 6);
  assert.ok(graph.edges.length >= 4);
  const poolNode = graph.nodes.find((n) => n.layer === 'storage');
  assert.ok(poolNode, 'Expected at least one storage pool node');
  const impact = computeTopologyImpact(graph, poolNode.id);
  assert.equal(impact.selectedNodeId, poolNode.id);
  assert.ok(impact.impactedNodeIds.includes(poolNode.id));
  const filtered = filterTopologyGraph(graph, 'storage', '');
  assert.ok(filtered.nodes.every((n) => n.layer === 'storage'));

  const topoReport = buildLiveTopologyEvidenceReport(INITIAL_NAS_STATE.hostname, graph, impact);
  assert.match(topoReport.text, /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);
  assert.match(topoReport.sha256, /^[a-f0-9]{64}$/);

  const topoHtml = wrap(
    React.createElement(LiveTopologyStudioModal, {
      open: true,
      onClose: () => {},
      nasState: INITIAL_NAS_STATE,
      connectionMode: 'demo',
      adminToken: null,
      onNavigate: () => {},
    })
  );
  assert.match(topoHtml, /Interaktive Live-Topologie/);
  assert.match(topoHtml, /Speicher-Pools/);
  assert.match(topoHtml, /Auswirkungskette/);

  // 4. Daily Focus Deck Engine + SHA-256 Report + Standalone Panel & Dashboard Daily-Mode SSR
  const tasks = evaluateDailyFocusTasks(INITIAL_NAS_STATE, ['storage-health']);
  assert.equal(tasks.length, 6);
  assert.equal(tasks.find((t) => t.id === 'storage-health')?.completed, true);
  const dailyReport = buildDailyFocusEvidenceReport(INITIAL_NAS_STATE.hostname, tasks);
  assert.match(dailyReport.text, /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);
  assert.match(dailyReport.sha256, /^[a-f0-9]{64}$/);

  const deckHtml = wrap(
    React.createElement(DailyFocusDeckPanel, {
      nasState: INITIAL_NAS_STATE,
      connectionMode: 'demo',
      adminToken: null,
      showAllExpertWidgets: false,
      onToggleShowAllExpertWidgets: () => {},
      onNavigate: () => {},
    }),
    'daily'
  );
  assert.match(deckHtml, /Alltags-Fokus/);
  assert.match(deckHtml, /Experten-Widgets zeigen/);

  const dailyDashHtml = wrap(
    React.createElement(DashboardView, {
      state: INITIAL_NAS_STATE,
      onNavigate: () => {},
      connectionMode: 'demo',
      adminToken: null,
    }),
    'daily'
  );
  assert.match(dailyDashHtml, /Alltags-Fokus/);
  assert.match(dailyDashHtml, /Interaktive Live-Topologie/);
});

test('UI-53. v3.19.0 Arktika Limozo: Snapshot-Diff, Maintenance Autopilot, Energy/PV, WireGuard-Mesh Fleet, 38x15 ASCII Pfuhlschnepfe & Focus/Topology Embedding', () => {
  const {
    React,
    INITIAL_NAS_STATE,
    ARCTIS_CURRENT_VERSION,
    ARCTIS_CURRENT_CODENAME,
    ARCTIS_RELEASE_HISTORY_ASC,
    COMMAND_CATALOG,
    DASHBOARD_FAVORITE_CATALOG,
    CIRCLE_DOCK_SUBRINGS,
    GRAYSCALE_CURRENT_ANIMAL_LINES,
    translateUiString,
    DailyFocusDeckPanel,
    LiveTopologyStudioModal,
    SnapshotDiffSearchModal,
    MaintenanceAutopilotModal,
    EnergyPvAutopilotModal,
    FleetMeshRolloutModal,
    DEFAULT_SNAPSHOT_PAIRS,
    computeSnapshotDiff,
    filterSnapshotDiffEntries,
    buildSnapshotRestoreCommand,
    buildSnapshotDiffEvidenceReport,
    DEFAULT_AUTOPILOT_POLICY,
    isInsideQuietHours,
    buildAutopilotTimeline,
    generateAutopilotSystemdBundle,
    buildMaintenanceAutopilotEvidenceReport,
    DEFAULT_ENERGY_PV_POLICY,
    evaluateEnergyPvSavings,
    generateEnergySpindownScript,
    buildEnergyPvEvidenceReport,
    DEFAULT_FLEET_MESH_PEERS,
    evaluateFleetMeshHealth,
    generateFleetMeshRolloutScript,
    buildFleetMeshEvidenceReport,
    wrap,
  } = harness;

  // 1. Release metadata, 16:9 hero flag, 38x15 pure 7-bit ASCII Pfuhlschnepfe & registries
  assert.equal(ARCTIS_CURRENT_VERSION, '3.24.0');
  assert.equal(ARCTIS_CURRENT_CODENAME, 'Glacia Kalcario');
  const rel = ARCTIS_RELEASE_HISTORY_ASC.find((r) => r.version === '3.19.0');
  assert.ok(rel);
  assert.equal(rel.version, '3.19.0');
  assert.equal(rel.codename, 'Arktika Limozo');
  assert.equal(rel.animalNameDe, 'Pfuhlschnepfe');
  assert.equal(rel.isWidescreenHero, true);
  assert.equal(GRAYSCALE_CURRENT_ANIMAL_LINES.length, 15);
  assert.ok(GRAYSCALE_CURRENT_ANIMAL_LINES.every((l) => l.length === 38 && /^[\x20-\x7E]+$/.test(l)));

  for (const id of [
    'mod-snapshot-diff-v3190',
    'mod-maintenance-autopilot-v3190',
    'mod-energy-pv-v3190',
    'mod-fleet-mesh-v3190',
  ]) {
    assert.ok(COMMAND_CATALOG.some((c) => c.id === id), `Missing command ${id}`);
  }
  for (const id of ['fav-snapshot-diff', 'fav-maintenance-autopilot', 'fav-energy-pv', 'fav-fleet-mesh']) {
    assert.ok(DASHBOARD_FAVORITE_CATALOG.some((f) => f.id === id), `Missing favorite ${id}`);
  }
  const opsRing = CIRCLE_DOCK_SUBRINGS.find((r) => r.id === 'stack-ops');
  for (const id of ['ops-snapshot-diff', 'ops-maintenance-autopilot', 'ops-energy-pv', 'ops-fleet-mesh']) {
    assert.ok(opsRing?.items.some((i) => i.id === id), `Missing Circle Dock item ${id}`);
  }

  // 2. Curated v3.19.0 i18n checks
  assert.equal(
    translateUiString('Speicher-Intelligenz & Snapshot-Diff-Dateisuche', 'en'),
    'Storage Intelligence & Snapshot-Diff File Search'
  );
  assert.equal(
    translateUiString('Wartungs- & Selbstheilungs-Autopilot mit Ruhezeiten', 'fr'),
    'Autopilote de maintenance et d’auto-guérison avec heures calmes'
  );
  assert.equal(
    translateUiString('Energie-, HDD-Spindown- & PV-Laststeuerung', 'it'),
    'Energia, spindown HDD e controllo carichi FV solare'
  );
  assert.equal(
    translateUiString('Multi-NAS WireGuard-Mesh & Zentrales Flotten-Update', 'en'),
    'Multi-NAS WireGuard Mesh & Central Fleet Update'
  );

  // 3. Snapshot-Diff Engine + SHA-256 Report + Modal SSR
  const pair = DEFAULT_SNAPSHOT_PAIRS[0];
  const entries = computeSnapshotDiff(pair);
  assert.ok(entries.length >= 4);
  const deletedOnly = filterSnapshotDiffEntries(entries, 'deleted', '');
  assert.ok(deletedOnly.length >= 1 && deletedOnly.every((e) => e.delta === 'deleted'));
  const restoreCmd = buildSnapshotRestoreCommand(deletedOnly[0], '/tank/restored');
  assert.match(restoreCmd, /\/tank\/restored/);
  const diffReport = buildSnapshotDiffEvidenceReport(INITIAL_NAS_STATE.hostname, pair, entries);
  assert.match(diffReport.text, /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);
  assert.match(diffReport.sha256, /^[a-f0-9]{64}$/);

  const diffHtml = wrap(
    React.createElement(SnapshotDiffSearchModal, {
      open: true,
      onClose: () => {},
      nasState: INITIAL_NAS_STATE,
      connectionMode: 'demo',
      adminToken: null,
    })
  );
  assert.match(diffHtml, /Speicher-Intelligenz &amp; Snapshot-Diff-Dateisuche/);

  // 4. Maintenance & Self-Healing Autopilot Engine + SHA-256 Report + Modal SSR
  assert.equal(isInsideQuietHours(DEFAULT_AUTOPILOT_POLICY, '23:30'), true);
  assert.equal(isInsideQuietHours(DEFAULT_AUTOPILOT_POLICY, '14:00'), false);
  const timeline = buildAutopilotTimeline(DEFAULT_AUTOPILOT_POLICY, '14:00');
  assert.ok(timeline.length >= 3);
  assert.match(generateAutopilotSystemdBundle(DEFAULT_AUTOPILOT_POLICY), /\[Timer\]/);
  const maintReport = buildMaintenanceAutopilotEvidenceReport(INITIAL_NAS_STATE.hostname, DEFAULT_AUTOPILOT_POLICY, timeline);
  assert.match(maintReport.text, /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);
  assert.match(maintReport.sha256, /^[a-f0-9]{64}$/);

  const maintHtml = wrap(
    React.createElement(MaintenanceAutopilotModal, {
      open: true,
      onClose: () => {},
      nasState: INITIAL_NAS_STATE,
      connectionMode: 'demo',
      adminToken: null,
    })
  );
  assert.match(maintHtml, /Wartungs- &amp; Selbstheilungs-Autopilot mit Ruhezeiten/);

  // 5. Energy, HDD Spindown & Solar PV Engine + SHA-256 Report + Modal SSR
  const savings = evaluateEnergyPvSavings(DEFAULT_ENERGY_PV_POLICY, 4);
  assert.ok(savings.annualSavedKwh > 0);
  assert.ok(savings.annualSavedEur > 0);
  assert.match(generateEnergySpindownScript(DEFAULT_ENERGY_PV_POLICY), /hdparm/);
  const energyReport = buildEnergyPvEvidenceReport(INITIAL_NAS_STATE.hostname, DEFAULT_ENERGY_PV_POLICY, savings);
  assert.match(energyReport.text, /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);
  assert.match(energyReport.sha256, /^[a-f0-9]{64}$/);

  const energyHtml = wrap(
    React.createElement(EnergyPvAutopilotModal, {
      open: true,
      onClose: () => {},
      nasState: INITIAL_NAS_STATE,
      connectionMode: 'demo',
      adminToken: null,
    })
  );
  assert.match(energyHtml, /Energie-, HDD-Spindown- &amp; PV-Laststeuerung/);

  // 6. Multi-NAS WireGuard-Mesh & Fleet Update Engine + SHA-256 Report + Modal SSR
  const meshHealth = evaluateFleetMeshHealth(DEFAULT_FLEET_MESH_PEERS);
  assert.ok(meshHealth.totalPeers >= 2);
  assert.match(generateFleetMeshRolloutScript(DEFAULT_FLEET_MESH_PEERS, 'mainline', 'canary'), /itmkoeln\/ArcNAS/);
  const meshReport = buildFleetMeshEvidenceReport(INITIAL_NAS_STATE.hostname, DEFAULT_FLEET_MESH_PEERS, 'mainline', 'canary');
  assert.match(meshReport.text, /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);
  assert.match(meshReport.sha256, /^[a-f0-9]{64}$/);

  const meshHtml = wrap(
    React.createElement(FleetMeshRolloutModal, {
      open: true,
      onClose: () => {},
      nasState: INITIAL_NAS_STATE,
      connectionMode: 'demo',
      adminToken: null,
    })
  );
  assert.match(meshHtml, /Multi-NAS WireGuard-Mesh &amp; Zentrales Flotten-Update/);

  // 7. Verify Direct Embedding inside DailyFocusDeckPanel & LiveTopologyStudioModal + Lazy-Loading in Layout.tsx
  const focusHtml = wrap(
    React.createElement(DailyFocusDeckPanel, {
      nasState: INITIAL_NAS_STATE,
      connectionMode: 'demo',
      adminToken: null,
      showAllExpertWidgets: false,
      onToggleShowAllExpertWidgets: () => {},
      onNavigate: () => {},
    }),
    'daily'
  );
  assert.match(focusHtml, /Snapshot-Diff &amp; Dateisuche/);
  assert.match(focusHtml, /Wartungs-Autopilot/);
  assert.match(focusHtml, /Energie, Spindown &amp; PV/);
  assert.match(focusHtml, /WireGuard-Mesh Flotte/);

  const topoEmbedHtml = wrap(
    React.createElement(LiveTopologyStudioModal, {
      open: true,
      onClose: () => {},
      nasState: INITIAL_NAS_STATE,
      connectionMode: 'demo',
      adminToken: null,
      onNavigate: () => {},
    })
  );
  assert.match(topoEmbedHtml, /Snapshot-Diff/);
  assert.match(topoEmbedHtml, /Wartungs-Autopilot/);
  assert.match(topoEmbedHtml, /Energie, Spindown &amp; PV/);
  assert.match(topoEmbedHtml, /WireGuard-Mesh/);

  const layoutSrc = fs.readFileSync(path.join(ROOT, 'src/components/Layout.tsx'), 'utf8');
  assert.match(layoutSrc, /lazy\(/);
  assert.match(layoutSrc, /SnapshotDiffSearchModal/);
  assert.match(layoutSrc, /FleetMeshRolloutModal/);
});

test('UI-54. v3.20.0 Norda Podicepo: NVMe/PCIe/ZFS-ARC, Local Fulltext Search, Family Quotas, Global Activity Timeline, Mobile Quick Ops, 38x15 ASCII Ohrentaucher & Focus/Topology Embedding', () => {
  const {
    React,
    INITIAL_NAS_STATE,
    ARCTIS_CURRENT_VERSION,
    ARCTIS_CURRENT_CODENAME,
    ARCTIS_RELEASE_HISTORY_ASC,
    COMMAND_CATALOG,
    DASHBOARD_FAVORITE_CATALOG,
    CIRCLE_DOCK_SUBRINGS,
    GRAYSCALE_CURRENT_ANIMAL_LINES,
    translateUiString,
    DailyFocusDeckPanel,
    LiveTopologyStudioModal,
    MobileEmergencyView,
    HwNvmeZfsDiagnosticsModal,
    LocalFulltextSearchModal,
    FamilyQuotaSharesModal,
    GlobalActivityTimelineModal,
    DEFAULT_NVME_DEVICES,
    DEFAULT_ZFS_ARC_TUNING,
    evaluateNvmePcieAudit,
    generateZfsModprobeConfig,
    buildHwNvmeZfsEvidenceReport,
    DEFAULT_LOCAL_SEARCH_SCOPES,
    SEED_LOCAL_SEARCH_INDEX,
    filterLocalSearchDocuments,
    buildLocalSearchIndexScript,
    buildLocalSearchEvidenceReport,
    DEFAULT_FAMILY_QUOTA_MEMBERS,
    evaluateFamilyQuotas,
    generateQuotaEnforcementScript,
    buildFamilyQuotasEvidenceReport,
    buildInitialActivityTimeline,
    filterActivityTimeline,
    buildActivityTimelineEvidenceReport,
    validateWolMacAddress,
    evaluateMobileQuickReadiness,
    buildMobileQuickOpsEvidenceReport,
    wrap,
  } = harness;

  // 1. Release metadata, 16:9 hero flag, 38x15 pure 7-bit ASCII Ohrentaucher & registries
  assert.equal(ARCTIS_CURRENT_VERSION, '3.24.0');
  assert.equal(ARCTIS_CURRENT_CODENAME, 'Glacia Kalcario');
  const rel = ARCTIS_RELEASE_HISTORY_ASC.find((r) => r.version === '3.20.0');
  assert.ok(rel);
  assert.equal(rel.version, '3.20.0');
  assert.equal(rel.codename, 'Norda Podicepo');
  assert.equal(rel.animalNameDe, 'Ohrentaucher');
  assert.equal(rel.isWidescreenHero, true);
  assert.equal(GRAYSCALE_CURRENT_ANIMAL_LINES.length, 15);
  assert.ok(GRAYSCALE_CURRENT_ANIMAL_LINES.every((l) => l.length === 38 && /^[\x20-\x7E]+$/.test(l)));

  for (const id of [
    'mod-hw-nvme-zfs-v3200',
    'mod-local-search-v3200',
    'mod-family-quotas-v3200',
    'mod-activity-timeline-v3200',
  ]) {
    assert.ok(COMMAND_CATALOG.some((c) => c.id === id), `Missing command ${id}`);
  }
  for (const id of ['fav-hw-nvme-zfs', 'fav-local-search', 'fav-family-quotas', 'fav-activity-timeline']) {
    assert.ok(DASHBOARD_FAVORITE_CATALOG.some((f) => f.id === id), `Missing favorite ${id}`);
  }
  const opsRing = CIRCLE_DOCK_SUBRINGS.find((r) => r.id === 'stack-ops');
  for (const id of ['ops-hw-nvme-zfs', 'ops-local-search', 'ops-family-quotas', 'ops-activity-timeline']) {
    assert.ok(opsRing?.items.some((i) => i.id === id), `Missing Circle Dock item ${id}`);
  }

  // 2. Curated v3.20.0 i18n checks
  assert.equal(
    translateUiString('NVMe-SMART-, PCIe-Lane- & ZFS-ARC-Tiefendiagnose', 'en'),
    'NVMe SMART, PCIe Lane & ZFS ARC Deep Diagnostics'
  );
  assert.equal(
    translateUiString('Lokale Volltextsuche für Fotos, PDFs & Freigaben', 'fr'),
    'Recherche plein texte locale pour photos, PDF et partages'
  );
  assert.equal(
    translateUiString('Familien- & Team-Freigaben mit Speicher-Kontingenten', 'it'),
    'Condivisioni famiglia e team con quote di archiviazione'
  );
  assert.equal(
    translateUiString('Globaler Live-Aktivitäts- & Audit-Zeitstrahl', 'en'),
    'Global Live Activity & Audit Timeline'
  );

  // 3. NVMe SMART, PCIe Lane & ZFS-ARC Engine + SHA-256 Report + Modal SSR
  const nvmeAudit = evaluateNvmePcieAudit(DEFAULT_NVME_DEVICES);
  assert.ok(nvmeAudit.totalNvme >= 2);
  assert.match(generateZfsModprobeConfig(DEFAULT_ZFS_ARC_TUNING), /zfs_arc_max=/);
  const hwReport = buildHwNvmeZfsEvidenceReport(
    INITIAL_NAS_STATE.hostname,
    DEFAULT_NVME_DEVICES,
    DEFAULT_ZFS_ARC_TUNING,
    96.4
  );
  assert.match(hwReport.text, /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);
  assert.match(hwReport.sha256, /^[a-f0-9]{64}$/);
  const hwHtml = wrap(
    React.createElement(HwNvmeZfsDiagnosticsModal, {
      open: true,
      onClose: () => {},
      nasState: INITIAL_NAS_STATE,
      connectionMode: 'demo',
      adminToken: null,
    })
  );
  assert.match(hwHtml, /NVMe-SMART-, PCIe-Lane- &amp; ZFS-ARC-Tiefendiagnose/);

  // 4. Local Fulltext Search Engine + SHA-256 Report + Modal SSR
  const pdfHits = filterLocalSearchDocuments(SEED_LOCAL_SEARCH_INDEX, 'pdf', '');
  assert.ok(pdfHits.length >= 1 && pdfHits.every((d) => d.kind === 'pdf'));
  assert.match(buildLocalSearchIndexScript(DEFAULT_LOCAL_SEARCH_SCOPES), /arctis-local-indexer/);
  const searchReport = buildLocalSearchEvidenceReport(
    INITIAL_NAS_STATE.hostname,
    DEFAULT_LOCAL_SEARCH_SCOPES,
    SEED_LOCAL_SEARCH_INDEX.length,
    SEED_LOCAL_SEARCH_INDEX
  );
  assert.match(searchReport.text, /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);
  assert.match(searchReport.sha256, /^[a-f0-9]{64}$/);
  const searchHtml = wrap(
    React.createElement(LocalFulltextSearchModal, {
      open: true,
      onClose: () => {},
      nasState: INITIAL_NAS_STATE,
      connectionMode: 'demo',
      adminToken: null,
    })
  );
  assert.match(searchHtml, /Lokale Volltextsuche/);

  // 5. Family & Team Quotas Engine + SHA-256 Report + Modal SSR
  const quotaSummary = evaluateFamilyQuotas(DEFAULT_FAMILY_QUOTA_MEMBERS);
  assert.ok(quotaSummary.totalAllocatedGb > 0);
  assert.match(generateQuotaEnforcementScript(DEFAULT_FAMILY_QUOTA_MEMBERS), /zfs set refquota=/);
  const quotaReport = buildFamilyQuotasEvidenceReport(
    INITIAL_NAS_STATE.hostname,
    DEFAULT_FAMILY_QUOTA_MEMBERS
  );
  assert.match(quotaReport.text, /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);
  assert.match(quotaReport.sha256, /^[a-f0-9]{64}$/);
  const quotaHtml = wrap(
    React.createElement(FamilyQuotaSharesModal, {
      open: true,
      onClose: () => {},
      nasState: INITIAL_NAS_STATE,
      connectionMode: 'demo',
      adminToken: null,
    })
  );
  assert.match(quotaHtml, /Familien- &amp; Team-Freigaben mit Speicher-Kontingenten/);

  // 6. Global Activity & Audit Timeline Engine + SHA-256 Report + Modal SSR
  const initialEvents = buildInitialActivityTimeline(INITIAL_NAS_STATE);
  assert.ok(initialEvents.length >= 4);
  const filteredEvents = filterActivityTimeline(initialEvents, 'all', 'all', '');
  assert.equal(filteredEvents.length, initialEvents.length);
  const tlReport = buildActivityTimelineEvidenceReport(INITIAL_NAS_STATE.hostname, initialEvents, 90);
  assert.match(tlReport.text, /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);
  assert.match(tlReport.sha256, /^[a-f0-9]{64}$/);
  const tlHtml = wrap(
    React.createElement(GlobalActivityTimelineModal, {
      open: true,
      onClose: () => {},
      nasState: INITIAL_NAS_STATE,
      connectionMode: 'demo',
      adminToken: null,
    })
  );
  assert.match(tlHtml, /Globaler Live-Aktivitäts- &amp; Audit-Zeitstrahl/);

  // 7. Mobile Quick Ops Engine + Upgraded MobileEmergencyView SSR
  assert.equal(validateWolMacAddress('AA:BB:CC:DD:EE:FF'), true);
  assert.equal(validateWolMacAddress('invalid-mac'), false);
  const readiness = evaluateMobileQuickReadiness(INITIAL_NAS_STATE, false, false);
  const mobReport = buildMobileQuickOpsEvidenceReport(INITIAL_NAS_STATE.hostname, readiness);
  assert.match(mobReport.text, /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);
  assert.match(mobReport.sha256, /^[a-f0-9]{64}$/);
  const mobHtml = wrap(
    React.createElement(MobileEmergencyView, {
      state: INITIAL_NAS_STATE,
      connectionMode: 'demo',
      adminToken: null,
      onNotify: () => {},
    })
  );
  assert.match(mobHtml, /Mobile Schnellsteuerung &amp; Notfall-Isolierung/);
  assert.match(mobHtml, /SMB-Panik-Isolierung/);

  // 8. Verify Direct Embedding inside DailyFocusDeckPanel & LiveTopologyStudioModal + Lazy-Loading in Layout.tsx
  const focusHtml = wrap(
    React.createElement(DailyFocusDeckPanel, {
      nasState: INITIAL_NAS_STATE,
      connectionMode: 'demo',
      adminToken: null,
      showAllExpertWidgets: false,
      onToggleShowAllExpertWidgets: () => {},
      onNavigate: () => {},
    }),
    'daily'
  );
  assert.match(focusHtml, /NVMe, PCIe &amp; ZFS-ARC/);
  assert.match(focusHtml, /Lokale Volltextsuche/);
  assert.match(focusHtml, /Familien- &amp; Team-Kontingente/);
  assert.match(focusHtml, /Live-Aktivitäts-Zeitstrahl/);

  const topoEmbedHtml = wrap(
    React.createElement(LiveTopologyStudioModal, {
      open: true,
      onClose: () => {},
      nasState: INITIAL_NAS_STATE,
      connectionMode: 'demo',
      adminToken: null,
      onNavigate: () => {},
    })
  );
  assert.match(topoEmbedHtml, /NVMe, PCIe &amp; ZFS-ARC/);
  assert.match(topoEmbedHtml, /Lokale Volltextsuche/);
  assert.match(topoEmbedHtml, /Familien-Kontingente/);
  assert.match(topoEmbedHtml, /Live-Zeitstrahl/);

  const layoutSrc = fs.readFileSync(path.join(ROOT, 'src/components/Layout.tsx'), 'utf8');
  assert.match(layoutSrc, /HwNvmeZfsDiagnosticsModal/);
  assert.match(layoutSrc, /LocalFulltextSearchModal/);
  assert.match(layoutSrc, /FamilyQuotaSharesModal/);
  assert.match(layoutSrc, /GlobalActivityTimelineModal/);
});

test('UI-55. v3.21.0 Glacia Sterkorario: Capacity/RAID Planner, GPU Passthrough, Compose/Auto-TLS, Dual-NAS Failover, Webhook Router, 38x15 ASCII Falkenraubmöwe & Focus/Topology/Dock Embedding', () => {
  const {
    React,
    INITIAL_NAS_STATE,
    ARCTIS_CURRENT_VERSION,
    ARCTIS_CURRENT_CODENAME,
    ARCTIS_RELEASE_HISTORY_ASC,
    COMMAND_CATALOG,
    DASHBOARD_FAVORITE_CATALOG,
    CIRCLE_DOCK_SUBRINGS,
    GRAYSCALE_CURRENT_ANIMAL_LINES,
    translateUiString,
    DailyFocusDeckPanel,
    LiveTopologyStudioModal,
    CapacityRaidPlannerModal,
    GpuPassthroughStudioModal,
    ComposeProxyTlsModal,
    DualNasFailoverModal,
    WebhookNotifyRouterModal,
    DEFAULT_CAPACITY_RAID_PLAN,
    evaluateCapacityRaidPlan,
    generateRaidExpansionScript,
    buildCapacityPlannerEvidenceReport,
    DEFAULT_GPU_DEVICES,
    evaluateGpuPassthrough,
    generateGpuRuntimeSnippet,
    buildGpuPassthroughEvidenceReport,
    DEFAULT_COMPOSE_PROXY_ROUTES,
    isValidProxyDomain,
    generateReverseProxyConfig,
    buildComposeProxyEvidenceReport,
    DEFAULT_DUAL_NAS_FAILOVER,
    evaluateFailoverReadiness,
    generateKeepalivedQuorumConfig,
    buildDualNasFailoverEvidenceReport,
    DEFAULT_NOTIFY_CHANNELS,
    validateExternalWebhookUrl,
    matchChannelsForEvent,
    buildWebhookRouterEvidenceReport,
    wrap,
  } = harness;

  // 1. Release metadata, 16:9 hero flag, 38x15 pure 7-bit ASCII Falkenraubmöwe & registries
  assert.equal(ARCTIS_CURRENT_VERSION, '3.24.0');
  assert.equal(ARCTIS_CURRENT_CODENAME, 'Glacia Kalcario');
  const rel = ARCTIS_RELEASE_HISTORY_ASC.find((r) => r.version === '3.21.0');
  assert.ok(rel);
  assert.equal(rel.version, '3.21.0');
  assert.equal(rel.codename, 'Glacia Sterkorario');
  assert.equal(rel.animalNameDe, 'Falkenraubmöwe');
  assert.equal(rel.isWidescreenHero, true);
  assert.equal(GRAYSCALE_CURRENT_ANIMAL_LINES.length, 15);
  assert.ok(GRAYSCALE_CURRENT_ANIMAL_LINES.every((l) => l.length === 38 && /^[\x20-\x7E]+$/.test(l)));

  for (const id of [
    'mod-capacity-raid-planner-v3210',
    'mod-gpu-passthrough-v3210',
    'mod-compose-proxy-tls-v3210',
    'mod-dual-nas-failover-v3210',
    'mod-webhook-router-v3210',
  ]) {
    assert.ok(COMMAND_CATALOG.some((c) => c.id === id), `Missing command ${id}`);
  }
  for (const id of [
    'fav-capacity-raid-planner',
    'fav-gpu-passthrough',
    'fav-compose-proxy-tls',
    'fav-dual-nas-failover',
    'fav-webhook-router',
  ]) {
    assert.ok(DASHBOARD_FAVORITE_CATALOG.some((f) => f.id === id), `Missing favorite ${id}`);
  }
  const opsRing = CIRCLE_DOCK_SUBRINGS.find((r) => r.id === 'stack-ops');
  for (const id of [
    'ops-capacity-raid-planner',
    'ops-gpu-passthrough',
    'ops-compose-proxy-tls',
    'ops-dual-nas-failover',
    'ops-webhook-router',
  ]) {
    assert.ok(opsRing?.items.some((i) => i.id === id), `Missing Circle Dock item ${id}`);
  }

  // 2. Curated v3.21.0 i18n checks
  assert.equal(
    translateUiString('Speicher-Kapazitäts-, Kosten- & RAID-Ausbau-Planer', 'en'),
    'Storage Capacity, Cost & RAID Expansion Planner'
  );
  assert.equal(
    translateUiString('GPU-Transcoding- & Hardware-Passthrough-Studio', 'fr'),
    'Studio transcodage GPU et passthrough matériel'
  );
  assert.equal(
    translateUiString('Docker-Compose- & Reverse-Proxy-Studio mit Auto-TLS', 'it'),
    'Studio Docker Compose e reverse proxy con Auto-TLS'
  );
  assert.equal(
    translateUiString('Dual-NAS-Failover, Cluster-Quorum & DR-Übungs-Studio', 'en'),
    'Dual-NAS Failover, Cluster Quorum & DR Drill Studio'
  );
  assert.equal(
    translateUiString('Benachrichtigungs- & Webhook-Router', 'fr'),
    'Routeur de notifications et webhooks'
  );

  // 3. Capacity, Cost & RAID Expansion Planner Engine + SHA-256 Report + Modal SSR
  const capEval = evaluateCapacityRaidPlan(DEFAULT_CAPACITY_RAID_PLAN);
  assert.ok(capEval.usableTb > 0 && capEval.tco3YearEur > 0);
  assert.match(generateRaidExpansionScript(DEFAULT_CAPACITY_RAID_PLAN), /zpool/);
  const capReport = buildCapacityPlannerEvidenceReport(INITIAL_NAS_STATE.hostname, DEFAULT_CAPACITY_RAID_PLAN, capEval);
  assert.match(capReport.text, /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);
  assert.match(capReport.sha256, /^[a-f0-9]{64}$/);
  const capHtml = wrap(
    React.createElement(CapacityRaidPlannerModal, {
      open: true,
      onClose: () => {},
      nasState: INITIAL_NAS_STATE,
      connectionMode: 'demo',
      adminToken: null,
    })
  );
  assert.match(capHtml, /Speicher-Kapazitäts-, Kosten- &amp; RAID-Ausbau-Planer/);

  // 4. GPU Transcoding & Passthrough Studio Engine + SHA-256 Report + Modal SSR
  const gpuEval = evaluateGpuPassthrough(DEFAULT_GPU_DEVICES);
  assert.ok(gpuEval.totalGpus >= 2 && gpuEval.totalMaxStreams > 0);
  assert.match(generateGpuRuntimeSnippet(DEFAULT_GPU_DEVICES), /renderD128|vfio-pci|nvidia/);
  const gpuReport = buildGpuPassthroughEvidenceReport(INITIAL_NAS_STATE.hostname, DEFAULT_GPU_DEVICES);
  assert.match(gpuReport.text, /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);
  assert.match(gpuReport.sha256, /^[a-f0-9]{64}$/);
  const gpuHtml = wrap(
    React.createElement(GpuPassthroughStudioModal, {
      open: true,
      onClose: () => {},
      nasState: INITIAL_NAS_STATE,
      connectionMode: 'demo',
      adminToken: null,
    })
  );
  assert.match(gpuHtml, /GPU-Transcoding- &amp; Hardware-Passthrough-Studio/);

  // 5. Docker-Compose & Reverse-Proxy Auto-TLS Studio Engine + SHA-256 Report + Modal SSR
  assert.equal(isValidProxyDomain('fotos.nas.home.arpa'), true);
  assert.equal(isValidProxyDomain('bad domain'), false);
  assert.match(generateReverseProxyConfig('caddy', DEFAULT_COMPOSE_PROXY_ROUTES), /reverse_proxy/);
  const prxReport = buildComposeProxyEvidenceReport(INITIAL_NAS_STATE.hostname, 'caddy', DEFAULT_COMPOSE_PROXY_ROUTES);
  assert.match(prxReport.text, /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);
  assert.match(prxReport.sha256, /^[a-f0-9]{64}$/);
  const prxHtml = wrap(
    React.createElement(ComposeProxyTlsModal, {
      open: true,
      onClose: () => {},
      nasState: INITIAL_NAS_STATE,
      connectionMode: 'demo',
      adminToken: null,
    })
  );
  assert.match(prxHtml, /Docker-Compose- &amp; Reverse-Proxy-Studio mit Auto-TLS/);

  // 6. Dual-NAS Failover, Cluster Quorum & DR Drill Engine + SHA-256 Report + Modal SSR
  const haEval = evaluateFailoverReadiness(DEFAULT_DUAL_NAS_FAILOVER);
  assert.ok(haEval.quorumVotesTotal >= 3 && haEval.splitBrainProtected);
  assert.match(generateKeepalivedQuorumConfig(INITIAL_NAS_STATE.hostname, DEFAULT_DUAL_NAS_FAILOVER), /vrrp_instance/);
  const haReport = buildDualNasFailoverEvidenceReport(INITIAL_NAS_STATE.hostname, DEFAULT_DUAL_NAS_FAILOVER);
  assert.match(haReport.text, /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);
  assert.match(haReport.sha256, /^[a-f0-9]{64}$/);
  const haHtml = wrap(
    React.createElement(DualNasFailoverModal, {
      open: true,
      onClose: () => {},
      nasState: INITIAL_NAS_STATE,
      connectionMode: 'demo',
      adminToken: null,
    })
  );
  assert.match(haHtml, /Dual-NAS-Failover, Cluster-Quorum &amp; DR-Übungs-Studio/);

  // 7. Notification & Webhook Router Engine + SHA-256 Report + Modal SSR
  assert.equal(validateExternalWebhookUrl('https://ntfy.sh/arctis-alerts'), true);
  assert.equal(validateExternalWebhookUrl('http://169.254.169.254/latest/meta-data'), false);
  const matched = matchChannelsForEvent(DEFAULT_NOTIFY_CHANNELS, 'security', 'critical', false);
  assert.ok(matched.length >= 1);
  const whReport = buildWebhookRouterEvidenceReport(INITIAL_NAS_STATE.hostname, DEFAULT_NOTIFY_CHANNELS);
  assert.match(whReport.text, /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);
  assert.match(whReport.sha256, /^[a-f0-9]{64}$/);
  const whHtml = wrap(
    React.createElement(WebhookNotifyRouterModal, {
      open: true,
      onClose: () => {},
      nasState: INITIAL_NAS_STATE,
      connectionMode: 'demo',
      adminToken: null,
    })
  );
  assert.match(whHtml, /Benachrichtigungs- &amp; Webhook-Router/);

  // 8. Verify Direct Embedding inside DailyFocusDeckPanel & LiveTopologyStudioModal + Lazy-Loading in Layout.tsx
  const focusHtml = wrap(
    React.createElement(DailyFocusDeckPanel, {
      nasState: INITIAL_NAS_STATE,
      connectionMode: 'demo',
      adminToken: null,
      showAllExpertWidgets: false,
      onToggleShowAllExpertWidgets: () => {},
      onNavigate: () => {},
    }),
    'daily'
  );
  assert.match(focusHtml, /Kapazitäts- &amp; RAID-Planer/);
  assert.match(focusHtml, /GPU &amp; Passthrough/);
  assert.match(focusHtml, /Compose &amp; Auto-TLS/);
  assert.match(focusHtml, /Dual-NAS Failover/);
  assert.match(focusHtml, /Webhook- &amp; Alarm-Router/);

  const topoEmbedHtml = wrap(
    React.createElement(LiveTopologyStudioModal, {
      open: true,
      onClose: () => {},
      nasState: INITIAL_NAS_STATE,
      connectionMode: 'demo',
      adminToken: null,
      onNavigate: () => {},
    })
  );
  assert.match(topoEmbedHtml, /Kapazitäts- &amp; RAID-Planer/);
  assert.match(topoEmbedHtml, /GPU &amp; Passthrough/);
  assert.match(topoEmbedHtml, /Compose &amp; Auto-TLS/);
  assert.match(topoEmbedHtml, /Dual-NAS Failover/);
  assert.match(topoEmbedHtml, /Webhook-Router/);

  const layoutSrc = fs.readFileSync(path.join(ROOT, 'src/components/Layout.tsx'), 'utf8');
  assert.match(layoutSrc, /CapacityRaidPlannerModal/);
  assert.match(layoutSrc, /GpuPassthroughStudioModal/);
  assert.match(layoutSrc, /ComposeProxyTlsModal/);
  assert.match(layoutSrc, /DualNasFailoverModal/);
  assert.match(layoutSrc, /WebhookNotifyRouterModal/);
});

test('UI-56. v3.22.0 Polusa Enanto: Security Hardening, 3-2-1 Air-Gap Vault, Disk/Migration, Live Perf, Local Media/OCR, 38x15 ASCII Steinschmätzer & Focus/Topology/Dock Embedding', () => {
  const {
    React,
    INITIAL_NAS_STATE,
    COMMAND_CATALOG,
    DASHBOARD_FAVORITE_CATALOG,
    CIRCLE_DOCK_SUBRINGS,
    ARCTIS_CURRENT_VERSION,
    ARCTIS_CURRENT_CODENAME,
    ARCTIS_RELEASE_HISTORY_ASC,
    GRAYSCALE_CURRENT_ANIMAL_LINES,
    translateUiString,
    DailyFocusDeckPanel,
    LiveTopologyStudioModal,
    SecurityHardeningGuardModal,
    AirGapBackupVaultModal,
    DiskMigrationWizardModal,
    LivePerfBottleneckModal,
    LocalMediaOcrPipelineModal,
    DEFAULT_HARDENING_CONTROLS,
    DEFAULT_OPEN_PORTS,
    DEFAULT_INTRUSION_BANS,
    isSafeBanIpv4,
    evaluateSecurityHardeningScore,
    generateHardeningScript,
    buildSecurityHardeningEvidenceReport,
    DEFAULT_AIRGAP_VAULTS,
    DEFAULT_AIRGAP_VERIFICATIONS,
    isAllowedVaultMountPath,
    evaluateRule32110,
    generateAirGapRotationScript,
    buildAirGapVaultEvidenceReport,
    DEFAULT_DISK_REPLACE_PLAN,
    DEFAULT_NAS_MIGRATION_JOBS,
    isProtectedBootDevice,
    estimateResilverHours,
    generateDiskReplaceAndMigrationScript,
    buildDiskMigrationEvidenceReport,
    DEFAULT_PERF_PROFILE,
    DEFAULT_PERF_PROBES,
    evaluatePerfBottlenecks,
    generatePerfTuningScript,
    buildLivePerfEvidenceReport,
    DEFAULT_MEDIA_OCR_RULES,
    isAllowedMediaWatchPath,
    evaluateMediaPipelineSummary,
    generateMediaOcrTimerScript,
    buildLocalMediaOcrEvidenceReport,
    wrap,
  } = harness;

  // 1. Release metadata, 16:9 hero flag, 38x15 pure 7-bit ASCII Steinschmätzer & registries
  assert.equal(ARCTIS_CURRENT_VERSION, '3.24.0');
  assert.equal(ARCTIS_CURRENT_CODENAME, 'Glacia Kalcario');
  const rel = ARCTIS_RELEASE_HISTORY_ASC.find((r) => r.version === '3.22.0');
  assert.ok(rel, 'Missing historical release 3.22.0');
  assert.equal(rel.version, '3.22.0');
  assert.equal(rel.codename, 'Polusa Enanto');
  assert.equal(rel.animalNameDe, 'Steinschmätzer');
  assert.equal(rel.isWidescreenHero, true);
  assert.equal(GRAYSCALE_CURRENT_ANIMAL_LINES.length, 15);
  assert.ok(GRAYSCALE_CURRENT_ANIMAL_LINES.every((l) => l.length === 38 && /^[\x20-\x7E]+$/.test(l)));

  for (const id of [
    'mod-security-hardening-v3220',
    'mod-airgap-vault-v3220',
    'mod-disk-migration-v3220',
    'mod-live-perf-v3220',
    'mod-local-media-ocr-v3220',
  ]) {
    assert.ok(COMMAND_CATALOG.some((c) => c.id === id), `Missing command ${id}`);
  }
  for (const id of [
    'fav-security-hardening',
    'fav-airgap-vault',
    'fav-disk-migration',
    'fav-live-perf',
    'fav-local-media-ocr',
  ]) {
    assert.ok(DASHBOARD_FAVORITE_CATALOG.some((f) => f.id === id), `Missing favorite ${id}`);
  }
  const opsRing = CIRCLE_DOCK_SUBRINGS.find((r) => r.id === 'stack-ops');
  for (const id of [
    'ops-security-hardening',
    'ops-airgap-vault',
    'ops-disk-migration',
    'ops-live-perf',
    'ops-local-media-ocr',
  ]) {
    assert.ok(opsRing?.items.some((i) => i.id === id), `Missing Circle Dock item ${id}`);
  }

  // 2. Curated v3.22.0 i18n checks
  assert.equal(
    translateUiString('Proaktiver Sicherheits-Härtungs- & Intrusion-Wächter', 'en'),
    'Proactive Security Hardening & Intrusion Guard'
  );
  assert.equal(
    translateUiString('Offsite 3-2-1-Backup- & Air-Gap-USB-Tresor-Planer', 'fr'),
    'Planificateur sauvegarde 3-2-1 et coffre USB Air-Gap'
  );
  assert.equal(
    translateUiString('Geführter Festplattentausch- & NAS-Migrations-Assistent', 'it'),
    'Procedura guidata sostituzione dischi e migrazione NAS'
  );
  assert.equal(
    translateUiString('Live-Performance- & Netzwerk-Engpass-Detektor', 'en'),
    'Live Performance & Network Bottleneck Detector'
  );
  assert.equal(
    translateUiString('Lokale Foto-, Medien- & OCR-Eingangs-Pipeline', 'fr'),
    'Pipeline locale photo, médias et OCR'
  );

  // 3. Security Hardening & Intrusion Guard Engine + SHA-256 Report + Modal SSR
  assert.equal(isSafeBanIpv4('198.51.100.77').ok, true);
  assert.equal(isSafeBanIpv4('127.0.0.1').code, 'LOOPBACK_BAN_BLOCKED');
  const secScore = evaluateSecurityHardeningScore(DEFAULT_HARDENING_CONTROLS, DEFAULT_OPEN_PORTS, DEFAULT_INTRUSION_BANS);
  assert.ok(secScore.score >= 85);
  assert.match(generateHardeningScript(DEFAULT_HARDENING_CONTROLS, DEFAULT_INTRUSION_BANS), /fail2ban-client/);
  const secReport = buildSecurityHardeningEvidenceReport(
    INITIAL_NAS_STATE.hostname,
    DEFAULT_HARDENING_CONTROLS,
    DEFAULT_OPEN_PORTS,
    DEFAULT_INTRUSION_BANS
  );
  assert.match(secReport.text, /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);
  assert.match(secReport.sha256, /^[a-f0-9]{64}$/);
  const secHtml = wrap(
    React.createElement(SecurityHardeningGuardModal, {
      open: true,
      onClose: () => {},
      nasState: INITIAL_NAS_STATE,
      connectionMode: 'demo',
      adminToken: null,
    })
  );
  assert.match(secHtml, /Proaktiver Sicherheits-Härtungs- &amp; Intrusion-Wächter/);

  // 4. Offsite 3-2-1 Backup & Air-Gap USB Vault Engine + SHA-256 Report + Modal SSR
  assert.equal(isAllowedVaultMountPath('/mnt/usb-vault/tresor-a'), true);
  assert.equal(isAllowedVaultMountPath('/etc/shadow'), false);
  const ruleEval = evaluateRule32110(DEFAULT_AIRGAP_VAULTS, DEFAULT_AIRGAP_VERIFICATIONS);
  assert.equal(ruleEval.compliant, true);
  assert.match(generateAirGapRotationScript(DEFAULT_AIRGAP_VAULTS[0]), /cryptsetup/);
  const agReport = buildAirGapVaultEvidenceReport(
    INITIAL_NAS_STATE.hostname,
    DEFAULT_AIRGAP_VAULTS,
    DEFAULT_AIRGAP_VERIFICATIONS
  );
  assert.match(agReport.text, /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);
  assert.match(agReport.sha256, /^[a-f0-9]{64}$/);
  const agHtml = wrap(
    React.createElement(AirGapBackupVaultModal, {
      open: true,
      onClose: () => {},
      nasState: INITIAL_NAS_STATE,
      connectionMode: 'demo',
      adminToken: null,
    })
  );
  assert.match(agHtml, /Offsite 3-2-1-Backup- &amp; Air-Gap-USB-Tresor-Planer/);

  // 5. Guided Disk Replacement & NAS Migration Engine + SHA-256 Report + Modal SSR
  assert.equal(isProtectedBootDevice('/dev/nvme0n1p1'), true);
  assert.equal(isProtectedBootDevice('/dev/sdb'), false);
  assert.ok(estimateResilverHours(4) > 0);
  assert.match(
    generateDiskReplaceAndMigrationScript(DEFAULT_DISK_REPLACE_PLAN, DEFAULT_NAS_MIGRATION_JOBS[0]),
    /zpool replace/
  );
  const migReport = buildDiskMigrationEvidenceReport(
    INITIAL_NAS_STATE.hostname,
    DEFAULT_DISK_REPLACE_PLAN,
    DEFAULT_NAS_MIGRATION_JOBS
  );
  assert.match(migReport.text, /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);
  assert.match(migReport.sha256, /^[a-f0-9]{64}$/);
  const migHtml = wrap(
    React.createElement(DiskMigrationWizardModal, {
      open: true,
      onClose: () => {},
      nasState: INITIAL_NAS_STATE,
      connectionMode: 'demo',
      adminToken: null,
    })
  );
  assert.match(migHtml, /Geführter Festplattentausch- &amp; NAS-Migrations-Assistent/);

  // 6. Live Performance & Network Bottleneck Engine + SHA-256 Report + Modal SSR
  const perfEval = evaluatePerfBottlenecks(DEFAULT_PERF_PROFILE, DEFAULT_PERF_PROBES);
  assert.ok(perfEval.healthScore >= 85);
  assert.match(generatePerfTuningScript(DEFAULT_PERF_PROFILE), /zfs_prefetch_disable/);
  const perfReport = buildLivePerfEvidenceReport(
    INITIAL_NAS_STATE.hostname,
    DEFAULT_PERF_PROFILE,
    DEFAULT_PERF_PROBES
  );
  assert.match(perfReport.text, /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);
  assert.match(perfReport.sha256, /^[a-f0-9]{64}$/);
  const perfHtml = wrap(
    React.createElement(LivePerfBottleneckModal, {
      open: true,
      onClose: () => {},
      nasState: INITIAL_NAS_STATE,
      connectionMode: 'demo',
      adminToken: null,
    })
  );
  assert.match(perfHtml, /Live-Performance- &amp; Netzwerk-Engpass-Detektor/);

  // 7. Local Photo, Media & OCR Ingest Pipeline Engine + SHA-256 Report + Modal SSR
  assert.equal(isAllowedMediaWatchPath('/tank/documents/inbox'), true);
  assert.equal(isAllowedMediaWatchPath('/tank/../etc/passwd'), false);
  const ocrSum = evaluateMediaPipelineSummary(DEFAULT_MEDIA_OCR_RULES);
  assert.ok(ocrSum.enabledRules >= 3 && ocrSum.totalSavedGb > 0);
  assert.match(generateMediaOcrTimerScript(DEFAULT_MEDIA_OCR_RULES), /ocrmypdf/);
  const ocrReport = buildLocalMediaOcrEvidenceReport(INITIAL_NAS_STATE.hostname, DEFAULT_MEDIA_OCR_RULES);
  assert.match(ocrReport.text, /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);
  assert.match(ocrReport.sha256, /^[a-f0-9]{64}$/);
  const ocrHtml = wrap(
    React.createElement(LocalMediaOcrPipelineModal, {
      open: true,
      onClose: () => {},
      nasState: INITIAL_NAS_STATE,
      connectionMode: 'demo',
      adminToken: null,
    })
  );
  assert.match(ocrHtml, /Lokale Foto-, Medien- &amp; OCR-Eingangs-Pipeline/);

  // 8. Verify Direct Embedding inside DailyFocusDeckPanel & LiveTopologyStudioModal + Lazy-Loading in Layout.tsx
  const focusHtml = wrap(
    React.createElement(DailyFocusDeckPanel, {
      nasState: INITIAL_NAS_STATE,
      connectionMode: 'demo',
      adminToken: null,
      showAllExpertWidgets: false,
      onToggleShowAllExpertWidgets: () => {},
      onNavigate: () => {},
    }),
    'daily'
  );
  assert.match(focusHtml, /Sicherheits-Härtung/);
  assert.match(focusHtml, /3-2-1 Air-Gap-Tresor/);
  assert.match(focusHtml, /Disk-Tausch &amp; Migration/);
  assert.match(focusHtml, /Performance-Engpass/);
  assert.match(focusHtml, /Foto- &amp; OCR-Pipeline/);

  const topoEmbedHtml = wrap(
    React.createElement(LiveTopologyStudioModal, {
      open: true,
      onClose: () => {},
      nasState: INITIAL_NAS_STATE,
      connectionMode: 'demo',
      adminToken: null,
      onNavigate: () => {},
    })
  );
  assert.match(topoEmbedHtml, /Sicherheits-Härtung/);
  assert.match(topoEmbedHtml, /3-2-1 Air-Gap-Tresor/);
  assert.match(topoEmbedHtml, /Disk-Tausch &amp; Migration/);
  assert.match(topoEmbedHtml, /Performance-Engpass/);
  assert.match(topoEmbedHtml, /Foto- &amp; OCR-Pipeline/);

  const layoutSrc = fs.readFileSync(path.join(ROOT, 'src/components/Layout.tsx'), 'utf8');
  assert.match(layoutSrc, /SecurityHardeningGuardModal/);
  assert.match(layoutSrc, /AirGapBackupVaultModal/);
  assert.match(layoutSrc, /DiskMigrationWizardModal/);
  assert.match(layoutSrc, /LivePerfBottleneckModal/);
  assert.match(layoutSrc, /LocalMediaOcrPipelineModal/);
});

test('UI-57. Desktop 4-Zone UI Separation: Top-Right Circle Dock, Collapsible Status Sidebar Below, 2x2 Draggable Widgets & Unified Glass Vertical Icon Rail', () => {
  const {
    React,
    INITIAL_NAS_STATE,
    createDefaultCircleDockState,
    createDefaultDesktopWidgetsState,
    DesktopCircleDock,
    DesktopGlassWidgets,
    DesktopIconRail,
    DEFAULT_DESKTOP_ICON_RAIL_POS,
    wrap,
  } = harness;

  // 1. Circle Dock defaults cleanly to top-right (86%, 28%) with top-right dock button
  const defaultDock = createDefaultCircleDockState(true);
  assert.equal(defaultDock.xPct, 86);
  assert.equal(defaultDock.yPct, 28);
  const dockHtml = wrap(
    React.createElement(DesktopCircleDock, {
      dockState: defaultDock,
      nasState: INITIAL_NAS_STATE,
      onChangeState: () => {},
      onLaunchItem: () => {},
    })
  );
  assert.match(dockHtml, /Circle Dock oben rechts andocken/);
  assert.match(dockHtml, /clamp\(192px, 86%/);

  // 2. Desktop Widgets default to a clean non-overlapping 2x2 grid
  const defaultWidgets = createDefaultDesktopWidgetsState();
  assert.equal(defaultWidgets.widgets.length, 4);
  const coords = new Set(defaultWidgets.widgets.map((w) => `${w.xPct},${w.yPct}`));
  assert.equal(coords.size, 4, 'All 4 default widgets must occupy distinct 2x2 grid positions');
  const widgetsHtml = wrap(
    React.createElement(DesktopGlassWidgets, {
      nasState: INITIAL_NAS_STATE,
      widgetsState: defaultWidgets,
      onChangeState: () => {},
      onNavigateSection: () => {},
      onTriggerEvent: () => {},
      reserveLeftIconRail: true,
      reserveRightSidebar: true,
    })
  );
  assert.match(widgetsHtml, /data-testid="desktop-widgets-zone"/);
  assert.match(widgetsHtml, /sm:left-\[240px\]/);

  // 3. Compact Vertical Frosted-Glass Desktop Icon Rail (icon left, label right, Circle Dock glass style)
  const DummyIcon = () => React.createElement('svg', null);
  const railHtml = wrap(
    React.createElement(DesktopIconRail, {
      apps: [
        { id: 'dashboard', shortLabel: 'Ressourcen', label: 'Ressourcen-Monitor', icon: DummyIcon },
        { id: 'storage', shortLabel: 'Speicher-Manager', label: 'Speicher-Manager', icon: DummyIcon },
        { id: 'security', shortLabel: 'Abwehr & 2FA', label: 'Abwehr & 2FA', icon: DummyIcon },
      ],
      glassPreset: 'frost',
      position: DEFAULT_DESKTOP_ICON_RAIL_POS,
      onChangePosition: () => {},
      onLaunchApp: () => {},
    })
  );
  assert.match(railHtml, /data-testid="desktop-icons-zone"/);
  assert.match(railHtml, /data-desktop-icon-style="circle-dock-glass"/);
  assert.match(railHtml, /Desktop-Apps/);
  assert.match(railHtml, /Ressourcen/);
  assert.match(railHtml, /Speicher-Manager/);
  assert.match(railHtml, /Abwehr &amp; 2FA/);

  // 4. Layout docks collapsible System Status sidebar below top-right Circle Dock
  const layoutSrc = fs.readFileSync(path.join(ROOT, 'src/components/Layout.tsx'), 'utf8');
  assert.match(layoutSrc, /data-testid="desktop-status-sidebar"/);
  assert.match(layoutSrc, /top-\[428px\]/);
  assert.match(layoutSrc, /Systemstatus-Leiste einklappen/);
  assert.match(layoutSrc, /<DesktopIconRail/);
});

test('UI-58. v3.23.0 Arktika Pluvio: ZFS-TPM2 Key-Escrow, Client Backup Hub, LAN DNS/Adblock, Local Registry/Cache, KVM Cloud-Init Lab, 38x15 ASCII Goldregenpfeifer & Focus/Topology/Dock Embedding', () => {
  const {
    React,
    INITIAL_NAS_STATE,
    COMMAND_CATALOG,
    DASHBOARD_FAVORITE_CATALOG,
    CIRCLE_DOCK_SUBRINGS,
    ARCTIS_CURRENT_VERSION,
    ARCTIS_CURRENT_CODENAME,
    ARCTIS_RELEASE_HISTORY_ASC,
    GRAYSCALE_CURRENT_ANIMAL_LINES,
    translateUiString,
    DailyFocusDeckPanel,
    LiveTopologyStudioModal,
    ZfsTpmKeyEscrowModal,
    ClientBackupHubModal,
    LanDnsAdblockModal,
    LocalRegistryMirrorModal,
    KvmCloudInitSandboxModal,
    DEFAULT_ZFS_TPM_DATASETS,
    isSafeZfsDatasetPath,
    isValidTpmPcrBank,
    evaluateZfsEscrowReadiness,
    generateZfsTpmClevisScript,
    buildZfsTpmEscrowEvidenceReport,
    DEFAULT_CLIENT_BACKUP_TARGETS,
    isAllowedClientRepoPath,
    evaluateClientBackupSummary,
    generateClientBackupSetupSnippet,
    buildClientBackupHubEvidenceReport,
    DEFAULT_LAN_DNS_BLOCKLISTS,
    DEFAULT_LAN_DNS_RECORDS,
    DEFAULT_LAN_DHCP_LEASES,
    isValidLocalLanHostname,
    isPrivateRfc1918Ipv4,
    generateUnboundSplitHorizonConfig,
    buildLanDnsAdblockEvidenceReport,
    DEFAULT_LOCAL_MIRROR_SERVICES,
    isSafeExternalUpstreamUrl,
    evaluateMirrorCacheSummary,
    generatePacmanLanMirrorlistSnippet,
    buildLocalRegistryMirrorEvidenceReport,
    DEFAULT_KVM_SANDBOXES,
    isValidSandboxSpec,
    isIsolatedSandboxId,
    generateSandboxCloudInitYaml,
    buildKvmSandboxEvidenceReport,
    wrap,
  } = harness;

  // 1. Release metadata, 16:9 hero flag, 38x15 pure 7-bit ASCII Goldregenpfeifer & registries
  assert.equal(ARCTIS_CURRENT_VERSION, '3.24.0');
  assert.equal(ARCTIS_CURRENT_CODENAME, 'Glacia Kalcario');
  const rel = ARCTIS_RELEASE_HISTORY_ASC.find((r) => r.version === '3.23.0');
  assert.ok(rel, 'Missing historical release 3.23.0');
  assert.equal(rel.version, '3.23.0');
  assert.equal(rel.codename, 'Arktika Pluvio');
  assert.equal(rel.animalNameDe, 'Goldregenpfeifer');
  assert.equal(rel.isWidescreenHero, true);
  assert.equal(GRAYSCALE_CURRENT_ANIMAL_LINES.length, 15);
  assert.ok(GRAYSCALE_CURRENT_ANIMAL_LINES.every((l) => l.length === 38 && /^[\x20-\x7E]+$/.test(l)));

  for (const id of [
    'mod-zfs-tpm-keyescrow-v3230',
    'mod-client-backup-hub-v3230',
    'mod-lan-dns-adblock-v3230',
    'mod-local-registry-mirror-v3230',
    'mod-kvm-cloudinit-sandbox-v3230',
  ]) {
    assert.ok(COMMAND_CATALOG.some((c) => c.id === id), `Missing command ${id}`);
  }
  for (const id of [
    'fav-zfs-tpm-keyescrow',
    'fav-client-backup-hub',
    'fav-lan-dns-adblock',
    'fav-local-registry-mirror',
    'fav-kvm-cloudinit-sandbox',
  ]) {
    assert.ok(DASHBOARD_FAVORITE_CATALOG.some((f) => f.id === id), `Missing favorite ${id}`);
  }
  const opsRing = CIRCLE_DOCK_SUBRINGS.find((r) => r.id === 'stack-ops');
  for (const id of [
    'ops-zfs-tpm-keyescrow',
    'ops-client-backup-hub',
    'ops-lan-dns-adblock',
    'ops-local-registry-mirror',
    'ops-kvm-cloudinit-sandbox',
  ]) {
    assert.ok(opsRing?.items.some((i) => i.id === id), `Missing Circle Dock item ${id}`);
  }

  // 2. Curated v3.23.0 i18n checks
  assert.equal(
    translateUiString('ZFS-Verschlüsselung, TPM2-Autounlock & Key-Escrow-Studio', 'en'),
    'ZFS Encryption, TPM2 Autounlock & Key-Escrow Studio'
  );
  assert.equal(
    translateUiString('Time-Machine-, Borg- & Restic-Client-Backup-Zentrale', 'fr'),
    'Centrale de sauvegarde client Time Machine, Borg et Restic'
  );
  assert.equal(
    translateUiString('Heimnetz-DNS, Ad-Blocker & Split-Horizon-DHCP-Studio', 'it'),
    'Studio DNS locale, Ad-Blocker e DHCP Split-Horizon'
  );
  assert.equal(
    translateUiString('Lokale Container-Registry, Pacman-LAN-Cache & Git-Spiegel', 'en'),
    'Local Container Registry, Pacman LAN Cache & Git Mirror'
  );
  assert.equal(
    translateUiString('KVM-Cloud-Init-Vorlagen, Test-Klone & Labor-Sandboxes', 'fr'),
    'Modèles KVM Cloud-Init, clones de test et bacs à sable'
  );

  // 3. ZFS-TPM2 & Key-Escrow Engine + SHA-256 Report + Modal SSR
  assert.equal(isSafeZfsDatasetPath('tank/vault-encrypted'), true);
  assert.equal(isSafeZfsDatasetPath('../etc/passwd'), false);
  assert.equal(isValidTpmPcrBank([0, 2, 7]), true);
  assert.equal(isValidTpmPcrBank([0, 99]), false);
  const zfsReady = evaluateZfsEscrowReadiness(DEFAULT_ZFS_TPM_DATASETS);
  assert.ok(zfsReady.scorePct >= 70);
  assert.match(generateZfsTpmClevisScript(DEFAULT_ZFS_TPM_DATASETS), /clevis|tpm2/);
  const zfsReport = buildZfsTpmEscrowEvidenceReport(INITIAL_NAS_STATE.hostname, DEFAULT_ZFS_TPM_DATASETS);
  assert.match(zfsReport.text, /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);
  assert.match(zfsReport.sha256, /^[a-f0-9]{64}$/);
  const zfsHtml = wrap(
    React.createElement(ZfsTpmKeyEscrowModal, {
      open: true,
      onClose: () => {},
      nasState: INITIAL_NAS_STATE,
      connectionMode: 'demo',
      adminToken: null,
    })
  );
  assert.match(zfsHtml, /ZFS-Verschlüsselung, TPM2-Autounlock &amp; Key-Escrow-Studio/);

  // 4. Time-Machine, Borg & Restic Client Backup Hub Engine + SHA-256 Report + Modal SSR
  assert.equal(isAllowedClientRepoPath('/tank/backups/borg/workstation'), true);
  assert.equal(isAllowedClientRepoPath('/etc/shadow'), false);
  const bkpSum = evaluateClientBackupSummary(DEFAULT_CLIENT_BACKUP_TARGETS);
  assert.ok(bkpSum.totalQuotaGb > 0);
  assert.match(generateClientBackupSetupSnippet(DEFAULT_CLIENT_BACKUP_TARGETS[1], INITIAL_NAS_STATE.hostname), /borg/);
  const bkpReport = buildClientBackupHubEvidenceReport(INITIAL_NAS_STATE.hostname, DEFAULT_CLIENT_BACKUP_TARGETS);
  assert.match(bkpReport.text, /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);
  assert.match(bkpReport.sha256, /^[a-f0-9]{64}$/);
  const bkpHtml = wrap(
    React.createElement(ClientBackupHubModal, {
      open: true,
      onClose: () => {},
      nasState: INITIAL_NAS_STATE,
      connectionMode: 'demo',
      adminToken: null,
    })
  );
  assert.match(bkpHtml, /Time-Machine-, Borg- &amp; Restic-Client-Backup-Zentrale/);

  // 5. LAN DNS, Ad-Blocker & Split-Horizon DHCP Engine + SHA-256 Report + Modal SSR
  assert.equal(isValidLocalLanHostname('nas.corp.local'), true);
  assert.equal(isValidLocalLanHostname('example.com'), false);
  assert.equal(isPrivateRfc1918Ipv4('192.168.10.20'), true);
  assert.equal(isPrivateRfc1918Ipv4('8.8.8.8'), false);
  assert.match(
    generateUnboundSplitHorizonConfig(DEFAULT_LAN_DNS_RECORDS, '1.1.1.1@853'),
    /local-data:/
  );
  const dnsReport = buildLanDnsAdblockEvidenceReport(
    INITIAL_NAS_STATE.hostname,
    DEFAULT_LAN_DNS_RECORDS,
    DEFAULT_LAN_DHCP_LEASES,
    DEFAULT_LAN_DNS_BLOCKLISTS
  );
  assert.match(dnsReport.text, /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);
  assert.match(dnsReport.sha256, /^[a-f0-9]{64}$/);
  const dnsHtml = wrap(
    React.createElement(LanDnsAdblockModal, {
      open: true,
      onClose: () => {},
      nasState: INITIAL_NAS_STATE,
      connectionMode: 'demo',
      adminToken: null,
    })
  );
  assert.match(dnsHtml, /Heimnetz-DNS, Ad-Blocker &amp; Split-Horizon-DHCP-Studio/);

  // 6. Local Container Registry, Pacman LAN-Cache & Git Mirror Engine + SHA-256 Report + Modal SSR
  assert.equal(isSafeExternalUpstreamUrl('https://ghcr.io'), true);
  assert.equal(isSafeExternalUpstreamUrl('http://169.254.169.254/latest/meta-data'), false);
  const mirSum = evaluateMirrorCacheSummary(DEFAULT_LOCAL_MIRROR_SERVICES);
  assert.ok(mirSum.avgHitRatioPct >= 80);
  assert.match(generatePacmanLanMirrorlistSnippet(DEFAULT_LOCAL_MIRROR_SERVICES), /Server =/);
  const mirReport = buildLocalRegistryMirrorEvidenceReport(INITIAL_NAS_STATE.hostname, DEFAULT_LOCAL_MIRROR_SERVICES);
  assert.match(mirReport.text, /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);
  assert.match(mirReport.sha256, /^[a-f0-9]{64}$/);
  const mirHtml = wrap(
    React.createElement(LocalRegistryMirrorModal, {
      open: true,
      onClose: () => {},
      nasState: INITIAL_NAS_STATE,
      connectionMode: 'demo',
      adminToken: null,
    })
  );
  assert.match(mirHtml, /Lokale Container-Registry, Pacman-LAN-Cache &amp; Git-Spiegel/);

  // 7. KVM Cloud-Init Templates & Lab Sandboxes Engine + SHA-256 Report + Modal SSR
  assert.equal(isValidSandboxSpec(4, 4096, 90), true);
  assert.equal(isValidSandboxSpec(64, 131072, 90), false);
  assert.equal(isIsolatedSandboxId('sbx-arch-lab-01'), true);
  assert.equal(isIsolatedSandboxId('vm-prod-db'), false);
  assert.match(generateSandboxCloudInitYaml('arch-lab', 'arch-minimal', 90), /#cloud-config/);
  const sbxReport = buildKvmSandboxEvidenceReport(INITIAL_NAS_STATE.hostname, DEFAULT_KVM_SANDBOXES);
  assert.match(sbxReport.text, /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);
  assert.match(sbxReport.sha256, /^[a-f0-9]{64}$/);
  const sbxHtml = wrap(
    React.createElement(KvmCloudInitSandboxModal, {
      open: true,
      onClose: () => {},
      nasState: INITIAL_NAS_STATE,
      connectionMode: 'demo',
      adminToken: null,
    })
  );
  assert.match(sbxHtml, /KVM-Cloud-Init-Vorlagen, Test-Klone &amp; Labor-Sandboxes/);

  // 8. Verify Direct Embedding inside DailyFocusDeckPanel & LiveTopologyStudioModal + Lazy-Loading in Layout.tsx
  const focusHtml = wrap(
    React.createElement(DailyFocusDeckPanel, {
      nasState: INITIAL_NAS_STATE,
      connectionMode: 'demo',
      adminToken: null,
      showAllExpertWidgets: false,
      onToggleShowAllExpertWidgets: () => {},
      onNavigate: () => {},
    }),
    'daily'
  );
  assert.match(focusHtml, /ZFS-TPM2 &amp; Key-Escrow/);
  assert.match(focusHtml, /Client-Backup-Hub/);
  assert.match(focusHtml, /Heimnetz-DNS &amp; Adblock/);
  assert.match(focusHtml, /OCI-Registry &amp; Cache/);
  assert.match(focusHtml, /KVM-Cloud-Init-Labor/);

  const topoEmbedHtml = wrap(
    React.createElement(LiveTopologyStudioModal, {
      open: true,
      onClose: () => {},
      nasState: INITIAL_NAS_STATE,
      connectionMode: 'demo',
      adminToken: null,
      onNavigate: () => {},
    })
  );
  assert.match(topoEmbedHtml, /ZFS-TPM2 &amp; Key-Escrow/);
  assert.match(topoEmbedHtml, /Client-Backup-Hub/);
  assert.match(topoEmbedHtml, /Heimnetz-DNS &amp; Adblock/);
  assert.match(topoEmbedHtml, /OCI-Registry &amp; Cache/);
  assert.match(topoEmbedHtml, /KVM-Cloud-Init-Labor/);

  const layoutSrc = fs.readFileSync(path.join(ROOT, 'src/components/Layout.tsx'), 'utf8');
  assert.match(layoutSrc, /ZfsTpmKeyEscrowModal/);
  assert.match(layoutSrc, /ClientBackupHubModal/);
  assert.match(layoutSrc, /LanDnsAdblockModal/);
  assert.match(layoutSrc, /LocalRegistryMirrorModal/);
  assert.match(layoutSrc, /KvmCloudInitSandboxModal/);
});

test('UI-59: Unified Glass Theme System (Frost/Crystal/Obsidian), Monochrome Medallions, Arch Blue Accent & Top-Bar Density Toggle (Circle Dock untouched)', () => {
  const {
    React,
    wrap,
    INITIAL_NAS_STATE,
    ARCTIS_GLASS_TOKENS,
    getArctisGlassTokens,
    getUnifiedChromeIconBadgeClass,
    DesktopIconRail,
    DesktopGlassWidgets,
    DualViewStudioBanner,
    DailyFocusDeckPanel,
  } = harness;

  // 1. Central theme token contract across all 3 glass presets
  for (const preset of ['frost', 'crystal', 'obsidian']) {
    const tokens = getArctisGlassTokens(preset);
    assert.ok(tokens && ARCTIS_GLASS_TOKENS[preset]);
    assert.ok(tokens.bar.length > 10);
    assert.ok(tokens.panel.length > 10);
    assert.ok(tokens.popover.length > 10);
    assert.ok(tokens.windowShell.length > 10);
    assert.ok(tokens.iconMedallion.includes('border'));
    assert.match(tokens.iconMedallion, /#4CC2FF/);
    assert.match(tokens.primaryBtn, /#0067C0/);
    assert.match(tokens.barBtnActiveSolid, /#0067C0/);

    const inactiveMedallion = getUnifiedChromeIconBadgeClass(preset, false);
    const activeMedallion = getUnifiedChromeIconBadgeClass(preset, true);
    assert.ok(inactiveMedallion.includes('border'));
    assert.match(inactiveMedallion, /#0067C0/);
    assert.match(activeMedallion, /#0067C0/);
  }

  // 2. DesktopIconRail & DesktopGlassWidgets render cleanly with unified glass tokens for all 3 presets
  const { createDefaultDesktopWidgetsState, DEFAULT_DESKTOP_ICON_RAIL_POS } = harness;
  const DummyIcon = () => React.createElement('svg', null);
  for (const preset of ['frost', 'crystal', 'obsidian']) {
    const railHtml = wrap(
      React.createElement(DesktopIconRail, {
        apps: [
          {
            id: 'dashboard',
            shortLabel: 'Ressourcen',
            label: 'Ressourcen-Monitor',
            icon: DummyIcon,
          },
          {
            id: 'storage-pools',
            shortLabel: 'Speicher',
            label: 'Speicher-Manager',
            icon: DummyIcon,
          },
        ],
        glassPreset: preset,
        position: DEFAULT_DESKTOP_ICON_RAIL_POS,
        onChangePosition: () => {},
        onLaunchApp: () => {},
      })
    );
    assert.match(railHtml, /Ressourcen/);
    assert.match(railHtml, /rounded-full/);

    const widgetsHtml = wrap(
      React.createElement(DesktopGlassWidgets, {
        nasState: INITIAL_NAS_STATE,
        widgetsState: { ...createDefaultDesktopWidgetsState(), glassPreset: preset },
        onChangeState: () => {},
        onNavigateSection: () => {},
        onTriggerEvent: () => {},
      })
    );
    assert.match(widgetsHtml, /Speicher &amp; Pools/);
    assert.match(widgetsHtml, /#0067C0/);
  }

  // 3. DualViewStudioBanner & DailyFocusDeckPanel use unified surface card + Arch Blue accent
  const bannerHtml = wrap(
    React.createElement(DualViewStudioBanner, {
      title: 'Speicher-Cockpit',
      subtitle: 'Unified Glass Test',
      mode: 'guided',
      onModeChange: () => {},
      kpis: [{ label: 'Pools', value: '4 aktiv', tone: 'ok' }],
      templates: [],
      expertChecks: [],
    })
  );
  assert.match(bannerHtml, /arctis-surface-card/);
  assert.match(bannerHtml, /#0067C0/);

  const focusHtml = wrap(
    React.createElement(DailyFocusDeckPanel, {
      nasState: INITIAL_NAS_STATE,
      connectionMode: 'demo',
      adminToken: null,
      showAllExpertWidgets: false,
      onToggleShowAllExpertWidgets: () => {},
      onNavigate: () => {},
    }),
    'daily'
  );
  assert.match(focusHtml, /arctis-surface-card/);

  // 4. Global CSS glass preset tokens, surface utilities, compact density & Circle Dock exclusion
  const indexCss = fs.readFileSync(path.join(ROOT, 'src/index.css'), 'utf8');
  assert.match(indexCss, /:root\[data-arctis-glass="crystal"\]/);
  assert.match(indexCss, /:root\[data-arctis-glass="obsidian"\]/);
  assert.match(indexCss, /\.dark\[data-arctis-glass="frost"\]/);
  assert.match(indexCss, /\.dark\[data-arctis-glass="crystal"\]/);
  assert.match(indexCss, /\.dark\[data-arctis-glass="obsidian"\]/);
  assert.match(indexCss, /\.arctis-surface-card/);
  assert.match(indexCss, /\.arctis-surface-modal/);
  assert.match(indexCss, /html\.arctis-compact/);
  assert.match(indexCss, /ArctisOS Desktop Circle Dock 2\.0 Live-HUD/);

  // 5. Layout.tsx wires preset + density sync, top-bar density toggle, monochrome medallions & keeps DesktopCircleDock
  const layoutSrc = fs.readFileSync(path.join(ROOT, 'src/components/Layout.tsx'), 'utf8');
  assert.match(layoutSrc, /applyArctisGlassPresetToDocument/);
  assert.match(layoutSrc, /applyArctisDensityToDocument/);
  assert.match(layoutSrc, /data-arctis-app-shell/);
  assert.match(layoutSrc, /data-arctis-glass=/);
  assert.match(layoutSrc, /data-arctis-density=/);
  assert.match(layoutSrc, /data-testid="topbar-density-toggle"/);
  assert.match(layoutSrc, /getUnifiedChromeIconBadgeClass/);
  assert.match(layoutSrc, /<DesktopCircleDock/);

  // 6. Global drawers carry data-arctis-drawer attribute
  const jobDrawerSrc = fs.readFileSync(path.join(ROOT, 'src/components/GlobalJobDrawer.tsx'), 'utf8');
  const consoleDrawerSrc = fs.readFileSync(path.join(ROOT, 'src/components/GlobalLiveConsoleDrawer.tsx'), 'utf8');
  assert.match(jobDrawerSrc, /data-arctis-drawer/);
  assert.match(consoleDrawerSrc, /data-arctis-drawer/);
});

test('UI-60. v3.24.0 Glacia Kalcario: Bare-Metal-PXE/Burn-In, NVR/Frigate, Smart-Home Gateway, Edge AI Console, Window Tiling/Workspaces/Shortcut-HUD & 38x15 ASCII Spornammer', () => {
  const {
    React,
    wrap,
    INITIAL_NAS_STATE,
    COMMAND_CATALOG,
    CIRCLE_DOCK_SUBRINGS,
    ARCTIS_CURRENT_VERSION,
    ARCTIS_CURRENT_CODENAME,
    ARCTIS_RELEASE_HISTORY_ASC,
    GRAYSCALE_CURRENT_ANIMAL_LINES,
    translateUiString,
    DailyFocusDeckPanel,
    LiveTopologyStudioModal,
    PxeBaremetalBurninModal,
    NvrFrigateStudioModal,
    SmarthomeGatewayModal,
    EdgeAiConsoleModal,
    DesktopShortcutHudModal,
    DEFAULT_PXE_IMAGES,
    DEFAULT_PXE_CLIENTS,
    DEFAULT_SECURE_BOOT_STATE,
    DEFAULT_BURNIN_JOBS,
    isValidPxeMacAddress,
    isValidPrivateLanBootIp,
    isAllowedTftpBootPath,
    isProtectedBurnInDevice,
    evaluateBaremetalReadiness,
    generateIpxeBootMenu,
    generateDnsmasqPxeConfig,
    generateSecureBootAndBurnInScript,
    buildPxeBaremetalEvidenceReport,
    DEFAULT_NVR_CAMERAS,
    isAllowedLanRtspUrl,
    isSafeNvrDatasetPath,
    estimateNvrStorageFootprint,
    generateFrigateYamlConfig,
    buildNvrFrigateEvidenceReport,
    DEFAULT_SMARTHOME_BROKER,
    DEFAULT_SMARTHOME_DEVICES,
    isAllowedSerialByIdPath,
    isSafeMqttTopicPrefix,
    evaluateSmarthomeHealth,
    generateMosquittoAndZ2mConfig,
    buildSmarthomeGatewayEvidenceReport,
    DEFAULT_EDGE_AI_MODELS,
    DEFAULT_WHISPER_OCR_JOBS,
    isSafeOllamaModelTag,
    isAllowedEdgeOcrPath,
    evaluateEdgeAiBudget,
    generateEdgeAiComposeAndSystemd,
    buildEdgeAiEvidenceReport,
    DESKTOP_SHORTCUT_CATALOG,
    createDefaultWorkspaceTilingState,
    getTilingGridClass,
  } = harness;

  // 1. Release metadata, 16:9 hero portrait, 38x15 pure 7-bit ASCII Spornammer & registries
  assert.equal(ARCTIS_CURRENT_VERSION, '3.24.0');
  assert.equal(ARCTIS_CURRENT_CODENAME, 'Glacia Kalcario');
  const rel = ARCTIS_RELEASE_HISTORY_ASC[ARCTIS_RELEASE_HISTORY_ASC.length - 1];
  assert.equal(rel.version, '3.24.0');
  assert.equal(rel.codename, 'Glacia Kalcario');
  assert.equal(rel.animalNameDe, 'Spornammer');
  assert.equal(rel.isWidescreenHero, true);
  assert.equal(GRAYSCALE_CURRENT_ANIMAL_LINES.length, 15);
  assert.ok(GRAYSCALE_CURRENT_ANIMAL_LINES.every((l) => l.length === 38 && /^[\x20-\x7E]+$/.test(l)));

  for (const id of [
    'mod-pxe-baremetal-v3240',
    'mod-nvr-frigate-v3240',
    'mod-smarthome-gateway-v3240',
    'mod-edge-ai-console-v3240',
    'mod-desktop-tiling-hud-v3240',
  ]) {
    assert.ok(COMMAND_CATALOG.some((c) => c.id === id), `Missing v3.24.0 command ${id}`);
  }
  const opsRing = CIRCLE_DOCK_SUBRINGS.find((r) => r.id === 'stack-ops');
  for (const id of [
    'ops-pxe-baremetal',
    'ops-nvr-frigate',
    'ops-smarthome-gateway',
    'ops-edge-ai-console',
    'ops-shortcut-hud',
  ]) {
    assert.ok(opsRing?.items.some((i) => i.id === id), `Missing v3.24.0 Circle Dock item ${id}`);
  }

  // 2. Curated v3.24.0 i18n checks
  assert.equal(
    translateUiString('Bare-Metal-PXE-Netboot, UEFI-Secure-Boot & Hardware-Burn-In', 'en'),
    'Bare-Metal PXE Netboot, UEFI Secure Boot & Hardware Burn-In'
  );
  assert.equal(
    translateUiString('Lokales NVR-Kamera- & Frigate-Aufnahme-Studio', 'fr'),
    'Studio NVR local et enregistrement Frigate'
  );
  assert.equal(
    translateUiString('Smart-Home-, MQTT-, Zigbee- & Matter-Gateway-Zentrale', 'it'),
    'Centrale Smart-Home MQTT, Zigbee e gateway Matter'
  );
  assert.equal(
    translateUiString('Desktop-Fenster-Tiling, Arbeitsbereiche & Shortcut-HUD', 'en'),
    'Desktop Window Tiling, Virtual Workspaces & Shortcut HUD'
  );

  // 3. Bare-Metal PXE, UEFI Secure Boot & Hardware Burn-In Engine + Modal SSR
  assert.equal(isValidPxeMacAddress('52:54:00:aa:bb:cc'), true);
  assert.equal(isValidPxeMacAddress('invalid'), false);
  assert.equal(isValidPrivateLanBootIp('192.168.10.20'), true);
  assert.equal(isValidPrivateLanBootIp('8.8.8.8'), false);
  assert.equal(isAllowedTftpBootPath('/srv/tftp/arch/vmlinuz-linux'), true);
  assert.equal(isAllowedTftpBootPath('/etc/shadow'), false);
  assert.equal(isProtectedBurnInDevice('/dev/nvme0n1'), true);
  assert.equal(isProtectedBurnInDevice('/dev/disk/by-id/ata-ST16000NM001G-STAGING'), false);
  const bmReady = evaluateBaremetalReadiness(DEFAULT_PXE_IMAGES, DEFAULT_SECURE_BOOT_STATE, DEFAULT_BURNIN_JOBS);
  assert.ok(bmReady.scorePct >= 70);
  assert.match(generateIpxeBootMenu('192.168.10.20', DEFAULT_PXE_IMAGES), /#!ipxe/);
  assert.match(generateDnsmasqPxeConfig('192.168.10.20', DEFAULT_PXE_CLIENTS), /dhcp-boot|pxe-service|enable-tftp/);
  assert.match(generateSecureBootAndBurnInScript(DEFAULT_SECURE_BOOT_STATE, DEFAULT_BURNIN_JOBS), /sbctl/);
  const pxeReport = buildPxeBaremetalEvidenceReport(
    INITIAL_NAS_STATE.hostname,
    DEFAULT_PXE_IMAGES,
    DEFAULT_PXE_CLIENTS,
    DEFAULT_SECURE_BOOT_STATE,
    DEFAULT_BURNIN_JOBS
  );
  assert.match(pxeReport.text, /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);
  assert.match(pxeReport.sha256, /^[a-f0-9]{64}$/);
  const pxeHtml = wrap(
    React.createElement(PxeBaremetalBurninModal, {
      open: true,
      onClose: () => {},
      nasState: INITIAL_NAS_STATE,
      connectionMode: 'demo',
      adminToken: null,
    })
  );
  assert.match(pxeHtml, /Bare-Metal-PXE-Netboot/);

  // 4. Local NVR & Frigate Studio Engine + Modal SSR
  assert.equal(isAllowedLanRtspUrl('rtsp://192.168.10.81:554/stream1'), true);
  assert.equal(isAllowedLanRtspUrl('rtsp://8.8.8.8:554/stream1'), false);
  assert.equal(isSafeNvrDatasetPath('tank/nvr-recordings/front'), true);
  assert.equal(isSafeNvrDatasetPath('../etc/passwd'), false);
  const nvrFootprint = estimateNvrStorageFootprint(DEFAULT_NVR_CAMERAS);
  assert.ok(nvrFootprint.estimatedTotalQuotaGb > 0);
  assert.match(generateFrigateYamlConfig(DEFAULT_NVR_CAMERAS, 'intel-openvino'), /detectors:/);
  const nvrReport = buildNvrFrigateEvidenceReport(INITIAL_NAS_STATE.hostname, DEFAULT_NVR_CAMERAS, 'intel-openvino');
  assert.match(nvrReport.text, /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);
  assert.match(nvrReport.sha256, /^[a-f0-9]{64}$/);
  const nvrHtml = wrap(
    React.createElement(NvrFrigateStudioModal, {
      open: true,
      onClose: () => {},
      nasState: INITIAL_NAS_STATE,
      connectionMode: 'demo',
      adminToken: null,
    })
  );
  assert.match(nvrHtml, /Lokales NVR-Kamera- &amp; Frigate-Aufnahme-Studio/);

  // 5. Smart-Home, MQTT, Zigbee & Matter Gateway Engine + Modal SSR
  assert.equal(isAllowedSerialByIdPath('/dev/serial/by-id/usb-ITead_Sonoff-if00-port0'), true);
  assert.equal(isAllowedSerialByIdPath('/etc/passwd'), false);
  assert.equal(isSafeMqttTopicPrefix('zigbee2mqtt/technikraum/klima'), true);
  assert.equal(isSafeMqttTopicPrefix('zigbee2mqtt/#'), false);
  const shHealth = evaluateSmarthomeHealth(DEFAULT_SMARTHOME_BROKER, DEFAULT_SMARTHOME_DEVICES);
  assert.equal(shHealth.localOnlyHardened, true);
  assert.ok(shHealth.onlineDevices > 0);
  assert.match(generateMosquittoAndZ2mConfig(DEFAULT_SMARTHOME_BROKER), /mosquitto|zigbee2mqtt/);
  const shReport = buildSmarthomeGatewayEvidenceReport(
    INITIAL_NAS_STATE.hostname,
    DEFAULT_SMARTHOME_BROKER,
    DEFAULT_SMARTHOME_DEVICES
  );
  assert.match(shReport.text, /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);
  assert.match(shReport.sha256, /^[a-f0-9]{64}$/);
  const shHtml = wrap(
    React.createElement(SmarthomeGatewayModal, {
      open: true,
      onClose: () => {},
      nasState: INITIAL_NAS_STATE,
      connectionMode: 'demo',
      adminToken: null,
    })
  );
  assert.match(shHtml, /Smart-Home-, MQTT-, Zigbee- &amp; Matter-Gateway-Zentrale/);

  // 6. Local Edge AI Console Engine + Modal SSR
  assert.equal(isSafeOllamaModelTag('llama3.2:8b-instruct-q4_K_M'), true);
  assert.equal(isSafeOllamaModelTag('bad;rm -rf /'), false);
  assert.equal(isAllowedEdgeOcrPath('/mnt/storage/documents/inbox'), true);
  assert.equal(isAllowedEdgeOcrPath('/etc/shadow'), false);
  const aiBudget = evaluateEdgeAiBudget(DEFAULT_EDGE_AI_MODELS, 16);
  assert.ok(aiBudget.usedVramGb > 0);
  assert.match(
    generateEdgeAiComposeAndSystemd('intel-vulkan', DEFAULT_EDGE_AI_MODELS, '/mnt/storage/documents/inbox'),
    /ollama/
  );
  const aiReport = buildEdgeAiEvidenceReport(
    INITIAL_NAS_STATE.hostname,
    'intel-vulkan',
    16,
    DEFAULT_EDGE_AI_MODELS,
    DEFAULT_WHISPER_OCR_JOBS
  );
  assert.match(aiReport.text, /ArctisOS NAS v3\.24\.0 \(Glacia Kalcario\)/);
  assert.match(aiReport.sha256, /^[a-f0-9]{64}$/);
  const aiHtml = wrap(
    React.createElement(EdgeAiConsoleModal, {
      open: true,
      onClose: () => {},
      nasState: INITIAL_NAS_STATE,
      connectionMode: 'demo',
      adminToken: null,
    })
  );
  assert.match(aiHtml, /Lokale Edge-KI-Konsole für Ollama, Whisper &amp; OCR-Suche/);

  // 7. Desktop Window Tiling, Virtual Workspaces & Shortcut HUD + Modal SSR
  const wsState = createDefaultWorkspaceTilingState();
  assert.equal(wsState.workspaces.length, 4);
  assert.ok(DESKTOP_SHORTCUT_CATALOG.length >= 10);
  assert.equal(getTilingGridClass('split-65').primaryColClass, 'lg:w-[65%]');
  assert.equal(getTilingGridClass('quad').isSplit, true);
  const hudHtml = wrap(
    React.createElement(DesktopShortcutHudModal, {
      open: true,
      onClose: () => {},
      workspaceState: wsState,
      onSelectWorkspace: () => {},
      onSelectTilingPreset: () => {},
      onRunShortcut: () => {},
    })
  );
  assert.match(hudHtml, /Desktop-Fenster-Tiling, Arbeitsbereiche &amp; Shortcut-HUD/);

  // 8. Focus Deck, Live Topology & Layout.tsx wiring verification
  const focusHtml = wrap(
    React.createElement(DailyFocusDeckPanel, {
      nasState: INITIAL_NAS_STATE,
      connectionMode: 'demo',
      adminToken: null,
      showAllExpertWidgets: false,
      onToggleShowAllExpertWidgets: () => {},
      onNavigate: () => {},
    }),
    'daily'
  );
  assert.match(focusHtml, /Bare-Metal-PXE &amp; Burn-In/);
  assert.match(focusHtml, /NVR &amp; Frigate-Studio/);
  assert.match(focusHtml, /Smart-Home &amp; Matter/);
  assert.match(focusHtml, /Lokale Edge-KI-Konsole/);
  assert.match(focusHtml, /Tiling &amp; Shortcut-HUD/);

  const topoHtml = wrap(
    React.createElement(LiveTopologyStudioModal, {
      open: true,
      onClose: () => {},
      nasState: INITIAL_NAS_STATE,
      connectionMode: 'demo',
      adminToken: null,
      onNavigate: () => {},
    })
  );
  assert.match(topoHtml, /Bare-Metal-PXE &amp; Burn-In/);
  assert.match(topoHtml, /NVR &amp; Frigate-Studio/);
  assert.match(topoHtml, /Smart-Home &amp; Matter/);
  assert.match(topoHtml, /Lokale Edge-KI-Konsole/);
  assert.match(topoHtml, /Tiling &amp; Shortcut-HUD/);

  const layoutSrc = fs.readFileSync(path.join(ROOT, 'src/components/Layout.tsx'), 'utf8');
  assert.match(layoutSrc, /PxeBaremetalBurninModal/);
  assert.match(layoutSrc, /NvrFrigateStudioModal/);
  assert.match(layoutSrc, /SmarthomeGatewayModal/);
  assert.match(layoutSrc, /EdgeAiConsoleModal/);
  assert.match(layoutSrc, /DesktopShortcutHudModal/);
  assert.match(layoutSrc, /data-testid="topbar-workspaces-switcher"/);
  assert.match(layoutSrc, /data-testid="topbar-shortcut-hud-btn"/);
});
















